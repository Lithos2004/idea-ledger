import { describe, expect, it } from "vitest";
import { parseDay } from "../src/core/dates";
import { buildLedger } from "../src/core/ledger";
import { findNudges, moveKnownPath, syncShelved } from "../src/core/nudge";

/** Builds ideas from "name: [status, evidence for, evidence against]". */
const ledger = (spec: Record<string, [string, string[]?, string[]?]>) => {
  const day = new Date("2026-12-17T12:00:00").getTime();
  const evidence = Object.entries(spec).flatMap(([name, [, pro = [], con = []]]) => [
    ...pro.map((path) => ({ path, for: [name], against: [] as string[] })),
    ...con.map((path) => ({ path, for: [] as string[], against: [name] })),
  ]);
  return buildLedger(
    Object.entries(spec).map(([path, [status]]) => ({ path, title: path, frontmatter: { status }, tags: [], edited: day })),
    evidence.map((item) => ({ ...item, title: item.path, frontmatter: {}, created: day })),
    { today: parseDay("2026-12-17")!, staleAfterDays: 180 },
  );
};

describe("remembering evidence at shelving", () => {
  it("records what an idea had when it is first seen shelved, then leaves it alone", () => {
    const first = syncShelved(ledger({ A: ["shelved", ["e1"]], B: ["active", ["e2"]] }), {});
    expect(first).toEqual({ A: ["e1"] });
    expect(syncShelved(ledger({ A: ["shelved", ["e1", "e3"]] }), first!)).toBeNull();
  });
  it("forgets an idea once it leaves shelved, so shelving it again starts fresh", () => {
    expect(syncShelved(ledger({ A: ["exploring", ["e1"]] }), { A: [] })).toEqual({});
  });
  it("keeps the record when an idea is missing from the index for a moment", () => {
    expect(syncShelved([], { A: ["e1"] })).toBeNull();
  });
  it("follows renames of ideas and evidence", () => {
    expect(moveKnownPath({ A: ["e1", "e2"] }, "A", "B")).toEqual({ B: ["e1", "e2"] });
    expect(moveKnownPath({ A: ["e1", "e2"] }, "e1", "e9")).toEqual({ A: ["e9", "e2"] });
    expect(moveKnownPath({ A: ["e1"] }, "x", "y")).toBeNull();
  });
});

describe("nudges", () => {
  it("lists shelved ideas with evidence added since, split by side", () => {
    const ideas = ledger({ A: ["shelved", ["e1", "e2"], ["e3"]], B: ["shelved", ["e4"]] });
    const nudges = findNudges(ideas, { A: ["e1"], B: ["e4"] });
    expect(nudges.map((n) => [n.idea.title, n.newFor, n.newAgainst])).toEqual([["A", 1, 1]]);
  });
  it("leaves dropped ideas and ideas with no record quiet", () => {
    expect(findNudges(ledger({ A: ["dropped", ["e1"]], B: ["shelved", ["e2"]] }), { A: [] })).toEqual([]);
  });
});
