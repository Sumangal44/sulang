import * as fs from "fs";
import { Lexer } from "@su-lang/lexer";
import { Parser } from "@su-lang/parser";
import { AstPrinter } from "@su-lang/ast";

export function debugCommand(file: string): void {
  const source = fs.readFileSync(file, "utf8");

  const lexer = new Lexer(source);
  const { tokens, errors: lexErrors } = lexer.scanTokens();
  if (lexErrors.length > 0) {
    for (const error of lexErrors) {
      console.error(`[lexer error] line ${error.line}:${error.column}: ${error.message}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log("== Tokens ==");
  for (const token of tokens) {
    console.log(`${token.line}:${token.column}  ${token.type}  ${JSON.stringify(token.lexeme)}`);
  }

  const parser = new Parser(tokens);
  const { statements, errors: parseErrors } = parser.parse();
  if (parseErrors.length > 0) {
    for (const error of parseErrors) {
      const tokenPart = error.token ? ` near '${error.token}'` : "";
      console.error(`[parse error] line ${error.line}:${error.column}: ${error.message}${tokenPart}`);
    }
    process.exitCode = 1;
    return;
  }

  console.log("\n== AST ==");
  const printer = new AstPrinter();
  console.log(printer.print(statements));
}
