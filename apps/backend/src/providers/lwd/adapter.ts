import type { Observation, Station } from "@alpine/shared";
import type { StationProvider } from "../provider.js";
import {
  LWD_BASE_URL,
  LWD_CADENCE_MS,
  LWD_PROVIDER_ID,
  LWD_USER_AGENT,
  normalizeObservations,
  normalizeStation,
} from "./parse.js";
import { LWD_STATIONS } from "./registry.js";
import type { LwdObservationRaw, LwdStationRaw } from "./types.js";

export type FetchLike = typeof fetch;

export interface LwdAdapterOptions {
  readonly baseUrl?: string;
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
  /** Last successful fetch completion time (ms). */
  fetchedAtMs?: number;
  /** Last parsed payload, reused on 304. */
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

export class LwdProvider implements StationProvider {
  readonly id = LWD_PROVIDER_ID;
  readonly cadenceMs: number;

  private readonly baseUrl: string;
  private readonly userAgent: string;
  private readonly fetchFn: FetchLike;
  private readonly now: () => number;
  private readonly minPollIntervalMs: number;
  private readonly semaphore: Semaphore;
  private readonly cache = new Map<string, CacheEntry>();

  constructor(options: LwdAdapterOptions = {}) {
    this.baseUrl = options.baseUrl ?? LWD_BASE_URL;
    this.userAgent = options.userAgent ?? LWD_USER_AGENT;
    this.cadenceMs = options.cadenceMs ?? LWD_CADENCE_MS;
    this.fetchFn = options.fetchFn ?? fetch;
    this.now = options.now ?? (() => Date.now());
    this.minPollIntervalMs = options.minPollIntervalMs ?? this.cadenceMs;
    this.semaphore = new Semaphore(options.maxConcurrency ?? 2);
  }

  listStations(): readonly Station[] {
    return LWD_STATIONS;
  }

  /** Parse a stations metadata payload (e.g. from a fixture) into registry rows. */
  parseStationsPayload(payload: readonly LwdStationRaw[]): Station[] {
    return payload.map((raw) => normalizeStation(raw));
  }

  /** Parse a series payload (e.g. from a fixture) into normalised observations. */
  parseObservationsPayload(
    payload: readonly LwdObservationRaw[],
    station: Pick<Station, "id" | "externalId">,
    options: { sinceEpochS?: number } = {},
  ): Observation[] {
    return normalizeObservations(payload, station, {
      sinceEpochS: options.sinceEpochS,
      nowEpochS: Math.floor(this.now() / 1000),
    });
  }

  async fetchStations(): Promise<readonly Station[]> {
    const payload = await this.getJson<readonly LwdStationRaw[]>(
      "/public/weatherstations/all",
      { respectMinInterval: false },
    );
    return this.parseStationsPayload(payload);
  }

  async fetchObservations(
    station: Station,
    options: { sinceEpochS?: number } = {},
  ): Promise<readonly Observation[]> {
    const payload = await this.getJson<readonly LwdObservationRaw[]>(
      `/public/weatherWeb/${encodeURIComponent(station.externalId)}`,
      { respectMinInterval: true },
    );
    return this.parseObservationsPayload(payload, station, options);
  }

  private async getJson<T>(
    path: string,
    opts: { respectMinInterval: boolean },
  ): Promise<T> {
    const url = `${this.baseUrl}${path}`;
    const entry = this.cache.get(url) ?? {};
    const nowMs = this.now();
    if (
      opts.respectMinInterval &&
      entry.fetchedAtMs !== undefined &&
      nowMs - entry.fetchedAtMs < this.minPollIntervalMs &&
      entry.payload !== undefined
    ) {
      // Never poll faster than the source cadence; reuse last payload.
      return entry.payload as T;
    }

    await this.semaphore.acquire();
    try {
      const response = await this.fetchWithBackoff(url, entry);
      if (response.status === 304) {
        if (entry.payload === undefined) {
          throw new Error(`LWD 304 without cached payload for ${url}`);
        }
        entry.fetchedAtMs = this.now();
        this.cache.set(url, entry);
        return entry.payload as T;
      }
      if (!response.ok) {
        throw new Error(`LWD request failed ${response.status} for ${url}`);
      }
      const data = (await response.json()) as T;
      const etag = response.headers.get("etag") ?? undefined;
      const lastModified = response.headers.get("last-modified") ?? undefined;
      this.cache.set(url, {
        etag,
        lastModified,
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
          accept: "application/json",
        };
        if (entry.etag) headers["if-none-match"] = entry.etag;
        if (entry.lastModified)
          headers["if-modified-since"] = entry.lastModified;
        const res = await this.fetchFn(url, { headers });
        if (res.status === 304) return res;
        if (!isRetryableStatus(res.status) || attempt === maxAttempts) {
          return res;
        }
      } catch (err) {
        if (attempt === maxAttempts) throw err;
      }
      await sleep(delayMs);
      delayMs *= 2;
    }
    // Unreachable, but keeps TS happy.
    throw new Error(`LWD request failed for ${url}`);
  }
}

export const lwdProvider = new LwdProvider();
