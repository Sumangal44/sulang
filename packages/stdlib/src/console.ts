import {
  makeNativeFunction,
  makeNull,
  makeString,
  stringifyValue,
  type SNativeFunction
} from "@su-lang/runtime";

export interface ConsoleOptions {
  output?: (text: string) => void;
  input?: (prompt: string) => string;
}

export function createConsoleModule(options: ConsoleOptions = {}): Record<string, SNativeFunction> {
  const output =
    options.output ??
    ((text: string) => {
      if (typeof process !== "undefined" && process.stdout?.write) {
        process.stdout.write(text);
      }
    });

  return {
    print: makeNativeFunction("console.print", -1, (args) => {
      output(args.map((a) => stringifyValue(a)).join(" ") + "\n");
      return makeNull();
    }),
    println: makeNativeFunction("console.println", -1, (args) => {
      output(args.map((a) => stringifyValue(a)).join(" ") + "\n");
      return makeNull();
    }),
    input: makeNativeFunction("console.input", 1, (args) => {
      if (!options.input) {
        throw new Error("console.input() is not available in this context.");
      }
      return makeString(options.input(stringifyValue(args[0])));
    })
  };
}
