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
  TryStatement,
  ThrowStatement,
  CallExpression,
  ObjectProperty,
  BinaryExpression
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

const MAX_PARAMS = 255;

/**
 * Maps infix/postfix token types to their Pratt precedence levels.
 */
const INFIX_PRECEDENCE: Partial<Record<TokenType, Precedence>> = {
  "=": Precedence.ASSIGNMENT,
  "+=": Precedence.ASSIGNMENT,
  "-=": Precedence.ASSIGNMENT,
  "*=": Precedence.ASSIGNMENT,
  "/=": Precedence.ASSIGNMENT,
  OR: Precedence.OR,
  AND: Precedence.AND,
  "==": Precedence.EQUALITY,
  "!=": Precedence.EQUALITY,
  ">": Precedence.COMPARISON,
  ">=": Precedence.COMPARISON,
  "<": Precedence.COMPARISON,
  "<=": Precedence.COMPARISON,
  "..": Precedence.RANGE,
  "+": Precedence.TERM,
  "-": Precedence.TERM,
  "*": Precedence.FACTOR,
  "/": Precedence.FACTOR,
  "%": Precedence.FACTOR,
  "**": Precedence.EXPONENT,
  "(": Precedence.CALL,
  ".": Precedence.CALL,
  "[": Precedence.CALL
};

/**
 * SuLang parser.
 *
 * Uses recursive descent for statements and a table-driven Pratt parser for
 * expressions. Reports errors and attempts panic-mode recovery at statement
 * boundaries so a single syntax error does not abort the whole file.
 */
export class Parser {
  private tokens: Token[];
  private current = 0;
  private errors: ParseError[] = [];

  constructor(tokens: Token[]) {
    this.tokens = tokens;
  }

  parse(): ParseResult {
    const statements: Statement[] = [];
    while (!this.isAtEnd()) {
      // Tolerate stray semicolons between statements.
      while (this.match(";")) {
        // skip
      }
      if (this.isAtEnd()) break;
      const stmt = this.declaration();
      if (stmt) statements.push(stmt);
      this.match(";");
    }
    return { statements, errors: this.errors };
  }

  /* ------------------------------------------------------------------ */
  // Declarations (recursive descent)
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
        this.errors.push(error);
        this.synchronize();
        return null;
      }
      throw error;
    }
  }

  private varDeclaration(): VariableDeclaration {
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

  private functionDeclaration(): FunctionDeclaration {
    const name = this.consume("IDENTIFIER", "Expect function name.");
    const params = this.parseParamList();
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

  private classDeclaration(): ClassDeclaration {
    const name = this.consume("IDENTIFIER", "Expect class name.");
    this.consume("{", "Expect '{' before class body.");
    const methods: ClassMethod[] = [];
    while (!this.check("}") && !this.isAtEnd()) {
      this.consume("FUN", "Expect 'fun' before method name.");
      const methodName = this.consume("IDENTIFIER", "Expect method name.");
      const params = this.parseParamList();
      this.consume("{", "Expect '{' before method body.");
      const body = this.blockStatement();
      this.match(";");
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

  private importDeclaration(): ImportStatement {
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

  private parseParamList(): Token[] {
    this.consume("(", "Expect '(' before parameter list.");
    const params: Token[] = [];
    if (!this.check(")")) {
      do {
        if (this.check(")")) break;
        if (params.length >= MAX_PARAMS) {
          throw this.errorAtCurrent(`Cannot have more than ${MAX_PARAMS} parameters.`);
        }
        params.push(this.consume("IDENTIFIER", "Expect parameter name."));
      } while (this.match(","));
    }
    this.consume(")", "Expect ')' after parameters.");
    return params;
  }

  /* ------------------------------------------------------------------ */
  // Statements (recursive descent)
  /* ------------------------------------------------------------------ */

  private statement(): Statement {
    if (this.match("IF")) return this.ifStatement();
    if (this.match("WHILE")) return this.whileStatement();
    if (this.match("FOR")) return this.forStatement();
    if (this.match("TRY")) return this.tryStatement();
    if (this.match("THROW")) return this.throwStatement();
    if (this.match("RETURN")) return this.returnStatement();
    if (this.match("BREAK")) {
      const kw = this.previous();
      this.match(";");
      return { kind: "Break", location: this.locationOf(kw) };
    }
    if (this.match("CONTINUE")) {
      const kw = this.previous();
      this.match(";");
      return { kind: "Continue", location: this.locationOf(kw) };
    }
    if (this.match("{")) return this.blockStatement();
    return this.expressionStatement();
  }

  private blockStatement(): BlockStatement {
    const openBrace = this.previous();
    const statements: Statement[] = [];
    while (!this.check("}") && !this.isAtEnd()) {
      while (this.match(";")) {
        // skip stray semicolons
      }
      if (this.check("}") || this.isAtEnd()) break;
      const stmt = this.declaration();
      if (stmt) statements.push(stmt);
    }
    this.consume("}", "Expect '}' after block.");
    return {
      kind: "Block",
      statements,
      location: this.locationOf(openBrace)
    };
  }

  private ifStatement(): IfStatement {
    const kw = this.previous();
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
      location: this.locationOf(kw)
    };
  }

  private whileStatement(): WhileStatement {
    const kw = this.previous();
    const condition = this.expression();
    const body = this.statement();
    return {
      kind: "While",
      condition,
      body,
      location: this.locationOf(kw)
    };
  }

  private forStatement(): ForStatement {
    const kw = this.previous();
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
      location: this.locationOf(kw)
    };
  }

  private tryStatement(): TryStatement {
    const kw = this.previous();
    this.consume("{", "Expect '{' after 'try'.");
    const tryBlock = this.blockStatement();
    this.consume("CATCH", "Expect 'catch' after try block.");
    if (this.check("(")) {
      throw this.errorAtCurrent("Expect error variable name or '{' after 'catch' (parentheses are not used).");
    }
    let catchParam: Token | null = null;
    if (this.check("IDENTIFIER")) {
      catchParam = this.advance();
    }
    this.consume("{", "Expect '{' before catch block.");
    const catchBlock = this.blockStatement();
    this.match(";");
    return {
      kind: "Try",
      tryBlock,
      catchParam,
      catchBlock,
      location: this.locationOf(kw)
    };
  }

  private throwStatement(): ThrowStatement {
    const kw = this.previous();
    const value = this.expression();
    this.match(";");
    return {
      kind: "Throw",
      value,
      location: this.locationOf(kw)
    };
  }

  private returnStatement(): ReturnStatement {
    const kw = this.previous();
    let value: Expression | null = null;
    if (
      !this.check(";") &&
      !this.check("}") &&
      !this.isAtEnd() &&
      this.peek().line === kw.line
    ) {
      value = this.expression();
    }
    this.match(";");
    return {
      kind: "Return",
      value,
      location: this.locationOf(kw)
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
  // Expressions (Pratt parser)
  /* ------------------------------------------------------------------ */

  private expression(): Expression {
    return this.parsePrecedence(Precedence.ASSIGNMENT);
  }

  private parsePrecedence(minPrecedence: Precedence): Expression {
    const token = this.advance();
    let left = this.parsePrefix(token);

    while (!this.isAtEnd()) {
      const next = this.peek();
      const precedence = INFIX_PRECEDENCE[next.type] ?? Precedence.NONE;
      if (precedence < minPrecedence) break;

      // Avoid treating a new line's `(` or `[` as a postfix call/index when
      // semicolons are omitted (e.g., `let a = 1\n[1, 2].push(3)`).
      if (
        (next.type === "(" || next.type === "[") &&
        next.line !== this.previous().line
      ) {
        break;
      }

      this.advance();
      left = this.parseInfix(left, next, precedence);
    }

    return left;
  }

  private parsePrefix(token: Token): Expression {
    switch (token.type) {
      case "FALSE":
        return { kind: "Literal", value: false, location: this.locationOf(token) };
      case "TRUE":
        return { kind: "Literal", value: true, location: this.locationOf(token) };
      case "NULL":
        return { kind: "Literal", value: null, location: this.locationOf(token) };
      case "NUMBER":
        return { kind: "Literal", value: Number(token.lexeme), location: this.locationOf(token) };
      case "STRING":
        return { kind: "Literal", value: token.lexeme, location: this.locationOf(token) };
      case "IDENTIFIER":
      case "THIS":
      case "PRINT":
      case "PRINTLN":
      case "INPUT":
        return { kind: "Variable", name: token, location: this.locationOf(token) };
      case "!":
      case "-":
      case "NOT": {
        const right = this.parsePrecedence(Precedence.UNARY);
        return {
          kind: "Unary",
          operator: token,
          right,
          location: this.locationOf(token)
        };
      }
      case "(": {
        const expr = this.expression();
        this.consume(")", "Expect ')' after expression.");
        return expr;
      }
      case "[":
        return this.parseArrayLiteral(token);
      case "{":
        return this.parseObjectLiteral(token);
      case "FUN": {
        const params = this.parseParamList();
        this.consume("{", "Expect '{' before lambda body.");
        const body = this.blockStatement();
        return {
          kind: "Function",
          params,
          body,
          location: this.locationOf(token)
        };
      }
      default:
        throw this.errorAt(token, "Expect expression.");
    }
  }

  private parseInfix(left: Expression, operator: Token, precedence: Precedence): Expression {
    switch (operator.type) {
      case "=":
      case "+=":
      case "-=":
      case "*=":
      case "/=": {
        // Right-associative assignment.
        const value = this.parsePrecedence(Precedence.ASSIGNMENT);
        if (left.kind === "Variable") {
          return {
            kind: "Assignment",
            name: left.name,
            object: null,
            property: null,
            computed: false,
            operator,
            value,
            location: left.location
          };
        }
        if (left.kind === "Member") {
          return {
            kind: "Assignment",
            name: null,
            object: left.object,
            property: left.property,
            computed: left.computed,
            operator,
            value,
            location: left.location
          };
        }
        throw this.errorAt(operator, "Invalid assignment target.");
      }
      case "..": {
        // Non-associative range operator: parses tighter than comparison, looser than +/-.
        const end = this.parsePrecedence(precedence + 1);
        return {
          kind: "Range",
          start: left,
          end,
          location: this.locationOf(operator)
        };
      }
      case "**": {
        // Right-associative exponentiation.
        const right = this.parsePrecedence(precedence);
        return this.binary(left, operator, right);
      }
      case "(":
        return this.finishCall(left);
      case ".": {
        const name = this.consumePropertyName("Expect property name after '.'.");
        return {
          kind: "Member",
          object: left,
          property: name,
          computed: false,
          location: this.locationOf(name)
        };
      }
      case "[": {
        const index = this.expression();
        this.consume("]", "Expect ']' after index.");
        return {
          kind: "Member",
          object: left,
          property: index,
          computed: true,
          location: this.locationOf(operator)
        };
      }
      default: {
        // Left-associative binary operator.
        const right = this.parsePrecedence(precedence + 1);
        return this.binary(left, operator, right);
      }
    }
  }

  private parseArrayLiteral(openBracket: Token): Expression {
    const elements: Expression[] = [];
    if (!this.check("]")) {
      do {
        if (this.check("]")) break;
        elements.push(this.expression());
      } while (this.match(","));
    }
    this.consume("]", "Expect ']' after array elements.");
    return {
      kind: "Array",
      elements,
      location: this.locationOf(openBracket)
    };
  }

  private parseObjectLiteral(openBrace: Token): Expression {
    const properties: ObjectProperty[] = [];
    if (!this.check("}")) {
      do {
        if (this.check("}")) break;
        let key: Token;
        if (this.check("IDENTIFIER") || this.check("STRING")) {
          key = this.advance();
        } else {
          throw this.errorAtCurrent("Expect property name.");
        }
        this.consume(":", "Expect ':' after property name.");
        const value = this.expression();
        properties.push({ name: key.lexeme, value });
      } while (this.match(","));
    }
    this.consume("}", "Expect '}' after object.");
    return {
      kind: "Object",
      properties,
      location: this.locationOf(openBrace)
    };
  }

  private finishCall(callee: Expression): CallExpression {
    const args: Expression[] = [];
    if (!this.check(")")) {
      do {
        if (this.check(")")) break;
        if (args.length >= MAX_PARAMS) {
          throw this.errorAtCurrent(`Cannot have more than ${MAX_PARAMS} arguments.`);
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

  private binary(left: Expression, operator: Token, right: Expression): BinaryExpression {
    return {
      kind: "Binary",
      left,
      operator,
      right,
      location: this.locationOf(operator)
    };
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

  private consumePropertyName(message: string): Token {
    if (
      this.check("IDENTIFIER") ||
      this.check("PRINT") ||
      this.check("PRINTLN") ||
      this.check("INPUT")
    ) {
      return this.advance();
    }
    throw this.errorAtCurrent(message);
  }

  private errorAtCurrent(message: string): ParseError {
    return this.errorAt(this.peek(), message);
  }

  private errorAt(token: Token, message: string): ParseError {
    return new ParseError(message, token.line, token.column, token.lexeme);
  }

  private synchronize(): void {
    if (!this.isAtEnd()) this.advance();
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
        case "TRY":
        case "THROW":
        case "IMPORT":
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
