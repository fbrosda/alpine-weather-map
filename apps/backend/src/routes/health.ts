import type { HealthResponse } from "@alpine/shared";
import type { FastifyPluginAsync } from "fastify";
import type { RouteContext } from "./index.js";

/**
 * Liveness and freshness. Provider entries stay empty until the ingest loop
 * exists; `status` becomes `degraded` when a provider is stale (ADR-0004).
 */
export const healthRoutes: FastifyPluginAsync<RouteContext> = async (
  app,
  context,
) => {
  app.get("/healthz", async (): Promise<HealthResponse> => {
    return {
      status: "ok",
      uptimeSeconds: Math.floor((Date.now() - context.startedAt) / 1000),
      version: context.version,
      providers: {},
    };
  });
};
