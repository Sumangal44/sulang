import path from "node:path";

const packagesDir = path.resolve(__dirname, "..");

export default {
  entry: ["src/index.ts"],
  format: ["cjs", "esm"],
  dts: false,
  clean: true,
  sourcemap: true,
  bundle: true,
  external: ["path", "fs", "readline", "os", "crypto", "http", "child_process"],
  noExternal: [/^@su-lang\//],
  esbuildOptions(options: { alias?: Record<string, string> }) {
    options.alias = {
      ...(options.alias ?? {}),
      "@su-lang/lexer": path.join(packagesDir, "lexer/src/index.ts"),
      "@su-lang/ast": path.join(packagesDir, "ast/src/index.ts"),
      "@su-lang/parser": path.join(packagesDir, "parser/src/index.ts"),
      "@su-lang/runtime": path.join(packagesDir, "runtime/src/index.ts"),
      "@su-lang/compiler": path.join(packagesDir, "compiler/src/index.ts"),
      "@su-lang/stdlib": path.join(packagesDir, "stdlib/src/index.ts"),
      "@su-lang/core": path.join(packagesDir, "core/src/index.ts"),
      "@su-lang/tooling": path.join(packagesDir, "tooling/src/index.ts"),
      "@su-lang/lsp": path.join(packagesDir, "lsp/src/index.ts")
    };
  }
};
