import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { Lexer } from "../../packages/lexer/src/lexer.ts";
import { Parser } from "../../packages/parser/src/parser.ts";
import { Interpreter } from "../../packages/runtime/src/interpreter.ts";

function runFile(file: string) {
  const src = readFileSync(file, "utf8");
  const { tokens, errors: lexErrors } = new Lexer(src).scanTokens();
  if (lexErrors.length) throw new Error("lex: " + lexErrors[0].message);
  const { statements, errors: parseErrors } = new Parser(tokens).parse();
  if (parseErrors.length) throw new Error("parse: " + parseErrors[0].message);
  const out: string[] = [];
  const interp = new Interpreter({ output: (t) => out.push(t) });
  const result = interp.interpret(statements);
  if (!result.ok) throw new Error("runtime: " + result.error.message);
  return out.join("\n");
}

describe("SuLang integration", () => {
  it("hello.su prints both lines", () => {
    const out = runFile("examples/hello.su");
    expect(out).toContain("Hello, World!");
    expect(out).toContain("Welcome to SuLang!");
  });

  it("variables.su prints values", () => {
    const out = runFile("examples/variables.su");
    expect(out).toContain("Sumangal");
    expect(out).toContain("20");
    expect(out).toContain("3.14159");
  });

  it("conditions.su branches correctly", () => {
    expect(runFile("examples/conditions.su")).toContain("Adult");
    expect(runFile("examples/conditions.su")).toContain("B");
  });

  it("loops.su computes sum", () => {
    expect(runFile("examples/loops.su")).toContain("sum: 15");
  });

  it("functions.su computes add and factorial", () => {
    const out = runFile("examples/functions.su");
    expect(out).toContain("5");
    expect(out).toContain("120");
    expect(out).toContain("15");
  });

  it("arrays.su works", () => {
    const out = runFile("examples/arrays.su");
    expect(out).toContain("10");
    expect(out).toContain("4");
  });

  it("classes.su works", () => {
    expect(runFile("examples/classes.su")).toContain("Hello Sumangal");
  });
});
