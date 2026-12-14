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

  function toggleTerrain(): void {
    if (!map) return;
    terrainOn = !terrainOn;
    setTerrainEnabled(map, terrainOn);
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
      await created.ready;
      if (!destroyed) {
        terrainOn = isTerrainEnabled(created.map);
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
  <header class="overlay">
    <div>
      <p class="eyebrow">Bavarian Alps</p>
      <h1>Alpine Weather Map</h1>
      <p class="sub">Terrain-aware weather model, not station dots.</p>
    </div>
    <div class="controls">
      <button
        type="button"
        class="toggle"
        aria-pressed={terrainOn}
        onclick={toggleTerrain}
        disabled={!map}
      >
        {terrainOn ? "Terrain on" : "Terrain off"}
      </button>
    </div>
  </header>

  <div class="map" bind:this={container} data-testid="map"></div>

  <div class="legend overlay" aria-label="Map legend">
    <p class="legend-title">Layers</p>
    <ul>
      <li><span class="swatch hillshade"></span>Hillshade / 3D terrain</li>
      <li><span class="swatch weather"></span>Weather hexagons (next)</li>
      <li><span class="swatch stations"></span>Reference stations (next)</li>
    </ul>
    {#if basemapStatus === "fallback"}
      <p class="notice" role="status">
        Basemap unavailable{basemapError ? `: ${basemapError}` : ""}. Showing
        fallback background; weather data can still load.
      </p>
    {/if}
  </div>
</div>

<style>
  :global(html, body, #app) {
    margin: 0;
    height: 100%;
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
    height: 100%;
    min-height: 100vh;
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

  header {
    position: absolute;
    top: 12px;
    left: 12px;
    z-index: 2;
    display: flex;
    gap: 16px;
    align-items: flex-start;
    justify-content: space-between;
    max-width: min(420px, calc(100vw - 24px));
    padding: 12px 14px;
  }

  .eyebrow {
    margin: 0 0 2px;
    font-size: 0.72rem;
    font-weight: 700;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: #5a6472;
  }

  h1 {
    margin: 0;
    font-size: 1.2rem;
    line-height: 1.2;
    letter-spacing: -0.01em;
  }

  .sub {
    margin: 4px 0 0;
    font-size: 0.82rem;
    color: #4f5967;
  }

  .controls {
    flex-shrink: 0;
  }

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

  .toggle:hover:enabled {
    background: #f0f3f6;
  }

  .toggle:disabled {
    opacity: 0.6;
    cursor: default;
  }

  .legend {
    position: absolute;
    left: 12px;
    bottom: 28px;
    z-index: 2;
    padding: 10px 12px;
    font-size: 0.78rem;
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

  @media (max-width: 640px) {
    header {
      gap: 10px;
      padding: 10px 12px;
    }

    h1 {
      font-size: 1.05rem;
    }

    .sub {
      display: none;
    }

    .legend {
      bottom: 24px;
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

    .eyebrow,
    .legend-title {
      color: #a8b3c2;
    }

    .sub {
      color: #b8c2cf;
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
