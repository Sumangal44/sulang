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

  /** Define a new variable in the current scope. */
  define(name: string, value: SValue): void {
    this.values.set(name, value);
  }

  /** Mark a variable as a constant (cannot be reassigned). */
  markConst(name: string): void {
    this.constants.add(name);
  }

  /** Check whether a variable is a constant. */
  isConst(name: string): boolean {
    return this.constants.has(name);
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
    throw new RuntimeError(
      `Undefined variable: ${name}`,
      token.line,
      token.column
    );
  }

  /** Assign to an existing variable, walking up the environment chain. */
  assign(token: Token, value: SValue): void {
    const name = token.lexeme;
    if (this.values.has(name)) {
      this.values.set(name, value);
      return;
    }
    if (this.enclosing !== null) {
      this.enclosing.assign(token, value);
      return;
    }
    throw new RuntimeError(
      `Undefined variable: ${name}`,
      token.line,
      token.column
    );
  }

  /** Define or shadow a variable at a specific distance (resolver-optimized). */
  defineAt(distance: number, name: string, value: SValue): void {
    this.ancestor(distance).values.set(name, value);
  }

  /** Assign at a specific distance. */
  assignAt(distance: number, token: Token, value: SValue): void {
    this.ancestor(distance).values.set(token.lexeme, value);
  }

  /** Resolve at a specific distance. */
  getAt(distance: number, name: string): SValue {
    return this.ancestor(distance).values.get(name)!;
  }

  private ancestor(distance: number): Environment {
    let env: Environment = this;
    for (let i = 0; i < distance; i++) {
      env = env.enclosing!;
    }
    return env;
  }
}
