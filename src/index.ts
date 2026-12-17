import { Component, Events, TFile, getAllTags, getLinkpath, type App, type CachedMetadata, type EventRef } from "obsidian";
import { today, type Day } from "./core/dates";
import { asText, buildLedger, type EvidenceSource, type Idea, type IdeaSource, type Side } from "./core/ledger";
import { effectiveEdited } from "./core/selfWrites";
import type IdeaLedgerPlugin from "./main";

type Kind = "idea" | "evidence";

const DAY_CHECK_MS = 60_000;
const NOTIFY_DELAY_MS = 50;

/** Knows which notes are in the ledger and turns them into ideas with their evidence. */
export class LedgerIndex extends Component {
  private readonly app: App;
  private readonly kinds = new Map<string, Kind>();
  private readonly events = new Events();
  private ideas: Idea[] | null = null;
  private builtOn: Day | null = null;
  private notifyTimer: number | null = null;

  constructor(private readonly plugin: IdeaLedgerPlugin) {
    super();
    this.app = plugin.app;
  }

  onload(): void {
    const { metadataCache, vault } = this.app;
    for (const file of vault.getMarkdownFiles()) this.classify(file, metadataCache.getFileCache(file));
    this.invalidate();

    this.registerEvent(
      metadataCache.on("changed", (file, _data, cache) => {
        const before = this.kinds.get(file.path);
        if (this.classify(file, cache) || before) this.invalidate();
      }),
    );
    this.registerEvent(
      metadataCache.on("deleted", (file) => {
        if (this.kinds.delete(file.path)) this.invalidate();
        this.plugin.forgetPath(file.path);
      }),
    );
    // Links can start or stop resolving when other notes come and go.
    this.registerEvent(metadataCache.on("resolved", () => this.invalidate()));
    this.registerEvent(
      vault.on("rename", (file, oldPath) => {
        if (!(file instanceof TFile)) return;
        const kind = this.kinds.get(oldPath);
        if (!kind) return;
        this.kinds.delete(oldPath);
        this.kinds.set(file.path, kind);
        this.plugin.movePath(oldPath, file.path);
        this.events.trigger("renamed", oldPath, file.path);
        this.invalidate();
      }),
    );
    // Ages change at midnight even when no note does.
    this.registerInterval(
      window.setInterval(() => {
        if (this.builtOn !== null && this.builtOn !== today()) this.invalidate();
      }, DAY_CHECK_MS),
    );
  }

  onunload(): void {
    if (this.notifyTimer !== null) window.clearTimeout(this.notifyTimer);
  }

  onChanged(callback: () => void): EventRef {
    return this.events.on("changed", callback);
  }

  onRenamed(callback: (oldPath: string, newPath: string) => void): EventRef {
    return this.events.on("renamed", (...args: unknown[]) => callback(args[0] as string, args[1] as string));
  }

  invalidate(): void {
    this.ideas = null;
    if (this.notifyTimer !== null) return;
    this.notifyTimer = window.setTimeout(() => {
      this.notifyTimer = null;
      this.plugin.trackShelved();
      this.events.trigger("changed");
    }, NOTIFY_DELAY_MS);
  }

  all(): Idea[] {
    if (!this.ideas) {
      this.builtOn = today();
      this.ideas = this.build(this.builtOn);
    }
    return this.ideas;
  }

  get(path: string): Idea | undefined {
    return this.all().find((idea) => idea.path === path);
  }

  isIdea(file: TFile): boolean {
    return this.kinds.get(file.path) === "idea";
  }

  isEvidence(file: TFile): boolean {
    return this.kinds.get(file.path) === "evidence";
  }

  private classify(file: TFile, cache: CachedMetadata | null): boolean {
    const value = asText(cache?.frontmatter?.ledger).toLowerCase();
    if (value === "idea" || value === "evidence") {
      this.kinds.set(file.path, value);
      return true;
    }
    this.kinds.delete(file.path);
    return false;
  }

  private build(day: Day): Idea[] {
    const ideas: IdeaSource[] = [];
    const evidence: EvidenceSource[] = [];
    for (const [path, kind] of this.kinds) {
      const file = this.app.vault.getAbstractFileByPath(path);
      if (!(file instanceof TFile)) continue;
      const cache = this.app.metadataCache.getFileCache(file);
      const base = { path, title: file.basename, frontmatter: cache?.frontmatter ?? {} };
      if (kind === "idea") {
        ideas.push({
          ...base,
          tags: [...new Set((cache && getAllTags(cache)) ?? [])],
          edited: effectiveEdited(this.plugin.data.selfWrites[path], file.stat.mtime),
        });
      } else {
        evidence.push({
          ...base,
          for: this.linkedPaths(cache, "for", path),
          against: this.linkedPaths(cache, "against", path),
          created: file.stat.ctime,
        });
      }
    }
    return buildLedger(ideas, evidence, { today: day, staleAfterDays: this.plugin.data.settings.staleAfterDays });
  }

  private linkedPaths(cache: CachedMetadata | null, side: Side, sourcePath: string): string[] {
    // List items are keyed "for.0", "for.1"; a single value is keyed "for".
    return (cache?.frontmatterLinks ?? [])
      .filter((link) => link.key === side || link.key.startsWith(`${side}.`))
      .map((link) => this.app.metadataCache.getFirstLinkpathDest(getLinkpath(link.link), sourcePath)?.path)
      .filter((path): path is string => path !== undefined);
  }
}
