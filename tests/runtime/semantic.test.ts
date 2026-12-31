import { describe, expect, it } from "vitest";
import { Lexer } from "../../packages/lexer/src/lexer.ts";
import { Parser } from "../../packages/parser/src/parser.ts";
import { SemanticAnalyzer } from "../../packages/runtime/src/resolver.ts";

function analyze(source: string) {
  const { tokens, errors: lexErrors } = new Lexer(source).scanTokens();
  expect(lexErrors).toEqual([]);
  const { statements, errors: parseErrors } = new Parser(tokens).parse();
  expect(parseErrors).toEqual([]);
  const analyzer = new SemanticAnalyzer();
  return analyzer.analyze(statements);
}

describe("SuLang semantic analyzer", () => {
  it("reports undefined variables", () => {
    const { errors } = analyze("print(missingVar)");
    expect(errors).toHaveLength(1);
    expect(errors[0].message).toContain("Undefined variable: missingVar");
  });

  it("reports duplicate declarations and duplicate parameters", () => {
    expect(analyze("let x = 1; let x = 2;").errors.length).toBeGreaterThan(0);
    expect(analyze("{ let a = 1; let a = 2; }").errors.length).toBeGreaterThan(0);
    expect(analyze("fun f(a, a) { return a }").errors[0].message).toContain("Duplicate parameter");
    expect(analyze("fun f() {} fun f() {}").errors[0].message).toContain("already declared");
  });

  it("allows shadowing in nested block scopes", () => {
    const { errors } = analyze("let x = 1; { let x = 2; print(x) } print(x)");
    expect(errors).toEqual([]);
  });

  it("enforces const initialization and immutability", () => {
    expect(analyze("const PI;").errors[0].message).toContain("must be initialized");
    expect(analyze("const PI = 3.14; PI = 3;").errors[0].message).toContain("constant variable");
    expect(analyze("fun f() { const X = 1; X = 2; }").errors[0].message).toContain("constant variable");
  });

  it("prevents reading local variable in its own initializer", () => {
    expect(analyze("{ let x = x + 1 }").errors[0].message).toContain("own initializer");
  });

  it("validates return, break, continue, and this placement", () => {
    expect(analyze("return 1").errors[0].message).toContain("outside of a function");
    expect(analyze("break").errors[0].message).toContain("outside of a loop");
    expect(analyze("continue").errors[0].message).toContain("outside of a loop");
    expect(analyze("print(this)").errors[0].message).toContain("outside of a class");
    expect(analyze("while true { fun f() { break } }").errors[0].message).toContain("outside of a loop");
  });

  it("validates import paths and duplicate bindings", () => {
    expect(analyze('import bad from ""').errors[0].message).toContain("cannot be empty");
    expect(analyze('import m from "stdlib/math"; print(m.sqrt(4))').errors).toEqual([]);
  });

  it("supports mutual top-level recursion and try/catch scoping", () => {
    const mutual = analyze(`
      fun isEven(n) { if n == 0 { return true } return isOdd(n - 1) }
      fun isOdd(n) { if n == 0 { return false } return isEven(n - 1) }
      print(isEven(4))
    `);
    expect(mutual.errors).toEqual([]);

    const leaked = analyze("try { throw 1 } catch err { print(err.message) } print(err)");
    expect(leaked.errors).toHaveLength(1);
    expect(leaked.errors[0].message).toContain("Undefined variable: err");
  });

  it("rolls back failed declarations during incremental REPL analysis", () => {
    const analyzer = new SemanticAnalyzer();
    const run = (src: string) => {
      const { tokens } = new Lexer(src).scanTokens();
      const { statements } = new Parser(tokens).parse();
      return analyzer.analyzeIncremental(statements);
    };

    expect(run("let x = 10").errors).toEqual([]);
    expect(run("let bad = nope").errors.length).toBe(1);
    expect(run("let bad = x + 5").errors).toEqual([]);
  });
});
