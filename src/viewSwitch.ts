import type { WorkspaceLeaf } from "obsidian";

export const SHELF_VIEW = "idea-ledger-shelf";
export const BOARD_VIEW = "idea-ledger-board";

export type LedgerView = typeof SHELF_VIEW | typeof BOARD_VIEW;

const LABELS: Record<LedgerView, string> = { [SHELF_VIEW]: "Shelf", [BOARD_VIEW]: "Board" };

/** Adds buttons that flip the tab between the shelf and the board. */
export function addViewSwitch(parent: HTMLElement, leaf: WorkspaceLeaf, current: LedgerView): void {
  const bar = parent.createDiv({ cls: "idea-ledger-switch", attr: { role: "group", "aria-label": "View" } });
  for (const type of Object.keys(LABELS) as LedgerView[]) {
    const button = bar.createEl("button", { text: LABELS[type], attr: { "aria-pressed": String(type === current) } });
    button.addEventListener("click", () => {
      if (type !== current) void leaf.setViewState({ type, active: true });
    });
  }
}
