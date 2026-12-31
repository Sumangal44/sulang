import type { Token } from "@su-lang/lexer";
import type { FunctionDeclaration, BlockStatement } from "@su-lang/ast";
import type { Environment } from "./environment.ts";

/**
 * SuLang runtime values. Every value carries a `type` tag so the interpreter
 * can distinguish primitives from objects, functions, classes and instances.
 */

export interface SNull {
  type: "null";
}

export interface SNumber {
  type: "number";
  value: number;
}

export interface SString {
  type: "string";
  value: string;
}

export interface SBoolean {
  type: "boolean";
  value: boolean;
}

export interface SArray {
  type: "array";
  items: SValue[];
}

export interface SObject {
  type: "object";
  properties: Map<string, SValue>;
}

/**
 * A user-defined function. Captures the lexical environment in which it was
 * declared so closures work correctly.
 */
export interface SFunction {
  type: "function";
  name: string;
  arity: number;
  params: Token[];
  body: BlockStatement;
  closure: Environment;
  declaration: FunctionDeclaration | null;
}

/**
 * Runtime callbacks passed to native functions so stdlib helpers (such as
 * `array.map`, `array.filter`, `array.reduce`) can invoke user-defined SuLang
 * functions and lambdas seamlessly.
 */
export interface NativeCallContext {
  call(callee: SValue, args: SValue[], location?: { line: number; column: number }): SValue;
  isTruthy(value: SValue): boolean;
}

/** A native function implemented in JavaScript/TypeScript. */
export interface SNativeFunction {
  type: "native";
  name: string;
  arity: number;
  call(args: SValue[], context?: NativeCallContext): SValue;
}

export interface SClass {
  type: "class";
  name: string;
  methods: Map<string, SFunction>;
  superclass: SClass | null;
}

export interface SInstance {
  type: "instance";
  klass: SClass;
  fields: Map<string, SValue>;
}

export type SValue =
  | SNull
  | SNumber
  | SString
  | SBoolean
  | SArray
  | SObject
  | SFunction
  | SNativeFunction
  | SClass
  | SInstance;

/** Type guard helpers. */
export function isNull(value: SValue): value is SNull {
  return value.type === "null";
}
export function isNumber(value: SValue): value is SNumber {
  return value.type === "number";
}
export function isString(value: SValue): value is SString {
  return value.type === "string";
}
export function isBoolean(value: SValue): value is SBoolean {
  return value.type === "boolean";
}
export function isArray(value: SValue): value is SArray {
  return value.type === "array";
}
export function isObject(value: SValue): value is SObject {
  return value.type === "object";
}
export function isFunction(value: SValue): value is SFunction | SNativeFunction {
  return value.type === "function" || value.type === "native";
}
export function isCallable(value: SValue): value is SFunction | SNativeFunction {
  return isFunction(value);
}
export function isClass(value: SValue): value is SClass {
  return value.type === "class";
}
export function isInstance(value: SValue): value is SInstance {
  return value.type === "instance";
}

/** Factory functions. */
const NULL_VALUE: SNull = Object.freeze({ type: "null" as const });
const TRUE_VALUE: SBoolean = Object.freeze({ type: "boolean" as const, value: true });
const FALSE_VALUE: SBoolean = Object.freeze({ type: "boolean" as const, value: false });

export function makeNull(): SNull {
  return NULL_VALUE;
}
export function makeNumber(value: number): SNumber {
  return { type: "number", value };
}
export function makeString(value: string): SString {
  return { type: "string", value };
}
export function makeBoolean(value: boolean): SBoolean {
  return value ? TRUE_VALUE : FALSE_VALUE;
}
export function makeArray(items: SValue[]): SArray {
  return { type: "array", items };
}
export function makeObject(properties: [string, SValue][] = []): SObject {
  return { type: "object", properties: new Map(properties) };
}
export function makeNativeFunction(
  name: string,
  arity: number,
  call: (args: SValue[], context?: NativeCallContext) => SValue
): SNativeFunction {
  return { type: "native", name, arity, call };
}

/** Shared value semantics helpers. */
export function isTruthy(value: SValue): boolean {
  if (isNull(value)) return false;
  if (isBoolean(value)) return value.value;
  return true;
}

export function isEqual(left: SValue, right: SValue): boolean {
  if (left.type !== right.type) return false;
  if (isNull(left)) return true;
  if (isNumber(left) && isNumber(right)) return left.value === right.value;
  if (isString(left) && isString(right)) return left.value === right.value;
  if (isBoolean(left) && isBoolean(right)) return left.value === right.value;
  return left === right;
}

export function stringifyValue(value: SValue, seen: Set<SValue> = new Set()): string {
  if (isNull(value)) return "null";
  if (isBoolean(value)) return value.value ? "true" : "false";
  if (isNumber(value)) return String(value.value);
  if (isString(value)) return value.value;
  if (isArray(value)) {
    if (seen.has(value)) return "[Circular]";
    seen.add(value);
    const body = value.items.map((i) => stringifyValue(i, seen)).join(", ");
    seen.delete(value);
    return `[${body}]`;
  }
  if (isObject(value)) {
    if (seen.has(value)) return "{Circular}";
    seen.add(value);
    const body = Array.from(value.properties.entries())
      .map(([k, v]) => `${k}: ${stringifyValue(v, seen)}`)
      .join(", ");
    seen.delete(value);
    return `{${body}}`;
  }
  if (isFunction(value)) return `<function ${value.name}>`;
  if (isClass(value)) return `<class ${value.name}>`;
  if (isInstance(value)) return `<${value.klass.name} instance>`;
  return String(value);
}
