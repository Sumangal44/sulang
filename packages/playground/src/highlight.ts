import { Lexer, type TokenType } from "@su-lang/lexer";

const KEYWORD_TYPES = new Set<TokenType>([
  "AND",
  "OR",
  "NOT",
  "IF",
  "ELSE",
  "FOR",
  "WHILE",
  "IN",
  "BREAK",
  "CONTINUE",
  "FUN",
  "RETURN",
  "CLASS",
  "THIS",
  "LET",
  "CONST",
  "TRY",
  "CATCH",
  "THROW",
  "IMPORT",
  "FROM"
]);

const BUILTIN_TYPES = new Set<TokenType>(["PRINT", "PRINTLN", "INPUT"]);
const LITERAL_TYPES = new Set<TokenType>(["TRUE", "FALSE", "NULL"]);

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function classify(type: TokenType): string {
  if (KEYWORD_TYPES.has(type)) return "su-tok-keyword";
  if (BUILTIN_TYPES.has(type)) return "su-tok-builtin";
  if (LITERAL_TYPES.has(type)) return "su-tok-literal";
  if (type === "NUMBER") return "su-tok-number";
  if (type === "STRING") return "su-tok-string";
  if (type === "IDENTIFIER") return "su-tok-ident";
  return "su-tok-punct";
}

/**
 * Highlights SuLang source code into safe HTML-escaped spans using the real
 * SuLang lexer token types while preserving original whitespace and comments.
 */
export function highlightSuLang(source: string): string {
  const { tokens } = new Lexer(source).scanTokens();
  const lines = source.split("\n");
  const lineOffsets: number[] = [0];
  for (let i = 0; i < lines.length - 1; i++) {
    lineOffsets.push(lineOffsets[i] + lines[i].length + 1);
  }

  let cursor = 0;
  const parts: string[] = [];

  for (const tok of tokens) {
    if (tok.type === "EOF") break;
    const baseOffset = lineOffsets[tok.line - 1] ?? source.length;
    const start = baseOffset + (tok.column - 1);
    if (start < cursor) continue;

    // Preserve gap (whitespace and comments).
    if (start > cursor) {
      const gap = source.slice(cursor, start);
      if (gap.includes("//") || gap.includes("/*")) {
        parts.push(`<span class="su-tok-comment">${escapeHtml(gap)}</span>`);
      } else {
        parts.push(escapeHtml(gap));
      }
    }

    let rawLength = tok.lexeme.length;
    if (tok.type === "STRING") {
      // Find matching closing quote in source so escape sequences preserve exact source slice.
      let end = start + 1;
      while (end < source.length) {
        if (source[end] === "\\") {
          end += 2;
        } else if (source[end] === '"') {
          end++;
          break;
        } else {
          end++;
        }
      }
      rawLength = end - start;
    }

    const raw = source.slice(start, start + rawLength);
    parts.push(`<span class="${classify(tok.type)}">${escapeHtml(raw)}</span>`);
    cursor = start + rawLength;
  }

  if (cursor < source.length) {
    const tail = source.slice(cursor);
    if (tail.includes("//") || tail.includes("/*")) {
      parts.push(`<span class="su-tok-comment">${escapeHtml(tail)}</span>`);
    } else {
      parts.push(escapeHtml(tail));
    }
  }

  return parts.join("");
}
