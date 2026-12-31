import * as fs from "fs";
import * as path from "path";
import * as vscode from "vscode";
import {
  analyzeDocument,
  getCompletions,
  getDocumentSymbols,
  getHoverDoc,
  runSourceInProcess
} from "./language-service.ts";

let diagnostics: vscode.DiagnosticCollection;
let outputChannel: vscode.OutputChannel;

function updateDiagnostics(doc: vscode.TextDocument): void {
  if (doc.languageId !== "su") return;
  const { diagnostics: items } = analyzeDocument(doc.getText());
  const mapped = items.map((item) => {
    const line = Math.max(0, item.line - 1);
    const col = Math.max(0, item.column - 1);
    const start = new vscode.Position(line, col);
    const end = new vscode.Position(line, col + 1);
    const diag = new vscode.Diagnostic(
      new vscode.Range(start, end),
      `[${item.phase}] ${item.message}`,
      vscode.DiagnosticSeverity.Error
    );
    diag.source = "SuLang";
    return diag;
  });
  diagnostics.set(doc.uri, mapped);
}

function getActiveSuDocument(): vscode.TextDocument | null {
  const editor = vscode.window.activeTextEditor;
  if (!editor || editor.document.languageId !== "su") {
    vscode.window.showWarningMessage("Open a .su file to run this SuLang command.");
    return null;
  }
  return editor.document;
}

export function activate(context: vscode.ExtensionContext): void {
  diagnostics = vscode.languages.createDiagnosticCollection("sulang");
  outputChannel = vscode.window.createOutputChannel("SuLang");
  context.subscriptions.push(diagnostics, outputChannel);

  const timers = new Map<string, ReturnType<typeof setTimeout>>();

  context.subscriptions.push(
    vscode.workspace.onDidOpenTextDocument((doc) => updateDiagnostics(doc)),
    vscode.workspace.onDidSaveTextDocument((doc) => {
      if (vscode.workspace.getConfiguration("sulang").get<boolean>("checkOnSave", true)) {
        updateDiagnostics(doc);
      }
    }),
    vscode.workspace.onDidChangeTextDocument((event) => {
      const doc = event.document;
      if (doc.languageId !== "su") return;
      if (!vscode.workspace.getConfiguration("sulang").get<boolean>("checkOnType", true)) return;
      const key = doc.uri.toString();
      const prev = timers.get(key);
      if (prev) clearTimeout(prev);
      timers.set(
        key,
        setTimeout(() => {
          updateDiagnostics(doc);
          timers.delete(key);
        }, 250)
      );
    }),
    vscode.workspace.onDidCloseTextDocument((doc) => diagnostics.delete(doc.uri))
  );

  // Initial pass for already-open .su files.
  for (const doc of vscode.workspace.textDocuments) {
    updateDiagnostics(doc);
  }

  // Hover documentation provider.
  context.subscriptions.push(
    vscode.languages.registerHoverProvider("su", {
      provideHover(doc, position) {
        const range = doc.getWordRangeAtPosition(position);
        if (!range) return undefined;
        const word = doc.getText(range);
        const lineText = doc.lineAt(position.line).text;
        const before = lineText.slice(0, range.start.character);
        const modMatch = /\b([A-Za-z_][A-Za-z0-9_]*)\.$/.exec(before);
        const markdown = getHoverDoc(word, modMatch?.[1]);
        if (!markdown) return undefined;
        return new vscode.Hover(new vscode.MarkdownString(markdown), range);
      }
    })
  );

  // Completion provider.
  context.subscriptions.push(
    vscode.languages.registerCompletionItemProvider(
      "su",
      {
        provideCompletionItems(doc, position) {
          const linePrefix = doc.lineAt(position.line).text.slice(0, position.character);
          return getCompletions(linePrefix).map((entry) => {
            const item = new vscode.CompletionItem(
              entry.label,
              entry.kind === "method"
                ? vscode.CompletionItemKind.Method
                : entry.kind === "module"
                  ? vscode.CompletionItemKind.Module
                  : entry.kind === "builtin"
                    ? vscode.CompletionItemKind.Function
                    : vscode.CompletionItemKind.Keyword
            );
            item.detail = entry.detail;
            item.documentation = new vscode.MarkdownString(entry.documentation);
            return item;
          });
        }
      },
      ".",
      "/"
    )
  );

  // Document symbol provider (Outline view).
  context.subscriptions.push(
    vscode.languages.registerDocumentSymbolProvider("su", {
      provideDocumentSymbols(doc) {
        const items = getDocumentSymbols(doc.getText());
        const toSymbol = (s: ReturnType<typeof getDocumentSymbols>[number]): vscode.DocumentSymbol => {
          const line = Math.max(0, s.line - 1);
          const col = Math.max(0, s.column - 1);
          const range = new vscode.Range(
            new vscode.Position(line, col),
            new vscode.Position(line, col + s.name.length)
          );
          const kind =
            s.kind === "class"
              ? vscode.SymbolKind.Class
              : s.kind === "method"
                ? vscode.SymbolKind.Method
                : s.kind === "function"
                  ? vscode.SymbolKind.Function
                  : s.kind === "constant"
                    ? vscode.SymbolKind.Constant
                    : vscode.SymbolKind.Variable;
          const sym = new vscode.DocumentSymbol(s.name, s.detail, kind, range, range);
          if (s.children) {
            sym.children = s.children.map(toSymbol);
          }
          return sym;
        };
        return items.map(toSymbol);
      }
    })
  );

  // Commands.
  context.subscriptions.push(
    vscode.commands.registerCommand("sulang.runFile", () => {
      const doc = getActiveSuDocument();
      if (!doc) return;
      const cfg = vscode.workspace.getConfiguration("sulang");
      const allowFs = cfg.get<boolean>("allowFs", false);
      const maxSteps = cfg.get<number>("maxSteps", 100_000);
      const maxCallDepth = cfg.get<number>("maxCallDepth", 500);
      const rootDir = path.dirname(doc.fileName);

      outputChannel.clear();
      outputChannel.show(true);
      outputChannel.appendLine(`[SuLang] Running ${path.basename(doc.fileName)}...`);

      const res = runSourceInProcess(doc.getText(), {
        output: (text) => outputChannel.appendLine(text.replace(/\n$/, "")),
        maxSteps,
        maxCallDepth,
        file: allowFs
          ? {
              rootDir,
              readFile: (p) => fs.readFileSync(p, "utf8"),
              writeFile: (p, content) => fs.writeFileSync(p, content, "utf8"),
              exists: (p) => fs.existsSync(p)
            }
          : undefined
      });

      if (!res.ok) {
        for (const err of res.errors) outputChannel.appendLine(err);
      } else if (res.lastValue !== null) {
        outputChannel.appendLine(`=> ${res.lastValue}`);
      }
    }),

    vscode.commands.registerCommand("sulang.checkFile", () => {
      const doc = getActiveSuDocument();
      if (!doc) return;
      updateDiagnostics(doc);
      const { diagnostics: items } = analyzeDocument(doc.getText());
      if (items.length === 0) {
        vscode.window.showInformationMessage(`${path.basename(doc.fileName)}: OK`);
      } else {
        outputChannel.clear();
        outputChannel.show(true);
        for (const d of items) {
          outputChannel.appendLine(`[${d.phase} error] line ${d.line}:${d.column}: ${d.message}`);
        }
      }
    }),

    vscode.commands.registerCommand("sulang.showTokens", () => {
      const doc = getActiveSuDocument();
      if (!doc) return;
      const { tokens } = analyzeDocument(doc.getText());
      outputChannel.clear();
      outputChannel.show(true);
      outputChannel.appendLine(`== Tokens (${path.basename(doc.fileName)}) ==`);
      for (const tok of tokens) {
        outputChannel.appendLine(`${tok.line}:${tok.column}  ${tok.type}  ${JSON.stringify(tok.lexeme)}`);
      }
    }),

    vscode.commands.registerCommand("sulang.showAst", () => {
      const doc = getActiveSuDocument();
      if (!doc) return;
      const { ast, diagnostics: items } = analyzeDocument(doc.getText());
      outputChannel.clear();
      outputChannel.show(true);
      outputChannel.appendLine(`== AST (${path.basename(doc.fileName)}) ==`);
      if (ast) {
        outputChannel.appendLine(ast);
      } else {
        outputChannel.appendLine("No AST generated. Fix errors first:");
        for (const d of items) {
          outputChannel.appendLine(`[${d.phase}] line ${d.line}:${d.column}: ${d.message}`);
        }
      }
    }),

    vscode.commands.registerCommand("sulang.openRepl", () => {
      const cliPath = vscode.workspace.getConfiguration("sulang").get<string>("cliPath", "su");
      const term = vscode.window.createTerminal("SuLang REPL");
      term.show();
      term.sendText(`${cliPath} repl`);
    })
  );
}

export function deactivate(): void {
  diagnostics?.dispose();
  outputChannel?.dispose();
}
