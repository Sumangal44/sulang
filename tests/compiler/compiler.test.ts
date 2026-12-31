import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import * as path from "path";
import { spawnSync } from "child_process";
import { compileSuLang, runSuLang, runSuLangVM } from "../../packages/core/src/index.ts";
import { createCliModuleResolver } from "../../packages/cli/src/commands/run.ts";
import { runPlayground, PLAYGROUND_EXAMPLES } from "../../packages/playground/src/index.ts";

function runBoth(source: string, opts: { rootDir?: string } = {}) {
  const interpResolver = opts.rootDir
    ? createCliModuleResolver(opts.rootDir, { engine: "interpreter" })
    : undefined;
  const vmResolver = opts.rootDir
    ? createCliModuleResolver(opts.rootDir, { engine: "vm" })
    : undefined;
  const interp = runSuLang(source, { resolveModule: interpResolver, currentDir: opts.rootDir });
  const vm = runSuLangVM(source, { resolveModule: vmResolver, currentDir: opts.rootDir });
  return { interp, vm };
}

describe("SuLang bytecode compiler & stack VM", () => {
  it("compiles and disassembles bytecode cleanly", () => {
    const compiled = compileSuLang('fun add(a, b) { return a + b }; println(add(2, 3))', {
      name: "sample.su"
    });
    expect(compiled.ok).toBe(true);
    expect(compiled.disassembly).toContain("OP_CLOSURE");
    expect(compiled.disassembly).toContain("OP_ADD");
    expect(compiled.disassembly).toContain("OP_CALL");
    expect(compiled.disassembly).toContain("OP_RETURN");
    // Bytecode chunk must be JSON-serializable.
    const roundtrip = JSON.parse(JSON.stringify(compiled.compiled));
    expect(roundtrip.name).toBe("sample.su");
  });

  it("matches tree-walking interpreter output across all language features", () => {
    const snippets = [
      'println(1 + 2 * 3, (1 + 2) * 3, 2 ** 3 ** 2, -2 ** 2, 7 % 3)',
      'let x = 0; println(false and (x = 1), true or (x = 2), x, not false)',
      'let fns = []; for i in 1..3 { fns.push(fun() { return i }) }; println(fns[0](), fns[1](), fns[2]())',
      'fun makeCounter() { let n = 0; return fun() { n += 1; return n } }; let c = makeCounter(); println(c(), c(), c())',
      'let s = 0; for i in 1..6 { if i == 3 { continue }; if i == 5 { break }; s += i }; println(s)',
      'let a = [1, 2, 3]; a[0] += 9; println(a.map(fun(x) { return x * 2 }).join("-"))',
      'let o = { count: 1 }; o.count += 4; println(o.count)',
      'class Counter { fun init(n) { this.n = n }; fun inc(d) { this.n += d; return this.n } }; let c = Counter(10); println(c.inc(5))',
      'try { println(10 / 0) } catch e { println("caught:", e.message) }',
      'try { throw { message: "boom", code: 7 } } catch e { println(e.message, e.code) }',
      'fun early() { try { return 42 } catch e { return 0 } }; println(early())',
      'let k = 0; while k < 5 { k += 1; try { if k == 2 { break } } catch e {} }; println(k)'
    ];

    for (const src of snippets) {
      const { interp, vm } = runBoth(src);
      expect(interp.ok, `Interpreter failed on: ${src}`).toBe(true);
      expect(vm.ok, `VM failed on: ${src} -> ${vm.runtimeError?.message}`).toBe(true);
      expect(vm.output).toBe(interp.output);
    }
  });

  it("matches interpreter output on every example .su file", () => {
    const files = [
      "examples/hello.su",
      "examples/variables.su",
      "examples/conditions.su",
      "examples/loops.su",
      "examples/functions.su",
      "examples/arrays.su",
      "examples/objects.su",
      "examples/classes.su",
      "examples/modules_demo.su",
      "examples/error_handling.su",
      "examples/stdlib.su"
    ];

    for (const file of files) {
      const abs = path.resolve(file);
      const src = readFileSync(abs, "utf8");
      const { interp, vm } = runBoth(src, { rootDir: path.dirname(abs) });
      expect(interp.ok, `Interpreter failed on ${file}`).toBe(true);
      expect(vm.ok, `VM failed on ${file}: ${vm.runtimeError?.message}`).toBe(true);
      expect(vm.output, `Output mismatch on ${file}`).toBe(interp.output);
    }
  });

  it("runs all playground examples identically on both VM and interpreter", () => {
    for (const ex of PLAYGROUND_EXAMPLES) {
      const interp = runPlayground(ex.code, { engine: "interpreter" });
      const vm = runPlayground(ex.code, { engine: "vm", includeDebug: true });
      expect(interp.ok, `Interpreter failed on ${ex.id}`).toBe(true);
      expect(vm.ok, `VM failed on ${ex.id}: ${JSON.stringify(vm.errors)}`).toBe(true);
      expect(vm.output).toBe(interp.output);
      expect(vm.bytecode).toContain("OP_RETURN");
    }
  });

  it("enforces VM step, call-depth, and range safety limits", () => {
    const loop = runSuLangVM("while true { let x = 1 }", { maxSteps: 200 });
    expect(loop.ok).toBe(false);
    expect(loop.runtimeError?.message).toContain("step limit");

    const rec = runSuLangVM("fun f() { return f() }; f()", { maxCallDepth: 25 });
    expect(rec.ok).toBe(false);
    expect(rec.runtimeError?.message).toContain("stack depth");

    const rng = runSuLangVM("let r = 1..5000", { maxRangeSize: 100 });
    expect(rng.ok).toBe(false);
    expect(rng.runtimeError?.message).toContain("Range size");
  });

  it("supports CLI disasm, compile, and run --engine vm", () => {
    const cli = path.resolve("packages/cli/dist/index.js");
    const dis = spawnSync(process.execPath, [cli, "disasm", "examples/hello.su"], { encoding: "utf8" });
    expect(dis.status).toBe(0);
    expect(dis.stdout).toContain("OP_CONSTANT");
    expect(dis.stdout).toContain("OP_CALL");

    const comp = spawnSync(process.execPath, [cli, "compile", "examples/hello.su"], { encoding: "utf8" });
    expect(comp.status).toBe(0);
    expect(JSON.parse(comp.stdout).kind).toBe("function");

    const vmRun = spawnSync(process.execPath, [cli, "run", "--engine", "vm", "examples/modules_demo.su"], {
      encoding: "utf8"
    });
    expect(vmRun.status).toBe(0);
    expect(vmRun.stdout).toContain("square(4): 16");
    expect(vmRun.stdout).toContain("sqrt(25): 5");
  });
});
