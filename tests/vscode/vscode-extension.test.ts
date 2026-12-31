import { describe, expect, it } from "vitest";
import * as fs from "fs";
import * as path from "path";
import {
  analyzeDocument,
  getCompletions,
  getDocumentSymbols,
  getHoverDoc,
  runSourceInProcess
} from "../../packages/vscode-sulang/src/language-service.ts";

const EXT_ROOT = path.resolve("packages/vscode-sulang");

describe("SuLang VS Code extension & assets", () => {
  it("has valid manifest, icon theme, grammar, snippets, PNG icon, and SVG file icons", () => {
    const pkg = JSON.parse(fs.readFileSync(path.join(EXT_ROOT, "package.json"), "utf8"));
    expect(pkg.name).toBe("sulang-vscode");
    expect(pkg.contributes.languages[0].id).toBe("su");
    expect(pkg.contributes.languages[0].extensions).toContain(".su");
    expect(fs.existsSync(path.join(EXT_ROOT, pkg.icon))).toBe(true);
    expect(fs.existsSync(path.join(EXT_ROOT, pkg.contributes.grammars[0].path))).toBe(true);
    expect(fs.existsSync(path.join(EXT_ROOT, pkg.contributes.snippets[0].path))).toBe(true);

    const iconThemePath = path.join(EXT_ROOT, pkg.contributes.iconThemes[0].path);
    const iconTheme = JSON.parse(fs.readFileSync(iconThemePath, "utf8"));
    expect(iconTheme.fileExtensions.su).toBe("su-file-dark");
    expect(iconTheme.light.fileExtensions.su).toBe("su-file-light");
    for (const def of Object.values(iconTheme.iconDefinitions) as { iconPath: string }[]) {
      expect(fs.existsSync(path.join(path.dirname(iconThemePath), def.iconPath))).toBe(true);
    }

    // Website & docs logos + OG PNG
    expect(fs.existsSync("apps/website/public/logo.svg")).toBe(true);
    expect(fs.existsSync("apps/website/public/favicon.svg")).toBe(true);
    expect(fs.existsSync("apps/website/public/og-image.png")).toBe(true);
    expect(fs.existsSync("apps/docs/public/logo.svg")).toBe(true);
    expect(fs.existsSync("apps/docs/public/favicon.svg")).toBe(true);
  });

  it("produces live diagnostics across lexer, parser, and semantic phases", () => {
    expect(analyzeDocument('let x = 1; println(x)').diagnostics).toEqual([]);
    expect(analyzeDocument("let x = @").diagnostics[0]?.phase).toBe("lexer");
    expect(analyzeDocument("let = 1").diagnostics[0]?.phase).toBe("parser");
    expect(analyzeDocument("print(missingVar)").diagnostics[0]?.phase).toBe("semantic");
  });

  it("extracts document symbols for classes, methods, functions, vars, and consts", () => {
    const syms = getDocumentSymbols(`
      const PI = 3.14
      let count = 0
      fun add(a, b) { return a + b }
      class Greeter {
        fun init(name) { this.name = name }
        fun greet() { println(this.name) }
      }
    `);
    expect(syms.map((s) => `${s.kind}:${s.name}`)).toEqual([
      "constant:PI",
      "variable:count",
      "function:add",
      "class:Greeter"
    ]);
    expect(syms[3].children?.map((c) => c.name)).toEqual(["init", "greet"]);
  });

  it("provides hover docs and context-aware completions", () => {
    expect(getHoverDoc("sqrt", "math")).toContain("math.sqrt(x)");
    expect(getHoverDoc("fun")).toContain("function");
    expect(getCompletions("math.").map((c) => c.label)).toContain("sqrt");
    expect(getCompletions('import m from "stdlib/').map((c) => c.label)).toContain("stdlib/json");
    expect(getCompletions("p").map((c) => c.label)).toContain("println");
  });

  it("executes SuLang source cleanly with filesystem disabled by default", () => {
    const out: string[] = [];
    const ok = runSourceInProcess('let a = 2 + 3; println("res:", a)', {
      output: (t) => out.push(t)
    });
    expect(ok.ok).toBe(true);
    expect(out.join("").trim()).toBe("res: 5");

    const denied = runSourceInProcess('import file from "stdlib/file"; file.read("x")', {
      output: () => {}
    });
    expect(denied.ok).toBe(false);
    expect(denied.errors[0]).toContain("sulang.allowFs");
  });
});
