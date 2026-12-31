import { RuntimeError } from "./runtime-error.ts";
import type { SValue } from "./values.ts";

/**
 * Callback that resolves a module specifier relative to the importing directory.
 * Returns a map of exported names to SuLang values, or `null` if not found.
 */
export type ModuleResolver = (
  moduleName: string,
  importerDir: string | null
) => Record<string, SValue> | null;

/**
 * Browser-safe module loader that caches resolved modules and prevents
 * circular-import infinite recursion.
 */
export class ModuleLoader {
  private cache = new Map<string, Record<string, SValue>>();
  private loading = new Set<string>();

  constructor(private readonly resolver?: ModuleResolver) {}

  resolve(
    moduleName: string,
    importerDir: string | null,
    location: { line: number; column: number }
  ): Record<string, SValue> {
    if (!moduleName || moduleName.trim() === "") {
      throw new RuntimeError("Module path cannot be empty.", location.line, location.column);
    }

    const cacheKey = `${importerDir ?? ""}\0${moduleName}`;
    if (this.cache.has(cacheKey)) {
      return this.cache.get(cacheKey)!;
    }

    if (this.loading.has(cacheKey)) {
      throw new RuntimeError(
        `Circular module import detected: ${moduleName}`,
        location.line,
        location.column
      );
    }

    if (!this.resolver) {
      throw new RuntimeError(
        `Cannot resolve module: ${moduleName}`,
        location.line,
        location.column
      );
    }

    this.loading.add(cacheKey);
    try {
      const exports = this.resolver(moduleName, importerDir);
      if (exports === null) {
        throw new RuntimeError(
          `Cannot resolve module: ${moduleName}`,
          location.line,
          location.column
        );
      }
      this.cache.set(cacheKey, exports);
      return exports;
    } catch (error) {
      if (error instanceof RuntimeError) {
        throw error;
      }
      throw new RuntimeError(
        error instanceof Error ? error.message : String(error),
        location.line,
        location.column
      );
    } finally {
      this.loading.delete(cacheKey);
    }
  }

  clearCache(): void {
    this.cache.clear();
  }
}
