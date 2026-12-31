import { spawnSync } from "child_process";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import type { Expression, FunctionDeclaration, Statement } from "@su-lang/ast";

export class NativeCodegenError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "NativeCodegenError";
  }
}

/**
 * Transpiles the numeric subset of SuLang (functions, locals, arithmetic,
 * comparisons, `if`/`else`, `while`, `for` ranges, `return`, `print`/`println`,
 * and recursion) into clean, portable ANSI C99 source code suitable for
 * ahead-of-time compilation to a native binary via `cc` / `clang` / `gcc`.
 */
export function compileToC(statements: Statement[]): string {
  const functions = statements.filter((s): s is FunctionDeclaration => s.kind === "FunDecl");
  const topLevel = statements.filter((s) => s.kind !== "FunDecl");
  const fnNames = new Set(functions.map((f) => f.name.lexeme));

  const sanitize = (name: string): string => `su_${name}`;

  const emitExpr = (expr: Expression, locals: Set<string>): string => {
    switch (expr.kind) {
      case "Literal":
        if (typeof expr.value === "number") return Number.isInteger(expr.value) ? `${expr.value}.0` : String(expr.value);
        if (typeof expr.value === "boolean") return expr.value ? "1.0" : "0.0";
        if (typeof expr.value === "string") return JSON.stringify(expr.value);
        return "0.0";
      case "Variable": {
        const name = expr.name.lexeme;
        if (locals.has(name)) return sanitize(name);
        if (fnNames.has(name)) return sanitize(name);
        throw new NativeCodegenError(`Unsupported global variable '${name}' in C/native backend.`);
      }
      case "Assignment": {
        if (expr.object || !expr.name) {
          throw new NativeCodegenError("Member assignments are not supported in C/native backend.");
        }
        if (!locals.has(expr.name.lexeme)) {
          throw new NativeCodegenError(`Undefined local variable '${expr.name.lexeme}' in C/native backend.`);
        }
        const op = expr.operator?.lexeme ?? "=";
        return `(${sanitize(expr.name.lexeme)} ${op} ${emitExpr(expr.value, locals)})`;
      }
      case "Unary": {
        if (expr.operator.lexeme === "not") {
          return `(double)(!${emitExpr(expr.right, locals)})`;
        }
        return `(${expr.operator.lexeme}${emitExpr(expr.right, locals)})`;
      }
      case "Binary": {
        const op = expr.operator.type === "AND" ? "&&" : expr.operator.type === "OR" ? "||" : expr.operator.lexeme;
        if (op === "**") {
          return `pow(${emitExpr(expr.left, locals)}, ${emitExpr(expr.right, locals)})`;
        }
        if (op === "%") {
          return `fmod(${emitExpr(expr.left, locals)}, ${emitExpr(expr.right, locals)})`;
        }
        if (["==", "!=", "<", ">", "<=", ">=", "&&", "||"].includes(op)) {
          return `(double)(${emitExpr(expr.left, locals)} ${op} ${emitExpr(expr.right, locals)})`;
        }
        return `(${emitExpr(expr.left, locals)} ${op} ${emitExpr(expr.right, locals)})`;
      }
      case "Call": {
        if (expr.callee.kind !== "Variable") {
          throw new NativeCodegenError("Only direct named calls are supported in C/native backend.");
        }
        const name = expr.callee.name.lexeme;
        const args = expr.arguments.map((a) => emitExpr(a, locals));
        if (name === "print" || name === "println") {
          if (args.length === 1 && expr.arguments[0].kind === "Literal" && typeof expr.arguments[0].value === "string") {
            return `puts(${args[0]})`;
          }
          const fmt = args.map((a, idx) => (expr.arguments[idx].kind === "Literal" && typeof expr.arguments[idx].value === "string" ? "%s" : "%.15g")).join(" ");
          return `printf("${fmt}\\n"${args.length ? ", " + args.join(", ") : ""})`;
        }
        if (!fnNames.has(name)) {
          throw new NativeCodegenError(`Unknown function '${name}' in C/native backend.`);
        }
        return `${sanitize(name)}(${args.join(", ")})`;
      }
      default:
        throw new NativeCodegenError(`Unsupported expression '${expr.kind}' in C/native backend.`);
    }
  };

  const emitStmt = (stmt: Statement, locals: Set<string>, indent: string): string => {
    switch (stmt.kind) {
      case "VarDecl": {
        locals.add(stmt.name.lexeme);
        const init = stmt.value ? emitExpr(stmt.value, locals) : "0.0";
        return `${indent}double ${sanitize(stmt.name.lexeme)} = ${init};`;
      }
      case "Expression":
        return `${indent}${emitExpr(stmt.expression, locals)};`;
      case "Block":
        return [
          `${indent}{`,
          ...stmt.statements.map((s) => emitStmt(s, new Set(locals), indent + "    ")),
          `${indent}}`
        ].join("\n");
      case "If": {
        const lines = [
          `${indent}if (${emitExpr(stmt.condition, locals)})`,
          emitStmt(stmt.thenBranch, new Set(locals), indent)
        ];
        if (stmt.elseBranch) {
          lines.push(`${indent}else`, emitStmt(stmt.elseBranch, new Set(locals), indent));
        }
        return lines.join("\n");
      }
      case "While":
        return [
          `${indent}while (${emitExpr(stmt.condition, locals)})`,
          emitStmt(stmt.body, new Set(locals), indent)
        ].join("\n");
      case "For": {
        if (stmt.iterable.kind !== "Range") {
          throw new NativeCodegenError("Only numeric range 'for' loops are supported in C/native backend.");
        }
        const loopVar = sanitize(stmt.variable.lexeme);
        const start = emitExpr(stmt.iterable.start, locals);
        const end = emitExpr(stmt.iterable.end, locals);
        const bodyLocals = new Set(locals);
        bodyLocals.add(stmt.variable.lexeme);
        return [
          `${indent}for (double ${loopVar} = ${start}; ${loopVar} <= ${end}; ${loopVar} += 1.0)`,
          emitStmt(stmt.body, bodyLocals, indent)
        ].join("\n");
      }
      case "Return":
        return `${indent}return ${stmt.value ? emitExpr(stmt.value, locals) : "0.0"};`;
      case "Break":
        return `${indent}break;`;
      case "Continue":
        return `${indent}continue;`;
      default:
        throw new NativeCodegenError(`Unsupported statement '${stmt.kind}' in C/native backend.`);
    }
  };

  const out: string[] = [
    "/* Generated by SuLang AOT C99 backend */",
    "#include <math.h>",
    "#include <stdio.h>",
    ""
  ];

  // Forward declarations for mutual recursion.
  for (const fn of functions) {
    const params = fn.params.map((p) => `double ${sanitize(p.lexeme)}`).join(", ") || "void";
    out.push(`static double ${sanitize(fn.name.lexeme)}(${params});`);
  }
  if (functions.length > 0) out.push("");

  for (const fn of functions) {
    const locals = new Set(fn.params.map((p) => p.lexeme));
    const params = fn.params.map((p) => `double ${sanitize(p.lexeme)}`).join(", ") || "void";
    out.push(`static double ${sanitize(fn.name.lexeme)}(${params}) {`);
    for (const s of fn.body.statements) {
      out.push(emitStmt(s, locals, "    "));
    }
    out.push("    return 0.0;", "}", "");
  }

  out.push("int main(void) {");
  const mainLocals = new Set<string>();
  for (const s of topLevel) {
    out.push(emitStmt(s, mainLocals, "    "));
  }
  out.push("    return 0;", "}", "");

  return out.join("\n");
}

/**
 * Compile generated C99 source into a native executable binary using the
 * host's `cc` / `clang` / `gcc` toolchain.
 */
export function buildNativeBinary(
  statements: Statement[],
  outputPath: string
): { cSource: string; binaryPath: string; compiler: string } {
  const cSource = compileToC(statements);
  const candidates = ["cc", "clang", "gcc"];
  let compiler: string | null = null;
  for (const c of candidates) {
    const probe = spawnSync(c, ["--version"], { stdio: "ignore" });
    if (probe.status === 0) {
      compiler = c;
      break;
    }
  }
  if (!compiler) {
    throw new NativeCodegenError("No system C compiler (cc, clang, or gcc) found on PATH.");
  }

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "su-native-"));
  const cFile = path.join(tmpDir, "program.c");
  const resolvedOut = path.resolve(outputPath);

  try {
    fs.writeFileSync(cFile, cSource, "utf8");
    const res = spawnSync(compiler, ["-O2", "-std=c99", cFile, "-lm", "-o", resolvedOut], {
      encoding: "utf8"
    });
    if (res.status !== 0) {
      throw new NativeCodegenError(`Native compilation failed (${compiler}): ${res.stderr}`);
    }
    return { cSource, binaryPath: resolvedOut, compiler };
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}
