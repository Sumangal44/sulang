import { describe, expect, it } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";
import { Lexer } from "../../packages/lexer/src/lexer.ts";
import { Parser } from "../../packages/parser/src/parser.ts";
import { BytecodeCompiler, SuDebugger } from "../../packages/compiler/src/index.ts";
import { runSuLang, runSuLangVM } from "../../packages/core/src/index.ts";
import {
  compileToWasm,
  formatSuLang,
  initPackage,
  installFromRegistry,
  lintSuLang,
  listRegistryPackages,
  publishToRegistry,
  typecheckSuLang
} from "../../packages/tooling/src/index.ts";
import { SuLspServer, type JsonRpcResponse } from "../../packages/lsp/src/server.ts";

function parse(source: string) {
  const { tokens, errors: lexErrors } = new Lexer(source).scanTokens();
  expect(lexErrors).toEqual([]);
  const { statements, errors: parseErrors } = new Parser(tokens).parse();
  expect(parseErrors).toEqual([]);
  return statements;
}

describe("SuLang full planned toolchain", () => {
  it("runs the exact fib(0..7) snippet identically on Interpreter, Bytecode VM, and WebAssembly", async () => {
    const snippet = `
fun fib(n) {
    if n <= 1 {
        return n
    }
    return fib(n - 1) + fib(n - 2)
}

for i in 0..7 {
    println(fib(i))
}
`;
    const expected = "0\n1\n1\n2\n3\n5\n8\n13\n";
    expect(runSuLang(snippet).output).toBe(expected);
    expect(runSuLangVM(snippet).output).toBe(expected);

    const { wasm, exports } = compileToWasm(parse(snippet));
    expect(exports).toContain("fib");
    const { instance } = await WebAssembly.instantiate(wasm);
    const fib = instance.exports.fib as (n: number) => number;
    expect([0, 1, 2, 3, 4, 5, 6, 7].map((n) => fib(n))).toEqual([0, 1, 1, 2, 3, 5, 8, 13]);
  });

  it("typechecks inferred types and reports mismatches", () => {
    expect(typecheckSuLang(parse('let a = 1 + 2; import math from "stdlib/math"; print(math.sqrt(a))'))).toEqual([]);
    const bad = typecheckSuLang(parse('let x = 10 - "hi"; let y = 5; y(); import math from "stdlib/math"; math.sqrt("no")'));
    expect(bad.length).toBeGreaterThanOrEqual(3);
  });

  it("formats SuLang source canonically while preserving comments and strings", () => {
    const messy = 'fun add(a,b){\nreturn a+b // keep { }\n}\n\n\nlet s = "{"\n';
    const formatted = formatSuLang(messy);
    expect(formatted).toBe('fun add(a,b){\n    return a+b // keep { }\n}\n\nlet s = "{"\n');
    // Idempotent
    expect(formatSuLang(formatted)).toBe(formatted);
  });

  it("lints unreachable code, unused vars, empty blocks, self-compare, and duplicate keys", () => {
    const diags = lintSuLang(
      parse(`
        let unused = 1
        fun f(a, unusedParam) {
          if a == a {}
          return a
          print(a)
        }
        let o = { k: 1, k: 2 }
        print(o)
      `)
    );
    const rules = diags.map((d) => d.rule);
    expect(rules).toContain("no-unused-vars");
    expect(rules).toContain("no-self-compare");
    expect(rules).toContain("no-empty-block");
    expect(rules).toContain("no-unreachable");
    expect(rules).toContain("no-dup-keys");
  });

  it("steps through bytecode with line breakpoints in SuDebugger", () => {
    const stmts = parse("let a = 1\nlet b = 2\nprint(a + b)");
    const compiled = new BytecodeCompiler("dbg.su").compile(stmts);
    const dbg = new SuDebugger(compiled);
    dbg.setBreakpoint(3);

    expect(dbg.snapshot().line).toBe(1);
    const nextLine = dbg.stepLine();
    expect(nextLine.line).toBe(2);
    const hit = dbg.continue();
    expect(hit.breakpointsHit).toBe(3);

    const out: string[] = [];
    const res = dbg.run({ output: (t) => out.push(t) });
    expect(res.ok).toBe(true);
    expect(out.join("").trim()).toBe("3");
  });

  it("handles LSP initialize, diagnostics, hover, completion, symbols, and formatting", () => {
    const emitted: JsonRpcResponse[] = [];
    const lsp = new SuLspServer((msg) => emitted.push(msg));

    const init = lsp.handle({ jsonrpc: "2.0", id: 1, method: "initialize" });
    expect((init?.result as { capabilities: { documentFormattingProvider: boolean } }).capabilities.documentFormattingProvider).toBe(true);

    lsp.handle({
      jsonrpc: "2.0",
      method: "textDocument/didOpen",
      params: { textDocument: { uri: "file:///a.su", text: 'fun f() {\nlet x = 1\nreturn 2\n}' } }
    });
    const diagMsg = emitted.find((m) => m.method === "textDocument/publishDiagnostics");
    expect((diagMsg?.params as { diagnostics: unknown[] }).diagnostics.length).toBeGreaterThan(0);

    const hover = lsp.handle({
      jsonrpc: "2.0",
      id: 2,
      method: "textDocument/hover",
      params: { textDocument: { uri: "file:///a.su" }, position: { line: 0, character: 1 } }
    });
    expect(JSON.stringify(hover?.result)).toContain("function");

    const syms = lsp.handle({
      jsonrpc: "2.0",
      id: 3,
      method: "textDocument/documentSymbol",
      params: { textDocument: { uri: "file:///a.su" } }
    });
    expect((syms?.result as { name: string }[]).map((s) => s.name)).toEqual(["f"]);

    const fmt = lsp.handle({
      jsonrpc: "2.0",
      id: 4,
      method: "textDocument/formatting",
      params: { textDocument: { uri: "file:///a.su" } }
    });
    expect((fmt?.result as { newText: string }[])[0].newText).toContain("    let x = 1");
  });

  it("publishes and installs packages via the local SHA-256 verified registry", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "su-pkg-"));
    const pkgDir = path.join(tmp, "my-math");
    const appDir = path.join(tmp, "app");
    const regDir = path.join(tmp, "registry");
    try {
      initPackage(pkgDir, "my-math", "1.0.0");
      const pub = publishToRegistry(pkgDir, regDir);
      expect(pub.name).toBe("my-math");
      expect(listRegistryPackages(regDir)).toEqual(["my-math@1.0.0"]);

      initPackage(appDir, "my-app", "0.1.0");
      const inst = installFromRegistry(appDir, regDir, "my-math");
      expect(fs.existsSync(inst.path)).toBe(true);

      // Tamper detection
      fs.writeFileSync(path.join(regDir, "packages", "my-math", "1.0.0", "index.su"), "tampered!");
      expect(() => installFromRegistry(appDir, regDir, "my-math")).toThrow(/SHA-256 mismatch/);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("runs CLI typecheck, fmt --check, lint, wasm, and pkg commands", () => {
    const cli = path.resolve("packages/cli/dist/index.js");
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "su-cli-tools-"));
    try {
      expect(spawnSync(process.execPath, [cli, "typecheck", "examples/hello.su"], { encoding: "utf8" }).status).toBe(0);
      expect(spawnSync(process.execPath, [cli, "fmt", "--check", "examples/hello.su"], { encoding: "utf8" }).status).toBe(0);
      expect(spawnSync(process.execPath, [cli, "lint", "examples/hello.su"], { encoding: "utf8" }).status).toBe(0);

      const wasmOut = path.join(tmp, "math.wasm");
      const wasmRes = spawnSync(process.execPath, [cli, "wasm", "examples/modules/math.su", "-o", wasmOut], { encoding: "utf8" });
      expect(wasmRes.status).toBe(0);
      expect(fs.existsSync(wasmOut)).toBe(true);

      const pkgRes = spawnSync(process.execPath, [cli, "pkg", "init", "demo", "--dir", path.join(tmp, "demo")], { encoding: "utf8" });
      expect(pkgRes.status).toBe(0);
      expect(fs.existsSync(path.join(tmp, "demo", "su.json"))).toBe(true);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
