# 0004. Ingest LWD Bayern and DWD in Phase 1 behind provider adapters

- Status: Accepted
- Date: 2026-12-13

## Context

LWD Bayern is the obvious primary source: 10-minute data, snow depth, high-alpine sites, and the
project's home region. Probing the undocumented API returned all 20 stations live, but with
elevations from **1340 m to 2960 m (median 1720 m) and no station below 1200 m**.

Consequences of an LWD-only build: valleys (Garmisch 708 m, Oberstdorf 813 m, Bad Tölz 658 m) would
be pure downward extrapolation over 600–2000 m; inversions, which live at 800–1800 m, would be
undetectable; and the "capture temperature inversions" objective would be unreachable while the map
still looked authoritative.

DWD adds ~120 Bavarian stations including valley floors, via Bright Sky (hourly/current JSON) and
the CDC open-data archive (daily snow depth), under CC-BY 4.0.

## Decision

Phase 1 ingests **both** sources through one provider interface:

- LWD: 10-minute alpine backbone (temperature, surface temperature, snow depth, wind).
- DWD: hourly/current temperature and wind from Bright Sky, daily snow depth from CDC KL.
- Adapters normalise to `Observation {stationId, ts, t, hs, wind, quality}`; provider quirks and
  field names never leave the adapter.
- Every provider has a checked-in response fixture; tests never call live APIs.
- Politeness is mandatory: honest User-Agent, capped concurrency, conditional requests, backoff,
  no polling faster than the source cadence.
- New networks (GeoSphere, SLF, South Tyrol) are additional adapters plus registry rows.

## Alternatives considered

- **LWD only (original plan).** Rejected on the evidence above: it makes two of the three headline
  features unsupportable, and the absence of valley data is not fixable by better interpolation.
- **DWD only.** Rejected: no fine-grained alpine snow data, hourly instead of 10-minute resolution.
- **Bulk CDC 10-minute archives instead of Bright Sky.** Deferred: the archive is one zip per
  station (~120 requests per cycle); the M1 spike decides with a documented criterion.
- **Commercial/crowd weather APIs.** Rejected for now: cost, licence and provenance questions
  outweigh the benefit of extra stations.

## Consequences

- The station registry needs a `role` (alpine/valley) so the model can treat mixed regimes.
- Two failure domains; a dead provider degrades the snapshot instead of failing the cycle.
- Attribution for DWD and handling rules for LWD must be visible in the UI and in
  `docs/data-sources.md`.
- The elevation range 500–2960 m makes inversion detection feasible and must be validated
  leave-one-out (ADR-0009).
