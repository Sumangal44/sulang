import type { ModuleResolver, SNativeFunction } from "@su-lang/runtime";
import { createConsoleModule, type ConsoleOptions } from "./console.ts";
import { mathModule } from "./math.ts";
import { stringModule } from "./string.ts";
import { arrayModule } from "./array.ts";
import { objectModule } from "./object.ts";
import { jsonModule } from "./json.ts";
import { createFileModule, resolveSandboxedPath, type FileOptions } from "./file.ts";
import { createTimeModule, timeModule, type TimeOptions } from "./time.ts";

export { createConsoleModule, type ConsoleOptions };
export { mathModule };
export { stringModule };
export { arrayModule };
export { objectModule };
export { jsonModule };
export { createFileModule, resolveSandboxedPath, type FileOptions };
export { createTimeModule, timeModule, type TimeOptions };

export interface StdlibOptions {
  /** Explicit console I/O hooks used by `stdlib/console`. */
  console?: ConsoleOptions;
  /** Explicit filesystem permission config. `stdlib/file` is disabled when omitted. */
  file?: FileOptions;
  /** Optional time module configuration (e.g. disabling sleep in browsers). */
  time?: TimeOptions;
  /** Optional custom/fallback resolver for non-stdlib modules (e.g. local `.su` files). */
  fallbackResolver?: ModuleResolver;
}

export const defaultStdlibModules: Record<string, Record<string, SNativeFunction>> = {
  "stdlib/math": mathModule,
  "stdlib/string": stringModule,
  "stdlib/array": arrayModule,
  "stdlib/object": objectModule,
  "stdlib/json": jsonModule,
  "stdlib/time": timeModule
};

/**
 * Create a module resolver exposing SuLang's standard library modules.
 *
 * Filesystem access (`stdlib/file`) is NOT granted by default — callers must
 * pass explicit `options.file` hooks confined to a sandboxed `rootDir`.
 */
export function createResolveModule(options: StdlibOptions = {}): ModuleResolver {
  const modules: Record<string, Record<string, SNativeFunction>> = {
    ...defaultStdlibModules,
    "stdlib/console": createConsoleModule(options.console),
    "stdlib/time": options.time ? createTimeModule(options.time) : timeModule,
    ...(options.file ? { "stdlib/file": createFileModule(options.file) } : {})
  };

  return (moduleName: string, importerDir: string | null) => {
    if (Object.prototype.hasOwnProperty.call(modules, moduleName)) {
      return modules[moduleName];
    }
    if (options.fallbackResolver) {
      return options.fallbackResolver(moduleName, importerDir);
    }
    return null;
  };
}
