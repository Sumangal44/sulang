export default {
  entry: ["src/index.ts"],
  format: ["cjs", "esm"],
  dts: false,
  clean: true,
  sourcemap: true,
  bundle: true,
  platform: "node",
  external: ["fs", "path", "crypto", "http", "os", "child_process"]
};
