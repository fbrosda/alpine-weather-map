import type { MetaResponse } from "@alpine/shared";
import type { FastifyPluginAsync } from "fastify";
import type { RuntimeSnapshot } from "../snapshot.js";

export interface MetaRouteOptions {
  readonly getSnapshot: () => RuntimeSnapshot | null;
}

export const metaRoutes: FastifyPluginAsync<MetaRouteOptions> = async (
  app,
  options,
) => {
  app.get("/api/meta", async (_request, reply): Promise<MetaResponse> => {
    const snapshot = options.getSnapshot();
    if (!snapshot) {
      return reply.code(503).send({
        error: "no_snapshot",
        message: "No model snapshot is available yet.",
      }) as never;
    }
    const body: MetaResponse = {
      epoch: snapshot.epoch,
      computedAt: snapshot.computedAt,
      degraded: snapshot.degraded,
      model: snapshot.model,
      evaluation: snapshot.evaluation,
      coverage: snapshot.coverage,
      // Data attribution is required by licences (AGENTS.md §6). These are the
      // sources this project actually uses; providers may extend later.
      attribution: [
        {
          source: "DWD (Deutscher Wetterdienst)",
          text: "Data basis: Deutscher Wetterdienst, own elements added",
          url: "https://www.dwd.de/",
          license: "CC BY 4.0",
        },
        {
          source: "LWD Bayern",
          text: "Lawinenwarndienst Bayern (public data, no explicit open licence)",
          url: "https://www.lawinenwarndienst-bayern.de/",
          license: "public data (terms unclear)",
        },
        {
          source: "Mapterhorn",
          text: "© Mapterhorn",
          url: "https://mapterhorn.com/",
          license: "free with attribution",
        },
        {
          source: "OpenStreetMap / OpenFreeMap",
          text: "© OpenStreetMap contributors, © OpenMapTiles",
          url: "https://www.openstreetmap.org/copyright",
          license: "ODbL / OpenMapTiles",
        },
      ],
    };
    return body;
  });
};
