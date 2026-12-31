import type {
  AssignmentExpression,
  BlockStatement,
  ClassDeclaration,
  Expression,
  ForStatement,
  FunctionDeclaration,
  FunctionExpression,
  ImportStatement,
  ReturnStatement,
  Statement,
  TryStatement,
  VariableDeclaration,
  VariableExpression
} from "@su-lang/ast";
import { SemanticError } from "./runtime-error.ts";

interface BindingInfo {
  defined: boolean;
  isConst: boolean;
}

type FunctionKind = "none" | "function" | "method" | "initializer";

export interface SemanticAnalyzerOptions {
  /** Names pre-defined in the global environment (e.g. print, println, input). */
  globals?: Iterable<string>;
  /** Allow referencing undeclared globals (defaults to false for strict checking). */
  allowUndefinedGlobals?: boolean;
}

export interface SemanticAnalysisResult {
  errors: SemanticError[];
  resolutions: Map<Expression, number>;
}

/**
 * Static semantic analyzer and lexical variable resolver for SuLang.
 *
 * Checks:
 * - Undefined variables
 * - Duplicate declarations in the same scope (variables, functions, classes, params, imports)
 * - `const` declarations without initializers and `const` reassignments
 * - Self-referencing local initializers
 * - `return` outside of functions
 * - `break` / `continue` outside of loops
 * - `this` outside of classes
 * - Empty import paths
 *
 * Also computes lexical hop distances for every local variable/assignment node
 * so the interpreter can look up bindings in O(depth).
 */
export class SemanticAnalyzer {
  private scopes: Map<string, BindingInfo>[] = [];
  private globalBindings = new Map<string, BindingInfo>();
  private readonly knownGlobals: Set<string>;
  private readonly allowUndefinedGlobals: boolean;
  private errors: SemanticError[] = [];
  private resolutions = new Map<Expression, number>();
  private currentFunction: FunctionKind = "none";
  private loopDepth = 0;
  private classDepth = 0;

  constructor(options: SemanticAnalyzerOptions = {}) {
    this.knownGlobals = new Set(options.globals ?? ["print", "println", "input"]);
    this.allowUndefinedGlobals = options.allowUndefinedGlobals ?? false;
    for (const name of this.knownGlobals) {
      this.globalBindings.set(name, { defined: true, isConst: false });
    }
  }

  /** Analyze a complete program AST from scratch. */
  analyze(statements: Statement[]): SemanticAnalysisResult {
    this.errors = [];
    this.resolutions = new Map();
    this.scopes = [];
    this.currentFunction = "none";
    this.loopDepth = 0;
    this.classDepth = 0;

    // Pre-declare top-level functions and classes to support mutual recursion.
    const predeclared = new Set<string>();
    for (const stmt of statements) {
      if (stmt.kind === "FunDecl" || stmt.kind === "ClassDecl") {
        const name = stmt.name.lexeme;
        if (predeclared.has(name)) {
          this.error(
            `Identifier '${name}' is already declared in this scope.`,
            stmt.name.line,
            stmt.name.column
          );
        } else {
          predeclared.add(name);
          this.globalBindings.set(name, { defined: true, isConst: false });
        }
      }
    }

    for (const stmt of statements) {
      this.resolveStatement(stmt, predeclared);
    }

    return { errors: this.errors, resolutions: this.resolutions };
  }

  /**
   * Analyze a single REPL chunk against the persistent global scope. If errors
   * are reported, newly added global bindings are rolled back cleanly.
   */
  analyzeIncremental(statements: Statement[]): SemanticAnalysisResult {
    const snapshot = new Map<string, BindingInfo>();
    for (const [k, v] of this.globalBindings.entries()) {
      snapshot.set(k, { ...v });
    }

    const result = this.analyze(statements);
    if (result.errors.length > 0) {
      this.globalBindings = snapshot;
    }
    return result;
  }

  /** Register an externally defined global (e.g., from embedder). */
  defineGlobal(name: string, isConst = false): void {
    this.knownGlobals.add(name);
    this.globalBindings.set(name, { defined: true, isConst });
  }

  private resolveStatement(stmt: Statement, predeclaredTopLevel?: Set<string>): void {
    switch (stmt.kind) {
      case "VarDecl":
        this.resolveVarDecl(stmt);
        break;
      case "Block":
        this.beginScope();
        this.resolveStatements(stmt.statements);
        this.endScope();
        break;
      case "Expression":
        this.resolveExpression(stmt.expression);
        break;
      case "If":
        this.resolveExpression(stmt.condition);
        this.resolveStatement(stmt.thenBranch);
        if (stmt.elseBranch) this.resolveStatement(stmt.elseBranch);
        break;
      case "While":
        this.resolveExpression(stmt.condition);
        this.loopDepth++;
        this.resolveStatement(stmt.body);
        this.loopDepth--;
        break;
      case "For":
        this.resolveFor(stmt);
        break;
      case "FunDecl":
        this.resolveFunDecl(stmt, predeclaredTopLevel);
        break;
      case "Return":
        this.resolveReturn(stmt);
        break;
      case "ClassDecl":
        this.resolveClassDecl(stmt, predeclaredTopLevel);
        break;
      case "Import":
        this.resolveImport(stmt);
        break;
      case "Try":
        this.resolveTry(stmt);
        break;
      case "Throw":
        this.resolveExpression(stmt.value);
        break;
      case "Break":
        if (this.loopDepth === 0) {
          this.error("Cannot use 'break' outside of a loop.", stmt.location.line, stmt.location.column);
        }
        break;
      case "Continue":
        if (this.loopDepth === 0) {
          this.error(
            "Cannot use 'continue' outside of a loop.",
            stmt.location.line,
            stmt.location.column
          );
        }
        break;
    }
  }

  private resolveStatements(statements: Statement[]): void {
    for (const stmt of statements) {
      this.resolveStatement(stmt);
    }
  }

  private resolveVarDecl(stmt: VariableDeclaration): void {
    if (stmt.isConst && stmt.value === null) {
      this.error(
        `Constant '${stmt.name.lexeme}' must be initialized.`,
        stmt.name.line,
        stmt.name.column
      );
    }

    this.declare(stmt.name.lexeme, stmt.isConst, stmt.name.line, stmt.name.column);
    if (stmt.value !== null) {
      this.resolveExpression(stmt.value);
    }
    this.define(stmt.name.lexeme);
  }

  private resolveFor(stmt: ForStatement): void {
    this.resolveExpression(stmt.iterable);
    this.beginScope();
    this.declare(stmt.variable.lexeme, false, stmt.variable.line, stmt.variable.column);
    this.define(stmt.variable.lexeme);
    this.loopDepth++;
    // Resolve body statements inside loop scope so `let` shadowing checks work cleanly.
    this.beginScope();
    if (stmt.body.kind === "Block") {
      this.resolveStatements(stmt.body.statements);
    } else {
      this.resolveStatement(stmt.body);
    }
    this.endScope();
    this.loopDepth--;
    this.endScope();
  }

  private resolveFunDecl(stmt: FunctionDeclaration, predeclaredTopLevel?: Set<string>): void {
    const isTopLevelPredeclared =
      this.scopes.length === 0 && predeclaredTopLevel?.has(stmt.name.lexeme);
    if (!isTopLevelPredeclared) {
      this.declare(stmt.name.lexeme, false, stmt.name.line, stmt.name.column);
      this.define(stmt.name.lexeme);
    }
    this.resolveFunctionBody(stmt.params, stmt.body, "function");
  }

  private resolveFunctionBody(
    params: { lexeme: string; line: number; column: number }[],
    body: BlockStatement,
    kind: FunctionKind
  ): void {
    const enclosingFunction = this.currentFunction;
    const enclosingLoopDepth = this.loopDepth;
    this.currentFunction = kind;
    this.loopDepth = 0;

    this.beginScope();
    for (const param of params) {
      this.declare(param.lexeme, false, param.line, param.column, "Duplicate parameter name");
      this.define(param.lexeme);
    }
    this.resolveStatements(body.statements);
    this.endScope();

    this.currentFunction = enclosingFunction;
    this.loopDepth = enclosingLoopDepth;
  }

  private resolveReturn(stmt: ReturnStatement): void {
    if (this.currentFunction === "none") {
      this.error(
        "Cannot use 'return' outside of a function.",
        stmt.location.line,
        stmt.location.column
      );
    }
    if (stmt.value !== null) {
      this.resolveExpression(stmt.value);
    }
  }

  private resolveClassDecl(stmt: ClassDeclaration, predeclaredTopLevel?: Set<string>): void {
    const isTopLevelPredeclared =
      this.scopes.length === 0 && predeclaredTopLevel?.has(stmt.name.lexeme);
    if (!isTopLevelPredeclared) {
      this.declare(stmt.name.lexeme, false, stmt.name.line, stmt.name.column);
      this.define(stmt.name.lexeme);
    }

    this.classDepth++;
    this.beginScope();
    this.declare("this", true, stmt.name.line, stmt.name.column);
    this.define("this");

    for (const method of stmt.methods) {
      const kind: FunctionKind = method.name.lexeme === "init" ? "initializer" : "method";
      this.resolveFunctionBody(method.params, method.body, kind);
    }

    this.endScope();
    this.classDepth--;
  }

  private resolveImport(stmt: ImportStatement): void {
    if (stmt.module.lexeme.trim() === "") {
      this.error("Import module path cannot be empty.", stmt.module.line, stmt.module.column);
    }
    const bindName = stmt.name ? stmt.name.lexeme : "default";
    const line = stmt.name ? stmt.name.line : stmt.module.line;
    const col = stmt.name ? stmt.name.column : stmt.module.column;
    this.declare(bindName, false, line, col);
    this.define(bindName);
  }

  private resolveTry(stmt: TryStatement): void {
    this.beginScope();
    this.resolveStatements(stmt.tryBlock.statements);
    this.endScope();

    this.beginScope();
    if (stmt.catchParam) {
      this.declare(
        stmt.catchParam.lexeme,
        false,
        stmt.catchParam.line,
        stmt.catchParam.column
      );
      this.define(stmt.catchParam.lexeme);
    }
    this.resolveStatements(stmt.catchBlock.statements);
    this.endScope();
  }

  private resolveExpression(expr: Expression): void {
    switch (expr.kind) {
      case "Literal":
        break;
      case "Binary":
        this.resolveExpression(expr.left);
        this.resolveExpression(expr.right);
        break;
      case "Unary":
        this.resolveExpression(expr.right);
        break;
      case "Variable":
        this.resolveVariable(expr);
        break;
      case "Assignment":
        this.resolveAssignment(expr);
        break;
      case "Call":
        this.resolveExpression(expr.callee);
        for (const arg of expr.arguments) this.resolveExpression(arg);
        break;
      case "Range":
        this.resolveExpression(expr.start);
        this.resolveExpression(expr.end);
        break;
      case "Array":
        for (const el of expr.elements) this.resolveExpression(el);
        break;
      case "Object":
        for (const prop of expr.properties) this.resolveExpression(prop.value);
        break;
      case "Member":
        this.resolveExpression(expr.object);
        if (expr.computed) {
          this.resolveExpression(expr.property as Expression);
        }
        break;
      case "Function":
        this.resolveLambda(expr);
        break;
    }
  }

  private resolveVariable(expr: VariableExpression): void {
    const name = expr.name.lexeme;
    if (name === "this" && this.classDepth === 0) {
      this.error("Cannot use 'this' outside of a class.", expr.name.line, expr.name.column);
      return;
    }

    if (this.scopes.length > 0) {
      const current = this.scopes[this.scopes.length - 1];
      const local = current.get(name);
      if (local && !local.defined) {
        this.error(
          `Cannot read local variable '${name}' in its own initializer.`,
          expr.name.line,
          expr.name.column
        );
        return;
      }
      for (let i = this.scopes.length - 1; i >= 0; i--) {
        if (this.scopes[i].has(name)) {
          this.resolutions.set(expr, this.scopes.length - 1 - i);
          return;
        }
      }
    }

    const global = this.globalBindings.get(name);
    if (global) {
      if (!global.defined) {
        this.error(
          `Cannot read variable '${name}' in its own initializer.`,
          expr.name.line,
          expr.name.column
        );
      }
      return;
    }

    if (!this.allowUndefinedGlobals) {
      this.error(`Undefined variable: ${name}`, expr.name.line, expr.name.column);
    }
  }

  private resolveAssignment(expr: AssignmentExpression): void {
    this.resolveExpression(expr.value);

    if (expr.object !== null) {
      this.resolveExpression(expr.object);
      if (expr.computed && expr.property && "kind" in expr.property) {
        this.resolveExpression(expr.property);
      }
      return;
    }

    if (!expr.name) return;
    const name = expr.name.lexeme;

    for (let i = this.scopes.length - 1; i >= 0; i--) {
      const binding = this.scopes[i].get(name);
      if (binding) {
        if (binding.isConst) {
          this.error(
            `Cannot assign to constant variable: ${name}`,
            expr.name.line,
            expr.name.column
          );
        }
        this.resolutions.set(expr, this.scopes.length - 1 - i);
        return;
      }
    }

    const global = this.globalBindings.get(name);
    if (global) {
      if (global.isConst) {
        this.error(
          `Cannot assign to constant variable: ${name}`,
          expr.name.line,
          expr.name.column
        );
      }
      return;
    }

    if (!this.allowUndefinedGlobals) {
      this.error(`Undefined variable: ${name}`, expr.name.line, expr.name.column);
    }
  }

  private resolveLambda(expr: FunctionExpression): void {
    this.resolveFunctionBody(expr.params, expr.body, "function");
  }

  private beginScope(): void {
    this.scopes.push(new Map());
  }

  private endScope(): void {
    this.scopes.pop();
  }

  private declare(
    name: string,
    isConst: boolean,
    line: number,
    column: number,
    duplicatePrefix = "Identifier already declared in this scope"
  ): void {
    if (this.scopes.length > 0) {
      const scope = this.scopes[this.scopes.length - 1];
      if (scope.has(name)) {
        this.error(`${duplicatePrefix}: '${name}'.`, line, column);
        return;
      }
      scope.set(name, { defined: false, isConst });
      return;
    }

    // Top-level global scope: allow overriding built-in names? No, warn/error on duplicates.
    if (this.globalBindings.has(name) && !this.knownGlobals.has(name)) {
      this.error(`${duplicatePrefix}: '${name}'.`, line, column);
      return;
    }
    this.globalBindings.set(name, { defined: false, isConst });
  }

  private define(name: string): void {
    if (this.scopes.length > 0) {
      const existing = this.scopes[this.scopes.length - 1].get(name);
      if (existing) existing.defined = true;
      return;
    }
    const existing = this.globalBindings.get(name);
    if (existing) existing.defined = true;
  }

  private error(message: string, line: number, column: number): void {
    this.errors.push(new SemanticError(message, line, column));
  }
}
