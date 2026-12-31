import { Command } from "commander";
import { runCommand } from "./commands/run.ts";
import { debugCommand } from "./commands/debug.ts";
import { tokenizeCommand } from "./commands/tokenize.ts";
import { versionCommand } from "./commands/version.ts";
import { checkCommand } from "./commands/check.ts";
import { repl } from "./repl.ts";

import type { SValue } from "@su-lang/runtime";

/**
 * Builds and runs the SuLang CLI.
 */
export async function cli(): Promise<void> {
  const program = new Command();

  program
    .name("su")
    .description("SuLang - a modern, simple and extensible programming language.")
    .version("0.1.0");

  program
    .command("run")
    .argument("<file>", "SuLang source file to run")
    .option("--no-eval", "disable execution (parse only)", false)
    .action(runCommand);

  program
    .command("debug")
    .argument("<file>", "SuLang source file to debug")
    .action(debugCommand);

  program
    .command("tokenize")
    .argument("<file>", "SuLang source file to tokenize")
    .action(tokenizeCommand);

  program
    .command("check")
    .argument("<file>", "SuLang source file to check")
    .action(checkCommand);

  program.command("repl").action(() => {
    repl();
  });

  // `su hello.su` is shorthand for `su run hello.su`.
  program.arguments("[file]").action((file) => {
    if (file) {
      runCommand(file, { eval: true });
    }
  });

  await program.parseAsync(process.argv);
}
