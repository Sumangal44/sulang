import type { Expression, Statement } from "@su-lang/ast";

export interface LintDiagnostic {
  rule: string;
  severity: "warning" | "info";
  message: string;
  line: number;
  column: number;
}

interface DeclaredBinding {
  name: string;
  used: boolean;
  line: number;
  column: number;
  isParam: boolean;
}

/**
 * Static linter for SuLang checking:
 * - `no-unreachable`: code after return, break, continue, or throw
 * - `no-unused-vars`: declared variables/imports never referenced
 * - `no-empty-block`: empty control-flow blocks
 * - `no-self-compare`: comparisons like `x == x` or `x != x`
 * - `no-dup-keys`: duplicate property keys in object literals
 */
export class SuLinter {
  private diagnostics: LintDiagnostic[] = [];
  private scopes: Map<string, DeclaredBinding>[] = [];

  lint(statements: Statement[]): LintDiagnostic[] {
    this.diagnostics = [];
    this.scopes = [new Map()];
    this.lintBlockStatements(statements);
    this.flushScope();
    return this.diagnostics;
  }

  private pushScope(): void {
    this.scopes.push(new Map());
  }

  private flushScope(): void {
    const scope = this.scopes.pop();
    if (!scope) return;
    for (const binding of scope.values()) {
      if (!binding.used && !binding.name.startsWith("_")) {
        this.diagnostics.push({
          rule: "no-unused-vars",
          severity: "warning",
          message: `${binding.isParam ? "Parameter" : "Variable"} '${binding.name}' is declared but never used.`,
          line: binding.line,
          column: binding.column
        });
      }
    }
  }

  private declare(name: string, line: number, column: number, isParam = false): void {
    this.scopes[this.scopes.length - 1].set(name, { name, used: false, line, column, isParam });
  }

  private markUsed(name: string): void {
    for (let i = this.scopes.length - 1; i >= 0; i--) {
      const b = this.scopes[i].get(name);
      if (b) {
        b.used = true;
        return;
      }
    }
  }

  private lintBlockStatements(statements: Statement[]): void {
    let terminated = false;
    for (const stmt of statements) {
      if (terminated) {
        this.diagnostics.push({
          rule: "no-unreachable",
          severity: "warning",
          message: "Unreachable code detected.",
          line: stmt.location.line,
          column: stmt.location.column
        });
        break;
      }
      this.lintStatement(stmt);
      if (
        stmt.kind === "Return" ||
        stmt.kind === "Break" ||
        stmt.kind === "Continue" ||
        stmt.kind === "Throw"
      ) {
        terminated = true;
      }
    }
  }

  private lintStatement(stmt: Statement): void {
    switch (stmt.kind) {
      case "VarDecl":
        if (stmt.value) this.lintExpression(stmt.value);
        this.declare(stmt.name.lexeme, stmt.name.line, stmt.name.column);
        break;
      case "Block":
        this.pushScope();
        this.lintBlockStatements(stmt.statements);
        this.flushScope();
        break;
      case "Expression":
        this.lintExpression(stmt.expression);
        break;
      case "If":
        this.lintExpression(stmt.condition);
        if (stmt.thenBranch.kind === "Block" && stmt.thenBranch.statements.length === 0) {
          this.diagnostics.push({
            rule: "no-empty-block",
            severity: "info",
            message: "Empty 'if' block.",
            line: stmt.thenBranch.location.line,
            column: stmt.thenBranch.location.column
          });
        }
        this.lintStatement(stmt.thenBranch);
        if (stmt.elseBranch) this.lintStatement(stmt.elseBranch);
        break;
      case "While":
        this.lintExpression(stmt.condition);
        if (stmt.body.kind === "Block" && stmt.body.statements.length === 0) {
          this.diagnostics.push({
            rule: "no-empty-block",
            severity: "info",
            message: "Empty 'while' loop body.",
            line: stmt.body.location.line,
            column: stmt.body.location.column
          });
        }
        this.lintStatement(stmt.body);
        break;
      case "For":
        this.lintExpression(stmt.iterable);
        this.pushScope();
        this.declare(stmt.variable.lexeme, stmt.variable.line, stmt.variable.column);
        if (stmt.body.kind === "Block") {
          this.lintBlockStatements(stmt.body.statements);
        } else {
          this.lintStatement(stmt.body);
        }
        this.flushScope();
        break;
      case "FunDecl":
        // Top-level/declared functions are marked used by default only if exported; track locally.
        this.declare(stmt.name.lexeme, stmt.name.line, stmt.name.column);
        this.markUsed(stmt.name.lexeme);
        this.pushScope();
        for (const p of stmt.params) this.declare(p.lexeme, p.line, p.column, true);
        this.lintBlockStatements(stmt.body.statements);
        this.flushScope();
        break;
      case "Return":
        if (stmt.value) this.lintExpression(stmt.value);
        break;
      case "ClassDecl":
        this.declare(stmt.name.lexeme, stmt.name.line, stmt.name.column);
        this.markUsed(stmt.name.lexeme);
        for (const method of stmt.methods) {
          this.pushScope();
          for (const p of method.params) this.declare(p.lexeme, p.line, p.column, true);
          this.lintBlockStatements(method.body.statements);
          this.flushScope();
        }
        break;
      case "Import":
        if (stmt.name) this.declare(stmt.name.lexeme, stmt.name.line, stmt.name.column);
        break;
      case "Try":
        this.pushScope();
        this.lintBlockStatements(stmt.tryBlock.statements);
        this.flushScope();
        this.pushScope();
        if (stmt.catchParam) {
          this.declare(stmt.catchParam.lexeme, stmt.catchParam.line, stmt.catchParam.column);
        }
        this.lintBlockStatements(stmt.catchBlock.statements);
        this.flushScope();
        break;
      case "Throw":
        this.lintExpression(stmt.value);
        break;
      case "Break":
      case "Continue":
        break;
    }
  }

  private lintExpression(expr: Expression): void {
    switch (expr.kind) {
      case "Literal":
        break;
      case "Variable":
        this.markUsed(expr.name.lexeme);
        break;
      case "Assignment":
        this.lintExpression(expr.value);
        if (expr.object) {
          this.lintExpression(expr.object);
          if (expr.computed && expr.property && "kind" in expr.property) {
            this.lintExpression(expr.property);
          }
        } else if (expr.name) {
          this.markUsed(expr.name.lexeme);
        }
        break;
      case "Unary":
        this.lintExpression(expr.right);
        break;
      case "Binary":
        this.lintExpression(expr.left);
        this.lintExpression(expr.right);
        if (
          expr.left.kind === "Variable" &&
          expr.right.kind === "Variable" &&
          expr.left.name.lexeme === expr.right.name.lexeme &&
          ["==", "!=", "<", ">", "<=", ">="].includes(expr.operator.lexeme)
        ) {
          this.diagnostics.push({
            rule: "no-self-compare",
            severity: "warning",
            message: `Comparing '${expr.left.name.lexeme}' to itself is likely a bug.`,
            line: expr.operator.line,
            column: expr.operator.column
          });
        }
        break;
      case "Call":
        this.lintExpression(expr.callee);
        for (const arg of expr.arguments) this.lintExpression(arg);
        break;
      case "Range":
        this.lintExpression(expr.start);
        this.lintExpression(expr.end);
        break;
      case "Array":
        for (const el of expr.elements) this.lintExpression(el);
        break;
      case "Object": {
        const seen = new Set<string>();
        for (const prop of expr.properties) {
          if (seen.has(prop.name)) {
            this.diagnostics.push({
              rule: "no-dup-keys",
              severity: "warning",
              message: `Duplicate object property '${prop.name}'.`,
              line: expr.location.line,
              column: expr.location.column
            });
          }
          seen.add(prop.name);
          this.lintExpression(prop.value);
        }
        break;
      }
      case "Member":
        this.lintExpression(expr.object);
        if (expr.computed) this.lintExpression(expr.property as Expression);
        break;
      case "Function":
        this.pushScope();
        for (const p of expr.params) this.declare(p.lexeme, p.line, p.column, true);
        this.lintBlockStatements(expr.body.statements);
        this.flushScope();
        break;
    }
  }
}

export function lintSuLang(statements: Statement[]): LintDiagnostic[] {
  return new SuLinter().lint(statements);
}
