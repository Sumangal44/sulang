import type { Token } from "@su-lang/lexer";
import type { BlockStatement, FunctionDeclaration } from "@su-lang/ast";
import { Environment } from "./environment.ts";
import { ReturnError, RuntimeError } from "./runtime-error.ts";
import { makeNull, type SFunction, type SValue } from "./values.ts";

export interface CallFrameExecutor {
  runInEnvironment(env: Environment, block: BlockStatement): SValue;
  enterCall(location: { line: number; column: number }): void;
  exitCall(): void;
}

/**
 * Create a user-defined SuLang function value capturing its lexical closure.
 */
export function createUserFunction(
  name: string,
  params: Token[],
  body: BlockStatement,
  closure: Environment,
  declaration: FunctionDeclaration | null
): SFunction {
  return {
    type: "function",
    name,
    arity: params.length,
    params,
    body,
    closure,
    declaration
  };
}

/**
 * Invoke a user-defined SuLang function with arity validation and call-depth tracking.
 */
export function invokeUserFunction(
  func: SFunction,
  args: SValue[],
  location: { line: number; column: number },
  executor: CallFrameExecutor
): SValue {
  if (func.arity !== -1 && args.length !== func.arity) {
    throw new RuntimeError(
      `Expected ${func.arity} arguments but got ${args.length}.`,
      location.line,
      location.column
    );
  }

  executor.enterCall(location);
  const callEnv = new Environment(func.closure);
  for (let i = 0; i < func.params.length; i++) {
    callEnv.define(func.params[i].lexeme, args[i] ?? makeNull());
  }

  try {
    executor.runInEnvironment(callEnv, func.body);
  } catch (error) {
    if (error instanceof ReturnError) {
      return error.value ?? makeNull();
    }
    throw error;
  } finally {
    executor.exitCall();
  }
  return makeNull();
}
