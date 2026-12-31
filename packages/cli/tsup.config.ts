import { defineConfig } from "tsup";

export default defineConfig({
  entry: ["src/index.ts"],
  format: ["cjs", "esm"],
  dts: false,
  clean: true,
  sourcemap: true,
  bundle: true,
  external: ["path", "fs", "readline", "os"],
  banner: {
    js: "#!/usr/bin/env node"
  }
});
