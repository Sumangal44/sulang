import type {
  Expression,
  LiteralExpression,
  BinaryExpression,
  UnaryExpression,
  VariableExpression,
  AssignmentExpression,
  CallExpression,
  RangeExpression,
  ArrayExpression,
  ObjectExpression,
  MemberExpression,
  FunctionExpression
} from "./expressions.ts";
import type {
  Statement,
  VariableDeclaration,
  BlockStatement,
  ExpressionStatement,
  IfStatement,
  WhileStatement,
  ForStatement,
  FunctionDeclaration,
  ReturnStatement,
  ClassDeclaration,
  ImportStatement,
  TryStatement,
  ThrowStatement,
  BreakStatement,
  ContinueStatement,
  ClassMethod
} from "./statements.ts";

/**
 * Visitor pattern for the SuLang AST. Implement this interface to traverse
 * and transform AST nodes. Each `visit*` method receives the node and an
 * optional context value that is threaded through the traversal.
 */

export interface Visitor<C, R> {
  // Expressions
  visitLiteral(node: LiteralExpression, context: C): R;
  visitBinary(node: BinaryExpression, context: C): R;
  visitUnary(node: UnaryExpression, context: C): R;
  visitVariable(node: VariableExpression, context: C): R;
  visitAssignment(node: AssignmentExpression, context: C): R;
  visitCall(node: CallExpression, context: C): R;
  visitRange(node: RangeExpression, context: C): R;
  visitArray(node: ArrayExpression, context: C): R;
  visitObject(node: ObjectExpression, context: C): R;
  visitMember(node: MemberExpression, context: C): R;
  visitFunction(node: FunctionExpression, context: C): R;

  // Statements
  visitVarDecl(node: VariableDeclaration, context: C): R;
  visitBlock(node: BlockStatement, context: C): R;
  visitExpression(node: ExpressionStatement, context: C): R;
  visitIf(node: IfStatement, context: C): R;
  visitWhile(node: WhileStatement, context: C): R;
  visitFor(node: ForStatement, context: C): R;
  visitFunDecl(node: FunctionDeclaration, context: C): R;
  visitReturn(node: ReturnStatement, context: C): R;
  visitClassDecl(node: ClassDeclaration, context: C): R;
  visitImport(node: ImportStatement, context: C): R;
  visitTry(node: TryStatement, context: C): R;
  visitThrow(node: ThrowStatement, context: C): R;
  visitBreak(node: BreakStatement, context: C): R;
  visitContinue(node: ContinueStatement, context: C): R;
}

export interface ExpressionVisitor<C, R> extends Visitor<C, R> {}

export interface StatementVisitor<C, R> extends Visitor<C, R> {}

/**
 * Accept helper used by nodes (optional). Kept separate so the AST stays
 * dependency-free; consumers implement traversal where needed.
 */
export function acceptExpression<R, C>(
  node: Expression,
  visitor: Visitor<C, R>,
  context: C
): R {
  switch (node.kind) {
    case "Literal":
      return visitor.visitLiteral(node, context);
    case "Binary":
      return visitor.visitBinary(node, context);
    case "Unary":
      return visitor.visitUnary(node, context);
    case "Variable":
      return visitor.visitVariable(node, context);
    case "Assignment":
      return visitor.visitAssignment(node, context);
    case "Call":
      return visitor.visitCall(node, context);
    case "Range":
      return visitor.visitRange(node, context);
    case "Array":
      return visitor.visitArray(node, context);
    case "Object":
      return visitor.visitObject(node, context);
    case "Member":
      return visitor.visitMember(node, context);
    case "Function":
      return visitor.visitFunction(node, context);
  }
}

export function acceptStatement<R, C>(
  node: Statement,
  visitor: Visitor<C, R>,
  context: C
): R {
  switch (node.kind) {
    case "VarDecl":
      return visitor.visitVarDecl(node, context);
    case "Block":
      return visitor.visitBlock(node, context);
    case "Expression":
      return visitor.visitExpression(node, context);
    case "If":
      return visitor.visitIf(node, context);
    case "While":
      return visitor.visitWhile(node, context);
    case "For":
      return visitor.visitFor(node, context);
    case "FunDecl":
      return visitor.visitFunDecl(node, context);
    case "Return":
      return visitor.visitReturn(node, context);
    case "ClassDecl":
      return visitor.visitClassDecl(node, context);
    case "Import":
      return visitor.visitImport(node, context);
    case "Try":
      return visitor.visitTry(node, context);
    case "Throw":
      return visitor.visitThrow(node, context);
    case "Break":
      return visitor.visitBreak(node, context);
    case "Continue":
      return visitor.visitContinue(node, context);
  }
}

export type { ClassMethod };
