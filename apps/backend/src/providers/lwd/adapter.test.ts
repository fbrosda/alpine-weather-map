import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { LwdProvider } from "./adapter.js";
import type { LwdStationRaw } from "./types.js";

function fixtureText(name: string): string {
  const path = fileURLToPath(
    new URL(`./__fixtures__/${name}`, import.meta.url),
  );
  return readFileSync(path, "utf8");
}

function jsonResponse(
  body: string,
  init?: { status?: number; etag?: string; lastModified?: string },
): Response {
  const headers = new Headers({ "content-type": "application/json" });
  if (init?.etag) headers.set("etag", init.etag);
  if (init?.lastModified) headers.set("last-modified", init.lastModified);
  return new Response(body, { status: init?.status ?? 200, headers });
}

describe("LwdProvider", () => {
  const station = {
    id: "lwd:15",
    provider: "lwd" as const,
    externalId: "15",
    name: "Herzogstand",
    lat: 47.60675397247621,
    lon: 11.311971351861473,
    elevationM: 1575,
    role: "alpine" as const,
    active: true,
  };

  it("fetches and normalises observations using injected fetch (no network)", async () => {
    const seriesBody = fixtureText("weatherWeb-15.reduced.json");
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse(seriesBody));
    const provider = new LwdProvider({
      fetchFn,
      now: () => Date.UTC(2026, 11, 14, 20, 0, 0),
    });

    const obs = await provider.fetchObservations(station);

    expect(fetchFn).toHaveBeenCalledTimes(1);
    const [url, init] = fetchFn.mock.calls[0] as [string, RequestInit];
    expect(url).toBe("https://api-la-dok.bayern.de/public/weatherWeb/15");
    const headers = init.headers as Record<string, string>;
    expect(headers["user-agent"]).toContain("alpine-weather-map");
    expect(headers["accept"]).toBe("application/json");
    expect(obs).toHaveLength(4);
    expect(obs[0]?.stationId).toBe("lwd:15");
  });

  it("sends conditional request headers and reuses payload on 304", async () => {
    const seriesBody = fixtureText("weatherWeb-15.reduced.json");
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse(seriesBody, {
          etag: '"abc"',
          lastModified: "Mon, 14 Dec 2026 19:50:00 GMT",
        }),
      )
      .mockResolvedValueOnce(
        new Response(null, { status: 304, headers: { etag: '"abc"' } }),
      );

    let now = Date.UTC(2026, 11, 14, 20, 0, 0);
    const provider = new LwdProvider({
      fetchFn,
      now: () => now,
      minPollIntervalMs: 0, // allow second fetch in test
    });

    const first = await provider.fetchObservations(station);
    now += 11 * 60 * 1000;
    const second = await provider.fetchObservations(station);

    expect(fetchFn).toHaveBeenCalledTimes(2);
    const secondHeaders = (fetchFn.mock.calls[1] as [string, RequestInit])[1]
      .headers as Record<string, string>;
    expect(secondHeaders["if-none-match"]).toBe('"abc"');
    expect(secondHeaders["if-modified-since"]).toBe(
      "Mon, 14 Dec 2026 19:50:00 GMT",
    );
    expect(second).toEqual(first);
  });

  it("does not poll faster than the configured minimum interval", async () => {
    const seriesBody = fixtureText("weatherWeb-15.reduced.json");
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse(seriesBody));
    let now = Date.UTC(2026, 11, 14, 20, 0, 0);
    const provider = new LwdProvider({
      fetchFn,
      now: () => now,
      minPollIntervalMs: 10 * 60 * 1000,
    });

    await provider.fetchObservations(station);
    now += 60 * 1000; // 1 minute later (< 10 min)
    await provider.fetchObservations(station);

    expect(fetchFn).toHaveBeenCalledTimes(1);
  });

  it("backs off and retries on 429 then succeeds", async () => {
    vi.useFakeTimers();
    const seriesBody = fixtureText("weatherWeb-15.reduced.json");
    const fetchFn = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response("slow down", { status: 429 }))
      .mockResolvedValueOnce(jsonResponse(seriesBody));
    const provider = new LwdProvider({
      fetchFn,
      now: () => Date.UTC(2026, 11, 14, 20, 0, 0),
    });

    const promise = provider.fetchObservations(station);
    await vi.runAllTimersAsync();
    const obs = await promise;

    expect(fetchFn).toHaveBeenCalledTimes(2);
    expect(obs).toHaveLength(4);
    vi.useRealTimers();
  });

  it("parseStationsPayload normalises real station metadata fixture", () => {
    const payload = JSON.parse(
      fixtureText("weatherstations-all.reduced.json"),
    ) as LwdStationRaw[];
    const provider = new LwdProvider({ fetchFn: vi.fn() });
    const stations = provider.parseStationsPayload(payload);
    expect(stations).toHaveLength(3);
    expect(stations.map((s) => s.id)).toEqual(["lwd:15", "lwd:20", "lwd:3"]);
    expect(stations[0]).toMatchObject({
      provider: "lwd",
      role: "alpine",
      active: true,
    });
  });

  it("limits concurrent station fetches", async () => {
    const seriesBody = fixtureText("weatherWeb-15.reduced.json");
    let active = 0;
    let maxActive = 0;
    const fetchFn = vi.fn<typeof fetch>(async () => {
      active += 1;
      maxActive = Math.max(maxActive, active);
      await new Promise((r) => setTimeout(r, 20));
      active -= 1;
      return jsonResponse(seriesBody);
    });

    const provider = new LwdProvider({
      fetchFn,
      maxConcurrency: 2,
      now: () => Date.UTC(2026, 11, 14, 20, 0, 0),
    });
    const stations = Array.from({ length: 5 }, (_, i) => ({
      ...station,
      id: `lwd:${i}`,
      externalId: String(i),
    }));

    await Promise.all(stations.map((s) => provider.fetchObservations(s)));
    expect(maxActive).toBeLessThanOrEqual(2);
    expect(fetchFn).toHaveBeenCalledTimes(5);
  });
});
