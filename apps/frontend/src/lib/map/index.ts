export {
  BASEMAP_STYLE_URL,
  INITIAL_VIEW,
  MAPTERHORN_SOURCE_ID,
  HILLSHADE_LAYER_ID,
  REQUIRED_ATTRIBUTION,
  FALLBACK_STYLE,
} from "./config.js";
export { applyHillshade, isBasemapLayer } from "./style.js";
export {
  createMap,
  resolveStyle,
  setTerrainEnabled,
  isTerrainEnabled,
} from "./createMap.js";
export type { CreateMapOptions, MapShell } from "./createMap.js";
