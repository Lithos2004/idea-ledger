import { ItemView, TFile, type ViewStateResult, type WorkspaceLeaf } from "obsidian";
import { relativeDay, today, type Day } from "./core/dates";
import type { Evidence, Idea, Side } from "./core/ledger";
import { capitalize, summarize } from "./core/text";
import type IdeaLedgerPlugin from "./main";
import { stageOptions } from "./modals";
import { addNoteLink, addStatusSelect } from "./ui";

export const DETAIL_VIEW = "idea-ledger-detail";

export class DetailView extends ItemView {
  private path = "";

  constructor(leaf: WorkspaceLeaf, private readonly plugin: IdeaLedgerPlugin) {
    super(leaf);
  }

  getViewType(): string {
    return DETAIL_VIEW;
  }

  getDisplayText(): string {
    return "Idea details";
  }

  getIcon(): string {
    return "scale";
  }

  getState(): Record<string, unknown> {
    return { ...super.getState(), path: this.path };
  }

  async setState(state: unknown, result: ViewStateResult): Promise<void> {
    const path = (state as { path?: unknown } | null)?.path;
    if (typeof path === "string") this.path = path;
    await super.setState(state, result);
    this.refresh();
  }

  async onOpen(): Promise<void> {
    this.contentEl.addClass("idea-ledger-detail");
    this.registerEvent(this.plugin.index.onChanged(() => this.refresh()));
    this.registerEvent(
      this.plugin.index.onRenamed((oldPath, newPath) => {
        if (this.path === oldPath) this.path = newPath;
      }),
    );
    this.refresh();
  }

  private refresh(): void {
    const { contentEl } = this;
    const { scrollTop } = contentEl;
    contentEl.empty();
    const idea = this.path ? this.plugin.index.get(this.path) : undefined;
    if (!idea) {
      contentEl.createEl("p", { cls: "idea-ledger-empty", text: "Pick an idea on the shelf to see its evidence." });
      return;
    }
    const now = today();
    this.renderHeader(idea, now);
    this.renderActions(idea);
    this.renderTally(idea);
    const columns = contentEl.createDiv({ cls: "idea-ledger-columns" });
    this.renderEvidence(columns, "for", idea.for, now);
    this.renderEvidence(columns, "against", idea.against, now);
    contentEl.scrollTop = scrollTop;
  }

  private renderHeader(idea: Idea, now: Day): void {
    const { actions } = this.plugin;
    this.contentEl.createEl("h3", { text: idea.title });

    const controls = this.contentEl.createDiv({ cls: "idea-ledger-controls" });
    addStatusSelect(controls, idea, (status) => actions.run(actions.setStatus(actions.file(idea.path), status)));
    if (idea.status === "active") {
      const stage = controls.createEl("select", { cls: "dropdown", attr: { "aria-label": "Stage" } });
      for (const option of stageOptions(this.plugin.data.settings.stages, idea.stage)) stage.createEl("option", { value: option, text: option || "No stage" });
      stage.value = idea.stage;
      stage.addEventListener("change", () => actions.run(actions.setStage(actions.file(idea.path), stage.value)));
    }

    this.contentEl.createEl("p", {
      text: idea.verdict || "No verdict yet.",
      cls: idea.verdict ? "idea-ledger-lead" : "idea-ledger-muted",
    });
    if (idea.status === "active" && idea.nextStep) this.contentEl.createEl("p", { text: `Next step: ${idea.nextStep}` });
    const checked = idea.checked === null ? "never checked" : `checked ${relativeDay(idea.checked, now)}`;
    this.contentEl.createEl("p", {
      cls: "idea-ledger-muted",
      text: `${capitalize(idea.touchedBy)} ${relativeDay(idea.touched, now)}, ${checked}`,
    });
  }

  private renderActions(idea: Idea): void {
    const { actions } = this.plugin;
    const bar = this.contentEl.createDiv({ cls: "idea-ledger-controls" });
    const add = (text: string, onClick: () => void) => {
      bar.createEl("button", { text }).addEventListener("click", onClick);
    };
    add("Add for", () => actions.run(actions.addEvidence(actions.file(idea.path), "for", "")));
    add("Add against", () => actions.run(actions.addEvidence(actions.file(idea.path), "against", "")));
    add("Record verdict", () => this.plugin.promptVerdict(idea));
    add("Mark surfaced", () => actions.run(actions.markSurfaced(actions.file(idea.path))));
    add("Open note", () => void this.app.workspace.openLinkText(idea.path, ""));
  }

  private renderTally(idea: Idea): void {
    const total = idea.for.length + idea.against.length;
    const tally = this.contentEl.createDiv({ cls: "idea-ledger-tally" });
    if (total) {
      const bar = tally.createDiv({ cls: "idea-ledger-bar", attr: { "aria-hidden": "true" } });
      bar.createDiv({ cls: "idea-ledger-bar-for" }).style.flexGrow = String(idea.for.length);
      bar.createDiv({ cls: "idea-ledger-bar-against" }).style.flexGrow = String(idea.against.length);
    }
    const line = tally.createDiv({ text: `${idea.for.length} for · ${idea.against.length} against` });
    if (idea.staleCount) line.createSpan({ text: ` · ${idea.staleCount} stale`, cls: "idea-ledger-stale" });
    if (idea.newCount) line.createSpan({ text: ` · ${idea.newCount} new since last check`, cls: "idea-ledger-alert" });
  }

  private renderEvidence(parent: HTMLElement, side: Side, items: Evidence[], now: Day): void {
    const column = parent.createDiv();
    column.createEl("h4", { text: capitalize(side) });
    if (!items.length) {
      column.createEl("p", { text: "Nothing yet.", cls: "idea-ledger-muted" });
      return;
    }
    const list = column.createEl("ul", { cls: "idea-ledger-evidence" });
    for (const item of items) this.renderItem(list.createEl("li"), item, now);
  }

  private renderItem(el: HTMLElement, item: Evidence, now: Day): void {
    const link = addNoteLink(el, this.app, item.path, item.title);
    this.plugin.actions.run(this.fillSummary(link, item));

    const meta = el.createDiv({ cls: "idea-ledger-meta" });
    if (item.isNew) meta.createSpan({ text: "New", cls: "idea-ledger-alert" });
    if (item.stale) meta.createSpan({ text: "Stale", cls: "idea-ledger-stale" });
    meta.createSpan({ text: relativeDay(item.observed, now) });
    if (/^https?:\/\//i.test(item.source)) {
      meta.createEl("a", { text: hostOf(item.source), href: item.source, cls: "external-link" });
    } else if (item.source) {
      meta.createSpan({ text: item.source });
    }
  }

  private async fillSummary(link: HTMLElement, item: Evidence): Promise<void> {
    const file = this.app.vault.getAbstractFileByPath(item.path);
    if (file instanceof TFile) link.setText(summarize(await this.app.vault.cachedRead(file), item.title));
  }
}

function hostOf(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}
