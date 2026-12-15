import js from "@eslint/js";
import prettier from "eslint-config-prettier";
import svelte from "eslint-plugin-svelte";
import globals from "globals";
import tseslint from "typescript-eslint";

export default tseslint.config(
  {
    ignores: [
      "**/node_modules/**",
      "**/dist/**",
      "**/coverage/**",
      "apps/backend/data/**",
      "test-results/**",
      "playwright-report/**",
      // Vendored MapLibre worker is copied verbatim, not our source.
      "apps/frontend/public/assets/maplibre-gl-worker.mjs",
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  ...svelte.configs.recommended,
  {
    files: ["**/*.svelte"],
    languageOptions: {
      parserOptions: {
        parser: tseslint.parser,
      },
    },
  },
  {
    files: [
      "eslint.config.js",
      "**/*.config.{js,mjs,cjs,ts}",
      "packages/**/*.{js,mjs,cjs,ts}",
      "apps/backend/**/*.{js,mjs,cjs,ts}",
    ],
    languageOptions: {
      globals: { ...globals.node },
    },
  },
  {
    files: ["apps/frontend/src/**/*.{js,ts}", "**/*.svelte"],
    languageOptions: {
      globals: { ...globals.browser },
    },
  },
  prettier,
);
