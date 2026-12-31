# Changelog

All notable changes to SuLang will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/), and this project adheres to [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added
- SuLang lexer with `try`, `catch`, `throw`, escape sequences, nested block comments, and start-token error locations
- Table-driven Pratt expression parser with `not`, right-associative `**`, compound member assignments, newline-aware `return`/calls, and `try`/`catch`/`throw`
- Static semantic analyzer (`SemanticAnalyzer`) checking undefined variables, duplicate declarations, duplicate parameters, `const` rules, `return`/`break`/`continue`/`this` placement, and import validation
- Modular tree-walking interpreter with short-circuit `and`/`or`, unary `not`, per-iteration `for` loop scoping, string/array indexing and methods, runtime safety limits (`maxSteps`, `maxCallDepth`, `maxRangeSize`), and `try`/`catch`/`throw`
- Browser-safe modular standard library (`console`, `math`, `string`, `array`, `object`, `json`, `file` with sandboxed path resolution, `time`)
- CLI (`su`) and REPL with `--allow-fs` / `--fs-root` explicit filesystem gating, safe relative `.su` module loading, stdin `input()`, semantic checks, and persistent history
- Browser playground package (`@su-lang/playground`) with real interpreter & VM execution, lexer-based syntax highlighting, Token/AST/Bytecode inspection, curated examples, and bounded URL-hash sharing
- Bytecode compiler, disassembler, step debugger (`SuDebugger`), and stack-based virtual machine (`@su-lang/compiler`) with `su run --engine vm`, `su compile`, and `su disasm` CLI commands
- Static type checker (`su typecheck`), canonical formatter (`su fmt`), linter (`su lint`), numeric WebAssembly binary & WAT compiler (`su wasm`, `su wasm --wat`), C99/native AOT backend (`su build-c`, `su build-native` via `cc`/`clang`/`gcc`), local SHA-256 verified package registry (`su pkg`), and self-hostable HTTP package registry server (`su registry serve`) in `@su-lang/tooling`
- Standalone JSON-RPC 2.0 LSP stdio server (`@su-lang/lsp`, `su lsp`) with diagnostics, hover, completions, document symbols, and formatting
- SuLang brand logos (`logo.svg`, `favicon.svg`, `og-image.png`), light/dark `.su` file & folder icons, and VS Code extension (`packages/vscode-sulang`) with syntax grammar, snippets, live diagnostics, hover docs, completions, outline symbols, and built-in runner
- Package manager detection, canonical lockfile validation, Changesets changelog preview, version, and release helper scripts
- Astro website with Saffron/Gold/Green theme, Auto/Light/Dark View Transitions switcher, 2D/3D canvas hero, shadcn/ui primitives, Magic UI components, ReUI timeline, and live online code runner
- VitePress documentation with `.su` TextMate syntax grammar and matching theme
- Unit, integration, compiler/VM parity, CLI, playground, VS Code extension, LSP, Wasm/WAT, C99/native AOT, HTTP registry, and tooling script tests with Vitest (100/100 passing)

### Fixed
- Lexical scope distance mismatch for `this` inside `init` constructors and `for` loop bodies
- `const` immutability enforcement across enclosing scopes and resolved distances
- `stdlib/array` callbacks now execute user-defined SuLang functions and lambdas
- `examples/modules/math.su` renamed `sqrt(x)` (which computed `x * x`) to `square(x)`
