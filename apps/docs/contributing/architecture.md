# Architecture

```
Source code
    ↓
Lexer
    ↓
Token stream
    ↓
Parser
    ↓
AST
    ↓
Semantic analysis
    ↓
Interpreter
    ↓
Runtime → output
```

Packages: `@su-lang/lexer`, `@su-lang/ast`, `@su-lang/parser`, `@su-lang/runtime`,
`@su-lang/stdlib`, `@su-lang/core`, `@su-lang/cli`.
