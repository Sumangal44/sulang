# Architecture

```text
Source code
    ↓
Lexer (tokens)
    ↓
Parser (recursive descent + Pratt expressions -> AST)
    ↓
Semantic analysis (scope resolution, const & control-flow checks)
    ↓
Interpreter (tree-walking, call depth & step limits)
    ↓
Runtime → output
```

Packages: `@su-lang/lexer`, `@su-lang/ast`, `@su-lang/parser`, `@su-lang/runtime`, `@su-lang/stdlib`, `@su-lang/core`, `@su-lang/cli`, `@su-lang/playground`.
