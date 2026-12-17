import { ageInDays, dayOf, parseDay, parseDuration, type Day } from "./dates";

export const STATUSES = ["exploring", "active", "shelved", "dropped", "done"] as const;
export type Status = (typeof STATUSES)[number];
export type Side = "for" | "against";

export type Frontmatter = Record<string, unknown>;

export interface IdeaSource {
  path: string;
  title: string;
  frontmatter: Frontmatter;
  tags: string[];
  /** Time of the last real edit, in milliseconds, ignoring the plugin's own writes. */
  edited: number;
}

export interface EvidenceSource {
  path: string;
  title: string;
  frontmatter: Frontmatter;
  /** Paths of the notes this evidence links to. */
  for: string[];
  against: string[];
  created: number;
}

export interface Evidence {
  path: string;
  title: string;
  source: string;
  observed: Day;
  stale: boolean;
  /** Added after the idea's verdict was last checked. */
  isNew: boolean;
}

export interface Idea {
  path: string;
  title: string;
  status: Status;
  /** The status exactly as written, which may not be one the ledger knows. */
  rawStatus: string;
  verdict: string;
  stage: string;
  nextStep: string;
  tags: string[];
  editedAt: number;
  edited: Day;
  surfaced: Day | null;
  touched: Day;
  touchedBy: "edited" | "surfaced";
  checked: Day | null;
  for: Evidence[];
  against: Evidence[];
  staleCount: number;
  newCount: number;
}

export interface LedgerOptions {
  today: Day;
  staleAfterDays: number;
}

export function asText(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) return value.map(asText).filter(Boolean).join(", ");
  return "";
}

export function parseStatus(value: unknown): Status {
  const text = asText(value).toLowerCase();
  return STATUSES.find((status) => status === text) ?? "exploring";
}

export function buildLedger(ideas: IdeaSource[], evidence: EvidenceSource[], options: LedgerOptions): Idea[] {
  const bySide: Record<Side, Map<string, EvidenceSource[]>> = { for: new Map(), against: new Map() };
  for (const item of evidence) {
    for (const side of ["for", "against"] as const) {
      for (const path of new Set(item[side])) {
        const list = bySide[side].get(path);
        if (list) list.push(item);
        else bySide[side].set(path, [item]);
      }
    }
  }
  return ideas.map((idea) =>
    buildIdea(idea, bySide.for.get(idea.path) ?? [], bySide.against.get(idea.path) ?? [], options),
  );
}

function buildIdea(source: IdeaSource, forIt: EvidenceSource[], againstIt: EvidenceSource[], options: LedgerOptions): Idea {
  const fm = source.frontmatter;
  const checked = parseDay(fm.last_checked);
  const surfaced = parseDay(fm.last_surfaced);
  const edited = dayOf(source.edited);
  const surfacedWins = surfaced !== null && surfaced >= edited;

  const resolve = (items: EvidenceSource[]) =>
    items
      .map((item) => buildEvidence(item, checked, options))
      .sort((a, b) => b.observed - a.observed || a.title.localeCompare(b.title));
  const supporting = resolve(forIt);
  const opposing = resolve(againstIt);
  // A note that cuts both ways on one idea is still one stale or new note.
  const unique = [...new Map([...supporting, ...opposing].map((item) => [item.path, item])).values()];

  return {
    path: source.path,
    title: source.title,
    status: parseStatus(fm.status),
    rawStatus: asText(fm.status),
    verdict: asText(fm.verdict),
    stage: asText(fm.stage),
    nextStep: asText(fm.next_step),
    tags: source.tags,
    editedAt: source.edited,
    edited,
    surfaced,
    touched: surfacedWins ? surfaced : edited,
    touchedBy: surfacedWins ? "surfaced" : "edited",
    checked,
    for: supporting,
    against: opposing,
    staleCount: unique.filter((item) => item.stale).length,
    newCount: unique.filter((item) => item.isNew).length,
  };
}

function buildEvidence(source: EvidenceSource, checked: Day | null, options: LedgerOptions): Evidence {
  const fm = source.frontmatter;
  const created = dayOf(source.created);
  const observed = parseDay(fm.observed) ?? created;
  const added = parseDay(fm.linked) ?? created;
  const staleAfter = parseDuration(fm.stale_after) ?? options.staleAfterDays;
  return {
    path: source.path,
    title: source.title,
    source: asText(fm.source),
    observed,
    stale: ageInDays(observed, options.today) > staleAfter,
    isNew: checked !== null && added > checked,
  };
}
