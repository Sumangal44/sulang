import {
  Lexer,
  Parser,
  AstPrinter,
  SemanticAnalyzer,
  Interpreter,
  createResolveModule,
  stringifyValue,
  type Token,
  type Statement
} from "@su-lang/core";

export interface SuDiagnosticItem {
  phase: "lexer" | "parser" | "semantic";
  message: string;
  line: number;
  column: number;
}

export interface SuAnalysisResult {
  diagnostics: SuDiagnosticItem[];
  tokens: Token[];
  statements: Statement[];
  ast: string | null;
}

export interface SuSymbolItem {
  name: string;
  kind: "function" | "class" | "method" | "variable" | "constant";
  detail: string;
  line: number;
  column: number;
  children?: SuSymbolItem[];
}

export interface SuCompletionEntry {
  label: string;
  kind: "keyword" | "builtin" | "module" | "method";
  detail: string;
  documentation: string;
}

export const STDLIB_DOCS: Record<string, Record<string, { signature: string; doc: string }>> = {
  math: {
    sqrt: { signature: "math.sqrt(x)", doc: "Returns the non-negative square root of x." },
    pow: { signature: "math.pow(x, y)", doc: "Returns x raised to the power y." },
    abs: { signature: "math.abs(x)", doc: "Returns the absolute value of x." },
    floor: { signature: "math.floor(x)", doc: "Rounds x down to the nearest integer." },
    ceil: { signature: "math.ceil(x)", doc: "Rounds x up to the nearest integer." },
    round: { signature: "math.round(x)", doc: "Rounds x to the nearest integer." },
    random: { signature: "math.random()", doc: "Returns a pseudo-random number in [0, 1)." }
  },
  string: {
    upper: { signature: "string.upper(s)", doc: "Converts s to uppercase." },
    lower: { signature: "string.lower(s)", doc: "Converts s to lowercase." },
    trim: { signature: "string.trim(s)", doc: "Removes surrounding whitespace from s." },
    split: { signature: "string.split(s, sep)", doc: "Splits s into an array using separator sep." },
    replace: { signature: "string.replace(s, search, replacement)", doc: "Replaces all occurrences of search." },
    includes: { signature: "string.includes(s, substr)", doc: "Returns true if s contains substr." }
  },
  array: {
    push: { signature: "array.push(arr, val)", doc: "Appends val to arr and returns the new length." },
    pop: { signature: "array.pop(arr)", doc: "Removes and returns the last element." },
    map: { signature: "array.map(arr, fn)", doc: "Transforms each element using fn (supports lambdas)." },
    filter: { signature: "array.filter(arr, fn)", doc: "Keeps elements where fn returns truthy." },
    reduce: { signature: "array.reduce(arr, fn, initial)", doc: "Reduces arr to a single value." },
    length: { signature: "array.length(arr)", doc: "Returns the number of elements in arr." }
  },
  object: {
    length: { signature: "object.length(obj)", doc: "Returns the number of own keys in obj." },
    keys: { signature: "object.keys(obj)", doc: "Returns an array of keys." },
    values: { signature: "object.values(obj)", doc: "Returns an array of values." },
    entries: { signature: "object.entries(obj)", doc: "Returns an array of [key, value] pairs." },
    has: { signature: "object.has(obj, key)", doc: "Returns true if obj contains key." }
  },
  json: {
    parse: { signature: "json.parse(text)", doc: "Parses JSON text into a SuLang value." },
    stringify: { signature: "json.stringify(value)", doc: "Serializes a SuLang value to JSON text." }
  },
  file: {
    read: { signature: "file.read(path)", doc: "Reads a UTF-8 file within the sandboxed root (--allow-fs)." },
    write: { signature: "file.write(path, content)", doc: "Writes UTF-8 content within the sandboxed root (--allow-fs)." },
    exists: { signature: "file.exists(path)", doc: "Checks whether a file exists within the sandboxed root." }
  },
  time: {
    now: { signature: "time.now()", doc: "Returns the current epoch timestamp in milliseconds." },
    sleep: { signature: "time.sleep(ms)", doc: "Sleeps synchronously for ms milliseconds." }
  },
  console: {
    print: { signature: "console.print(...args)", doc: "Prints space-separated values followed by a newline." },
    println: { signature: "console.println(...args)", doc: "Prints space-separated values followed by a newline." },
    input: { signature: "console.input(prompt)", doc: "Reads a line of text input with the given prompt." }
  }
};

export const KEYWORD_DOCS: Record<string, string> = {
  let: "Declares a mutable variable: `let name = value`",
  const: "Declares an immutable constant (must be initialized): `const PI = 3.14`",
  fun: "Declares a function or anonymous lambda: `fun add(a, b) { return a + b }`",
  class: "Declares a class with methods and optional `init`: `class Person { fun init(n) { this.name = n } }`",
  this: "Refers to the current class instance inside a method or `init`.",
  if: "Conditional branch (no parentheses required): `if age >= 18 { ... }`",
  else: "Alternate branch of an `if` statement.",
  for: "Iterates over a range, array, or string: `for i in 1..10 { ... }`",
  in: "Separates the loop variable from the iterable in a `for` loop.",
  while: "Repeats a block while condition is truthy: `while x < 5 { x += 1 }`",
  break: "Exits the innermost loop.",
  continue: "Skips to the next iteration of the innermost loop.",
  return: "Returns a value from the enclosing function.",
  try: "Runs code and catches runtime/thrown errors with `catch`.",
  catch: "Handles errors thrown inside a `try` block: `catch error { ... }`",
  throw: "Throws a runtime error value or message: `throw \"invalid\"`",
  import: "Imports a stdlib or local `.su` module: `import math from \"stdlib/math\"`",
  from: "Specifies the module path in an `import` statement.",
  and: "Short-circuit logical AND operator.",
  or: "Short-circuit logical OR operator.",
  not: "Logical NOT unary operator.",
  true: "Boolean literal `true`.",
  false: "Boolean literal `false`.",
  null: "Represents the absence of a value.",
  print: "`print(...args)` — Outputs space-separated values followed by a newline.",
  println: "`println(...args)` — Outputs space-separated values followed by a newline.",
  input: "`input(prompt)` — Prompts the user and returns the entered string."
};

/** Analyze SuLang source code without executing it. */
export function analyzeDocument(source: string): SuAnalysisResult {
  const diagnostics: SuDiagnosticItem[] = [];
  const { tokens, errors: lexErrors } = new Lexer(source).scanTokens();
  for (const err of lexErrors) {
    diagnostics.push({ phase: "lexer", message: err.message, line: err.line, column: err.column });
  }
  if (lexErrors.length > 0) {
    return { diagnostics, tokens, statements: [], ast: null };
  }

  const { statements, errors: parseErrors } = new Parser(tokens).parse();
  for (const err of parseErrors) {
    diagnostics.push({
      phase: "parser",
      message: err.token ? `${err.message} near '${err.token}'` : err.message,
      line: err.line,
      column: err.column
    });
  }

  const ast = statements.length > 0 ? new AstPrinter().print(statements) : null;
  if (parseErrors.length > 0) {
    return { diagnostics, tokens, statements, ast };
  }

  const analyzer = new SemanticAnalyzer();
  const { errors: semanticErrors } = analyzer.analyze(statements);
  for (const err of semanticErrors) {
    diagnostics.push({
      phase: "semantic",
      message: err.message,
      line: err.line,
      column: err.column
    });
  }

  return { diagnostics, tokens, statements, ast };
}

/** Extract outline symbols (functions, classes, methods, vars, consts). */
export function getDocumentSymbols(source: string): SuSymbolItem[] {
  const { statements } = analyzeDocument(source);
  const symbols: SuSymbolItem[] = [];

  for (const stmt of statements) {
    if (stmt.kind === "FunDecl") {
      symbols.push({
        name: stmt.name.lexeme,
        kind: "function",
        detail: `(${stmt.params.map((p) => p.lexeme).join(", ")})`,
        line: stmt.name.line,
        column: stmt.name.column
      });
    } else if (stmt.kind === "ClassDecl") {
      symbols.push({
        name: stmt.name.lexeme,
        kind: "class",
        detail: "class",
        line: stmt.name.line,
        column: stmt.name.column,
        children: stmt.methods.map((m) => ({
          name: m.name.lexeme,
          kind: "method" as const,
          detail: `(${m.params.map((p) => p.lexeme).join(", ")})`,
          line: m.name.line,
          column: m.name.column
        }))
      });
    } else if (stmt.kind === "VarDecl") {
      symbols.push({
        name: stmt.name.lexeme,
        kind: stmt.isConst ? "constant" : "variable",
        detail: stmt.isConst ? "const" : "let",
        line: stmt.name.line,
        column: stmt.name.column
      });
    }
  }

  return symbols;
}

/** Look up hover markdown documentation for a word or `module.member` expression. */
export function getHoverDoc(word: string, moduleName?: string): string | null {
  if (moduleName && STDLIB_DOCS[moduleName]?.[word]) {
    const entry = STDLIB_DOCS[moduleName][word];
    return `\`${entry.signature}\`\n\n${entry.doc}`;
  }
  if (KEYWORD_DOCS[word]) {
    return KEYWORD_DOCS[word];
  }
  if (STDLIB_DOCS[word]) {
    const members = Object.keys(STDLIB_DOCS[word]).join(", ");
    return `SuLang standard library module \`stdlib/${word}\`\n\nExports: \`${members}\``;
  }
  return null;
}

/** Return context-aware completions for SuLang documents. */
export function getCompletions(linePrefix: string): SuCompletionEntry[] {
  const memberMatch = /\b([A-Za-z_][A-Za-z0-9_]*)\.\w*$/.exec(linePrefix);
  if (memberMatch) {
    const mod = STDLIB_DOCS[memberMatch[1]];
    if (mod) {
      return Object.entries(mod).map(([name, info]) => ({
        label: name,
        kind: "method",
        detail: info.signature,
        documentation: info.doc
      }));
    }
    return [];
  }

  if (/from\s+"[^"]*$/.test(linePrefix)) {
    return Object.keys(STDLIB_DOCS).map((mod) => ({
      label: `stdlib/${mod}`,
      kind: "module",
      detail: "SuLang stdlib module",
      documentation: `Built-in standard library module stdlib/${mod}`
    }));
  }

  return Object.entries(KEYWORD_DOCS).map(([name, doc]) => ({
    label: name,
    kind: name === "print" || name === "println" || name === "input" ? "builtin" : "keyword",
    detail: name === "print" || name === "println" || name === "input" ? "builtin" : "keyword",
    documentation: doc
  }));
}

export interface ExtensionRunOptions {
  output: (text: string) => void;
  file?: {
    rootDir: string;
    readFile: (path: string) => string;
    writeFile: (path: string, content: string) => void;
    exists: (path: string) => boolean;
  };
  maxSteps?: number;
  maxCallDepth?: number;
}

/** Execute SuLang source directly inside the extension runner without `eval()`. */
export function runSourceInProcess(
  source: string,
  options: ExtensionRunOptions
): { ok: boolean; errors: string[]; lastValue: string | null } {
  const analysis = analyzeDocument(source);
  if (analysis.diagnostics.length > 0) {
    return {
      ok: false,
      errors: analysis.diagnostics.map(
        (d) => `[${d.phase} error] line ${d.line}:${d.column}: ${d.message}`
      ),
      lastValue: null
    };
  }

  const resolveModule = createResolveModule({
    console: { output: options.output },
    file: options.file,
    fallbackResolver: (moduleName) => {
      if (moduleName === "stdlib/file") {
        throw new Error(
          "stdlib/file is disabled by default. Enable 'sulang.allowFs' in VS Code settings to allow directory-scoped file access."
        );
      }
      return null;
    }
  });

  const interpreter = new Interpreter({
    output: options.output,
    resolveModule,
    maxSteps: options.maxSteps ?? 100_000,
    maxCallDepth: options.maxCallDepth ?? 500
  });

  const semantic = new SemanticAnalyzer({ globals: interpreter.getGlobalNames() });
  const checked = semantic.analyze(analysis.statements);
  interpreter.applyResolutions(checked.resolutions);

  const result = interpreter.interpret(analysis.statements);
  if (!result.ok) {
    return {
      ok: false,
      errors: [`[runtime error] line ${result.error.line}:${result.error.column}: ${result.error.message}`],
      lastValue: null
    };
  }

  return {
    ok: true,
    errors: [],
    lastValue: result.value.type === "null" ? null : stringifyValue(result.value)
  };
}
