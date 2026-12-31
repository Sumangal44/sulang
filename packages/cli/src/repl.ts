import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import * as readline from "readline";
import { Lexer } from "@su-lang/lexer";
import { Parser } from "@su-lang/parser";
import { Interpreter, SemanticAnalyzer, stringifyValue } from "@su-lang/runtime";
import {
  createCliModuleResolver,
  reportLexErrors,
  reportParseErrors,
  reportRuntimeError,
  reportSemanticErrors
} from "./commands/run.ts";
import { CLI_VERSION } from "./commands/version.ts";
import { clearScreen } from "./terminal.ts";

const HISTORY_FILE = path.join(os.homedir(), ".su_lang_history");
const MAX_HISTORY = 100;

export interface ReplOptions {
  allowFs?: boolean;
  fsRoot?: string;
}

function loadHistory(): string[] {
  try {
    if (!fs.existsSync(HISTORY_FILE)) return [];
    return fs
      .readFileSync(HISTORY_FILE, "utf8")
      .split(/\r?\n/)
      .filter((line) => line.length > 0)
      .slice(-MAX_HISTORY)
      .reverse();
  } catch {
    return [];
  }
}

function saveHistory(history: string[]): void {
  try {
    const entries = [...history].reverse().slice(-MAX_HISTORY);
    fs.writeFileSync(HISTORY_FILE, entries.join("\n") + (entries.length ? "\n" : ""), "utf8");
  } catch {
    // Ignore history write failures (e.g., read-only home directory).
  }
}

function computeBracketDepth(source: string): { depth: number; inString: boolean } {
  let depth = 0;
  let inString = false;
  let inBlockComment = false;

  for (let i = 0; i < source.length; i++) {
    const ch = source[i];
    const next = source[i + 1];

    if (inBlockComment) {
      if (ch === "*" && next === "/") {
        inBlockComment = false;
        i++;
      }
      continue;
    }

    if (inString) {
      if (ch === "\\") i++;
      else if (ch === '"') inString = false;
      continue;
    }

    if (ch === "/" && next === "/") {
      while (i < source.length && source[i] !== "\n") i++;
      continue;
    }
    if (ch === "/" && next === "*") {
      inBlockComment = true;
      i++;
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === "{" || ch === "(" || ch === "[") {
      depth++;
    } else if (ch === "}" || ch === ")" || ch === "]") {
      depth = Math.max(0, depth - 1);
    }
  }

  return { depth, inString };
}

export async function repl(options: ReplOptions = {}): Promise<void> {
  const resolveModule = createCliModuleResolver(process.cwd(), options);
  const interpreter = new Interpreter({
    output: (text: string) => process.stdout.write(text),
    resolveModule,
    currentDir: process.cwd()
  });
  const analyzer = new SemanticAnalyzer({
    globals: interpreter.getGlobalNames()
  });

  const history = loadHistory();
  const rl = readline.createInterface({
    input: process.stdin,
    output: process.stdout,
    history,
    historySize: MAX_HISTORY,
    terminal: process.stdin.isTTY === true
  });

  const lineQueue: string[] = [];
  let pendingResolve: ((line: string | null) => void) | null = null;
  let closed = false;

  rl.on("line", (line) => {
    if (pendingResolve) {
      const resolve = pendingResolve;
      pendingResolve = null;
      resolve(line);
    } else {
      lineQueue.push(line);
    }
  });

  rl.on("close", () => {
    closed = true;
    if (pendingResolve) {
      const resolve = pendingResolve;
      pendingResolve = null;
      resolve(null);
    }
  });

  console.log(`SuLang REPL ${CLI_VERSION}`);
  console.log("Type :exit or :quit to leave, :clear to clear, :help for commands.");

  let buffer = "";

  const ask = (prompt: string): Promise<string | null> => {
    if (process.stdin.isTTY === true) {
      process.stdout.write(prompt);
    }
    if (lineQueue.length > 0) {
      return Promise.resolve(lineQueue.shift()!);
    }
    if (closed) {
      return Promise.resolve(null);
    }
    return new Promise((resolve) => {
      pendingResolve = resolve;
    });
  };

  for (;;) {
    const prompt = buffer === "" ? "> " : "... ";
    const line = await ask(prompt);
    if (line === null) break;

    const trimmed = line.trim();
    if (buffer === "") {
      const lower = trimmed.toLowerCase();
      if (lower === ":exit" || lower === ":quit" || lower === ".exit") {
        break;
      }
      if (lower === ":clear" || lower === ".clear") {
        clearScreen();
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
    const { depth, inString } = computeBracketDepth(buffer);
    if (depth > 0 || inString) {
      continue;
    }

    const source = buffer;
    buffer = "";

    try {
      const { tokens, errors: lexErrors } = new Lexer(source).scanTokens();
      if (lexErrors.length > 0) {
        reportLexErrors(lexErrors);
        continue;
      }

      const { statements, errors: parseErrors } = new Parser(tokens).parse();
      if (parseErrors.length > 0) {
        reportParseErrors(parseErrors);
        continue;
      }

      const analysis = analyzer.analyzeIncremental(statements);
      if (analysis.errors.length > 0) {
        reportSemanticErrors(analysis.errors);
        continue;
      }
      interpreter.applyResolutions(analysis.resolutions);

      const result = interpreter.interpret(statements);
      if (!result.ok) {
        reportRuntimeError(result.error);
        continue;
      }

      const last = statements[statements.length - 1];
      if (last && last.kind === "Expression" && result.value.type !== "null") {
        console.log(stringifyValue(result.value));
      }
    } catch (error) {
      console.error(`[error] ${error instanceof Error ? error.message : String(error)}`);
    }
  }

  saveHistory(history);
  if (!closed) {
    rl.close();
  }
  console.log("Goodbye!");
}
