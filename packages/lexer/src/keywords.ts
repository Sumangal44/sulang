import type { TokenType } from "./token-type.ts";

/**
 * SuLang reserved keywords mapped to their token types.
 */
export const KEYWORDS: Record<string, TokenType> = {
  and: "AND",
  or: "OR",
  not: "NOT",
  if: "IF",
  else: "ELSE",
  for: "FOR",
  in: "IN",
  while: "WHILE",
  break: "BREAK",
  continue: "CONTINUE",
  fun: "FUN",
  return: "RETURN",
  class: "CLASS",
  this: "THIS",
  let: "LET",
  const: "CONST",
  true: "TRUE",
  false: "FALSE",
  null: "NULL",
  try: "TRY",
  catch: "CATCH",
  throw: "THROW",
  import: "IMPORT",
  from: "FROM",
  input: "INPUT",
  print: "PRINT",
  println: "PRINTLN"
};
