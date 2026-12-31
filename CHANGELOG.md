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
- Browser playground package (`@su-lang/playground`) with real interpreter execution, lexer-based syntax highlighting, curated examples, and bounded URL-hash sharing
- Package manager detection, canonical lockfile validation, Changesets changelog preview, version, and release helper scripts
- Astro website with interactive code preview, dark/light theme, SEO metadata, and live playground
- VitePress documentation with `.su` TextMate syntax grammar
- Unit, integration, CLI, playground, and tooling script tests with Vitest

### Fixed
- Lexical scope distance mismatch for `this` inside `init` constructors and `for` loop bodies
- `const` immutability enforcement across enclosing scopes and resolved distances
- `stdlib/array` callbacks now execute user-defined SuLang functions and lambdas
- `examples/modules/math.su` renamed `sqrt(x)` (which computed `x * x`) to `square(x)`
