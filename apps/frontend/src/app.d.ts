/**
 * Svelte 5 component imports. The language server and `svelte-check` provide
 * real per-component types; this declaration only satisfies plain `tsc`
 * (ADR-0016).
 */
declare module "*.svelte" {
  import type { Component } from "svelte";
  const component: Component;
  export default component;
}
