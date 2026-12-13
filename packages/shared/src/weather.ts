import type { H3Index } from "./h3.js";

/**
 * Providers are normalised at the adapter boundary. No provider field name
 * may leak past it (AGENTS.md §5, ADR-0004).
 */
export type ProviderId = "lwd" | "dwd-brightsky" | "dwd-cdc";

export type StationRole = "alpine" | "valley" | "reference";

export interface Station {
  readonly id: string;
  readonly provider: ProviderId;
  readonly externalId: string;
  readonly name: string;
  /** WGS84 degrees. */
  readonly lat: number;
  readonly lon: number;
  readonly elevationM: number;
  readonly role: StationRole;
  /** Display metadata from the provider only; never defines coverage. */
  readonly regionName?: string;
  readonly active: boolean;
}

/** `suspect` observations are stored but down-weighted; see ADR-0009. */
export type ObservationQuality = "ok" | "suspect";

/**
 * One normalised measurement. Timestamps are UTC epoch seconds; local time is
 * a presentation concern (AGENTS.md §6).
 */
export interface Observation {
  readonly stationId: string;
  readonly ts: number;
  readonly airTempC: number | null;
  readonly surfaceTempC: number | null;
  readonly snowDepthCm: number | null;
  readonly windDirDeg: number | null;
  readonly windSpeedKmh: number | null;
  readonly quality: ObservationQuality;
}

/** Parameters of one model run; persisted verbatim in `model_runs`. */
export interface ModelParams {
  /** Vertical temperature gradient in °C per 1000 m; positive during an inversion. */
  readonly lapseRateCPer1000m: number;
  /** Half-width of the local regression window, kilometres. */
  readonly windowKm: number;
  readonly idwPower: number;
  /** Extra "distance" per 1000 m of elevation difference in the 3-D IDW metric. */
  readonly elevationPenaltyPer1000m: number;
  readonly inversion: boolean;
}

/** A modelled cell value. It is an estimate, never a measurement (ADR-0009). */
export interface CellValue {
  readonly h3: H3Index;
  readonly airTempC: number | null;
  readonly surfaceTempC: number | null;
  readonly snowDepthCm: number | null;
  /** 0…1, from data density and validation error; never smoothed for looks. */
  readonly confidence: number;
  readonly contributingStations: number;
}

export interface ElevationBandError {
  readonly minElevationM: number;
  readonly maxElevationM: number;
  readonly stations: number;
  readonly maeC: number;
  readonly biasC: number;
  /** Nearest-station baseline error for the same stations and window. */
  readonly baselineMaeC: number;
}

/** Leave-one-out validation result reported in `model_runs.eval_json`. */
export interface ModelEvaluation {
  readonly stationCount: number;
  readonly overallMaeC: number;
  readonly baselineMaeC: number;
  readonly bands: readonly ElevationBandError[];
  /** Validation window, UTC epoch seconds. */
  readonly windowFrom: number;
  readonly windowTo: number;
}

/** The in-memory snapshot every request reads; swapped atomically per epoch. */
export interface ModelSnapshot {
  readonly epoch: number;
  readonly computedAt: number;
  readonly params: ModelParams;
  readonly values: ReadonlyMap<H3Index, CellValue>;
  readonly evaluation: ModelEvaluation | null;
  readonly degraded: boolean;
}
