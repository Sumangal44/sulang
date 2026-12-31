import path from "node:path";

const packagesDir = path.resolve(__dirname, "..");

export default {
  entry: ["src/extension.ts"],
  format: ["cjs"],
  outDir: "dist",
  dts: false,
  clean: true,
  sourcemap: true,
  bundle: true,
  platform: "node",
  target: "node20",
  external: ["vscode"],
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
      "@su-lang/core": path.join(packagesDir, "core/src/index.ts")
    };
  }
};
