import { describe, expect, it } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import { spawnSync } from "child_process";

const CLI_BIN = path.resolve("packages/cli/dist/index.js");

function runSu(args: string[], input?: string) {
  return spawnSync(process.execPath, [CLI_BIN, ...args], {
    encoding: "utf8",
    input
  });
}

describe("SuLang CLI (su)", () => {
  it("reports version and help", () => {
    const ver = runSu(["--version"]);
    expect(ver.status).toBe(0);
    expect(ver.stdout.trim()).toBe("su 0.1.0");

    const help = runSu(["--help"]);
    expect(help.status).toBe(0);
    expect(help.stdout).toContain("SuLang");
  });

  it("runs .su files directly and with run subcommand", () => {
    const direct = runSu(["examples/hello.su"]);
    expect(direct.status).toBe(0);
    expect(direct.stdout).toContain("Hello, World!");

    const sub = runSu(["run", "examples/modules_demo.su"]);
    expect(sub.status).toBe(0);
    expect(sub.stdout).toContain("square(4): 16");
  });

  it("supports check, tokenize, debug, and missing file errors", () => {
    expect(runSu(["check", "examples/hello.su"]).status).toBe(0);
    expect(runSu(["tokenize", "examples/hello.su"]).stdout).toContain("STRING");
    const dbg = runSu(["debug", "examples/hello.su"]);
    expect(dbg.status).toBe(0);
    expect(dbg.stdout).toContain("== Tokens ==");
    expect(dbg.stdout).toContain("== AST ==");
    expect(dbg.stdout).toContain("== Semantic Analysis ==");

    const missing = runSu(["run", "does-not-exist.su"]);
    expect(missing.status).toBe(1);
    expect(missing.stderr).toContain("File not found");
  });

  it("blocks stdlib/file unless --allow-fs is passed", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "su-cli-fs-"));
    const script = path.join(tmp, "fs_test.su");
    fs.writeFileSync(
      script,
      'import file from "stdlib/file"\nfile.write("out.txt", "ok")\nprint(file.read("out.txt"))\n'
    );
    try {
      const denied = runSu(["run", script]);
      expect(denied.status).toBe(1);
      expect(denied.stderr).toContain("--allow-fs");

      const allowed = runSu(["run", script, "--allow-fs"]);
      expect(allowed.status).toBe(0);
      expect(allowed.stdout.trim()).toBe("ok");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("supports piped stdin for input() and interactive REPL commands", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "su-cli-in-"));
    const script = path.join(tmp, "greet.su");
    fs.writeFileSync(script, 'let n = input("Name: ")\nprint("Hello " + n)\n');
    try {
      const res = runSu(["run", script], "Sumangal\n");
      expect(res.status).toBe(0);
      expect(res.stdout).toContain("Hello Sumangal");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }

    const replRes = runSu(["repl"], "let x = 21\nx * 2\n:exit\n");
    expect(replRes.status).toBe(0);
    expect(replRes.stdout).toContain("42");
    expect(replRes.stdout).toContain("Goodbye!");
  });
});
