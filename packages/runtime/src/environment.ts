import type { SValue } from "./values.ts";
import { RuntimeError } from "./runtime-error.ts";
import type { Token } from "@su-lang/lexer";

/**
 * A lexical environment that maps variable names to SuLang values. Environments
 * form a chain via `enclosing`, supporting nested scopes and closures.
 */
export class Environment {
  private values = new Map<string, SValue>();
  private constants = new Set<string>();

  constructor(public readonly enclosing: Environment | null = null) {}

  /** Define a variable or constant in the current scope. */
  define(name: string, value: SValue, isConst = false): void {
    this.values.set(name, value);
    if (isConst) {
      this.constants.add(name);
    } else {
      this.constants.delete(name);
    }
  }

  /** Mark an existing local variable as a constant. */
  markConst(name: string): void {
    this.constants.add(name);
  }

  /** Check whether a name is declared directly in this scope. */
  hasLocal(name: string): boolean {
    return this.values.has(name);
  }

  /** Return all names declared directly in this scope. */
  localNames(): string[] {
    return Array.from(this.values.keys());
  }

  /** Return all entries declared directly in this scope (used for module exports). */
  snapshotLocals(): Record<string, SValue> {
    const out: Record<string, SValue> = {};
    for (const [key, value] of this.values.entries()) {
      out[key] = value;
    }
    return out;
  }

  /** Check whether a variable is a constant in this scope or an enclosing scope. */
  isConst(name: string): boolean {
    if (this.values.has(name)) {
      return this.constants.has(name);
    }
    if (this.enclosing !== null) {
      return this.enclosing.isConst(name);
    }
    return false;
  }

  /** Resolve a variable by token, walking up the environment chain. */
  get(token: Token): SValue {
    const name = token.lexeme;
    if (this.values.has(name)) {
      return this.values.get(name)!;
    }
    if (this.enclosing !== null) {
      return this.enclosing.get(token);
    }
    throw new RuntimeError(`Undefined variable: ${name}`, token.line, token.column);
  }

  /** Assign to an existing variable, walking up the environment chain. */
  assign(token: Token, value: SValue): void {
    const name = token.lexeme;
    if (this.values.has(name)) {
      if (this.constants.has(name)) {
        throw new RuntimeError(
          `Cannot assign to constant variable: ${name}`,
          token.line,
          token.column
        );
      }
      this.values.set(name, value);
      return;
    }
    if (this.enclosing !== null) {
      this.enclosing.assign(token, value);
      return;
    }
    throw new RuntimeError(`Undefined variable: ${name}`, token.line, token.column);
  }

  /** Define or overwrite a variable at a specific lexical distance. */
  defineAt(distance: number, name: string, value: SValue): void {
    this.ancestor(distance).values.set(name, value);
  }

  /** Assign at a specific lexical distance, enforcing `const` immutability. */
  assignAt(distance: number, token: Token, value: SValue): void {
    const target = this.ancestor(distance);
    if (target.constants.has(token.lexeme)) {
      throw new RuntimeError(
        `Cannot assign to constant variable: ${token.lexeme}`,
        token.line,
        token.column
      );
    }
    target.values.set(token.lexeme, value);
  }

  /** Resolve at a specific lexical distance, falling back to Undefined error if missing. */
  getAt(distance: number, name: string, line = 0, column = 0): SValue {
    const target = this.ancestor(distance);
    if (target.values.has(name)) {
      return target.values.get(name)!;
    }
    throw new RuntimeError(`Undefined variable: ${name}`, line, column);
  }

  private ancestor(distance: number): Environment {
    let env: Environment = this;
    for (let i = 0; i < distance; i++) {
      env = env.enclosing!;
    }
    return env;
  }
}
