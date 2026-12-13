import type { H3Index, Resolution } from "./h3.js";
import type { ProviderId } from "./weather.js";

export interface BBox {
  readonly west: number;
  readonly south: number;
  readonly east: number;
  readonly north: number;
}

/** One row of the static terrain grid (ADR-0002, ADR-0013). */
export interface TerrainCell {
  readonly h3: H3Index;
  readonly res: Resolution;
  /** Cell centroid, WGS84 degrees. */
  readonly lon: number;
  readonly lat: number;
  readonly elevationM: number;
  readonly slopeDeg: number;
  readonly aspectDeg: number;
  readonly demVersion: string;
}

/** A reference station for a cell, ranked by the precompute. */
export interface StationRef {
  readonly stationId: string;
  readonly distanceM: number;
  /** Station elevation minus cell elevation, metres. */
  readonly elevationDiffM: number;
  /** 1-based rank; the model weights by rank and distance. */
  readonly rank: number;
}

export type CellCountsByResolution = Readonly<
  Partial<Record<Resolution, number>>
>;

/**
 * The station-derived coverage envelope (ADR-0013). There is no region
 * polygon: the bbox is the bounding box of the active stations expanded by the
 * influence radius, and the cell counts describe what the precompute produced.
 */
export interface Coverage {
  readonly epoch: number;
  readonly radiusM: number;
  readonly bbox: BBox;
  readonly providerIds: readonly ProviderId[];
  readonly stationCount: number;
  readonly cellCounts: CellCountsByResolution;
  readonly createdAt: number;
}
