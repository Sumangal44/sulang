/**
 * Operator precedence levels for the SuLang Pratt expression parser.
 * Higher numbers bind tighter.
 */

export const enum Precedence {
  NONE = 0,
  ASSIGNMENT = 1,
  OR = 2,
  AND = 3,
  EQUALITY = 4,
  COMPARISON = 5,
  RANGE = 6,
  TERM = 7,
  FACTOR = 8,
  UNARY = 9,
  EXPONENT = 10,
  CALL = 11,
  PRIMARY = 12
}
