import type { MetaResponse } from "@alpine/shared";
import { describe, expect, it } from "vitest";
import { buildApp } from "../app.js";
import { buildFixtureSnapshot } from "../snapshot-fixture.js";

describe("GET /api/meta", () => {
  it("returns snapshot metadata and attribution", async () => {
    const snapshot = buildFixtureSnapshot();
    const app = buildApp({
      version: "test",
      startedAt: 0,
      getSnapshot: () => snapshot,
    });
    try {
      const res = await app.inject({ method: "GET", url: "/api/meta" });
      expect(res.statusCode).toBe(200);
      const body = res.json<MetaResponse>();
      expect(body.epoch).toBe(snapshot.epoch);
      expect(body.computedAt).toBe(snapshot.computedAt);
      expect(body.degraded).toBe(false);
      expect(body.model.lapseRateCPer1000m).toBe(-6.5);
      expect(body.coverage.stationCount).toBe(12);
      expect(body.coverage.providerIds).toContain("lwd");
      expect(body.coverage.bbox.west).toBeCloseTo(11.0);
      expect(body.attribution.length).toBeGreaterThanOrEqual(3);
      expect(body.attribution.some((a) => a.source.includes("DWD"))).toBe(true);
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
      const res = await app.inject({ method: "GET", url: "/api/meta" });
      expect(res.statusCode).toBe(503);
      expect(res.json()).toMatchObject({ error: "no_snapshot" });
    } finally {
      await app.close();
    }
  });
});
