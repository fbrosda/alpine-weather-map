import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import {
  LWD_STATIONS,
  normalizeObservation,
  normalizeObservations,
  normalizeStation,
  parseLwdTimestamp,
  parseStationElevation,
} from "./index.js";
import type { LwdObservationRaw, LwdStationRaw } from "./types.js";

function fixture(name: string): unknown {
  const path = fileURLToPath(
    new URL(`./__fixtures__/${name}`, import.meta.url),
  );
  return JSON.parse(readFileSync(path, "utf8")) as unknown;
}

const stationsFixture = fixture(
  "weatherstations-all.reduced.json",
) as LwdStationRaw[];
const seriesFixture = fixture(
  "weatherWeb-15.reduced.json",
) as LwdObservationRaw[];

describe("parseLwdTimestamp", () => {
  it("parses Bavarian local time as UTC epoch seconds (CET winter)", () => {
    // 2026-12-12 00:10:00 CET = 2025? wait 2026-12 is CET (UTC+1)
    // 00:10:00 local CET => 23:10:00 previous day UTC
    const epoch = parseLwdTimestamp("2026-12-12 00:10:00");
    expect(epoch).toBe(Date.UTC(2026, 11, 11, 23, 10, 0) / 1000);
  });

  it("handles CEST summer offset", () => {
    // 2026-07-15 12:00:00 CEST = 10:00:00 UTC
    const epoch = parseLwdTimestamp("2026-07-15 12:00:00");
    expect(epoch).toBe(Date.UTC(2026, 6, 15, 10, 0, 0) / 1000);
  });

  it("rejects invalid timestamps", () => {
    expect(() => parseLwdTimestamp("nope")).toThrow(/invalid LWD timestamp/);
  });
});

describe("parseStationElevation", () => {
  it("prefers temperature sensor elevation over wind/generic", () => {
    const raw = stationsFixture.find((s) => s.stationId === "15");
    expect(raw).toBeDefined();
    // Herzogstand: temp 1575, wind 1625, generic 1625/1575
    expect(parseStationElevation(raw as LwdStationRaw)).toBe(1575);
  });

  it("falls back to generic altitude when no per-sensor field", () => {
    expect(
      parseStationElevation({
        stationId: "x",
        name: "X",
        position: { lat: 1, lng: 2, alt: null },
        altitude: "1340 m ü. NN",
      }),
    ).toBe(1340);
  });
});

describe("normalizeStation", () => {
  it("maps a real LWD station fixture to a normalised Station (no LWD leak)", () => {
    const raw = stationsFixture.find(
      (s) => s.stationId === "15",
    ) as LwdStationRaw;
    const station = normalizeStation(raw);

    expect(station).toEqual({
      id: "lwd:15",
      provider: "lwd",
      externalId: "15",
      name: "Herzogstand",
      lat: 47.60675397247621,
      lon: 11.311971351861473,
      elevationM: 1575,
      role: "alpine",
      regionName: "Bayerische Voralpen West",
      active: true,
    });

    // no raw LWD field names leak
    const asRecord = station as unknown as Record<string, unknown>;
    for (const leaked of [
      "stationId",
      "position",
      "altitude",
      "altitudeTemperature",
      "TS",
      "TL",
    ]) {
      expect(asRecord[leaked]).toBeUndefined();
    }
  });
});

describe("normalizeObservation", () => {
  const station = { id: "lwd:15", externalId: "15" };
  const nowEpochS = Date.UTC(2026, 11, 14, 20, 0, 0) / 1000; // 2026-12-14T20:00:00Z

  it("maps a real LWD series row to a normalised Observation", () => {
    const raw = seriesFixture.find(
      (r) => r.TS === "2026-12-14 20:50:00",
    ) as LwdObservationRaw;
    const obs = normalizeObservation(raw, station, nowEpochS + 3600);

    expect(obs).not.toBeNull();
    expect(obs).toMatchObject({
      stationId: "lwd:15",
      airTempC: -2.4,
      surfaceTempC: -2.8,
      snowDepthCm: 53.4,
      windDirDeg: 282,
      quality: "ok",
    });
    // 20:50:00 local CET (UTC+1) => 19:50:00 UTC
    expect(obs?.ts).toBe(Date.UTC(2026, 11, 14, 19, 50, 0) / 1000);
    // ff 3.59 m/s * 3.6 = 12.924 km/h (verified from LWD webclient)
    expect(obs?.windSpeedKmh).toBeCloseTo(12.924, 3);
  });

  it("converts wind speed from m/s to km/h", () => {
    const raw = seriesFixture[0] as LwdObservationRaw; // ff 0.03 m/s
    const obs = normalizeObservation(raw, station, nowEpochS);
    expect(obs?.windSpeedKmh).toBeCloseTo(0.108, 3);
  });

  it("filters observations not belonging to the station", () => {
    const raw = { ...(seriesFixture[0] as LwdObservationRaw), ID: "99" };
    expect(normalizeObservation(raw, station, nowEpochS)).toBeNull();
  });

  it("rejects future timestamps", () => {
    const raw = {
      ...(seriesFixture[0] as LwdObservationRaw),
      TS: "2099-01-01 00:00:00",
    };
    expect(normalizeObservation(raw, station, nowEpochS)).toBeNull();
  });

  it("returns null for missing numeric values without crashing", () => {
    const raw: LwdObservationRaw = {
      TS: "2026-12-14 20:40:00",
      ID: "15",
      TL: null,
      HS: null,
    };
    const obs = normalizeObservation(raw, station, nowEpochS + 3600);
    expect(obs).not.toBeNull();
    expect(obs?.airTempC).toBeNull();
    expect(obs?.snowDepthCm).toBeNull();
    expect(obs?.windSpeedKmh).toBeNull();
  });
});

describe("normalizeObservations", () => {
  const station = { id: "lwd:15", externalId: "15" };
  const nowEpochS = Date.UTC(2026, 11, 14, 20, 0, 0) / 1000;

  it("normalises a fixture series and applies since filter", () => {
    const all = normalizeObservations(seriesFixture, station, { nowEpochS });
    expect(all).toHaveLength(4);
    // since the second row
    const since = all[1]?.ts;
    const filtered = normalizeObservations(seriesFixture, station, {
      nowEpochS,
      sinceEpochS: since,
    });
    expect(filtered).toHaveLength(2);
    expect(
      filtered.every((o) => (since === undefined ? true : o.ts > since)),
    ).toBe(true);
  });
});

describe("LWD_STATIONS registry", () => {
  it("contains 20 normalised alpine stations with no LWD field names", () => {
    expect(LWD_STATIONS).toHaveLength(20);
    for (const s of LWD_STATIONS) {
      expect(s.provider).toBe("lwd");
      expect(s.id).toBe(`lwd:${s.externalId}`);
      expect(s.role).toBe("alpine");
      expect(s.active).toBe(true);
      // temp-sensor elevation can be lower than wind sensor (e.g. Hörmoos 1280m)
      expect(s.elevationM).toBeGreaterThanOrEqual(1000);
      expect(s.elevationM).toBeLessThanOrEqual(3000);
      expect(s.lat).toBeGreaterThan(47);
      expect(s.lat).toBeLessThan(48);
      expect(s.lon).toBeGreaterThan(10);
      expect(s.lon).toBeLessThan(14);
      const asRecord = s as unknown as Record<string, unknown>;
      expect(asRecord.stationId).toBeUndefined();
      expect(asRecord.position).toBeUndefined();
      expect(asRecord.altitude).toBeUndefined();
    }
  });

  it("includes known stations with parsed elevations (temp-sensor preference)", () => {
    const herzogstand = LWD_STATIONS.find((s) => s.externalId === "15");
    expect(herzogstand?.elevationM).toBe(1575); // temp sensor, not wind 1625
    const zugspitze = LWD_STATIONS.find((s) => s.externalId === "3");
    expect(zugspitze?.elevationM).toBe(2420); // temp/snow at Zugspitzplatt
  });
});
