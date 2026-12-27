import js from "@eslint/js";
import eslintPluginPrettier from "eslint-plugin-prettier/recommended";
import globals from "globals";
import reactHooks from "eslint-plugin-react-hooks";
import reactRefresh from "eslint-plugin-react-refresh";
import tseslint from "typescript-eslint";

// The interface is in English and Vietnamese, so its text lives in `src/lib/*-i18n.ts`, not in JSX.
// Text is fine where the code already picks a language: under an `en` / `vi` key, or in a ternary
// on `locale`. Single words are left alone, because most of them are names (Edico, IEEE, PDF).
const VIETNAMESE = "[\\u00C0-\\u00D6\\u00D8-\\u00F6\\u00F8-\\u1EF9]";
const SEVERAL_WORDS = "[A-Za-z]{2,}[ ]+[A-Za-z]{2,}";
const NOT_PAIRED = ':not(Property[key.name=/^(en|vi)$/] *):not([test.left.name="locale"] *)';
const oneLanguageText = [
  {
    selector: `JSXText[value=/${VIETNAMESE}|${SEVERAL_WORDS}/]${NOT_PAIRED}`,
    message: "Text in one language: move it to a *-i18n.ts module, in English and Vietnamese",
  },
  {
    // Values that read the same in both languages are left out: the assistant's name, URLs, e-mails.
    selector: `JSXAttribute[name.name=/^(title|aria-label|alt|placeholder)$/] > Literal[value=/^(?!https?:|Dico$)(?!.*@).*[A-Za-z\\u00C0-\\u1EF9]{3}/]${NOT_PAIRED}`,
    message: "Label in one language: move it to a *-i18n.ts module, in English and Vietnamese",
  },
];

// Copy uses commas, colons and full stops. A dash on its own ("—") still marks an empty value.
const LONG_DASH = "\\u2014";
const LONG_DASH_BY_WORDS = `/${LONG_DASH}.*[A-Za-z]|[A-Za-z].*${LONG_DASH}/`;
const longDash = [
  `Literal[value=${LONG_DASH_BY_WORDS}]`,
  `TemplateElement[value.raw=${LONG_DASH_BY_WORDS}]`,
  `TemplateElement[value.raw=/^ ${LONG_DASH} $/]`,
  `JSXText[value=/${LONG_DASH}/]`,
].map((selector) => ({
  selector,
  message: "No long dash in copy: use a comma, a colon or a new sentence",
}));

export default tseslint.config(
  { ignores: ["dist", ".output", ".vinxi"] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended],
    files: ["**/*.{ts,tsx}"],
    languageOptions: {
      ecmaVersion: 2020,
      globals: globals.browser,
    },
    plugins: {
      "react-hooks": reactHooks,
      "react-refresh": reactRefresh,
    },
    rules: {
      // Classic hook rules only. react-hooks 7's recommended preset also enables the React
      // Compiler rules (set-state-in-effect, refs, …); adopting those is a separate refactor.
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "warn",
      "no-restricted-imports": [
        "error",
        {
          paths: [
            {
              name: "react-markdown",
              importNames: ["default", "Markdown", "MarkdownAsync", "MarkdownHooks"],
              message:
                "AI text goes through `AiMarkdown` (`@/components/ai-markdown`): it never loads an image a planted instruction asked for.",
            },
            {
              name: "server-only",
              message:
                "TanStack Start does not use the Next.js `server-only` package. Rename the module to `*.server.ts` or mark it with `@tanstack/react-start/server-only`.",
            },
          ],
        },
      ],
      "react-refresh/only-export-components": ["warn", { allowConstantExport: true }],
      // An unused name is dead code or a feature that lost its wiring. A leading `_` keeps one on purpose.
      "@typescript-eslint/no-unused-vars": [
        "error",
        { argsIgnorePattern: "^_", varsIgnorePattern: "^_", ignoreRestSiblings: true },
      ],
    },
  },
  {
    // File routes export `Route` next to their local page components. TanStack Router's Vite
    // plugin code-splits those components into their own modules, so Fast Refresh still works;
    // eslint-plugin-react-refresh >= 0.5 can't see that and flags every local component.
    files: ["src/routes/**/*.tsx"],
    rules: { "react-refresh/only-export-components": "off" },
  },
  {
    files: ["src/components/ai-markdown.tsx"],
    rules: { "no-restricted-imports": "off" },
  },
  {
    files: ["src/**/*.{ts,tsx}"],
    ignores: [
      "src/**/*.test.{ts,tsx}",
      // Requests written for the AI model, not for readers.
      "src/lib/citation-prompts.ts",
      "src/lib/logic-audit.ts",
    ],
    rules: { "no-restricted-syntax": ["error", ...longDash] },
  },
  {
    files: ["src/**/*.tsx"],
    ignores: [
      // The sample manuscript drawn on the landing page, and example values in the admin form.
      "src/components/marketing/hero-figure.tsx",
      "src/components/admin/admin-templates-panel.tsx",
    ],
    rules: { "no-restricted-syntax": ["error", ...oneLanguageText, ...longDash] },
  },
  eslintPluginPrettier,
);
