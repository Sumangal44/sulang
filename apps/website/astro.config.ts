import { defineConfig } from "astro/config";
import tailwind from "@astrojs/tailwind";
import expressiveCode from "astro-expressive-code";

export default defineConfig({
  integrations: [tailwind(), expressiveCode()],
  site: "https://sulang.dev",
  outDir: "dist",
  markdown: {
    shikiConfig: {}
  }
});
