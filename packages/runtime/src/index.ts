export { Interpreter, type InterpreterOptions } from "./interpreter.ts";
export { Environment } from "./environment.ts";
export type {
  SValue,
  SNull,
  SNumber,
  SString,
  SBoolean,
  SArray,
  SObject,
  SFunction,
  SNativeFunction,
  SClass,
  SInstance
} from "./values.ts";
export {
  isNull,
  isNumber,
  isString,
  isBoolean,
  isArray,
  isObject,
  isClass,
  isInstance,
  makeNull,
  makeNumber,
  makeString,
  makeBoolean,
  makeArray,
  makeObject,
  makeNativeFunction
} from "./values.ts";
export { RuntimeError, ReturnError, BreakError, ContinueError } from "./runtime-error.ts";
