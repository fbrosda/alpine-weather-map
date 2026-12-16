import { gunzipSync } from "node:zlib";
import { describe, expect, it } from "vitest";
import { VectorTile } from "@mapbox/vector-tile";
import { createRequire } from "node:module";
import { buildApp } from "../app.js";
import { buildFixtureSnapshot, FIXTURE_BBOX } from "../snapshot-fixture.js";
import { LruCache } from "../tile-cache.js";
import { tileOf } from "@alpine/shared";

const require = createRequire(import.meta.url);
const PbfMod = require("pbf") as {
  PbfReader: new (
    buf: Uint8Array | ArrayBuffer,
  ) => ConstructorParameters<typeof VectorTile>[0];
};
const Pbf = PbfMod.PbfReader;

function buildTestApp() {
  const snapshot = buildFixtureSnapshot({ resolutions: [9] });
  const cache = new LruCache<Buffer>(64);
  const app = buildApp({
    version: "test",
    startedAt: 0,
    getSnapshot: () => snapshot,
    tileCache: cache,
  });
  return { app, snapshot, cache };
}

function decodeMvt(gzipBody: Buffer | Uint8Array) {
  const raw = gunzipSync(Buffer.from(gzipBody));
  const tile = new VectorTile(new Pbf(raw));
  return tile;
}

describe("GET /api/tiles/:res/:z/:x/:y.mvt", () => {
  it("serves a gzip MVT with the expected properties and headers", async () => {
    const { app, snapshot } = buildTestApp();
    try {
      // Pick a tile at z=13 that is inside the fixture bbox.
      const centerLon = (FIXTURE_BBOX.west + FIXTURE_BBOX.east) / 2;
      const centerLat = (FIXTURE_BBOX.south + FIXTURE_BBOX.north) / 2;
      const { x, y } = tileOf(centerLon, centerLat, 13);
      const url = `/api/tiles/9/13/${x}/${y}.mvt?e=${snapshot.epoch}`;

      const res = await app.inject({ method: "GET", url });
      expect(res.statusCode).toBe(200);
      expect(res.headers["content-type"]).toContain(
        "application/vnd.mapbox-vector-tile",
      );
      expect(res.headers["content-encoding"]).toBe("gzip");
      expect(res.headers["etag"]).toBe(`"${snapshot.epoch}-9-13-${x}-${y}"`);
      expect(String(res.headers["cache-control"])).toContain("max-age=60");

      const tile = decodeMvt(res.rawPayload);
      const layer = tile.layers.weather;
      expect(layer).toBeDefined();
      if (!layer) throw new Error("weather layer missing");
      expect(layer.length).toBeGreaterThan(0);

      const feature = layer.feature(0);
      const props = feature.properties as Record<string, unknown>;
      // Required properties per issue / ARCHITECTURE §7
      for (const key of ["t", "ts", "h", "sl", "as", "ci", "h3"]) {
        expect(Object.prototype.hasOwnProperty.call(props, key)).toBe(true);
      }
      expect(typeof props.h3).toBe("string");
      expect((props.h3 as string).length).toBeGreaterThan(0);
      expect(typeof props.t).toBe("number");
      expect(typeof props.h).toBe("number");
      expect(typeof props.ci).toBe("number");
      expect(feature.type).toBe(3); // Polygon

      // Geometry should round-trip as a valid polygon ring.
      const geom = feature.loadGeometry();
      expect(geom.length).toBe(1);
      expect(geom[0]!.length).toBeGreaterThanOrEqual(4);
    } finally {
      await app.close();
    }
  });

  it("returns 304 when ETag matches", async () => {
    const { app, snapshot } = buildTestApp();
    try {
      const centerLon = (FIXTURE_BBOX.west + FIXTURE_BBOX.east) / 2;
      const centerLat = (FIXTURE_BBOX.south + FIXTURE_BBOX.north) / 2;
      const { x, y } = tileOf(centerLon, centerLat, 13);
      const url = `/api/tiles/9/13/${x}/${y}.mvt?e=${snapshot.epoch}`;
      const first = await app.inject({ method: "GET", url });
      expect(first.statusCode).toBe(200);
      const etag = String(first.headers["etag"]);

      const second = await app.inject({
        method: "GET",
        url,
        headers: { "if-none-match": etag },
      });
      expect(second.statusCode).toBe(304);
      expect(second.body).toBe("");
    } finally {
      await app.close();
    }
  });

  it("returns 404 for an unknown epoch", async () => {
    const { app, snapshot } = buildTestApp();
    try {
      const centerLon = (FIXTURE_BBOX.west + FIXTURE_BBOX.east) / 2;
      const centerLat = (FIXTURE_BBOX.south + FIXTURE_BBOX.north) / 2;
      const { x, y } = tileOf(centerLon, centerLat, 13);
      const res = await app.inject({
        method: "GET",
        url: `/api/tiles/9/13/${x}/${y}.mvt?e=${snapshot.epoch + 999}`,
      });
      expect(res.statusCode).toBe(404);
      expect(res.json()).toMatchObject({ error: "unknown_epoch" });
    } finally {
      await app.close();
    }
  });

  it("returns 400 when epoch is missing or invalid", async () => {
    const { app } = buildTestApp();
    try {
      const resMissing = await app.inject({
        method: "GET",
        url: "/api/tiles/9/13/0/0.mvt",
      });
      expect(resMissing.statusCode).toBe(400);
      const resBad = await app.inject({
        method: "GET",
        url: "/api/tiles/9/13/0/0.mvt?e=abc",
      });
      expect(resBad.statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });

  it("returns 400 for invalid coords/resolution", async () => {
    const { app, snapshot } = buildTestApp();
    try {
      const r1 = await app.inject({
        method: "GET",
        url: `/api/tiles/4/13/0/0.mvt?e=${snapshot.epoch}`,
      });
      expect(r1.statusCode).toBe(400);
      const r2 = await app.inject({
        method: "GET",
        url: `/api/tiles/9/13/9999/0.mvt?e=${snapshot.epoch}`,
      });
      expect(r2.statusCode).toBe(400);
    } finally {
      await app.close();
    }
  });

  it("serves from cache on repeated requests (same epoch)", async () => {
    const snapshot = buildFixtureSnapshot({ resolutions: [9] });
    const cache = new LruCache<Buffer>(64);
    const app = buildApp({
      version: "test",
      startedAt: 0,
      getSnapshot: () => snapshot,
      tileCache: cache,
    });
    try {
      const centerLon = (FIXTURE_BBOX.west + FIXTURE_BBOX.east) / 2;
      const centerLat = (FIXTURE_BBOX.south + FIXTURE_BBOX.north) / 2;
      const { x, y } = tileOf(centerLon, centerLat, 13);
      const url = `/api/tiles/9/13/${x}/${y}.mvt?e=${snapshot.epoch}`;
      await app.inject({ method: "GET", url });
      await app.inject({ method: "GET", url });
      const stats = cache.stats();
      expect(stats.sets).toBe(1);
      expect(stats.hits).toBe(1);
    } finally {
      await app.close();
    }
  });

  it("returns 503 when no snapshot is available", async () => {
    const app = buildApp({
      version: "test",
      startedAt: 0,
      getSnapshot: () => null,
    });
    try {
      const res = await app.inject({
        method: "GET",
        url: "/api/tiles/9/13/0/0.mvt?e=1",
      });
      expect(res.statusCode).toBe(503);
    } finally {
      await app.close();
    }
  });
});
