import { makeNativeFunction, makeString, type SNativeFunction } from "@su-lang/runtime";
import { asString, fromJS, toJS } from "./helpers.ts";

export const jsonModule: Record<string, SNativeFunction> = {
  parse: makeNativeFunction("json.parse", 1, (args) => {
    const s = asString(args, 0, "json.parse");
    try {
      return fromJS(JSON.parse(s));
    } catch (error) {
      throw new Error(`json.parse: invalid JSON: ${(error as Error).message}`);
    }
  }),
  stringify: makeNativeFunction("json.stringify", 1, (args) => {
    try {
      return makeString(JSON.stringify(toJS(args[0])));
    } catch (error) {
      throw new Error(`json.stringify: ${(error as Error).message}`);
    }
  })
};
