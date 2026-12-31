import type { SValue } from "./values.ts";

/**
 * Base runtime error thrown by the SuLang interpreter.
 */

export class RuntimeError extends Error {
  readonly line: number;
  readonly column: number;

  constructor(message: string, line: number, column: number) {
    super(message);
    this.name = "RuntimeError";
    this.line = line;
    this.column = column;
  }
}

/**
 * Thrown when a `return` statement is executed. Carries the returned value.
 * Caught by the function call frame.
 */
export class ReturnError extends Error {
  readonly value: SValue | null;

  constructor(value: SValue | null) {
    super("return");
    this.name = "ReturnError";
    this.value = value;
  }
}

/**
 * Thrown when a `break` statement is executed. Caught by the nearest loop.
 */
export class BreakError extends Error {
  constructor() {
    super("break");
    this.name = "BreakError";
  }
}

/**
 * Thrown when a `continue` statement is executed. Caught by the nearest loop.
 */
export class ContinueError extends Error {
  constructor() {
    super("continue");
    this.name = "ContinueError";
  }
}
