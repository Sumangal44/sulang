# CLI Commands

| Command | Description |
|---------|-------------|
| `su hello.su` | Run a SuLang file |
| `su run hello.su` | Run a SuLang file |
| `su repl` | Start the interactive REPL |
| `su tokenize hello.su` | Show the token stream |
| `su debug hello.su` | Show tokens and AST |
| `su check hello.su` | Check syntax without running |
| `su --version` | Show version |
| `su --help` | Show help |

## REPL

The REPL is an interactive session with a persistent environment. It supports
multi-line input, command history, `:exit`, `:clear` and `:help`.
