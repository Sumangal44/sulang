import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";

export interface SuPackageManifest {
  name: string;
  version: string;
  main: string;
  description?: string;
  license?: string;
  dependencies: Record<string, string>;
}

export interface SuRegistryIndex {
  packages: Record<
    string,
    {
      latest: string;
      versions: Record<string, { file: string; sha256: string; main: string }>;
    }
  >;
}

function sha256(content: string): string {
  return crypto.createHash("sha256").update(content, "utf8").digest("hex");
}

function assertSafePackageName(name: string): void {
  if (!/^[a-z0-9][a-z0-9._-]{0,63}$/.test(name)) {
    throw new Error(`Invalid SuLang package name '${name}'. Use lowercase letters, numbers, '-', '_', or '.'.`);
  }
}

export function initPackage(dir: string, name: string, version = "0.1.0"): SuPackageManifest {
  assertSafePackageName(name);
  const manifest: SuPackageManifest = {
    name,
    version,
    main: "index.su",
    description: "",
    license: "MIT",
    dependencies: {}
  };
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, "su.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");
  const entry = path.join(dir, manifest.main);
  if (!fs.existsSync(entry)) {
    fs.writeFileSync(entry, `fun hello() {\n    return "Hello from ${name}!"\n}\n`, "utf8");
  }
  return manifest;
}

export function readManifest(dir: string): SuPackageManifest {
  const manifestPath = path.join(dir, "su.json");
  if (!fs.existsSync(manifestPath)) {
    throw new Error(`Missing su.json in ${dir}. Run 'su pkg init' first.`);
  }
  return JSON.parse(fs.readFileSync(manifestPath, "utf8")) as SuPackageManifest;
}

function readRegistryIndex(registryDir: string): SuRegistryIndex {
  const indexPath = path.join(registryDir, "index.json");
  if (!fs.existsSync(indexPath)) return { packages: {} };
  return JSON.parse(fs.readFileSync(indexPath, "utf8")) as SuRegistryIndex;
}

/**
 * Publish a local SuLang package into a file-backed registry directory with
 * SHA-256 integrity verification (self-hostable local registry format).
 */
export function publishToRegistry(
  pkgDir: string,
  registryDir: string
): { name: string; version: string; sha256: string } {
  const manifest = readManifest(pkgDir);
  assertSafePackageName(manifest.name);
  const entryPath = path.join(pkgDir, manifest.main);
  if (!fs.existsSync(entryPath)) {
    throw new Error(`Package entry file not found: ${manifest.main}`);
  }
  const source = fs.readFileSync(entryPath, "utf8");
  const hash = sha256(source);

  const targetDir = path.join(registryDir, "packages", manifest.name, manifest.version);
  fs.mkdirSync(targetDir, { recursive: true });
  const targetFile = path.join(targetDir, manifest.main);
  fs.writeFileSync(targetFile, source, "utf8");

  const index = readRegistryIndex(registryDir);
  const entry = index.packages[manifest.name] ?? { latest: manifest.version, versions: {} };
  entry.latest = manifest.version;
  entry.versions[manifest.version] = {
    file: path.relative(registryDir, targetFile).replace(/\\/g, "/"),
    sha256: hash,
    main: manifest.main
  };
  index.packages[manifest.name] = entry;

  fs.mkdirSync(registryDir, { recursive: true });
  fs.writeFileSync(path.join(registryDir, "index.json"), JSON.stringify(index, null, 2) + "\n", "utf8");

  return { name: manifest.name, version: manifest.version, sha256: hash };
}

/**
 * Install a package from a local file-backed registry into `su_modules/<name>/`,
 * verifying SHA-256 integrity and updating `su.json` dependencies.
 */
export function installFromRegistry(
  projectDir: string,
  registryDir: string,
  name: string,
  requestedVersion?: string
): { name: string; version: string; path: string } {
  assertSafePackageName(name);
  const index = readRegistryIndex(registryDir);
  const pkg = index.packages[name];
  if (!pkg) {
    throw new Error(`Package '${name}' not found in registry at ${registryDir}.`);
  }
  const version = requestedVersion ?? pkg.latest;
  const meta = pkg.versions[version];
  if (!meta) {
    throw new Error(`Version '${version}' of '${name}' not found in registry.`);
  }

  const srcFile = path.join(registryDir, meta.file);
  const content = fs.readFileSync(srcFile, "utf8");
  const actualHash = sha256(content);
  if (actualHash !== meta.sha256) {
    throw new Error(`Integrity check failed for ${name}@${version} (SHA-256 mismatch).`);
  }

  const destDir = path.join(projectDir, "su_modules", name);
  fs.mkdirSync(destDir, { recursive: true });
  const destFile = path.join(destDir, meta.main);
  fs.writeFileSync(destFile, content, "utf8");

  const manifest = readManifest(projectDir);
  manifest.dependencies[name] = version;
  fs.writeFileSync(path.join(projectDir, "su.json"), JSON.stringify(manifest, null, 2) + "\n", "utf8");

  return { name, version, path: destFile };
}

export function listRegistryPackages(registryDir: string): string[] {
  const index = readRegistryIndex(registryDir);
  return Object.entries(index.packages).map(([name, info]) => `${name}@${info.latest}`);
}
