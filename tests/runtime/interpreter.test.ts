import { describe, expect, it } from "vitest";
import { Lexer } from "../../packages/lexer/src/lexer.ts";
import { Parser } from "../../packages/parser/src/parser.ts";
import { Interpreter } from "../../packages/runtime/src/interpreter.ts";

function run(source: string) {
  const { tokens, errors: lexErrors } = new Lexer(source).scanTokens();
  if (lexErrors.length) throw new Error("lex: " + lexErrors[0].message);
  const { statements, errors: parseErrors } = new Parser(tokens).parse();
  if (parseErrors.length) throw new Error("parse: " + parseErrors[0].message);
  const out: string[] = [];
  const interp = new Interpreter({ output: (t) => out.push(t) });
  const result = interp.interpret(statements);
  if (!result.ok) throw new Error("runtime: " + result.error.message);
  return out.join("").replace(/\n+$/, "");
}

describe("SuLang interpreter", () => {
  it("evaluates arithmetic", () => {
    expect(run("print(1 + 2 * 3);")).toBe("7");
    expect(run("print((1 + 2) * 3);")).toBe("9");
    expect(run("print(2 ** 3);")).toBe("8");
    expect(run("print(7 % 3);")).toBe("1");
  });

  it("handles variables and constants", () => {
    expect(run("let x = 5; const PI = 3.14; print(x + PI);")).toBe("8.14");
  });

  it("handles conditions", () => {
    expect(run("if true { print(\"yes\"); }")).toBe("yes");
    expect(run("if false { print(\"yes\"); } else { print(\"no\"); }")).toBe("no");
  });

  it("handles loops", () => {
    expect(run("let s = 0; for i in 1..3 { s += i; }; print(s);")).toBe("6");
    expect(run("let n = 0; while n < 2 { print(n); n += 1; }")).toBe("0\n1");
  });

  it("handles break and continue", () => {
    expect(run("let s = 0; for i in 1..5 { if i == 3 { continue; } s += i; }; print(s);")).toBe("12");
    expect(run("let n = 0; while true { n += 1; if n >= 3 { break; } }; print(n);")).toBe("3");
  });

  it("handles functions and recursion", () => {
    expect(run("fun add(a, b) { return a + b; }; print(add(2, 3));")).toBe("5");
    expect(run("fun fact(n) { if n <= 1 { return 1; } return n * fact(n - 1); }; print(fact(5));")).toBe("120");
  });

  it("handles arrays", () => {
    expect(run("let a = [1, 2, 3]; a.push(4); print(a.length); print(a[0]);")).toBe("4\n1");
    expect(run("let a = [1, 2, 3]; print(a.map(fun(x) { return x * 2 }).length);")).toBe("3");
  });

  it("handles objects", () => {
    expect(run("let u = { name: \"Su\", age: 20 }; print(u.name); u.age = 21; print(u.age);")).toBe("Su\n21");
  });

  it("handles classes", () => {
    expect(
      run("class Person { fun init(n) { this.name = n; } fun greet() { print(\"hi \" + this.name); } }; let p = Person(\"Sam\"); p.greet();")
    ).toBe("hi Sam");
  });

  it("handles closures", () => {
    expect(run("fun makeAdder(x) { return fun(y) { return x + y; } }; let add5 = makeAdder(5); print(add5(10));")).toBe("15");
  });

  it("handles booleans and null", () => {
    expect(run("print(true); print(false); print(null);")).toBe("true\nfalse\nnull");
  });

  it("handles string concatenation", () => {
    expect(run("print(\"Hello \" + \"World\");")).toBe("Hello World");
  });
});
