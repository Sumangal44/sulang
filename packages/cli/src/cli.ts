import { Command } from "commander";
import { runCommand } from "./commands/run.ts";
import { debugCommand } from "./commands/debug.ts";
import { tokenizeCommand } from "./commands/tokenize.ts";
import { CLI_VERSION, versionCommand } from "./commands/version.ts";
import { checkCommand } from "./commands/check.ts";
import { compileCommand, disasmCommand } from "./commands/compile.ts";
import {
  buildCCommand,
  buildNativeCommand,
  fmtCommand,
  lintCommand,
  pkgCommand,
  registryCommand,
  typecheckCommand,
  wasmCommand
} from "./commands/tooling.ts";
import { startStdioLspServer } from "@su-lang/lsp";
import { repl } from "./repl.ts";

/**
 * Builds and runs the SuLang CLI.
 */
export async function cli(argv: string[] = process.argv): Promise<void> {
  const program = new Command();

  program
    .name("su")
    .description("SuLang — a modern, simple and extensible programming language.")
    .version(`su ${CLI_VERSION}`, "-v, --version", "output the version number")
    .enablePositionalOptions();

  program
    .command("run")
    .description("Run a SuLang source file")
    .argument("<file>", "SuLang source file to run")
    .option("--no-eval", "disable execution (parse only)")
    .option("--engine <mode>", "execution engine: interpreter or vm", "interpreter")
    .option("--allow-fs", "enable stdlib/file restricted to the script directory", false)
    .option("--fs-root <dir>", "restrict stdlib/file access to a specific directory")
    .action(
      (
        file: string,
        opts: { eval?: boolean; engine?: string; allowFs?: boolean; fsRoot?: string }
      ) => {
        const rootOpts = program.opts<{ allowFs?: boolean; fsRoot?: string }>();
        const engine = opts.engine === "vm" ? "vm" : "interpreter";
        runCommand(file, {
          eval: opts.eval,
          engine,
          allowFs: opts.allowFs || rootOpts.allowFs,
          fsRoot: opts.fsRoot ?? rootOpts.fsRoot
        });
      }
    );

  program
    .command("compile")
    .description("Compile a SuLang source file into serializable bytecode (.suc JSON)")
    .argument("<file>", "SuLang source file to compile")
    .option("-o, --output <file>", "write bytecode JSON to a file instead of stdout")
    .action(compileCommand);

  program
    .command("disasm")
    .description("Compile and print human-readable bytecode disassembly")
    .argument("<file>", "SuLang source file to disassemble")
    .action(disasmCommand);

  program
    .command("typecheck")
    .description("Run static type inference and checking")
    .argument("<file>", "SuLang source file to typecheck")
    .action(typecheckCommand);

  program
    .command("fmt")
    .description("Format a SuLang source file canonically")
    .argument("<file>", "SuLang source file to format")
    .option("-w, --write", "write formatted output back to the file", false)
    .option("--check", "exit non-zero if the file is not formatted", false)
    .action(fmtCommand);

  program
    .command("lint")
    .description("Run static lint checks on a SuLang source file")
    .argument("<file>", "SuLang source file to lint")
    .action(lintCommand);

  program
    .command("wasm")
    .description("Compile numeric SuLang functions to WebAssembly (.wasm or --wat text format)")
    .argument("<file>", "SuLang source file to compile")
    .option("-o, --output <file>", "output .wasm or .wat file path")
    .option("--wat", "emit human-readable WebAssembly Text Format (.wat)", false)
    .action(wasmCommand);

  program
    .command("build-c")
    .description("Transpile numeric SuLang code to portable ANSI C99")
    .argument("<file>", "SuLang source file to transpile")
    .option("-o, --output <file>", "write C99 source to a file instead of stdout")
    .action(buildCCommand);

  program
    .command("build-native")
    .description(
      "Compile numeric SuLang code ahead-of-time to a native executable (via cc/clang/gcc)"
    )
    .argument("<file>", "SuLang source file to compile")
    .option("-o, --output <file>", "output native binary path")
    .action(buildNativeCommand);

  program
    .command("registry")
    .description("Run the self-hostable HTTP package registry server")
    .argument("<action>", "action: serve")
    .option("--port <port>", "port to listen on", "4873")
    .option("--host <host>", "host interface to bind", "127.0.0.1")
    .option("--dir <dir>", "registry storage directory")
    .option("--token <secret>", "Bearer token required for PUT publish requests")
    .action(registryCommand);

  program
    .command("lsp")
    .description("Start the SuLang Language Server Protocol (stdio) server")
    .action(() => {
      startStdioLspServer();
    });

  program
    .command("pkg")
    .description("Manage local SuLang packages (init, publish, install, list)")
    .argument("<action>", "action: init, publish, install, or list")
    .argument("[name]", "package name (for init or install)")
    .option("--registry <dir>", "path to local registry directory")
    .option("--dir <dir>", "target package/project directory")
    .option("--pkg-version <ver>", "package version")
    .action(
      (
        action: string,
        name: string | undefined,
        opts: { registry?: string; dir?: string; pkgVersion?: string }
      ) => {
        pkgCommand(action, name, {
          registry: opts.registry,
          dir: opts.dir,
          version: opts.pkgVersion
        });
      }
    );

  program
    .command("debug")
    .description("Print tokens, AST, and semantic analysis results")
    .argument("<file>", "SuLang source file to debug")
    .action(debugCommand);

  program
    .command("tokenize")
    .description("Print the token stream for a SuLang source file")
    .argument("<file>", "SuLang source file to tokenize")
    .action(tokenizeCommand);

  program
    .command("check")
    .description("Run lexer, parser, and semantic checks without executing")
    .argument("<file>", "SuLang source file to check")
    .action(checkCommand);

  program.command("version").description("Print the SuLang CLI version").action(versionCommand);

  program
    .command("repl")
    .description("Start the interactive SuLang REPL")
    .option("--allow-fs", "enable stdlib/file restricted to the current directory", false)
    .option("--fs-root <dir>", "restrict stdlib/file access to a specific directory")
    .action(async (opts: { allowFs?: boolean; fsRoot?: string }) => {
      await repl(opts);
    });

  // `su hello.su` is shorthand for `su run hello.su`.
  program
    .argument("[file]", "SuLang source file to run")
    .option("--allow-fs", "enable stdlib/file restricted to the script directory", false)
    .option("--fs-root <dir>", "restrict stdlib/file access to a specific directory")
    .action((file: string | undefined, opts: { allowFs?: boolean; fsRoot?: string }) => {
      if (file) {
        runCommand(file, { eval: true, allowFs: opts.allowFs, fsRoot: opts.fsRoot });
      } else {
        program.help();
      }
    });

  await program.parseAsync(argv);
}
