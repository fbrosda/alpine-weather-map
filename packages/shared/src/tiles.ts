import type { BBox } from "./terrain.js";
import { cellToLatLng, gridDisk, latLngToCell, polygonToCells } from "h3-js";
import type { H3Index, Resolution } from "./h3.js";
import { isResolution } from "./h3.js";

/**
 * Slippy-tile arithmetic and the single definition of which H3 cells a tile
 * carries (ADR-0003, ADR-0008).
 *
 * Assignment is by centroid: a cell belongs to exactly the tile that contains
 * its centroid, so no cell is drawn twice and no geometry is clipped. Both the
 * precompute and the tile endpoint use this module; a second implementation
 * would drift by construction.
 */

/** Web Mercator's latitude limit, the north edge of tile y=0. */
export const MERCATOR_MAX_LAT = 85.0511287798066;

/** Latitude (degrees) of the horizontal line at `t / n` down the tile grid. */
function mercatorLat(t: number): number {
  return (Math.atan(Math.sinh(Math.PI * (1 - 2 * t))) * 180) / Math.PI;
}

function assertInteger(name: string, value: number): void {
  if (!Number.isInteger(value)) {
    throw new RangeError(`${name} must be an integer, got ${value}`);
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

/**
 * Geographic bounds of tile `(z, x, y)`, north/south clamped to the Mercator
 * limit. Tiles never cross the antimeridian: `west` is in [-180, 180) and
 * `east` is at most 180.
 */
export function tileBounds(z: number, x: number, y: number): BBox {
  assertInteger("z", z);
  assertInteger("x", x);
  assertInteger("y", y);
  if (z < 0 || z > 30) {
    throw new RangeError(`z must be between 0 and 30, got ${z}`);
  }
  const n = 2 ** z;
  if (x < 0 || x >= n) {
    throw new RangeError(
      `x must be between 0 and ${n - 1} at zoom ${z}, got ${x}`,
    );
  }
  if (y < 0 || y >= n) {
    throw new RangeError(
      `y must be between 0 and ${n - 1} at zoom ${z}, got ${y}`,
    );
  }
  return {
    west: (x / n) * 360 - 180,
    south: mercatorLat((y + 1) / n),
    east: ((x + 1) / n) * 360 - 180,
    north: mercatorLat(y / n),
  };
}

export interface TileCoordinate {
  readonly x: number;
  readonly y: number;
}

/**
 * Tile containing a point at zoom `z`. A point exactly on an eastern or
 * southern edge belongs to the tile on the other side, matching MapLibre's
 * half-open tile convention.
 */
export function tileOf(lon: number, lat: number, z: number): TileCoordinate {
  assertInteger("z", z);
  if (z < 0 || z > 30) {
    throw new RangeError(`z must be between 0 and 30, got ${z}`);
  }
  if (!Number.isFinite(lon) || !Number.isFinite(lat)) {
    throw new RangeError(`coordinates must be finite, got (${lon}, ${lat})`);
  }
  const n = 2 ** z;
  const x = clamp(Math.floor(((lon + 180) / 360) * n), 0, n - 1);
  const latRad =
    (clamp(lat, -MERCATOR_MAX_LAT, MERCATOR_MAX_LAT) * Math.PI) / 180;
  const y = clamp(
    Math.floor(((1 - Math.asinh(Math.tan(latRad)) / Math.PI) / 2) * n),
    0,
    n - 1,
  );
  return { x, y };
}

export interface TileCellOptions {
  /**
   * Restrict enumeration to this area, normally the snapshot's coverage bbox
   * (ADR-0013). Cells whose centroid falls outside it are not returned: no
   * value can exist for them, and restricting the area keeps a coarse tile
   * from enumerating the globe.
   */
  readonly bbox?: BBox;
  /**
   * Extra hexagon rings probed around the tile to absorb the difference
   * between the tile's flat edge and H3's spherical containment test.
   * Default 2; 0 disables the buffer.
   */
  readonly rings?: number;
}

function intersectBounds(a: BBox, b: BBox): BBox | null {
  const west = Math.max(a.west, b.west);
  const east = Math.min(a.east, b.east);
  const south = Math.max(a.south, b.south);
  const north = Math.min(a.north, b.north);
  if (west >= east || south >= north) {
    return null;
  }
  return { west, south, east, north };
}

/**
 * Counter-clockwise ring for `polygonToCells` (h3-js expects a non-GeoJSON
 * loop in counter-clockwise order), closed by repeating the first vertex.
 */
function ringOf(area: BBox): [number, number][] {
  return [
    [area.south, area.west],
    [area.south, area.east],
    [area.north, area.east],
    [area.north, area.west],
    [area.south, area.west],
  ];
}

/**
 * H3 cells assigned to tile `(res, z, x, y)`, sorted for a stable order.
 *
 * A cell is returned when its centroid lies inside both the tile and
 * `options.bbox`. `polygonToCells` finds the bulk; a `gridDisk` buffer plus the
 * exact `tileOf` filter absorbs cells the spherical containment test classifies
 * differently at the flat tile edge, and guards the case of a tile smaller than
 * one cell.
 *
 * The world tile (z0) has no meaningful ring spanning -180..180, so callers
 * must pass a `bbox` there — normally the coverage bbox. Without one the
 * enumeration would cover millions of cells and is refused.
 */
export function tileCells(
  res: Resolution,
  z: number,
  x: number,
  y: number,
  options: TileCellOptions = {},
): H3Index[] {
  if (!isResolution(res)) {
    throw new RangeError(`unsupported H3 resolution ${res}`);
  }
  const rings = options.rings ?? 2;
  assertInteger("rings", rings);
  if (rings < 0) {
    throw new RangeError(`rings must not be negative, got ${rings}`);
  }
  const tile = tileBounds(z, x, y);
  if (z === 0 && !options.bbox) {
    throw new RangeError(
      "tile (0, 0, 0) spans the globe; pass options.bbox to bound enumeration",
    );
  }
  const area = options.bbox ? intersectBounds(tile, options.bbox) : tile;
  if (!area) {
    return [];
  }

  const candidates = new Set<H3Index>();
  const seed = latLngToCell(
    (area.south + area.north) / 2,
    (area.west + area.east) / 2,
    res,
  );
  candidates.add(seed);
  for (const cell of polygonToCells(ringOf(area), res, false)) {
    candidates.add(cell);
  }
  if (rings > 0) {
    // gridDisk returns the disk around one cell; pentagon distortion can omit
    // cells far from a pentagon, which the exact filter below makes harmless.
    for (const seedCell of [...candidates]) {
      for (const cell of gridDisk(seedCell, rings)) {
        candidates.add(cell);
      }
    }
  }

  const cells: H3Index[] = [];
  for (const cell of candidates) {
    const [lat, lon] = cellToLatLng(cell);
    const owner = tileOf(lon, lat, z);
    if (owner.x !== x || owner.y !== y) {
      continue;
    }
    if (
      options.bbox &&
      !(
        lon >= area.west &&
        lon <= area.east &&
        lat >= area.south &&
        lat <= area.north
      )
    ) {
      continue;
    }
    cells.push(cell);
  }
  return cells.sort();
}
