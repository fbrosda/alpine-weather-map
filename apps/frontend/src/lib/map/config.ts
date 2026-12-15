/**
 * Map configuration for the frontend shell (ADR-0015).
 *
 * The basemap style is configuration, not code: tests and offline development
 * point VITE_BASEMAP_STYLE_URL at a local fixture style so no OpenFreeMap or
 * Mapterhorn request is made.
 */

export const DEFAULT_BASEMAP_STYLE_URL =
  "https://tiles.openfreemap.org/styles/positron";

export const BASEMAP_STYLE_URL: string =
  import.meta.env.VITE_BASEMAP_STYLE_URL?.trim() || DEFAULT_BASEMAP_STYLE_URL;

/** Bavarian Alps: centred on the Allgäu in a flat, north-up view. */
export const INITIAL_VIEW = {
  // Allgäu (Bavarian Alps) in 2D by default.
  center: [10.28, 47.52] as [number, number],
  zoom: 9.2,
  pitch: 0,
  bearing: 0,
  maxPitch: 80,
} as const;

export const MAPTERHORN_SOURCE_ID = "mapterhorn-dem";
export const HILLSHADE_LAYER_ID = "terrain-hillshade";

/**
 * Mapterhorn Terrarium DEM (ADR-0007, ADR-0015). One source feeds both the 3D
 * terrain mesh and the hillshade illumination layer.
 */
export const MAPTERHORN_DEM_SOURCE = {
  type: "raster-dem" as const,
  url: "https://tiles.mapterhorn.com/tilejson.json",
  tileSize: 512,
  encoding: "terrarium" as const,
  // Mapterhorn serves DEM tiles to z17; keep source max higher than ADR's
  // conservative display note so hillshade retains detail at high zoom.
  maxzoom: 17,
  attribution: "© Mapterhorn",
};

export const HILLSHADE_LAYER = {
  id: HILLSHADE_LAYER_ID,
  type: "hillshade" as const,
  source: MAPTERHORN_SOURCE_ID,
  paint: {
    "hillshade-illumination-direction": 315,
    "hillshade-illumination-anchor": "map" as const,
    // Tuned for readable relief without washing out labels/weather overlays.
    "hillshade-exaggeration": [
      "interpolate",
      ["linear"],
      ["zoom"],
      8,
      0.25,
      11,
      0.45,
      14,
      0.6,
    ],
    "hillshade-shadow-color": "#3f3f3f",
    "hillshade-highlight-color": "#ffffff",
    "hillshade-accent-color": "#5f7f67",
  },
};

/** Visible attribution required by ADR-0015 / data licences. */
export const REQUIRED_ATTRIBUTION =
  '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors ' +
  '© <a href="https://openmaptiles.org/">OpenMapTiles</a> © <a href="https://mapterhorn.com/attribution">Mapterhorn</a>';

/**
 * Grey fallback used when the basemap style cannot be loaded. The weather
 * layer (future) must still be able to render on top of this background.
 */
export const FALLBACK_STYLE = {
  version: 8 as const,
  name: "fallback",
  sources: {},
  layers: [
    {
      id: "background",
      type: "background" as const,
      paint: { "background-color": "#d8dbe0" },
    },
  ],
};
