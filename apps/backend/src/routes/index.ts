import type { FastifyPluginAsync } from "fastify";
import { healthRoutes } from "./health.js";
import { metaRoutes } from "./meta.js";
import { tilesRoutes, type TilesRouteOptions } from "./tiles.js";
import type { RuntimeSnapshot } from "../snapshot.js";
import type { LruCache } from "../tile-cache.js";

/**
 * Everything a route needs from the boot process. Branches add their routes to
 * this registry instead of editing `app.ts`, which keeps one file from becoming
 * the merge hotspot (ADR-0014).
 */
export interface RouteContext {
  readonly version: string;
  /** Boot time, UTC millis; `/healthz` derives its uptime from it. */
  readonly startedAt: number;
  /** Current runtime snapshot, or null when none has been produced yet. */
  readonly getSnapshot?: () => RuntimeSnapshot | null;
  /** Optional tile cache (tests can inject a small one). */
  readonly tileCache?: LruCache<Buffer>;
  readonly tileMaxAgeSeconds?: number;
}

export const registerRoutes: FastifyPluginAsync<RouteContext> = async (
  app,
  context,
) => {
  await app.register(healthRoutes, context);
  const getSnapshot = context.getSnapshot ?? (() => null);
  await app.register(metaRoutes, { getSnapshot });
  const tileOptions: TilesRouteOptions = {
    getSnapshot,
    cache: context.tileCache,
    maxAgeSeconds: context.tileMaxAgeSeconds,
  };
  await app.register(tilesRoutes, tileOptions);
};
