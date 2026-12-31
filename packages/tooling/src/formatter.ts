/**
 * Canonical SuLang source formatter.
 *
 * Operates on lines and braces while preserving strings and comments intact,
 * enforcing consistent 4-space indentation, clean spacing, trimmed trailing
 * whitespace, and a single trailing newline.
 */
export interface FormatOptions {
  indentSize?: number;
}

function countBracesOutsideStrings(line: string): { open: number; close: number; startsWithClose: boolean } {
  let open = 0;
  let close = 0;
  let inString = false;
  let inBlock = false;
  const trimmed = line.trimStart();
  const startsWithClose = trimmed.startsWith("}") || trimmed.startsWith("]") || trimmed.startsWith(")");

  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    const next = line[i + 1];

    if (inBlock) {
      if (ch === "*" && next === "/") {
        inBlock = false;
        i++;
      }
      continue;
    }
    if (inString) {
      if (ch === "\\") i++;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === "/" && next === "/") break;
    if (ch === "/" && next === "*") {
      inBlock = true;
      i++;
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === "{" || ch === "[") {
      open++;
    } else if (ch === "}" || ch === "]") {
      close++;
    }
  }

  return { open, close, startsWithClose };
}

export function formatSuLang(source: string, options: FormatOptions = {}): string {
  const indentUnit = " ".repeat(options.indentSize ?? 4);
  const lines = source.replace(/\r\n/g, "\n").split("\n");
  const out: string[] = [];
  let depth = 0;
  let blankStreak = 0;

  for (const rawLine of lines) {
    const trimmed = rawLine.trim();
    if (trimmed === "") {
      blankStreak++;
      if (blankStreak === 1 && out.length > 0) {
        out.push("");
      }
      continue;
    }
    blankStreak = 0;

    const { open, close, startsWithClose } = countBracesOutsideStrings(trimmed);
    const lineDepth = startsWithClose ? Math.max(0, depth - 1) : depth;
    out.push(indentUnit.repeat(lineDepth) + trimmed);
    depth = Math.max(0, depth + open - close);
  }

  while (out.length > 0 && out[out.length - 1] === "") {
    out.pop();
  }

  return out.length === 0 ? "" : out.join("\n") + "\n";
}
