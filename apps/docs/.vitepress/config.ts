import { readFileSync } from "node:fs";
import { defineConfig } from "vitepress";

const suGrammar = JSON.parse(
  readFileSync(new URL("./su.tmLanguage.json", import.meta.url), "utf8")
);

export default defineConfig({
  title: "SuLang Documentation",
  description: "A modern, simple and extensible programming language.",
  lang: "en-US",
  lastUpdated: true,
  appearance: "dark",

  head: [
    ["link", { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" }],
    ["link", { rel: "icon", type: "image/svg+xml", href: "/logo.svg" }]
  ],

  markdown: {
    languages: [
      {
        ...suGrammar,
        name: "su",
        aliases: ["sulang"]
      }
    ]
  },

  themeConfig: {
    logo: "/logo.svg",
    socialLinks: [{ icon: "github", link: "https://github.com/Sumangal44/sulang" }],
    outline: [2, 3],

    editLink: {
      pattern: "https://github.com/Sumangal44/sulang/edit/main/apps/docs/:path",
      text: "Edit this page on GitHub"
    },

    footer: {
      message: "Released under the MIT License.",
      copyright: "Copyright © 2026 SuLang project"
    },

    search: {
      provider: "local"
    },

    sidebar: {
      "/guide/": [
        {
          text: "Getting Started",
          items: [
            { text: "Introduction", link: "/guide/introduction" },
            { text: "Installation", link: "/guide/installation" },
            { text: "Quick Start", link: "/guide/quickstart" },
            { text: "Hello World", link: "/guide/hello-world" },
            { text: "Project Setup", link: "/guide/project-setup" }
          ]
        }
      ],
      "/language/": [
        {
          text: "Language Basics",
          items: [
            { text: "Syntax", link: "/language/syntax" },
            { text: "Variables", link: "/language/variables" },
            { text: "Constants", link: "/language/constants" },
            { text: "Data Types", link: "/language/data-types" },
            { text: "Operators", link: "/language/operators" },
            { text: "Comments", link: "/language/comments" },
            { text: "Input and Output", link: "/language/input-output" }
          ]
        }
      ],
      "/control-flow/": [
        {
          text: "Control Flow",
          items: [
            { text: "If / Else", link: "/control-flow/if-else" },
            { text: "For Loops", link: "/control-flow/for-loops" },
            { text: "While Loops", link: "/control-flow/while-loops" },
            { text: "Break", link: "/control-flow/break" },
            { text: "Continue", link: "/control-flow/continue" }
          ]
        }
      ],
      "/functions/": [
        {
          text: "Functions",
          items: [
            { text: "Declaration", link: "/functions/declaration" },
            { text: "Parameters", link: "/functions/parameters" },
            { text: "Return Values", link: "/functions/return-values" },
            { text: "Recursion", link: "/functions/recursion" },
            { text: "Closures", link: "/functions/closures" }
          ]
        }
      ],
      "/data-structures/": [
        {
          text: "Data Structures",
          items: [
            { text: "Arrays", link: "/data-structures/arrays" },
            { text: "Objects", link: "/data-structures/objects" },
            { text: "Strings", link: "/data-structures/strings" },
            { text: "Classes", link: "/data-structures/classes" }
          ]
        }
      ],
      "/advanced/": [
        {
          text: "Advanced",
          items: [
            { text: "Modules", link: "/advanced/modules" },
            { text: "Error Handling", link: "/advanced/error-handling" },
            { text: "Scope", link: "/advanced/scope" },
            { text: "Runtime Architecture", link: "/advanced/runtime-architecture" },
            { text: "Standard Library", link: "/advanced/standard-library" }
          ]
        }
      ],
      "/cli/": [
        {
          text: "CLI",
          items: [
            { text: "Installation", link: "/cli/installation" },
            { text: "Commands", link: "/cli/commands" },
            { text: "REPL", link: "/cli/repl" },
            { text: "Debugging", link: "/cli/debugging" },
            { text: "Configuration", link: "/cli/configuration" }
          ]
        }
      ],
      "/contributing/": [
        {
          text: "Contributing",
          items: [
            { text: "Development Setup", link: "/contributing/development-setup" },
            { text: "Architecture", link: "/contributing/architecture" },
            { text: "Testing", link: "/contributing/testing" },
            { text: "Contribution Guidelines", link: "/contributing/contribution-guidelines" }
          ]
        }
      ]
    },

    nav: [
      { text: "Guide", link: "/guide/introduction" },
      { text: "Language", link: "/language/syntax" },
      { text: "CLI", link: "/cli/commands" },
      { text: "Standard Library", link: "/advanced/standard-library" },
      { text: "Contributing", link: "/contributing/development-setup" }
    ]
  }
});
