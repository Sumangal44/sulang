import { spawnSync } from "child_process";
import { detectPackageManager } from "./detect-package-manager.ts";
import { readPendingChangesets } from "./generate-changelog.ts";

/**
 * Version packages using Changesets via the detected package manager.
 * Supports `--dry-run` and `--pre <tag>` (alpha, beta, rc).
 */
function main(): void {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const preIdx = args.indexOf("--pre");
  const preTag = preIdx >= 0 ? args[preIdx + 1] : undefined;

  const pmIdx = args.indexOf("--pm");
  const pmOverride = pmIdx >= 0 ? args[pmIdx + 1] : undefined;

  const { manager } = detectPackageManager({ override: pmOverride });
  const pending = readPendingChangesets();

  if (pending.length === 0) {
    console.log("No pending changesets found. Run `changeset add` first.");
    return;
  }

  const execPrefix = manager === "npm" ? ["exec", "--"] : manager === "bun" ? ["x"] : ["exec"];

  if (preTag) {
    const allowed = new Set(["alpha", "beta", "rc"]);
    if (!allowed.has(preTag)) {
      console.error(`[error] Invalid prerelease tag '${preTag}'. Use alpha, beta, or rc.`);
      process.exit(1);
    }
    const cmdArgs = [...execPrefix, "changeset", "pre", "enter", preTag];
    console.log(`> ${manager} ${cmdArgs.join(" ")}`);
    if (!dryRun) {
      const res = spawnSync(manager, cmdArgs, { stdio: "inherit" });
      if (res.status !== 0) process.exit(res.status ?? 1);
    }
  }

  const versionArgs = [...execPrefix, "changeset", "version"];
  console.log(`> ${manager} ${versionArgs.join(" ")}`);
  if (!dryRun) {
    const res = spawnSync(manager, versionArgs, { stdio: "inherit" });
    if (res.status !== 0) process.exit(res.status ?? 1);
  } else {
    console.log(`Dry run complete (${pending.length} pending changeset(s) detected).`);
  }
}

main();
