import type { Observation, ProviderId, Station } from "@alpine/shared";

/**
 * Minimal provider boundary (ADR-0004): adapters normalise to shared types and
 * keep provider quirks/field names local. Scheduling lives outside the adapter.
 */
export interface StationProvider {
  readonly id: ProviderId;
  /** Source cadence in milliseconds; polling faster than this is not allowed. */
  readonly cadenceMs: number;
  /** Normalised station registry rows owned by this provider. */
  listStations(): readonly Station[];
  /**
   * Fetch and normalise observations for one station. `sinceEpochS` is a
   * best-effort lower bound (e.g. last stored timestamp) used for filtering.
   */
  fetchObservations(
    station: Station,
    options?: { sinceEpochS?: number },
  ): Promise<readonly Observation[]>;
}
