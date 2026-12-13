/**
 * H3 resolutions and the zoom bands that select them (ADR-0008).
 *
 * The browser never computes H3 cells; the server assigns them and ships the
 * id (ADR-0006). These constants are shared so precompute, model and serving
 * cannot disagree about which resolution a zoom level uses.
 */

/** Resolutions in use, coarse overview to slope scale. */
export const RESOLUTIONS = [5, 6, 7, 8, 9] as const;

export type Resolution = (typeof RESOLUTIONS)[number];

/**
 * An H3 cell index as a lowercase hex string.
 *
 * Never a JavaScript number: H3 indexes are uint64 and lose precision above
 * 2^53, and the MVT feature property carries the string for the same reason.
 */
export type H3Index = string;

export interface ZoomBand {
  readonly res: Resolution;
  /** Lowest zoom at which this resolution is drawn. */
  readonly minzoom: number;
  /** Highest zoom at which this resolution is drawn. */
  readonly maxzoom: number;
}

/** MapLibre's default maximum zoom; the finest band is defined up to it. */
export const MAX_MAP_ZOOM = 22;

/**
 * Zoom bands, inclusive on both ends. Adjacent bands cross-fade over roughly
 * half a zoom level because H3 resolutions do not nest (ADR-0008).
 */
export const ZOOM_BANDS: readonly ZoomBand[] = [
  { res: 5, minzoom: 0, maxzoom: 6 },
  { res: 6, minzoom: 7, maxzoom: 8 },
  { res: 7, minzoom: 9, maxzoom: 10 },
  { res: 8, minzoom: 11, maxzoom: 12 },
  { res: 9, minzoom: 13, maxzoom: MAX_MAP_ZOOM },
];

export function bandForZoom(zoom: number): ZoomBand {
  const band = ZOOM_BANDS.find(
    (candidate) => zoom >= candidate.minzoom && zoom <= candidate.maxzoom,
  );
  if (!band) {
    throw new RangeError(`no H3 band covers zoom ${zoom}`);
  }
  return band;
}

export function isResolution(value: number): value is Resolution {
  return (RESOLUTIONS as readonly number[]).includes(value);
}
