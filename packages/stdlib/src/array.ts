import {
  isCallable,
  isTruthy,
  makeArray,
  makeNativeFunction,
  makeNull,
  makeNumber,
  type NativeCallContext,
  type SNativeFunction,
  type SValue
} from "@su-lang/runtime";
import { asArrayValue } from "./helpers.ts";

function invoke(
  fn: SValue,
  args: SValue[],
  context: NativeCallContext | undefined,
  name: string
): SValue {
  if (!isCallable(fn)) {
    throw new Error(`${name} callback argument must be a function.`);
  }
  if (fn.type === "native") {
    return fn.call(args, context);
  }
  if (!context) {
    throw new Error(`${name} requires runtime call context to invoke user-defined functions.`);
  }
  return context.call(fn, args);
}

export const arrayModule: Record<string, SNativeFunction> = {
  push: makeNativeFunction("array.push", 2, (args) => {
    const items = asArrayValue(args, 0, "array.push");
    items.push(args[1]);
    return makeNumber(items.length);
  }),
  pop: makeNativeFunction("array.pop", 1, (args) => {
    const items = asArrayValue(args, 0, "array.pop");
    return items.pop() ?? makeNull();
  }),
  map: makeNativeFunction("array.map", 2, (args, context) => {
    const items = asArrayValue(args, 0, "array.map");
    const fn = args[1];
    return makeArray(items.map((item) => invoke(fn, [item], context, "array.map")));
  }),
  filter: makeNativeFunction("array.filter", 2, (args, context) => {
    const items = asArrayValue(args, 0, "array.filter");
    const fn = args[1];
    const check = context ? context.isTruthy : isTruthy;
    return makeArray(items.filter((item) => check(invoke(fn, [item], context, "array.filter"))));
  }),
  reduce: makeNativeFunction("array.reduce", 3, (args, context) => {
    const items = asArrayValue(args, 0, "array.reduce");
    const fn = args[1];
    let accumulator = args[2];
    for (const item of items) {
      accumulator = invoke(fn, [accumulator, item], context, "array.reduce");
    }
    return accumulator;
  }),
  length: makeNativeFunction("array.length", 1, (args) =>
    makeNumber(asArrayValue(args, 0, "array.length").length)
  )
};
