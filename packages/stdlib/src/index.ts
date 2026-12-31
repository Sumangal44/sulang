import type { SValue } from "@su-lang/runtime";
import * as path from "path";
import {
  isArray,
  isBoolean,
  isNull,
  isNumber,
  isObject,
  isString,
  makeArray,
  makeBoolean,
  makeNull,
  makeNumber,
  makeObject,
  makeString,
  type SNativeFunction
} from "@su-lang/runtime";

/* ------------------------------------------------------------------ */
// JS <-> SuLang value conversion
/* ------------------------------------------------------------------ */

function toJS(value: SValue): unknown {
  if (isNull(value)) return null;
  if (isBoolean(value)) return value.value;
  if (isNumber(value)) return value.value;
  if (isString(value)) return value.value;
  if (isArray(value)) return value.items.map(toJS);
  if (isObject(value)) {
    const result: Record<string, unknown> = {};
    for (const [key, val] of value.properties) {
      result[key] = toJS(val);
    }
    return result;
  }
  throw new Error("Cannot convert function, class or instance to JavaScript value.");
}

function fromJS(value: unknown): SValue {
  if (value === null || value === undefined) return makeNull();
  if (typeof value === "boolean") return makeBoolean(value);
  if (typeof value === "number") return makeNumber(value);
  if (typeof value === "string") return makeString(value);
  if (Array.isArray(value)) return makeArray(value.map(fromJS));
  if (typeof value === "object") {
    const entries: [string, SValue][] = [];
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      entries.push([key, fromJS(val)]);
    }
    return makeObject(entries);
  }
  throw new Error("Cannot convert JavaScript value to SuLang value.");
}

function assertArgs(args: SValue[], expected: number, name: string): void {
  if (args.length !== expected) {
    throw new Error(`${name} expects ${expected} argument(s), got ${args.length}.`);
  }
}

function asString(args: SValue[], index: number, name: string): string {
  const value = args[index];
  if (!isString(value)) {
    throw new Error(`${name} argument ${index} must be a string.`);
  }
  return value.value;
}

function asNumber(args: SValue[], index: number, name: string): number {
  const value = args[index];
  if (!isNumber(value)) {
    throw new Error(`${name} argument ${index} must be a number.`);
  }
  return value.value;
}

function asArrayValue(args: SValue[], index: number, name: string): SValue[] {
  const value = args[index];
  if (!isArray(value)) {
    throw new Error(`${name} argument ${index} must be an array.`);
  }
  return value.items;
}

function asCallable(args: SValue[], index: number, name: string): SNativeFunction {
  const value = args[index];
  if (value.type !== "native") {
    throw new Error(`${name} argument ${index} must be a native function.`);
  }
  return value;
}

/* ------------------------------------------------------------------ */
// Math module
/* ------------------------------------------------------------------ */

export const mathModule: Record<string, SNativeFunction> = {
  sqrt: {
    type: "native",
    name: "math.sqrt",
    arity: 1,
    call: (args) => makeNumber(Math.sqrt(asNumber(args, 0, "math.sqrt")))
  },
  pow: {
    type: "native",
    name: "math.pow",
    arity: 2,
    call: (args) =>
      makeNumber(Math.pow(asNumber(args, 0, "math.pow"), asNumber(args, 1, "math.pow")))
  },
  abs: {
    type: "native",
    name: "math.abs",
    arity: 1,
    call: (args) => makeNumber(Math.abs(asNumber(args, 0, "math.abs")))
  },
  floor: {
    type: "native",
    name: "math.floor",
    arity: 1,
    call: (args) => makeNumber(Math.floor(asNumber(args, 0, "math.floor")))
  },
  ceil: {
    type: "native",
    name: "math.ceil",
    arity: 1,
    call: (args) => makeNumber(Math.ceil(asNumber(args, 0, "math.ceil")))
  },
  round: {
    type: "native",
    name: "math.round",
    arity: 1,
    call: (args) => makeNumber(Math.round(asNumber(args, 0, "math.round")))
  },
  random: {
    type: "native",
    name: "math.random",
    arity: 0,
    call: () => makeNumber(Math.random())
  }
};

/* ------------------------------------------------------------------ */
// String module
/* ------------------------------------------------------------------ */

export const stringModule: Record<string, SNativeFunction> = {
  upper: {
    type: "native",
    name: "string.upper",
    arity: 1,
    call: (args) => makeString(asString(args, 0, "string.upper").toUpperCase())
  },
  lower: {
    type: "native",
    name: "string.lower",
    arity: 1,
    call: (args) => makeString(asString(args, 0, "string.lower").toLowerCase())
  },
  trim: {
    type: "native",
    name: "string.trim",
    arity: 1,
    call: (args) => makeString(asString(args, 0, "string.trim").trim())
  },
  split: {
    type: "native",
    name: "string.split",
    arity: 2,
    call: (args) => {
      const s = asString(args, 0, "string.split");
      const sep = asString(args, 1, "string.split");
      return makeArray(s.split(sep).map(makeString));
    }
  },
  replace: {
    type: "native",
    name: "string.replace",
    arity: 3,
    call: (args) => {
      const s = asString(args, 0, "string.replace");
      const search = asString(args, 1, "string.replace");
      const replace = asString(args, 2, "string.replace");
      return makeString(s.split(search).join(replace));
    }
  },
  includes: {
    type: "native",
    name: "string.includes",
    arity: 2,
    call: (args) =>
      makeBoolean(asString(args, 0, "string.includes").includes(asString(args, 1, "string.includes")))
  }
};

/* ------------------------------------------------------------------ */
// Array module
/* ------------------------------------------------------------------ */

export const arrayModule: Record<string, SNativeFunction> = {
  push: {
    type: "native",
    name: "array.push",
    arity: 2,
    call: (args) => {
      const items = asArrayValue(args, 0, "array.push");
      items.push(args[1]);
      return makeNull();
    }
  },
  pop: {
    type: "native",
    name: "array.pop",
    arity: 1,
    call: (args) => {
      const items = asArrayValue(args, 0, "array.pop");
      const item = items.pop();
      return item ?? makeNull();
    }
  },
  map: {
    type: "native",
    name: "array.map",
    arity: 2,
    call: (args) => {
      const items = asArrayValue(args, 0, "array.map");
      const fn = asCallable(args, 1, "array.map");
      return makeArray(items.map((item) => fn.call([item])));
    }
  },
  filter: {
    type: "native",
    name: "array.filter",
    arity: 2,
    call: (args) => {
      const items = asArrayValue(args, 0, "array.filter");
      const fn = asCallable(args, 1, "array.filter");
      return makeArray(items.filter((item) => isTruthy(fn.call([item]))));
    }
  },
  reduce: {
    type: "native",
    name: "array.reduce",
    arity: 3,
    call: (args) => {
      const items = asArrayValue(args, 0, "array.reduce");
      const fn = asCallable(args, 1, "array.reduce");
      let accumulator = args[2];
      for (const item of items) {
        accumulator = fn.call([accumulator, item]);
      }
      return accumulator;
    }
  },
  length: {
    type: "native",
    name: "array.length",
    arity: 1,
    call: (args) => makeNumber(asArrayValue(args, 0, "array.length").length)
  }
};

/* ------------------------------------------------------------------ */
// Object module
/* ------------------------------------------------------------------ */

export const objectModule: Record<string, SNativeFunction> = {
  length: {
    type: "native",
    name: "object.length",
    arity: 1,
    call: (args) => {
      const value = args[0];
      if (!isObject(value)) {
        throw new Error("object.length expects an object.");
      }
      return makeNumber(value.properties.size);
    }
  }
};

/* ------------------------------------------------------------------ */
// JSON module
/* ------------------------------------------------------------------ */

export const jsonModule: Record<string, SNativeFunction> = {
  parse: {
    type: "native",
    name: "json.parse",
    arity: 1,
    call: (args) => {
      const s = asString(args, 0, "json.parse");
      try {
        return fromJS(JSON.parse(s));
      } catch (error) {
        throw new Error(`json.parse: invalid JSON: ${(error as Error).message}`);
      }
    }
  },
  stringify: {
    type: "native",
    name: "json.stringify",
    arity: 1,
    call: (args) => {
      try {
        return makeString(JSON.stringify(toJS(args[0])));
      } catch (error) {
        throw new Error(`json.stringify: ${(error as Error).message}`);
      }
    }
  }
};

/* ------------------------------------------------------------------ */
// File module
/* ------------------------------------------------------------------ */

export interface FileOptions {
  rootDir: string;
  readFile: (path: string) => string;
  writeFile: (path: string, content: string) => void;
  exists: (path: string) => boolean;
}

export function createFileModule(options: FileOptions): Record<string, SNativeFunction> {
  const { rootDir, readFile, writeFile, exists } = options;
  const resolvePath = (requested: string): string => {
    const target = path.resolve(rootDir, requested);
    const root = path.resolve(rootDir);
    if (!target.startsWith(root + path.sep) && target !== root) {
      throw new Error(`file: access denied: path escapes root directory: ${requested}`);
    }
    return target;
  };

  return {
    read: {
      type: "native",
      name: "file.read",
      arity: 1,
      call: (args) => makeString(readFile(resolvePath(asString(args, 0, "file.read"))))
    },
    write: {
      type: "native",
      name: "file.write",
      arity: 2,
      call: (args) => {
        writeFile(resolvePath(asString(args, 0, "file.write")), asString(args, 1, "file.write"));
        return makeNull();
      }
    },
    exists: {
      type: "native",
      name: "file.exists",
      arity: 1,
      call: (args) => makeBoolean(exists(resolvePath(asString(args, 0, "file.exists"))))
    }
  };
}

/* ------------------------------------------------------------------ */
// Time module
/* ------------------------------------------------------------------ */

export const timeModule: Record<string, SNativeFunction> = {
  now: {
    type: "native",
    name: "time.now",
    arity: 0,
    call: () => makeNumber(Date.now())
  },
  sleep: {
    type: "native",
    name: "time.sleep",
    arity: 1,
    call: (args) => {
      const ms = asNumber(args, 0, "time.sleep");
      const start = Date.now();
      while (Date.now() - start < ms) {
        // Blocking wait; keeps the synchronous tree-walking interpreter simple.
      }
      return makeNull();
    }
  }
};

/* ------------------------------------------------------------------ */
// Module registry
/* ------------------------------------------------------------------ */

export interface StdlibOptions {
  file?: FileOptions;
}

export const defaultStdlibModules: Record<string, Record<string, SNativeFunction>> = {
  "stdlib/math": mathModule,
  "stdlib/string": stringModule,
  "stdlib/array": arrayModule,
  "stdlib/object": objectModule,
  "stdlib/json": jsonModule,
  "stdlib/time": timeModule
};

export function createResolveModule(options: StdlibOptions = {}) {
  const fileModule = options.file ? createFileModule(options.file) : {};
  const modules: Record<string, Record<string, SNativeFunction>> = {
    ...defaultStdlibModules,
    ...(Object.keys(fileModule).length ? { "stdlib/file": fileModule } : {})
  };

  return (moduleName: string): Record<string, SNativeFunction> | null => {
    return modules[moduleName] ?? null;
  };
}

function isTruthy(value: SValue): boolean {
  if (isNull(value)) return false;
  if (isBoolean(value)) return value.value;
  return true;
}
