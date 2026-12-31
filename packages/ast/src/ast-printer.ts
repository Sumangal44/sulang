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
  FunctionExpression,
  ObjectProperty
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
  ClassMethod,
  ImportStatement,
  BreakStatement,
  ContinueStatement
} from "./statements.ts";
import type { Token } from "@su-lang/lexer";

/**
 * Prints a SuLang AST as an indented, Lisp-like representation. Useful for
 * debugging the parser and for the `su debug` command.
 */

export class AstPrinter {
  print(statements: Statement[]): string {
    const lines = statements.map((stmt) => this.stringifyStatement(stmt));
    return lines.join("\n");
  }

  /* ------------------------------------------------------------------ */
  // Expressions
  /* ------------------------------------------------------------------ */

  private stringifyExpression(node: Expression): string {
    switch (node.kind) {
      case "Literal":
        return this.literalValue(node.value);
      case "Binary":
        return this.parenthesize(node.operator.lexeme, [
          this.stringifyExpression(node.left),
          this.stringifyExpression(node.right)
        ]);
      case "Unary":
        return this.parenthesize(node.operator.lexeme, [
          this.stringifyExpression(node.right)
        ]);
      case "Variable":
        return node.name.lexeme;
      case "Assignment": {
        const op = node.operator ? node.operator.lexeme : "=";
        if (node.object) {
          const prop = node.property
            ? "kind" in node.property
              ? this.stringifyExpression(node.property)
              : node.property.lexeme
            : "?";
          return this.parenthesize(op, [
            this.stringifyExpression(node.object) + "." + prop,
            this.stringifyExpression(node.value)
          ]);
        }
        return this.parenthesize(op, [
          node.name ? node.name.lexeme : "<member>",
          this.stringifyExpression(node.value)
        ]);
      }
      case "Call":
        return this.parenthesize(
          "call",
          [
            this.stringifyExpression(node.callee),
            ...node.arguments.map((a) => this.stringifyExpression(a))
          ]
        );
      case "Range":
        return this.parenthesize("..", [
          this.stringifyExpression(node.start),
          this.stringifyExpression(node.end)
        ]);
      case "Array":
        return this.parenthesize(
          "array",
          node.elements.map((e) => this.stringifyExpression(e))
        );
      case "Object":
        return this.parenthesize(
          "object",
          node.properties.map(
            (p) => `${p.name}: ${this.stringifyExpression(p.value)}`
          )
        );
      case "Member":
        return this.parenthesize(".", [
          this.stringifyExpression(node.object),
          this.stringifyExpression(
            node.computed
              ? (node.property as Expression)
              : ({ kind: "Variable", name: node.property as unknown as Token, location: { line: 0, column: 0 } } as Expression)
          )
        ]);
      case "Function":
        return this.parenthesize(
          "fn",
          [
            ...node.params.map((p) => p.lexeme),
            this.stringifyStatement(node.body)
          ]
        );
    }
  }

  private literalValue(value: string | number | boolean | null): string {
    if (value === null) return "null";
    if (typeof value === "string") return JSON.stringify(value);
    return String(value);
  }

  /* ------------------------------------------------------------------ */
  // Statements
  /* ------------------------------------------------------------------ */

  private stringifyStatement(node: Statement): string {
    switch (node.kind) {
      case "VarDecl":
        return this.parenthesize(
          node.isConst ? "const" : "let",
          [node.name.lexeme, node.value ? this.stringifyExpression(node.value) : "null"]
        );
      case "Block":
        return `block {\n${this.indentBlock(node.statements)}\n}`;
      case "Expression":
        return this.stringifyExpression(node.expression);
      case "If":
        return this.parenthesize("if", [
          this.stringifyExpression(node.condition),
          this.stringifyStatement(node.thenBranch),
          node.elseBranch ? this.stringifyStatement(node.elseBranch) : "null"
        ]);
      case "While":
        return this.parenthesize("while", [
          this.stringifyExpression(node.condition),
          this.stringifyStatement(node.body)
        ]);
      case "For":
        return this.parenthesize("for", [
          node.variable.lexeme,
          this.stringifyExpression(node.iterable),
          this.stringifyStatement(node.body)
        ]);
      case "FunDecl":
        return this.parenthesize("fun", [
          node.name.lexeme,
          ...node.params.map((p) => p.lexeme),
          this.stringifyStatement(node.body)
        ]);
      case "Return":
        return this.parenthesize("return", [
          node.value ? this.stringifyExpression(node.value) : "null"
        ]);
      case "ClassDecl":
        return this.parenthesize("class", [
          node.name.lexeme,
          ...node.methods.map((m) => this.stringifyMethod(m))
        ]);
      case "Import":
        return this.parenthesize("import", [
          node.name ? node.name.lexeme : "default",
          `from "${node.module.lexeme}"`
        ]);
      case "Try":
        return this.parenthesize("try", [
          this.stringifyStatement(node.tryBlock),
          "catch",
          node.catchParam ? node.catchParam.lexeme : "_",
          this.stringifyStatement(node.catchBlock)
        ]);
      case "Throw":
        return this.parenthesize("throw", [this.stringifyExpression(node.value)]);
      case "Break":
        return "break";
      case "Continue":
        return "continue";
    }
  }

  private stringifyMethod(method: ClassMethod): string {
    return this.parenthesize("method", [
      method.name.lexeme,
      ...method.params.map((p) => p.lexeme),
      this.stringifyStatement(method.body)
    ]);
  }

  /* ------------------------------------------------------------------ */
  // Helpers
  /* ------------------------------------------------------------------ */

  private parenthesize(name: string, args: string[]): string {
    return `(${name} ${args.join(" ")})`;
  }

  private indentBlock(statements: Statement[]): string {
    const lines = statements.map((s) => `  ${this.stringifyStatement(s)}`);
    return lines.join("\n");
  }
}
