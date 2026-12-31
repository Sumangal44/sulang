import * as fs from "fs";
import * as path from "path";
import { Lexer } from "@su-lang/lexer";
import { Parser } from "@su-lang/parser";
import { Interpreter, RuntimeError } from "@su-lang/runtime";
import { createResolveModule, createFileModule } from "@su-lang/stdlib";
import type { ParseError } from "@su-lang/parser";

export interface RunOptions {
  eval?: boolean;
}

/**
 * Runs a SuLang source file end-to-end: lex, parse, interpret.
 */
export function runCommand(file: string, options: RunOptions = {}): void {
  const source = fs.readFileSync(file, "utf8");

  const lexer = new Lexer(source);
  const { tokens, errors: lexErrors } = lexer.scanTokens();
  if (lexErrors.length > 0) {
    reportLexErrors(lexErrors);
    process.exitCode = 1;
    return;
  }

  const parser = new Parser(tokens);
  const { statements, errors: parseErrors } = parser.parse();
  if (parseErrors.length > 0) {
    reportParseErrors(parseErrors);
    process.exitCode = 1;
    return;
  }

  const interpreter = createInterpreter(path.dirname(file));
  const result = interpreter.interpret(statements);

  if (!result.ok) {
    reportRuntimeError(result.error);
    process.exitCode = 1;
    return;
  }

  if (options.eval !== false && result.ok) {
    // Print the value of the last top-level expression if it isn't null.
    const last = statements[statements.length - 1];
    if (last && last.kind === "Expression") {
      // Already printed by print/println; nothing extra here.
    }
  }
}

function createInterpreter(rootDir: string): Interpreter {
  const fileModule = createFileModule({
    rootDir,
    readFile: (filePath: string): string => fs.readFileSync(filePath, "utf8"),
    writeFile: (filePath: string, content: string): void => {
      fs.writeFileSync(filePath, content, "utf8");
    },
    exists: (filePath: string): boolean => fs.existsSync(filePath)
  });

  const resolveModule = createResolveModule({ file: fileModule });

  return new Interpreter({
    output: (text: string) => {
      process.stdout.write(text);
    },
    resolveModule
  });
}

function reportLexErrors(errors: { message: string; line: number; column: number }[]): void {
  for (const error of errors) {
    console.error(`[lexer error] line ${error.line}:${error.column}: ${error.message}`);
  }
}

function reportParseErrors(errors: ParseError[]): void {
  for (const error of errors) {
    const tokenPart = error.token ? ` near '${error.token}'` : "";
    console.error(
      `[parse error] line ${error.line}:${error.column}: ${error.message}${tokenPart}`
    );
  }
}

function reportRuntimeError(error: RuntimeError): void {
  console.error(`[runtime error] line ${error.line}:${error.column}: ${error.message}`);
}
