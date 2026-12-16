import type {
  BBox,
  CellCountsByResolution,
  ModelEvaluation,
  ModelParams,
  ModelSnapshot,
  ProviderId,
  TerrainCell,
} from "@alpine/shared";

/**
 * Runtime snapshot the HTTP layer reads. It combines the model output with the
 * static terrain grid and coverage metadata needed to serve tiles and `/api/meta`.
 *
 * `values` and `terrain` are keyed by H3 index. The object is treated as
 * immutable once published; a new epoch means a new object (ADR-0003).
 */
export interface RuntimeSnapshot {
  readonly epoch: number;
  readonly computedAt: number;
  readonly degraded: boolean;
  readonly model: ModelParams;
  readonly evaluation: ModelEvaluation | null;
  readonly coverage: {
    readonly radiusM: number;
    readonly bbox: BBox;
    readonly providerIds: readonly ProviderId[];
    readonly stationCount: number;
    readonly cellCounts: CellCountsByResolution;
  };
  readonly terrain: ReadonlyMap<string, TerrainCell>;
  readonly values: ModelSnapshot["values"];
}
