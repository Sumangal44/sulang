import type { Expression, FunctionDeclaration, Statement } from "@su-lang/ast";

/**
 * Direct binary WebAssembly compiler for the numeric subset of SuLang.
 *
 * Compiles top-level SuLang functions operating on IEEE-754 `f64` numbers
 * (arithmetic, comparisons, locals, `if`/`else`, `while`, `return`, and
 * direct/recursive function calls) into valid, executable `.wasm` binaries
 * with zero external dependencies.
 */

const WASM_MAGIC = [0x00, 0x61, 0x73, 0x6d];
const WASM_VERSION = [0x01, 0x00, 0x00, 0x00];

const SEC_TYPE = 1;
const SEC_FUNCTION = 3;
const SEC_EXPORT = 7;
const SEC_CODE = 10;

const VAL_I32 = 0x7f;
const VAL_F64 = 0x7c;
const BLOCK_VOID = 0x40;
const BLOCK_F64 = 0x7c;

function uleb128(value: number): number[] {
  const bytes: number[] = [];
  let v = value >>> 0;
  do {
    let byte = v & 0x7f;
    v >>>= 7;
    if (v !== 0) byte |= 0x80;
    bytes.push(byte);
  } while (v !== 0);
  return bytes;
}

function encodeString(str: string): number[] {
  const encoded = Array.from(new TextEncoder().encode(str));
  return [...uleb128(encoded.length), ...encoded];
}

function encodeF64(value: number): number[] {
  const buf = new ArrayBuffer(8);
  new DataView(buf).setFloat64(0, value, true);
  return Array.from(new Uint8Array(buf));
}

function encodeSection(id: number, content: number[]): number[] {
  return [id, ...uleb128(content.length), ...content];
}

function encodeVec(items: number[][]): number[] {
  const flat: number[] = [];
  for (const item of items) flat.push(...item);
  return [...uleb128(items.length), ...flat];
}

export class WasmCompileError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "WasmCompileError";
  }
}

export interface WasmCompileResult {
  wasm: Uint8Array;
  exports: string[];
}

export function compileToWasm(statements: Statement[]): WasmCompileResult {
  const functions = statements.filter((s): s is FunctionDeclaration => s.kind === "FunDecl");
  if (functions.length === 0) {
    throw new WasmCompileError("No top-level functions found to compile to WebAssembly.");
  }

  const fnIndex = new Map<string, number>();
  functions.forEach((fn, idx) => fnIndex.set(fn.name.lexeme, idx));

  const typeSectionItems: number[][] = [];
  const funcSectionItems: number[][] = [];
  const exportSectionItems: number[][] = [];
  const codeSectionItems: number[][] = [];

  for (let i = 0; i < functions.length; i++) {
    const fn = functions[i];
    const params = fn.params.map(() => VAL_F64);
    typeSectionItems.push([0x60, ...uleb128(params.length), ...params, 0x01, VAL_F64]);
    funcSectionItems.push(uleb128(i));
    exportSectionItems.push([...encodeString(fn.name.lexeme), 0x00, ...uleb128(i)]);

    const localsMap = new Map<string, number>();
    fn.params.forEach((p, idx) => localsMap.set(p.lexeme, idx));
    const extraLocals: number[] = [];

    const allocLocal = (name: string): number => {
      if (localsMap.has(name)) return localsMap.get(name)!;
      const idx = fn.params.length + extraLocals.length;
      extraLocals.push(VAL_F64);
      localsMap.set(name, idx);
      return idx;
    };

    // Pre-scan VarDecls to allocate locals up front.
    const collectVars = (stmts: Statement[]): void => {
      for (const s of stmts) {
        if (s.kind === "VarDecl") allocLocal(s.name.lexeme);
        else if (s.kind === "Block") collectVars(s.statements);
        else if (s.kind === "If") {
          collectVars(s.thenBranch.kind === "Block" ? s.thenBranch.statements : [s.thenBranch]);
          if (s.elseBranch) {
            collectVars(s.elseBranch.kind === "Block" ? s.elseBranch.statements : [s.elseBranch]);
          }
        } else if (s.kind === "While") {
          collectVars(s.body.kind === "Block" ? s.body.statements : [s.body]);
        }
      }
    };
    collectVars(fn.body.statements);

    const bodyBytes: number[] = [];

    const emitExpr = (expr: Expression): void => {
      switch (expr.kind) {
        case "Literal":
          if (typeof expr.value === "number") {
            bodyBytes.push(0x44, ...encodeF64(expr.value)); // f64.const
          } else if (typeof expr.value === "boolean") {
            bodyBytes.push(0x44, ...encodeF64(expr.value ? 1 : 0));
          } else {
            throw new WasmCompileError(`Unsupported literal '${String(expr.value)}' in Wasm target.`);
          }
          break;
        case "Variable": {
          const idx = localsMap.get(expr.name.lexeme);
          if (idx === undefined) {
            throw new WasmCompileError(`Undefined local variable '${expr.name.lexeme}' in Wasm target.`);
          }
          bodyBytes.push(0x20, ...uleb128(idx)); // local.get
          break;
        }
        case "Assignment": {
          if (expr.object || !expr.name) {
            throw new WasmCompileError("Member assignments are not supported in the numeric Wasm target.");
          }
          const idx = localsMap.get(expr.name.lexeme);
          if (idx === undefined) {
            throw new WasmCompileError(`Undefined local variable '${expr.name.lexeme}' in Wasm target.`);
          }
          const op = expr.operator?.lexeme ?? "=";
          if (op === "=") {
            emitExpr(expr.value);
          } else {
            bodyBytes.push(0x20, ...uleb128(idx));
            emitExpr(expr.value);
            if (op === "+=") bodyBytes.push(0xa0); // f64.add
            else if (op === "-=") bodyBytes.push(0xa1); // f64.sub
            else if (op === "*=") bodyBytes.push(0xa2); // f64.mul
            else if (op === "/=") bodyBytes.push(0xa3); // f64.div
          }
          bodyBytes.push(0x22, ...uleb128(idx)); // local.tee
          break;
        }
        case "Unary":
          if (expr.operator.lexeme === "-") {
            emitExpr(expr.right);
            bodyBytes.push(0x9a); // f64.neg
          } else {
            emitCond(expr.right);
            bodyBytes.push(0x45); // i32.eqz
            bodyBytes.push(0xb8); // f64.convert_i32_u
          }
          break;
        case "Binary": {
          emitExpr(expr.left);
          emitExpr(expr.right);
          switch (expr.operator.lexeme) {
            case "+": bodyBytes.push(0xa0); break;
            case "-": bodyBytes.push(0xa1); break;
            case "*": bodyBytes.push(0xa2); break;
            case "/": bodyBytes.push(0xa3); break;
            case "==": bodyBytes.push(0x61, 0xb8); break; // f64.eq -> f64
            case "!=": bodyBytes.push(0x62, 0xb8); break; // f64.ne -> f64
            case "<": bodyBytes.push(0x63, 0xb8); break;  // f64.lt -> f64
            case ">": bodyBytes.push(0x64, 0xb8); break;  // f64.gt -> f64
            case "<=": bodyBytes.push(0x65, 0xb8); break; // f64.le -> f64
            case ">=": bodyBytes.push(0x66, 0xb8); break; // f64.ge -> f64
            default:
              throw new WasmCompileError(`Unsupported operator '${expr.operator.lexeme}' in Wasm target.`);
          }
          break;
        }
        case "Call": {
          if (expr.callee.kind !== "Variable") {
            throw new WasmCompileError("Only direct named function calls are supported in the numeric Wasm target.");
          }
          const targetIdx = fnIndex.get(expr.callee.name.lexeme);
          if (targetIdx === undefined) {
            throw new WasmCompileError(`Unknown function '${expr.callee.name.lexeme}' in Wasm target.`);
          }
          for (const arg of expr.arguments) emitExpr(arg);
          bodyBytes.push(0x10, ...uleb128(targetIdx)); // call
          break;
        }
        default:
          throw new WasmCompileError(`Unsupported expression '${expr.kind}' in numeric Wasm target.`);
      }
    };

    const emitCond = (expr: Expression): void => {
      if (expr.kind === "Binary" && ["==", "!=", "<", ">", "<=", ">="].includes(expr.operator.lexeme)) {
        emitExpr(expr.left);
        emitExpr(expr.right);
        switch (expr.operator.lexeme) {
          case "==": bodyBytes.push(0x61); break;
          case "!=": bodyBytes.push(0x62); break;
          case "<": bodyBytes.push(0x63); break;
          case ">": bodyBytes.push(0x64); break;
          case "<=": bodyBytes.push(0x65); break;
          case ">=": bodyBytes.push(0x66); break;
        }
        return;
      }
      emitExpr(expr);
      bodyBytes.push(0x44, ...encodeF64(0), 0x62); // f64.ne 0.0 -> i32
    };

    const emitStmt = (stmt: Statement): void => {
      switch (stmt.kind) {
        case "VarDecl": {
          const idx = allocLocal(stmt.name.lexeme);
          if (stmt.value) emitExpr(stmt.value);
          else bodyBytes.push(0x44, ...encodeF64(0));
          bodyBytes.push(0x21, ...uleb128(idx)); // local.set
          break;
        }
        case "Expression":
          emitExpr(stmt.expression);
          bodyBytes.push(0x1a); // drop
          break;
        case "Block":
          for (const s of stmt.statements) emitStmt(s);
          break;
        case "Return":
          if (stmt.value) emitExpr(stmt.value);
          else bodyBytes.push(0x44, ...encodeF64(0));
          bodyBytes.push(0x0f); // return
          break;
        case "If":
          emitCond(stmt.condition);
          bodyBytes.push(0x04, BLOCK_VOID); // if
          emitStmt(stmt.thenBranch);
          if (stmt.elseBranch) {
            bodyBytes.push(0x05); // else
            emitStmt(stmt.elseBranch);
          }
          bodyBytes.push(0x0b); // end
          break;
        case "While":
          bodyBytes.push(0x02, BLOCK_VOID); // block $exit
          bodyBytes.push(0x03, BLOCK_VOID); // loop $top
          emitCond(stmt.condition);
          bodyBytes.push(0x45, 0x0d, 0x01); // i32.eqz; br_if $exit
          emitStmt(stmt.body);
          bodyBytes.push(0x0c, 0x00); // br $top
          bodyBytes.push(0x0b); // end loop
          bodyBytes.push(0x0b); // end block
          break;
        default:
          throw new WasmCompileError(`Unsupported statement '${stmt.kind}' in numeric Wasm target.`);
      }
    };

    for (const stmt of fn.body.statements) emitStmt(stmt);
    // Default return value 0.0 if control falls off the end.
    bodyBytes.push(0x44, ...encodeF64(0), 0x0b); // f64.const 0; end

    // Reference unused type constant check: keep VAL_I32 documented via void check.
    void BLOCK_F64;
    void VAL_I32;

    const localDecls =
      extraLocals.length > 0 ? [...uleb128(1), ...uleb128(extraLocals.length), VAL_F64] : [0x00];
    const fnBody = [...localDecls, ...bodyBytes];
    codeSectionItems.push([...uleb128(fnBody.length), ...fnBody]);
  }

  const moduleBytes = [
    ...WASM_MAGIC,
    ...WASM_VERSION,
    ...encodeSection(SEC_TYPE, encodeVec(typeSectionItems)),
    ...encodeSection(SEC_FUNCTION, encodeVec(funcSectionItems)),
    ...encodeSection(SEC_EXPORT, encodeVec(exportSectionItems)),
    ...encodeSection(SEC_CODE, encodeVec(codeSectionItems))
  ];

  return {
    wasm: new Uint8Array(moduleBytes),
    exports: functions.map((f) => f.name.lexeme)
  };
}

/**
 * Emits human-readable WebAssembly Text Format (`.wat`) for the numeric
 * subset of SuLang, matching the functions emitted by `compileToWasm`.
 */
export function compileToWat(statements: Statement[]): string {
  const functions = statements.filter((s): s is FunctionDeclaration => s.kind === "FunDecl");
  if (functions.length === 0) {
    throw new WasmCompileError("No top-level functions found to compile to WAT.");
  }

  const fnNames = new Set(functions.map((f) => f.name.lexeme));
  const lines: string[] = ["(module"];

  for (const fn of functions) {
    const localsSet = new Set<string>(fn.params.map((p) => p.lexeme));
    const extraLocals: string[] = [];

    const collectVars = (stmts: Statement[]): void => {
      for (const s of stmts) {
        if (s.kind === "VarDecl" && !localsSet.has(s.name.lexeme)) {
          localsSet.add(s.name.lexeme);
          extraLocals.push(s.name.lexeme);
        } else if (s.kind === "Block") {
          collectVars(s.statements);
        } else if (s.kind === "If") {
          collectVars(s.thenBranch.kind === "Block" ? s.thenBranch.statements : [s.thenBranch]);
          if (s.elseBranch) {
            collectVars(s.elseBranch.kind === "Block" ? s.elseBranch.statements : [s.elseBranch]);
          }
        } else if (s.kind === "While") {
          collectVars(s.body.kind === "Block" ? s.body.statements : [s.body]);
        }
      }
    };
    collectVars(fn.body.statements);

    const paramSig = fn.params.map((p) => `(param $${p.lexeme} f64)`).join(" ");
    lines.push(
      `  (func $${fn.name.lexeme} (export "${fn.name.lexeme}")${paramSig ? " " + paramSig : ""} (result f64)`
    );
    for (const local of extraLocals) {
      lines.push(`    (local $${local} f64)`);
    }

    const emitExpr = (expr: Expression): string => {
      switch (expr.kind) {
        case "Literal":
          if (typeof expr.value === "number") return `(f64.const ${expr.value})`;
          if (typeof expr.value === "boolean") return `(f64.const ${expr.value ? 1 : 0})`;
          throw new WasmCompileError(`Unsupported literal '${String(expr.value)}' in WAT target.`);
        case "Variable":
          if (!localsSet.has(expr.name.lexeme)) {
            throw new WasmCompileError(`Undefined local variable '${expr.name.lexeme}' in WAT target.`);
          }
          return `(local.get $${expr.name.lexeme})`;
        case "Assignment": {
          if (expr.object || !expr.name) {
            throw new WasmCompileError("Member assignments are not supported in the numeric WAT target.");
          }
          const name = expr.name.lexeme;
          if (!localsSet.has(name)) {
            throw new WasmCompileError(`Undefined local variable '${name}' in WAT target.`);
          }
          const op = expr.operator?.lexeme ?? "=";
          let valueExpr = emitExpr(expr.value);
          if (op === "+=") valueExpr = `(f64.add (local.get $${name}) ${valueExpr})`;
          else if (op === "-=") valueExpr = `(f64.sub (local.get $${name}) ${valueExpr})`;
          else if (op === "*=") valueExpr = `(f64.mul (local.get $${name}) ${valueExpr})`;
          else if (op === "/=") valueExpr = `(f64.div (local.get $${name}) ${valueExpr})`;
          return `(local.tee $${name} ${valueExpr})`;
        }
        case "Unary":
          if (expr.operator.lexeme === "-") return `(f64.neg ${emitExpr(expr.right)})`;
          return `(f64.convert_i32_u (i32.eqz ${emitCond(expr.right)}))`;
        case "Binary": {
          const left = emitExpr(expr.left);
          const right = emitExpr(expr.right);
          switch (expr.operator.lexeme) {
            case "+": return `(f64.add ${left} ${right})`;
            case "-": return `(f64.sub ${left} ${right})`;
            case "*": return `(f64.mul ${left} ${right})`;
            case "/": return `(f64.div ${left} ${right})`;
            case "==": return `(f64.convert_i32_u (f64.eq ${left} ${right}))`;
            case "!=": return `(f64.convert_i32_u (f64.ne ${left} ${right}))`;
            case "<": return `(f64.convert_i32_u (f64.lt ${left} ${right}))`;
            case ">": return `(f64.convert_i32_u (f64.gt ${left} ${right}))`;
            case "<=": return `(f64.convert_i32_u (f64.le ${left} ${right}))`;
            case ">=": return `(f64.convert_i32_u (f64.ge ${left} ${right}))`;
            default:
              throw new WasmCompileError(`Unsupported operator '${expr.operator.lexeme}' in WAT target.`);
          }
        }
        case "Call": {
          if (expr.callee.kind !== "Variable") {
            throw new WasmCompileError("Only direct named function calls are supported in the numeric WAT target.");
          }
          const target = expr.callee.name.lexeme;
          if (!fnNames.has(target)) {
            throw new WasmCompileError(`Unknown function '${target}' in WAT target.`);
          }
          const args = expr.arguments.map((a) => emitExpr(a)).join(" ");
          return `(call $${target}${args ? " " + args : ""})`;
        }
        default:
          throw new WasmCompileError(`Unsupported expression '${expr.kind}' in numeric WAT target.`);
      }
    };

    const emitCond = (expr: Expression): string => {
      if (expr.kind === "Binary" && ["==", "!=", "<", ">", "<=", ">="].includes(expr.operator.lexeme)) {
        const left = emitExpr(expr.left);
        const right = emitExpr(expr.right);
        const opMap: Record<string, string> = {
          "==": "f64.eq",
          "!=": "f64.ne",
          "<": "f64.lt",
          ">": "f64.gt",
          "<=": "f64.le",
          ">=": "f64.ge"
        };
        return `(${opMap[expr.operator.lexeme]} ${left} ${right})`;
      }
      return `(f64.ne ${emitExpr(expr)} (f64.const 0))`;
    };

    let loopDepth = 0;
    const emitStmt = (stmt: Statement, indent: string): void => {
      switch (stmt.kind) {
        case "VarDecl": {
          const val = stmt.value ? emitExpr(stmt.value) : "(f64.const 0)";
          lines.push(`${indent}(local.set $${stmt.name.lexeme} ${val})`);
          break;
        }
        case "Expression":
          lines.push(`${indent}(drop ${emitExpr(stmt.expression)})`);
          break;
        case "Block":
          for (const s of stmt.statements) emitStmt(s, indent);
          break;
        case "Return":
          lines.push(`${indent}(return ${stmt.value ? emitExpr(stmt.value) : "(f64.const 0)"})`);
          break;
        case "If":
          lines.push(`${indent}(if ${emitCond(stmt.condition)}`);
          lines.push(`${indent}  (then`);
          emitStmt(stmt.thenBranch, indent + "    ");
          lines.push(`${indent}  )`);
          if (stmt.elseBranch) {
            lines.push(`${indent}  (else`);
            emitStmt(stmt.elseBranch, indent + "    ");
            lines.push(`${indent}  )`);
          }
          lines.push(`${indent})`);
          break;
        case "While": {
          const id = loopDepth++;
          lines.push(`${indent}(block $exit_${id}`);
          lines.push(`${indent}  (loop $top_${id}`);
          lines.push(`${indent}    (br_if $exit_${id} (i32.eqz ${emitCond(stmt.condition)}))`);
          emitStmt(stmt.body, indent + "    ");
          lines.push(`${indent}    (br $top_${id})`);
          lines.push(`${indent}  )`);
          lines.push(`${indent})`);
          break;
        }
        default:
          throw new WasmCompileError(`Unsupported statement '${stmt.kind}' in numeric WAT target.`);
      }
    };

    for (const stmt of fn.body.statements) emitStmt(stmt, "    ");
    lines.push("    (f64.const 0)");
    lines.push("  )");
  }

  lines.push(")");
  return lines.join("\n") + "\n";
}
