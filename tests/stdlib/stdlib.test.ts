import { describe, expect, it } from "vitest";
import { runSuLang } from "../../packages/core/src/index.ts";
import { createFileModule, resolveSandboxedPath } from "../../packages/stdlib/src/file.ts";
import { createTimeModule } from "../../packages/stdlib/src/time.ts";

function runWithStdlib(source: string) {
  const files = new Map<string, string>();
  const result = runSuLang(source, {
    stdlib: {
      file: {
        rootDir: "/sandbox",
        readFile: (p) => {
          if (!files.has(p)) throw new Error(`ENOENT: ${p}`);
          return files.get(p)!;
        },
        writeFile: (p, content) => {
          files.set(p, content);
        },
        exists: (p) => files.has(p)
      }
    }
  });
  if (!result.ok) {
    throw new Error(
      result.runtimeError?.message ??
        result.semanticErrors[0]?.message ??
        result.parseErrors[0]?.message ??
        result.lexErrors[0]?.message ??
        "unknown error"
    );
  }
  return result.output.replace(/\n+$/, "");
}

describe("SuLang standard library", () => {
  it("console module", () => {
    expect(runWithStdlib('import console from "stdlib/console"; console.println("hi", 42)')).toBe("hi 42");
  });

  it("math module", () => {
    expect(runWithStdlib('import math from "stdlib/math"; print(math.sqrt(25), math.abs(-7), math.pow(2, 3), math.floor(3.9), math.ceil(3.1), math.round(3.5))')).toBe("5 7 8 3 4 4");
    expect(runWithStdlib('import math from "stdlib/math"; let r = math.random(); print(r >= 0 and r < 1)')).toBe("true");
    expect(() => runWithStdlib('import math from "stdlib/math"; math.sqrt(-1)')).toThrow(/non-negative/);
  });

  it("string module", () => {
    expect(
      runWithStdlib('import string from "stdlib/string"; print(string.upper("hi"), string.lower("HI"), string.trim("  a  "), string.split("a,b,c", ",").length, string.replace("foo bar", "foo", "baz"), string.includes("sulang", "lang"))')
    ).toBe("HI hi a 3 baz bar true");
  });

  it("array module supports user-defined functions and lambdas", () => {
    expect(
      runWithStdlib(`
        import array from "stdlib/array"
        let a = [1, 2, 3]
        array.push(a, 4)
        let evens = array.filter(a, fun(x) { return x % 2 == 0 })
        let doubled = array.map(evens, fun(x) { return x * 2 })
        let total = array.reduce(doubled, fun(acc, x) { return acc + x }, 0)
        print(array.length(a), array.pop(a), total)
      `)
    ).toBe("4 4 12");
  });

  it("object module", () => {
    expect(
      runWithStdlib('import object from "stdlib/object"; let o = { a: 1, b: 2 }; print(object.length(o), object.keys(o).length, object.values(o)[0], object.entries(o).length, object.has(o, "a"), object.has(o, "z"))')
    ).toBe("2 2 1 2 true false");
  });

  it("json module including circular reference detection", () => {
    expect(runWithStdlib('import json from "stdlib/json"; print(json.parse("{\\"a\\": 1}").a, json.stringify([1, 2]))')).toBe("1 [1,2]");
    expect(() => runWithStdlib('import json from "stdlib/json"; json.parse("{bad")')).toThrow(/invalid JSON/);
    expect(() => runWithStdlib('import json from "stdlib/json"; let o = {}; o.self = o; json.stringify(o)')).toThrow(/circular/i);
  });

  it("file module enforces strict sandbox path resolution", () => {
    expect(resolveSandboxedPath("/sandbox", "notes/a.txt")).toBe("/sandbox/notes/a.txt");
    expect(() => resolveSandboxedPath("/sandbox", "../etc/passwd")).toThrow(/escapes root/);
    expect(() => resolveSandboxedPath("/sandbox", "/sandbox2/file.txt")).toThrow(/escapes root/);
    expect(() => resolveSandboxedPath("/sandbox", "bad\0name")).toThrow(/null byte/);

    expect(
      runWithStdlib(`
        import file from "stdlib/file"
        file.write("hello.txt", "world")
        print(file.exists("hello.txt"), file.read("hello.txt"))
      `)
    ).toBe("true world");

    const fileMod = createFileModule({
      rootDir: "/sandbox",
      readFile: () => "",
      writeFile: () => {},
      exists: () => false
    });
    expect(() => fileMod.read.call([{ type: "string", value: "../../secret" }])).toThrow(/escapes root/);
  });

  it("time module validates sleep durations and allows disabling in browser", () => {
    const out = runWithStdlib('import time from "stdlib/time"; print(time.now())');
    expect(Number(out)).toBeGreaterThan(0);

    const browserTime = createTimeModule({ maxSleepMs: 0 });
    expect(() => browserTime.sleep.call([{ type: "number", value: 10 }])).toThrow(/disabled/);
    expect(() => browserTime.sleep.call([{ type: "number", value: -1 }])).toThrow(/non-negative/);
  });
});
