import tseslint from "typescript-eslint";
import hooks from "eslint-plugin-react-hooks";
export default [
  {
    ignores: [
      "node_modules/**",
      ".next*/**",
      "data/**",
      "convex/_generated/**",
      "convex/domain_validators.ts",
      "docs/audits/**",
    ],
  },
  {
    files: [
      "app/**/*.{ts,tsx}",
      "components/**/*.{ts,tsx}",
      "lib/**/*.ts",
      "convex/**/*.ts",
    ],
    languageOptions: {
      parser: tseslint.parser,
      parserOptions: {
        ecmaVersion: "latest",
        sourceType: "module",
        ecmaFeatures: { jsx: true },
      },
    },
    rules: {
      "no-unreachable": "error",
      "no-unsafe-finally": "error",
      "no-dupe-args": "error",
      "no-dupe-keys": "error",
      "no-dupe-else-if": "error",
      "no-fallthrough": "error",
      "valid-typeof": "error",
      "use-isnan": "error",
      "no-constant-binary-expression": "error",
    },
  },
  {
    files: ["components/**/*.{ts,tsx}", "app/**/*.tsx"],
    plugins: { "react-hooks": hooks },
    rules: {
      "react-hooks/rules-of-hooks": "error",
      "react-hooks/exhaustive-deps": "error",
    },
  },
  {
    files: ["components/**/*.{ts,tsx}"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            "node:*",
            "@/lib/backend",
            "@/lib/operation-server",
            "@/lib/workspace-scope",
            "**/convex/store",
            "**/convex/_generated/server",
          ],
        },
      ],
    },
    ignores: ["components/workspace-page.tsx"],
  },
  {
    files: ["convex/**/*.ts"],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            "next/*",
            "better-sqlite3",
            "sqlite3",
            "@/lib/backend",
            "../lib/backend",
          ],
        },
      ],
    },
  },
];
