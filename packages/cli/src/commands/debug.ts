import * as fs from "fs";
import * as path from "path";
import { Lexer } from "@su-lang/lexer";
import { Parser } from "@su-lang/parser";
import { AstPrinter } from "@su-lang/ast";
import { SemanticAnalyzer } from "@su-lang/runtime";
import { reportLexErrors, reportParseErrors, reportSemanticErrors } from "./run.ts";

export function debugCommand(file: string): void {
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

  console.log("== Tokens ==");
  for (const token of tokens) {
    console.log(`${token.line}:${token.column}  ${token.type}  ${JSON.stringify(token.lexeme)}`);
  }

  const { statements, errors: parseErrors } = new Parser(tokens).parse();
  if (parseErrors.length > 0) {
    reportParseErrors(parseErrors);
    process.exitCode = 1;
    return;
  }

  console.log("\n== AST ==");
  const printer = new AstPrinter();
  console.log(printer.print(statements));

  const analyzer = new SemanticAnalyzer();
  const { errors: semanticErrors } = analyzer.analyze(statements);
  if (semanticErrors.length > 0) {
    console.log("\n== Semantic Errors ==");
    reportSemanticErrors(semanticErrors);
    process.exitCode = 1;
  } else {
    console.log("\n== Semantic Analysis ==\nOK");
  }
}
