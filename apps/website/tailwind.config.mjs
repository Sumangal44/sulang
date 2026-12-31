/** @type {import('tailwindcss').Config} */
export default {
  darkMode: "class",
  content: ["./src/**/*.{astro,html,js,jsx,md,mdx,svelte,ts,tsx,vue}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["Outfit", "Inter", "system-ui", "-apple-system", "sans-serif"],
        mono: ["JetBrains Mono", "ui-monospace", "SFMono-Regular", "Menlo", "Monaco", "Consolas", "monospace"]
      },
      colors: {
        su: {
          50: "#fff7ed",
          100: "#ffedd5",
          200: "#fed7aa",
          300: "#fdba74",
          400: "#ffad57",
          500: "#ff9933",
          600: "#ff6600",
          700: "#e65100",
          800: "#b84000",
          900: "#7c2d00",
          950: "#431407"
        },
        india: {
          green: "#138808",
          "green-bright": "#2ecc71",
          gold: "#ffd700",
          blue: "#4fc3f7",
          purple: "#9b59b6"
        }
      }
    }
  },
  plugins: []
};
