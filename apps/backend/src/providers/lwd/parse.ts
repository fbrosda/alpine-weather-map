import type { Observation, Station } from "@alpine/shared";
import type { LwdObservationRaw, LwdStationRaw } from "./types.js";

/**
 * LWD parsing/normalisation. All LWD field names and quirks stay in this file.
 *
 * Facts (verified 2026-12-14, see __fixtures__ and docs/DATA-SOURCES.md):
 * - TS is local Bavarian time without offset, 10-minute steps.
 * - ff/ffBoe raw values are m/s; the LWD webclient renders Math.round(ff * 3.6)
 *   as km/h (verified 2026-12-14), so we convert to km/h here.
 * - altitude is a messy string like "1625/1575 m ü. NN" with per-sensor labels;
 *   position.alt is null.
 */

export const LWD_PROVIDER_ID = "lwd" as const;
export const LWD_CADENCE_MS = 10 * 60 * 1000;
export const LWD_BASE_URL = "https://api-la-dok.bayern.de";
export const LWD_USER_AGENT =
  "alpine-weather-map/0.0.0 (+https://github.com/fbrosda/alpine-weather-map)";

const STATION_PREFIX = "lwd:";

export function stationId(externalId: string): string {
  return `${STATION_PREFIX}${externalId}`;
}

function asFiniteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function parseElevationMeters(label: string | undefined): number | null {
  if (!label) return null;
  // Prefer the explicit "(1234 m)" form used by per-sensor fields.
  const paren = label.match(/\((\d{3,4})\s*m\)/);
  if (paren) return Number(paren[1]);
  // Fallback: first integer (the leading value in "1625/1575 m ü. NN").
  const first = label.match(/(\d{3,4})/);
  return first ? Number(first[1]) : null;
}

/**
 * Choose a single representative station elevation. We prefer the temperature
 * sensor elevation (matches air temperature), then snow, then wind, then the
 * generic altitude string. The ambiguity is documented in DATA-SOURCES.md.
 */
export function parseStationElevation(raw: LwdStationRaw): number {
  const elevation =
    parseElevationMeters(raw.altitudeTemperature) ??
    parseElevationMeters(raw.altitudeSnowheight) ??
    parseElevationMeters(raw.altitudeWind) ??
    parseElevationMeters(raw.altitude);
  if (elevation === null) {
    throw new Error(
      `LWD station ${raw.stationId} (${raw.name}) has no parseable elevation`,
    );
  }
  return elevation;
}

export function normalizeStation(raw: LwdStationRaw): Station {
  const elevationM = parseStationElevation(raw);
  const externalId = String(raw.stationId);
  const station: Station = {
    id: stationId(externalId),
    provider: LWD_PROVIDER_ID,
    externalId,
    name: raw.name,
    lat: raw.position.lat,
    lon: raw.position.lng,
    elevationM,
    role: "alpine",
    active: true,
  };
  return raw.regionName ? { ...station, regionName: raw.regionName } : station;
}

function parseOffsetMinutes(zone: string, date: Date): number {
  // Use Intl to resolve the Europe/Berlin offset (CET/CEST) for a given instant.
  const dtf = new Intl.DateTimeFormat("en-US", {
    timeZone: zone,
    timeZoneName: "shortOffset",
    hour: "2-digit",
  });
  const part = dtf.formatToParts(date).find((p) => p.type === "timeZoneName");
  const value = part?.value ?? "GMT";
  const m = value.match(/GMT([+-])(\d{1,2})(?::?(\d{2}))?/);
  if (!m) return 0;
  const sign = m[1] === "-" ? -1 : 1;
  const hours = Number(m[2]);
  const minutes = Number(m[3] ?? "0");
  return sign * (hours * 60 + minutes);
}

/**
 * Parse an LWD local timestamp ("YYYY-MM-DD HH:MM:SS", no offset, Bavaria local)
 * to UTC epoch seconds. Interpreted in Europe/Berlin so DST is respected.
 */
export function parseLwdTimestamp(ts: string): number {
  const m = ts.match(/^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2}):(\d{2})$/);
  if (!m) {
    throw new Error(`invalid LWD timestamp: "${ts}"`);
  }
  const [, ys, mos, ds, hs, mis, ss] = m;
  const year = Number(ys);
  const month = Number(mos);
  const day = Number(ds);
  const hour = Number(hs);
  const minute = Number(mis);
  const second = Number(ss);
  // First guess: treat as UTC, then correct by the zone offset at that instant.
  const guessUtc = Date.UTC(year, month - 1, day, hour, minute, second);
  let offsetMin = parseOffsetMinutes("Europe/Berlin", new Date(guessUtc));
  let utcMs = guessUtc - offsetMin * 60_000;
  // Recompute once in case the guess straddled a DST transition.
  const offsetMin2 = parseOffsetMinutes("Europe/Berlin", new Date(utcMs));
  if (offsetMin2 !== offsetMin) {
    offsetMin = offsetMin2;
    utcMs = guessUtc - offsetMin * 60_000;
  }
  const epochS = Math.floor(utcMs / 1000);
  if (!Number.isFinite(epochS)) {
    throw new Error(`invalid LWD timestamp: "${ts}"`);
  }
  // Sanity: reject wildly out-of-range dates.
  if (year < 2000 || year > 2100) {
    throw new Error(`implausible LWD timestamp year: "${ts}"`);
  }
  return epochS;
}

function normalizeWindKmh(value: unknown): number | null {
  const n = asFiniteNumber(value);
  if (n === null || n < 0) return null;
  // Verified 2026-12-14 from the LWD webclient (main-L57D6YNH.js):
  // it displays Math.round(C.ff * 3.6) labelled "km/h", so raw ff/ffBoe are m/s.
  return n * 3.6;
}

function isPlausibleTemp(value: number | null): boolean {
  return value === null || (value >= -60 && value <= 60);
}

function isPlausibleSnow(value: number | null): boolean {
  return value === null || (value >= 0 && value <= 1500);
}

export function normalizeObservation(
  raw: LwdObservationRaw,
  station: Pick<Station, "id" | "externalId">,
  nowEpochS: number = Math.floor(Date.now() / 1000),
): Observation | null {
  if (String(raw.ID) !== station.externalId) {
    return null; // does not belong to this station
  }
  const ts = parseLwdTimestamp(raw.TS);
  // Reject future timestamps (allow small clock skew) and absurdly old ones.
  if (ts > nowEpochS + 30 * 60) return null;
  if (ts < Date.UTC(2000, 0, 1) / 1000) return null;

  const airTempC = asFiniteNumber(raw.TL);
  const surfaceTempC = asFiniteNumber(raw.TO);
  const snowDepthCm = asFiniteNumber(raw.HS);
  const windDirDegRaw = asFiniteNumber(raw.dd);
  const windDirDeg =
    windDirDegRaw !== null && windDirDegRaw >= 0 && windDirDegRaw <= 360
      ? windDirDegRaw
      : null;
  const windSpeedKmh = normalizeWindKmh(raw.ff);

  const plausible =
    isPlausibleTemp(airTempC) &&
    isPlausibleTemp(surfaceTempC) &&
    isPlausibleSnow(snowDepthCm);
  const quality = plausible ? "ok" : "suspect";

  return {
    stationId: station.id,
    ts,
    airTempC: isPlausibleTemp(airTempC) ? airTempC : null,
    surfaceTempC: isPlausibleTemp(surfaceTempC) ? surfaceTempC : null,
    snowDepthCm: isPlausibleSnow(snowDepthCm) ? snowDepthCm : null,
    windDirDeg,
    windSpeedKmh,
    quality,
  };
}

export function normalizeObservations(
  raws: readonly LwdObservationRaw[],
  station: Pick<Station, "id" | "externalId">,
  options: { sinceEpochS?: number; nowEpochS?: number } = {},
): Observation[] {
  const nowEpochS = options.nowEpochS ?? Math.floor(Date.now() / 1000);
  const since = options.sinceEpochS;
  const out: Observation[] = [];
  for (const raw of raws) {
    const obs = normalizeObservation(raw, station, nowEpochS);
    if (!obs) continue;
    if (since !== undefined && obs.ts <= since) continue;
    out.push(obs);
  }
  return out;
}
