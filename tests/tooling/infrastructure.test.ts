import { describe, expect, it } from "vitest";
import * as crypto from "crypto";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";
import { Lexer } from "../../packages/lexer/src/lexer.ts";
import { Parser } from "../../packages/parser/src/parser.ts";
import {
  NativeCodegenError,
  buildNativeBinary,
  compileToC,
  compileToWat,
  startRegistryServer
} from "../../packages/tooling/src/index.ts";

function parse(source: string) {
  const { tokens, errors: lexErrors } = new Lexer(source).scanTokens();
  expect(lexErrors).toEqual([]);
  const { statements, errors: parseErrors } = new Parser(tokens).parse();
  expect(parseErrors).toEqual([]);
  return statements;
}

const FIB_SNIPPET = `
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

describe("Self-hostable HTTP registry server", () => {
  it("supports health, Bearer-authenticated publish, metadata, fetch, SHA-256 verification, and malformed URI rejection", async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "su-http-reg-"));
    const { server, url } = await startRegistryServer({
      registryDir: tmp,
      host: "127.0.0.1",
      port: 0,
      authToken: "secret-token"
    });

    try {
      const health = await fetch(`${url}/health`);
      expect(health.status).toBe(200);
      expect(await health.json()).toMatchObject({ ok: true, service: "sulang-registry" });

      const source = 'fun greet(name) {\n    return "hi " + name\n}\n';
      const expectedSha = crypto.createHash("sha256").update(source, "utf8").digest("hex");

      const unauth = await fetch(`${url}/packages/demo/1.0.0`, { method: "PUT", body: source });
      expect(unauth.status).toBe(401);

      const wrongAuth = await fetch(`${url}/packages/demo/1.0.0`, {
        method: "PUT",
        headers: { Authorization: "Bearer wrong-token" },
        body: source
      });
      expect(wrongAuth.status).toBe(401);

      const pub = await fetch(`${url}/packages/demo/1.0.0`, {
        method: "PUT",
        headers: { Authorization: "Bearer secret-token", "X-SuLang-Main": "index.su" },
        body: source
      });
      expect(pub.status).toBe(201);
      expect(await pub.json()).toEqual({ ok: true, name: "demo", version: "1.0.0", sha256: expectedSha });

      const list = await fetch(`${url}/packages`);
      expect(list.status).toBe(200);
      expect(await list.json()).toEqual({
        packages: [{ name: "demo", latest: "1.0.0", versions: ["1.0.0"] }]
      });

      const meta = await fetch(`${url}/packages/demo`);
      expect(meta.status).toBe(200);
      expect(await meta.json()).toMatchObject({ name: "demo", latest: "1.0.0" });

      const fetched = await fetch(`${url}/packages/demo/1.0.0`);
      expect(fetched.status).toBe(200);
      expect(fetched.headers.get("x-sulang-sha256")).toBe(expectedSha);
      expect(fetched.headers.get("x-sulang-main")).toBe("index.su");
      expect(await fetched.text()).toBe(source);

      const badUri = await fetch(`${url}/packages/%E0%A4%A`);
      expect(badUri.status).toBe(400);

      const missing = await fetch(`${url}/packages/missing/1.0.0`);
      expect(missing.status).toBe(404);
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});

describe("C99 / native AOT backend and WAT export", () => {
  it("transpiles and compiles fib(0..7) to a real native executable", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "su-native-test-"));
    const outBin = path.join(tmp, "fib");
    try {
      const result = buildNativeBinary(parse(FIB_SNIPPET), outBin);
      expect(result.cSource).toContain("static double su_fib(double su_n);");
      expect(["cc", "clang", "gcc"]).toContain(result.compiler);
      expect(fs.existsSync(outBin)).toBe(true);

      const run = spawnSync(outBin, [], { encoding: "utf8" });
      expect(run.status).toBe(0);
      expect(run.stdout).toBe("0\n1\n1\n2\n3\n5\n8\n13\n");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("casts boolean/comparison operators to double and rejects unsupported constructs", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "su-native-ops-"));
    const outBin = path.join(tmp, "ops");
    try {
      const code = `
fun check(a, b) {
    return (a < b) and not (a == 0)
}
println(check(2, 5))
println(2 ** 3)
println(7 % 4)
`;
      const result = buildNativeBinary(parse(code), outBin);
      expect(result.cSource).toContain("(double)(");
      expect(result.cSource).toContain("pow(");
      expect(result.cSource).toContain("fmod(");
      const run = spawnSync(outBin, [], { encoding: "utf8" });
      expect(run.status).toBe(0);
      expect(run.stdout).toBe("1\n8\n3\n");

      expect(() => compileToC(parse("println(unknownVar)"))).toThrow(NativeCodegenError);
      expect(() => compileToC(parse("fun f() { x = 1 }"))).toThrow(NativeCodegenError);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("emits readable WebAssembly Text Format (.wat)", () => {
    const wat = compileToWat(parse(FIB_SNIPPET));
    expect(wat).toContain("(module");
    expect(wat).toContain('(func $fib (export "fib") (param $n f64) (result f64)');
    expect(wat).toContain("(f64.le (local.get $n) (f64.const 1))");
    expect(wat).toContain("(call $fib");

    const loopWat = compileToWat(
      parse("fun sum(n) {\n  let acc = 0\n  while n > 0 {\n    acc += n\n    n -= 1\n  }\n  return acc\n}")
    );
    expect(loopWat).toContain("(local $acc f64)");
    expect(loopWat).toContain("(block $exit_0");
    expect(loopWat).toContain("(loop $top_0");
  });

  it("runs CLI build-c, build-native, and wasm --wat commands", () => {
    const cli = path.resolve("packages/cli/dist/index.js");
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "su-cli-infra-"));
    const src = path.join(tmp, "fib.su");
    const cOut = path.join(tmp, "fib.c");
    const binOut = path.join(tmp, "fib");
    const watOut = path.join(tmp, "fib.wat");
    try {
      fs.writeFileSync(src, FIB_SNIPPET, "utf8");

      const cRes = spawnSync(process.execPath, [cli, "build-c", src, "-o", cOut], { encoding: "utf8" });
      expect(cRes.status).toBe(0);
      expect(fs.readFileSync(cOut, "utf8")).toContain("int main(void)");

      const natRes = spawnSync(process.execPath, [cli, "build-native", src, "-o", binOut], { encoding: "utf8" });
      expect(natRes.status).toBe(0);
      const execRes = spawnSync(binOut, [], { encoding: "utf8" });
      expect(execRes.status).toBe(0);
      expect(execRes.stdout).toBe("0\n1\n1\n2\n3\n5\n8\n13\n");

      const watRes = spawnSync(process.execPath, [cli, "wasm", src, "--wat", "-o", watOut], { encoding: "utf8" });
      expect(watRes.status).toBe(0);
      expect(fs.readFileSync(watOut, "utf8")).toContain('(export "fib")');

      const badReg = spawnSync(process.execPath, [cli, "registry", "unknown"], { encoding: "utf8" });
      expect(badReg.status).toBe(1);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });
});
