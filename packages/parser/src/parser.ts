import type { Token, TokenType } from "@su-lang/lexer";
import type {
  Expression,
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
  ContinueStatement,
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
} from "@su-lang/ast";
import { ParseError } from "./parser-error.ts";
import { Precedence } from "./precedence.ts";

/**
 * Result of parsing: a list of statements and any parse errors encountered.
 */
export interface ParseResult {
  statements: Statement[];
  errors: ParseError[];
}

/**
 * SuLang parser.
 *
 * Recursive descent for statements, precedence-climbing (Pratt-style) for
 * expressions. Reports errors and attempts panic-mode recovery at statement
 * boundaries so a single syntax error does not abort the whole file.
 */
export class Parser {
  private tokens: Token[];
  private current = 0;
  private errors: ParseError[] = [];
  private hadError = false;

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  parse(): ParseResult {
    const statements: Statement[] = [];
    while (!this.isAtEnd()) {
      const stmt = this.declaration();
      if (stmt) statements.push(stmt);
      // Tolerate stray semicolons between statements.
      this.match(";");
    }
    return { statements, errors: this.errors };
  }

  /* ------------------------------------------------------------------ */
  // Declarations
  /* ------------------------------------------------------------------ */

  private declaration(): Statement | null {
    try {
      if (this.match("FUN")) return this.functionDeclaration();
      if (this.match("CLASS")) return this.classDeclaration();
      if (this.match("IMPORT")) return this.importDeclaration();
      if (this.match("LET", "CONST")) return this.varDeclaration();
      return this.statement();
    } catch (error) {
      if (error instanceof ParseError) {
        this.hadError = true;
        this.errors.push(error);
        this.synchronize();
        return null;
      }
      throw error;
    }
  }

  private varDeclaration(): VariableDeclaration | null {
    const isConst = this.previous().type === "CONST";
    const name = this.consume("IDENTIFIER", "Expect variable name.");

    let value: Expression | null = null;
    if (this.match("=")) {
      value = this.expression();
    }

    this.match(";");

    return {
      kind: "VarDecl",
      name,
      isConst,
      value,
      location: { line: name.line, column: name.column }
    };
  }

  private functionDeclaration(): FunctionDeclaration | null {
    const name = this.consume("IDENTIFIER", "Expect function name.");
    this.consume("(", "Expect '(' after function name.");
    const params: Token[] = [];
    if (!this.check(")")) {
      do {
        if (params.length >= 8) {
          this.errorAtCurrent("Cannot have more than 8 parameters.");
        }
        params.push(this.consume("IDENTIFIER", "Expect parameter name."));
      } while (this.match(","));
    }
    this.consume(")", "Expect ')' after parameters.");
    this.consume("{", "Expect '{' before function body.");
    const body = this.blockStatement();
    this.match(";");

    return {
      kind: "FunDecl",
      name,
      params,
      body,
      location: { line: name.line, column: name.column }
    };
  }

  private classDeclaration(): ClassDeclaration | null {
    const name = this.consume("IDENTIFIER", "Expect class name.");
    this.consume("{", "Expect '{' before class body.");
    const methods: ClassMethod[] = [];
    while (!this.check("}") && !this.isAtEnd()) {
      this.consume("FUN", "Expect 'fun' before method name.");
      const methodName = this.consume("IDENTIFIER", "Expect method name.");
      this.consume("(", "Expect '(' after method name.");
      const params: Token[] = [];
      if (!this.check(")")) {
        do {
          params.push(this.consume("IDENTIFIER", "Expect parameter name."));
        } while (this.match(","));
      }
      this.consume(")", "Expect ')' after parameters.");
      this.consume("{", "Expect '{' before method body.");
      const body = this.blockStatement();
      methods.push({ name: methodName, params, body });
    }
    this.consume("}", "Expect '}' after class body.");
    this.match(";");

    return {
      kind: "ClassDecl",
      name,
      methods,
      location: { line: name.line, column: name.column }
    };
  }

  private importDeclaration(): ImportStatement | null {
    let name: Token | null = null;
    if (this.check("IDENTIFIER")) {
      name = this.advance();
    }
    this.consume("FROM", "Expect 'from' after import name.");
    const module = this.consume("STRING", "Expect module path string.");
    this.match(";");
    return {
      kind: "Import",
      name,
      module,
      location: { line: module.line, column: module.column }
    };
  }

  /* ------------------------------------------------------------------ */
  // Statements
  /* ------------------------------------------------------------------ */

  private statement(): Statement {
    if (this.match("IF")) return this.ifStatement();
    if (this.match("WHILE")) return this.whileStatement();
    if (this.match("FOR")) return this.forStatement();
    if (this.match("PRINT", "PRINTLN")) return this.printStatement();
    if (this.match("INPUT")) return this.inputStatement();
    if (this.match("RETURN")) return this.returnStatement();
    if (this.match("BREAK")) {
      this.match(";");
      return { kind: "Break", location: this.locationOf(this.previous()) };
    }
    if (this.match("CONTINUE")) {
      this.match(";");
      return { kind: "Continue", location: this.locationOf(this.previous()) };
    }
    if (this.match("{")) return this.blockStatement();
    return this.expressionStatement();
  }

  private blockStatement(): BlockStatement {
    const statements: Statement[] = [];
    while (!this.check("}") && !this.isAtEnd()) {
      const stmt = this.declaration();
      if (stmt) statements.push(stmt);
    }
    this.consume("}", "Expect '}' after block.");
    return {
      kind: "Block",
      statements,
      location: this.locationOf(this.previous())
    };
  }

  private ifStatement(): IfStatement {
    // if condition { ... } else { ... }  (no parentheses)
    const condition = this.expression();
    const thenBranch = this.statement();
    let elseBranch: Statement | null = null;
    if (this.match("ELSE")) {
      elseBranch = this.statement();
    }
    return {
      kind: "If",
      condition,
      thenBranch,
      elseBranch,
      location: this.locationOf(this.previous())
    };
  }

  private whileStatement(): WhileStatement {
    // while condition { ... }  (no parentheses)
    const condition = this.expression();
    const body = this.statement();
    return {
      kind: "While",
      condition,
      body,
      location: this.locationOf(this.previous())
    };
  }

  private forStatement(): ForStatement {
    // for i in 1..10 { ... }
    const variable = this.consume("IDENTIFIER", "Expect loop variable name.");
    this.consume("IN", "Expect 'in' after loop variable.");
    const iterable = this.expression();
    this.consume("{", "Expect '{' before for body.");
    const body = this.blockStatement();
    return {
      kind: "For",
      variable,
      iterable,
      body,
      location: this.locationOf(this.previous())
    };
  }

  private printStatement(): ExpressionStatement {
    const isLn = this.previous().type === "PRINTLN";
    const value = this.expression();
    this.match(";");
    return {
      kind: "Expression",
      expression: {
        kind: "Call",
        callee: {
          kind: "Variable",
          name: {
            type: "IDENTIFIER",
            lexeme: isLn ? "println" : "print",
            line: 0,
            column: 0
          },
          location: { line: 0, column: 0 }
        },
        arguments: [value],
        location: { line: 0, column: 0 }
      },
      location: { line: 0, column: 0 }
    };
  }

  private inputStatement(): ExpressionStatement {
    const value = this.expression();
    this.match(";");
    return {
      kind: "Expression",
      expression: {
        kind: "Call",
        callee: {
          kind: "Variable",
          name: { type: "IDENTIFIER", lexeme: "input", line: 0, column: 0 },
          location: { line: 0, column: 0 }
        },
        arguments: [value],
        location: { line: 0, column: 0 }
      },
      location: { line: 0, column: 0 }
    };
  }

  private returnStatement(): ReturnStatement {
    let value: Expression | null = null;
    if (!this.check(";") && !this.check("}") && !this.isAtEnd()) {
      value = this.expression();
    }
    this.match(";");
    return {
      kind: "Return",
      value,
      location: this.locationOf(this.previous())
    };
  }

  private expressionStatement(): ExpressionStatement {
    const expression = this.expression();
    this.match(";");
    return {
      kind: "Expression",
      expression,
      location: expression.location
    };
  }

  /* ------------------------------------------------------------------ */
  // Expressions (Pratt / precedence climbing)
  /* ------------------------------------------------------------------ */

  private expression(): Expression {
    return this.assignment();
  }

  private assignment(): Expression {
    const expr = this.or();

    if (this.match("=", "+=", "-=", "*=", "/=")) {
      const equals = this.previous();
      const value = this.assignment();
      const op = equals.lexeme;

      if (expr.kind === "Variable") {
        let assigned = value;
        // Compound assignment: x += y  becomes  x = x + y.
        if (op === "+=") {
          assigned = { kind: "Binary", left: expr, operator: { ...equals, lexeme: "+" }, right: value, location: expr.location };
        } else if (op === "-=") {
          assigned = { kind: "Binary", left: expr, operator: { ...equals, lexeme: "-" }, right: value, location: expr.location };
        } else if (op === "*=") {
          assigned = { kind: "Binary", left: expr, operator: { ...equals, lexeme: "*" }, right: value, location: expr.location };
        } else if (op === "/=") {
          assigned = { kind: "Binary", left: expr, operator: { ...equals, lexeme: "/" }, right: value, location: expr.location };
        }
        return {
          kind: "Assignment",
          name: expr.name,
          object: null,
          property: null,
          computed: false,
          value: assigned,
          location: {
            line: expr.location.line,
            column: expr.location.column
          }
        };
      }

      if (expr.kind === "Member") {
        return {
          kind: "Assignment",
          name: null,
          object: expr.object,
          property: expr.property,
          computed: expr.computed,
          value,
          location: {
            line: expr.location.line,
            column: expr.location.column
          }
        };
      }

      this.errorAt(equals, "Invalid assignment target.");
    }

    return expr;
  }

  private or(): Expression {
    let expr = this.and();
    while (this.match("OR")) {
      const operator = this.previous();
      const right = this.and();
      expr = this.binary(expr, operator, right);
    }
    return expr;
  }

  private and(): Expression {
    let expr = this.equality();
    while (this.match("AND")) {
      const operator = this.previous();
      const right = this.equality();
      expr = this.binary(expr, operator, right);
    }
    return expr;
  }

  private equality(): Expression {
    let expr = this.comparison();
    while (this.match("==", "!=")) {
      const operator = this.previous();
      const right = this.comparison();
      expr = this.binary(expr, operator, right);
    }
    return expr;
  }

  private comparison(): Expression {
    let expr = this.term();
    while (this.match(">", ">=", "<", "<=")) {
      const operator = this.previous();
      const right = this.term();
      expr = this.binary(expr, operator, right);
    }
    return expr;
  }

  private term(): Expression {
    let expr = this.range();
    while (this.match("-", "+")) {
      const operator = this.previous();
      const right = this.range();
      expr = this.binary(expr, operator, right);
    }
    return expr;
  }

  // Range: start .. end (binds looser than term, tighter than assignment).
  private range(): Expression {
    let expr = this.factor();
    if (this.match("..")) {
      const operator = this.previous();
      const right = this.factor();
      expr = {
        kind: "Range",
        start: expr,
        end: right,
        location: this.locationOf(operator)
      };
    }
    return expr;
  }

  private factor(): Expression {
    let expr = this.unary();
    while (this.match("*", "/", "%")) {
      const operator = this.previous();
      const right = this.unary();
      expr = this.binary(expr, operator, right);
    }
    return expr;
  }

  private unary(): Expression {
    if (this.match("!", "-")) {
      const operator = this.previous();
      const right = this.unary();
      return {
        kind: "Unary",
        operator,
        right,
        location: this.locationOf(operator)
      };
    }
    return this.call();
  }

  private call(): Expression {
    let expr = this.primary();

    while (true) {
      if (this.match("(")) {
        expr = this.finishCall(expr);
      } else if (this.match(".")) {
        const name = this.consume("IDENTIFIER", "Expect property name after '.'.");
        expr = {
          kind: "Member",
          object: expr,
          property: name,
          computed: false,
          location: this.locationOf(name)
        };
      } else if (this.match("[")) {
        const index = this.expression();
        this.consume("]", "Expect ']' after index.");
        expr = {
          kind: "Member",
          object: expr,
          property: index,
          computed: true,
          location: this.locationOf(this.previous())
        };
      } else {
        break;
      }
    }

    return expr;
  }

  private finishCall(callee: Expression): CallExpression {
    const args: Expression[] = [];
    if (!this.check(")")) {
      do {
        if (args.length >= 8) {
          this.errorAtCurrent("Cannot have more than 8 arguments.");
        }
        args.push(this.expression());
      } while (this.match(","));
    }
    const paren = this.consume(")", "Expect ')' after arguments.");
    return {
      kind: "Call",
      callee,
      arguments: args,
      location: this.locationOf(paren)
    };
  }

  private binary(
    left: Expression,
    operator: Token,
    right: Expression
  ): BinaryExpression {
    return {
      kind: "Binary",
      left,
      operator,
      right,
      location: this.locationOf(operator)
    };
  }

  private primary(): Expression {
    if (this.match("FALSE")) {
      return { kind: "Literal", value: false, location: this.locationOf(this.previous()) };
    }
    if (this.match("TRUE")) {
      return { kind: "Literal", value: true, location: this.locationOf(this.previous()) };
    }
    if (this.match("NULL")) {
      return { kind: "Literal", value: null, location: this.locationOf(this.previous()) };
    }

    if (this.match("NUMBER", "STRING")) {
      const previous = this.previous();
      return {
        kind: "Literal",
        value: previous.type === "NUMBER" ? Number(previous.lexeme) : previous.lexeme,
        location: this.locationOf(previous)
      };
    }

    if (this.match("IDENTIFIER", "THIS")) {
      return {
        kind: "Variable",
        name: this.previous(),
        location: this.locationOf(this.previous())
      };
    }

    if (this.match("(")) {
      const expr = this.expression();
      this.consume(")", "Expect ')' after expression.");
      return expr;
    }

    if (this.match("[")) {
      const elements: Expression[] = [];
      if (!this.check("]")) {
        do {
          elements.push(this.expression());
        } while (this.match(","));
      }
      this.consume("]", "Expect ']' after array elements.");
      return {
        kind: "Array",
        elements,
        location: this.locationOf(this.previous())
      };
    }

    if (this.match("{")) {
      const properties: ObjectProperty[] = [];
      if (!this.check("}")) {
        do {
          const key = this.consume("IDENTIFIER", "Expect property name.");
          this.consume(":", "Expect ':' after property name.");
          const value = this.expression();
          properties.push({ name: key.lexeme, value });
        } while (this.match(","));
      }
      this.consume("}", "Expect '}' after object.");
      return {
        kind: "Object",
        properties,
        location: this.locationOf(this.previous())
      };
    }

    if (this.match("FUN")) {
      // Lambda: fun(params) { block }
      this.consume("(", "Expect '(' after 'fun'.");
      const params: Token[] = [];
      if (!this.check(")")) {
        do {
          params.push(this.consume("IDENTIFIER", "Expect parameter name."));
        } while (this.match(","));
      }
      this.consume(")", "Expect ')' after parameters.");
      const body = this.blockStatement();
      return {
        kind: "Function",
        params,
        body,
        location: this.locationOf(this.previous())
      };
    }

    throw this.errorAtCurrent("Expect expression.");
  }

  /* ------------------------------------------------------------------ */
  // Helpers
  /* ------------------------------------------------------------------ */

  private match(...types: TokenType[]): boolean {
    for (const type of types) {
      if (this.check(type)) {
        this.advance();
        return true;
      }
    }
    return false;
  }

  private check(type: TokenType): boolean {
    if (this.isAtEnd()) return false;
    return this.peek().type === type;
  }

  private advance(): Token {
    if (!this.isAtEnd()) this.current++;
    return this.previous();
  }

  private isAtEnd(): boolean {
    return this.peek().type === "EOF";
  }

  private peek(): Token {
    return this.tokens[this.current];
  }

  private previous(): Token {
    return this.tokens[this.current - 1];
  }

  private consume(type: TokenType, message: string): Token {
    if (this.check(type)) return this.advance();
    throw this.errorAtCurrent(message);
  }

  private errorAtCurrent(message: string): ParseError {
    return this.errorAt(this.peek(), message);
  }

  private errorAt(token: Token, message: string): ParseError {
    this.hadError = true;
    return new ParseError(message, token.line, token.column, token.lexeme);
  }

  private synchronize(): void {
    this.advance();
    while (!this.isAtEnd()) {
      if (this.previous().type === ";") return;
      switch (this.peek().type) {
        case "CLASS":
        case "FUN":
        case "LET":
        case "CONST":
        case "FOR":
        case "IF":
        case "WHILE":
        case "PRINT":
        case "PRINTLN":
        case "RETURN":
          return;
      }
      this.advance();
    }
  }

  private locationOf(token: Token) {
    return { line: token.line, column: token.column };
  }
}
