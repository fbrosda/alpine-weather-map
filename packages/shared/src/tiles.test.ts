import { cellToLatLng, gridDisk, latLngToCell } from "h3-js";
import { describe, expect, it } from "vitest";
import type { Resolution } from "./h3.js";
import type { BBox } from "./terrain.js";
import { MERCATOR_MAX_LAT, tileBounds, tileCells, tileOf } from "./tiles.js";

/** The Alps around the Karwendel, used as a realistic mid-latitude position. */
const ALPS = { lat: 47.42, lon: 11.21 };

const inBounds = (bounds: BBox, lon: number, lat: number): boolean =>
  lon >= bounds.west &&
  lon <= bounds.east &&
  lat >= bounds.south &&
  lat <= bounds.north;

const centreOf = (bounds: BBox): { lat: number; lon: number } => ({
  lat: (bounds.south + bounds.north) / 2,
  lon: (bounds.west + bounds.east) / 2,
});

/** Centroid-assigned cells found by plain enumeration, independent of the implementation. */
function bruteForceTileCells(
  res: Resolution,
  z: number,
  x: number,
  y: number,
  rings: number,
) {
  const bounds = tileBounds(z, x, y);
  const centre = centreOf(bounds);
  const seed = latLngToCell(centre.lat, centre.lon, res);
  const found = new Set<string>();
  for (const cell of gridDisk(seed, rings)) {
    const [lat, lon] = cellToLatLng(cell);
    const owner = tileOf(lon, lat, z);
    if (owner.x === x && owner.y === y) {
      found.add(cell);
    }
  }
  return [...found].sort();
}

describe("tileBounds", () => {
  it("maps the whole world at z0 to the Mercator limits", () => {
    const bounds = tileBounds(0, 0, 0);
    expect(bounds.west).toBe(-180);
    expect(bounds.east).toBe(180);
    expect(bounds.north).toBeCloseTo(MERCATOR_MAX_LAT, 10);
    expect(bounds.south).toBeCloseTo(-MERCATOR_MAX_LAT, 10);
  });

  it("splits the hemispheres at z1", () => {
    const northEast = tileBounds(1, 1, 0);
    expect(northEast.west).toBe(0);
    expect(northEast.south).toBe(0);
    expect(northEast.east).toBe(180);
    expect(northEast.north).toBeCloseTo(MERCATOR_MAX_LAT, 10);

    const southWest = tileBounds(1, 0, 1);
    expect(southWest.west).toBe(-180);
    expect(southWest.east).toBe(0);
    expect(southWest.north).toBe(0);
    expect(southWest.south).toBeCloseTo(-MERCATOR_MAX_LAT, 10);
  });

  it("rejects coordinates outside the grid", () => {
    expect(() => tileBounds(2, 4, 0)).toThrow(RangeError);
    expect(() => tileBounds(2, 0, -1)).toThrow(RangeError);
    expect(() => tileBounds(-1, 0, 0)).toThrow(RangeError);
    expect(() => tileBounds(1.5, 0, 0)).toThrow(RangeError);
  });
});

describe("tileOf", () => {
  it("round-trips the centre of every tile", () => {
    for (let z = 0; z <= 6; z += 1) {
      for (let x = 0; x < 2 ** z; x += 1) {
        for (let y = 0; y < 2 ** z; y += 1) {
          const centre = centreOf(tileBounds(z, x, y));
          expect(tileOf(centre.lon, centre.lat, z)).toEqual({ x, y });
        }
      }
    }
  });

  it("contains the points it classifies", () => {
    for (let z = 5; z <= 15; z += 1) {
      for (const [dLon, dLat] of [
        [0, 0],
        [0.3, 0.2],
        [-0.3, -0.2],
        [1.7, -1.1],
      ] as const) {
        const lon = ALPS.lon + dLon;
        const lat = ALPS.lat + dLat;
        const { x, y } = tileOf(lon, lat, z);
        expect(inBounds(tileBounds(z, x, y), lon, lat)).toBe(true);
      }
    }
  });

  it("clamps edges and poles to the existing grid", () => {
    expect(tileOf(180, 0, 2)).toEqual({ x: 3, y: 2 });
    expect(tileOf(-180, 0, 2)).toEqual({ x: 0, y: 2 });
    expect(tileOf(0, 90, 2).y).toBe(0);
    expect(tileOf(0, -90, 2).y).toBe(3);
  });
});

describe("tileCells", () => {
  it("assigns every returned cell to the requested tile by centroid", () => {
    const z = 13;
    const { x, y } = tileOf(ALPS.lon, ALPS.lat, z);
    const bounds = tileBounds(z, x, y);
    const cells = tileCells(9, z, x, y);

    expect(cells.length).toBeGreaterThan(0);
    expect(new Set(cells).size).toBe(cells.length);
    expect([...cells].sort()).toEqual(cells);
    for (const cell of cells) {
      const [lat, lon] = cellToLatLng(cell);
      expect(inBounds(bounds, lon, lat)).toBe(true);
      expect(tileOf(lon, lat, z)).toEqual({ x, y });
    }
  });

  it("matches a plain grid enumeration", () => {
    const z = 13;
    const { x, y } = tileOf(ALPS.lon, ALPS.lat, z);
    expect(tileCells(9, z, x, y)).toEqual(bruteForceTileCells(9, z, x, y, 25));
  });

  it("does not duplicate a cell across neighbouring tiles", () => {
    const z = 12;
    const { x, y } = tileOf(ALPS.lon, ALPS.lat, z);
    const tiles = [
      [x, y],
      [x + 1, y],
      [x, y + 1],
      [x + 1, y + 1],
    ] as const;
    const seen = new Map<string, string>();
    for (const [tx, ty] of tiles) {
      for (const cell of tileCells(8, z, tx, ty)) {
        const previous = seen.get(cell);
        expect(previous).toBeUndefined();
        seen.set(cell, `${tx}/${ty}`);
      }
    }
    expect(seen.size).toBeGreaterThan(0);
  });

  it("returns nothing when the coverage box misses the tile", () => {
    const z = 13;
    const { x, y } = tileOf(ALPS.lon, ALPS.lat, z);
    const elsewhere: BBox = { west: 100, south: -40, east: 110, north: -30 };
    expect(tileCells(9, z, x, y, { bbox: elsewhere })).toEqual([]);
  });

  it("restricts a coarse tile to the coverage box", () => {
    const z = 6;
    const { x, y } = tileOf(ALPS.lon, ALPS.lat, z);
    const bbox: BBox = {
      west: ALPS.lon - 0.5,
      south: ALPS.lat - 0.5,
      east: ALPS.lon + 0.5,
      north: ALPS.lat + 0.5,
    };
    const clipped = tileCells(5, z, x, y, { bbox });

    expect(clipped.length).toBeGreaterThan(0);
    for (const cell of clipped) {
      const [lat, lon] = cellToLatLng(cell);
      expect(inBounds(bbox, lon, lat)).toBe(true);
    }

    const full = tileCells(5, z, x, y);
    expect(full.length).toBeGreaterThan(clipped.length);
    expect(full).toEqual(expect.arrayContaining(clipped));
  });

  it("returns nothing for a tile smaller than the resolution's cell", () => {
    const cell = latLngToCell(ALPS.lat, ALPS.lon, 5);
    const [lat, lon] = cellToLatLng(cell);
    // 2 km east of the centroid: inside the ~8.5 km-edged hexagon, but the tile
    // does not contain the centroid, so centroid assignment puts nothing in it.
    const eastLon = lon + 2 / (111.32 * Math.cos((lat * Math.PI) / 180));
    const z = 15;
    const { x, y } = tileOf(eastLon, lat, z);
    expect(tileCells(5, z, x, y)).toEqual([]);
  });

  it("finds the cell of a coarse tile's centre", () => {
    const cell = latLngToCell(ALPS.lat, ALPS.lon, 5);
    const [lat, lon] = cellToLatLng(cell);
    const z = 6;
    const { x, y } = tileOf(lon, lat, z);
    expect(tileCells(5, z, x, y)).toContain(cell);
  });

  it("requires a coverage box for the world tile", () => {
    expect(() => tileCells(5, 0, 0, 0)).toThrow(RangeError);
    const bbox: BBox = {
      west: ALPS.lon - 1,
      south: ALPS.lat - 1,
      east: ALPS.lon + 1,
      north: ALPS.lat + 1,
    };
    expect(tileCells(5, 0, 0, 0, { bbox }).length).toBeGreaterThan(0);
  });

  it("rejects unsupported resolutions and ring counts", () => {
    const unsupported = 4;
    expect(() => tileCells(unsupported as Resolution, 13, 0, 0)).toThrow(
      RangeError,
    );
    expect(() => tileCells(9, 13, 0, 0, { rings: -1 })).toThrow(RangeError);
  });
});
