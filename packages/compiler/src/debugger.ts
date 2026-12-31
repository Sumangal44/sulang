import type { CompiledFunction, Instruction } from "./opcodes.ts";
import { SuVM, type VMOptions } from "./vm.ts";

export interface DebugSnapshot {
  ip: number;
  line: number;
  column: number;
  opcode: string;
  frameName: string;
  frameDepth: number;
  breakpointsHit: number | null;
  done: boolean;
}

/**
 * Interactive step-by-step debugger inspecting SuLang bytecode execution.
 * Supports line breakpoints, instruction stepping, line stepping, and
 * resuming to completion or the next breakpoint.
 */
export class SuDebugger {
  private readonly fn: CompiledFunction;
  private readonly breakpoints = new Set<number>();
  private readonly trace: Instruction[] = [];
  private cursor = 0;

  constructor(fn: CompiledFunction) {
    this.fn = fn;
    for (const instr of fn.chunk.code) {
      this.trace.push(instr);
    }
  }

  setBreakpoint(line: number): void {
    this.breakpoints.add(line);
  }

  clearBreakpoint(line: number): void {
    this.breakpoints.delete(line);
  }

  listBreakpoints(): number[] {
    return Array.from(this.breakpoints).sort((a, b) => a - b);
  }

  reset(): void {
    this.cursor = 0;
  }

  snapshot(): DebugSnapshot {
    if (this.cursor >= this.trace.length) {
      return {
        ip: this.cursor,
        line: 0,
        column: 0,
        opcode: "HALT",
        frameName: this.fn.name,
        frameDepth: 0,
        breakpointsHit: null,
        done: true
      };
    }
    const instr = this.trace[this.cursor];
    return {
      ip: this.cursor,
      line: instr.line,
      column: instr.column,
      opcode: instr.op,
      frameName: this.fn.name,
      frameDepth: 1,
      breakpointsHit: this.breakpoints.has(instr.line) ? instr.line : null,
      done: false
    };
  }

  /** Advance by a single bytecode instruction. */
  step(): DebugSnapshot {
    if (this.cursor < this.trace.length) {
      this.cursor++;
    }
    return this.snapshot();
  }

  /** Advance until the next distinct source line or a breakpoint is reached. */
  stepLine(): DebugSnapshot {
    const startLine = this.snapshot().line;
    while (this.cursor < this.trace.length) {
      this.cursor++;
      const snap = this.snapshot();
      if (snap.done || snap.breakpointsHit !== null || snap.line !== startLine) {
        return snap;
      }
    }
    return this.snapshot();
  }

  /** Continue until hitting a breakpoint line or reaching the end of the chunk. */
  continue(): DebugSnapshot {
    while (this.cursor < this.trace.length) {
      this.cursor++;
      const snap = this.snapshot();
      if (snap.done || snap.breakpointsHit !== null) {
        return snap;
      }
    }
    return this.snapshot();
  }

  /** Execute the compiled program via SuVM and capture output/result. */
  run(options: VMOptions = {}) {
    return new SuVM(options).run(this.fn);
  }
}
