import tseslint from "typescript-eslint";
import react from "eslint-plugin-react";
import reactHooks from "eslint-plugin-react-hooks";
import globals from "globals";

export default tseslint.config(
  { ignores: ["dist/**", "node_modules/**"] },
  tseslint.configs.recommended,
  {
    files: ["**/*.{ts,tsx}"],
    plugins: { react, "react-hooks": reactHooks },
    languageOptions: {
      globals: { ...globals.browser, ...globals.node },
    },
    settings: { react: { version: "19" } },
    rules: {
      ...react.configs.flat["jsx-runtime"].rules,
      // react-hooks/purity (in this recommended set) flags impure calls
      // like Date.now()/Math.random() during render — exactly what causes
      // SSR/client hydration mismatches. See CLAUDE.md's SSR/hydration note.
      ...reactHooks.configs.recommended.rules,
      // Mirrors tsconfig.json's own "some stricter flags (disabled by
      // default)" section — noUnusedLocals/noUnusedParameters are off there.
      "@typescript-eslint/no-unused-vars": "off",
      "@typescript-eslint/no-explicit-any": "off",
    },
  },
);
