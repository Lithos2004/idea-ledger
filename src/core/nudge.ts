import type { Evidence, Idea } from "./ledger";

/** For each shelved idea, the evidence the user already knew about. Keys and values are note paths. */
export type KnownEvidence = Record<string, string[]>;

export interface Nudge {
  idea: Idea;
  newFor: number;
  newAgainst: number;
}

export function evidencePaths(idea: Idea): string[] {
  return [...new Set([...idea.for, ...idea.against].map((item) => item.path))];
}

/** Starts a record for newly shelved ideas and drops it for ideas back in play. Returns null if nothing changed. */
export function syncShelved(ideas: Idea[], known: KnownEvidence): KnownEvidence | null {
  const next = { ...known };
  let changed = false;
  for (const idea of ideas) {
    const recorded = idea.path in next;
    if (idea.status === "shelved" && !recorded) next[idea.path] = evidencePaths(idea);
    else if (idea.status !== "shelved" && recorded) delete next[idea.path];
    else continue;
    changed = true;
  }
  return changed ? next : null;
}

/** Follows a renamed idea or evidence note. Returns null if it wasn't in the record. */
export function moveKnownPath(known: KnownEvidence, oldPath: string, newPath: string): KnownEvidence | null {
  let changed = false;
  const follow = (path: string) => {
    if (path !== oldPath) return path;
    changed = true;
    return newPath;
  };
  const next = Object.fromEntries(Object.entries(known).map(([idea, items]) => [follow(idea), items.map(follow)]));
  return changed ? next : null;
}

/** Shelved ideas that have gained evidence the user hasn't considered, most recently touched first. */
export function findNudges(ideas: Idea[], known: KnownEvidence): Nudge[] {
  return ideas
    .flatMap((idea) => {
      const seen = known[idea.path];
      if (idea.status !== "shelved" || !seen) return [];
      const countNew = (items: Evidence[]) => items.filter((item) => !seen.includes(item.path)).length;
      const nudge = { idea, newFor: countNew(idea.for), newAgainst: countNew(idea.against) };
      return nudge.newFor + nudge.newAgainst ? [nudge] : [];
    })
    .sort((a, b) => b.idea.touched - a.idea.touched || a.idea.title.localeCompare(b.idea.title));
}
