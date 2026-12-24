import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

// ─── UI guard rails (REDESIGN.md §3.5) ───────────────────────────────────────
// HeroUI, React Aria and Lucide only, theme tokens only. The migration is
// finished, so these hold for every UI file; the packages they name are gone.
const UI = ["app/**/*.{ts,tsx}", "components/**/*.{ts,tsx}", "contexts/**/*.{ts,tsx}", "hooks/**/*.{ts,tsx}", "lib/**/*.{ts,tsx}"];

const PALETTE =
  "(?:^|\\s|:)(?:bg|text|border|ring|fill|stroke|from|via|to|outline|divide|shadow|decoration|placeholder|caret|accent)-(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose|white|black)(?:-\\d{2,3})?(?:\\x2F\\d+)?(?:\\s|$)|#[0-9a-fA-F]{3,8}\\b";

const PALETTE_MESSAGE =
  "No palette, white/black overlay or hex colours: use theme tokens (bg-surface, text-muted).";

const uiRules = {
  files: UI,
  rules: {
    "no-restricted-imports": [
      "error",
      {
        patterns: [
          { group: ["@radix-ui/*", "radix-ui", "cmdk", "vaul", "react-day-picker"], message: "Use HeroUI, or React Aria where HeroUI has no component." },
          { group: ["sonner"], message: "Use HeroUI Toast." },
          { group: ["@tabler/icons-react"], message: "Lucide only (REDESIGN.md §3.1)." },
        ],
      },
    ],
    "no-restricted-syntax": [
      "error",
      {
        selector: "JSXOpeningElement[name.name=/^(button|input|select|textarea|table)$/]",
        message: "Use the HeroUI component, or register a custom one (REDESIGN.md §3.6).",
      },
      {
        selector: `JSXAttribute[name.name='className'] Literal[value=/${PALETTE}/]`,
        message: PALETTE_MESSAGE,
      },
      {
        selector: `JSXAttribute[name.name='className'] TemplateElement[value.raw=/${PALETTE}/]`,
        message: PALETTE_MESSAGE,
      },
      {
        // Any string, not only className: tones are often kept in lookup tables.
        selector: "Literal[value=/(?:^|\\s|:)text-danger(?:\\s|$)/]",
        message: "Red text is text-danger-soft-foreground; --danger fails contrast as text (REDESIGN.md §3.4).",
      },
    ],
  },
};

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
  ]),
  {
    rules: {
      // React Compiler advice. The compiler is off, and most hits are hooks that
      // load data on mount: worth reading, not worth failing on.
      "react-hooks/set-state-in-effect": "warn",
      "react-hooks/immutability": "warn",
      "react-hooks/preserve-manual-memoization": "warn",
      // `{ secret: _secret, ...rest }` is how a field is kept out of a response.
      "@typescript-eslint/no-unused-vars": ["warn", { ignoreRestSiblings: true }],
    },
  },
  {
    // Plain Node scripts, run by hand; next.config loads its analyzer the same way.
    files: ["scripts/**", "next.config.ts"],
    rules: { "@typescript-eslint/no-require-imports": "off" },
  },
  uiRules,
]);

export default eslintConfig;
