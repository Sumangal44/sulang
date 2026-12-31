import { describe, expect, it } from "vitest";
import { Lexer } from "../../packages/lexer/src/lexer.ts";
import { Parser } from "../../packages/parser/src/parser.ts";
import { Interpreter } from "../../packages/runtime/src/interpreter.ts";
import { createResolveModule, createFileModule } from "../../packages/stdlib/src/index.ts";

function runWithStdlib(source: string, rootDir: string = "/tmp/su-test") {
  const fileModule = createFileModule({
    rootDir,
    readFile: () => "",
    writeFile: () => {},
    exists: () => false
  });
  const resolveModule = createResolveModule({ file: fileModule });
  const { tokens, errors: lexErrors } = new Lexer(source).scanTokens();
  if (lexErrors.length) throw new Error("lex: " + lexErrors[0].message);
  const { statements, errors: parseErrors } = new Parser(tokens).parse();
  if (parseErrors.length) throw new Error("parse: " + parseErrors[0].message);
  const out: string[] = [];
  const interp = new Interpreter({
    output: (t) => out.push(t),
    resolveModule
  });
  const result = interp.interpret(statements);
  if (!result.ok) throw new Error("runtime: " + result.error.message);
  return out.join("").replace(/\n+$/, "");
}

describe("SuLang standard library", () => {
  it("math module", () => {
    expect(runWithStdlib('import math from "stdlib/math"; print(math.sqrt(25));')).toBe("5");
    expect(runWithStdlib('import math from "stdlib/math"; print(math.abs(-7));')).toBe("7");
    expect(runWithStdlib('import math from "stdlib/math"; print(math.pow(2, 3));')).toBe("8");
    expect(runWithStdlib('import math from "stdlib/math"; print(math.floor(3.9));')).toBe("3");
    expect(runWithStdlib('import math from "stdlib/math"; print(math.ceil(3.1));')).toBe("4");
    expect(runWithStdlib('import math from "stdlib/math"; print(math.round(3.5));')).toBe("4");
  });

  it("string module", () => {
    expect(runWithStdlib('import string from "stdlib/string"; print(string.upper("hi"));')).toBe("HI");
    expect(runWithStdlib('import string from "stdlib/string"; print(string.trim("  a  "));')).toBe("a");
    expect(runWithStdlib('import string from "stdlib/string"; print(string.split("a,b,c", ",").length);')).toBe("3");
  });

  it("array module", () => {
    expect(
      runWithStdlib('import array from "stdlib/array"; let a = [1, 2, 3]; array.push(a, 4); print(array.length(a));')
    ).toBe("4");
  });

  it("json module", () => {
    expect(runWithStdlib('import json from "stdlib/json"; print(json.parse("{\\"a\\": 1}").a);')).toBe("1");
    expect(runWithStdlib('import json from "stdlib/json"; print(json.stringify([1, 2]));')).toBe("[1,2]");
  });

  it("time module", () => {
    const out = runWithStdlib('import time from "stdlib/time"; print(time.now());');
    expect(Number(out)).toBeGreaterThan(0);
  });
});
