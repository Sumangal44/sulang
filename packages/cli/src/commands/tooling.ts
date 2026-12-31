import * as fs from "fs";
import * as path from "path";
import { Lexer } from "@su-lang/lexer";
import { Parser } from "@su-lang/parser";
import { SemanticAnalyzer } from "@su-lang/runtime";
import {
  buildNativeBinary,
  compileToC,
  compileToWasm,
  compileToWat,
  formatSuLang,
  initPackage,
  installFromRegistry,
  lintSuLang,
  listRegistryPackages,
  publishToRegistry,
  startRegistryServer,
  typecheckSuLang
} from "@su-lang/tooling";
import { reportLexErrors, reportParseErrors, reportSemanticErrors } from "./run.ts";

function loadAndParse(file: string) {
  const abs = path.resolve(file);
  if (!fs.existsSync(abs)) {
    console.error(`[error] File not found: ${file}`);
    process.exitCode = 1;
    return null;
  }
  const source = fs.readFileSync(abs, "utf8");
  const { tokens, errors: lexErrors } = new Lexer(source).scanTokens();
  if (lexErrors.length > 0) {
    reportLexErrors(lexErrors);
    process.exitCode = 1;
    return null;
  }
  const { statements, errors: parseErrors } = new Parser(tokens).parse();
  if (parseErrors.length > 0) {
    reportParseErrors(parseErrors);
    process.exitCode = 1;
    return null;
  }
  return { abs, source, statements };
}

export function typecheckCommand(file: string): void {
  const loaded = loadAndParse(file);
  if (!loaded) return;
  const sem = new SemanticAnalyzer().analyze(loaded.statements);
  if (sem.errors.length > 0) {
    reportSemanticErrors(sem.errors);
    process.exitCode = 1;
    return;
  }
  const diags = typecheckSuLang(loaded.statements);
  if (diags.length > 0) {
    for (const d of diags) {
      console.error(`[type ${d.severity}] line ${d.line}:${d.column}: ${d.message}`);
    }
    if (diags.some((d) => d.severity === "error")) process.exitCode = 1;
    return;
  }
  console.log(`${file}: typecheck OK`);
}

export function fmtCommand(file: string, options: { write?: boolean; check?: boolean } = {}): void {
  const abs = path.resolve(file);
  if (!fs.existsSync(abs)) {
    console.error(`[error] File not found: ${file}`);
    process.exitCode = 1;
    return;
  }
  const source = fs.readFileSync(abs, "utf8");
  const formatted = formatSuLang(source);
  if (options.check) {
    if (formatted !== source) {
      console.error(`${file}: needs formatting`);
      process.exitCode = 1;
    } else {
      console.log(`${file}: formatted OK`);
    }
    return;
  }
  if (options.write) {
    fs.writeFileSync(abs, formatted, "utf8");
    console.log(`Formatted ${file}`);
    return;
  }
  process.stdout.write(formatted);
}

export function lintCommand(file: string): void {
  const loaded = loadAndParse(file);
  if (!loaded) return;
  const diags = lintSuLang(loaded.statements);
  if (diags.length === 0) {
    console.log(`${file}: lint OK`);
    return;
  }
  for (const d of diags) {
    console.warn(`[lint ${d.severity}] ${d.rule} line ${d.line}:${d.column}: ${d.message}`);
  }
  if (diags.some((d) => d.severity === "warning")) {
    process.exitCode = 1;
  }
}

export function wasmCommand(file: string, options: { output?: string; wat?: boolean } = {}): void {
  const loaded = loadAndParse(file);
  if (!loaded) return;
  try {
    if (options.wat) {
      const wat = compileToWat(loaded.statements);
      if (options.output) {
        const outPath = path.resolve(options.output);
        fs.writeFileSync(outPath, wat, "utf8");
        console.log(`Compiled ${file} -> ${outPath} (${Buffer.byteLength(wat, "utf8")} bytes WAT)`);
      } else {
        process.stdout.write(wat);
      }
      return;
    }
    const result = compileToWasm(loaded.statements);
    const outPath = path.resolve(options.output ?? file.replace(/\.su$/i, "") + ".wasm");
    fs.writeFileSync(outPath, result.wasm);
    console.log(
      `Compiled ${file} -> ${outPath} (${result.wasm.length} bytes, exports: ${result.exports.join(", ")})`
    );
  } catch (error) {
    console.error(`[wasm error] ${(error as Error).message}`);
    process.exitCode = 1;
  }
}

export function buildCCommand(file: string, options: { output?: string } = {}): void {
  const loaded = loadAndParse(file);
  if (!loaded) return;
  try {
    const cSource = compileToC(loaded.statements);
    if (options.output) {
      const outPath = path.resolve(options.output);
      fs.writeFileSync(outPath, cSource, "utf8");
      console.log(
        `Transpiled ${file} -> ${outPath} (${Buffer.byteLength(cSource, "utf8")} bytes C99)`
      );
    } else {
      process.stdout.write(cSource);
    }
  } catch (error) {
    console.error(`[build-c error] ${(error as Error).message}`);
    process.exitCode = 1;
  }
}

export function buildNativeCommand(file: string, options: { output?: string } = {}): void {
  const loaded = loadAndParse(file);
  if (!loaded) return;
  try {
    const defaultOut = file.replace(/\.su$/i, "") || "a.out";
    const outPath = options.output ?? (defaultOut === file ? `${file}.out` : defaultOut);
    const result = buildNativeBinary(loaded.statements, outPath);
    console.log(`Built native binary ${file} -> ${result.binaryPath} (via ${result.compiler})`);
  } catch (error) {
    console.error(`[build-native error] ${(error as Error).message}`);
    process.exitCode = 1;
  }
}

export async function registryCommand(
  action: string,
  options: { port?: string | number; host?: string; dir?: string; token?: string } = {}
): Promise<void> {
  if (action !== "serve") {
    console.error(`[registry error] Unknown registry action '${action}'. Expected: serve.`);
    process.exitCode = 1;
    return;
  }
  const port = options.port !== undefined ? Number(options.port) : 4873;
  if (!Number.isInteger(port) || port < 0 || port > 65535) {
    console.error(`[registry error] Invalid port '${String(options.port)}'. Expected 0-65535.`);
    process.exitCode = 1;
    return;
  }
  const host = options.host ?? "127.0.0.1";
  const registryDir = path.resolve(options.dir ?? path.join(process.cwd(), ".su-registry"));
  try {
    const { server, url } = await startRegistryServer({
      registryDir,
      host,
      port,
      authToken: options.token || undefined
    });
    console.log(`SuLang registry listening at ${url} (storage: ${registryDir})`);
    if (options.token) {
      console.log("Bearer token authentication enabled for PUT publish requests.");
    }
    const shutdown = () => {
      server.close(() => process.exit(0));
    };
    process.once("SIGINT", shutdown);
    process.once("SIGTERM", shutdown);
  } catch (error) {
    console.error(`[registry error] ${(error as Error).message}`);
    process.exitCode = 1;
  }
}

export function pkgCommand(
  action: string,
  arg?: string,
  options: { registry?: string; dir?: string; version?: string } = {}
): void {
  const dir = path.resolve(options.dir ?? process.cwd());
  const registry = path.resolve(options.registry ?? path.join(dir, ".su-registry"));

  try {
    switch (action) {
      case "init": {
        const name =
          arg ??
          path
            .basename(dir)
            .toLowerCase()
            .replace(/[^a-z0-9._-]/g, "-");
        const manifest = initPackage(dir, name, options.version ?? "0.1.0");
        console.log(`Initialized ${manifest.name}@${manifest.version} in ${dir}`);
        break;
      }
      case "publish": {
        const res = publishToRegistry(dir, registry);
        console.log(`Published ${res.name}@${res.version} (sha256: ${res.sha256.slice(0, 12)}...)`);
        break;
      }
      case "install": {
        if (!arg) throw new Error("Usage: su pkg install <name> [--registry <dir>]");
        const res = installFromRegistry(dir, registry, arg, options.version);
        console.log(`Installed ${res.name}@${res.version} -> ${res.path}`);
        break;
      }
      case "list": {
        const list = listRegistryPackages(registry);
        console.log(list.length ? list.join("\n") : "(registry is empty)");
        break;
      }
      default:
        throw new Error(`Unknown pkg action '${action}'. Expected: init, publish, install, list.`);
    }
  } catch (error) {
    console.error(`[pkg error] ${(error as Error).message}`);
    process.exitCode = 1;
  }
}
