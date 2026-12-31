import * as fs from "fs";
import * as path from "path";
import { Lexer } from "@su-lang/lexer";
import { Parser } from "@su-lang/parser";
import { SemanticAnalyzer } from "@su-lang/runtime";
import { reportLexErrors, reportParseErrors, reportSemanticErrors } from "./run.ts";

export function checkCommand(file: string): void {
  const absoluteFile = path.resolve(file);
  if (!fs.existsSync(absoluteFile)) {
    console.error(`[error] File not found: ${file}`);
    process.exitCode = 1;
    return;
  }

  const source = fs.readFileSync(absoluteFile, "utf8");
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

  const analyzer = new SemanticAnalyzer();
  const { errors: semanticErrors } = analyzer.analyze(statements);
  if (semanticErrors.length > 0) {
    reportSemanticErrors(semanticErrors);
    process.exitCode = 1;
    return;
  }

  console.log(`${file}: OK`);
}
