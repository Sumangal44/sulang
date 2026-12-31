# SuLang for Visual Studio Code

Official language support extension for **SuLang** (`.su`).

## Features

- **Syntax highlighting** for `.su` and `.sulang` files (TextMate grammar)
- **Custom `.su` file & folder icons** (`SuLang File Icons` icon theme + light/dark language icons)
- **Live diagnostics** powered by the real SuLang lexer, Pratt parser, and semantic analyzer
- **Autocompletion** for keywords, builtins, `stdlib/*` modules, and module methods
- **Hover documentation** for keywords, builtins, and standard library functions
- **Document outline symbols** for functions, classes, methods, variables, and constants
- **Snippets** for `fun`, `class`, `for`, `while`, `if`, `ife`, `try`, `import`, `let`, `const`, `println`
- **Built-in runner & inspector commands**:
  - `SuLang: Run Active File` (`Cmd/Ctrl+Alt+N` or editor title play button)
  - `SuLang: Check Syntax & Semantics`
  - `SuLang: Show Token Stream`
  - `SuLang: Show AST`
  - `SuLang: Open REPL Terminal`

## Security

Filesystem access (`stdlib/file`) is **disabled by default**. Set `"sulang.allowFs": true` in VS Code settings only if you want scripts run inside VS Code to read/write files inside their own directory. Never executes code using `eval()` or `Function()`.

## Build from source

```bash
pnpm --filter sulang-vscode build
```

To package a `.vsix` installable archive:

```bash
npx @vscode/vsce package
```

## License

MIT
