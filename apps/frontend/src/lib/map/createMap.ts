import {
  AttributionControl,
  Map as MapLibreMap,
  NavigationControl,
  ScaleControl,
  setWorkerUrl,
  type StyleSpecification,
} from "maplibre-gl";

let workerConfigured = false;
function ensureWorker(): void {
  if (workerConfigured || typeof window === "undefined") return;
  // Stable same-origin path; copied into public/assets and served from dist/assets.
  setWorkerUrl("/assets/maplibre-gl-worker.mjs");
  workerConfigured = true;
}
import {
  BASEMAP_STYLE_URL,
  FALLBACK_STYLE,
  HILLSHADE_LAYER_ID,
  INITIAL_VIEW,
  MAPTERHORN_SOURCE_ID,
} from "./config.js";
import { applyHillshade } from "./style.js";

export interface CreateMapOptions {
  container: HTMLElement;
  styleUrl?: string;
  /** Injected for tests; defaults to the global fetch. */
  fetchStyle?: typeof fetch;
  /** Called when the basemap cannot be loaded and the fallback is used. */
  onBasemapFallback?: (error: unknown) => void;
}

export interface MapShell {
  map: MapLibreMap;
  /** Resolves when the initial style (real or fallback) is loaded. */
  ready: Promise<void>;
  destroy: () => void;
}

/**
 * Load the basemap style JSON ourselves so a fetch/parse failure degrades to a
 * grey background instead of an empty/broken MapLibre default. The weather
 * layer can render on the fallback (ADR-0015).
 */
export async function resolveStyle(
  styleUrl: string,
  fetchStyle: typeof fetch = fetch,
): Promise<{
  style: StyleSpecification | string;
  degraded: boolean;
  error?: unknown;
}> {
  try {
    const response = await fetchStyle(styleUrl);
    if (!response.ok) {
      throw new Error(
        `Basemap style request failed: ${response.status} ${response.statusText}`,
      );
    }
    const style = (await response.json()) as StyleSpecification;
    return { style: applyHillshade(style), degraded: false };
  } catch (error) {
    return { style: FALLBACK_STYLE, degraded: true, error };
  }
}

function addTerrain(map: MapLibreMap): void {
  if (!map.getSource(MAPTERHORN_SOURCE_ID)) return;
  map.setTerrain({ source: MAPTERHORN_SOURCE_ID, exaggeration: 1 });
}

function removeTerrain(map: MapLibreMap): void {
  // setTerrain(null) clears the 3D mesh; hillshade remains a paint-only layer.
  (map as MapLibreMap & { setTerrain: (value: null) => void }).setTerrain(null);
}

export async function createMap(options: CreateMapOptions): Promise<MapShell> {
  ensureWorker();
  const styleUrl = options.styleUrl ?? BASEMAP_STYLE_URL;
  const { style, degraded, error } = await resolveStyle(
    styleUrl,
    options.fetchStyle,
  );

  if (degraded) {
    options.onBasemapFallback?.(error);
  }

  const map = new MapLibreMap({
    container: options.container,
    style,
    center: [...INITIAL_VIEW.center],
    zoom: INITIAL_VIEW.zoom,
    pitch: INITIAL_VIEW.pitch,
    bearing: INITIAL_VIEW.bearing,
    maxPitch: INITIAL_VIEW.maxPitch,
    attributionControl: false,
  });

  map.addControl(new NavigationControl({ visualizePitch: true }), "top-right");
  map.addControl(new ScaleControl({ unit: "metric" }), "bottom-left");
  map.addControl(
    new AttributionControl({
      compact: false,
      // Source attribution already includes Mapterhorn; add the required
      // basemap credits that the OpenFreeMap style omits.
      customAttribution:
        '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors © <a href="https://openmaptiles.org/">OpenMapTiles</a>',
    }),
    "bottom-right",
  );

  const ready = new Promise<void>((resolve) => {
    map.once("load", () => {
      // Flat camera, but terrain + hillshade are on by default (ADR-0015).
      // The menu toggle switches to the flat-map debug/low-end view.
      if (!degraded && map.getSource(MAPTERHORN_SOURCE_ID)) {
        addTerrain(map);
      }
      resolve();
    });
  });

  return {
    map,
    ready,
    destroy: () => {
      map.remove();
    },
  };
}

/** Toggle 3D terrain + hillshade visibility (ADR-0015 debug/low-end toggle). */
export function setTerrainEnabled(map: MapLibreMap, enabled: boolean): void {
  if (enabled) {
    if (map.getLayer(HILLSHADE_LAYER_ID)) {
      map.setLayoutProperty(HILLSHADE_LAYER_ID, "visibility", "visible");
    }
    if (map.getSource(MAPTERHORN_SOURCE_ID)) {
      addTerrain(map);
    }
    return;
  }

  if (map.getLayer(HILLSHADE_LAYER_ID)) {
    map.setLayoutProperty(HILLSHADE_LAYER_ID, "visibility", "none");
  }
  if (map.getTerrain()) {
    removeTerrain(map);
  }
}

export function isTerrainEnabled(map: MapLibreMap): boolean {
  return Boolean(map.getTerrain());
}
