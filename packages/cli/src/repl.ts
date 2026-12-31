import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as readline from "readline";
import { Lexer } from "@su-lang/lexer";
import { Parser } from "@su-lang/parser";
import { Interpreter } from "@su-lang/runtime";
import { createResolveModule, createFileModule } from "@su-lang/stdlib";

const HISTORY_FILE = path.join(os.homedir(), ".su_lang_history");

export async function repl(): Promise<void> {
  const interpreter = new Interpreter({
    output: (text: string) => {
      process.stdout.write(text);
    },
    resolveModule: createResolveModule({ file: { rootDir: process.cwd(), readFile: () => "", writeFile: () => {}, exists: () => false } })
  });

  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: "> ",
    historySize: 100
  });

  try {
    if (fs.existsSync(HISTORY_FILE)) {
      // @ts-ignore - readHistory exists on the interface
      rl.readHistory(HISTORY_FILE);
    }
  } catch {
    // ignore
  }

  console.log("SuLang REPL 0.1.0");
  console.log("Type :exit or :quit to leave. Type :clear to clear the screen.");

  let buffer = "";
  let depth = 0;
  let inString = false;

  rl.setPrompt("> ");

  for (;;) {
    const line = await new Promise<string>((resolve) => rl.question("> ", resolve));
    const trimmed = line.trim();

    // Commands.
    if (depth === 0) {
      const lower = trimmed.toLowerCase();
      if (lower === ":exit" || lower === ":quit" || lower === ".exit") {
        break;
      }
      if (lower === ":clear" || lower === ".clear") {
        process.stdout.write("\x1Bc");
        continue;
      }
      if (lower === ":help" || lower === ".help") {
        console.log("SuLang REPL commands:");
        console.log("  :exit, :quit   - leave the REPL");
        console.log("  :clear         - clear the screen");
        console.log("  :help          - show this help");
        console.log("Enter SuLang expressions or statements. Multi-line blocks are supported.");
        continue;
      }
      if (trimmed === "") {
        continue;
      }
    }

    buffer += (buffer === "" ? "" : "\n") + line;

    // Track bracket/string depth for multi-line support.
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (inString) {
        if (ch === "\\") i++; // skip escaped char
        else if (ch === '"') inString = false;
        continue;
      }
      if (ch === '"') inString = true;
      else if (ch === "{" || ch === "(" || ch === "[") depth++;
      else if (ch === "}" || ch === ")" || ch === "]") depth--;
    }

    if (depth > 0) {
      rl.setPrompt("... ");
      continue;
    }

    rl.setPrompt("> ");

    const source = buffer;
    buffer = "";
    depth = 0;

    try {
      const lexer = new Lexer(source);
      const { tokens, errors: lexErrors } = lexer.scanTokens();
      if (lexErrors.length > 0) {
        for (const e of lexErrors) {
          console.error(`[lexer error] ${e.message}`);
        }
        continue;
      }

      const parser = new Parser(tokens);
      const { statements, errors: parseErrors } = parser.parse();
      if (parseErrors.length > 0) {
        // If the error looks like incomplete input, keep buffering.
        const incomplete = parseErrors.some(
          (e) => /expect|unexpected|unterminated/i.test(e.message)
        );
        if (incomplete && depth === 0) {
          buffer = source;
          depth = 0;
          rl.setPrompt("... ");
          continue;
        }
        for (const e of parseErrors) {
          const tokenPart = e.token ? ` near '${e.token}'` : "";
          console.error(`[parse error] ${e.message}${tokenPart}`);
        }
        continue;
      }

      const result = interpreter.interpret(statements);
      if (!result.ok) {
        console.error(`[runtime error] line ${result.error.line}:${result.error.column}: ${result.error.message}`);
      }
    } catch (error) {
      console.error(`[error] ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  try {
    // @ts-ignore
    rl.writeHistory(HISTORY_FILE);
  } catch {
    // ignore
  }
  rl.close();
  console.log("Goodbye!");
}
