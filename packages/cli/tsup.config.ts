import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["cjs", "esm"],
  dts: true,
  clean: true,
  sourcemap: true,
  bundle: true,
  external: (id) =>
    id.startsWith("@su-lang/") ||
    ["path", "fs", "readline", "os", "commander"].includes(id),
  banner: {
    js: "#!/usr/bin/env node"
  }
});
