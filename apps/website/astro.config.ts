import { defineConfig } from "astro/config";
import tailwind from "@astrojs/tailwind";
import sitemap from "@astrojs/sitemap";
import expressiveCode from "astro-expressive-code";

export default defineConfig({
  integrations: [tailwind(), sitemap(), expressiveCode()],
  site: "https://sulang.dev",
  outDir: "dist",
  markdown: {
    shikiConfig: {}
  }
});
