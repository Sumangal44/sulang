import { Command } from "commander";
import { runCommand } from "./commands/run.ts";
import { debugCommand } from "./commands/debug.ts";
import { tokenizeCommand } from "./commands/tokenize.ts";
import { CLI_VERSION, versionCommand } from "./commands/version.ts";
import { checkCommand } from "./commands/check.ts";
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
    .option("--allow-fs", "enable stdlib/file restricted to the script directory", false)
    .option("--fs-root <dir>", "restrict stdlib/file access to a specific directory")
    .action((file: string, opts: { eval?: boolean; allowFs?: boolean; fsRoot?: string }) => {
      const rootOpts = program.opts<{ allowFs?: boolean; fsRoot?: string }>();
      runCommand(file, {
        eval: opts.eval,
        allowFs: opts.allowFs || rootOpts.allowFs,
        fsRoot: opts.fsRoot ?? rootOpts.fsRoot
      });
    });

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

  program
    .command("version")
    .description("Print the SuLang CLI version")
    .action(versionCommand);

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
