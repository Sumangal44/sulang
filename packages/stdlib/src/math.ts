import { makeNativeFunction, makeNumber, type SNativeFunction } from "@su-lang/runtime";
import { asNumber } from "./helpers.ts";

export const mathModule: Record<string, SNativeFunction> = {
  sqrt: makeNativeFunction("math.sqrt", 1, (args) => {
    const n = asNumber(args, 0, "math.sqrt");
    if (n < 0) {
      throw new Error("math.sqrt argument must be non-negative.");
    }
    return makeNumber(Math.sqrt(n));
  }),
  pow: makeNativeFunction("math.pow", 2, (args) =>
    makeNumber(Math.pow(asNumber(args, 0, "math.pow"), asNumber(args, 1, "math.pow")))
  ),
  abs: makeNativeFunction("math.abs", 1, (args) =>
    makeNumber(Math.abs(asNumber(args, 0, "math.abs")))
  ),
  floor: makeNativeFunction("math.floor", 1, (args) =>
    makeNumber(Math.floor(asNumber(args, 0, "math.floor")))
  ),
  ceil: makeNativeFunction("math.ceil", 1, (args) =>
    makeNumber(Math.ceil(asNumber(args, 0, "math.ceil")))
  ),
  round: makeNativeFunction("math.round", 1, (args) =>
    makeNumber(Math.round(asNumber(args, 0, "math.round")))
  ),
  random: makeNativeFunction("math.random", 0, () => makeNumber(Math.random()))
};
