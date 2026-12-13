import type { FastifyPluginAsync } from "fastify";
import { healthRoutes } from "./health.js";

/**
 * Everything a route needs from the boot process. Branches add their routes to
 * this registry instead of editing `app.ts`, which keeps one file from becoming
 * the merge hotspot (ADR-0014).
 */
export interface RouteContext {
  readonly version: string;
  /** Boot time, UTC millis; `/healthz` derives its uptime from it. */
  readonly startedAt: number;
}

export const registerRoutes: FastifyPluginAsync<RouteContext> = async (
  app,
  context,
) => {
  await app.register(healthRoutes, context);
};
