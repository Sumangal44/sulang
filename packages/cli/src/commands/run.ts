import * as fs from "fs";
import * as path from "path";
import { Lexer } from "@su-lang/lexer";
import { Parser, type ParseError } from "@su-lang/parser";
import {
  Interpreter,
  SemanticAnalyzer,
  type RuntimeError,
  type SemanticError,
  type SValue
} from "@su-lang/runtime";
import { BytecodeCompiler, SuVM } from "@su-lang/compiler";
import { createResolveModule, resolveSandboxedPath } from "@su-lang/stdlib";

export interface RunOptions {
  eval?: boolean;
  /** Execution engine: "interpreter" (default) or "vm" (bytecode compiler + stack VM). */
  engine?: "interpreter" | "vm";
  /** Explicitly grant `stdlib/file` access confined to the script directory (or `--fs-root`). */
  allowFs?: boolean;
  /** Custom sandbox root directory for `stdlib/file` (implies `--allow-fs`). */
  fsRoot?: string;
}

/**
 * Create a synchronous stdin line reader using `fs.readSync` so `input()`
 * works cleanly with both interactive terminals and piped stdin.
 */
function readStdinLine(prompt: string): string {
  if (prompt) {
    process.stdout.write(prompt);
  }
  const buffer = Buffer.alloc(1);
  const bytes: number[] = [];
  for (;;) {
    let bytesRead = 0;
    try {
      bytesRead = fs.readSync(0, buffer, 0, 1, null);
    } catch {
      break;
    }
    if (bytesRead === 0) break;
    const byte = buffer[0];
    if (byte === 10) break; // \n
    if (byte !== 13) bytes.push(byte); // ignore \r
  }
  return Buffer.from(bytes).toString("utf8");
}

/**
 * Create a module resolver supporting `stdlib/*` and safe relative `.su` file
 * imports confined to `moduleRoot`.
 */
export function createCliModuleResolver(
  moduleRoot: string,
  options: { allowFs?: boolean; fsRoot?: string; engine?: "interpreter" | "vm" } = {}
) {
  const fileCache = new Map<string, Record<string, SValue>>();
  const loadingFiles = new Set<string>();
  const resolvedRoot = path.resolve(moduleRoot);

  const filePermission =
    options.allowFs || options.fsRoot
      ? {
          rootDir: path.resolve(options.fsRoot ?? resolvedRoot),
          readFile: (filePath: string): string => fs.readFileSync(filePath, "utf8"),
          writeFile: (filePath: string, content: string): void => {
            fs.writeFileSync(filePath, content, "utf8");
          },
          exists: (filePath: string): boolean => fs.existsSync(filePath)
        }
      : undefined;

  const resolveModule = createResolveModule({
    console: {
      output: (text: string) => process.stdout.write(text),
      input: readStdinLine
    },
    file: filePermission,
    fallbackResolver: (moduleName: string, importerDir: string | null) => {
      if (moduleName === "stdlib/file") {
        throw new Error(
          "Filesystem access is disabled by default. Re-run with --allow-fs (and optionally --fs-root <dir>) to use stdlib/file."
        );
      }
      if (!moduleName.startsWith(".") && !moduleName.endsWith(".su")) {
        return null;
      }

      const baseDir = importerDir ? path.resolve(importerDir) : resolvedRoot;
      const candidateRaw = moduleName.endsWith(".su") ? moduleName : `${moduleName}.su`;
      const requested = path.resolve(baseDir, candidateRaw);
      const safePath = resolveSandboxedPath(resolvedRoot, requested);

      if (!fs.existsSync(safePath) || !fs.statSync(safePath).isFile()) {
        return null;
      }
      if (fileCache.has(safePath)) {
        return fileCache.get(safePath)!;
      }
      if (loadingFiles.has(safePath)) {
        throw new Error(`Circular module import detected: ${moduleName}`);
      }

      loadingFiles.add(safePath);
      try {
        const modSource = fs.readFileSync(safePath, "utf8");
        const { tokens, errors: lexErrors } = new Lexer(modSource).scanTokens();
        if (lexErrors.length > 0) {
          throw new Error(`Module '${moduleName}' lexer error: ${lexErrors[0].message}`);
        }
        const { statements, errors: parseErrors } = new Parser(tokens).parse();
        if (parseErrors.length > 0) {
          throw new Error(`Module '${moduleName}' parse error: ${parseErrors[0].message}`);
        }

        let allBindings: Record<string, SValue>;
        if (options.engine === "vm") {
          const modAnalyzer = new SemanticAnalyzer({
            globals: ["print", "println", "input"]
          });
          const analysis = modAnalyzer.analyze(statements);
          if (analysis.errors.length > 0) {
            throw new Error(`Module '${moduleName}' semantic error: ${analysis.errors[0].message}`);
          }
          const modCompiled = new BytecodeCompiler(path.basename(safePath)).compile(statements);
          const modVm = new SuVM({
            output: (text: string) => process.stdout.write(text),
            input: readStdinLine,
            resolveModule,
            currentDir: path.dirname(safePath)
          });
          const modResult = modVm.run(modCompiled);
          if (!modResult.ok) {
            throw new Error(`Module '${moduleName}' runtime error: ${modResult.error.message}`);
          }
          allBindings = modVm.getExports();
        } else {
          const modInterpreter = new Interpreter({
            output: (text: string) => process.stdout.write(text),
            input: readStdinLine,
            resolveModule,
            currentDir: path.dirname(safePath)
          });
          const modAnalyzer = new SemanticAnalyzer({
            globals: modInterpreter.getGlobalNames()
          });
          const analysis = modAnalyzer.analyze(statements);
          if (analysis.errors.length > 0) {
            throw new Error(`Module '${moduleName}' semantic error: ${analysis.errors[0].message}`);
          }
          modInterpreter.applyResolutions(analysis.resolutions);

          const modResult = modInterpreter.interpret(statements);
          if (!modResult.ok) {
            throw new Error(`Module '${moduleName}' runtime error: ${modResult.error.message}`);
          }
          allBindings = modInterpreter.getExports();
        }

        const builtinNames = new Set(["print", "println", "input"]);
        const exports: Record<string, SValue> = {};
        for (const [k, v] of Object.entries(allBindings)) {
          if (!builtinNames.has(k)) {
            exports[k] = v;
          }
        }
        fileCache.set(safePath, exports);
        return exports;
      } finally {
        loadingFiles.delete(safePath);
      }
    }
  });

  return resolveModule;
}

/**
 * Runs a SuLang source file end-to-end: lex, parse, semantic analysis, interpret.
 */
export function runCommand(file: string, options: RunOptions = {}): void {
  const absoluteFile = path.resolve(file);
  if (!fs.existsSync(absoluteFile)) {
    console.error(`[error] File not found: ${file}`);
    process.exitCode = 1;
    return;
  }

  let source: string;
  try {
    source = fs.readFileSync(absoluteFile, "utf8");
  } catch (error) {
    console.error(`[error] Could not read file '${file}': ${(error as Error).message}`);
    process.exitCode = 1;
    return;
  }

  const { tokens, errors: lexErrors } = new Lexer(source).scanTokens();
  if (lexErrors.length > 0) {
    reportLexErrors(lexErrors);
    process.exitCode = 1;
    return;
  }

  const { statements, errors: parseErrors } = new Parser(tokens).parse();
  if (parseErrors.length > 0) {
    reportParseErrors(parseErrors);
    process.exitCode = 1;
    return;
  }

  if (options.eval === false) {
    return;
  }

  const scriptDir = path.dirname(absoluteFile);
  const resolveModule = createCliModuleResolver(scriptDir, {
    allowFs: options.allowFs,
    fsRoot: options.fsRoot,
    engine: options.engine
  });

  const interpreter = new Interpreter({
    output: (text: string) => process.stdout.write(text),
    input: readStdinLine,
    resolveModule,
    currentDir: scriptDir
  });

  const analyzer = new SemanticAnalyzer({
    globals: interpreter.getGlobalNames()
  });
  const analysis = analyzer.analyze(statements);
  if (analysis.errors.length > 0) {
    reportSemanticErrors(analysis.errors);
    process.exitCode = 1;
    return;
  }

  if (options.engine === "vm") {
    const compiled = new BytecodeCompiler(path.basename(file)).compile(statements);
    const vm = new SuVM({
      output: (text: string) => process.stdout.write(text),
      input: readStdinLine,
      resolveModule,
      currentDir: scriptDir
    });
    const vmResult = vm.run(compiled);
    if (!vmResult.ok) {
      reportRuntimeError(vmResult.error);
      process.exitCode = 1;
    }
    return;
  }

  interpreter.applyResolutions(analysis.resolutions);

  const result = interpreter.interpret(statements);
  if (!result.ok) {
    reportRuntimeError(result.error);
    process.exitCode = 1;
  }
}

export function reportLexErrors(errors: { message: string; line: number; column: number }[]): void {
  for (const error of errors) {
    console.error(`[lexer error] line ${error.line}:${error.column}: ${error.message}`);
  }
}

export function reportParseErrors(errors: ParseError[]): void {
  for (const error of errors) {
    const tokenPart = error.token ? ` near '${error.token}'` : "";
    console.error(`[parse error] line ${error.line}:${error.column}: ${error.message}${tokenPart}`);
  }
}

export function reportSemanticErrors(errors: SemanticError[]): void {
  for (const error of errors) {
    console.error(`[semantic error] line ${error.line}:${error.column}: ${error.message}`);
  }
}

export function reportRuntimeError(error: RuntimeError): void {
  console.error(`[runtime error] line ${error.line}:${error.column}: ${error.message}`);
}
