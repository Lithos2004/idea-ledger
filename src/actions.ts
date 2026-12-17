import { MarkdownView, Notice, TFile, normalizePath, type App } from "obsidian";
import { formatDay, today } from "./core/dates";
import { asText, type Frontmatter, type Side, type Status } from "./core/ledger";
import { recordSelfWrite } from "./core/selfWrites";
import { fileNameFrom, summarize } from "./core/text";
import type IdeaLedgerPlugin from "./main";

const DEFAULT_IDEA_BODY = "## The idea\n\n";

/** Everything that writes to the vault. */
export class LedgerActions {
  private readonly app: App;
  private queue: Promise<unknown> = Promise.resolve();

  constructor(private readonly plugin: IdeaLedgerPlugin) {
    this.app = plugin.app;
  }

  /** Runs an action and shows a notice if it fails. */
  run(action: Promise<unknown>): void {
    action.catch((error: unknown) => {
      console.error("Idea Ledger:", error);
      new Notice(`Idea Ledger: ${error instanceof Error ? error.message : String(error)}`);
    });
  }

  async createIdea(title: string): Promise<void> {
    const name = fileNameFrom(title);
    if (!name) throw new Error("That title has no characters a file name can use.");
    const { ideaFolder } = this.plugin.data.settings;
    const body = await this.ideaBody(title);
    const file = await this.app.vault.create(await this.freePath(ideaFolder, name), body);
    await this.app.fileManager.processFrontMatter(file, (fm: Frontmatter) => {
      fm.ledger = "idea";
      fm.status = "exploring";
      fm.verdict ??= "";
      fm.last_surfaced = formatDay(today());
    });
    await this.openAtEnd(file);
  }

  async trackNote(file: TFile): Promise<void> {
    await this.write(file, (fm) => {
      fm.ledger = "idea";
      fm.status ??= "exploring";
      fm.verdict ??= "";
      fm.last_surfaced = formatDay(today());
    });
    new Notice(`Added "${file.basename}" to the ledger.`);
  }

  async addEvidence(idea: TFile, side: Side, selection: string): Promise<void> {
    const day = formatDay(today());
    const summary = selection.trim();
    const name = fileNameFrom(summarize(summary, "")) || `${idea.basename} - ${side} - ${day}`;
    const path = await this.freePath(this.plugin.data.settings.evidenceFolder, name);
    const link = JSON.stringify(this.linkTo(idea, path));
    const content = [
      "---",
      "ledger: evidence",
      `${side}:`,
      `  - ${link}`,
      "source:",
      `observed: ${day}`,
      `linked: ${day}`,
      "---",
      "",
      summary,
    ].join("\n");
    const file = await this.app.vault.create(path, content);
    await this.markSurfaced(idea);
    await this.openAtEnd(file);
  }

  async linkEvidence(note: TFile, idea: TFile, side: Side): Promise<void> {
    if (this.plugin.index.isIdea(note)) throw new Error("This note is an idea, so it can't also be evidence.");
    const already = this.plugin.index.get(idea.path)?.[side].some((item) => item.path === note.path);
    if (already) {
      new Notice(`"${note.basename}" is already evidence ${side} "${idea.basename}".`);
      return;
    }
    await this.write(note, (fm) => {
      const existing = fm[side];
      const links: unknown[] = Array.isArray(existing) ? existing : asText(existing) ? [existing] : [];
      fm.ledger = "evidence";
      fm[side] = [...links, this.linkTo(idea, note.path)];
      fm.linked = formatDay(today());
    });
    await this.markSurfaced(idea);
    new Notice(`Linked as evidence ${side} "${idea.basename}".`);
  }

  async markSurfaced(idea: TFile): Promise<void> {
    await this.write(idea, (fm) => {
      fm.last_surfaced = formatDay(today());
    });
  }

  /** Records a considered verdict, which also marks the evidence as checked. */
  async recordVerdict(idea: TFile, verdict: string): Promise<void> {
    await this.write(idea, (fm) => {
      fm.verdict = verdict;
      fm.last_checked = formatDay(today());
    });
    await this.plugin.acknowledgeEvidence(idea.path);
  }

  /** Rewords the verdict without claiming the evidence was checked. */
  async editVerdict(idea: TFile, verdict: string): Promise<void> {
    await this.write(idea, (fm) => {
      fm.verdict = verdict;
    });
  }

  async setStatus(idea: TFile, status: Status): Promise<void> {
    await this.write(idea, (fm) => {
      fm.status = status;
    });
  }

  async setStage(idea: TFile, stage: string): Promise<void> {
    await this.write(idea, (fm) => {
      if (stage) fm.stage = stage;
      else delete fm.stage;
    });
  }

  /** Moves a card on the board, which also surfaces the idea. */
  async moveToStatus(idea: TFile, status: Status): Promise<void> {
    await this.write(idea, (fm) => {
      fm.status = status;
      fm.last_surfaced = formatDay(today());
    });
  }

  async moveToStage(idea: TFile, stage: string): Promise<void> {
    await this.write(idea, (fm) => {
      if (stage) fm.stage = stage;
      else delete fm.stage;
      fm.last_surfaced = formatDay(today());
    });
  }

  async setStageAndNextStep(idea: TFile, stage: string, nextStep: string): Promise<void> {
    await this.write(idea, (fm) => {
      if (stage) fm.stage = stage;
      else delete fm.stage;
      if (nextStep) fm.next_step = nextStep;
      else delete fm.next_step;
    });
  }

  file(path: string): TFile {
    const file = this.app.vault.getAbstractFileByPath(path);
    if (!(file instanceof TFile)) throw new Error(`Can't find "${path}".`);
    return file;
  }

  /** Updates properties one write at a time, remembering each so it doesn't count as an edit. */
  private write(file: TFile, change: (frontmatter: Frontmatter) => void): Promise<void> {
    const task = this.queue.then(async () => {
      await this.saveOpenEditors(file);
      const before = await this.modifiedTime(file);
      await this.app.fileManager.processFrontMatter(file, change);
      const after = await this.modifiedTime(file);
      if (after === before) return;
      const { selfWrites } = this.plugin.data;
      selfWrites[file.path] = recordSelfWrite(selfWrites[file.path], before, after);
      await this.plugin.saveLedgerData();
      this.plugin.index.invalidate();
    });
    this.queue = task.catch(() => undefined);
    return task;
  }

  /** Flushes typing that hasn't been saved yet, so it still counts as the user's edit. */
  private async saveOpenEditors(file: TFile): Promise<void> {
    for (const leaf of this.app.workspace.getLeavesOfType("markdown")) {
      const { view } = leaf;
      if (view instanceof MarkdownView && view.file === file) await view.save();
    }
  }

  private async modifiedTime(file: TFile): Promise<number> {
    return (await this.app.vault.adapter.stat(file.path))?.mtime ?? file.stat.mtime;
  }

  private linkTo(target: TFile, sourcePath: string): string {
    return `[[${this.app.metadataCache.fileToLinktext(target, sourcePath)}]]`;
  }

  private async ideaBody(title: string): Promise<string> {
    const path = this.plugin.data.settings.ideaTemplate.trim();
    if (!path) return DEFAULT_IDEA_BODY;
    const withExtension = normalizePath(path.endsWith(".md") ? path : `${path}.md`);
    const template = this.app.vault.getAbstractFileByPath(withExtension);
    if (!(template instanceof TFile)) throw new Error(`Template note "${withExtension}" not found. Check the plugin settings.`);
    const content = await this.app.vault.cachedRead(template);
    return content
      .replace(/\{\{\s*title\s*\}\}/gi, () => title)
      .replace(/\{\{\s*date\s*\}\}/gi, () => formatDay(today()));
  }

  private async freePath(folder: string, name: string): Promise<string> {
    const { vault } = this.app;
    const parent = normalizePath(folder.trim() || "/");
    const prefix = parent === "/" ? "" : `${parent}/`;
    if (prefix && !(await vault.adapter.exists(parent))) await vault.createFolder(parent);
    let path = `${prefix}${name}.md`;
    for (let n = 2; await vault.adapter.exists(path); n++) path = `${prefix}${name} ${n}.md`;
    return path;
  }

  private async openAtEnd(file: TFile): Promise<void> {
    const leaf = this.app.workspace.getLeaf("tab");
    await leaf.openFile(file, { active: true, state: { mode: "source" } });
    if (!(leaf.view instanceof MarkdownView)) return;
    const { editor } = leaf.view;
    const line = editor.lastLine();
    editor.setCursor({ line, ch: editor.getLine(line).length });
    editor.focus();
  }
}
