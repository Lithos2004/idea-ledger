import { Keymap, type App } from "obsidian";
import { STATUSES, type Idea, type Status } from "./core/ledger";

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

export function addNoteLink(parent: HTMLElement, app: App, path: string, text: string): HTMLElement {
  const link = parent.createEl("a", { text, cls: "idea-ledger-link", href: "#" });
  link.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    void app.workspace.openLinkText(path, "", Keymap.isModEvent(event));
  });
  return link;
}

export function addStatusSelect(parent: HTMLElement, idea: Idea, onChange: (status: Status) => void): void {
  const select = parent.createEl("select", {
    cls: "dropdown idea-ledger-status",
    attr: { "aria-label": `Status of ${idea.title}` },
  });
  const known = !idea.rawStatus || idea.rawStatus.toLowerCase() === idea.status;
  // Show a status the ledger doesn't know as written, and leave it alone until the user picks another.
  if (!known) select.createEl("option", { text: idea.rawStatus, value: "" });
  for (const status of STATUSES) select.createEl("option", { text: capitalize(status), value: status });
  select.value = known ? idea.status : "";
  select.addEventListener("click", (event) => event.stopPropagation());
  select.addEventListener("change", () => {
    if (select.value) onChange(select.value as Status);
  });
}
