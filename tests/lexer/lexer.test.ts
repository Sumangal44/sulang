import { describe, expect, it } from "vitest";
import { Lexer } from "../../packages/lexer/src/lexer.ts";
import type { Token } from "../../packages/lexer/src/token.ts";

function tokenize(source: string) {
  const { tokens, errors } = new Lexer(source).scanTokens();
  return { tokens, errors };
}

describe("SuLang lexer", () => {
  it("tokenizes keywords and identifiers", () => {
    const { tokens, errors } = tokenize("let name = \"Su\"");
    expect(errors).toEqual([]);
    expect(tokens.map((t) => t.type)).toContain("LET");
    expect(tokens.map((t) => t.type)).toContain("IDENTIFIER");
    expect(tokens.map((t) => t.type)).toContain("=");
    expect(tokens.map((t) => t.type)).toContain("STRING");
    expect(tokens.at(-1)?.type).toBe("EOF");
  });

  it("tokenizes numbers including decimals", () => {
    const { tokens, errors } = tokenize("let x = 3.14");
    expect(errors).toEqual([]);
    const numberToken = tokens.find((t) => t.type === "NUMBER");
    expect(numberToken?.lexeme).toBe("3.14");
  });

  it("tokenizes operators", () => {
    const { tokens } = tokenize("1 + 2 - 3 * 4 / 5 % 6 ** 2");
    expect(tokens.map((t) => t.type)).toEqual(
      expect.arrayContaining(["+", "-", "*", "/", "%", "**"])
    );
  });

  it("tokenizes comparison and equality operators", () => {
    const { tokens } = tokenize("1 == 2 != 3 > 4 < 5 >= 6 <= 7");
    const types = tokens.map((t) => t.type);
    expect(types).toContain("==");
    expect(types).toContain("!=");
    expect(types).toContain(">");
    expect(types).toContain("<");
    expect(types).toContain(">=");
    expect(types).toContain("<=");
  });

  it("tokenizes assignment operators", () => {
    const { tokens } = tokenize("x += 1; y -= 2; z *= 3; w /= 4;");
    const types = tokens.map((t) => t.type);
    expect(types).toContain("+=");
    expect(types).toContain("-=");
    expect(types).toContain("*=");
    expect(types).toContain("/=");
  });

  it("tracks line and column", () => {
    const { tokens } = tokenize("let\nx");
    const xToken = tokens.find((t) => t.lexeme === "x");
    expect(xToken?.line).toBe(2);
    expect(xToken?.column).toBe(1);
  });

  it("reports unterminated strings", () => {
    const { errors } = tokenize('"unterminated');
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].message).toContain("Unterminated string");
  });

  it("reports unexpected characters", () => {
    const { errors } = tokenize("let x = @;");
    expect(errors.length).toBeGreaterThan(0);
  });

  it("skips line and block comments", () => {
    const { tokens, errors } = tokenize("// comment\nlet x = 1; /* block */ let y = 2;");
    expect(errors).toEqual([]);
    const ids = tokens.filter((t) => t.type === "IDENTIFIER").map((t) => t.lexeme);
    expect(ids).toEqual(["x", "y"]);
  });

  it("tokenizes the range operator", () => {
    const { tokens } = tokenize("for i in 1..10 { }");
    expect(tokens.map((t) => t.type)).toContain("..");
    expect(tokens.map((t) => t.type)).toContain("IN");
  });
});
