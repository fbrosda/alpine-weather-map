import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import type { Observation, Station } from "@alpine/shared";
import type { StationProvider } from "../provider.js";
import {
  BRIGHTSKY_BASE_URL,
  CDC_BASE_URL,
  DWD_BRIGHTSKY_CADENCE_MS,
  DWD_BRIGHTSKY_PROVIDER_ID,
  DWD_CDC_CADENCE_MS,
  DWD_CDC_PROVIDER_ID,
  DWD_USER_AGENT,
  cdcRowsToObservations,
  normalizeBrightSkyCurrent,
  normalizeBrightSkyWeather,
  parseCdcDailyKl,
} from "./parse.js";
import { DWD_BRIGHTSKY_STATIONS } from "./registry.js";
import type {
  BrightSkyCurrentResponse,
  BrightSkyWeatherResponse,
} from "./types.js";

const execFileAsync = promisify(execFile);

export type FetchLike = typeof fetch;

export interface DwdAdapterOptions {
  readonly brightSkyBaseUrl?: string;
  readonly cdcBaseUrl?: string;
  readonly userAgent?: string;
  readonly cadenceMs?: number;
  readonly maxConcurrency?: number;
  readonly fetchFn?: FetchLike;
  /** For tests/controlled runs; defaults to Date.now(). */
  readonly now?: () => number;
  /** Min interval between poll cycles per station (defaults to cadence). */
  readonly minPollIntervalMs?: number;
}

interface CacheEntry {
  etag?: string;
  lastModified?: string;
  fetchedAtMs?: number;
  payload?: unknown;
}

class Semaphore {
  private active = 0;
  private readonly queue: Array<() => void> = [];
  constructor(private readonly limit: number) {}
  async acquire(): Promise<void> {
    if (this.limit <= 0) return;
    if (this.active < this.limit) {
      this.active += 1;
      return;
    }
    await new Promise<void>((resolve) => this.queue.push(resolve));
    this.active += 1;
  }
  release(): void {
    this.active = Math.max(0, this.active - 1);
    const next = this.queue.shift();
    if (next) next();
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function isRetryableStatus(status: number): boolean {
  return status === 429 || status >= 500;
}

class PoliteHttp {
  readonly fetchFn: FetchLike;
  readonly now: () => number;
  readonly userAgent: string;
  private readonly semaphore: Semaphore;
  private readonly cache = new Map<string, CacheEntry>();

  constructor(opts: {
    fetchFn: FetchLike;
    now: () => number;
    userAgent: string;
    maxConcurrency: number;
  }) {
    this.fetchFn = opts.fetchFn;
    this.now = opts.now;
    this.userAgent = opts.userAgent;
    this.semaphore = new Semaphore(opts.maxConcurrency);
  }

  async getJson<T>(
    url: string,
    options: { minPollIntervalMs: number; respectMinInterval: boolean },
  ): Promise<T> {
    const entry = this.cache.get(url) ?? {};
    const nowMs = this.now();
    if (
      options.respectMinInterval &&
      entry.fetchedAtMs !== undefined &&
      nowMs - entry.fetchedAtMs < options.minPollIntervalMs &&
      entry.payload !== undefined
    ) {
      return entry.payload as T;
    }
    await this.semaphore.acquire();
    try {
      const response = await this.fetchWithBackoff(url, entry);
      if (response.status === 304) {
        if (entry.payload === undefined) {
          throw new Error(`DWD 304 without cached payload for ${url}`);
        }
        entry.fetchedAtMs = this.now();
        this.cache.set(url, entry);
        return entry.payload as T;
      }
      if (!response.ok) {
        throw new Error(`DWD request failed ${response.status} for ${url}`);
      }
      const data = (await response.json()) as T;
      this.cache.set(url, {
        etag: response.headers.get("etag") ?? undefined,
        lastModified: response.headers.get("last-modified") ?? undefined,
        fetchedAtMs: this.now(),
        payload: data,
      });
      return data;
    } finally {
      this.semaphore.release();
    }
  }

  async getBuffer(
    url: string,
    options: { minPollIntervalMs: number; respectMinInterval: boolean },
  ): Promise<Uint8Array> {
    const entry = this.cache.get(url) ?? {};
    const nowMs = this.now();
    if (
      options.respectMinInterval &&
      entry.fetchedAtMs !== undefined &&
      nowMs - entry.fetchedAtMs < options.minPollIntervalMs &&
      entry.payload !== undefined
    ) {
      return entry.payload as Uint8Array;
    }
    await this.semaphore.acquire();
    try {
      const response = await this.fetchWithBackoff(url, entry);
      if (response.status === 304) {
        if (entry.payload === undefined) {
          throw new Error(`DWD 304 without cached payload for ${url}`);
        }
        entry.fetchedAtMs = this.now();
        this.cache.set(url, entry);
        return entry.payload as Uint8Array;
      }
      if (!response.ok) {
        throw new Error(`DWD request failed ${response.status} for ${url}`);
      }
      const data = new Uint8Array(await response.arrayBuffer());
      this.cache.set(url, {
        etag: response.headers.get("etag") ?? undefined,
        lastModified: response.headers.get("last-modified") ?? undefined,
        fetchedAtMs: this.now(),
        payload: data,
      });
      return data;
    } finally {
      this.semaphore.release();
    }
  }

  private async fetchWithBackoff(
    url: string,
    entry: CacheEntry,
  ): Promise<Response> {
    const maxAttempts = 4;
    let delayMs = 500;
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      try {
        const headers: Record<string, string> = {
          "user-agent": this.userAgent,
          accept: "application/json,*/*",
        };
        if (entry.etag) headers["if-none-match"] = entry.etag;
        if (entry.lastModified)
          headers["if-modified-since"] = entry.lastModified;
        const res = await this.fetchFn(url, { headers });
        if (res.status === 304) return res;
        if (!isRetryableStatus(res.status) || attempt === maxAttempts)
          return res;
      } catch (err) {
        if (attempt === maxAttempts) throw err;
      }
      await sleep(delayMs);
      delayMs *= 2;
    }
    throw new Error(`DWD request failed for ${url}`);
  }
}

export interface BrightSkyAdapterOptions extends DwdAdapterOptions {
  /** Use /weather?date=...&last_date=... instead of /current_weather. */
  readonly mode?: "current" | "weather";
}

export class BrightSkyProvider implements StationProvider {
  readonly id = DWD_BRIGHTSKY_PROVIDER_ID;
  readonly cadenceMs: number;

  private readonly baseUrl: string;
  private readonly http: PoliteHttp;
  private readonly minPollIntervalMs: number;
  private readonly mode: "current" | "weather";

  constructor(options: BrightSkyAdapterOptions = {}) {
    this.baseUrl = options.brightSkyBaseUrl ?? BRIGHTSKY_BASE_URL;
    this.cadenceMs = options.cadenceMs ?? DWD_BRIGHTSKY_CADENCE_MS;
    this.minPollIntervalMs = options.minPollIntervalMs ?? this.cadenceMs;
    this.mode = options.mode ?? "current";
    this.http = new PoliteHttp({
      fetchFn: options.fetchFn ?? fetch,
      now: options.now ?? (() => Date.now()),
      userAgent: options.userAgent ?? DWD_USER_AGENT,
      maxConcurrency: options.maxConcurrency ?? 2,
    });
  }

  listStations(): readonly Station[] {
    return DWD_BRIGHTSKY_STATIONS;
  }

  parseCurrentPayload(
    payload: BrightSkyCurrentResponse,
    station: Pick<Station, "id">,
    options: { sinceEpochS?: number; nowEpochS?: number } = {},
  ): Observation[] {
    return normalizeBrightSkyCurrent(payload, station, options);
  }

  parseWeatherPayload(
    payload: BrightSkyWeatherResponse,
    station: Pick<Station, "id">,
    options: { sinceEpochS?: number; nowEpochS?: number } = {},
  ): Observation[] {
    return normalizeBrightSkyWeather(payload, station, options);
  }

  async fetchObservations(
    station: Station,
    options: { sinceEpochS?: number } = {},
  ): Promise<readonly Observation[]> {
    const nowEpochS = Math.floor(this.http.now() / 1000);
    if (this.mode === "weather") {
      // Bright Sky /weather requires date; request the last 2 days window.
      const end = new Date(nowEpochS * 1000);
      const start = new Date((nowEpochS - 2 * 24 * 60 * 60) * 1000);
      const fmt = (d: Date): string => d.toISOString().slice(0, 10);
      const url = `${this.baseUrl}/weather?dwd_station_id=${encodeURIComponent(station.externalId)}&date=${fmt(start)}&last_date=${fmt(end)}`;
      const payload = await this.http.getJson<BrightSkyWeatherResponse>(url, {
        minPollIntervalMs: this.minPollIntervalMs,
        respectMinInterval: true,
      });
      return this.parseWeatherPayload(payload, station, {
        ...options,
        nowEpochS,
      });
    }

    const url = `${this.baseUrl}/current_weather?dwd_station_id=${encodeURIComponent(station.externalId)}`;
    const payload = await this.http.getJson<BrightSkyCurrentResponse>(url, {
      minPollIntervalMs: this.minPollIntervalMs,
      respectMinInterval: true,
    });
    return this.parseCurrentPayload(payload, station, {
      ...options,
      nowEpochS,
    });
  }
}

export class DwdCdcSnowProvider implements StationProvider {
  readonly id = DWD_CDC_PROVIDER_ID;
  readonly cadenceMs: number;

  private readonly baseUrl: string;
  private readonly http: PoliteHttp;
  private readonly minPollIntervalMs: number;

  constructor(options: DwdAdapterOptions = {}) {
    this.baseUrl = options.cdcBaseUrl ?? CDC_BASE_URL;
    this.cadenceMs = options.cadenceMs ?? DWD_CDC_CADENCE_MS;
    this.minPollIntervalMs = options.minPollIntervalMs ?? this.cadenceMs;
    this.http = new PoliteHttp({
      fetchFn: options.fetchFn ?? fetch,
      now: options.now ?? (() => Date.now()),
      userAgent: options.userAgent ?? DWD_USER_AGENT,
      maxConcurrency: options.maxConcurrency ?? 1,
    });
  }

  listStations(): readonly Station[] {
    // CDC uses the same station identities; expose as CDC provider rows with
    // the CDC id prefix so provider/source is explicit.
    return DWD_BRIGHTSKY_STATIONS.map((s) => ({
      ...s,
      id: `dwd-cdc:${s.externalId}`,
      provider: DWD_CDC_PROVIDER_ID,
    }));
  }

  parseTextPayload(
    text: string,
    station: Pick<Station, "id" | "externalId">,
    options: { sinceEpochS?: number } = {},
  ): Observation[] {
    const rows = parseCdcDailyKl(text, station);
    const filtered =
      options.sinceEpochS === undefined
        ? rows
        : rows.filter((r) => r.ts > (options.sinceEpochS as number));
    return cdcRowsToObservations(filtered);
  }

  async fetchObservations(
    station: Station,
    options: { sinceEpochS?: number } = {},
  ): Promise<readonly Observation[]> {
    // File naming: tageswerte_KL_{SSSSS}_akt.zip where SSSSS is zero-padded to 5.
    const padded = station.externalId.padStart(5, "0");
    const url = `${this.baseUrl}/tageswerte_KL_${padded}_akt.zip`;
    const zipBytes = await this.http.getBuffer(url, {
      minPollIntervalMs: this.minPollIntervalMs,
      respectMinInterval: true,
    });
    const text = await this.extractProductFile(zipBytes);
    return this.parseTextPayload(text, station, options);
  }

  private async extractProductFile(zipBytes: Uint8Array): Promise<string> {
    const dir = await mkdtemp(path.join(tmpdir(), "dwd-cdc-"));
    const zipPath = path.join(dir, "kl.zip");
    try {
      await writeFile(zipPath, zipBytes);
      // Use python3's stdlib zipfile to avoid relying on unzip flag variants.
      const script = [
        "import sys, zipfile",
        "z = zipfile.ZipFile(sys.argv[1])",
        "names = [n for n in z.namelist() if n.startswith('produkt_') and n.endswith('.txt')]",
        "if not names: raise SystemExit('no produkt file')",
        "sys.stdout.write(z.read(names[0]).decode('utf-8', errors='replace'))",
      ].join("\n");
      const { stdout } = await execFileAsync("python3", [
        "-c",
        script,
        zipPath,
      ]);
      return stdout;
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
}

export const brightSkyProvider = new BrightSkyProvider();
export const dwdCdcSnowProvider = new DwdCdcSnowProvider();
