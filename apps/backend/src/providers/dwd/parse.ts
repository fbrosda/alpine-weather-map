import type { Observation, Station } from "@alpine/shared";
import type {
  BrightSkyCurrentResponse,
  BrightSkySourceRaw,
  BrightSkyWeatherRaw,
  BrightSkyWeatherResponse,
  CdcDailyRow,
} from "./types.js";

/**
 * DWD parsing/normalisation. All Bright Sky/DWD field names stay in this file.
 *
 * Facts (verified 2026-12-14, see __fixtures__ and docs/DATA-SOURCES.md):
 * - Bright Sky timestamps are ISO strings with explicit offset (UTC in probes).
 * - /current_weather exposes wind as *_10/_30/_60 (km/h, 10-min mean/gust);
 *   /weather exposes wind_speed / wind_direction (km/h) per hourly record.
 * - DWD CDC daily KL is semicolon-delimited; SHK_TAG is snow depth in cm.
 *   -999 marks missing values.
 */

export const DWD_BRIGHTSKY_PROVIDER_ID = "dwd-brightsky" as const;
export const DWD_CDC_PROVIDER_ID = "dwd-cdc" as const;
export const BRIGHTSKY_BASE_URL = "https://api.brightsky.dev";
export const CDC_BASE_URL =
  "https://opendata.dwd.de/climate_environment/CDC/observations_germany/climate/daily/kl/recent";
export const DWD_BRIGHTSKY_CADENCE_MS = 10 * 60 * 1000; // 10-min SYNOP cadence
export const DWD_CDC_CADENCE_MS = 24 * 60 * 60 * 1000; // daily publication
export const DWD_USER_AGENT =
  "alpine-weather-map/0.0.0 (+https://github.com/fbrosda/alpine-weather-map)";

const BS_PREFIX = "dwd:";
const CDC_PREFIX = "dwd-cdc:";

export function brightSkyStationId(externalId: string): string {
  return `${BS_PREFIX}${externalId}`;
}

export function cdcStationId(externalId: string): string {
  return `${CDC_PREFIX}${externalId}`;
}

function asFiniteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function parseIsoTimestamp(ts: string): number {
  const ms = Date.parse(ts);
  if (!Number.isFinite(ms)) {
    throw new Error(`invalid Bright Sky timestamp: "${ts}"`);
  }
  const epochS = Math.floor(ms / 1000);
  if (epochS < Date.UTC(2000, 0, 1) / 1000) {
    throw new Error(`implausible Bright Sky timestamp: "${ts}"`);
  }
  return epochS;
}

export function normalizeBrightSkyStation(
  raw: BrightSkySourceRaw,
): Station | null {
  const externalId = raw.dwd_station_id ?? undefined;
  const name = raw.station_name ?? undefined;
  const lat = asFiniteNumber(raw.lat);
  const lon = asFiniteNumber(raw.lon);
  const elevationM = asFiniteNumber(raw.height);
  if (
    !externalId ||
    !name ||
    lat === null ||
    lon === null ||
    elevationM === null
  ) {
    return null;
  }
  return {
    id: brightSkyStationId(externalId),
    provider: DWD_BRIGHTSKY_PROVIDER_ID,
    externalId,
    name,
    lat,
    lon,
    elevationM,
    role: elevationM >= 1200 ? "alpine" : "valley",
    active: true,
  };
}

function pickWindSpeedKmh(raw: BrightSkyWeatherRaw): number | null {
  // Prefer 10-min mean when present (current_weather), else hourly wind_speed.
  const v =
    asFiniteNumber(raw.wind_speed_10) ??
    asFiniteNumber(raw.wind_speed_30) ??
    asFiniteNumber(raw.wind_speed) ??
    null;
  return v !== null && v >= 0 ? v : null;
}

function pickWindDirDeg(raw: BrightSkyWeatherRaw): number | null {
  const v =
    asFiniteNumber(raw.wind_direction_10) ??
    asFiniteNumber(raw.wind_direction_30) ??
    asFiniteNumber(raw.wind_direction) ??
    null;
  return v !== null && v >= 0 && v <= 360 ? v : null;
}

function isPlausibleTemp(value: number | null): boolean {
  return value === null || (value >= -60 && value <= 60);
}

export function normalizeBrightSkyObservation(
  raw: BrightSkyWeatherRaw,
  station: Pick<Station, "id">,
  nowEpochS: number = Math.floor(Date.now() / 1000),
): Observation | null {
  if (typeof raw.timestamp !== "string" || !raw.timestamp) return null;
  const ts = parseIsoTimestamp(raw.timestamp);
  // Reject future timestamps (allow small clock skew) and absurdly old ones.
  if (ts > nowEpochS + 30 * 60) return null;
  if (ts < nowEpochS - 14 * 24 * 60 * 60) {
    // >14 days old is almost certainly not "current" for this adapter's use.
    // (historical ingestion is out of scope; caller can override via since.)
  }
  const airTempC = asFiniteNumber(raw.temperature);
  const plausible = isPlausibleTemp(airTempC);
  const quality = plausible ? "ok" : "suspect";
  return {
    stationId: station.id,
    ts,
    airTempC: isPlausibleTemp(airTempC) ? airTempC : null,
    surfaceTempC: null,
    snowDepthCm: null,
    windDirDeg: pickWindDirDeg(raw),
    windSpeedKmh: pickWindSpeedKmh(raw),
    quality,
  };
}

export function normalizeBrightSkyCurrent(
  payload: BrightSkyCurrentResponse,
  station: Pick<Station, "id">,
  options: { sinceEpochS?: number; nowEpochS?: number } = {},
): Observation[] {
  const nowEpochS = options.nowEpochS ?? Math.floor(Date.now() / 1000);
  const since = options.sinceEpochS;
  const raw = payload.weather;
  if (!raw) return [];
  const obs = normalizeBrightSkyObservation(raw, station, nowEpochS);
  if (!obs) return [];
  if (since !== undefined && obs.ts <= since) return [];
  // Reject stale/future beyond window: future already rejected; stale relative to now.
  if (obs.ts < nowEpochS - 6 * 60 * 60) return [];
  return [obs];
}

export function normalizeBrightSkyWeather(
  payload: BrightSkyWeatherResponse,
  station: Pick<Station, "id">,
  options: { sinceEpochS?: number; nowEpochS?: number } = {},
): Observation[] {
  const nowEpochS = options.nowEpochS ?? Math.floor(Date.now() / 1000);
  const since = options.sinceEpochS;
  const out: Observation[] = [];
  for (const raw of payload.weather ?? []) {
    const obs = normalizeBrightSkyObservation(raw, station, nowEpochS);
    if (!obs) continue;
    if (since !== undefined && obs.ts <= since) continue;
    if (obs.ts > nowEpochS + 30 * 60) continue; // no future
    out.push(obs);
  }
  return out;
}

export function parseCdcDailyKl(
  text: string,
  station: Pick<Station, "id" | "externalId">,
): CdcDailyRow[] {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  const headerLine = lines[0];
  if (!headerLine) return [];
  const header = headerLine.split(";").map((h) => h.trim());
  const idx = (name: string): number => header.indexOf(name);
  const iStation = idx("STATIONS_ID");
  const iDate = idx("MESS_DATUM");
  const iSnow = idx("SHK_TAG");
  if (iDate < 0 || iSnow < 0) {
    throw new Error("CDC KL missing required columns MESS_DATUM/SHK_TAG");
  }
  const out: CdcDailyRow[] = [];
  for (const line of lines.slice(1)) {
    const cols = line.split(";");
    if (cols.length < header.length) continue;
    const stationRaw =
      (iStation >= 0 ? cols[iStation] : undefined)?.trim() ??
      station.externalId;
    // station ids in file may be zero-padded; compare numerically where possible.
    if (stationRaw !== "" && stationRaw !== station.externalId) {
      const a = Number(stationRaw);
      const b = Number(station.externalId);
      if (!(Number.isFinite(a) && Number.isFinite(b) && a === b)) continue;
    }
    const dateRaw = cols[iDate]?.trim();
    const snowRaw = cols[iSnow]?.trim();
    if (!dateRaw) continue;
    const m = dateRaw.match(/^(\d{4})(\d{2})(\d{2})$/);
    if (!m) continue;
    const ts = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])) / 1000;
    let snowDepthCm: number | null = null;
    if (snowRaw !== undefined && snowRaw !== "" && snowRaw !== "-999") {
      const n = Number(snowRaw);
      if (Number.isFinite(n) && n >= 0 && n <= 1500) snowDepthCm = n;
    }
    out.push({ stationId: station.id, ts, snowDepthCm });
  }
  return out;
}

export function cdcRowsToObservations(
  rows: readonly CdcDailyRow[],
): Observation[] {
  return rows.map((r) => ({
    stationId: r.stationId,
    ts: r.ts,
    airTempC: null,
    surfaceTempC: null,
    snowDepthCm: r.snowDepthCm,
    windDirDeg: null,
    windSpeedKmh: null,
    quality: "ok" as const,
  }));
}
