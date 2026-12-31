/**
 * Operator precedence levels for the SuLang Pratt expression parser.
 * Higher numbers bind tighter.
 */

export const enum Precedence {
  NONE = 0,
  ASSIGNMENT = 1,
  RANGE = 2,
  OR = 3,
  AND = 4,
  EQUALITY = 5,
  COMPARISON = 6,
  TERM = 7,
  FACTOR = 8,
  UNARY = 9,
  CALL = 10,
  PRIMARY = 11
}
