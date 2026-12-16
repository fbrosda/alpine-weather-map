import type { RuntimeSnapshot } from "./snapshot.js";
import { tileCells } from "@alpine/shared";
import type { CellValue, TerrainCell } from "@alpine/shared";

/**
 * Deterministic snapshot for tests and local dev.
 *
 * Covers a small bbox around the Karwendel (Bavarian Alps) and generates
 * terrain + model values for all H3 cells at resolutions 5..9 that fall in
 * that bbox. This keeps the fixture self-contained (no DB, no DEM).
 */
export const FIXTURE_EPOCH = 1_735_689_600; // 2025-01-01T00:00:00Z

export const FIXTURE_BBOX = {
  west: 11.0,
  south: 47.3,
  east: 11.5,
  north: 47.55,
} as const;

export interface FixtureOptions {
  readonly epoch?: number;
  readonly resolutions?: readonly (5 | 6 | 7 | 8 | 9)[];
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function pseudoRandom(seed: number): number {
  // Simple deterministic hash -> [0,1)
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}

export function buildFixtureSnapshot(
  options: FixtureOptions = {},
): RuntimeSnapshot {
  const epoch = options.epoch ?? FIXTURE_EPOCH;
  const resolutions = options.resolutions ?? ([5, 6, 7, 8, 9] as const);

  const terrain = new Map<string, TerrainCell>();
  const values = new Map<string, CellValue>();

  // We enumerate by walking the bbox as a single "tile" per resolution using
  // grid coverage: compute a covering tile at a coarse z that contains the bbox
  // center, then also directly seed via latLngToCell/gridDisk is overkill here.
  // Simpler: use tileCells over tiles that cover the bbox at a zoom matching band min.
  const bandZoom: Record<number, number> = { 5: 6, 6: 7, 7: 9, 8: 11, 9: 13 };

  for (const res of resolutions) {
    const z = bandZoom[res] ?? 10;
    // find tile range covering bbox
    const n = 2 ** z;
    const xMin = Math.floor(((FIXTURE_BBOX.west + 180) / 360) * n);
    const xMax = Math.floor(((FIXTURE_BBOX.east + 180) / 360) * n);
    const latToY = (lat: number): number => {
      const latRad =
        (clamp(lat, -85.0511287798, 85.0511287798) * Math.PI) / 180;
      return Math.floor(((1 - Math.asinh(Math.tan(latRad)) / Math.PI) / 2) * n);
    };
    const yMin = latToY(FIXTURE_BBOX.north);
    const yMax = latToY(FIXTURE_BBOX.south);

    for (let x = xMin; x <= xMax; x += 1) {
      for (let y = yMin; y <= yMax; y += 1) {
        const cells = tileCells(res, z, x, y, { bbox: FIXTURE_BBOX });
        for (const h3 of cells) {
          if (terrain.has(h3)) continue;
          // Derive a stable pseudo-location from the cell id string for values.
          let hash = 0;
          for (let i = 0; i < h3.length; i += 1) {
            hash = (hash * 31 + h3.charCodeAt(i)) | 0;
          }
          const r1 = pseudoRandom(hash);
          const r2 = pseudoRandom(hash + 1);
          const r3 = pseudoRandom(hash + 2);
          // Rough alpine-ish terrain: 800..2800m
          const elevationM = Math.round(800 + r1 * 2000);
          const slopeDeg = Math.round(r2 * 40 * 10) / 10;
          const aspectDeg = Math.round(r3 * 360);
          // Fake centroid: not stored in terrain for the fixture; use bbox center
          // adjusted slightly. Real terrain rows carry real centroids.
          const lat =
            FIXTURE_BBOX.south + r1 * (FIXTURE_BBOX.north - FIXTURE_BBOX.south);
          const lon =
            FIXTURE_BBOX.west + r2 * (FIXTURE_BBOX.east - FIXTURE_BBOX.west);

          terrain.set(h3, {
            h3,
            res,
            lon,
            lat,
            elevationM,
            slopeDeg,
            aspectDeg,
            demVersion: "fixture-dem-v1",
          });

          // Simple lapse-rate-ish model: 15C at sea level, -6.5C/1000m + noise.
          const airTempC =
            Math.round((15 - 6.5 * (elevationM / 1000) + (r3 - 0.5) * 2) * 10) /
            10;
          const confidence = clamp(
            0.4 + (1 - elevationM / 3500) * 0.4 + (r2 - 0.5) * 0.1,
            0.1,
            0.99,
          );
          values.set(h3, {
            h3,
            airTempC,
            surfaceTempC: airTempC - Math.round(r1 * 3 * 10) / 10,
            snowDepthCm:
              elevationM > 1600
                ? Math.round((elevationM - 1600) * 0.05 * (0.5 + r3))
                : 0,
            confidence: Math.round(confidence * 100) / 100,
            contributingStations: Math.max(1, Math.round(2 + r1 * 6)),
          });
        }
      }
    }
  }

  const cellCounts = {} as Record<number, number>;
  for (const cell of terrain.values()) {
    cellCounts[cell.res] = (cellCounts[cell.res] ?? 0) + 1;
  }

  return {
    epoch,
    computedAt: epoch,
    degraded: false,
    model: {
      lapseRateCPer1000m: -6.5,
      windowKm: 20,
      idwPower: 2,
      elevationPenaltyPer1000m: 1,
      inversion: false,
    },
    evaluation: {
      stationCount: 12,
      overallMaeC: 0.8,
      baselineMaeC: 1.4,
      bands: [
        {
          minElevationM: 0,
          maxElevationM: 1000,
          stations: 4,
          maeC: 0.7,
          biasC: 0.1,
          baselineMaeC: 1.1,
        },
        {
          minElevationM: 1000,
          maxElevationM: 2000,
          stations: 5,
          maeC: 0.8,
          biasC: -0.1,
          baselineMaeC: 1.5,
        },
        {
          minElevationM: 2000,
          maxElevationM: 4000,
          stations: 3,
          maeC: 1.0,
          biasC: 0.2,
          baselineMaeC: 1.8,
        },
      ],
      windowFrom: epoch - 3600,
      windowTo: epoch,
    },
    coverage: {
      radiusM: 25_000,
      bbox: { ...FIXTURE_BBOX },
      providerIds: ["lwd", "dwd-brightsky"],
      stationCount: 12,
      cellCounts: cellCounts as RuntimeSnapshot["coverage"]["cellCounts"],
    },
    terrain,
    values,
  };
}
