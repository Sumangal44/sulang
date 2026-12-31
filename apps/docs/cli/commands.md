# CLI Commands

| Command | Description |
|---------|-------------|
| `su hello.su` | Run a SuLang file |
| `su run hello.su` | Run a SuLang file |
| `su run app.su --allow-fs` | Run with `stdlib/file` restricted to the script directory |
| `su run app.su --fs-root ./data` | Run with `stdlib/file` restricted to `./data` |
| `su repl` | Start the interactive REPL |
| `su tokenize hello.su` | Show the token stream |
| `su debug hello.su` | Show tokens, AST, and semantic analysis status |
| `su check hello.su` | Run lexer, parser, and semantic checks without executing |
| `su version` / `su --version` | Show version |
| `su --help` | Show help |

## Permissions

Filesystem access (`stdlib/file`) is **disabled by default**. You must explicitly opt in with `--allow-fs` or `--fs-root <dir>`. All file operations and relative `.su` imports are sandboxed to prevent path traversal.

## REPL

The REPL runs an interactive session with a persistent global scope and semantic rollback on errors. It supports multi-line input (`...` continuation prompt), persistent command history (`~/.su_lang_history`), `:exit`, `:quit`, `:clear`, and `:help`.
