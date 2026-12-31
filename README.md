# SuLang

A modern, simple and extensible programming language built with TypeScript and JavaScript.

[![CI](https://github.com/Sumangal44/sulang/actions/workflows/ci.yml/badge.svg)](https://github.com/Sumangal44/sulang/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](./LICENSE)

## Introduction

SuLang is a general-purpose programming language with a clean, readable syntax and a tree-walking interpreter implemented in TypeScript. It runs on Node.js and is designed to be easy to learn, easy to extend, and pleasant to use.

### File extension

`.su`

### CLI executable

`su`

## Features

- Simple, modern syntax
- Numbers, strings, booleans, null, arrays, objects
- Variables (`let`) and constants (`const`)
- Conditions (`if`/`else`) and loops (`for`, `while`) with `break`/`continue`
- Functions, closures and recursion
- Classes and instances
- Modules (`import ... from "..."`)
- Error handling (`try`/`catch`/`throw`)
- Logical operators (`and`, `or`, `not`) with short-circuit evaluation
- Modular browser-safe standard library (`console`, `math`, `string`, `array`, `object`, `json`, `file`, `time`)
- Explicit opt-in filesystem permissions (`--allow-fs`, `--fs-root <dir>`)
- Interactive REPL with persistent history and multi-line editing
- Lexer, Pratt parser, typed AST, semantic analysis and tree-walking interpreter
- Lexical scoping, closures, and runtime safety limits (call depth, step count, range size)
- Online browser playground running the real interpreter (no `eval()`)
- Multiple package manager support (npm, Bun, pnpm, Yarn)

## Installation

SuLang is distributed as a Node.js package. Install with your preferred package manager:

```bash
# npm
npm install -g su-lang

# Bun
bun install -g su-lang

# pnpm
pnpm install -g su-lang

# Yarn
yarn global add su-lang
```

For local development from this monorepo:

```bash
pnpm install
pnpm build
```

## Quick start

Save this as `hello.su`:

```su
print("Hello, World!")
println("Welcome to SuLang!")
```

Run it:

```bash
su hello.su
# or
su run hello.su
```

### Variables and constants

```su
let name = "Sumangal"
let age = 20
const PI = 3.14159

print(name)
print(age)
```

### Input

```su
let name = input("Enter your name: ")
print("Hello " + name)
```

### Conditions

```su
if age >= 18 {
    print("Adult")
} else {
    print("Minor")
}
```

### Loops

```su
for i in 1..5 {
    print(i)
}

while age < 25 {
    age += 1
}

break
continue
```

### Functions

```su
fun greet(name) {
    return "Hello " + name
}

let result = greet("Sumangal")
print(result)
```

### Arrays

```su
let numbers = [10, 20, 30]
print(numbers[0])
numbers.push(40)
print(numbers.length)
```

### Objects

```su
let user = {
    name: "Sumangal",
    age: 20
}

print(user.name)
```

### Classes

```su
class Person {
    fun init(name) {
        this.name = name
    }

    fun greet() {
        print("Hello " + this.name)
    }
}

let person = Person("Sumangal")
person.greet()
```

### Modules

```su
import math from "stdlib/math"
print(math.sqrt(25))
```

### Error handling

```su
try {
    let result = 10 / 0
} catch error {
    print(error.message)
}

fun checkPositive(n) {
    if n < 0 {
        throw "Must be non-negative"
    }
    return n
}
```

## CLI commands

| Command | Description |
|---------|-------------|
| `su hello.su` | Run a SuLang file |
| `su run hello.su` | Run a SuLang file |
| `su run --engine vm hello.su` | Run a SuLang file on the bytecode VM |
| `su compile hello.su -o out.suc` | Compile to JSON-serializable bytecode |
| `su disasm hello.su` | Print bytecode disassembly |
| `su typecheck hello.su` | Run gradual static type inference & checking |
| `su fmt hello.su --write` | Format a `.su` file canonically (`--check` for CI) |
| `su lint hello.su` | Run static lint checks |
| `su wasm math.su -o math.wasm` | Compile numeric functions to executable WebAssembly (`--wat` for text format) |
| `su build-c fib.su -o fib.c` | Transpile numeric SuLang code to portable ANSI C99 |
| `su build-native fib.su -o fib` | Compile numeric SuLang code to a native binary via `cc`/`clang`/`gcc` |
| `su registry serve --port 4873` | Start the self-hostable HTTP package registry server (`--token` for auth) |
| `su lsp` | Start the JSON-RPC 2.0 LSP stdio server |
| `su pkg init/publish/install/list` | Manage local SHA-256 verified packages & `su.json` |
| `su run app.su --allow-fs` | Enable `stdlib/file` restricted to the script directory |
| `su run app.su --fs-root ./data` | Restrict `stdlib/file` to `./data` |
| `su repl` | Start the interactive REPL |
| `su tokenize hello.su` | Show the token stream |
| `su debug hello.su` | Show tokens, AST and semantic check status |
| `su check hello.su` | Run lexer, parser and semantic checks |
| `su version` / `su --version` | Show version |
| `su --help` | Show help |

Filesystem access via `stdlib/file` is **disabled by default** and requires `--allow-fs` (or `--fs-root <dir>`). Path traversal outside the configured root directory is blocked.

## Architecture

```
Source code
    ↓
Lexer (tokens)
    ↓
Parser (AST)
    ↓
Semantic analysis
    ↓
Interpreter (tree-walking)
    ↓
Runtime → output
```

The interpreter never uses `eval()` or `new Function()`; every language construct is implemented directly.

### Packages

| Package | Description |
|---------|-------------|
| `@su-lang/lexer` | Tokenizer |
| `@su-lang/ast` | Typed AST, visitor, printer |
| `@su-lang/parser` | Recursive descent + Pratt parser |
| `@su-lang/runtime` | Semantic analyzer, interpreter, environments, values, functions, classes, modules |
| `@su-lang/compiler` | Bytecode compiler, disassembler, step debugger, and stack-based virtual machine |
| `@su-lang/tooling` | Static type checker, formatter, linter, Wasm/WAT compiler, C99/native AOT backend, local & HTTP package registry |
| `@su-lang/lsp` | Standalone JSON-RPC 2.0 LSP stdio server |
| `@su-lang/stdlib` | Browser-safe standard library modules |
| `@su-lang/core` | Full language pipeline and re-exports |
| `@su-lang/cli` | CLI and REPL (`su`) |
| `@su-lang/playground` | Browser playground runner, lexer-based highlighter, examples, snippet sharing |
| `sulang-vscode` | Official VS Code extension (`.su` syntax, icons, diagnostics, snippets, runner) |

## Package managers

The repository uses **pnpm** workspaces with a single canonical `pnpm-lock.yaml`. The `npm`, **Bun**, **pnpm** and **Yarn** workflows are each tested independently in CI (see `.github/workflows/package-manager-test.yml`).

```bash
npm install
bun install
pnpm install
yarn install
```

## Project structure

```
sulang/
├── apps/          # Astro website and VitePress documentation
├── packages/      # Language packages (lexer, parser, AST, runtime, stdlib, CLI)
├── examples/      # Example .su programs
├── tests/         # Unit and integration tests (Vitest)
├── scripts/       # Release and tooling scripts
└── .github/       # GitHub Actions workflows
```

## Documentation

- Website: https://sulang.netlify.app (Astro)
- Documentation: [apps/docs](./apps/docs) (VitePress)

## Contributing

See [CONTRIBUTING.md](./CONTRIBUTING.md) for development setup, architecture, testing and contribution guidelines.

## Roadmap

All core local toolchain and backend milestones are implemented (`@su-lang/compiler`, `SuDebugger`, `@su-lang/tooling`, `@su-lang/lsp`, `sulang-vscode`, `su wasm --wat`, `su build-c`, `su build-native`, and self-hostable `su registry serve`). Future long-term infrastructure goals are a public cloud-hosted package registry deployment and a standalone dynamic-type WasmGC heap runtime (strings/objects/closures).

## License

MIT. See [LICENSE](./LICENSE).
