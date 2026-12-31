/**
 * SuLang bytecode instruction set and serializable chunk representation.
 */

export const enum OpCode {
  OP_CONSTANT = "OP_CONSTANT",
  OP_NULL = "OP_NULL",
  OP_TRUE = "OP_TRUE",
  OP_FALSE = "OP_FALSE",
  OP_POP = "OP_POP",
  OP_DUP = "OP_DUP",

  OP_GET_LOCAL = "OP_GET_LOCAL",
  OP_SET_LOCAL = "OP_SET_LOCAL",
  OP_GET_UPVALUE = "OP_GET_UPVALUE",
  OP_SET_UPVALUE = "OP_SET_UPVALUE",
  OP_CLOSE_UPVALUE = "OP_CLOSE_UPVALUE",
  OP_GET_GLOBAL = "OP_GET_GLOBAL",
  OP_DEFINE_GLOBAL = "OP_DEFINE_GLOBAL",
  OP_SET_GLOBAL = "OP_SET_GLOBAL",

  OP_BUILD_ARRAY = "OP_BUILD_ARRAY",
  OP_BUILD_OBJECT = "OP_BUILD_OBJECT",
  OP_BUILD_RANGE = "OP_BUILD_RANGE",
  OP_TO_ITER = "OP_TO_ITER",
  OP_GET_PROPERTY = "OP_GET_PROPERTY",
  OP_SET_PROPERTY = "OP_SET_PROPERTY",
  OP_GET_INDEX = "OP_GET_INDEX",
  OP_SET_INDEX = "OP_SET_INDEX",

  OP_ADD = "OP_ADD",
  OP_SUB = "OP_SUB",
  OP_MUL = "OP_MUL",
  OP_DIV = "OP_DIV",
  OP_MOD = "OP_MOD",
  OP_POW = "OP_POW",
  OP_EQUAL = "OP_EQUAL",
  OP_NOT_EQUAL = "OP_NOT_EQUAL",
  OP_GREATER = "OP_GREATER",
  OP_GREATER_EQUAL = "OP_GREATER_EQUAL",
  OP_LESS = "OP_LESS",
  OP_LESS_EQUAL = "OP_LESS_EQUAL",
  OP_NEGATE = "OP_NEGATE",
  OP_NOT = "OP_NOT",

  OP_JUMP = "OP_JUMP",
  OP_JUMP_IF_FALSE = "OP_JUMP_IF_FALSE",
  OP_JUMP_IF_TRUE = "OP_JUMP_IF_TRUE",
  OP_LOOP = "OP_LOOP",

  OP_CLOSURE = "OP_CLOSURE",
  OP_CALL = "OP_CALL",
  OP_RETURN = "OP_RETURN",
  OP_CLASS = "OP_CLASS",

  OP_PUSH_HANDLER = "OP_PUSH_HANDLER",
  OP_POP_HANDLER = "OP_POP_HANDLER",
  OP_THROW = "OP_THROW",

  OP_IMPORT = "OP_IMPORT"
}

export interface Instruction {
  op: OpCode;
  arg?: number;
  arg2?: number;
  line: number;
  column: number;
}

export interface UpvalueDescriptor {
  isLocal: boolean;
  index: number;
}

export interface CompiledFunction {
  kind: "function";
  name: string;
  arity: number;
  params: string[];
  isMethod: boolean;
  isInitializer: boolean;
  upvalues: UpvalueDescriptor[];
  chunk: BytecodeChunk;
}

export type ConstantValue = string | number | boolean | null | CompiledFunction;

export interface BytecodeChunk {
  name: string;
  constants: ConstantValue[];
  code: Instruction[];
}

export function isCompiledFunction(value: ConstantValue): value is CompiledFunction {
  return typeof value === "object" && value !== null && value.kind === "function";
}

export function createChunk(name: string): BytecodeChunk {
  return { name, constants: [], code: [] };
}

export function addConstant(chunk: BytecodeChunk, value: ConstantValue): number {
  if (!isCompiledFunction(value)) {
    const existing = chunk.constants.findIndex((c) => Object.is(c, value));
    if (existing >= 0) return existing;
  }
  chunk.constants.push(value);
  return chunk.constants.length - 1;
}
