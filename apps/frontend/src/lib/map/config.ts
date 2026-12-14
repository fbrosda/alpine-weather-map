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

/** Bavarian Alps: centred on the Karwendel/Wetterstein area. */
export const INITIAL_VIEW = {
  center: [11.4, 47.45] as [number, number],
  zoom: 9,
  pitch: 45,
  bearing: -20,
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
  maxzoom: 12,
  attribution: "© Mapterhorn",
};

export const HILLSHADE_LAYER = {
  id: HILLSHADE_LAYER_ID,
  type: "hillshade" as const,
  source: MAPTERHORN_SOURCE_ID,
  paint: {
    "hillshade-illumination-direction": 315,
    "hillshade-illumination-anchor": "map" as const,
    "hillshade-exaggeration": 0.3,
    "hillshade-shadow-color": "#5a5a5a",
    "hillshade-highlight-color": "#ffffff",
    "hillshade-accent-color": "#6b8f71",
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
