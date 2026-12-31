import * as fs from "fs";
import * as path from "path";
import { spawnSync } from "child_process";

export type PackageManager = "pnpm" | "npm" | "yarn" | "bun";

const SUPPORTED: readonly PackageManager[] = ["pnpm", "npm", "yarn", "bun"];

const LOCKFILE_MAP: Record<string, PackageManager> = {
  "pnpm-lock.yaml": "pnpm",
  "package-lock.json": "npm",
  "yarn.lock": "yarn",
  "bun.lock": "bun",
  "bun.lockb": "bun"
};

export interface DetectionResult {
  manager: PackageManager;
  source: "override" | "packageManager" | "lockfile" | "installed" | "default";
  details: string;
}

export interface DetectOptions {
  cwd?: string;
  override?: string;
  isInstalled?: (manager: PackageManager) => boolean;
}

function defaultIsInstalled(manager: PackageManager): boolean {
  const result = spawnSync(manager, ["--version"], { stdio: "ignore" });
  return result.status === 0;
}

function isSupported(name: string): name is PackageManager {
  return (SUPPORTED as readonly string[]).includes(name);
}

/**
 * Detect the package manager using the SuLang precedence order:
 * 1. Explicit override (`--pm` flag or `SU_PACKAGE_MANAGER` env var).
 * 2. `package.json` `packageManager` field.
 * 3. Lockfile detection (throws if multiple distinct lockfiles conflict).
 * 4. Installed package manager on PATH.
 *
 * Returns a structured DetectionResult or throws on conflicting lockfiles / invalid override.
 */
export function detectPackageManager(options: DetectOptions = {}): DetectionResult {
  const cwd = path.resolve(options.cwd ?? process.cwd());
  const rawOverride = options.override ?? process.env.SU_PACKAGE_MANAGER;

  if (rawOverride) {
    const normalized = rawOverride.trim().toLowerCase();
    if (!isSupported(normalized)) {
      throw new Error(
        `Unsupported package manager override '${rawOverride}'. Expected one of: ${SUPPORTED.join(", ")}.`
      );
    }
    return {
      manager: normalized,
      source: "override",
      details: `Explicit override: ${normalized}`
    };
  }

  // Check conflicting lockfiles even before choosing packageManager? Actually follow spec:
  // report conflicting lockfiles clearly rather than silently ignoring them.
  const foundLockfiles = Object.keys(LOCKFILE_MAP).filter((name) =>
    fs.existsSync(path.join(cwd, name))
  );
  const distinctManagers = new Set(foundLockfiles.map((name) => LOCKFILE_MAP[name]));
  if (distinctManagers.size > 1) {
    throw new Error(
      `Conflicting lockfiles detected in ${cwd}: ${foundLockfiles.join(", ")}. ` +
        `Keep one canonical lockfile (pnpm-lock.yaml) or pass an explicit override (--pm <manager>).`
    );
  }

  const pkgPath = path.join(cwd, "package.json");
  if (fs.existsSync(pkgPath)) {
    const pkg = JSON.parse(fs.readFileSync(pkgPath, "utf8")) as { packageManager?: string };
    if (typeof pkg.packageManager === "string") {
      const name = pkg.packageManager.split("@")[0].trim().toLowerCase();
      if (isSupported(name)) {
        return {
          manager: name,
          source: "packageManager",
          details: `Detected from package.json packageManager field (${pkg.packageManager})`
        };
      }
    }
  }

  if (foundLockfiles.length === 1 || distinctManagers.size === 1) {
    const manager = LOCKFILE_MAP[foundLockfiles[0]];
    return {
      manager,
      source: "lockfile",
      details: `Detected from lockfile (${foundLockfiles.join(", ")})`
    };
  }

  const isInstalled = options.isInstalled ?? defaultIsInstalled;
  for (const candidate of SUPPORTED) {
    if (isInstalled(candidate)) {
      return {
        manager: candidate,
        source: "installed",
        details: `Detected installed binary: ${candidate}`
      };
    }
  }

  return {
    manager: "pnpm",
    source: "default",
    details: "Defaulted to repository canonical package manager (pnpm)"
  };
}

if (typeof process !== "undefined" && process.argv[1]?.endsWith("detect-package-manager.ts")) {
  const pmIdx = process.argv.indexOf("--pm");
  const override = pmIdx >= 0 ? process.argv[pmIdx + 1] : undefined;
  try {
    const result = detectPackageManager({ override });
    if (process.argv.includes("--json")) {
      console.log(JSON.stringify(result, null, 2));
    } else {
      console.log(result.manager);
    }
  } catch (error) {
    console.error(`[error] ${(error as Error).message}`);
    process.exit(1);
  }
}
