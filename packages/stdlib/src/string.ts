import {
  makeArray,
  makeBoolean,
  makeNativeFunction,
  makeString,
  type SNativeFunction
} from "@su-lang/runtime";
import { asString } from "./helpers.ts";

export const stringModule: Record<string, SNativeFunction> = {
  upper: makeNativeFunction("string.upper", 1, (args) =>
    makeString(asString(args, 0, "string.upper").toUpperCase())
  ),
  lower: makeNativeFunction("string.lower", 1, (args) =>
    makeString(asString(args, 0, "string.lower").toLowerCase())
  ),
  trim: makeNativeFunction("string.trim", 1, (args) =>
    makeString(asString(args, 0, "string.trim").trim())
  ),
  split: makeNativeFunction("string.split", 2, (args) => {
    const s = asString(args, 0, "string.split");
    const sep = asString(args, 1, "string.split");
    return makeArray(s.split(sep).map(makeString));
  }),
  replace: makeNativeFunction("string.replace", 3, (args) => {
    const s = asString(args, 0, "string.replace");
    const search = asString(args, 1, "string.replace");
    const replacement = asString(args, 2, "string.replace");
    return makeString(s.split(search).join(replacement));
  }),
  includes: makeNativeFunction("string.includes", 2, (args) =>
    makeBoolean(
      asString(args, 0, "string.includes").includes(asString(args, 1, "string.includes"))
    )
  )
};
