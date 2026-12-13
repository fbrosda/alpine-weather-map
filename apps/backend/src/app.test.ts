import type { HealthResponse } from "@alpine/shared";
import { describe, expect, it } from "vitest";
import { buildApp } from "./app.js";

function build(): ReturnType<typeof buildApp> {
  return buildApp({ version: "test", startedAt: Date.now() - 65_000 });
}

describe("GET /healthz", () => {
  it("reports status, uptime and version", async () => {
    const app = build();
    try {
      const response = await app.inject({ method: "GET", url: "/healthz" });

      expect(response.statusCode).toBe(200);
      expect(response.headers["content-type"]).toContain("application/json");

      const body = response.json<HealthResponse>();
      expect(body.status).toBe("ok");
      expect(body.version).toBe("test");
      expect(body.providers).toEqual({});
      expect(body.uptimeSeconds).toBeGreaterThanOrEqual(65);
    } finally {
      await app.close();
    }
  });

  it("answers an unknown route with 404", async () => {
    const app = build();
    try {
      const response = await app.inject({ method: "GET", url: "/api/nothing" });
      expect(response.statusCode).toBe(404);
    } finally {
      await app.close();
    }
  });
});
