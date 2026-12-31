export { Interpreter, type InterpreterOptions } from "./interpreter.ts";
export { Environment } from "./environment.ts";
export {
  SemanticAnalyzer,
  type SemanticAnalyzerOptions,
  type SemanticAnalysisResult
} from "./resolver.ts";
export { ModuleLoader, type ModuleResolver } from "./modules.ts";
export { createUserFunction, invokeUserFunction, type CallFrameExecutor } from "./functions.ts";
export { createClass, bindMethod, constructClassInstance } from "./classes.ts";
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
  NativeCallContext,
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
  isFunction,
  isCallable,
  isClass,
  isInstance,
  makeNull,
  makeNumber,
  makeString,
  makeBoolean,
  makeArray,
  makeObject,
  makeNativeFunction,
  isTruthy,
  isEqual,
  stringifyValue
} from "./values.ts";
export {
  RuntimeError,
  SemanticError,
  ThrowError,
  ReturnError,
  BreakError,
  ContinueError
} from "./runtime-error.ts";
