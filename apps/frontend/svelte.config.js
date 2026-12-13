import { vitePreprocess } from "@sveltejs/vite-plugin-svelte";

/** TypeScript inside components is compiled by Vite (ADR-0016). */
export default {
  preprocess: vitePreprocess(),
};
