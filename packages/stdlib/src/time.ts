import { makeNativeFunction, makeNull, makeNumber, type SNativeFunction } from "@su-lang/runtime";
import { asNumber } from "./helpers.ts";

export interface TimeOptions {
  /** Maximum sleep duration in milliseconds (default: 60000). Set to 0 to disallow blocking sleep. */
  maxSleepMs?: number;
}

export function createTimeModule(options: TimeOptions = {}): Record<string, SNativeFunction> {
  const maxSleepMs = options.maxSleepMs ?? 60_000;

  return {
    now: makeNativeFunction("time.now", 0, () => makeNumber(Date.now())),
    sleep: makeNativeFunction("time.sleep", 1, (args) => {
      const ms = asNumber(args, 0, "time.sleep");
      if (!Number.isFinite(ms) || ms < 0) {
        throw new Error("time.sleep expects a non-negative finite number of milliseconds.");
      }
      if (maxSleepMs <= 0) {
        throw new Error("time.sleep is disabled in this environment.");
      }
      if (ms > maxSleepMs) {
        throw new Error(`time.sleep duration (${ms}ms) exceeds limit (${maxSleepMs}ms).`);
      }
      const start = Date.now();
      while (Date.now() - start < ms) {
        // Synchronous busy wait matching the synchronous tree-walking interpreter.
      }
      return makeNull();
    })
  };
}

export const timeModule: Record<string, SNativeFunction> = createTimeModule();
