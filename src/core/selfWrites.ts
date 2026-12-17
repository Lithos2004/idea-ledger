/** Remembers a write made by the plugin, so it is not mistaken for an edit by the user. */
export interface SelfWrite {
  /** The file's modified time right after the plugin wrote it. */
  mtime: number;
  /** When the user last really edited the file. */
  edited: number;
}

/** Some file systems round modified times, so allow a small difference. */
const TOLERANCE_MS = 1000;

export function effectiveEdited(record: SelfWrite | undefined, mtime: number): number {
  return record && Math.abs(record.mtime - mtime) <= TOLERANCE_MS ? record.edited : mtime;
}

export function recordSelfWrite(previous: SelfWrite | undefined, mtimeBefore: number, mtimeAfter: number): SelfWrite {
  return { mtime: mtimeAfter, edited: effectiveEdited(previous, mtimeBefore) };
}
