import type { TokenType } from "./token-type.ts";
import type { Token, LexError } from "./token.ts";
import { token } from "./token.ts";
import { KEYWORDS } from "./keywords.ts";

/**
 * SuLang lexer. Converts source code into a stream of tokens.
 *
 * Tracks line and column numbers for precise error reporting and collects
 * lexing errors rather than aborting on the first one.
 */
export class Lexer {
  private source: string;
  private tokens: Token[] = [];
  private errors: LexError[] = [];

  private start = 0;
  private current = 0;
  private line = 1;
  private column = 1;
  private tokenStartLine = 1;
  private tokenStartColumn = 1;

  constructor(source: string) {
    this.source = source;
  }

  /** Scan the entire source and return the token stream. */
  scanTokens(): { tokens: Token[]; errors: LexError[] } {
    while (!this.isAtEnd()) {
      this.start = this.current;
      this.scanToken();
    }

    this.tokens.push(token("EOF", "", this.line, this.column));
    return { tokens: this.tokens, errors: this.errors };
  }

  private isAtEnd(): boolean {
    return this.current >= this.source.length;
  }

  private scanToken(): void {
    this.tokenStartLine = this.line;
    this.tokenStartColumn = this.column;
    const char = this.advance();

    switch (char) {
      case "(":
        this.addToken("(");
        break;
      case ")":
        this.addToken(")");
        break;
      case "{":
        this.addToken("{");
        break;
      case "}":
        this.addToken("}");
        break;
      case "[":
        this.addToken("[");
        break;
      case "]":
        this.addToken("]");
        break;
      case ",":
        this.addToken(",");
        break;
      case ":":
        this.addToken(":");
        break;
      case ".":
        if (this.match(".")) this.addToken("..");
        else this.addToken(".");
        break;
      case ";":
        this.addToken(";");
        break;
      case "-":
        if (this.match("=")) this.addToken("-=");
        else this.addToken("-");
        break;
      case "+":
        if (this.match("=")) this.addToken("+=");
        else this.addToken("+");
        break;
      case "*":
        if (this.match("*")) this.addToken("**");
        else if (this.match("=")) this.addToken("*=");
        else this.addToken("*");
        break;
      case "/":
        if (this.match("/")) {
          // Line comment: consume until end of line.
          while (this.peek() !== "\n" && !this.isAtEnd()) this.advance();
        } else if (this.match("*")) {
          // Block comment /* ... */
          this.scanBlockComment();
        } else if (this.match("=")) {
          this.addToken("/=");
        } else {
          this.addToken("/");
        }
        break;
      case "%":
        this.addToken("%");
        break;
      case "!":
        this.addToken(this.match("=") ? "!=" : "!");
        break;
      case "=":
        this.addToken(this.match("=") ? "==" : "=");
        break;
      case ">":
        this.addToken(this.match("=") ? ">=" : ">");
        break;
      case "<":
        this.addToken(this.match("=") ? "<=" : "<");
        break;
      case " ":
      case "\r":
      case "\t":
        // Ignore whitespace.
        break;
      case "\n":
        // Line/column are updated by advance(); just break here.
        break;
      case '"':
        this.scanString();
        break;
      default:
        if (this.isDigit(char)) {
          this.scanNumber();
        } else if (this.isAlpha(char)) {
          this.scanIdentifier();
        } else {
          this.errorAtTokenStart(`Unexpected character: ${char}`);
        }
        break;
    }
  }

  private scanBlockComment(): void {
    let depth = 1;
    while (depth > 0 && !this.isAtEnd()) {
      const char = this.advance();
      if (char === "/") {
        if (this.peek() === "*") {
          this.advance();
          depth++;
        }
      } else if (char === "*") {
        if (this.peek() === "/") {
          this.advance();
          depth--;
        }
      }
    }
    if (depth > 0) {
      this.errorAtTokenStart("Unterminated block comment.");
    }
  }

  private scanString(): void {
    const value: string[] = [];
    while (this.peek() !== '"' && !this.isAtEnd()) {
      const char = this.advance();
      if (char === "\\" && !this.isAtEnd()) {
        const next = this.advance();
        switch (next) {
          case "n":
            value.push("\n");
            break;
          case "t":
            value.push("\t");
            break;
          case "r":
            value.push("\r");
            break;
          case "0":
            value.push("\0");
            break;
          case '"':
          case "\\":
            value.push(next);
            break;
          default:
            value.push(next);
            break;
        }
      } else {
        value.push(char);
      }
    }

    if (this.isAtEnd()) {
      this.errorAtTokenStart("Unterminated string.");
      return;
    }

    // Closing quote.
    this.advance();
    this.addToken("STRING", value.join(""));
  }

  private scanNumber(): void {
    while (this.isDigit(this.peek())) this.advance();

    // Fractional part.
    if (this.peek() === "." && this.isDigit(this.peekNext())) {
      this.advance(); // consume "."
      while (this.isDigit(this.peek())) this.advance();
    }

    const text = this.source.slice(this.start, this.current);
    const value = Number(text);
    if (Number.isNaN(value)) {
      this.errorAtCurrent(`Invalid number: ${text}`);
      return;
    }
    this.addToken("NUMBER", value);
  }

  private scanIdentifier(): void {
    while (this.isAlphaNumeric(this.peek())) this.advance();

    const text = this.source.slice(this.start, this.current);
    const type: TokenType = KEYWORDS[text] ?? "IDENTIFIER";
    this.addToken(type, text);
  }

  private match(expected: string): boolean {
    if (this.isAtEnd()) return false;
    if (this.source.charAt(this.current) !== expected) return false;
    this.current++;
    this.column++;
    return true;
  }

  private peek(): string {
    if (this.isAtEnd()) return "\0";
    return this.source.charAt(this.current);
  }

  private peekNext(): string {
    if (this.current + 1 >= this.source.length) return "\0";
    return this.source.charAt(this.current + 1);
  }

  private advance(): string {
    const char = this.source.charAt(this.current);
    this.current++;
    if (char === "\n") {
      this.line++;
      this.column = 1;
    } else {
      this.column++;
    }
    return char;
  }

  private addToken(type: TokenType, literal?: string | number): void {
    const text =
      literal === undefined
        ? this.source.slice(this.start, this.current)
        : String(literal);
    this.tokens.push(token(type, text, this.tokenStartLine, this.tokenStartColumn));
  }

  private errorAtCurrent(message: string): void {
    this.errors.push({ message, line: this.line, column: this.column });
  }

  private errorAtTokenStart(message: string): void {
    this.errors.push({
      message,
      line: this.tokenStartLine,
      column: this.tokenStartColumn
    });
  }

  private isDigit(char: string): boolean {
    return char >= "0" && char <= "9";
  }

  private isAlpha(char: string): boolean {
    return (
      (char >= "a" && char <= "z") ||
      (char >= "A" && char <= "Z") ||
      char === "_"
    );
  }

  private isAlphaNumeric(char: string): boolean {
    return this.isAlpha(char) || this.isDigit(char);
  }
}
