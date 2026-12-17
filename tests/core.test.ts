import { describe, expect, it } from "vitest";
import { ageInDays, dayOf, formatDay, parseDay, parseDuration, relativeDay } from "../src/core/dates";
import { buildLedger, type EvidenceSource, type IdeaSource } from "../src/core/ledger";
import { DEFAULT_FILTER, filterIdeas, type ShelfFilter } from "../src/core/filter";
import { effectiveEdited, recordSelfWrite } from "../src/core/selfWrites";
import { fileNameFrom, summarize } from "../src/core/text";

const TODAY = parseDay("2026-12-17")!;
const at = (day: string, hour = 12) => new Date(`${day}T${String(hour).padStart(2, "0")}:00:00`).getTime();

const idea = (over: Partial<IdeaSource> = {}): IdeaSource => ({
  path: "Ideas/A.md", title: "A", frontmatter: { ledger: "idea", status: "exploring" },
  tags: [], edited: at("2026-12-01"), ...over,
});
const evidence = (over: Partial<EvidenceSource> = {}): EvidenceSource => ({
  path: "E1.md", title: "E1", frontmatter: { ledger: "evidence" },
  for: ["Ideas/A.md"], against: [], created: at("2026-12-01"), ...over,
});
const build = (ideas: IdeaSource[], ev: EvidenceSource[] = []) => buildLedger(ideas, ev, { today: TODAY, staleAfterDays: 180 });
const one = (i: IdeaSource, ev: EvidenceSource[] = []) => build([i], ev)[0]!;

describe("dates", () => {
  it("reads a property date as a local calendar day", () => {
    expect(formatDay(parseDay("2026-12-17")!)).toBe("2026-12-17");
    expect(dayOf(at("2026-12-17", 23))).toBe(parseDay("2026-12-17"));
    expect(dayOf(at("2026-12-17", 0))).toBe(parseDay("2026-12-17"));
  });
  it("accepts date-times and rejects junk and impossible dates", () => {
    expect(parseDay("2026-12-17T09:30")).toBe(parseDay("2026-12-17"));
    for (const bad of ["soon", "", null, undefined, 5, "2026-02-31", "2026-13-01"]) expect(parseDay(bad)).toBeNull();
  });
  it("counts whole days across a daylight saving change", () => {
    expect(ageInDays(parseDay("2026-03-07")!, parseDay("2026-03-09")!)).toBe(2);
  });
  it("parses stale ages", () => {
    expect(parseDuration("90d")).toBe(90);
    expect(parseDuration("2w")).toBe(14);
    expect(parseDuration("6m")).toBe(180);
    expect(parseDuration("1y")).toBe(365);
    expect(parseDuration(45)).toBe(45);
    expect(parseDuration("45")).toBe(45);
    expect(parseDuration("never")).toBe(Infinity);
    expect(parseDuration("whenever")).toBeNull();
    expect(parseDuration(-3)).toBeNull();
  });
  it("describes days relative to today", () => {
    expect(relativeDay(TODAY, TODAY)).toBe("today");
    expect(relativeDay(TODAY - 1, TODAY)).toBe("yesterday");
    expect(relativeDay(TODAY - 12, TODAY)).toBe("12 days ago");
    expect(relativeDay(TODAY + 3, TODAY)).toBe("in 3 days");
  });
});

describe("ledger", () => {
  it("tallies evidence, counting one note for several ideas", () => {
    const b = idea({ path: "B.md", title: "B" });
    const [a, second] = build([idea(), b], [
      evidence({ against: ["B.md"] }),
      evidence({ path: "E2.md" }),
    ]);
    expect([a!.for.length, a!.against.length]).toEqual([2, 0]);
    expect([second!.for.length, second!.against.length]).toEqual([0, 1]);
  });
  it("counts a note once when it lists the same idea twice", () => {
    expect(one(idea(), [evidence({ for: ["Ideas/A.md", "Ideas/A.md"] })]).for).toHaveLength(1);
  });
  it("ignores links to notes that are not ideas", () => {
    expect(one(idea(), [evidence({ for: ["Nowhere.md"] })]).for).toHaveLength(0);
  });
  it("flags stale evidence from observed, then creation time, with a per-note override", () => {
    const stale = (e: EvidenceSource) => one(idea(), [e]).staleCount;
    expect(stale(evidence({ frontmatter: { observed: "2026-01-01" } }))).toBe(1);
    expect(stale(evidence({ created: at("2026-01-01") }))).toBe(1);
    expect(stale(evidence({ created: at("2026-01-01"), frontmatter: { observed: "2026-12-10" } }))).toBe(0);
    expect(stale(evidence({ frontmatter: { observed: "2026-12-01", stale_after: "7d" } }))).toBe(1);
    expect(stale(evidence({ frontmatter: { observed: "2020-01-01", stale_after: "never" } }))).toBe(0);
  });
  it("is not stale on the last day of its stale age", () => {
    const e = (observed: string) => one(idea(), [evidence({ frontmatter: { observed, stale_after: 7 } })]).staleCount;
    expect(e("2026-12-10")).toBe(0);
    expect(e("2026-12-09")).toBe(1);
  });
  it("marks evidence added after the last check, using the linked date when there is one", () => {
    const i = idea({ frontmatter: { last_checked: "2026-12-10" } });
    const newCount = (e: EvidenceSource) => one(i, [e]).newCount;
    expect(newCount(evidence({ created: at("2026-12-11") }))).toBe(1);
    expect(newCount(evidence({ created: at("2026-12-09") }))).toBe(0);
    expect(newCount(evidence({ created: at("2025-01-01"), frontmatter: { linked: "2026-12-12" } }))).toBe(1);
    expect(newCount(evidence({ created: at("2026-12-10") }))).toBe(0);
  });
  it("does not mark evidence new when the idea was never checked", () => {
    const result = one(idea(), [evidence()]);
    expect(result.newCount).toBe(0);
    expect(result.checked).toBeNull();
  });
  it("uses the later of edited and surfaced as last touched", () => {
    const surfaced = one(idea({ frontmatter: { last_surfaced: "2026-12-15" } }));
    expect([surfaced.touched, surfaced.touchedBy]).toEqual([parseDay("2026-12-15"), "surfaced"]);
    const edited = one(idea({ frontmatter: { last_surfaced: "2026-11-15" } }));
    expect([edited.touched, edited.touchedBy]).toEqual([parseDay("2026-12-01"), "edited"]);
  });
  it("treats missing and unknown statuses as exploring but keeps the original text", () => {
    expect(one(idea({ frontmatter: {} })).status).toBe("exploring");
    const reviewed = one(idea({ frontmatter: { status: "reviewed" } }));
    expect([reviewed.status, reviewed.rawStatus]).toEqual(["exploring", "reviewed"]);
    expect(one(idea({ frontmatter: { status: " Shelved " } })).status).toBe("shelved");
  });
  it("orders evidence newest first", () => {
    const r = one(idea(), [
      evidence({ path: "old.md", frontmatter: { observed: "2026-01-01" } }),
      evidence({ path: "new.md", frontmatter: { observed: "2026-12-01" } }),
    ]);
    expect(r.for.map((e) => e.path)).toEqual(["new.md", "old.md"]);
  });
});

describe("shelf filter", () => {
  const ideas = build([
    idea({ path: "recent.md", title: "Recent", tags: ["#app"] }),
    idea({ path: "old.md", title: "Old", edited: at("2026-06-01") }),
    idea({ path: "oldSurfaced.md", title: "Surfaced", edited: at("2026-06-01"), frontmatter: { last_surfaced: "2026-12-16", verdict: "Build it" } }),
    idea({ path: "shelved.md", title: "Shelved", frontmatter: { status: "shelved" } }),
    idea({ path: "oldShelved.md", title: "Old shelved", edited: at("2026-06-01"), frontmatter: { status: "shelved" } }),
  ]);
  const run = (over: Partial<ShelfFilter> = {}) => {
    const r = filterIdeas(ideas, { ...DEFAULT_FILTER, ...over }, TODAY);
    return { titles: r.shown.map((i) => i.title), hidden: r.hidden };
  };

  it("defaults to the last 30 days, newest first, counting shelved ideas as hidden", () => {
    expect(run()).toEqual({ titles: ["Surfaced", "Recent"], hidden: 1 });
  });
  it("includes the day exactly at the edge of the window", () => {
    const edge = build([idea({ edited: at("2026-11-17") }), idea({ path: "x.md", edited: at("2026-11-16") })]);
    expect(filterIdeas(edge, DEFAULT_FILTER, TODAY).shown).toHaveLength(1);
  });
  it("filters on edited or surfaced alone", () => {
    expect(run({ basis: "edited" }).titles).toEqual(["Recent"]);
    expect(run({ basis: "surfaced" }).titles).toEqual(["Surfaced"]);
  });
  it("shows every date, including never surfaced, for all time", () => {
    expect(run({ window: "all", basis: "surfaced" }).titles).toHaveLength(3);
  });
  it("supports inclusive and open-ended custom ranges", () => {
    expect(run({ window: "custom", from: "2026-06-01", to: "2026-06-01" }).titles).toEqual(["Old"]);
    expect(run({ window: "custom", from: "2026-12-01", to: "" }).titles).toEqual(["Surfaced", "Recent"]);
  });
  it("searches title and verdict and filters by tag", () => {
    expect(run({ text: "BUILD" }).titles).toEqual(["Surfaced"]);
    expect(run({ text: "rec" }).titles).toEqual(["Recent"]);
    expect(run({ tag: "#app" })).toEqual({ titles: ["Recent"], hidden: 0 });
  });
});

describe("the plugin's own writes", () => {
  it("does not count its own write as an edit, but counts a later one", () => {
    const record = recordSelfWrite(undefined, 1_000_000, 5_000_000);
    expect(effectiveEdited(record, 5_000_000)).toBe(1_000_000);
    expect(effectiveEdited(record, 5_000_400)).toBe(1_000_000);
    expect(effectiveEdited(record, 5_060_000)).toBe(5_060_000);
    expect(effectiveEdited(undefined, 7)).toBe(7);
  });
  it("keeps the real edit time through several writes in a row", () => {
    const first = recordSelfWrite(undefined, 1_000_000, 5_000_000);
    const second = recordSelfWrite(first, 5_000_000, 9_000_000);
    expect(effectiveEdited(second, 9_000_000)).toBe(1_000_000);
  });
});

describe("text", () => {
  it("takes the first real line as the summary", () => {
    expect(summarize("---\nledger: evidence\n---\n\n# Title\n\n- **Users** want [[Page|this]]\nmore", "x")).toBe("Users want this");
    expect(summarize("---\na: 1\n---\n", "Fallback")).toBe("Fallback");
    expect(summarize("> See [docs](https://a.b)", "x")).toBe("See docs");
  });
  it("makes safe file names", () => {
    expect(fileNameFrom('What: a/b "test"? [[x]] #1')).toBe("What a b test x 1");
    expect(fileNameFrom("...")).toBe("");
    expect(fileNameFrom("word ".repeat(40)).length).toBeLessThanOrEqual(80);
  });
});
