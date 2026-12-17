const MAX_SUMMARY = 200;
const MAX_FILE_NAME = 80;

/** The first line of real text in a note, without Markdown markup. */
export function summarize(content: string, fallback: string): string {
  const body = content.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, "");
  for (const line of body.split(/\r?\n/)) {
    if (/^\s*#{1,6}\s/.test(line)) continue;
    const text = stripMarkup(line);
    if (text) return text.length > MAX_SUMMARY ? `${text.slice(0, MAX_SUMMARY - 1).trimEnd()}…` : text;
  }
  return fallback;
}

function stripMarkup(line: string): string {
  return line
    .replace(/^\s*(?:(?:>|[-*+]|\d+[.)])\s+)*(?:\[.\]\s+)?/, "")
    .replace(/!?\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, "$1")
    .replace(/!?\[([^\]]*)\]\([^)]*\)/g, "$1")
    .replace(/(\*\*|__|==|~~|`)/g, "")
    .trim();
}

/** Turns free text into a name that is safe on every platform and inside a wikilink. */
export function fileNameFrom(text: string): string {
  return text
    .replace(/[\\/:*?"<>|#^[\]\r\n\t]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, MAX_FILE_NAME)
    .replace(/^[.\s]+|[.\s]+$/g, "");
}

export function capitalize(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}
