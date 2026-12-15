import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  DWD_BRIGHTSKY_STATIONS,
  brightSkyStationId,
  normalizeBrightSkyCurrent,
  normalizeBrightSkyObservation,
  normalizeBrightSkyStation,
  normalizeBrightSkyWeather,
  parseCdcDailyKl,
  parseIsoTimestamp,
} from "./index.js";
import type {
  BrightSkyCurrentResponse,
  BrightSkySourceRaw,
  BrightSkyWeatherResponse,
} from "./types.js";

function fixture(name: string): unknown {
  const path = fileURLToPath(
    new URL(`./__fixtures__/${name}`, import.meta.url),
  );
  return JSON.parse(readFileSync(path, "utf8")) as unknown;
}

function textFixture(name: string): string {
  const path = fileURLToPath(
    new URL(`./__fixtures__/${name}`, import.meta.url),
  );
  return readFileSync(path, "utf8");
}

const currentFixture = fixture(
  "brightsky-current-02559.reduced.json",
) as BrightSkyCurrentResponse;
const weatherFixture = fixture(
  "brightsky-weather-02559.reduced.json",
) as BrightSkyWeatherResponse;

describe("parseIsoTimestamp", () => {
  it("parses ISO timestamps with offset to UTC epoch seconds", () => {
    expect(parseIsoTimestamp("2026-12-14T20:30:00+00:00")).toBe(
      Date.UTC(2026, 11, 14, 20, 30, 0) / 1000,
    );
    expect(parseIsoTimestamp("2026-12-14T21:30:00+01:00")).toBe(
      Date.UTC(2026, 11, 14, 20, 30, 0) / 1000,
    );
  });

  it("rejects invalid timestamps", () => {
    expect(() => parseIsoTimestamp("nope")).toThrow(
      /invalid Bright Sky timestamp/,
    );
  });
});

describe("normalizeBrightSkyStation", () => {
  it("maps a Bright Sky source to a normalised Station (no DWD field leak)", () => {
    const raw = (currentFixture.sources?.[0] ??
      null) as BrightSkySourceRaw | null;
    expect(raw).not.toBeNull();
    const station = normalizeBrightSkyStation(raw as BrightSkySourceRaw);
    expect(station).toEqual({
      id: "dwd:02559",
      provider: "dwd-brightsky",
      externalId: "02559",
      name: "Kempten",
      lat: 47.7233,
      lon: 10.3348,
      elevationM: 705.2,
      role: "valley",
      active: true,
    });

    const asRecord = station as unknown as Record<string, unknown>;
    for (const leaked of [
      "dwd_station_id",
      "station_name",
      "wmo_station_id",
      "height",
    ]) {
      expect(asRecord[leaked]).toBeUndefined();
    }
  });
});

describe("normalizeBrightSkyObservation", () => {
  const station = { id: brightSkyStationId("02559") };
  const nowEpochS = Date.UTC(2026, 11, 14, 20, 40, 0) / 1000;

  it("maps a /current_weather observation to a normalised Observation", () => {
    const raw = currentFixture.weather;
    expect(raw).toBeTruthy();
    const obs = normalizeBrightSkyObservation(raw!, station, nowEpochS);
    expect(obs).not.toBeNull();
    expect(obs).toMatchObject({
      stationId: "dwd:02559",
      ts: Date.UTC(2026, 11, 14, 20, 30, 0) / 1000,
      airTempC: 4.6,
      surfaceTempC: null,
      snowDepthCm: null,
      windDirDeg: 230,
      windSpeedKmh: 5.4,
      quality: "ok",
    });
  });

  it("rejects future timestamps", () => {
    const raw = {
      ...(currentFixture.weather as object),
      timestamp: "2099-01-01T00:00:00+00:00",
    };
    const obs = normalizeBrightSkyObservation(raw as never, station, nowEpochS);
    expect(obs).toBeNull();
  });
});

describe("normalizeBrightSkyCurrent / Weather", () => {
  const station = { id: brightSkyStationId("02559") };
  const nowEpochS = Date.UTC(2026, 11, 14, 20, 40, 0) / 1000;

  it("normalises current_weather payload and applies since filter", () => {
    const all = normalizeBrightSkyCurrent(currentFixture, station, {
      nowEpochS,
    });
    expect(all).toHaveLength(1);
    const since = all[0]!.ts;
    expect(
      normalizeBrightSkyCurrent(currentFixture, station, {
        nowEpochS,
        sinceEpochS: since,
      }),
    ).toHaveLength(0);
  });

  it("normalises /weather hourly payload, keeps valid rows, drops future rows", () => {
    const obs = normalizeBrightSkyWeather(weatherFixture, station, {
      nowEpochS,
    });
    // third row is future (2099) and must be rejected
    expect(obs).toHaveLength(2);
    expect(obs[0]).toMatchObject({
      stationId: "dwd:02559",
      airTempC: 4.9,
      windSpeedKmh: 10.1,
      windDirDeg: 280,
    });
    expect(obs[1]).toMatchObject({
      airTempC: 4.2,
      windSpeedKmh: 8.6,
      windDirDeg: 270,
    });
  });

  it("drops stale current observations older than the freshness window", () => {
    const staleNow = Date.UTC(2026, 11, 15, 20, 40, 0) / 1000; // +24h
    expect(
      normalizeBrightSkyCurrent(currentFixture, station, {
        nowEpochS: staleNow,
      }),
    ).toHaveLength(0);
  });
});

describe("parseCdcDailyKl", () => {
  it("parses daily snow depth rows and maps -999 to null", () => {
    const text = textFixture("cdc-kl-02559.reduced.txt");
    const rows = parseCdcDailyKl(text, {
      id: "dwd-cdc:02559",
      externalId: "02559",
    });
    expect(rows).toHaveLength(3);
    expect(rows[0]).toEqual({
      stationId: "dwd-cdc:02559",
      ts: Date.UTC(2026, 11, 11) / 1000,
      snowDepthCm: null, // -999
    });
    expect(rows[1]!.snowDepthCm).toBe(0);
    expect(rows[2]!.snowDepthCm).toBe(5);
  });

  it("handles a numeric snow value", () => {
    const text = [
      "STATIONS_ID;MESS_DATUM;SHK_TAG;eor",
      "       2559;20261214;   12;eor",
      "",
    ].join("\n");
    const rows = parseCdcDailyKl(text, {
      id: "dwd-cdc:02559",
      externalId: "02559",
    });
    expect(rows[0]).toMatchObject({ snowDepthCm: 12 });
  });
});

describe("DWD_BRIGHTSKY_STATIONS registry", () => {
  it("contains explicit normalised valley/alpine stations with no Bright Sky field names", () => {
    expect(DWD_BRIGHTSKY_STATIONS.length).toBeGreaterThanOrEqual(6);
    for (const s of DWD_BRIGHTSKY_STATIONS) {
      expect(s.provider).toBe("dwd-brightsky");
      expect(s.id).toBe(`dwd:${s.externalId}`);
      expect(s.active).toBe(true);
      expect(s.lat).toBeGreaterThan(47);
      expect(s.lat).toBeLessThan(50);
      expect(s.lon).toBeGreaterThan(9);
      expect(s.lon).toBeLessThan(14);
      const asRecord = s as unknown as Record<string, unknown>;
      expect(asRecord.dwd_station_id).toBeUndefined();
      expect(asRecord.station_name).toBeUndefined();
      expect(asRecord.height).toBeUndefined();
    }
  });

  it("includes valley stations below LWD minimum elevation (coverage complement)", () => {
    const min = Math.min(...DWD_BRIGHTSKY_STATIONS.map((s) => s.elevationM));
    expect(min).toBeLessThan(1000); // LWD min is 1340m
    const kempten = DWD_BRIGHTSKY_STATIONS.find(
      (s) => s.externalId === "02559",
    );
    expect(kempten?.elevationM).toBeCloseTo(705.2, 1);
  });
});
