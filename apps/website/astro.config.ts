import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "astro/config";
import tailwind from "@astrojs/tailwind";
import sitemap from "@astrojs/sitemap";
import expressiveCode from "astro-expressive-code";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const packagesDir = path.resolve(__dirname, "../../packages");

export default defineConfig({
  integrations: [tailwind(), sitemap(), expressiveCode()],
  site: "https://sulang.dev",
  outDir: "dist",
  vite: {
    resolve: {
      alias: {
        "@su-lang/lexer": path.join(packagesDir, "lexer/src/index.ts"),
        "@su-lang/ast": path.join(packagesDir, "ast/src/index.ts"),
        "@su-lang/parser": path.join(packagesDir, "parser/src/index.ts"),
        "@su-lang/runtime": path.join(packagesDir, "runtime/src/index.ts"),
        "@su-lang/stdlib": path.join(packagesDir, "stdlib/src/index.ts"),
        "@su-lang/core": path.join(packagesDir, "core/src/index.ts"),
        "@su-lang/playground": path.join(packagesDir, "playground/src/index.ts")
      }
    }
  }
});
