import { describe, expect, it } from "vitest";
import { Lexer } from "../../packages/lexer/src/lexer.ts";

function tokenize(source: string) {
  return new Lexer(source).scanTokens();
}

describe("SuLang lexer", () => {
  it("tokenizes keywords and identifiers", () => {
    const { tokens, errors } = tokenize('let name = "Su"');
    expect(errors).toEqual([]);
    expect(tokens.map((t) => t.type)).toEqual(["LET", "IDENTIFIER", "=", "STRING", "EOF"]);
  });

  it("tokenizes try, catch, throw, and logical keywords", () => {
    const { tokens, errors } = tokenize("try { throw x } catch err { and or not }");
    expect(errors).toEqual([]);
    const types = tokens.map((t) => t.type);
    expect(types).toContain("TRY");
    expect(types).toContain("THROW");
    expect(types).toContain("CATCH");
    expect(types).toContain("AND");
    expect(types).toContain("OR");
    expect(types).toContain("NOT");
  });

  it("tokenizes numbers including decimals", () => {
    const { tokens, errors } = tokenize("let x = 3.14");
    expect(errors).toEqual([]);
    const numberToken = tokens.find((t) => t.type === "NUMBER");
    expect(numberToken?.lexeme).toBe("3.14");
  });

  it("handles string escape sequences", () => {
    const { tokens, errors } = tokenize('"a\\nb\\tc\\r\\"\\\\\\0z"');
    expect(errors).toEqual([]);
    expect(tokens[0]?.lexeme).toBe('a\nb\tc\r"\\\0z');
  });

  it("tokenizes all operators and delimiters", () => {
    const { tokens, errors } = tokenize("() {} [] , : . .. ; 1 + 2 - 3 * 4 / 5 % 6 ** 2");
    expect(errors).toEqual([]);
    const types = tokens.map((t) => t.type);
    expect(types).toEqual(
      expect.arrayContaining([
        "(", ")", "{", "}", "[", "]", ",", ":", ".", "..", ";",
        "+", "-", "*", "/", "%", "**"
      ])
    );
  });

  it("tokenizes comparison, equality, and compound assignment operators", () => {
    const { tokens, errors } = tokenize("1 == 2 != 3 > 4 < 5 >= 6 <= 7 !x += -= *= /=");
    expect(errors).toEqual([]);
    const types = tokens.map((t) => t.type);
    expect(types).toEqual(
      expect.arrayContaining(["==", "!=", ">", "<", ">=", "<=", "!", "+=", "-=", "*=", "/="])
    );
  });

  it("tracks line and column accurately including error starts", () => {
    const { tokens } = tokenize("let\nx");
    const xToken = tokens.find((t) => t.lexeme === "x");
    expect(xToken?.line).toBe(2);
    expect(xToken?.column).toBe(1);

    const errResult = tokenize('let a = 1;\n  @');
    expect(errResult.errors).toHaveLength(1);
    expect(errResult.errors[0].line).toBe(2);
    expect(errResult.errors[0].column).toBe(3);
  });

  it("reports unterminated strings and block comments at token start", () => {
    const strErr = tokenize('"unterminated');
    expect(strErr.errors).toHaveLength(1);
    expect(strErr.errors[0].message).toContain("Unterminated string");
    expect(strErr.errors[0].line).toBe(1);
    expect(strErr.errors[0].column).toBe(1);

    const cmtErr = tokenize("let x = 1; /* nested /* unclosed */");
    expect(cmtErr.errors).toHaveLength(1);
    expect(cmtErr.errors[0].message).toContain("Unterminated block comment");
  });

  it("skips line comments and nested block comments", () => {
    const { tokens, errors } = tokenize(
      "// comment\nlet x = 1; /* outer /* inner */ still outer */ let y = 2;"
    );
    expect(errors).toEqual([]);
    const ids = tokens.filter((t) => t.type === "IDENTIFIER").map((t) => t.lexeme);
    expect(ids).toEqual(["x", "y"]);
  });

  it("tokenizes range without absorbing dot into number", () => {
    const { tokens, errors } = tokenize("for i in 1..10 { }");
    expect(errors).toEqual([]);
    expect(tokens.map((t) => t.type)).toEqual([
      "FOR", "IDENTIFIER", "IN", "NUMBER", "..", "NUMBER", "{", "}", "EOF"
    ]);
  });
});
