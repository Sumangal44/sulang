import * as fs from "fs";
import { Lexer } from "@su-lang/lexer";
import { Parser } from "@su-lang/parser";

export function checkCommand(file: string): void {
  const source = fs.readFileSync(file, "utf8");

  const lexer = new Lexer(source);
  const { tokens, errors: lexErrors } = lexer.scanTokens();
  let hadError = false;

  for (const error of lexErrors) {
    console.error(`[lexer error] line ${error.line}:${error.column}: ${error.message}`);
    hadError = true;
  }

  if (tokens.length > 0) {
    const parser = new Parser(tokens);
    const { errors: parseErrors } = parser.parse();
    for (const error of parseErrors) {
      const tokenPart = error.token ? ` near '${error.token}'` : "";
      console.error(`[parse error] line ${error.line}:${error.column}: ${error.message}${tokenPart}`);
      hadError = true;
    }
  }

  if (hadError) {
    process.exitCode = 1;
  } else {
    console.log(`${file}: OK`);
  }
}
