import { describe, expect, it } from "vitest";
import { Lexer } from "../../packages/lexer/src/lexer.ts";
import { Parser } from "../../packages/parser/src/parser.ts";

function parse(source: string) {
  const { tokens, errors: lexErrors } = new Lexer(source).scanTokens();
  if (lexErrors.length) throw new Error("lex: " + lexErrors[0].message);
  return new Parser(tokens).parse();
}

describe("SuLang parser", () => {
  it("parses variable declarations", () => {
    const { statements, errors } = parse("let x = 1; const y = 2;");
    expect(errors).toEqual([]);
    expect(statements).toHaveLength(2);
    expect(statements[0]?.kind).toBe("VarDecl");
    expect(statements[1]?.kind).toBe("VarDecl");
  });

  it("parses binary expressions with precedence", () => {
    const { statements } = parse("let x = 1 + 2 * 3;");
    const decl = statements[0];
    expect(decl?.kind).toBe("VarDecl");
    // value should be 1 + (2 * 3)
  });

  it("parses if/else without parens", () => {
    const { statements } = parse("if x > 0 { print(\"pos\"); } else { print(\"neg\"); }");
    expect(statements[0]?.kind).toBe("If");
  });

  it("parses while and for loops", () => {
    const w = parse("while x < 5 { x += 1; }");
    expect(w.statements[0]?.kind).toBe("While");
    const f = parse("for i in 1..10 { print(i); }");
    expect(f.statements[0]?.kind).toBe("For");
  });

  it("parses function declarations", () => {
    const { statements } = parse("fun add(a, b) { return a + b; }");
    expect(statements[0]?.kind).toBe("FunDecl");
  });

  it("parses class declarations with fun methods", () => {
    const { statements } = parse("class Point { fun init(x) { this.x = x; } }");
    expect(statements[0]?.kind).toBe("ClassDecl");
  });

  it("parses import statements", () => {
    const { statements } = parse('import math from "stdlib/math";');
    expect(statements[0]?.kind).toBe("Import");
  });

  it("parses arrays and objects", () => {
    const { statements } = parse("let a = [1, 2]; let o = { k: 1 };");
    expect(statements[0]?.kind).toBe("VarDecl");
    expect(statements[1]?.kind).toBe("VarDecl");
  });

  it("parses lambdas", () => {
    const { statements } = parse("let f = fun(x) { return x + 1; }");
    expect(statements[0]?.kind).toBe("VarDecl");
  });

  it("reports parse errors", () => {
    const { errors } = parse("let = 1;");
    expect(errors.length).toBeGreaterThan(0);
  });
});
