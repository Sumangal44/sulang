/**
 * Safe URL-hash encoding/decoding for shareable SuLang playground snippets.
 * Enforces an explicit size cap so shared URLs remain bounded and safe.
 */

export const MAX_SNIPPET_BYTES = 16_384;

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  const base64 =
    typeof btoa === "function"
      ? btoa(binary)
      : Buffer.from(bytes).toString("base64");
  return base64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(encoded: string): Uint8Array {
  const padded = encoded.replace(/-/g, "+").replace(/_/g, "/");
  const mod = padded.length % 4;
  const base64 = mod ? padded + "=".repeat(4 - mod) : padded;
  if (typeof atob === "function") {
    const binary = atob(base64);
    const out = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      out[i] = binary.charCodeAt(i);
    }
    return out;
  }
  return new Uint8Array(Buffer.from(base64, "base64"));
}

export function encodeSnippet(code: string): { ok: true; encoded: string } | { ok: false; error: string } {
  const bytes = new TextEncoder().encode(code);
  if (bytes.length > MAX_SNIPPET_BYTES) {
    return {
      ok: false,
      error: `Snippet exceeds the maximum shareable size (${MAX_SNIPPET_BYTES} bytes).`
    };
  }
  return { ok: true, encoded: toBase64Url(bytes) };
}

export function decodeSnippet(encoded: string): { ok: true; code: string } | { ok: false; error: string } {
  if (!encoded || encoded.length > MAX_SNIPPET_BYTES * 2) {
    return { ok: false, error: "Invalid or oversized snippet payload." };
  }
  try {
    const bytes = fromBase64Url(encoded);
    if (bytes.length > MAX_SNIPPET_BYTES) {
      return {
        ok: false,
        error: `Snippet exceeds the maximum shareable size (${MAX_SNIPPET_BYTES} bytes).`
      };
    }
    return { ok: true, code: new TextDecoder().decode(bytes) };
  } catch {
    return { ok: false, error: "Could not decode shared snippet." };
  }
}
