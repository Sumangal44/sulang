import type { Token } from "@su-lang/lexer";
import type {
  FunctionDeclaration,
  BlockStatement
} from "@su-lang/ast";
import type { Environment } from "./environment.ts";

/**
 * SuLang runtime values. Every value carries a `type` tag so the interpreter
 * can distinguish primitives from objects, functions, classes and instances.
 */

/** The absence of a value. */
export interface SNull {
  type: "null";
}

/** A numeric value. */
export interface SNumber {
  type: "number";
  value: number;
}

/** A string value. */
export interface SString {
  type: "string";
  value: string;
}

/** A boolean value. */
export interface SBoolean {
  type: "boolean";
  value: boolean;
}

/** An array value. */
export interface SArray {
  type: "array";
  items: SValue[];
}

/** An object (map) value. */
export interface SObject {
  type: "object";
  properties: Map<string, SValue>;
}

/**
 * A user-defined function. Captures the environment in which it was declared
 * (its closure) so that closures work correctly.
 */
export interface SFunction {
  type: "function";
  name: string;
  arity: number;
  params: Token[];
  body: BlockStatement;
  closure: Environment;
  declaration: FunctionDeclaration;
}

/** A native function implemented in JavaScript/TypeScript. */
export interface SNativeFunction {
  type: "native";
  name: string;
  arity: number;
  call(args: SValue[]): SValue;
}

/** A SuLang class. */
export interface SClass {
  type: "class";
  name: string;
  methods: Map<string, SFunction>;
  superclass: SClass | null;
}

/** An instance of a SuLang class. */
export interface SInstance {
  type: "instance";
  klass: SClass;
  fields: Map<string, SValue>;
}

/**
 * The union of all SuLang runtime values.
 */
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
export function makeNull(): SNull {
  return { type: "null" };
}
export function makeNumber(value: number): SNumber {
  return { type: "number", value };
}
export function makeString(value: string): SString {
  return { type: "string", value };
}
export function makeBoolean(value: boolean): SBoolean {
  return { type: "boolean", value };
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
  call: (args: SValue[]) => SValue
): SNativeFunction {
  return { type: "native", name, arity, call };
}
