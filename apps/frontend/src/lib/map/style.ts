import type { StyleSpecification } from "maplibre-gl";
import {
  HILLSHADE_LAYER,
  HILLSHADE_LAYER_ID,
  MAPTERHORN_DEM_SOURCE,
  MAPTERHORN_SOURCE_ID,
  REQUIRED_ATTRIBUTION,
} from "./config.js";

const BASEMAP_SOURCE_IDS = new Set([
  "openmaptiles",
  "openfreemap",
  "maptiler_planet",
  "ne2_shaded",
]);

/** True when the layer comes from the basemap vector tiles, not our overlays. */
export function isBasemapLayer(layer: { source?: string }): boolean {
  return (
    typeof layer.source === "string" && BASEMAP_SOURCE_IDS.has(layer.source)
  );
}

function isLineLayer(layer: { type?: string }): boolean {
  return layer.type === "line";
}

type AnyLayer = NonNullable<StyleSpecification["layers"]>[number];

function hasSource(layer: AnyLayer): layer is AnyLayer & { source: string } {
  return "source" in layer && typeof layer.source === "string";
}

/**
 * Insert Mapterhorn hillshade and enforce the ADR-0015 layer order:
 *   water/landcover (basemap fills) -> hillshade -> roads/boundaries -> labels
 *   -> (future) weather hexagons -> legend.
 *
 * Hillshade is placed before the first basemap line layer so it sits above the
 * flat fills but below linework and labels. Stock OpenFreeMap styles already
 * place roads/boundaries before labels; we preserve their relative order.
 */
export function applyHillshade(style: StyleSpecification): StyleSpecification {
  const layers = (style.layers ?? []).filter(
    (layer) => layer.id !== HILLSHADE_LAYER_ID,
  );

  const firstLine = layers.findIndex(
    (layer) => hasSource(layer) && isBasemapLayer(layer) && isLineLayer(layer),
  );
  const insertAt = firstLine === -1 ? layers.length : firstLine;

  const hillshade = {
    ...HILLSHADE_LAYER,
  } as StyleSpecification["layers"][number];
  const nextLayers = [
    ...layers.slice(0, insertAt),
    hillshade,
    ...layers.slice(insertAt),
  ];

  return {
    ...style,
    sources: {
      ...style.sources,
      [MAPTERHORN_SOURCE_ID]:
        MAPTERHORN_DEM_SOURCE as StyleSpecification["sources"][string],
    },
    layers: nextLayers,
  };
}

export function withRequiredAttribution(
  control: { options?: { customAttribution?: string | string[] } } & Record<
    string,
    unknown
  >,
): void {
  // MapLibre merges customAttribution with source attributions.
  // We ensure the required credits are present even if a style omits them.
  const existing = control.options?.customAttribution;
  const parts = Array.isArray(existing) ? existing : existing ? [existing] : [];
  if (!parts.includes(REQUIRED_ATTRIBUTION)) {
    parts.push(REQUIRED_ATTRIBUTION);
  }
  if (control.options) {
    control.options.customAttribution = parts;
  }
}

export function requiredAttribution(): string {
  return REQUIRED_ATTRIBUTION;
}
