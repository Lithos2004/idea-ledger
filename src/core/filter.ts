import { ageInDays, parseDay, type Day } from "./dates";
import { STATUSES, type Idea, type Status } from "./ledger";

export type Window = "7" | "30" | "90" | "all" | "custom";
export type Basis = "touched" | "edited" | "surfaced";

export interface ShelfFilter {
  window: Window;
  /** Inclusive YYYY-MM-DD bounds for a custom window. Blank means open-ended. */
  from: string;
  to: string;
  basis: Basis;
  statuses: Status[];
  tag: string;
  text: string;
}

export const DEFAULT_FILTER: ShelfFilter = {
  window: "30",
  from: "",
  to: "",
  basis: "touched",
  statuses: STATUSES.filter((status) => status !== "shelved" && status !== "dropped"),
  tag: "",
  text: "",
};

export interface ShelfResult {
  shown: Idea[];
  /** Ideas that match everything except the status chips. */
  hidden: number;
}

export function filterIdeas(ideas: Idea[], filter: ShelfFilter, today: Day): ShelfResult {
  const text = filter.text.trim().toLowerCase();
  const matching = ideas.filter(
    (idea) =>
      inWindow(idea[filter.basis], filter, today) &&
      (!filter.tag || idea.tags.includes(filter.tag)) &&
      (!text || idea.title.toLowerCase().includes(text) || idea.verdict.toLowerCase().includes(text)),
  );
  const shown = matching
    .filter((idea) => filter.statuses.includes(idea.status))
    .sort(
      (a, b) =>
        (b[filter.basis] ?? -Infinity) - (a[filter.basis] ?? -Infinity) ||
        b.editedAt - a.editedAt ||
        a.title.localeCompare(b.title),
    );
  return { shown, hidden: matching.length - shown.length };
}

function inWindow(day: Day | null, filter: ShelfFilter, today: Day): boolean {
  if (filter.window === "all") return true;
  if (day === null) return false;
  if (filter.window === "custom") {
    const from = parseDay(filter.from) ?? -Infinity;
    const to = parseDay(filter.to) ?? Infinity;
    return day >= from && day <= to;
  }
  return ageInDays(day, today) <= Number(filter.window);
}
