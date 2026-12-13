import type { H3Index, Resolution } from "./h3.js";
import type {
  BBox,
  CellCountsByResolution,
  StationRef,
  TerrainCell,
} from "./terrain.js";
import type {
  CellValue,
  ModelEvaluation,
  ModelParams,
  Observation,
  ProviderId,
  Station,
  StationRole,
} from "./weather.js";

export type HealthStatus = "ok" | "degraded";

export interface ProviderHealth {
  readonly lastAttempt: number | null;
  readonly lastSuccess: number | null;
  /** True when the last success is older than the provider's cadence allows. */
  readonly stale: boolean;
}

export interface HealthResponse {
  readonly status: HealthStatus;
  readonly uptimeSeconds: number;
  readonly version: string;
  /** Empty until the first provider is wired in (`feat/ingest-loop`). */
  readonly providers: Readonly<Partial<Record<ProviderId, ProviderHealth>>>;
}

/** Parsed `GET /api/tiles/:res/:z/:x/:y.mvt` query and path parameters. */
export interface TileQuery {
  readonly res: Resolution;
  readonly z: number;
  readonly x: number;
  readonly y: number;
  /** Snapshot epoch; responses are immutable per epoch (ADR-0003). */
  readonly epoch?: number;
}

/** Attribution line for the UI footer and the "About this map" panel. */
export interface Attribution {
  readonly source: string;
  readonly text: string;
  readonly url: string;
  readonly license: string;
}

export interface CoverageSummary {
  readonly radiusM: number;
  readonly bbox: BBox;
  readonly providerIds: readonly ProviderId[];
  readonly stationCount: number;
  readonly cellCounts: CellCountsByResolution;
}

/** `GET /api/meta`: what the current snapshot was built from. */
export interface MetaResponse {
  readonly epoch: number;
  readonly computedAt: number;
  readonly degraded: boolean;
  readonly model: ModelParams;
  readonly evaluation: ModelEvaluation | null;
  readonly coverage: CoverageSummary;
  readonly attribution: readonly Attribution[];
}

export interface StationReading {
  readonly observation: Observation;
  readonly ageSeconds: number;
}

/** `GET /api/stations` row: registry data plus the latest normalised reading. */
export interface StationSummary {
  readonly id: string;
  readonly name: string;
  readonly provider: ProviderId;
  readonly role: StationRole;
  readonly lat: number;
  readonly lon: number;
  readonly elevationM: number;
  readonly latest: StationReading | null;
}

export interface StationsResponse {
  readonly epoch: number | null;
  readonly stations: readonly StationSummary[];
}

/** A reference station as shown in the cell panel, with its current weight. */
export interface ContributingStation extends StationRef {
  readonly station: Station;
  readonly latest: Observation | null;
  readonly weight: number;
}

/** `GET /api/cells/:h3`: the traceability promise of the map (README). */
export interface CellDetailResponse {
  readonly h3: H3Index;
  readonly epoch: number;
  readonly terrain: TerrainCell;
  readonly value: CellValue;
  readonly contributingStations: readonly ContributingStation[];
}

/** `GET /api/stations/:id/series?from=&to=` query, UTC epoch seconds. */
export interface SeriesQuery {
  readonly from: number;
  readonly to: number;
}

export interface SeriesPoint {
  readonly ts: number;
  readonly airTempC: number | null;
  readonly snowDepthCm: number | null;
  readonly windSpeedKmh: number | null;
}

export interface SeriesResponse {
  readonly stationId: string;
  readonly from: number;
  readonly to: number;
  readonly points: readonly SeriesPoint[];
}
