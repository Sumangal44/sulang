import {
  isCompiledFunction,
  OpCode,
  type BytecodeChunk,
  type ConstantValue,
  type Instruction
} from "./opcodes.ts";

function formatConstant(value: ConstantValue): string {
  if (value === null) return "null";
  if (isCompiledFunction(value)) return `<fn ${value.name}/${value.arity}>`;
  if (typeof value === "string") return JSON.stringify(value);
  return String(value);
}

function formatInstruction(instr: Instruction, offset: number, chunk: BytecodeChunk): string {
  const addr = String(offset).padStart(4, "0");
  const line = String(instr.line).padStart(4, " ");
  const op = instr.op.padEnd(18, " ");

  switch (instr.op) {
    case OpCode.OP_CONSTANT:
    case OpCode.OP_GET_GLOBAL:
    case OpCode.OP_SET_GLOBAL:
    case OpCode.OP_GET_PROPERTY:
    case OpCode.OP_SET_PROPERTY:
    case OpCode.OP_IMPORT: {
      const idx = instr.arg ?? 0;
      const val = chunk.constants[idx];
      return `${addr}  ${line}  ${op} ${idx} (${formatConstant(val)})`;
    }
    case OpCode.OP_DEFINE_GLOBAL: {
      const idx = instr.arg ?? 0;
      const isConst = instr.arg2 === 1 ? " [const]" : "";
      return `${addr}  ${line}  ${op} ${idx} (${formatConstant(chunk.constants[idx])})${isConst}`;
    }
    case OpCode.OP_CLASS: {
      const idx = instr.arg ?? 0;
      const methodCount = instr.arg2 ?? 0;
      return `${addr}  ${line}  ${op} ${idx} (${formatConstant(chunk.constants[idx])}), methods=${methodCount}`;
    }
    case OpCode.OP_CLOSURE: {
      const idx = instr.arg ?? 0;
      const fn = chunk.constants[idx];
      const upinfo = isCompiledFunction(fn)
        ? fn.upvalues.map((u) => `${u.isLocal ? "local" : "up"}:${u.index}`).join(", ")
        : "";
      return `${addr}  ${line}  ${op} ${idx} (${formatConstant(fn)})${upinfo ? ` [${upinfo}]` : ""}`;
    }
    case OpCode.OP_JUMP:
    case OpCode.OP_JUMP_IF_FALSE:
    case OpCode.OP_JUMP_IF_TRUE:
    case OpCode.OP_LOOP:
      return `${addr}  ${line}  ${op} -> ${String(instr.arg ?? 0).padStart(4, "0")}`;
    case OpCode.OP_PUSH_HANDLER:
      return `${addr}  ${line}  ${op} catch -> ${String(instr.arg ?? 0).padStart(4, "0")}, depth=${instr.arg2 ?? 0}`;
    case OpCode.OP_GET_LOCAL:
    case OpCode.OP_SET_LOCAL:
    case OpCode.OP_GET_UPVALUE:
    case OpCode.OP_SET_UPVALUE:
    case OpCode.OP_BUILD_ARRAY:
    case OpCode.OP_BUILD_OBJECT:
    case OpCode.OP_CALL:
      return `${addr}  ${line}  ${op} ${instr.arg ?? 0}`;
    default:
      return `${addr}  ${line}  ${op}`;
  }
}

/**
 * Disassemble a compiled SuLang bytecode chunk and all nested function chunks
 * into a human-readable listing.
 */
export function disassembleChunk(chunk: BytecodeChunk): string {
  const sections: string[] = [];
  const queue: BytecodeChunk[] = [chunk];

  while (queue.length > 0) {
    const current = queue.shift()!;
    const lines: string[] = [`== ${current.name} (${current.code.length} instr) ==`];
    for (let i = 0; i < current.code.length; i++) {
      lines.push(formatInstruction(current.code[i], i, current));
    }
    sections.push(lines.join("\n"));

    for (const c of current.constants) {
      if (isCompiledFunction(c)) {
        queue.push(c.chunk);
      }
    }
  }

  return sections.join("\n\n");
}
