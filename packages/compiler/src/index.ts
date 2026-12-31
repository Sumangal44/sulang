export {
  OpCode,
  createChunk,
  addConstant,
  isCompiledFunction,
  type Instruction,
  type UpvalueDescriptor,
  type CompiledFunction,
  type ConstantValue,
  type BytecodeChunk
} from "./opcodes.ts";
export { BytecodeCompiler, CompileError } from "./compiler.ts";
export { disassembleChunk } from "./disassembler.ts";
export { SuVM, type VMOptions } from "./vm.ts";
export { SuDebugger, type DebugSnapshot } from "./debugger.ts";
