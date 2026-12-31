import { describe, expect, it } from "vitest";
import { Lexer } from "../../packages/lexer/src/lexer.ts";
import { Parser } from "../../packages/parser/src/parser.ts";
import { Interpreter, SemanticAnalyzer } from "../../packages/runtime/src/index.ts";
import type { InterpreterOptions } from "../../packages/runtime/src/interpreter.ts";

function runResult(source: string, options: InterpreterOptions = {}) {
  const { tokens, errors: lexErrors } = new Lexer(source).scanTokens();
  if (lexErrors.length) throw new Error("lex: " + lexErrors[0].message);
  const { statements, errors: parseErrors } = new Parser(tokens).parse();
  if (parseErrors.length) throw new Error("parse: " + parseErrors[0].message);
  const out: string[] = [];
  const interp = new Interpreter({ ...options, output: (t) => out.push(t) });
  const analyzer = new SemanticAnalyzer({ globals: interp.getGlobalNames() });
  const analysis = analyzer.analyze(statements);
  if (analysis.errors.length) throw new Error("semantic: " + analysis.errors[0].message);
  interp.applyResolutions(analysis.resolutions);
  const result = interp.interpret(statements);
  return { result, output: out.join("").replace(/\n+$/, "") };
}

function run(source: string, options: InterpreterOptions = {}) {
  const { result, output } = runResult(source, options);
  if (!result.ok) throw new Error("runtime: " + result.error.message);
  return output;
}

describe("SuLang interpreter", () => {
  it("evaluates arithmetic and precedence", () => {
    expect(run("print(1 + 2 * 3)")).toBe("7");
    expect(run("print((1 + 2) * 3)")).toBe("9");
    expect(run("print(2 ** 3)")).toBe("8");
    expect(run("print(2 ** 3 ** 2)")).toBe("512");
    expect(run("print(-2 ** 2)")).toBe("-4");
    expect(run("print(7 % 3)")).toBe("1");
  });

  it("evaluates short-circuit logical operators and unary not", () => {
    expect(run("print(true and false)")).toBe("false");
    expect(run("print(false or true)")).toBe("true");
    expect(run("print(not false)")).toBe("true");
    expect(run("print(!true)")).toBe("false");
    expect(run('let called = false; fun boom() { called = true; return true }; print(false and boom()); print(called)')).toBe("false\nfalse");
    expect(run('let called = false; fun boom() { called = true; return false }; print(true or boom()); print(called)')).toBe("true\nfalse");
  });

  it("handles variables, constants, and cross-scope const protection", () => {
    expect(run("let x = 5; const PI = 3.14; print(x + PI)")).toBe("8.14");
    expect(() => run("const PI = 3.14; fun f() { PI = 4 }; f()")).toThrow(/constant/);
  });

  it("handles conditions and loops", () => {
    expect(run('if true { print("yes") }')).toBe("yes");
    expect(run('if false { print("yes") } else { print("no") }')).toBe("no");
    expect(run("let s = 0; for i in 1..3 { s += i }; print(s)")).toBe("6");
    expect(run("let n = 3; let s = 0; for i in n..1 { s += i }; print(s)")).toBe("6");
    expect(run("let n = 0; while n < 2 { print(n); n += 1 }")).toBe("0\n1");
    expect(run('for ch in "ab" { print(ch) }')).toBe("a\nb");
  });

  it("creates fresh scope per for-loop iteration for closures", () => {
    const out = run(`
      let fns = []
      for i in 1..3 {
        fns.push(fun() { return i })
      }
      print(fns[0](), fns[1](), fns[2]())
    `);
    expect(out).toBe("1 2 3");
  });

  it("handles break and continue", () => {
    expect(run("let s = 0; for i in 1..5 { if i == 3 { continue } s += i }; print(s)")).toBe("12");
    expect(run("let n = 0; while true { n += 1; if n >= 3 { break } }; print(n)")).toBe("3");
  });

  it("handles functions, recursion, and closures", () => {
    expect(run("fun add(a, b) { return a + b }; print(add(2, 3))")).toBe("5");
    expect(run("fun fact(n) { if n <= 1 { return 1 } return n * fact(n - 1) }; print(fact(5))")).toBe("120");
    expect(run("fun makeAdder(x) { return fun(y) { return x + y } }; let add5 = makeAdder(5); print(add5(10))")).toBe("15");
  });

  it("handles arrays, strings, and compound member assignments", () => {
    expect(run('let a = [1, 2, 3]; a.push(4); a[0] += 9; print(a.length, a[0], a.pop(), a.includes(2), a.join("-"))')).toBe("4 10 4 true 10-2-3");
    expect(run("let a = [1, 2, 3]; print(a.map(fun(x) { return x * 2 }).filter(fun(x) { return x > 2 }).reduce(fun(acc, x) { return acc + x }, 0))")).toBe("10");
    expect(run('let s = "  SuLang  "; print(s.trim().upper(), s.trim().lower(), s.trim().includes("Lang"), s.trim()[0], s.trim().length)')).toBe("SULANG sulang true S 6");
    expect(run('print("a,b".split(",").length, "hi hi".replace("hi", "yo"))')).toBe("2 yo yo");
  });

  it("handles objects and classes with init and this", () => {
    expect(run('let u = { name: "Su", age: 20 }; print(u.name); u.age += 1; print(u.age)')).toBe("Su\n21");
    expect(
      run('class Person { fun init(n) { this.name = n } fun greet() { print("hi " + this.name) } }; let p = Person("Sam"); p.greet()')
    ).toBe("hi Sam");
  });

  it("handles try/catch/throw without swallowing return/break/continue", () => {
    expect(run("try { let r = 10 / 0; print(r) } catch e { print(e.message) }")).toBe("Division by zero.");
    expect(run("try { let r = 10 % 0; print(r) } catch e { print(e.message) }")).toBe("Modulo by zero.");
    expect(run('try { throw "bad" } catch e { print(e.name, e.message) }')).toBe("Error bad");
    expect(run('try { throw { message: "custom", code: 42 } } catch e { print(e.message, e.code) }')).toBe("custom 42");
    expect(run('fun f() { try { return 99 } catch e { return 0 } }; print(f())')).toBe("99");
    expect(run('let x = 0; while x < 5 { x += 1; try { if x == 2 { break } } catch e {} }; print(x)')).toBe("2");
  });

  it("supports input() provider and reports runtime errors cleanly", () => {
    expect(run('let name = input("Name: "); print("Hi " + name)', { input: () => "Su" })).toBe("Hi Su");
    expect(runResult('input("Name: ")').result.ok).toBe(false);
    expect(runResult("let a = [1]; print(a[5])").result.ok).toBe(false);
    expect(runResult("let x = 1; x()").result.ok).toBe(false);
  });

  it("enforces call depth, step count, and range size safety limits", () => {
    const rec = runResult("fun loop() { return loop() }; loop()", { maxCallDepth: 25 });
    expect(rec.result.ok).toBe(false);
    if (!rec.result.ok) expect(rec.result.error.message).toContain("stack depth");

    const inf = runResult("while true { let x = 1 }", { maxSteps: 200 });
    expect(inf.result.ok).toBe(false);
    if (!inf.result.ok) expect(inf.result.error.message).toContain("step limit");

    const rng = runResult("let r = 1..5000", { maxRangeSize: 100 });
    expect(rng.result.ok).toBe(false);
    if (!rng.result.ok) expect(rng.result.error.message).toContain("Range size");
  });
});
