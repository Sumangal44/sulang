/**
 * SuLang parse error with source location. Thrown by the parser during
 * panic-mode recovery and caught by the declaration-level entry point.
 */

export class ParseError extends Error {
  readonly line: number;
  readonly column: number;
  readonly token?: string;

  constructor(message: string, line: number, column: number, token?: string) {
    super(message);
    this.name = "ParseError";
    this.line = line;
    this.column = column;
    this.token = token;
  }
}

export function parseError(
  message: string,
  line: number,
  column: number,
  token?: string
): ParseError {
  return new ParseError(message, line, column, token);
}
