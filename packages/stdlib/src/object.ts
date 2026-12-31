import {
  isObject,
  makeArray,
  makeBoolean,
  makeNativeFunction,
  makeNumber,
  makeString,
  type SNativeFunction
} from "@su-lang/runtime";
import { asString } from "./helpers.ts";

function asObject(value: Parameters<typeof isObject>[0], name: string) {
  if (!value || !isObject(value)) {
    throw new Error(`${name} expects an object.`);
  }
  return value;
}

export const objectModule: Record<string, SNativeFunction> = {
  length: makeNativeFunction("object.length", 1, (args) =>
    makeNumber(asObject(args[0], "object.length").properties.size)
  ),
  keys: makeNativeFunction("object.keys", 1, (args) =>
    makeArray(Array.from(asObject(args[0], "object.keys").properties.keys(), makeString))
  ),
  values: makeNativeFunction("object.values", 1, (args) =>
    makeArray(Array.from(asObject(args[0], "object.values").properties.values()))
  ),
  entries: makeNativeFunction("object.entries", 1, (args) =>
    makeArray(
      Array.from(asObject(args[0], "object.entries").properties.entries(), ([k, v]) =>
        makeArray([makeString(k), v])
      )
    )
  ),
  has: makeNativeFunction("object.has", 2, (args) =>
    makeBoolean(
      asObject(args[0], "object.has").properties.has(asString(args, 1, "object.has"))
    )
  )
};
