import { describe, expect, it } from "vitest";
import { DEFAULT_STAGES, isIdle, parseStages, stageColumns, statusColumns } from "../src/core/board";
import { parseDay } from "../src/core/dates";
import { buildLedger, type Frontmatter } from "../src/core/ledger";

const TODAY = parseDay("2026-12-17")!;
const make = (title: string, frontmatter: Frontmatter, edited = "2026-12-01") =>
  buildLedger(
    [{ path: `${title}.md`, title, frontmatter, tags: [], edited: new Date(`${edited}T12:00:00`).getTime() }],
    [],
    { today: TODAY, staleAfterDays: 180 },
  )[0]!;
const layout = (columns: { label: string; ideas: { title: string }[] }[]) =>
  Object.fromEntries(columns.map((c) => [c.label, c.ideas.map((i) => i.title)]));

describe("status columns", () => {
  it("shows every status in order, with unknown ones under exploring, most recent first", () => {
    const columns = statusColumns([
      make("Old", { status: "exploring" }, "2026-01-01"),
      make("Reviewed", { status: "reviewed" }),
      make("Shelved", { status: "shelved" }),
    ]);
    expect(columns.map((c) => c.label)).toEqual(["Exploring", "Active", "Shelved", "Dropped", "Done"]);
    expect(layout(columns)).toMatchObject({ Exploring: ["Reviewed", "Old"], Active: [], Shelved: ["Shelved"] });
  });
});

describe("stage columns", () => {
  it("shows only active ideas, matching stages regardless of case", () => {
    const columns = stageColumns(
      [make("A", { status: "active", stage: "building" }), make("B", { status: "shelved", stage: "Building" })],
      DEFAULT_STAGES,
    );
    expect(columns.map((c) => c.label)).toEqual(DEFAULT_STAGES);
    expect(layout(columns).Building).toEqual(["A"]);
  });
  it("never loses an active idea with no stage or an unknown one", () => {
    const columns = stageColumns(
      [make("None", { status: "active" }), make("Odd", { status: "active", stage: "Design" }), make("Odd2", { status: "active", stage: "design" })],
      ["Next"],
    );
    expect(columns.map((c) => [c.key, c.label])).toEqual([["", "No stage"], ["Next", "Next"], ["Design", "Design"]]);
    expect(layout(columns)).toMatchObject({ "No stage": ["None"], Design: ["Odd", "Odd2"] });
  });
});

describe("stage names", () => {
  it("reads a comma-separated list, dropping blanks and repeats", () => {
    expect(parseStages(" Next, Doing,,doing , Done ")).toEqual(["Next", "Doing", "Done"]);
    expect(parseStages(" , ")).toEqual(DEFAULT_STAGES);
  });
});

describe("idle badge", () => {
  it("applies after 14 days, only to active ideas in Building or Testing", () => {
    const idle = (fm: Frontmatter, edited: string) => isIdle(make("A", fm, edited), TODAY);
    expect(idle({ status: "active", stage: "Building" }, "2026-12-02")).toBe(true);
    expect(idle({ status: "active", stage: "Building" }, "2026-12-03")).toBe(false);
    expect(idle({ status: "active", stage: "Paused" }, "2026-01-01")).toBe(false);
    expect(idle({ status: "shelved", stage: "Building" }, "2026-01-01")).toBe(false);
    expect(idle({ status: "active", stage: "Testing", last_surfaced: "2026-12-16" }, "2026-01-01")).toBe(false);
  });
});
