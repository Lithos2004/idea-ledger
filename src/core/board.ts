import { ageInDays, type Day } from "./dates";
import { STATUSES, type Idea } from "./ledger";
import { capitalize } from "./text";

export const DEFAULT_STAGES = ["Next", "Building", "Testing", "Paused", "Shipped"];

/** Stages where an idea is meant to be moving, so a quiet spell is worth pointing out. */
const MOVING_STAGES = ["building", "testing"];
const IDLE_AFTER_DAYS = 14;

export interface Column {
  /** The value written to the note when a card lands here. */
  key: string;
  label: string;
  ideas: Idea[];
}

export function statusColumns(ideas: Idea[]): Column[] {
  return STATUSES.map((status) => ({
    key: status,
    label: capitalize(status),
    ideas: newestFirst(ideas.filter((idea) => idea.status === status)),
  }));
}

export function stageColumns(ideas: Idea[], stages: string[]): Column[] {
  const columns: Column[] = stages.map((stage) => ({ key: stage, label: stage, ideas: [] }));
  const unstaged: Column = { key: "", label: "No stage", ideas: [] };
  for (const idea of newestFirst(ideas.filter((candidate) => candidate.status === "active"))) {
    if (!idea.stage) {
      unstaged.ideas.push(idea);
      continue;
    }
    let column = columns.find((candidate) => sameName(candidate.key, idea.stage));
    if (!column) {
      column = { key: idea.stage, label: idea.stage, ideas: [] };
      columns.push(column);
    }
    column.ideas.push(idea);
  }
  return unstaged.ideas.length ? [unstaged, ...columns] : columns;
}

export function parseStages(text: string): string[] {
  const stages: string[] = [];
  for (const name of text.split(",").map((part) => part.trim())) {
    if (name && !stages.some((stage) => sameName(stage, name))) stages.push(name);
  }
  return stages.length ? stages : [...DEFAULT_STAGES];
}

export function isIdle(idea: Idea, now: Day): boolean {
  return (
    idea.status === "active" &&
    MOVING_STAGES.includes(idea.stage.toLowerCase()) &&
    ageInDays(idea.touched, now) > IDLE_AFTER_DAYS
  );
}

function sameName(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

function newestFirst(ideas: Idea[]): Idea[] {
  return [...ideas].sort((a, b) => b.touched - a.touched || b.editedAt - a.editedAt || a.title.localeCompare(b.title));
}
