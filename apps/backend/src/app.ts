import Fastify from "fastify";
import type { FastifyInstance } from "fastify";
import { registerRoutes } from "./routes/index.js";

export interface BuildAppOptions {
  readonly version: string;
  /** Boot time in UTC millis; defaults to now. Overridable for tests. */
  readonly startedAt?: number;
  /** Fastify log level; omit to disable logging (tests). */
  readonly logLevel?: string;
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
  });

  return app;
}
