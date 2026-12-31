import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import * as path from "path";
import { runSuLang } from "../../packages/core/src/index.ts";
import { createCliModuleResolver } from "../../packages/cli/src/commands/run.ts";

function runExample(file: string) {
  const abs = path.resolve(file);
  const src = readFileSync(abs, "utf8");
  const dir = path.dirname(abs);
  const result = runSuLang(src, {
    resolveModule: createCliModuleResolver(dir),
    currentDir: dir
  });
  if (!result.ok) {
    throw new Error(
      `${file} failed: ` +
        (result.runtimeError?.message ??
          result.semanticErrors[0]?.message ??
          result.parseErrors[0]?.message ??
          result.lexErrors[0]?.message ??
          "unknown")
    );
  }
  return result.output;
}

describe("SuLang integration (examples)", () => {
  it("hello.su prints both lines", () => {
    const out = runExample("examples/hello.su");
    expect(out).toContain("Hello, World!");
    expect(out).toContain("Welcome to SuLang!");
  });

  it("variables.su prints values", () => {
    const out = runExample("examples/variables.su");
    expect(out).toContain("Sumangal");
    expect(out).toContain("20");
    expect(out).toContain("3.14159");
  });

  it("conditions.su branches correctly", () => {
    const out = runExample("examples/conditions.su");
    expect(out).toContain("Adult");
    expect(out).toContain("B");
  });

  it("loops.su computes sum and continues", () => {
    const out = runExample("examples/loops.su");
    expect(out).toContain("sum: 15");
    expect(out).toContain("continue: 4");
    expect(out).not.toContain("continue: 3");
  });

  it("functions.su computes add, factorial, and closure", () => {
    const out = runExample("examples/functions.su");
    expect(out).toContain("5");
    expect(out).toContain("120");
    expect(out).toContain("15");
  });

  it("arrays.su works", () => {
    const out = runExample("examples/arrays.su");
    expect(out).toContain("10");
    expect(out).toContain("4");
    expect(out).toContain("80");
  });

  it("objects.su works", () => {
    const out = runExample("examples/objects.su");
    expect(out).toContain("Sumangal");
    expect(out).toContain("21");
  });

  it("classes.su works", () => {
    expect(runExample("examples/classes.su")).toContain("Hello Sumangal");
  });

  it("modules_demo.su imports local .su module and stdlib/math", () => {
    const out = runExample("examples/modules_demo.su");
    expect(out).toContain("square(4): 16");
    expect(out).toContain("cube(3): 27");
    expect(out).toContain("add(10, 5): 15");
    expect(out).toContain("sqrt(25): 5");
  });

  it("error_handling.su catches runtime and thrown errors", () => {
    const out = runExample("examples/error_handling.su");
    expect(out).toContain("Caught: Division by zero.");
    expect(out).toContain("ok: 42");
    expect(out).toContain("Validation error: Number must be non-negative");
  });

  it("stdlib.su uses math, string, array, object, and json modules", () => {
    const out = runExample("examples/stdlib.su");
    expect(out).toContain("sqrt: 5");
    expect(out).toContain("upper: SULANG");
    expect(out).toContain("squared: [1, 4, 9, 16]");
    expect(out).toContain('"name":"SuLang"');
  });
});
