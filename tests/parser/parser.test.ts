import { describe, expect, it } from "vitest";
import { Lexer } from "../../packages/lexer/src/lexer.ts";
import { Parser } from "../../packages/parser/src/parser.ts";
import { AstPrinter, acceptExpression, acceptStatement, locationOf } from "../../packages/ast/src/index.ts";
import type { Visitor } from "../../packages/ast/src/visitor.ts";

function parse(source: string) {
  const { tokens, errors: lexErrors } = new Lexer(source).scanTokens();
  if (lexErrors.length) throw new Error("lex: " + lexErrors[0].message);
  return new Parser(tokens).parse();
}

function printAst(source: string) {
  const { statements, errors } = parse(source);
  expect(errors).toEqual([]);
  return new AstPrinter().print(statements);
}

describe("SuLang parser and AST", () => {
  it("parses variable and constant declarations", () => {
    const { statements, errors } = parse("let x = 1; const y = 2;");
    expect(errors).toEqual([]);
    expect(statements).toHaveLength(2);
    expect(statements[0]?.kind).toBe("VarDecl");
    expect(statements[1]?.kind).toBe("VarDecl");
  });

  it("respects arithmetic, exponent, unary, and logical precedence", () => {
    expect(printAst("1 + 2 * 3")).toBe("(+ 1 (* 2 3))");
    expect(printAst("2 ** 3 ** 2")).toBe("(** 2 (** 3 2))");
    expect(printAst("-2 ** 2")).toBe("(- (** 2 2))");
    expect(printAst("--5")).toBe("(- (- 5))");
    expect(printAst("not a and b or c")).toBe("(or (and (not a) b) c)");
    expect(printAst("1..n - 1")).toBe("(.. 1 (- n 1))");
  });

  it("parses compound assignments on variables and members", () => {
    expect(printAst("x += 2")).toBe("(+= x 2)");
    expect(printAst("obj.count += 1")).toBe("(+= obj.count 1)");
    expect(printAst("arr[0] *= 3")).toBe("(*= arr.0 3)");
  });

  it("parses if/else, while, for, break, continue", () => {
    expect(printAst('if x > 0 { print("pos") } else { print("neg") }')).toContain("(if (> x 0)");
    expect(printAst("while x < 5 { break; continue; }")).toContain("(while (< x 5)");
    expect(printAst("for i in 1..10 { print(i) }")).toContain("(for i (.. 1 10)");
  });

  it("parses try/catch and throw statements", () => {
    const ast = printAst('try { throw "boom" } catch err { print(err.message) }');
    expect(ast).toContain("(try");
    expect(ast).toContain('(throw "boom")');
    expect(ast).toContain("catch err");
  });

  it("rejects parenthesized catch parameter with helpful message", () => {
    const { errors } = parse("try { } catch (e) { }");
    expect(errors.length).toBeGreaterThan(0);
    expect(errors[0].message).toContain("parentheses are not used");
  });

  it("parses functions, classes, imports, arrays, objects with trailing commas", () => {
    expect(printAst("fun add(a, b,) { return a + b }")).toContain("(fun add a b");
    expect(printAst("class Point { fun init(x) { this.x = x } }")).toContain("(class Point");
    expect(printAst('import math from "stdlib/math"')).toBe('(import math from "stdlib/math")');
    expect(printAst("let a = [1, 2,]")).toBe("(let a (array 1 2))");
    expect(printAst('let o = { k: 1, "x-y": 2, }')).toBe("(let o (object k: 1 x-y: 2))");
    expect(printAst("let f = fun(x) { return x + 1 }")).toContain("(fn x");
  });

  it("terminates bare return on newline and avoids cross-line postfix call/index", () => {
    const ret = parse("fun f() {\n return\n print(1)\n}");
    expect(ret.errors).toEqual([]);
    const fn = ret.statements[0];
    expect(fn?.kind).toBe("FunDecl");
    if (fn?.kind === "FunDecl") {
      expect(fn.body.statements).toHaveLength(2);
      expect(fn.body.statements[0].kind).toBe("Return");
      if (fn.body.statements[0].kind === "Return") {
        expect(fn.body.statements[0].value).toBeNull();
      }
    }

    const lines = parse("let a = 1\n[1, 2, 3]");
    expect(lines.errors).toEqual([]);
    expect(lines.statements).toHaveLength(2);
    expect(lines.statements[1].kind).toBe("Expression");
  });

  it("recovers from syntax errors and reports multiple errors", () => {
    const { errors } = parse("let = 1; let ok = 2; a + b = 3;");
    expect(errors.length).toBeGreaterThanOrEqual(2);
  });

  it("supports AST visitor helpers and locationOf", () => {
    const { tokens } = new Lexer('let x = 1; fun f(a) { try { throw a } catch e { break; continue; return e } } class C {} import m from "stdlib/math"; if true { while false { [1, {a: -1}][0] } } for i in 1..2 { f(fun() {}) }').scanTokens();
    const { statements, errors } = new Parser(tokens).parse();
    expect(errors).toEqual([]);
    expect(locationOf(tokens[0])).toEqual({ line: 1, column: 1 });

    let visited = 0;
    const countVisitor: Visitor<void, void> = {
      visitLiteral() { visited++; },
      visitBinary(n) { visited++; acceptExpression(n.left, countVisitor, undefined); acceptExpression(n.right, countVisitor, undefined); },
      visitUnary(n) { visited++; acceptExpression(n.right, countVisitor, undefined); },
      visitVariable() { visited++; },
      visitAssignment(n) { visited++; acceptExpression(n.value, countVisitor, undefined); },
      visitCall(n) { visited++; acceptExpression(n.callee, countVisitor, undefined); n.arguments.forEach((a) => acceptExpression(a, countVisitor, undefined)); },
      visitRange(n) { visited++; acceptExpression(n.start, countVisitor, undefined); acceptExpression(n.end, countVisitor, undefined); },
      visitArray(n) { visited++; n.elements.forEach((e) => acceptExpression(e, countVisitor, undefined)); },
      visitObject(n) { visited++; n.properties.forEach((p) => acceptExpression(p.value, countVisitor, undefined)); },
      visitMember(n) { visited++; acceptExpression(n.object, countVisitor, undefined); },
      visitFunction(n) { visited++; acceptStatement(n.body, countVisitor, undefined); },
      visitVarDecl(n) { visited++; if (n.value) acceptExpression(n.value, countVisitor, undefined); },
      visitBlock(n) { visited++; n.statements.forEach((s) => acceptStatement(s, countVisitor, undefined)); },
      visitExpression(n) { visited++; acceptExpression(n.expression, countVisitor, undefined); },
      visitIf(n) { visited++; acceptExpression(n.condition, countVisitor, undefined); acceptStatement(n.thenBranch, countVisitor, undefined); },
      visitWhile(n) { visited++; acceptExpression(n.condition, countVisitor, undefined); acceptStatement(n.body, countVisitor, undefined); },
      visitFor(n) { visited++; acceptExpression(n.iterable, countVisitor, undefined); acceptStatement(n.body, countVisitor, undefined); },
      visitFunDecl(n) { visited++; acceptStatement(n.body, countVisitor, undefined); },
      visitReturn(n) { visited++; if (n.value) acceptExpression(n.value, countVisitor, undefined); },
      visitClassDecl() { visited++; },
      visitImport() { visited++; },
      visitTry(n) { visited++; acceptStatement(n.tryBlock, countVisitor, undefined); acceptStatement(n.catchBlock, countVisitor, undefined); },
      visitThrow(n) { visited++; acceptExpression(n.value, countVisitor, undefined); },
      visitBreak() { visited++; },
      visitContinue() { visited++; }
    };

    for (const stmt of statements) {
      acceptStatement(stmt, countVisitor, undefined);
    }
    expect(visited).toBeGreaterThan(20);
  });
});
