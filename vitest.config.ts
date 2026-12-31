import path from "node:path";
import { defineConfig } from "vitest/config";

const packagesDir = path.resolve(__dirname, "packages");

export default defineConfig({
  resolve: {
    alias: {
      "@su-lang/lexer": path.join(packagesDir, "lexer/src/index.ts"),
      "@su-lang/ast": path.join(packagesDir, "ast/src/index.ts"),
      "@su-lang/parser": path.join(packagesDir, "parser/src/index.ts"),
      "@su-lang/runtime": path.join(packagesDir, "runtime/src/index.ts"),
      "@su-lang/compiler": path.join(packagesDir, "compiler/src/index.ts"),
      "@su-lang/tooling": path.join(packagesDir, "tooling/src/index.ts"),
      "@su-lang/lsp": path.join(packagesDir, "lsp/src/index.ts"),
      "@su-lang/stdlib": path.join(packagesDir, "stdlib/src/index.ts"),
      "@su-lang/core": path.join(packagesDir, "core/src/index.ts"),
      "@su-lang/cli": path.join(packagesDir, "cli/src/index.ts"),
      "@su-lang/playground": path.join(packagesDir, "playground/src/index.ts")
    }
  },
  test: {
    include: ["packages/**/*.test.ts", "packages/**/*.test.tsx", "tests/**/*.test.ts"],
    exclude: ["node_modules", "dist", "**/dist/**"],
    environment: "node",
    globals: true,
    coverage: {
      provider: "v8",
      reporter: ["text", "json", "html"],
      include: ["packages/**/src/**/*.ts"],
      exclude: [
        "packages/vscode-sulang/src/extension.ts",
        "packages/vscode-sulang/src/vscode-api.d.ts",
        "packages/lsp/src/index.ts",
        "packages/cli/src/index.ts",
        "packages/lexer/src/token-type.ts"
      ],
      thresholds: {
        statements: 75,
        branches: 65,
        functions: 80,
        lines: 75
      }
    }
  }
});
