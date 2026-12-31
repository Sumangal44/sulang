import type { Token } from "@su-lang/lexer";
import type { BlockStatement } from "./statements.ts";

/**
 * SuLang expression nodes. Every expression carries a `kind` discriminant
 * and an optional `location` (the token that started the expression) for
 * error reporting.
 */

export interface ExpressionLocation {
  line: number;
  column: number;
}

export type Expression =
  | LiteralExpression
  | BinaryExpression
  | UnaryExpression
  | VariableExpression
  | AssignmentExpression
  | CallExpression
  | RangeExpression
  | ArrayExpression
  | ObjectExpression
  | MemberExpression
  | FunctionExpression;

export interface LiteralExpression {
  kind: "Literal";
  value: string | number | boolean | null;
  location: ExpressionLocation;
}

export interface BinaryExpression {
  kind: "Binary";
  left: Expression;
  operator: Token;
  right: Expression;
  location: ExpressionLocation;
}

export interface UnaryExpression {
  kind: "Unary";
  operator: Token;
  right: Expression;
  location: ExpressionLocation;
}

export interface VariableExpression {
  kind: "Variable";
  name: Token;
  location: ExpressionLocation;
}

export interface AssignmentExpression {
  kind: "Assignment";
  name: Token | null;
  // When set, this is a member assignment (obj.prop = value or arr[i] = value)
  // rather than a plain variable assignment.
  object: Expression | null;
  property: Token | Expression | null;
  computed: boolean;
  /** Assignment operator: "=", "+=", "-=", "*=", or "/=". Defaults to "=". */
  operator?: Token;
  value: Expression;
  location: ExpressionLocation;
}

export interface CallExpression {
  kind: "Call";
  callee: Expression;
  arguments: Expression[];
  location: ExpressionLocation;
}

export interface RangeExpression {
  kind: "Range";
  start: Expression;
  end: Expression;
  location: ExpressionLocation;
}

export interface ArrayExpression {
  kind: "Array";
  elements: Expression[];
  location: ExpressionLocation;
}

export interface ObjectProperty {
  name: string;
  value: Expression;
}

export interface ObjectExpression {
  kind: "Object";
  properties: ObjectProperty[];
  location: ExpressionLocation;
}

export interface MemberExpression {
  kind: "Member";
  object: Expression;
  property: Expression | Token;
  computed: boolean;
  location: ExpressionLocation;
}

export interface FunctionExpression {
  kind: "Function";
  params: Token[];
  body: BlockStatement;
  location: ExpressionLocation;
}
