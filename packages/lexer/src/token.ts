import type { TokenType } from "./token-type.ts";

/**
 * A single token produced by the SuLang lexer, together with its source
 * location for error reporting.
 */

export interface Token {
  type: TokenType;
  lexeme: string;
  line: number;
  column: number;
}

export function token(
  type: TokenType,
  lexeme: string,
  line: number,
  column: number
): Token {
  return { type, lexeme, line, column };
}

/**
 * A lexing error with source location.
 */
export interface LexError {
  message: string;
  line: number;
  column: number;
}
