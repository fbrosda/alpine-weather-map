import Fastify from "fastify";
import type { FastifyInstance } from "fastify";
import { registerRoutes } from "./routes/index.js";
import type { RuntimeSnapshot } from "./snapshot.js";
import type { LruCache } from "./tile-cache.js";

export interface BuildAppOptions {
  readonly version: string;
  /** Boot time in UTC millis; defaults to now. Overridable for tests. */
  readonly startedAt?: number;
  /** Fastify log level; omit to disable logging (tests). */
  readonly logLevel?: string;
  /** Current snapshot provider. Omit for "no snapshot yet" (503/empty meta). */
  readonly getSnapshot?: () => RuntimeSnapshot | null;
  /** Tile cache; defaults to an internal LRU. */
  readonly tileCache?: LruCache<Buffer>;
  readonly tileMaxAgeSeconds?: number;
}

/**
 * Build the Fastify instance without listening. Tests use `app.inject()`;
 * `index.ts` owns the socket and the shutdown handling (ADR-0018).
 */
export function buildApp(options: BuildAppOptions): FastifyInstance {
  const app = Fastify({
    logger: options.logLevel ? { level: options.logLevel } : false,
    // /healthz/ and /healthz are the same liveness probe.
    routerOptions: { ignoreTrailingSlash: true },
  });

  app.register(registerRoutes, {
    version: options.version,
    startedAt: options.startedAt ?? Date.now(),
    getSnapshot: options.getSnapshot,
    tileCache: options.tileCache,
    tileMaxAgeSeconds: options.tileMaxAgeSeconds,
  });

  return app;
}
