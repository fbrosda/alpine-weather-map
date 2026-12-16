import type { RuntimeSnapshot } from "../snapshot.js";
import { tileCells } from "@alpine/shared";
import { cellToBoundary } from "h3-js";
import geojsonvt from "geojson-vt";
import vtpbf from "vt-pbf";
import { gzipSync } from "node:zlib";

export interface TileRenderResult {
  readonly body: Buffer;
  readonly gzip: Buffer;
  readonly featureCount: number;
  readonly encodeMs: number;
  readonly gzipMs: number;
}

export interface TileRenderOptions {
  /** Include cells with no model value (emits terrain-only properties). Default false. */
  readonly includeEmpty?: boolean;
}

/**
 * Build an MVT for one slippy tile from the in-memory snapshot.
 *
 * Geometry comes from `h3-js` cell boundaries (no coordinates stored). Values
 * come from the snapshot; the DB is never touched (ADR-0005). The `h3` property
 * is a string because MVT numeric ids lose uint64 precision in JS (ADR-0003).
 */
export function renderTile(
  snapshot: RuntimeSnapshot,
  res: 5 | 6 | 7 | 8 | 9,
  z: number,
  x: number,
  y: number,
  options: TileRenderOptions = {},
): TileRenderResult {
  const t0 = performance.now();
  const cells = tileCells(res, z, x, y, { bbox: snapshot.coverage.bbox });
  const features: Array<{
    type: "Feature";
    properties: Record<string, number | string | null>;
    geometry: { type: "Polygon"; coordinates: number[][][] };
  }> = [];

  for (const h3 of cells) {
    const terrain = snapshot.terrain.get(h3);
    const value = snapshot.values.get(h3);
    if (!terrain && !value) continue;
    if (!value && !options.includeEmpty) {
      // Without a model value there is nothing meaningful to colour; skip.
      // (Terrain-only cells may be enabled later when coverage != model coverage.)
      continue;
    }

    // cellToBoundary(..., true) returns [ [lon,lat], ... ] closed ring.
    const ring = cellToBoundary(h3, true) as number[][];
    const props: Record<string, number | string | null> = {
      h3,
      h: terrain?.elevationM ?? null,
      sl: terrain?.slopeDeg ?? null,
      as: terrain?.aspectDeg ?? null,
      t: value?.airTempC ?? null,
      ts: value?.surfaceTempC ?? null,
      sd: value?.snowDepthCm ?? null,
      ci: value?.confidence ?? null,
    };
    features.push({
      type: "Feature",
      properties: props,
      geometry: { type: "Polygon", coordinates: [ring] },
    });
  }

  const collection = { type: "FeatureCollection" as const, features };
  // indexMaxZoom matches the requested tile z so we get the exact tile.
  const index = geojsonvt(collection, {
    indexMaxZoom: z,
    maxZoom: z,
    // A single tile request; keep the index small.
    indexMaxPoints: 0,
    tolerance: 3,
    extent: 4096,
    buffer: 64,
  });
  const tile = index.getTile(z, x, y);
  const layers: Record<string, unknown> = {};
  if (tile) {
    layers.weather = tile;
  }
  // vt-pbf types don't model geojson-vt tiles directly; the runtime accepts this shape.
  const body = Buffer.from(
    (
      vtpbf as unknown as {
        fromGeojsonVt: (
          l: Record<string, unknown>,
          o?: { version?: number },
        ) => Uint8Array;
      }
    ).fromGeojsonVt(layers, { version: 2 }),
  );
  const encodeMs = performance.now() - t0;

  const gz0 = performance.now();
  const gzip = gzipSync(body);
  const gzipMs = performance.now() - gz0;

  return {
    body,
    gzip,
    featureCount: features.length,
    encodeMs,
    gzipMs,
  };
}
