import { Lexer, Parser, SemanticAnalyzer } from "@su-lang/core";
import { formatSuLang, lintSuLang, typecheckSuLang } from "@su-lang/tooling";

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: number | string | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: "2.0";
  id?: number | string | null;
  result?: unknown;
  error?: { code: number; message: string };
  method?: string;
  params?: unknown;
}

export interface LspDiagnostic {
  range: { start: { line: number; character: number }; end: { line: number; character: number } };
  severity: number; // 1 = Error, 2 = Warning, 3 = Information
  source: string;
  message: string;
}

const KEYWORD_HOVERS: Record<string, string> = {
  let: "Declares a mutable variable.",
  const: "Declares an immutable constant (must be initialized).",
  fun: "Declares a function or anonymous lambda.",
  class: "Declares a class with methods and optional `init` constructor.",
  for: "Iterates over a range, array, or string.",
  while: "Repeats a block while condition is truthy.",
  try: "Executes code and catches runtime/thrown errors.",
  catch: "Handles errors from a `try` block.",
  throw: "Throws an error value or message.",
  import: "Imports a stdlib or local `.su` module.",
  print: "`print(...args)` — Prints values separated by spaces with a newline.",
  println: "`println(...args)` — Prints values separated by spaces with a newline.",
  input: "`input(prompt)` — Reads a line of user input."
};

function makeRange(line: number, column: number, length = 1) {
  const l = Math.max(0, line - 1);
  const c = Math.max(0, column - 1);
  return { start: { line: l, character: c }, end: { line: l, character: c + length } };
}

/**
 * Pure JSON-RPC 2.0 Language Server Protocol handler for SuLang.
 * Decoupled from stdio transport for easy testing and embedding.
 */
export class SuLspServer {
  private documents = new Map<string, string>();
  private readonly emit: (message: JsonRpcResponse) => void;

  constructor(emit: (message: JsonRpcResponse) => void) {
    this.emit = emit;
  }

  handle(msg: JsonRpcRequest): JsonRpcResponse | null {
    switch (msg.method) {
      case "initialize":
        return {
          jsonrpc: "2.0",
          id: msg.id ?? null,
          result: {
            capabilities: {
              textDocumentSync: 1,
              hoverProvider: true,
              completionProvider: { triggerCharacters: [".", "/"] },
              documentSymbolProvider: true,
              documentFormattingProvider: true
            },
            serverInfo: { name: "sulang-lsp", version: "0.1.0" }
          }
        };
      case "initialized":
        return null;
      case "shutdown":
        return { jsonrpc: "2.0", id: msg.id ?? null, result: null };
      case "textDocument/didOpen": {
        const td = msg.params?.textDocument as { uri: string; text: string } | undefined;
        if (td) {
          this.documents.set(td.uri, td.text);
          this.publishDiagnostics(td.uri, td.text);
        }
        return null;
      }
      case "textDocument/didChange": {
        const td = msg.params?.textDocument as { uri: string } | undefined;
        const changes = msg.params?.contentChanges as { text: string }[] | undefined;
        if (td && changes && changes.length > 0) {
          const text = changes[changes.length - 1].text;
          this.documents.set(td.uri, text);
          this.publishDiagnostics(td.uri, text);
        }
        return null;
      }
      case "textDocument/didSave": {
        const td = msg.params?.textDocument as { uri: string } | undefined;
        if (td && this.documents.has(td.uri)) {
          this.publishDiagnostics(td.uri, this.documents.get(td.uri)!);
        }
        return null;
      }
      case "textDocument/didClose": {
        const td = msg.params?.textDocument as { uri: string } | undefined;
        if (td) {
          this.documents.delete(td.uri);
          this.emit({
            jsonrpc: "2.0",
            method: "textDocument/publishDiagnostics",
            params: { uri: td.uri, diagnostics: [] }
          });
        }
        return null;
      }
      case "textDocument/hover": {
        const td = msg.params?.textDocument as { uri: string } | undefined;
        const pos = msg.params?.position as { line: number; character: number } | undefined;
        const text = td ? this.documents.get(td.uri) : undefined;
        if (!text || !pos) return { jsonrpc: "2.0", id: msg.id ?? null, result: null };
        const word = this.wordAt(text, pos.line, pos.character);
        const doc = word ? KEYWORD_HOVERS[word] : undefined;
        return {
          jsonrpc: "2.0",
          id: msg.id ?? null,
          result: doc ? { contents: { kind: "markdown", value: doc } } : null
        };
      }
      case "textDocument/completion": {
        const items = Object.entries(KEYWORD_HOVERS).map(([label, detail]) => ({
          label,
          kind: label === "print" || label === "println" || label === "input" ? 3 : 14,
          detail
        }));
        return { jsonrpc: "2.0", id: msg.id ?? null, result: items };
      }
      case "textDocument/documentSymbol": {
        const td = msg.params?.textDocument as { uri: string } | undefined;
        const text = td ? this.documents.get(td.uri) : undefined;
        if (!text) return { jsonrpc: "2.0", id: msg.id ?? null, result: [] };
        const { tokens } = new Lexer(text).scanTokens();
        const { statements } = new Parser(tokens).parse();
        const symbols = statements.flatMap((s) => {
          if (s.kind === "FunDecl") {
            return [{ name: s.name.lexeme, kind: 12, range: makeRange(s.name.line, s.name.column, s.name.lexeme.length), selectionRange: makeRange(s.name.line, s.name.column, s.name.lexeme.length) }];
          }
          if (s.kind === "ClassDecl") {
            return [{ name: s.name.lexeme, kind: 5, range: makeRange(s.name.line, s.name.column, s.name.lexeme.length), selectionRange: makeRange(s.name.line, s.name.column, s.name.lexeme.length) }];
          }
          if (s.kind === "VarDecl") {
            return [{ name: s.name.lexeme, kind: s.isConst ? 14 : 13, range: makeRange(s.name.line, s.name.column, s.name.lexeme.length), selectionRange: makeRange(s.name.line, s.name.column, s.name.lexeme.length) }];
          }
          return [];
        });
        return { jsonrpc: "2.0", id: msg.id ?? null, result: symbols };
      }
      case "textDocument/formatting": {
        const td = msg.params?.textDocument as { uri: string } | undefined;
        const text = td ? this.documents.get(td.uri) : undefined;
        if (!text) return { jsonrpc: "2.0", id: msg.id ?? null, result: [] };
        const formatted = formatSuLang(text);
        const lines = text.split("\n");
        const endLine = Math.max(0, lines.length - 1);
        const endChar = lines[endLine]?.length ?? 0;
        return {
          jsonrpc: "2.0",
          id: msg.id ?? null,
          result:
            formatted === text
              ? []
              : [
                  {
                    range: { start: { line: 0, character: 0 }, end: { line: endLine + 1, character: endChar } },
                    newText: formatted
                  }
                ]
        };
      }
      default:
        if (msg.id !== undefined) {
          return {
            jsonrpc: "2.0",
            id: msg.id,
            error: { code: -32601, message: `Method not found: ${msg.method}` }
          };
        }
        return null;
    }
  }

  private publishDiagnostics(uri: string, text: string): void {
    const diagnostics: LspDiagnostic[] = [];
    const { tokens, errors: lexErrors } = new Lexer(text).scanTokens();
    for (const err of lexErrors) {
      diagnostics.push({ range: makeRange(err.line, err.column), severity: 1, source: "sulang-lexer", message: err.message });
    }
    if (lexErrors.length === 0) {
      const { statements, errors: parseErrors } = new Parser(tokens).parse();
      for (const err of parseErrors) {
        diagnostics.push({ range: makeRange(err.line, err.column), severity: 1, source: "sulang-parser", message: err.message });
      }
      if (parseErrors.length === 0) {
        for (const err of new SemanticAnalyzer().analyze(statements).errors) {
          diagnostics.push({ range: makeRange(err.line, err.column), severity: 1, source: "sulang-semantic", message: err.message });
        }
        for (const err of typecheckSuLang(statements)) {
          diagnostics.push({ range: makeRange(err.line, err.column), severity: err.severity === "error" ? 1 : 2, source: "sulang-types", message: err.message });
        }
        for (const warn of lintSuLang(statements)) {
          diagnostics.push({ range: makeRange(warn.line, warn.column), severity: warn.severity === "warning" ? 2 : 3, source: `sulang-lint(${warn.rule})`, message: warn.message });
        }
      }
    }

    this.emit({
      jsonrpc: "2.0",
      method: "textDocument/publishDiagnostics",
      params: { uri, diagnostics }
    });
  }

  private wordAt(text: string, line: number, character: number): string | null {
    const lines = text.split("\n");
    const row = lines[line] ?? "";
    let start = character;
    let end = character;
    while (start > 0 && /[A-Za-z0-9_]/.test(row[start - 1])) start--;
    while (end < row.length && /[A-Za-z0-9_]/.test(row[end])) end++;
    const word = row.slice(start, end);
    return word || null;
  }
}

/** Start the LSP server over standard input/output using Content-Length framing. */
export function startStdioLspServer(): void {
  const send = (payload: JsonRpcResponse) => {
    const json = JSON.stringify(payload);
    const header = `Content-Length: ${Buffer.byteLength(json, "utf8")}\r\n\r\n`;
    process.stdout.write(header + json);
  };

  const server = new SuLspServer(send);
  let buffer = "";

  process.stdin.setEncoding("utf8");
  process.stdin.on("data", (chunk: string) => {
    buffer += chunk;
    for (;;) {
      const headerEnd = buffer.indexOf("\r\n\r\n");
      if (headerEnd === -1) break;
      const header = buffer.slice(0, headerEnd);
      const lenMatch = /Content-Length:\s*(\d+)/i.exec(header);
      if (!lenMatch) {
        buffer = buffer.slice(headerEnd + 4);
        continue;
      }
      const len = Number(lenMatch[1]);
      const bodyStart = headerEnd + 4;
      if (buffer.length < bodyStart + len) break;
      const raw = buffer.slice(bodyStart, bodyStart + len);
      buffer = buffer.slice(bodyStart + len);
      try {
        const msg = JSON.parse(raw) as JsonRpcRequest;
        const response = server.handle(msg);
        if (response) send(response);
        if (msg.method === "exit") process.exit(0);
      } catch {
        send({ jsonrpc: "2.0", id: null, error: { code: -32700, message: "Parse error" } });
      }
    }
  });
}
