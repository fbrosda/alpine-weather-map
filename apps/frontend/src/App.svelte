<script lang="ts">
  import "maplibre-gl/dist/maplibre-gl.css";
  import { onMount } from "svelte";
  import type { Map as MapLibreMap } from "maplibre-gl";
  import {
    createMap,
    isTerrainEnabled,
    setTerrainEnabled,
    type MapShell,
  } from "./lib/map/index.js";

  let container: HTMLDivElement | undefined = $state();
  let map: MapLibreMap | undefined = $state();
  let terrainOn = $state(true);
  let basemapStatus: "loading" | "ready" | "fallback" = $state("loading");
  let basemapError: string | undefined = $state();
  let mapError: string | undefined = $state();
  let menuOpen = $state(false);

  function toggleTerrain(): void {
    if (!map) return;
    terrainOn = !terrainOn;
    setTerrainEnabled(map, terrainOn);
  }

  function toggleMenu(): void {
    menuOpen = !menuOpen;
  }

  onMount(() => {
    let shell: MapShell | undefined;
    let destroyed = false;

    void (async () => {
      if (!container) return;
      const created = await createMap({
        container,
        onBasemapFallback: (error) => {
          basemapStatus = "fallback";
          basemapError =
            error instanceof Error
              ? error.message
              : "Basemap could not be loaded.";
        },
      });

      if (destroyed) {
        created.destroy();
        return;
      }

      shell = created;
      map = created.map;
      created.map.on("error", (e) => {
        const msg = (e as { error?: unknown }).error;
        mapError =
          msg instanceof Error ? msg.message : String(msg ?? "map error");
        console.error("map error", msg);
      });
      await created.ready;
      if (!destroyed) {
        terrainOn = isTerrainEnabled(created.map); // true: terrain on at a flat camera
        if (basemapStatus !== "fallback") {
          basemapStatus = "ready";
        }
      }
    })();

    return () => {
      destroyed = true;
      map = undefined;
      shell?.destroy();
    };
  });
</script>

<div class="app">
  <header class="topbar overlay">
    <h1>Alpine Weather Map</h1>
    <button
      type="button"
      class="menu-button"
      aria-expanded={menuOpen}
      aria-controls="map-menu"
      onclick={toggleMenu}
    >
      {menuOpen ? "Close" : "Menu"}
    </button>
  </header>

  {#if menuOpen}
    <div id="map-menu" class="menu overlay" aria-label="Map menu">
      <p class="legend-title">Layers</p>
      <ul>
        <li><span class="swatch hillshade"></span>Hillshade / 3D terrain</li>
        <li><span class="swatch weather"></span>Weather hexagons (next)</li>
        <li><span class="swatch stations"></span>Reference stations (next)</li>
      </ul>
      <div class="menu-row">
        <span>3D terrain</span>
        <button
          type="button"
          class="toggle"
          aria-pressed={terrainOn}
          onclick={toggleTerrain}
          disabled={!map}
        >
          {terrainOn ? "On" : "Off"}
        </button>
      </div>
      {#if basemapStatus !== "ready"}
        <p class="notice subtle" role="status">Status: {basemapStatus}</p>
      {/if}
      {#if basemapError}
        <p class="notice" role="status">Basemap: {basemapError}</p>
      {/if}
      {#if mapError}
        <p class="notice" role="status">Map: {mapError}</p>
      {/if}
      {#if basemapStatus === "fallback"}
        <p class="notice" role="status">
          Showing fallback background; weather data can still load.
        </p>
      {/if}
    </div>
  {/if}

  <div class="map" bind:this={container} data-testid="map"></div>
</div>

<style>
  :global(html, body, #app) {
    margin: 0;
    height: 100%;
  }

  :global(body) {
    min-height: 100dvh;
  }

  :global(body) {
    font-family:
      system-ui,
      -apple-system,
      "Segoe UI",
      sans-serif;
    color: #1d2330;
    background: #d8dbe0;
  }

  .app {
    position: relative;
    height: 100vh;
    min-height: 100vh;
    height: 100dvh;
    min-height: 100dvh;
    overflow: hidden;
  }

  .map {
    position: absolute;
    inset: 0;
  }

  .overlay {
    background: rgba(250, 251, 252, 0.92);
    border: 1px solid rgba(29, 35, 48, 0.12);
    border-radius: 10px;
    box-shadow: 0 6px 24px rgba(29, 35, 48, 0.1);
    backdrop-filter: blur(6px);
  }

  /* Keep our UI above MapLibre controls on small screens. */
  .topbar.overlay,
  .menu.overlay {
    z-index: 10;
  }

  .topbar {
    position: absolute;
    top: 12px;
    left: 12px;
    display: flex;
    gap: 12px;
    align-items: center;
    justify-content: space-between;
    padding: 10px 12px;
    max-width: min(420px, calc(100vw - 24px));
  }

  h1 {
    margin: 0;
    font-size: 1.05rem;
    line-height: 1.2;
    letter-spacing: -0.01em;
  }

  .menu-button,
  .toggle {
    font: inherit;
    font-size: 0.78rem;
    padding: 6px 10px;
    border-radius: 7px;
    border: 1px solid rgba(29, 35, 48, 0.2);
    background: #fff;
    color: #1d2330;
    cursor: pointer;
  }

  .menu-button:hover,
  .toggle:hover:enabled {
    background: #f0f3f6;
  }

  .toggle:disabled {
    opacity: 0.6;
    cursor: default;
  }

  .menu {
    position: absolute;
    top: 64px;
    left: 12px;
    padding: 10px 12px;
    font-size: 0.78rem;
    min-width: 220px;
    max-width: min(320px, calc(100vw - 24px));
  }

  .legend-title {
    margin: 0 0 6px;
    font-weight: 700;
    color: #4f5967;
  }

  ul {
    list-style: none;
    margin: 0;
    padding: 0;
    display: grid;
    gap: 4px;
  }

  li {
    display: flex;
    align-items: center;
    gap: 8px;
  }

  .menu-row {
    margin-top: 10px;
    padding-top: 8px;
    border-top: 1px solid rgba(29, 35, 48, 0.1);
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .swatch {
    width: 12px;
    height: 12px;
    border-radius: 3px;
    border: 1px solid rgba(29, 35, 48, 0.18);
    flex-shrink: 0;
  }

  .swatch.hillshade {
    background: linear-gradient(135deg, #f2f2f2, #8a8a8a);
  }

  .swatch.weather {
    background: rgba(70, 130, 180, 0.35);
  }

  .swatch.stations {
    background: #fff;
    border-radius: 999px;
  }

  .notice {
    margin: 8px 0 0;
    padding-top: 8px;
    border-top: 1px solid rgba(29, 35, 48, 0.1);
    color: #7a3e00;
    line-height: 1.35;
  }

  .notice.subtle {
    color: #5a6472;
  }

  /* Attribution sits on the very bottom edge; lift the scale control so the
     two never overlap on narrow screens. */
  :global(.maplibregl-ctrl-bottom-right) {
    bottom: 0;
  }

  :global(.maplibregl-ctrl-bottom-left) {
    bottom: 24px;
  }

  @media (max-width: 640px) {
    .topbar {
      max-width: calc(100vw - 84px);
    }

    .menu {
      top: 60px;
      max-width: calc(100vw - 84px);
    }
  }

  @media (prefers-color-scheme: dark) {
    :global(body) {
      color: #e8ecf1;
      background: #1a1f27;
    }

    .overlay {
      background: rgba(28, 33, 41, 0.92);
      border-color: rgba(232, 236, 241, 0.12);
      box-shadow: 0 6px 24px rgba(0, 0, 0, 0.28);
    }

    .legend-title,
    .notice.subtle {
      color: #a8b3c2;
    }

    .toggle {
      background: #2a313c;
      color: #e8ecf1;
      border-color: rgba(232, 236, 241, 0.18);
    }

    .toggle:hover:enabled {
      background: #343d4a;
    }

    .notice {
      color: #ffcc80;
      border-top-color: rgba(232, 236, 241, 0.12);
    }
  }
</style>
