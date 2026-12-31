declare module "vscode" {
  export interface Disposable {
    dispose(): unknown;
  }

  export class Position {
    readonly line: number;
    readonly character: number;
    constructor(line: number, character: number);
  }

  export class Range {
    readonly start: Position;
    readonly end: Position;
    constructor(start: Position, end: Position);
  }

  export enum DiagnosticSeverity {
    Error = 0,
    Warning = 1,
    Information = 2,
    Hint = 3
  }

  export class Diagnostic {
    range: Range;
    message: string;
    severity?: DiagnosticSeverity;
    source?: string;
    constructor(range: Range, message: string, severity?: DiagnosticSeverity);
  }

  export interface DiagnosticCollection extends Disposable {
    set(uri: Uri, diagnostics: readonly Diagnostic[]): void;
    delete(uri: Uri): void;
    clear(): void;
  }

  export interface Uri {
    readonly fsPath: string;
    readonly path: string;
    toString(): string;
  }

  export interface TextDocument {
    readonly uri: Uri;
    readonly languageId: string;
    readonly fileName: string;
    getText(range?: Range): string;
    lineAt(line: number): { text: string };
    getWordRangeAtPosition(position: Position): Range | undefined;
  }

  export interface TextEditor {
    readonly document: TextDocument;
  }

  export interface OutputChannel extends Disposable {
    appendLine(value: string): void;
    clear(): void;
    show(preserveFocus?: boolean): void;
  }

  export interface Terminal {
    sendText(text: string): void;
    show(preserveFocus?: boolean): void;
  }

  export class MarkdownString {
    value: string;
    constructor(value?: string);
  }

  export class Hover {
    contents: MarkdownString;
    range?: Range;
    constructor(contents: MarkdownString, range?: Range);
  }

  export enum CompletionItemKind {
    Method = 1,
    Function = 2,
    Variable = 5,
    Class = 6,
    Module = 8,
    Keyword = 13
  }

  export class CompletionItem {
    label: string;
    kind?: CompletionItemKind;
    detail?: string;
    documentation?: MarkdownString | string;
    insertText?: string;
    constructor(label: string, kind?: CompletionItemKind);
  }

  export enum SymbolKind {
    Class = 4,
    Method = 5,
    Function = 11,
    Variable = 12,
    Constant = 13
  }

  export class DocumentSymbol {
    name: string;
    detail: string;
    kind: SymbolKind;
    range: Range;
    selectionRange: Range;
    children: DocumentSymbol[];
    constructor(
      name: string,
      detail: string,
      kind: SymbolKind,
      range: Range,
      selectionRange: Range
    );
  }

  export interface ExtensionContext {
    subscriptions: Disposable[];
  }

  export namespace languages {
    function createDiagnosticCollection(name?: string): DiagnosticCollection;
    function registerHoverProvider(
      selector: string,
      provider: { provideHover(doc: TextDocument, pos: Position): Hover | undefined }
    ): Disposable;
    function registerCompletionItemProvider(
      selector: string,
      provider: {
        provideCompletionItems(doc: TextDocument, pos: Position): CompletionItem[];
      },
      ...triggerCharacters: string[]
    ): Disposable;
    function registerDocumentSymbolProvider(
      selector: string,
      provider: { provideDocumentSymbols(doc: TextDocument): DocumentSymbol[] }
    ): Disposable;
  }

  export namespace window {
    const activeTextEditor: TextEditor | undefined;
    function createOutputChannel(name: string): OutputChannel;
    function createTerminal(name: string): Terminal;
    function showInformationMessage(message: string): void;
    function showWarningMessage(message: string): void;
    function showInputBox(options?: { prompt?: string }): Promise<string | undefined>;
  }

  export namespace workspace {
    const textDocuments: readonly TextDocument[];
    function getConfiguration(section?: string): {
      get<T>(key: string, defaultValue: T): T;
    };
    function onDidOpenTextDocument(listener: (doc: TextDocument) => void): Disposable;
    function onDidChangeTextDocument(
      listener: (event: { document: TextDocument }) => void
    ): Disposable;
    function onDidSaveTextDocument(listener: (doc: TextDocument) => void): Disposable;
    function onDidCloseTextDocument(listener: (doc: TextDocument) => void): Disposable;
  }

  export namespace commands {
    function registerCommand(command: string, callback: () => unknown): Disposable;
  }
}
