import { Environment } from "./environment.ts";
import { ReturnError } from "./runtime-error.ts";
import { makeNull, type SClass, type SFunction, type SInstance, type SValue } from "./values.ts";
import type { CallFrameExecutor } from "./functions.ts";

/**
 * Create a SuLang class runtime object.
 */
export function createClass(
  name: string,
  methods: Map<string, SFunction>,
  superclass: SClass | null = null
): SClass {
  return { type: "class", name, methods, superclass };
}

/**
 * Bind `this` on a class method to a specific instance.
 */
export function bindMethod(method: SFunction, instance: SInstance): SFunction {
  const boundClosure = new Environment(method.closure);
  boundClosure.define("this", instance, true);
  return {
    ...method,
    closure: boundClosure
  };
}

/**
 * Construct a class instance and run its `init` method if defined.
 */
export function constructClassInstance(
  klass: SClass,
  args: SValue[],
  location: { line: number; column: number },
  executor: CallFrameExecutor
): SInstance {
  const instance: SInstance = { type: "instance", klass, fields: new Map() };
  const init = klass.methods.get("init");
  if (init) {
    // Bind `this` into an intermediate scope so lexical distances match SemanticAnalyzer.
    const boundInit = bindMethod(init, instance);
    executor.enterCall(location);
    const initEnv = new Environment(boundInit.closure);
    for (let i = 0; i < boundInit.params.length; i++) {
      initEnv.define(boundInit.params[i].lexeme, args[i] ?? makeNull());
    }
    try {
      executor.runInEnvironment(initEnv, boundInit.body);
    } catch (error) {
      if (error instanceof ReturnError) {
        // Constructors always return the newly constructed instance.
      } else {
        throw error;
      }
    } finally {
      executor.exitCall();
    }
  }
  return instance;
}
