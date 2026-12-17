import { ItemView, type WorkspaceLeaf } from "obsidian";
import { ageInDays, relativeDay, today, type Day } from "./core/dates";
import { filterIdeas, type Basis, type ShelfFilter, type Window } from "./core/filter";
import { STATUSES, type Idea } from "./core/ledger";
import { findNudges, type Nudge } from "./core/nudge";
import { capitalize } from "./core/text";
import type IdeaLedgerPlugin from "./main";
import { addNoteLink, addStatusSelect } from "./ui";
import { SHELF_VIEW, addViewSwitch } from "./viewSwitch";

const WINDOWS: Record<Window, string> = {
  "7": "Last 7 days",
  "30": "Last 30 days",
  "90": "Last 90 days",
  all: "All time",
  custom: "Custom range",
};
const BASES: Record<Basis, string> = {
  touched: "Last touched",
  edited: "Edited only",
  surfaced: "Surfaced only",
};
const MAX_NUDGES = 3;
const COLUMNS = ["Idea", "Status", "Verdict", "Evidence", "Stale", "Last touched", "Checked"];

export class ShelfView extends ItemView {
  private readonly filter: ShelfFilter;
  private tagSelect!: HTMLSelectElement;
  private resultsEl!: HTMLElement;
  private editing = false;

  constructor(leaf: WorkspaceLeaf, private readonly plugin: IdeaLedgerPlugin) {
    super(leaf);
    this.filter = plugin.shelfFilter;
  }

  getViewType(): string {
    return SHELF_VIEW;
  }

  getDisplayText(): string {
    return "Idea shelf";
  }

  getIcon(): string {
    return "library";
  }

  async onOpen(): Promise<void> {
    this.contentEl.empty();
    this.contentEl.addClass("idea-ledger-shelf");
    addViewSwitch(this.contentEl, this.leaf, SHELF_VIEW);
    this.renderToolbar(this.contentEl.createDiv({ cls: "idea-ledger-toolbar" }));
    this.resultsEl = this.contentEl.createDiv();
    this.registerEvent(this.plugin.index.onChanged(() => this.refresh()));
    this.refresh();
  }

  private renderToolbar(bar: HTMLElement): void {
    const { filter } = this;
    const select = <T extends string>(label: string, options: Record<T, string>, value: T, onChange: (value: T) => void) => {
      const el = bar.createEl("select", { cls: "dropdown", attr: { "aria-label": label } });
      for (const key of Object.keys(options) as T[]) el.createEl("option", { value: key, text: options[key] });
      el.value = value;
      el.addEventListener("change", () => {
        onChange(el.value as T);
        this.refresh();
      });
      return el;
    };

    select("Date window", WINDOWS, filter.window, (value) => {
      filter.window = value;
      range.toggle(value === "custom");
    });
    const range = bar.createSpan({ cls: "idea-ledger-range" });
    for (const key of ["from", "to"] as const) {
      const input = range.createEl("input", { type: "date", value: filter[key], attr: { "aria-label": capitalize(key) } });
      input.addEventListener("change", () => {
        filter[key] = input.value;
        this.refresh();
      });
      if (key === "from") range.createSpan({ text: "to" });
    }
    range.toggle(filter.window === "custom");
    select("Date basis", BASES, filter.basis, (value) => (filter.basis = value));

    this.tagSelect = bar.createEl("select", { cls: "dropdown", attr: { "aria-label": "Tag" } });
    this.tagSelect.addEventListener("change", () => {
      filter.tag = this.tagSelect.value;
      this.refresh();
    });

    const search = bar.createEl("input", {
      type: "search",
      value: filter.text,
      placeholder: "Search title and verdict",
      attr: { "aria-label": "Search title and verdict" },
    });
    search.addEventListener("input", () => {
      filter.text = search.value;
      this.refresh();
    });

    const newIdea = bar.createEl("button", { text: "New idea", cls: "mod-cta" });
    newIdea.addEventListener("click", () => this.plugin.promptNewIdea());

    const chips = bar.createDiv({ cls: "idea-ledger-chips", attr: { role: "group", "aria-label": "Status" } });
    for (const status of STATUSES) {
      const chip = chips.createEl("button", { text: capitalize(status), cls: "idea-ledger-chip" });
      const sync = () => chip.setAttribute("aria-pressed", String(filter.statuses.includes(status)));
      chip.addEventListener("click", () => {
        filter.statuses = filter.statuses.includes(status)
          ? filter.statuses.filter((other) => other !== status)
          : [...filter.statuses, status];
        sync();
        this.refresh();
      });
      sync();
    }
  }

  private refresh(): void {
    // Rebuilding the table would discard a verdict that is being typed.
    if (this.editing) return;
    const ideas = this.plugin.index.all();
    this.renderTags(ideas);
    const now = today();
    const { shown, hidden } = filterIdeas(ideas, this.filter, now);

    const { scrollTop } = this.contentEl;
    this.resultsEl.empty();
    if (shown.length) this.renderTable(shown, now);
    else this.resultsEl.createEl("p", { cls: "idea-ledger-empty", text: this.emptyText(ideas.length, hidden) });
    if (hidden) {
      this.resultsEl.createEl("p", { cls: "idea-ledger-muted", text: `${hidden} hidden by status` });
    }
    this.renderNudges(findNudges(ideas, this.plugin.data.shelvedEvidence));
    this.contentEl.scrollTop = scrollTop;
  }

  private renderNudges(nudges: Nudge[]): void {
    if (!nudges.length) return;
    const { actions } = this.plugin;
    const section = this.resultsEl.createDiv({ cls: "idea-ledger-nudges" });
    section.createEl("h4", { text: "Shelved, but there's new evidence" });
    for (const { idea, newFor, newAgainst } of nudges.slice(0, MAX_NUDGES)) {
      const row = section.createDiv({ cls: "idea-ledger-nudge" });
      const open = row.createEl("button", { text: idea.title, attr: { "aria-label": `Review ${idea.title}` } });
      open.addEventListener("click", () => actions.run(this.plugin.openDetail(idea.path)));
      const counts = [newFor && `${newFor} new for`, newAgainst && `${newAgainst} new against`].filter(Boolean);
      row.createSpan({ text: counts.join(" · ") });
      const keep = row.createEl("button", { text: "Keep shelved", attr: { "aria-label": `Keep ${idea.title} shelved` } });
      keep.addEventListener("click", () => actions.run(this.plugin.acknowledgeEvidence(idea.path)));
    }
    const more = nudges.length - MAX_NUDGES;
    if (more > 0) section.createEl("p", { cls: "idea-ledger-muted", text: `And ${more} more` });
  }

  private emptyText(total: number, hidden: number): string {
    if (!total) return 'No ideas yet. Create one with "New idea", or open a note and run "Add this note to the ledger as an idea".';
    return hidden ? "No ideas with these statuses." : "No ideas match these filters. Try a longer date window.";
  }

  private renderTags(ideas: Idea[]): void {
    const tags = [...new Set(ideas.flatMap((idea) => idea.tags))].sort((a, b) => a.localeCompare(b));
    if (this.filter.tag && !tags.includes(this.filter.tag)) tags.push(this.filter.tag);
    this.tagSelect.empty();
    this.tagSelect.createEl("option", { value: "", text: "All tags" });
    for (const tag of tags) this.tagSelect.createEl("option", { value: tag, text: tag });
    this.tagSelect.value = this.filter.tag;
  }

  private renderTable(ideas: Idea[], now: Day): void {
    const table = this.resultsEl.createDiv({ cls: "idea-ledger-scroll" }).createEl("table", { cls: "idea-ledger-table" });
    const header = table.createEl("thead").createEl("tr");
    for (const column of COLUMNS) header.createEl("th", { text: column });
    const body = table.createEl("tbody");
    for (const idea of ideas) this.renderRow(body, idea, now);
  }

  private renderRow(body: HTMLElement, idea: Idea, now: Day): void {
    const { actions } = this.plugin;
    const row = body.createEl("tr", { attr: { tabindex: "0" } });
    const open = () => actions.run(this.plugin.openDetail(idea.path));
    row.addEventListener("click", open);
    row.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && event.target === row) open();
    });

    addNoteLink(row.createEl("td", { cls: "idea-ledger-title" }), this.app, idea.path, idea.title);
    addStatusSelect(row.createEl("td"), idea, (status) => actions.run(actions.setStatus(actions.file(idea.path), status)));
    this.renderVerdict(row.createEl("td", { cls: "idea-ledger-verdict" }), idea);
    row.createEl("td", { text: `${idea.for.length} for · ${idea.against.length} against` });
    row.createEl("td", { text: String(idea.staleCount), cls: idea.staleCount ? "idea-ledger-stale" : "idea-ledger-muted" });
    row.createEl("td", { text: `${relativeDay(idea.touched, now)} (${idea.touchedBy})` });

    const checked = row.createEl("td");
    if (idea.checked === null) {
      checked.setText("Never");
      checked.addClass("idea-ledger-muted");
    } else {
      const age = Math.max(0, ageInDays(idea.checked, now));
      checked.setText(idea.newCount ? `${age}d, ${idea.newCount} new` : `${age}d`);
      checked.toggleClass("idea-ledger-alert", idea.newCount > 0);
    }
  }

  private renderVerdict(cell: HTMLElement, idea: Idea): void {
    const button = cell.createEl("button", {
      text: idea.verdict || "Add a verdict",
      cls: idea.verdict ? "idea-ledger-inline" : "idea-ledger-inline idea-ledger-muted",
      attr: { "aria-label": `Edit verdict: ${idea.verdict || "none"}` },
    });
    button.addEventListener("click", (event) => {
      event.stopPropagation();
      this.editVerdict(cell, idea);
    });
  }

  private editVerdict(cell: HTMLElement, idea: Idea): void {
    this.editing = true;
    cell.empty();
    const input = cell.createEl("input", { type: "text", value: idea.verdict, attr: { "aria-label": "Verdict" } });
    let finished = false;
    const finish = (save: boolean) => {
      if (finished) return;
      finished = true;
      this.editing = false;
      const verdict = input.value.trim();
      if (save && verdict !== idea.verdict) {
        const { actions } = this.plugin;
        actions.run(actions.editVerdict(actions.file(idea.path), verdict).finally(() => this.refresh()));
      } else {
        this.refresh();
      }
    };
    input.addEventListener("click", (event) => event.stopPropagation());
    input.addEventListener("blur", () => finish(true));
    input.addEventListener("keydown", (event) => {
      if (event.isComposing) return;
      if (event.key === "Enter") finish(true);
      if (event.key === "Escape") finish(false);
    });
    input.focus();
  }
}
