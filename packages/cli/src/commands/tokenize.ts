import * as fs from "fs";
import * as path from "path";
import { Lexer } from "@su-lang/lexer";
import { reportLexErrors } from "./run.ts";

export function tokenizeCommand(file: string): void {
  const absoluteFile = path.resolve(file);
  if (!fs.existsSync(absoluteFile)) {
    console.error(`[error] File not found: ${file}`);
    process.exitCode = 1;
    return;
  }

  const source = fs.readFileSync(absoluteFile, "utf8");
  const { tokens, errors } = new Lexer(source).scanTokens();

  for (const token of tokens) {
    console.log(`${token.line}:${token.column}  ${token.type}  ${JSON.stringify(token.lexeme)}`);
  }

  if (errors.length > 0) {
    reportLexErrors(errors);
    process.exitCode = 1;
  }
}
