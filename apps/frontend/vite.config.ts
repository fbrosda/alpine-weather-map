import { svelte } from "@sveltejs/vite-plugin-svelte";
import { defineConfig } from "vite";

/**
 * The dev server mirrors the deployment shape: loopback only, and the API is
 * proxied so the browser talks to one origin with no CORS setup (ADR-0014).
 * MapLibre and the basemap arrive with `feat/map-shell` (ADR-0015), not here.
 */
export default defineConfig({
  plugins: [svelte()],
  server: {
    host: "127.0.0.1",
    port: 5173,
    strictPort: true,
    // Published through Tailscale Serve (README), which forwards the tailnet
    // host name; Vite rejects unknown hosts with 403 without this.
    allowedHosts: [".ts.net"],
    proxy: {
      "/api": "http://127.0.0.1:3000",
      "/healthz": "http://127.0.0.1:3000",
    },
  },
  preview: {
    host: "127.0.0.1",
    port: 4173,
    strictPort: true,
  },
});
