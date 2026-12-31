# Runtime Architecture

SuLang is implemented as a tree-walking interpreter:

1. Source code is lexed into tokens.
2. Tokens are parsed into a typed Abstract Syntax Tree (AST).
3. The AST is evaluated directly by the interpreter.

The interpreter never uses `eval()` or `new Function()`. Environments form a
chain to support nested scopes and closures.
