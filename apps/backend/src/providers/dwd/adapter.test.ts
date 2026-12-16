import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { BrightSkyProvider } from "./adapter.js";
import { DWD_BRIGHTSKY_STATIONS } from "./registry.js";

function jsonFixture(name: string): unknown {
  const path = fileURLToPath(
    new URL(`./__fixtures__/${name}`, import.meta.url),
  );
  return JSON.parse(readFileSync(path, "utf8")) as unknown;
}

const currentPayload = jsonFixture("brightsky-current-02559.reduced.json");
const station = DWD_BRIGHTSKY_STATIONS.find((s) => s.externalId === "02559")!;

describe("BrightSkyProvider", () => {
  it("fetches and normalises a current_weather payload (mocked fetch, no network)", async () => {
    const fetchFn = vi.fn<typeof fetch>(
      async () =>
        new Response(JSON.stringify(currentPayload), {
          status: 200,
          headers: { "content-type": "application/json", etag: '"v1"' },
        }),
    );
    const provider = new BrightSkyProvider({
      fetchFn: fetchFn as unknown as typeof fetch,
      now: () => Date.UTC(2026, 11, 14, 20, 40, 0),
    });

    const obs = await provider.fetchObservations(station);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const firstCall = fetchFn.mock.calls.at(0);
    expect(firstCall).toBeDefined();
    if (!firstCall) throw new Error("expected fetch call");
    const url = String(firstCall[0]);
    expect(url).toContain("/current_weather?dwd_station_id=02559");
    const init = firstCall[1] as RequestInit | undefined;
    const headers = (init?.headers ?? {}) as Record<string, string>;
    expect(headers["user-agent"]).toContain("alpine-weather-map");

    expect(obs).toHaveLength(1);
    expect(obs[0]).toMatchObject({
      stationId: "dwd:02559",
      airTempC: 4.6,
      windSpeedKmh: 5.4,
    });
  });

  it("reuses cached payload on 304 and does not re-download", async () => {
    const fetchFn = vi
      .fn<
        (url: string | URL | Request, init?: RequestInit) => Promise<Response>
      >()
      .mockResolvedValueOnce(
        new Response(JSON.stringify(currentPayload), {
          status: 200,
          headers: {
            etag: '"v1"',
            "last-modified": "Sat, 14 Dec 2026 20:30:00 GMT",
          },
        }),
      )
      .mockResolvedValueOnce(
        new Response(null, { status: 304, headers: { etag: '"v1"' } }),
      );
    const now = Date.UTC(2026, 11, 14, 20, 40, 0);
    const provider = new BrightSkyProvider({
      fetchFn: fetchFn as unknown as typeof fetch,
      now: () => now,
      minPollIntervalMs: 0, // allow second poll in test
    });

    const first = await provider.fetchObservations(station);
    const second = await provider.fetchObservations(station);
    expect(first).toHaveLength(1);
    expect(second).toHaveLength(1);
    expect(fetchFn).toHaveBeenCalledTimes(2);
    const secondCall = fetchFn.mock.calls.at(1);
    if (!secondCall) throw new Error("expected second fetch call");
    const headers2 = ((secondCall[1] as RequestInit | undefined)?.headers ??
      {}) as Record<string, string>;
    expect(headers2["if-none-match"]).toBe('"v1"');
  });

  it("respects min poll interval (no poll faster than cadence)", async () => {
    const fetchFn = vi.fn<typeof fetch>(
      async () => new Response(JSON.stringify(currentPayload), { status: 200 }),
    );
    let now = Date.UTC(2026, 11, 14, 20, 40, 0);
    const provider = new BrightSkyProvider({
      fetchFn: fetchFn as unknown as typeof fetch,
      now: () => now,
      minPollIntervalMs: 10 * 60 * 1000,
    });

    await provider.fetchObservations(station);
    now += 60_000; // +1 min, below cadence
    await provider.fetchObservations(station);
    expect(fetchFn).toHaveBeenCalledTimes(1);
  });
});
