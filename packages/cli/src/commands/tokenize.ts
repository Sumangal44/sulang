import * as fs from "fs";
import { Lexer } from "@su-lang/lexer";

export function tokenizeCommand(file: string): void {
  const source = fs.readFileSync(file, "utf8");
  const lexer = new Lexer(source);
  const { tokens, errors } = lexer.scanTokens();

  for (const token of tokens) {
    console.log(`${token.line}:${token.column}  ${token.type}  ${JSON.stringify(token.lexeme)}`);
  }

  if (errors.length > 0) {
    for (const error of errors) {
      console.error(`[lexer error] line ${error.line}:${error.column}: ${error.message}`);
    }
    process.exitCode = 1;
  }
}
