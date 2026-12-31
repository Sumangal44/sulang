import { defineTheme } from "vitepress/theme";
import "./custom.css";

export default defineTheme({
  layout: undefined, // use VitePress default layout
  enhanceApp({ app }) {
    // no global enhancements needed
  }
});
