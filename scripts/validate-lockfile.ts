import * as fs from "fs";
import * as path from "path";

export const CANONICAL_LOCKFILE = "pnpm-lock.yaml";
export const COMPETING_LOCKFILES = [
  "package-lock.json",
  "npm-shrinkwrap.json",
  "yarn.lock",
  "bun.lock",
  "bun.lockb"
] as const;

export interface LockfileValidationResult {
  ok: boolean;
  canonicalPresent: boolean;
  competingFound: string[];
  errors: string[];
}

/**
 * Validate that the repository maintains a single canonical lockfile
 * (`pnpm-lock.yaml`) with no competing lockfiles committed alongside it.
 */
export function validateLockfile(cwd: string = process.cwd()): LockfileValidationResult {
  const resolved = path.resolve(cwd);
  const canonicalPresent = fs.existsSync(path.join(resolved, CANONICAL_LOCKFILE));
  const competingFound = COMPETING_LOCKFILES.filter((file) =>
    fs.existsSync(path.join(resolved, file))
  );

  const errors: string[] = [];
  if (!canonicalPresent) {
    errors.push(
      `Missing canonical lockfile '${CANONICAL_LOCKFILE}' in ${resolved}.`
    );
  }
  if (competingFound.length > 0) {
    errors.push(
      `Competing lockfile(s) detected: ${competingFound.join(", ")}. ` +
        `Remove them so '${CANONICAL_LOCKFILE}' remains the single canonical lockfile.`
    );
  }

  return {
    ok: errors.length === 0,
    canonicalPresent,
    competingFound: [...competingFound],
    errors
  };
}

if (typeof process !== "undefined" && process.argv[1]?.endsWith("validate-lockfile.ts")) {
  const result = validateLockfile();
  if (!result.ok) {
    for (const err of result.errors) {
      console.error(`[lockfile error] ${err}`);
    }
    process.exit(1);
  }
  console.log(`Lockfile check passed: only ${CANONICAL_LOCKFILE} is present.`);
}
