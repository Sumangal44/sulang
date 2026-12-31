import * as fs from "fs";
import * as path from "path";

export interface ChangesetEntry {
  file: string;
  packages: { name: string; bump: "major" | "minor" | "patch" }[];
  summary: string;
}

/**
 * Parse pending `.changeset/*.md` files (excluding README.md) without
 * fabricating any release history.
 */
export function readPendingChangesets(cwd: string = process.cwd()): ChangesetEntry[] {
  const dir = path.join(path.resolve(cwd), ".changeset");
  if (!fs.existsSync(dir)) return [];

  const files = fs
    .readdirSync(dir)
    .filter((file) => file.endsWith(".md") && file.toLowerCase() !== "readme.md")
    .sort();

  const entries: ChangesetEntry[] = [];
  for (const file of files) {
    const raw = fs.readFileSync(path.join(dir, file), "utf8");
    const match = /^---\r?\n([\s\S]*?)\r?\n---\r?\n?([\s\S]*)$/.exec(raw);
    if (!match) continue;

    const frontmatter = match[1];
    const summary = match[2].trim();
    const packages: ChangesetEntry["packages"] = [];

    for (const line of frontmatter.split(/\r?\n/)) {
      const entryMatch = /^["']?([^"':]+)["']?\s*:\s*(major|minor|patch)\s*$/.exec(line.trim());
      if (entryMatch) {
        packages.push({
          name: entryMatch[1].trim(),
          bump: entryMatch[2] as "major" | "minor" | "patch"
        });
      }
    }

    entries.push({ file, packages, summary });
  }

  return entries;
}

export function previewChangelogFromChangesets(cwd: string = process.cwd()): string {
  const entries = readPendingChangesets(cwd);
  if (entries.length === 0) {
    return "No pending changesets found in .changeset/. Nothing to release.";
  }

  const sections = {
    major: [] as string[],
    minor: [] as string[],
    patch: [] as string[]
  };

  for (const entry of entries) {
    const highest = entry.packages.some((p) => p.bump === "major")
      ? "major"
      : entry.packages.some((p) => p.bump === "minor")
        ? "minor"
        : "patch";
    const pkgs = entry.packages.map((p) => p.name).join(", ");
    const line = pkgs ? `- (${pkgs}) ${entry.summary}` : `- ${entry.summary}`;
    sections[highest].push(line);
  }

  const out: string[] = ["## Pending Changes (from .changeset/)"];
  if (sections.major.length > 0) {
    out.push("", "### Breaking Changes", ...sections.major);
  }
  if (sections.minor.length > 0) {
    out.push("", "### Added / Changed", ...sections.minor);
  }
  if (sections.patch.length > 0) {
    out.push("", "### Fixed / Patched", ...sections.patch);
  }
  return out.join("\n");
}

if (typeof process !== "undefined" && process.argv[1]?.endsWith("generate-changelog.ts")) {
  console.log(previewChangelogFromChangesets());
}
