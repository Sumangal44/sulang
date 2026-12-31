import {
  isArray,
  isBoolean,
  isEqual,
  isInstance,
  isNumber,
  isObject,
  isString,
  isTruthy,
  makeArray,
  makeBoolean,
  makeNativeFunction,
  makeNull,
  makeNumber,
  makeObject,
  makeString,
  ModuleLoader,
  RuntimeError,
  stringifyValue,
  ThrowError,
  type ModuleResolver,
  type NativeCallContext,
  type SArray,
  type SNativeFunction,
  type SObject,
  type SString,
  type SValue
} from "@su-lang/runtime";
import {
  isCompiledFunction,
  OpCode,
  type CompiledFunction,
  type ConstantValue,
  type Instruction
} from "./opcodes.ts";

interface UpvalueCell {
  stackIndex: number; // >= 0 while open, -1 once closed
  closed: SValue;
}

interface VMClosure {
  type: "function";
  name: string;
  arity: number;
  fn: CompiledFunction;
  upvalues: UpvalueCell[];
  boundThis?: VMInstance;
}

interface VMClass {
  type: "class";
  name: string;
  methods: Map<string, VMClosure>;
}

interface VMInstance {
  type: "instance";
  klass: VMClass;
  fields: Map<string, SValue>;
}

type VMValue = Exclude<SValue, { type: "function" | "class" | "instance" }> | VMClosure | VMClass | VMInstance;

interface CallFrame {
  closure: VMClosure;
  ip: number;
  slotBase: number;
}

interface ExceptionHandler {
  catchIp: number;
  frameIndex: number;
  stackTop: number;
}

export interface VMOptions {
  input?: (prompt: string) => string;
  output?: (text: string) => void;
  resolveModule?: ModuleResolver;
  currentDir?: string | null;
  maxCallDepth?: number;
  maxSteps?: number;
  maxRangeSize?: number;
}

const DEFAULT_MAX_CALL_DEPTH = 500;
const DEFAULT_MAX_RANGE_SIZE = 1_000_000;

function isVMClosure(v: VMValue): v is VMClosure {
  return v.type === "function" && "fn" in v;
}

function isVMClass(v: VMValue): v is VMClass {
  return v.type === "class" && !("superclass" in v);
}

function isVMInstance(v: VMValue): v is VMInstance {
  return v.type === "instance";
}

function vmStringify(value: VMValue): string {
  if (value.type === "function") return `<function ${value.name}>`;
  if (value.type === "native") return `<function ${value.name}>`;
  if (value.type === "class") return `<class ${value.name}>`;
  if (value.type === "instance") return `<${value.klass.name} instance>`;
  if (value.type === "array") {
    return `[${value.items.map((i) => vmStringify(i as VMValue)).join(", ")}]`;
  }
  if (value.type === "object") {
    return `{${Array.from(value.properties.entries())
      .map(([k, v]) => `${k}: ${vmStringify(v as VMValue)}`)
      .join(", ")}}`;
  }
  return stringifyValue(value as SValue);
}

/**
 * Stack-based bytecode Virtual Machine for SuLang.
 *
 * Executes chunks emitted by `BytecodeCompiler` with open/closed upvalue
 * closures, nested exception handler unwinding, bound methods, stdlib interop,
 * and configurable call-depth / step / range safety limits. Never uses `eval()`.
 */
export class SuVM {
  private stack: VMValue[] = [];
  private frames: CallFrame[] = [];
  private openUpvalues: UpvalueCell[] = [];
  private handlers: ExceptionHandler[] = [];
  private globals = new Map<string, VMValue>();
  private constGlobals = new Set<string>();
  private moduleLoader: ModuleLoader;
  private currentDir: string | null;

  private readonly inputProvider?: (prompt: string) => string;
  private readonly outputSink: (text: string) => void;
  private readonly maxCallDepth: number;
  private readonly maxSteps: number;
  private readonly maxRangeSize: number;
  private steps = 0;
  private readonly nativeContext: NativeCallContext;

  constructor(options: VMOptions = {}) {
    this.inputProvider = options.input;
    this.outputSink =
      options.output ??
      ((text: string) => {
        if (typeof process !== "undefined" && process.stdout?.write) {
          process.stdout.write(text);
        }
      });
    this.moduleLoader = new ModuleLoader(options.resolveModule);
    this.currentDir = options.currentDir ?? null;
    this.maxCallDepth = options.maxCallDepth ?? DEFAULT_MAX_CALL_DEPTH;
    this.maxSteps = options.maxSteps ?? Number.POSITIVE_INFINITY;
    this.maxRangeSize = options.maxRangeSize ?? DEFAULT_MAX_RANGE_SIZE;
    this.nativeContext = {
      call: (callee, args, location = { line: 0, column: 0 }) =>
        this.callValueSync(callee as VMValue, args as VMValue[], location) as SValue,
      isTruthy
    };
    this.defineBuiltins();
  }

  getGlobalNames(): string[] {
    return Array.from(this.globals.keys());
  }

  getExports(): Record<string, SValue> {
    const out: Record<string, SValue> = {};
    for (const [k, v] of this.globals.entries()) {
      out[k] = v as SValue;
    }
    return out;
  }

  run(fn: CompiledFunction): { ok: true; value: SValue } | { ok: false; error: RuntimeError } {
    this.stack = [];
    this.frames = [];
    this.openUpvalues = [];
    this.handlers = [];
    this.steps = 0;

    const rootClosure: VMClosure = {
      type: "function",
      name: fn.name,
      arity: fn.arity,
      fn,
      upvalues: []
    };
    this.stack.push(rootClosure);
    this.frames.push({ closure: rootClosure, ip: 0, slotBase: 0 });

    try {
      const value = this.executeLoop(0);
      return { ok: true, value: value as SValue };
    } catch (error) {
      if (error instanceof RuntimeError) return { ok: false, error };
      if (error instanceof ThrowError) {
        return { ok: false, error: new RuntimeError(error.message, error.line, error.column) };
      }
      throw error;
    }
  }

  private callValueSync(
    callee: VMValue,
    args: VMValue[],
    location: { line: number; column: number }
  ): VMValue {
    if (callee.type === "native") {
      if (callee.arity !== -1 && args.length !== callee.arity) {
        throw new RuntimeError(
          `Expected ${callee.arity} arguments but got ${args.length}.`,
          location.line,
          location.column
        );
      }
      try {
        return callee.call(args as SValue[], this.nativeContext) as VMValue;
      } catch (err) {
        if (err instanceof RuntimeError || err instanceof ThrowError) throw err;
        throw new RuntimeError(
          err instanceof Error ? err.message : String(err),
          location.line,
          location.column
        );
      }
    }

    if (isVMClosure(callee)) {
      const baseDepth = this.frames.length;
      const slotBase = this.stack.length;
      this.stack.push(callee.boundThis ?? callee);
      for (const arg of args) this.stack.push(arg);
      this.pushFrame(callee, args.length, slotBase, location);
      return this.executeLoop(baseDepth);
    }

    if (isVMClass(callee)) {
      const instance: VMInstance = { type: "instance", klass: callee, fields: new Map() };
      const init = callee.methods.get("init");
      if (init) {
        const boundInit: VMClosure = { ...init, boundThis: instance };
        this.callValueSync(boundInit, args, location);
      }
      return instance;
    }

    throw new RuntimeError("Can only call functions and classes.", location.line, location.column);
  }

  private pushFrame(
    closure: VMClosure,
    argCount: number,
    slotBase: number,
    location: { line: number; column: number }
  ): void {
    if (closure.arity !== argCount) {
      throw new RuntimeError(
        `Expected ${closure.arity} arguments but got ${argCount}.`,
        location.line,
        location.column
      );
    }
    if (this.frames.length >= this.maxCallDepth) {
      throw new RuntimeError(
        `Maximum call stack depth (${this.maxCallDepth}) exceeded.`,
        location.line,
        location.column
      );
    }
    this.frames.push({ closure, ip: 0, slotBase });
  }

  private executeLoop(stopDepth: number): VMValue {
    while (this.frames.length > stopDepth) {
      const frame = this.frames[this.frames.length - 1];
      const instr = frame.closure.fn.chunk.code[frame.ip++];
      if (!instr) {
        this.frames.pop();
        continue;
      }

      this.steps++;
      if (this.steps > this.maxSteps) {
        throw new RuntimeError(
          `Execution step limit (${this.maxSteps}) exceeded.`,
          instr.line,
          instr.column
        );
      }

      try {
        const ret = this.dispatch(frame, instr, stopDepth);
        if (ret !== undefined) {
          return ret;
        }
      } catch (error) {
        if (error instanceof RuntimeError || error instanceof ThrowError) {
          if (this.unwindToHandler(error, stopDepth)) {
            continue;
          }
        }
        throw error;
      }
    }
    return makeNull();
  }

  private dispatch(frame: CallFrame, instr: Instruction, stopDepth: number): VMValue | undefined {
    const chunk = frame.closure.fn.chunk;
    const loc = { line: instr.line, column: instr.column };

    switch (instr.op) {
      case OpCode.OP_CONSTANT:
        this.stack.push(this.constToValue(chunk.constants[instr.arg!]));
        break;
      case OpCode.OP_NULL:
        this.stack.push(makeNull());
        break;
      case OpCode.OP_TRUE:
        this.stack.push(makeBoolean(true));
        break;
      case OpCode.OP_FALSE:
        this.stack.push(makeBoolean(false));
        break;
      case OpCode.OP_POP:
        this.stack.pop();
        break;
      case OpCode.OP_DUP:
        this.stack.push(this.stack[this.stack.length - 1]);
        break;

      case OpCode.OP_GET_LOCAL:
        this.stack.push(this.stack[frame.slotBase + instr.arg!]);
        break;
      case OpCode.OP_SET_LOCAL:
        this.stack[frame.slotBase + instr.arg!] = this.stack[this.stack.length - 1];
        break;
      case OpCode.OP_GET_UPVALUE:
        this.stack.push(this.readUpvalue(frame.closure.upvalues[instr.arg!]));
        break;
      case OpCode.OP_SET_UPVALUE:
        this.writeUpvalue(frame.closure.upvalues[instr.arg!], this.stack[this.stack.length - 1]);
        break;
      case OpCode.OP_CLOSE_UPVALUE:
        this.closeUpvalues(this.stack.length - 1);
        this.stack.pop();
        break;
      case OpCode.OP_GET_GLOBAL: {
        const name = chunk.constants[instr.arg!] as string;
        if (!this.globals.has(name)) {
          throw new RuntimeError(`Undefined variable: ${name}`, loc.line, loc.column);
        }
        this.stack.push(this.globals.get(name)!);
        break;
      }
      case OpCode.OP_DEFINE_GLOBAL: {
        const name = chunk.constants[instr.arg!] as string;
        const value = this.stack.pop()!;
        this.globals.set(name, value);
        if (instr.arg2 === 1) this.constGlobals.add(name);
        else this.constGlobals.delete(name);
        break;
      }
      case OpCode.OP_SET_GLOBAL: {
        const name = chunk.constants[instr.arg!] as string;
        if (!this.globals.has(name)) {
          throw new RuntimeError(`Undefined variable: ${name}`, loc.line, loc.column);
        }
        if (this.constGlobals.has(name)) {
          throw new RuntimeError(`Cannot assign to constant variable: ${name}`, loc.line, loc.column);
        }
        this.globals.set(name, this.stack[this.stack.length - 1]);
        break;
      }

      case OpCode.OP_BUILD_ARRAY: {
        const count = instr.arg!;
        const items = this.stack.splice(this.stack.length - count, count);
        this.stack.push(makeArray(items as SValue[]));
        break;
      }
      case OpCode.OP_BUILD_OBJECT: {
        const count = instr.arg!;
        const entries: [string, SValue][] = [];
        const start = this.stack.length - count * 2;
        for (let i = 0; i < count; i++) {
          const key = vmStringify(this.stack[start + i * 2]);
          const val = this.stack[start + i * 2 + 1] as SValue;
          entries.push([key, val]);
        }
        this.stack.length = start;
        this.stack.push(makeObject(entries));
        break;
      }
      case OpCode.OP_BUILD_RANGE: {
        const endVal = this.stack.pop()!;
        const startVal = this.stack.pop()!;
        if (!isNumber(startVal as SValue) || !isNumber(endVal as SValue)) {
          throw new RuntimeError("Expected a number.", loc.line, loc.column);
        }
        const start = (startVal as { value: number }).value;
        const end = (endVal as { value: number }).value;
        const count = Math.abs(end - start) + 1;
        if (count > this.maxRangeSize) {
          throw new RuntimeError(
            `Range size (${count}) exceeds maximum limit (${this.maxRangeSize}).`,
            loc.line,
            loc.column
          );
        }
        const items: SValue[] = [];
        if (start <= end) {
          for (let i = start; i <= end; i++) items.push(makeNumber(i));
        } else {
          for (let i = start; i >= end; i--) items.push(makeNumber(i));
        }
        this.stack.push(makeArray(items));
        break;
      }
      case OpCode.OP_TO_ITER: {
        const val = this.stack.pop()!;
        if (isArray(val as SValue)) {
          this.stack.push(makeArray([...(val as SArray).items]));
        } else if (isString(val as SValue)) {
          this.stack.push(makeArray(Array.from((val as SString).value, makeString)));
        } else {
          throw new RuntimeError("Expected an array, range, or string.", loc.line, loc.column);
        }
        break;
      }
      case OpCode.OP_GET_PROPERTY: {
        const name = chunk.constants[instr.arg!] as string;
        const obj = this.stack.pop()!;
        this.stack.push(this.getProperty(obj, name, loc));
        break;
      }
      case OpCode.OP_SET_PROPERTY: {
        const name = chunk.constants[instr.arg!] as string;
        const value = this.stack.pop()!;
        const obj = this.stack.pop()!;
        if (isVMInstance(obj)) {
          obj.fields.set(name, value as SValue);
        } else if (isObject(obj as SValue)) {
          (obj as SObject).properties.set(name, value as SValue);
        } else {
          throw new RuntimeError("Cannot set property on non-object value.", loc.line, loc.column);
        }
        this.stack.push(value);
        break;
      }
      case OpCode.OP_GET_INDEX: {
        const keyVal = this.stack.pop()!;
        const obj = this.stack.pop()!;
        this.stack.push(this.getIndex(obj, keyVal, loc));
        break;
      }
      case OpCode.OP_SET_INDEX: {
        const value = this.stack.pop()!;
        const keyVal = this.stack.pop()!;
        const obj = this.stack.pop()!;
        if (isArray(obj as SValue)) {
          if (!isNumber(keyVal as SValue) || !Number.isInteger((keyVal as { value: number }).value)) {
            throw new RuntimeError("Array index must be an integer.", loc.line, loc.column);
          }
          const idx = (keyVal as { value: number }).value;
          const items = (obj as SArray).items;
          if (idx < 0 || idx >= items.length) {
            throw new RuntimeError(`Array index out of bounds: ${idx}`, loc.line, loc.column);
          }
          items[idx] = value as SValue;
        } else if (isVMInstance(obj)) {
          obj.fields.set(vmStringify(keyVal), value as SValue);
        } else if (isObject(obj as SValue)) {
          (obj as SObject).properties.set(vmStringify(keyVal), value as SValue);
        } else {
          throw new RuntimeError("Cannot set property on non-object value.", loc.line, loc.column);
        }
        this.stack.push(value);
        break;
      }

      case OpCode.OP_ADD: {
        const b = this.stack.pop()!;
        const a = this.stack.pop()!;
        if (isNumber(a as SValue) && isNumber(b as SValue)) {
          this.stack.push(makeNumber((a as { value: number }).value + (b as { value: number }).value));
        } else if (isString(a as SValue)) {
          this.stack.push(makeString((a as SString).value + vmStringify(b)));
        } else {
          throw new RuntimeError("Unsupported operands for '+'.", loc.line, loc.column);
        }
        break;
      }
      case OpCode.OP_SUB:
        this.numericBinary(loc, (a, b) => a - b);
        break;
      case OpCode.OP_MUL:
        this.numericBinary(loc, (a, b) => a * b);
        break;
      case OpCode.OP_DIV:
        this.numericBinary(loc, (a, b) => {
          if (b === 0) throw new RuntimeError("Division by zero.", loc.line, loc.column);
          return a / b;
        });
        break;
      case OpCode.OP_MOD:
        this.numericBinary(loc, (a, b) => {
          if (b === 0) throw new RuntimeError("Modulo by zero.", loc.line, loc.column);
          return a % b;
        });
        break;
      case OpCode.OP_POW:
        this.numericBinary(loc, (a, b) => Math.pow(a, b));
        break;
      case OpCode.OP_EQUAL: {
        const b = this.stack.pop()!;
        const a = this.stack.pop()!;
        this.stack.push(makeBoolean(isEqual(a as SValue, b as SValue)));
        break;
      }
      case OpCode.OP_NOT_EQUAL: {
        const b = this.stack.pop()!;
        const a = this.stack.pop()!;
        this.stack.push(makeBoolean(!isEqual(a as SValue, b as SValue)));
        break;
      }
      case OpCode.OP_GREATER:
        this.numericCompare(loc, (a, b) => a > b);
        break;
      case OpCode.OP_GREATER_EQUAL:
        this.numericCompare(loc, (a, b) => a >= b);
        break;
      case OpCode.OP_LESS:
        this.numericCompare(loc, (a, b) => a < b);
        break;
      case OpCode.OP_LESS_EQUAL:
        this.numericCompare(loc, (a, b) => a <= b);
        break;
      case OpCode.OP_NEGATE: {
        const a = this.stack.pop()!;
        if (!isNumber(a as SValue)) {
          throw new RuntimeError("Operand must be a number.", loc.line, loc.column);
        }
        this.stack.push(makeNumber(-(a as { value: number }).value));
        break;
      }
      case OpCode.OP_NOT:
        this.stack.push(makeBoolean(!isTruthy(this.stack.pop() as SValue)));
        break;

      case OpCode.OP_JUMP:
        frame.ip = instr.arg!;
        break;
      case OpCode.OP_JUMP_IF_FALSE:
        if (!isTruthy(this.stack[this.stack.length - 1] as SValue)) {
          frame.ip = instr.arg!;
        }
        break;
      case OpCode.OP_JUMP_IF_TRUE:
        if (isTruthy(this.stack[this.stack.length - 1] as SValue)) {
          frame.ip = instr.arg!;
        }
        break;
      case OpCode.OP_LOOP:
        frame.ip = instr.arg!;
        break;

      case OpCode.OP_CLOSURE: {
        const fn = chunk.constants[instr.arg!] as CompiledFunction;
        const upvalues: UpvalueCell[] = fn.upvalues.map((desc) =>
          desc.isLocal
            ? this.captureUpvalue(frame.slotBase + desc.index)
            : frame.closure.upvalues[desc.index]
        );
        const closure: VMClosure = {
          type: "function",
          name: fn.name,
          arity: fn.arity,
          fn,
          upvalues
        };
        this.stack.push(closure);
        break;
      }
      case OpCode.OP_CALL: {
        const argCount = instr.arg!;
        const calleeSlot = this.stack.length - argCount - 1;
        const callee = this.stack[calleeSlot];
        if (callee.type === "native") {
          const args = this.stack.splice(calleeSlot + 1, argCount);
          this.stack.pop(); // pop callee
          const res = this.callValueSync(callee, args, loc);
          this.stack.push(res);
        } else if (isVMClosure(callee)) {
          if (callee.boundThis !== undefined) {
            this.stack[calleeSlot] = callee.boundThis;
          }
          this.pushFrame(callee, argCount, calleeSlot, loc);
        } else if (isVMClass(callee)) {
          const instance: VMInstance = { type: "instance", klass: callee, fields: new Map() };
          const init = callee.methods.get("init");
          if (init) {
            const boundInit: VMClosure = { ...init, boundThis: instance };
            this.stack[calleeSlot] = instance;
            this.pushFrame(boundInit, argCount, calleeSlot, loc);
          } else {
            this.stack.splice(calleeSlot, argCount + 1, instance);
          }
        } else {
          throw new RuntimeError("Can only call functions and classes.", loc.line, loc.column);
        }
        break;
      }
      case OpCode.OP_RETURN: {
        const result = this.stack.pop()!;
        this.closeUpvalues(frame.slotBase);
        this.frames.pop();
        this.stack.length = frame.slotBase;
        if (this.frames.length === stopDepth) {
          return result;
        }
        this.stack.push(result);
        break;
      }
      case OpCode.OP_CLASS: {
        const className = chunk.constants[instr.arg!] as string;
        const methodCount = instr.arg2!;
        const methods = new Map<string, VMClosure>();
        const start = this.stack.length - methodCount * 2;
        for (let i = 0; i < methodCount; i++) {
          const name = (this.stack[start + i * 2] as SString).value;
          const closure = this.stack[start + i * 2 + 1] as VMClosure;
          methods.set(name, closure);
        }
        this.stack.length = start;
        this.stack.push({ type: "class", name: className, methods });
        break;
      }

      case OpCode.OP_PUSH_HANDLER:
        this.handlers.push({
          catchIp: instr.arg!,
          frameIndex: this.frames.length - 1,
          stackTop: frame.slotBase + instr.arg2!
        });
        break;
      case OpCode.OP_POP_HANDLER:
        this.handlers.pop();
        break;
      case OpCode.OP_THROW: {
        const value = this.stack.pop()!;
        const message =
          isObject(value as SValue) && (value as SObject).properties.has("message")
            ? vmStringify((value as SObject).properties.get("message")! as VMValue)
            : vmStringify(value);
        throw new ThrowError(value as SValue, message, loc.line, loc.column);
      }

      case OpCode.OP_IMPORT: {
        const moduleName = chunk.constants[instr.arg!] as string;
        const exports = this.moduleLoader.resolve(moduleName, this.currentDir, loc);
        this.stack.push(makeObject(Object.entries(exports)));
        break;
      }
    }

    return undefined;
  }

  private unwindToHandler(error: RuntimeError | ThrowError, stopDepth: number): boolean {
    while (this.handlers.length > 0) {
      const handler = this.handlers[this.handlers.length - 1];
      if (handler.frameIndex < stopDepth) {
        return false;
      }
      this.handlers.pop();
      this.closeUpvalues(handler.stackTop);
      this.frames.length = handler.frameIndex + 1;
      this.stack.length = handler.stackTop;
      this.frames[handler.frameIndex].ip = handler.catchIp;
      this.stack.push(this.toErrorObject(error));
      return true;
    }
    return false;
  }

  private toErrorObject(error: RuntimeError | ThrowError): SObject {
    if (error instanceof ThrowError && isObject(error.value)) {
      const obj = makeObject(Array.from(error.value.properties.entries()));
      if (!obj.properties.has("message")) obj.properties.set("message", makeString(error.message));
      if (!obj.properties.has("name")) obj.properties.set("name", makeString("Error"));
      return obj;
    }
    const entries: [string, SValue][] = [
      ["name", makeString(error instanceof RuntimeError ? error.name : "Error")],
      ["message", makeString(error.message)],
      ["line", makeNumber(error.line)],
      ["column", makeNumber(error.column)]
    ];
    if (error instanceof ThrowError) {
      entries.push(["value", error.value]);
    }
    return makeObject(entries);
  }

  private captureUpvalue(stackIndex: number): UpvalueCell {
    for (const uv of this.openUpvalues) {
      if (uv.stackIndex === stackIndex) return uv;
    }
    const cell: UpvalueCell = { stackIndex, closed: makeNull() };
    this.openUpvalues.push(cell);
    return cell;
  }

  private closeUpvalues(minStackIndex: number): void {
    const remaining: UpvalueCell[] = [];
    for (const uv of this.openUpvalues) {
      if (uv.stackIndex >= minStackIndex) {
        uv.closed = this.stack[uv.stackIndex] as SValue;
        uv.stackIndex = -1;
      } else {
        remaining.push(uv);
      }
    }
    this.openUpvalues = remaining;
  }

  private readUpvalue(cell: UpvalueCell): VMValue {
    return cell.stackIndex >= 0 ? this.stack[cell.stackIndex] : (cell.closed as VMValue);
  }

  private writeUpvalue(cell: UpvalueCell, value: VMValue): void {
    if (cell.stackIndex >= 0) this.stack[cell.stackIndex] = value;
    else cell.closed = value as SValue;
  }

  private numericBinary(loc: { line: number; column: number }, fn: (a: number, b: number) => number): void {
    const b = this.stack.pop()!;
    const a = this.stack.pop()!;
    if (!isNumber(a as SValue) || !isNumber(b as SValue)) {
      throw new RuntimeError("Operand must be a number.", loc.line, loc.column);
    }
    this.stack.push(makeNumber(fn((a as { value: number }).value, (b as { value: number }).value)));
  }

  private numericCompare(loc: { line: number; column: number }, fn: (a: number, b: number) => boolean): void {
    const b = this.stack.pop()!;
    const a = this.stack.pop()!;
    if (!isNumber(a as SValue) || !isNumber(b as SValue)) {
      throw new RuntimeError("Operands must be numbers.", loc.line, loc.column);
    }
    this.stack.push(makeBoolean(fn((a as { value: number }).value, (b as { value: number }).value)));
  }

  private getProperty(obj: VMValue, key: string, loc: { line: number; column: number }): VMValue {
    if (isVMInstance(obj)) {
      if (obj.fields.has(key)) return obj.fields.get(key)! as VMValue;
      const method = obj.klass.methods.get(key);
      if (method) return { ...method, boundThis: obj };
      throw new RuntimeError(`Undefined property: ${key}`, loc.line, loc.column);
    }
    if (isArray(obj as SValue)) {
      if (key === "length") return makeNumber((obj as SArray).items.length);
      const method = this.arrayMethod(obj as SArray, key);
      if (method) return method;
      throw new RuntimeError(`Undefined property: ${key}`, loc.line, loc.column);
    }
    if (isString(obj as SValue)) {
      if (key === "length") return makeNumber((obj as SString).value.length);
      const method = this.stringMethod(obj as SString, key);
      if (method) return method;
      throw new RuntimeError(`Undefined property: ${key}`, loc.line, loc.column);
    }
    if (isObject(obj as SValue)) {
      if ((obj as SObject).properties.has(key)) return (obj as SObject).properties.get(key)! as VMValue;
      throw new RuntimeError(`Undefined property: ${key}`, loc.line, loc.column);
    }
    throw new RuntimeError("Cannot access property on non-object value.", loc.line, loc.column);
  }

  private getIndex(obj: VMValue, keyVal: VMValue, loc: { line: number; column: number }): VMValue {
    if (isArray(obj as SValue)) {
      if (!isNumber(keyVal as SValue) || !Number.isInteger((keyVal as { value: number }).value)) {
        throw new RuntimeError("Array index must be an integer.", loc.line, loc.column);
      }
      const idx = (keyVal as { value: number }).value;
      const items = (obj as SArray).items;
      if (idx < 0 || idx >= items.length) {
        throw new RuntimeError(`Array index out of bounds: ${idx}`, loc.line, loc.column);
      }
      return items[idx] as VMValue;
    }
    if (isString(obj as SValue)) {
      if (!isNumber(keyVal as SValue) || !Number.isInteger((keyVal as { value: number }).value)) {
        throw new RuntimeError("String index must be an integer.", loc.line, loc.column);
      }
      const idx = (keyVal as { value: number }).value;
      const value = (obj as SString).value;
      if (idx < 0 || idx >= value.length) {
        throw new RuntimeError(`String index out of bounds: ${idx}`, loc.line, loc.column);
      }
      return makeString(value[idx]);
    }
    return this.getProperty(obj, vmStringify(keyVal), loc);
  }

  private arrayMethod(array: SArray, key: string): SNativeFunction | null {
    const items = array.items;
    switch (key) {
      case "push":
        return makeNativeFunction("push", 1, (args) => {
          items.push(args[0]);
          return makeNumber(items.length);
        });
      case "pop":
        return makeNativeFunction("pop", 0, () => items.pop() ?? makeNull());
      case "map":
        return makeNativeFunction("map", 1, (args) =>
          makeArray(items.map((item) => this.callValueSync(args[0] as VMValue, [item as VMValue], { line: 0, column: 0 }) as SValue))
        );
      case "filter":
        return makeNativeFunction("filter", 1, (args) =>
          makeArray(items.filter((item) => isTruthy(this.callValueSync(args[0] as VMValue, [item as VMValue], { line: 0, column: 0 }) as SValue)))
        );
      case "reduce":
        return makeNativeFunction("reduce", 2, (args) => {
          let acc = args[1] as VMValue;
          for (const item of items) {
            acc = this.callValueSync(args[0] as VMValue, [acc, item as VMValue], { line: 0, column: 0 });
          }
          return acc as SValue;
        });
      case "includes":
        return makeNativeFunction("includes", 1, (args) =>
          makeBoolean(items.some((item) => isEqual(item, args[0])))
        );
      case "join":
        return makeNativeFunction("join", 1, (args) => {
          if (!isString(args[0])) throw new RuntimeError("join separator must be a string.", 0, 0);
          return makeString(items.map((i) => vmStringify(i as VMValue)).join(args[0].value));
        });
      default:
        return null;
    }
  }

  private stringMethod(str: SString, key: string): SNativeFunction | null {
    switch (key) {
      case "upper":
        return makeNativeFunction("upper", 0, () => makeString(str.value.toUpperCase()));
      case "lower":
        return makeNativeFunction("lower", 0, () => makeString(str.value.toLowerCase()));
      case "trim":
        return makeNativeFunction("trim", 0, () => makeString(str.value.trim()));
      case "split":
        return makeNativeFunction("split", 1, (args) => {
          if (!isString(args[0])) throw new RuntimeError("split separator must be a string.", 0, 0);
          return makeArray(str.value.split(args[0].value).map(makeString));
        });
      case "replace":
        return makeNativeFunction("replace", 2, (args) => {
          if (!isString(args[0]) || !isString(args[1])) {
            throw new RuntimeError("replace arguments must be strings.", 0, 0);
          }
          return makeString(str.value.split(args[0].value).join(args[1].value));
        });
      case "includes":
        return makeNativeFunction("includes", 1, (args) => {
          if (!isString(args[0])) throw new RuntimeError("includes argument must be a string.", 0, 0);
          return makeBoolean(str.value.includes(args[0].value));
        });
      default:
        return null;
    }
  }

  private constToValue(c: ConstantValue): VMValue {
    if (c === null) return makeNull();
    if (typeof c === "number") return makeNumber(c);
    if (typeof c === "string") return makeString(c);
    if (typeof c === "boolean") return makeBoolean(c);
    if (isCompiledFunction(c)) {
      return { type: "function", name: c.name, arity: c.arity, fn: c, upvalues: [] };
    }
    return makeNull();
  }

  private defineBuiltins(): void {
    this.globals.set(
      "print",
      makeNativeFunction("print", -1, (args) => {
        this.outputSink(args.map((a) => vmStringify(a as VMValue)).join(" ") + "\n");
        return makeNull();
      })
    );
    this.globals.set(
      "println",
      makeNativeFunction("println", -1, (args) => {
        this.outputSink(args.map((a) => vmStringify(a as VMValue)).join(" ") + "\n");
        return makeNull();
      })
    );
    this.globals.set(
      "input",
      makeNativeFunction("input", 1, (args) => {
        const prompt = vmStringify(args[0] as VMValue);
        if (!this.inputProvider) {
          throw new RuntimeError("input() is not available in this context.", 0, 0);
        }
        return makeString(this.inputProvider(prompt));
      })
    );
  }
}
