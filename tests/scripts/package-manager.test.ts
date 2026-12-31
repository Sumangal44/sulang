import { describe, expect, it } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";
import { detectPackageManager } from "../../scripts/detect-package-manager.ts";
import { validateLockfile } from "../../scripts/validate-lockfile.ts";
import { previewChangelogFromChangesets, readPendingChangesets } from "../../scripts/generate-changelog.ts";

describe("Package manager and release tooling scripts", () => {
  it("validates canonical lockfile presence and rejects competing lockfiles", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "su-lock-"));
    try {
      expect(validateLockfile(tmp).ok).toBe(false);
      fs.writeFileSync(path.join(tmp, "pnpm-lock.yaml"), "lockfileVersion: '9.0'\n");
      expect(validateLockfile(tmp).ok).toBe(true);

      fs.writeFileSync(path.join(tmp, "package-lock.json"), "{}");
      const conflict = validateLockfile(tmp);
      expect(conflict.ok).toBe(false);
      expect(conflict.competingFound).toContain("package-lock.json");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("detects package manager using override, conflict check, packageManager field, and lockfile", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "su-pm-"));
    try {
      expect(detectPackageManager({ cwd: tmp, override: "bun" }).manager).toBe("bun");
      expect(() => detectPackageManager({ cwd: tmp, override: "pip" })).toThrow(/Unsupported/);

      fs.writeFileSync(path.join(tmp, "package.json"), JSON.stringify({ packageManager: "pnpm@12.15.0" }));
      expect(detectPackageManager({ cwd: tmp }).manager).toBe("pnpm");

      fs.writeFileSync(path.join(tmp, "pnpm-lock.yaml"), "");
      fs.writeFileSync(path.join(tmp, "yarn.lock"), "");
      expect(() => detectPackageManager({ cwd: tmp })).toThrow(/Conflicting lockfiles/);
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("parses pending changesets without inventing history", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "su-cs-"));
    try {
      expect(readPendingChangesets(tmp)).toEqual([]);
      expect(previewChangelogFromChangesets(tmp)).toContain("No pending changesets");

      fs.mkdirSync(path.join(tmp, ".changeset"));
      fs.writeFileSync(
        path.join(tmp, ".changeset", "test-change.md"),
        '---\n"@su-lang/runtime": minor\n---\n\nAdd try/catch support.\n'
      );
      const preview = previewChangelogFromChangesets(tmp);
      expect(preview).toContain("@su-lang/runtime");
      expect(preview).toContain("Add try/catch support.");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("runs repo validate-lockfile cleanly", () => {
    const res = spawnSync(process.execPath, ["--experimental-strip-types", "scripts/validate-lockfile.ts"], {
      encoding: "utf8"
    });
    expect(res.status).toBe(0);
    expect(res.stdout).toContain("Lockfile check passed");
  });
});
