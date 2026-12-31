import * as http from "http";
import * as fs from "fs";
import * as path from "path";
import * as crypto from "crypto";
import type { SuRegistryIndex } from "./pkg.ts";

export interface RegistryServerOptions {
  registryDir: string;
  /** Optional Bearer token required for PUT publish requests. */
  authToken?: string;
  host?: string;
  port?: number;
}

const MAX_UPLOAD_BYTES = 1_048_576; // 1 MiB safety limit

function readIndex(registryDir: string): SuRegistryIndex {
  const indexPath = path.join(registryDir, "index.json");
  if (!fs.existsSync(indexPath)) return { packages: {} };
  return JSON.parse(fs.readFileSync(indexPath, "utf8")) as SuRegistryIndex;
}

function writeIndex(registryDir: string, index: SuRegistryIndex): void {
  fs.mkdirSync(registryDir, { recursive: true });
  fs.writeFileSync(path.join(registryDir, "index.json"), JSON.stringify(index, null, 2) + "\n", "utf8");
}

function isSafeSegment(value: string): boolean {
  return /^[a-z0-9][a-z0-9._-]{0,63}$/.test(value);
}

function sendJson(res: http.ServerResponse, status: number, body: unknown): void {
  const text = JSON.stringify(body, null, 2);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(text, "utf8")
  });
  res.end(text);
}

function readBody(req: http.IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks: Buffer[] = [];
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_UPLOAD_BYTES) {
        reject(new Error("Payload exceeds 1 MiB limit."));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

/**
 * Self-hostable HTTP package registry server for SuLang (`su registry serve`).
 *
 * Endpoints:
 * - `GET  /health`                   — health check
 * - `GET  /packages`                 — list all published packages
 * - `GET  /packages/:name`           — package metadata and versions
 * - `GET  /packages/:name/:version`  — download source with X-SuLang-SHA256 header
 * - `PUT  /packages/:name/:version`  — publish package source (Bearer auth when configured)
 */
function safeDecode(segment: string): string | null {
  try {
    return decodeURIComponent(segment);
  } catch {
    return null;
  }
}

export function createRegistryServer(options: RegistryServerOptions): http.Server {
  const registryDir = path.resolve(options.registryDir);
  const authToken = options.authToken;

  return http.createServer(async (req, res) => {
    try {
      const method = req.method ?? "GET";
      const url = new URL(req.url ?? "/", "http://localhost");
      const pathname = url.pathname;

      if (method === "GET" && pathname === "/health") {
        sendJson(res, 200, { ok: true, service: "sulang-registry", version: "0.1.0" });
        return;
      }

      if (method === "GET" && pathname === "/packages") {
        const index = readIndex(registryDir);
        sendJson(res, 200, {
          packages: Object.entries(index.packages).map(([name, info]) => ({
            name,
            latest: info.latest,
            versions: Object.keys(info.versions)
          }))
        });
        return;
      }

      const parts = pathname.split("/").filter(Boolean);
      if (parts[0] === "packages" && parts.length === 2 && method === "GET") {
        const name = safeDecode(parts[1]);
        if (!name || !isSafeSegment(name)) {
          sendJson(res, 400, { error: "Invalid package name." });
          return;
        }
        const pkg = readIndex(registryDir).packages[name];
        if (!pkg) {
          sendJson(res, 404, { error: `Package '${name}' not found.` });
          return;
        }
        sendJson(res, 200, { name, ...pkg });
        return;
      }

      if (parts[0] === "packages" && parts.length === 3) {
        const name = safeDecode(parts[1]);
        const version = safeDecode(parts[2]);
        if (!name || !version || !isSafeSegment(name) || !isSafeSegment(version)) {
          sendJson(res, 400, { error: "Invalid package name or version." });
          return;
        }

        if (method === "GET") {
          const meta = readIndex(registryDir).packages[name]?.versions[version];
          if (!meta) {
            sendJson(res, 404, { error: `Package '${name}@${version}' not found.` });
            return;
          }
          const filePath = path.resolve(registryDir, meta.file);
          if (!filePath.startsWith(registryDir + path.sep)) {
            sendJson(res, 400, { error: "Invalid package artifact path." });
            return;
          }
          if (!fs.existsSync(filePath)) {
            sendJson(res, 404, { error: "Package artifact missing on server." });
            return;
          }
          const content = fs.readFileSync(filePath, "utf8");
          res.writeHead(200, {
            "Content-Type": "text/plain; charset=utf-8",
            "X-SuLang-SHA256": meta.sha256,
            "X-SuLang-Main": meta.main
          });
          res.end(content);
          return;
        }

        if (method === "PUT") {
          if (authToken) {
            const authHeader = req.headers.authorization ?? "";
            const expected = `Bearer ${authToken}`;
            const a = Buffer.from(authHeader);
            const b = Buffer.from(expected);
            if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) {
              sendJson(res, 401, { error: "Unauthorized: missing or invalid Bearer token." });
              return;
            }
          }
          try {
            const body = await readBody(req);
            const sha256 = crypto.createHash("sha256").update(body, "utf8").digest("hex");
            const mainHeader = String(req.headers["x-sulang-main"] ?? "index.su");
            const main = isSafeSegment(mainHeader) ? mainHeader : "index.su";
            const targetDir = path.join(registryDir, "packages", name, version);
            fs.mkdirSync(targetDir, { recursive: true });
            const targetFile = path.join(targetDir, main);
            fs.writeFileSync(targetFile, body, "utf8");

            const index = readIndex(registryDir);
            const entry = index.packages[name] ?? { latest: version, versions: {} };
            entry.latest = version;
            entry.versions[version] = {
              file: path.relative(registryDir, targetFile).replace(/\\/g, "/"),
              sha256,
              main
            };
            index.packages[name] = entry;
            writeIndex(registryDir, index);

            sendJson(res, 201, { ok: true, name, version, sha256 });
          } catch (err) {
            sendJson(res, 400, { error: (err as Error).message });
          }
          return;
        }
      }

      sendJson(res, 404, { error: "Not found." });
    } catch (err) {
      if (!res.headersSent) {
        sendJson(res, 500, { error: (err as Error).message || "Internal server error." });
      } else {
        res.end();
      }
    }
  });
}

export function startRegistryServer(
  options: RegistryServerOptions
): Promise<{ server: http.Server; url: string; port: number }> {
  const host = options.host ?? "127.0.0.1";
  const port = options.port ?? 4873;
  const server = createRegistryServer(options);
  return new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, host, () => {
      const addr = server.address();
      const actualPort = typeof addr === "object" && addr ? addr.port : port;
      resolve({ server, port: actualPort, url: `http://${host}:${actualPort}` });
    });
  });
}
