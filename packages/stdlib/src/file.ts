import {
  makeBoolean,
  makeNativeFunction,
  makeNull,
  makeString,
  type SNativeFunction
} from "@su-lang/runtime";
import { asString } from "./helpers.ts";

export interface FileOptions {
  /** Root directory that all file operations are confined to. */
  rootDir: string;
  readFile: (resolvedPath: string) => string;
  writeFile: (resolvedPath: string, content: string) => void;
  exists: (resolvedPath: string) => boolean;
}

/**
 * Pure-JS cross-platform path normalization (browser-safe; no `node:path`).
 * Preserves a leading `/` (Unix) or drive prefix like `C:/` (Windows).
 */
function normalizeSegments(input: string): { prefix: string; segments: string[] } {
  const slashPath = input.replace(/\\/g, "/");
  let prefix = "";
  let rest = slashPath;

  const driveMatch = /^([A-Za-z]:)(\/|$)/.exec(slashPath);
  if (driveMatch) {
    prefix = driveMatch[1].toUpperCase() + "/";
    rest = slashPath.slice(driveMatch[0].length);
  } else if (slashPath.startsWith("/")) {
    prefix = "/";
    rest = slashPath.slice(1);
  }

  const segments: string[] = [];
  for (const part of rest.split("/")) {
    if (!part || part === ".") continue;
    if (part === "..") {
      if (segments.length > 0 && segments[segments.length - 1] !== "..") {
        segments.pop();
      } else if (!prefix) {
        segments.push("..");
      }
      continue;
    }
    segments.push(part);
  }

  return { prefix, segments };
}

function isAbsolutePath(input: string): boolean {
  const slashPath = input.replace(/\\/g, "/");
  return slashPath.startsWith("/") || /^[A-Za-z]:\//.test(slashPath);
}

/**
 * Resolve `requested` within `rootDir` and throw if it contains null bytes or
 * escapes the configured sandbox root directory.
 */
export function resolveSandboxedPath(rootDir: string, requested: string): string {
  if (requested.includes("\0")) {
    throw new Error("file: access denied: path contains null byte.");
  }

  const root = normalizeSegments(rootDir);
  const combined = isAbsolutePath(requested)
    ? normalizeSegments(requested)
    : normalizeSegments(`${root.prefix}${root.segments.join("/")}/${requested}`);

  if (root.prefix !== combined.prefix) {
    throw new Error(`file: access denied: path escapes root directory: ${requested}`);
  }

  const isWithin =
    combined.segments.length >= root.segments.length &&
    root.segments.every((seg, i) => combined.segments[i] === seg);

  if (!isWithin) {
    throw new Error(`file: access denied: path escapes root directory: ${requested}`);
  }

  return `${combined.prefix}${combined.segments.join("/")}`;
}

export function createFileModule(options: FileOptions): Record<string, SNativeFunction> {
  const { rootDir, readFile, writeFile, exists } = options;

  return {
    read: makeNativeFunction("file.read", 1, (args) =>
      makeString(readFile(resolveSandboxedPath(rootDir, asString(args, 0, "file.read"))))
    ),
    write: makeNativeFunction("file.write", 2, (args) => {
      const target = resolveSandboxedPath(rootDir, asString(args, 0, "file.write"));
      writeFile(target, asString(args, 1, "file.write"));
      return makeNull();
    }),
    exists: makeNativeFunction("file.exists", 1, (args) =>
      makeBoolean(exists(resolveSandboxedPath(rootDir, asString(args, 0, "file.exists"))))
    )
  };
}
