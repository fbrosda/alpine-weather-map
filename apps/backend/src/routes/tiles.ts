import type { FastifyPluginAsync } from "fastify";
import { isResolution } from "@alpine/shared";
import type { RuntimeSnapshot } from "../snapshot.js";
import { LruCache, tileCacheKey } from "../tile-cache.js";
import { renderTile } from "../tiles/mvt.js";

export interface TilesRouteOptions {
  readonly getSnapshot: () => RuntimeSnapshot | null;
  readonly cache?: LruCache<Buffer>;
  /** Max age in seconds for Cache-Control. Default 60. */
  readonly maxAgeSeconds?: number;
}

interface TileParams {
  res: string;
  z: string;
  x: string;
  y: string;
}

interface TileQuery {
  e?: string;
}

function parseIntStrict(raw: string): number | null {
  if (!/^-?\d+$/.test(raw)) return null;
  const n = Number(raw);
  if (!Number.isInteger(n)) return null;
  return n;
}

function etagFor(
  res: number,
  z: number,
  x: number,
  y: number,
  epoch: number,
): string {
  return `"${epoch}-${res}-${z}-${x}-${y}"`;
}

export const tilesRoutes: FastifyPluginAsync<TilesRouteOptions> = async (
  app,
  options,
) => {
  const cache = options.cache ?? new LruCache<Buffer>(512);
  const maxAge = options.maxAgeSeconds ?? 60;

  app.get<{ Params: TileParams; Querystring: TileQuery }>(
    "/api/tiles/:res/:z/:x/:y.mvt",
    async (request, reply) => {
      const snapshot = options.getSnapshot();
      if (!snapshot) {
        return reply.code(503).send({
          error: "no_snapshot",
          message: "No model snapshot is available yet.",
        });
      }

      const resNum = parseIntStrict(request.params.res);
      const z = parseIntStrict(request.params.z);
      const x = parseIntStrict(request.params.x);
      const y = parseIntStrict(request.params.y);
      if (resNum === null || z === null || x === null || y === null) {
        return reply.code(400).send({
          error: "bad_request",
          message: "Tile coordinates must be integers.",
        });
      }
      if (!isResolution(resNum)) {
        return reply.code(400).send({
          error: "bad_request",
          message: `Unsupported resolution ${resNum}; expected one of 5,6,7,8,9.`,
        });
      }
      if (z < 0 || z > 22) {
        return reply.code(400).send({
          error: "bad_request",
          message: "z must be between 0 and 22.",
        });
      }
      const maxIndex = 2 ** z;
      if (x < 0 || x >= maxIndex || y < 0 || y >= maxIndex) {
        return reply.code(400).send({
          error: "bad_request",
          message: `x/y out of range for z=${z}.`,
        });
      }

      const epochRaw = request.query.e;
      if (epochRaw === undefined || epochRaw === "") {
        return reply.code(400).send({
          error: "bad_request",
          message: "Query parameter 'e' (epoch) is required.",
        });
      }
      const epoch = parseIntStrict(epochRaw);
      if (epoch === null || epoch < 0) {
        return reply.code(400).send({
          error: "bad_request",
          message: "Epoch must be a non-negative integer.",
        });
      }
      if (epoch !== snapshot.epoch) {
        return reply.code(404).send({
          error: "unknown_epoch",
          message: `Epoch ${epoch} is not available (current: ${snapshot.epoch}).`,
        });
      }

      const etag = etagFor(resNum, z, x, y, epoch);
      if (request.headers["if-none-match"] === etag) {
        return reply
          .code(304)
          .header("ETag", etag)
          .header(
            "Cache-Control",
            `public, max-age=${maxAge}, stale-while-revalidate=300`,
          )
          .send();
      }

      const key = tileCacheKey(resNum, z, x, y, epoch);
      let gzip = cache.get(key);
      let featureCountHeader: string | undefined;
      let encodeMsHeader: string | undefined;
      if (!gzip) {
        const rendered = renderTile(snapshot, resNum, z, x, y);
        gzip = rendered.gzip;
        cache.set(key, gzip);
        featureCountHeader = String(rendered.featureCount);
        encodeMsHeader = rendered.encodeMs.toFixed(2);
        // Log size/timing for the ADR-0003 comparison (issue #5 asks to record it).
        request.log.info(
          {
            tile: { res: resNum, z, x, y, epoch },
            bytes: rendered.body.length,
            gzipBytes: gzip.length,
            features: rendered.featureCount,
            encodeMs: Number(rendered.encodeMs.toFixed(3)),
            gzipMs: Number(rendered.gzipMs.toFixed(3)),
            cache: cache.stats(),
          },
          "tile encoded",
        );
      }

      const headers: Record<string, string | number> = {
        "Content-Type": "application/vnd.mapbox-vector-tile",
        "Content-Encoding": "gzip",
        ETag: etag,
        "Cache-Control": `public, max-age=${maxAge}, stale-while-revalidate=300`,
        Vary: "Accept-Encoding",
      };
      if (featureCountHeader) headers["X-Tile-Features"] = featureCountHeader;
      if (encodeMsHeader) headers["X-Tile-Encode-Ms"] = encodeMsHeader;
      return reply.headers(headers).send(gzip);
    },
  );
};
