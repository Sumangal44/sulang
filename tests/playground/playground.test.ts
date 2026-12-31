import { describe, expect, it } from "vitest";
import {
  PLAYGROUND_EXAMPLES,
  runPlayground,
  highlightSuLang,
  encodeSnippet,
  decodeSnippet,
  MAX_SNIPPET_BYTES
} from "../../packages/playground/src/index.ts";

describe("SuLang playground", () => {
  it("runs all curated examples without error", () => {
    for (const example of PLAYGROUND_EXAMPLES) {
      const result = runPlayground(example.code);
      expect(result.ok, `Example '${example.id}' failed: ${JSON.stringify(result.errors)}`).toBe(true);
      expect(result.errors).toEqual([]);
      expect(result.tokenCount).toBeGreaterThan(0);
      expect(result.durationMs).toBeGreaterThanOrEqual(0);
    }
  });

  it("isolates playground from filesystem and blocking sleep", () => {
    const fileAttempt = runPlayground('import file from "stdlib/file"; print(file.read("secret"))');
    expect(fileAttempt.ok).toBe(false);
    expect(fileAttempt.errors[0].phase).toBe("runtime");
    expect(fileAttempt.errors[0].message).toContain("disabled");

    const sleepAttempt = runPlayground('import time from "stdlib/time"; time.sleep(10)');
    expect(sleepAttempt.ok).toBe(false);
    expect(sleepAttempt.errors[0].message).toContain("disabled");
  });

  it("protects against infinite loops and runaway output", () => {
    const loop = runPlayground("while true { let a = 1 }", { maxSteps: 500 });
    expect(loop.ok).toBe(false);
    expect(loop.errors[0].message).toContain("step limit");

    const spam = runPlayground('for i in 1..20 { print("xxxxxxxxxx") }', { maxOutputLength: 40 });
    expect(spam.ok).toBe(true);
    expect(spam.output).toContain("[output truncated]");
  });

  it("returns token stream and printed AST when includeDebug is enabled", () => {
    const res = runPlayground("let x = 1 + 2 * 3; print(x)", { includeDebug: true });
    expect(res.ok).toBe(true);
    expect(res.output.trim()).toBe("7");
    expect(res.tokens?.length).toBeGreaterThan(0);
    expect(res.ast).toContain("(let x (+ 1 (* 2 3)))");
  });

  it("reports lexer, parser, semantic, and runtime phases clearly", () => {
    expect(runPlayground("let x = @").errors[0].phase).toBe("lexer");
    expect(runPlayground("let = 1").errors[0].phase).toBe("parser");
    expect(runPlayground("print(nope)").errors[0].phase).toBe("semantic");
    expect(runPlayground("print(1 / 0)").errors[0].phase).toBe("runtime");
  });

  it("highlights code via the lexer and escapes HTML safely", () => {
    const html = highlightSuLang('let s = "<script>alert(1)</script>" // note');
    expect(html).toContain("su-tok-keyword");
    expect(html).toContain("su-tok-string");
    expect(html).toContain("su-tok-comment");
    expect(html).not.toContain("<script>");
    expect(html).toContain("&lt;script&gt;");
  });

  it("encodes and decodes shareable snippets within size limits", () => {
    const code = 'print("Hello SuLang 🚀")';
    const enc = encodeSnippet(code);
    expect(enc.ok).toBe(true);
    if (enc.ok) {
      const dec = decodeSnippet(enc.encoded);
      expect(dec).toEqual({ ok: true, code });
    }

    const huge = encodeSnippet("a".repeat(MAX_SNIPPET_BYTES + 1));
    expect(huge.ok).toBe(false);
    expect(decodeSnippet("").ok).toBe(false);
  });
});
