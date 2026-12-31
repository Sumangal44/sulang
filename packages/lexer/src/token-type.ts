/**
 * SuLang token types.
 *
 * Every token produced by the lexer carries one of these types. Single-character
 * tokens use the character itself as their type for convenience.
 */

export type TokenType =
  // Single-character tokens.
  | "("
  | ")"
  | "{"
  | "}"
  | "["
  | "]"
  | ","
  | "."
  | "-"
  | "+"
  | ";"
  | ":"
  | "/"
  | "*"
  | "%"
  | "**"
  // One or two character tokens.
  | "!"
  | "!="
  | "="
  | "=="
  | ">"
  | ">="
  | "<"
  | "<="
  | "+="
  | "-="
  | "*="
  | "/="
  | ".."
  // Literals.
  | "IDENTIFIER"
  | "STRING"
  | "NUMBER"
  // Keywords.
  | "AND"
  | "OR"
  | "NOT"
  | "IF"
  | "ELSE"
  | "FOR"
  | "WHILE"
  | "IN"
  | "BREAK"
  | "CONTINUE"
  | "FUN"
  | "RETURN"
  | "CLASS"
  | "THIS"
  | "LET"
  | "CONST"
  | "TRUE"
  | "FALSE"
  | "NULL"
  | "TRY"
  | "CATCH"
  | "THROW"
  | "IMPORT"
  | "FROM"
  | "INPUT"
  | "PRINT"
  | "PRINTLN"
  // End of file / errors.
  | "EOF"
  | "ERROR";
