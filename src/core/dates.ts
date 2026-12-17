/** A calendar day as a whole number, so ages are plain subtraction and never shift with time zones or DST. */
export type Day = number;

const MS_PER_DAY = 86_400_000;

function toDay(year: number, monthIndex: number, date: number): Day {
  return Math.round(Date.UTC(year, monthIndex, date) / MS_PER_DAY);
}

/** The local calendar day of a timestamp in milliseconds. */
export function dayOf(ms: number): Day {
  const d = new Date(ms);
  return toDay(d.getFullYear(), d.getMonth(), d.getDate());
}

export function today(): Day {
  return dayOf(Date.now());
}

/** Reads the date part of a YYYY-MM-DD property value, with or without a time. */
export function parseDay(value: unknown): Day | null {
  if (typeof value !== "string") return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})(?:$|[T\s])/.exec(value.trim());
  if (!match) return null;
  const day = toDay(Number(match[1]), Number(match[2]) - 1, Number(match[3]));
  return formatDay(day) === match[0].slice(0, 10) ? day : null;
}

export function formatDay(day: Day): string {
  return new Date(day * MS_PER_DAY).toISOString().slice(0, 10);
}

export function ageInDays(day: Day, now: Day): number {
  return now - day;
}

/** Reads "90d", "6w", "3m", "1y", a plain number of days, or "never". */
export function parseDuration(value: unknown): number | null {
  if (typeof value === "number") return value >= 0 ? value : null;
  if (typeof value !== "string") return null;
  const text = value.trim().toLowerCase();
  if (text === "never") return Infinity;
  const match = /^(\d+)\s*([dwmy]?)$/.exec(text);
  if (!match) return null;
  const daysPerUnit: Record<string, number> = { "": 1, d: 1, w: 7, m: 30, y: 365 };
  return Number(match[1]) * daysPerUnit[match[2] ?? ""]!;
}

export function relativeDay(day: Day, now: Day): string {
  const age = ageInDays(day, now);
  if (age === 0) return "today";
  if (age === 1) return "yesterday";
  if (age === -1) return "tomorrow";
  return age > 0 ? `${age} days ago` : `in ${-age} days`;
}
