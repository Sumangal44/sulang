import { spawnSync } from "child_process";
import { detectPackageManager } from "./detect-package-manager.ts";
import { validateLockfile } from "./validate-lockfile.ts";

/**
 * Release orchestration helper for SuLang.
 *
 * Always validates the canonical lockfile, runs typecheck, tests, and build
 * before publishing. Defaults to safety: requires explicit `--publish` flag
 * (never publishes accidentally).
 */
function runStep(cmd: string, args: string[], dryRun: boolean): void {
  console.log(`> ${cmd} ${args.join(" ")}`);
  if (dryRun) return;
  const result = spawnSync(cmd, args, { stdio: "inherit" });
  if (result.status !== 0) {
    process.exit(result.status ?? 1);
  }
}

function main(): void {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const shouldPublish = args.includes("--publish");
  const pmIdx = args.indexOf("--pm");
  const pmOverride = pmIdx >= 0 ? args[pmIdx + 1] : undefined;

  const lockCheck = validateLockfile();
  if (!lockCheck.ok) {
    for (const err of lockCheck.errors) {
      console.error(`[lockfile error] ${err}`);
    }
    process.exit(1);
  }

  const { manager, details } = detectPackageManager({ override: pmOverride });
  console.log(`Using package manager: ${manager} (${details})`);

  const runScript = (script: string) =>
    manager === "npm" || manager === "bun" ? ["run", script] : [script];

  runStep(manager, runScript("typecheck"), dryRun);
  runStep(manager, runScript("test"), dryRun);
  runStep(manager, runScript("build"), dryRun);

  if (!shouldPublish) {
    console.log(
      "Verification complete. Re-run with --publish (and authorized registry credentials) to publish packages."
    );
    return;
  }

  if (dryRun) {
    console.log("Dry run: skipping actual changeset publish and git tag push.");
    return;
  }

  if (!process.env.NPM_TOKEN && !process.env.NODE_AUTH_TOKEN) {
    console.error(
      "[error] Refusing to publish without NPM_TOKEN or NODE_AUTH_TOKEN configured."
    );
    process.exit(1);
  }

  runStep(manager, runScript("release:publish"), false);
}

main();
