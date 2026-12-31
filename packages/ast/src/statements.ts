import type { Expression, ExpressionLocation } from "./expressions.ts";
import type { Token } from "@su-lang/lexer";

/**
 * SuLang statement nodes. Every statement carries a `kind` discriminant and
 * an optional location for error reporting.
 */

export type Statement =
  | VariableDeclaration
  | BlockStatement
  | ExpressionStatement
  | IfStatement
  | WhileStatement
  | ForStatement
  | FunctionDeclaration
  | ReturnStatement
  | ClassDeclaration
  | ImportStatement
  | TryStatement
  | ThrowStatement
  | BreakStatement
  | ContinueStatement;

export interface StatementLocation {
  line: number;
  column: number;
}

export interface VariableDeclaration {
  kind: "VarDecl";
  name: Token;
  isConst: boolean;
  value: Expression | null;
  location: StatementLocation;
}

export interface BlockStatement {
  kind: "Block";
  statements: Statement[];
  location: StatementLocation;
}

export interface ExpressionStatement {
  kind: "Expression";
  expression: Expression;
  location: StatementLocation;
}

export interface IfStatement {
  kind: "If";
  condition: Expression;
  thenBranch: Statement;
  elseBranch: Statement | null;
  location: StatementLocation;
}

export interface WhileStatement {
  kind: "While";
  condition: Expression;
  body: Statement;
  location: StatementLocation;
}

export interface ForStatement {
  kind: "For";
  variable: Token;
  iterable: Expression;
  body: Statement;
  location: StatementLocation;
}

export interface FunctionDeclaration {
  kind: "FunDecl";
  name: Token;
  params: Token[];
  body: BlockStatement;
  location: StatementLocation;
}

export interface ReturnStatement {
  kind: "Return";
  value: Expression | null;
  location: StatementLocation;
}

export interface ClassMethod {
  name: Token;
  params: Token[];
  body: BlockStatement;
}

export interface ClassDeclaration {
  kind: "ClassDecl";
  name: Token;
  methods: ClassMethod[];
  location: StatementLocation;
}

export interface ImportStatement {
  kind: "Import";
  name: Token | null;
  module: Token;
  location: StatementLocation;
}

export interface TryStatement {
  kind: "Try";
  tryBlock: BlockStatement;
  catchParam: Token | null;
  catchBlock: BlockStatement;
  location: StatementLocation;
}

export interface ThrowStatement {
  kind: "Throw";
  value: Expression;
  location: StatementLocation;
}

export interface BreakStatement {
  kind: "Break";
  location: StatementLocation;
}

export interface ContinueStatement {
  kind: "Continue";
  location: StatementLocation;
}

export function locationOf(token: Token): ExpressionLocation {
  return { line: token.line, column: token.column };
}
