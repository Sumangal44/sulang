import type { Expression, Statement } from "@su-lang/ast";

export type SuType =
  | { kind: "number" }
  | { kind: "string" }
  | { kind: "boolean" }
  | { kind: "null" }
  | { kind: "array"; element: SuType }
  | { kind: "object"; fields: Map<string, SuType> }
  | { kind: "function"; params: SuType[]; returns: SuType; variadic?: boolean }
  | { kind: "class"; name: string }
  | { kind: "any" };

export interface TypeDiagnostic {
  severity: "error" | "warning";
  message: string;
  line: number;
  column: number;
}

const T_NUM: SuType = { kind: "number" };
const T_STR: SuType = { kind: "string" };
const T_BOOL: SuType = { kind: "boolean" };
const T_NULL: SuType = { kind: "null" };
const T_ANY: SuType = { kind: "any" };

export function formatType(t: SuType): string {
  switch (t.kind) {
    case "array":
      return `array<${formatType(t.element)}>`;
    case "object":
      return `{ ${Array.from(t.fields.entries())
        .map(([k, v]) => `${k}: ${formatType(v)}`)
        .join(", ")} }`;
    case "function":
      return `fun(${t.params.map(formatType).join(", ")}) -> ${formatType(t.returns)}`;
    case "class":
      return `class ${t.name}`;
    default:
      return t.kind;
  }
}

function isAssignable(expected: SuType, actual: SuType): boolean {
  if (expected.kind === "any" || actual.kind === "any") return true;
  return expected.kind === actual.kind;
}

const STDLIB_TYPES: Record<string, Record<string, SuType>> = {
  "stdlib/math": {
    sqrt: { kind: "function", params: [T_NUM], returns: T_NUM },
    pow: { kind: "function", params: [T_NUM, T_NUM], returns: T_NUM },
    abs: { kind: "function", params: [T_NUM], returns: T_NUM },
    floor: { kind: "function", params: [T_NUM], returns: T_NUM },
    ceil: { kind: "function", params: [T_NUM], returns: T_NUM },
    round: { kind: "function", params: [T_NUM], returns: T_NUM },
    random: { kind: "function", params: [], returns: T_NUM }
  },
  "stdlib/string": {
    upper: { kind: "function", params: [T_STR], returns: T_STR },
    lower: { kind: "function", params: [T_STR], returns: T_STR },
    trim: { kind: "function", params: [T_STR], returns: T_STR },
    split: { kind: "function", params: [T_STR, T_STR], returns: { kind: "array", element: T_STR } },
    replace: { kind: "function", params: [T_STR, T_STR, T_STR], returns: T_STR },
    includes: { kind: "function", params: [T_STR, T_STR], returns: T_BOOL }
  },
  "stdlib/array": {
    push: { kind: "function", params: [{ kind: "array", element: T_ANY }, T_ANY], returns: T_NUM },
    pop: { kind: "function", params: [{ kind: "array", element: T_ANY }], returns: T_ANY },
    map: { kind: "function", params: [{ kind: "array", element: T_ANY }, T_ANY], returns: { kind: "array", element: T_ANY } },
    filter: { kind: "function", params: [{ kind: "array", element: T_ANY }, T_ANY], returns: { kind: "array", element: T_ANY } },
    reduce: { kind: "function", params: [{ kind: "array", element: T_ANY }, T_ANY, T_ANY], returns: T_ANY },
    length: { kind: "function", params: [{ kind: "array", element: T_ANY }], returns: T_NUM }
  },
  "stdlib/object": {
    length: { kind: "function", params: [{ kind: "object", fields: new Map() }], returns: T_NUM },
    keys: { kind: "function", params: [{ kind: "object", fields: new Map() }], returns: { kind: "array", element: T_STR } },
    values: { kind: "function", params: [{ kind: "object", fields: new Map() }], returns: { kind: "array", element: T_ANY } },
    entries: { kind: "function", params: [{ kind: "object", fields: new Map() }], returns: { kind: "array", element: T_ANY } },
    has: { kind: "function", params: [{ kind: "object", fields: new Map() }, T_STR], returns: T_BOOL }
  },
  "stdlib/json": {
    parse: { kind: "function", params: [T_STR], returns: T_ANY },
    stringify: { kind: "function", params: [T_ANY], returns: T_STR }
  },
  "stdlib/file": {
    read: { kind: "function", params: [T_STR], returns: T_STR },
    write: { kind: "function", params: [T_STR, T_STR], returns: T_NULL },
    exists: { kind: "function", params: [T_STR], returns: T_BOOL }
  },
  "stdlib/time": {
    now: { kind: "function", params: [], returns: T_NUM },
    sleep: { kind: "function", params: [T_NUM], returns: T_NULL }
  },
  "stdlib/console": {
    print: { kind: "function", params: [], returns: T_NULL, variadic: true },
    println: { kind: "function", params: [], returns: T_NULL, variadic: true },
    input: { kind: "function", params: [T_STR], returns: T_STR }
  }
};

/**
 * Flow-insensitive gradual static type checker & type inference engine for SuLang.
 * Infers types for literals, variables, arrays, objects, functions, stdlib calls,
 * and flags provable type mismatches without breaking untyped dynamic code.
 */
export class TypeChecker {
  private scopes: Map<string, SuType>[] = [];
  private diagnostics: TypeDiagnostic[] = [];
  private currentReturnTypes: SuType[] = [];

  check(statements: Statement[]): TypeDiagnostic[] {
    this.diagnostics = [];
    this.scopes = [
      new Map<string, SuType>([
        ["print", { kind: "function", params: [], returns: T_NULL, variadic: true }],
        ["println", { kind: "function", params: [], returns: T_NULL, variadic: true }],
        ["input", { kind: "function", params: [T_STR], returns: T_STR }]
      ])
    ];
    this.currentReturnTypes = [];

    // Pre-declare top-level functions and classes for forward references.
    for (const stmt of statements) {
      if (stmt.kind === "FunDecl") {
        this.define(stmt.name.lexeme, {
          kind: "function",
          params: stmt.params.map(() => T_ANY),
          returns: T_ANY
        });
      } else if (stmt.kind === "ClassDecl") {
        this.define(stmt.name.lexeme, { kind: "class", name: stmt.name.lexeme });
      }
    }

    for (const stmt of statements) {
      this.checkStatement(stmt);
    }

    return this.diagnostics;
  }

  private pushScope(): void {
    this.scopes.push(new Map());
  }

  private popScope(): void {
    this.scopes.pop();
  }

  private define(name: string, type: SuType): void {
    this.scopes[this.scopes.length - 1].set(name, type);
  }

  private lookup(name: string): SuType | undefined {
    for (let i = this.scopes.length - 1; i >= 0; i--) {
      const found = this.scopes[i].get(name);
      if (found) return found;
    }
    return undefined;
  }

  private report(severity: "error" | "warning", message: string, loc: { line: number; column: number }): void {
    this.diagnostics.push({ severity, message, line: loc.line, column: loc.column });
  }

  private checkStatement(stmt: Statement): void {
    switch (stmt.kind) {
      case "VarDecl": {
        const inferred = stmt.value ? this.infer(stmt.value) : T_NULL;
        this.define(stmt.name.lexeme, inferred);
        break;
      }
      case "Block":
        this.pushScope();
        for (const inner of stmt.statements) this.checkStatement(inner);
        this.popScope();
        break;
      case "Expression":
        this.infer(stmt.expression);
        break;
      case "If":
        this.infer(stmt.condition);
        this.checkStatement(stmt.thenBranch);
        if (stmt.elseBranch) this.checkStatement(stmt.elseBranch);
        break;
      case "While":
        this.infer(stmt.condition);
        this.checkStatement(stmt.body);
        break;
      case "For": {
        const iterType = this.infer(stmt.iterable);
        if (iterType.kind !== "any" && iterType.kind !== "array" && iterType.kind !== "string") {
          this.report(
            "error",
            `Cannot iterate over type '${formatType(iterType)}'. Expected array, range, or string.`,
            stmt.iterable.location
          );
        }
        this.pushScope();
        const elemType =
          iterType.kind === "array" ? iterType.element : iterType.kind === "string" ? T_STR : T_ANY;
        this.define(stmt.variable.lexeme, elemType);
        this.checkStatement(stmt.body);
        this.popScope();
        break;
      }
      case "FunDecl": {
        this.pushScope();
        for (const param of stmt.params) this.define(param.lexeme, T_ANY);
        const retBucket: SuType[] = [];
        this.currentReturnTypes = retBucket;
        for (const inner of stmt.body.statements) this.checkStatement(inner);
        this.popScope();

        const firstRet = retBucket[0];
        const uniform =
          firstRet && retBucket.every((t) => t.kind === firstRet.kind) ? firstRet : T_ANY;
        this.define(stmt.name.lexeme, {
          kind: "function",
          params: stmt.params.map(() => T_ANY),
          returns: retBucket.length === 0 ? T_NULL : uniform
        });
        break;
      }
      case "Return":
        if (stmt.value) {
          this.currentReturnTypes.push(this.infer(stmt.value));
        } else {
          this.currentReturnTypes.push(T_NULL);
        }
        break;
      case "ClassDecl":
        this.define(stmt.name.lexeme, { kind: "class", name: stmt.name.lexeme });
        for (const method of stmt.methods) {
          this.pushScope();
          this.define("this", { kind: "class", name: stmt.name.lexeme });
          for (const param of method.params) this.define(param.lexeme, T_ANY);
          for (const inner of method.body.statements) this.checkStatement(inner);
          this.popScope();
        }
        break;
      case "Import": {
        const modTypes = STDLIB_TYPES[stmt.module.lexeme];
        const bindName = stmt.name ? stmt.name.lexeme : "default";
        if (modTypes) {
          this.define(bindName, { kind: "object", fields: new Map(Object.entries(modTypes)) });
        } else {
          this.define(bindName, T_ANY);
        }
        break;
      }
      case "Try":
        this.checkStatement(stmt.tryBlock);
        this.pushScope();
        if (stmt.catchParam) {
          this.define(
            stmt.catchParam.lexeme,
            {
              kind: "object",
              fields: new Map<string, SuType>([
                ["name", T_STR],
                ["message", T_STR],
                ["line", T_NUM],
                ["column", T_NUM]
              ])
            }
          );
        }
        for (const inner of stmt.catchBlock.statements) this.checkStatement(inner);
        this.popScope();
        break;
      case "Throw":
        this.infer(stmt.value);
        break;
      case "Break":
      case "Continue":
        break;
    }
  }

  private infer(expr: Expression): SuType {
    switch (expr.kind) {
      case "Literal":
        if (expr.value === null) return T_NULL;
        if (typeof expr.value === "number") return T_NUM;
        if (typeof expr.value === "string") return T_STR;
        return T_BOOL;
      case "Variable":
        return this.lookup(expr.name.lexeme) ?? T_ANY;
      case "Assignment": {
        const valType = this.infer(expr.value);
        if (expr.object) {
          const objType = this.infer(expr.object);
          if (expr.computed && expr.property && "kind" in expr.property) {
            const idxType = this.infer(expr.property);
            if (objType.kind === "array" && !isAssignable(T_NUM, idxType)) {
              this.report("error", `Array index must be number, got '${formatType(idxType)}'.`, expr.location);
            }
          }
          if (objType.kind !== "any" && objType.kind !== "object" && objType.kind !== "array" && objType.kind !== "class") {
            this.report("error", `Cannot assign property on type '${formatType(objType)}'.`, expr.location);
          }
        } else if (expr.name && expr.operator?.lexeme === "=") {
          this.define(expr.name.lexeme, valType);
        }
        return valType;
      }
      case "Unary": {
        const right = this.infer(expr.right);
        if (expr.operator.lexeme === "-") {
          if (!isAssignable(T_NUM, right)) {
            this.report("error", `Unary '-' requires number, got '${formatType(right)}'.`, expr.operator);
          }
          return T_NUM;
        }
        return T_BOOL;
      }
      case "Binary": {
        const left = this.infer(expr.left);
        const right = this.infer(expr.right);
        const op = expr.operator.lexeme;

        if (expr.operator.type === "AND" || expr.operator.type === "OR") {
          return left.kind === right.kind ? left : T_ANY;
        }
        if (op === "==" || op === "!=") return T_BOOL;
        if (op === ">" || op === ">=" || op === "<" || op === "<=") {
          if (!isAssignable(T_NUM, left) || !isAssignable(T_NUM, right)) {
            this.report(
              "error",
              `Comparison '${op}' requires numbers, got '${formatType(left)}' and '${formatType(right)}'.`,
              expr.operator
            );
          }
          return T_BOOL;
        }
        if (op === "+") {
          if (left.kind === "string") return T_STR;
          if (left.kind === "number" && right.kind === "number") return T_NUM;
          if (left.kind === "any" || right.kind === "any") return T_ANY;
          this.report(
            "error",
            `Operator '+' cannot combine '${formatType(left)}' and '${formatType(right)}'.`,
            expr.operator
          );
          return T_ANY;
        }
        if (op === "-" || op === "*" || op === "/" || op === "%" || op === "**") {
          if (!isAssignable(T_NUM, left) || !isAssignable(T_NUM, right)) {
            this.report(
              "error",
              `Arithmetic '${op}' requires numbers, got '${formatType(left)}' and '${formatType(right)}'.`,
              expr.operator
            );
          }
          return T_NUM;
        }
        return T_ANY;
      }
      case "Range": {
        const start = this.infer(expr.start);
        const end = this.infer(expr.end);
        if (!isAssignable(T_NUM, start) || !isAssignable(T_NUM, end)) {
          this.report("error", "Range bounds must be numbers.", expr.location);
        }
        return { kind: "array", element: T_NUM };
      }
      case "Array": {
        const types = expr.elements.map((e) => this.infer(e));
        const first = types[0];
        const elem = first && types.every((t) => t.kind === first.kind) ? first : T_ANY;
        return { kind: "array", element: elem };
      }
      case "Object": {
        const fields = new Map<string, SuType>();
        for (const prop of expr.properties) {
          fields.set(prop.name, this.infer(prop.value));
        }
        return { kind: "object", fields };
      }
      case "Member": {
        const obj = this.infer(expr.object);
        if (expr.computed) {
          const idx = this.infer(expr.property as Expression);
          if ((obj.kind === "array" || obj.kind === "string") && !isAssignable(T_NUM, idx)) {
            this.report("error", `Index must be number, got '${formatType(idx)}'.`, expr.location);
          }
          if (obj.kind === "array") return obj.element;
          if (obj.kind === "string") return T_STR;
          return T_ANY;
        }
        const key = (expr.property as { lexeme: string }).lexeme;
        if (obj.kind === "array" && key === "length") return T_NUM;
        if (obj.kind === "string" && key === "length") return T_NUM;
        if (obj.kind === "object" && obj.fields.has(key)) return obj.fields.get(key)!;
        return T_ANY;
      }
      case "Call": {
        const callee = this.infer(expr.callee);
        const argTypes = expr.arguments.map((a) => this.infer(a));
        if (
          callee.kind !== "any" &&
          callee.kind !== "function" &&
          callee.kind !== "class"
        ) {
          this.report(
            "error",
            `Type '${formatType(callee)}' is not callable.`,
            expr.location
          );
          return T_ANY;
        }
        if (callee.kind === "function" && !callee.variadic) {
          if (argTypes.length !== callee.params.length) {
            this.report(
              "error",
              `Expected ${callee.params.length} argument(s) but got ${argTypes.length}.`,
              expr.location
            );
          } else {
            for (let i = 0; i < callee.params.length; i++) {
              if (!isAssignable(callee.params[i], argTypes[i])) {
                this.report(
                  "error",
                  `Argument ${i + 1}: expected '${formatType(callee.params[i])}', got '${formatType(argTypes[i])}'.`,
                  expr.arguments[i].location
                );
              }
            }
          }
          return callee.returns;
        }
        return T_ANY;
      }
      case "Function": {
        this.pushScope();
        for (const p of expr.params) this.define(p.lexeme, T_ANY);
        for (const inner of expr.body.statements) this.checkStatement(inner);
        this.popScope();
        return { kind: "function", params: expr.params.map(() => T_ANY), returns: T_ANY };
      }
    }
  }
}

export function typecheckSuLang(statements: Statement[]): TypeDiagnostic[] {
  return new TypeChecker().check(statements);
}
