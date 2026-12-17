import { ItemView, Menu, Platform, type WorkspaceLeaf } from "obsidian";
import { isIdle, stageColumns, statusColumns, type Column } from "./core/board";
import { ageInDays, today, type Day } from "./core/dates";
import type { Idea, Status } from "./core/ledger";
import type IdeaLedgerPlugin from "./main";
import { BOARD_VIEW, addViewSwitch } from "./viewSwitch";

export type Grouping = "status" | "stage";

const GROUPINGS: Record<Grouping, string> = { status: "By status", stage: "By stage" };
const DRAG_TYPE = "application/x-idea-ledger";

export class BoardView extends ItemView {
  private columnsEl!: HTMLElement;
  private dragged: { path: string; from: string } | null = null;

  constructor(leaf: WorkspaceLeaf, private readonly plugin: IdeaLedgerPlugin) {
    super(leaf);
  }

  getViewType(): string {
    return BOARD_VIEW;
  }

  getDisplayText(): string {
    return "Idea board";
  }

  getIcon(): string {
    return "square-kanban";
  }

  async onOpen(): Promise<void> {
    this.contentEl.empty();
    this.contentEl.addClass("idea-ledger-board");
    addViewSwitch(this.contentEl, this.leaf, BOARD_VIEW);
    this.renderToolbar();
    this.columnsEl = this.contentEl.createDiv({ cls: "idea-ledger-board-columns" });
    this.registerEvent(this.plugin.index.onChanged(() => this.refresh()));
    this.refresh();
  }

  private renderToolbar(): void {
    const bar = this.contentEl.createDiv({
      cls: "idea-ledger-toolbar",
      attr: { role: "group", "aria-label": "Group cards" },
    });
    const buttons = (Object.keys(GROUPINGS) as Grouping[]).map((grouping) => {
      const button = bar.createEl("button", { text: GROUPINGS[grouping], cls: "idea-ledger-chip" });
      button.addEventListener("click", () => {
        this.plugin.boardGrouping = grouping;
        sync();
        this.refresh();
      });
      return { grouping, button };
    });
    const sync = () => {
      for (const { grouping, button } of buttons) button.setAttribute("aria-pressed", String(grouping === this.plugin.boardGrouping));
    };
    sync();
  }

  private refresh(): void {
    // Rebuilding the board would cancel a drag in progress.
    if (this.dragged) return;
    const ideas = this.plugin.index.all();
    const columns =
      this.plugin.boardGrouping === "status" ? statusColumns(ideas) : stageColumns(ideas, this.plugin.data.settings.stages);
    const now = today();

    const { scrollLeft, scrollTop } = this.columnsEl;
    this.columnsEl.empty();
    if (!columns.some((column) => column.ideas.length)) {
      this.columnsEl.createEl("p", { cls: "idea-ledger-empty", text: this.emptyText(ideas.length) });
    } else {
      for (const column of columns) this.renderColumn(column, columns, now);
    }
    this.columnsEl.scrollTo(scrollLeft, scrollTop);
  }

  private emptyText(total: number): string {
    return total
      ? "Stages are for active ideas, and none are active yet. Switch to By status and move one to Active."
      : 'No ideas yet. Run "New idea", or open a note and run "Add this note to the ledger as an idea".';
  }

  private renderColumn(column: Column, columns: Column[], now: Day): void {
    const el = this.columnsEl.createDiv({ cls: "idea-ledger-column" });
    const heading = el.createEl("h4", { text: column.label });
    heading.createSpan({ text: ` ${column.ideas.length}`, cls: "idea-ledger-muted" });

    el.addEventListener("dragover", (event) => {
      if (!this.dragged) return;
      event.preventDefault();
      event.stopPropagation();
      if (event.dataTransfer) event.dataTransfer.dropEffect = "move";
      el.toggleClass("is-drop-target", this.dragged.from !== column.key);
    });
    el.addEventListener("dragleave", (event) => {
      if (!el.contains(event.relatedTarget as Node | null)) el.removeClass("is-drop-target");
    });
    el.addEventListener("drop", (event) => {
      if (!this.dragged) return;
      event.preventDefault();
      event.stopPropagation();
      el.removeClass("is-drop-target");
      const { path, from } = this.dragged;
      if (from !== column.key) this.move(path, column.key);
    });

    const list = el.createDiv({ cls: "idea-ledger-cards" });
    for (const idea of column.ideas) this.renderCard(list, idea, column, columns, now);
  }

  private renderCard(parent: HTMLElement, idea: Idea, column: Column, columns: Column[], now: Day): void {
    const card = parent.createDiv({ cls: "idea-ledger-card", attr: { tabindex: "0" } });
    const open = () => this.plugin.actions.run(this.plugin.openDetail(idea.path));
    card.addEventListener("click", open);
    card.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && event.target === card) open();
    });
    if (!Platform.isMobile) this.makeDraggable(card, idea, column);

    const header = card.createDiv({ cls: "idea-ledger-card-header" });
    header.createDiv({ text: idea.title, cls: "idea-ledger-card-title" });
    const moveButton = header.createEl("button", {
      text: "Move",
      cls: "idea-ledger-move",
      attr: { "aria-label": `Move ${idea.title}`, "aria-haspopup": "menu" },
    });
    moveButton.addEventListener("click", (event) => {
      event.stopPropagation();
      this.openMoveMenu(moveButton, idea, column, columns);
    });

    if (idea.verdict) card.createDiv({ text: idea.verdict });
    if (idea.nextStep) card.createDiv({ text: `Next: ${idea.nextStep}` });

    const meta = card.createDiv({ cls: "idea-ledger-meta" });
    meta.createSpan({ text: `${idea.for.length} for · ${idea.against.length} against` });
    if (idea.staleCount) meta.createSpan({ text: `${idea.staleCount} stale`, cls: "idea-ledger-stale" });
    if (idea.newCount) meta.createSpan({ text: `${idea.newCount} new`, cls: "idea-ledger-alert" });
    if (this.plugin.boardGrouping === "status") {
      const original = idea.rawStatus.toLowerCase();
      if (original && original !== idea.status) meta.createSpan({ text: `Marked "${idea.rawStatus}"` });
      if (idea.status === "active" && idea.stage) meta.createSpan({ text: idea.stage });
    }
    if (isIdle(idea, now)) meta.createSpan({ text: `Idle ${ageInDays(idea.touched, now)} days` });
  }

  private makeDraggable(card: HTMLElement, idea: Idea, column: Column): void {
    card.draggable = true;
    card.addEventListener("dragstart", (event) => {
      this.dragged = { path: idea.path, from: column.key };
      card.addClass("is-dragging");
      if (!event.dataTransfer) return;
      event.dataTransfer.effectAllowed = "move";
      event.dataTransfer.setData(DRAG_TYPE, idea.path);
    });
    card.addEventListener("dragend", () => {
      this.dragged = null;
      this.refresh();
    });
  }

  private openMoveMenu(button: HTMLElement, idea: Idea, current: Column, columns: Column[]): void {
    const menu = new Menu();
    for (const column of columns) {
      menu.addItem((item) =>
        item
          .setTitle(column.label)
          .setChecked(column.key === current.key)
          .onClick(() => {
            if (column.key !== current.key) this.move(idea.path, column.key);
          }),
      );
    }
    const { left, bottom } = button.getBoundingClientRect();
    menu.showAtPosition({ x: left, y: bottom }, button.ownerDocument);
  }

  private move(path: string, key: string): void {
    const { actions } = this.plugin;
    const file = actions.file(path);
    actions.run(this.plugin.boardGrouping === "status" ? actions.moveToStatus(file, key as Status) : actions.moveToStage(file, key));
  }
}
