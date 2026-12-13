# Architecture Decision Records

Every non-trivial decision in this repository is recorded here (policy:
[`agents.md`](../../agents.md) §1). An ADR is immutable once accepted: to change a decision, add a
new ADR and mark the old one `Superseded by ADR-XXXX`.

## Index

| # | Title | Status | Date |
| --- | --- | --- | --- |
| [0001](0001-record-architecture-decisions.md) | Record architecture decisions | Accepted | 2026-12-13 |
| [0002](0002-two-layer-terrain-and-weather-model.md) | Two-layer model: static H3 terrain grid + dynamic nowcast | Accepted | 2026-12-13 |
| [0003](0003-server-side-mvt-over-client-side-protocol.md) | Serve Mapbox Vector Tiles from the backend instead of a client-side `h3://` protocol | Accepted | 2026-12-13 |
| [0004](0004-station-providers-lwd-and-dwd.md) | Ingest LWD Bayern and DWD in Phase 1 behind provider adapters | Accepted | 2026-12-13 |
| [0005](0005-sqlite-instead-of-duckdb-or-postgis.md) | SQLite via `node:sqlite`, database off the request path | Accepted | 2026-12-13 |
| [0006](0006-frontend-svelte-maplibre.md) | Frontend: Svelte 5 + Vite + MapLibre + uPlot, no H3 in the browser | Accepted | 2026-12-13 |
| [0007](0007-mapterhorn-dem-usage.md) | Mapterhorn DEM: local extract for precompute, capped raster for display, WASM decode | Accepted | 2026-12-13 |
| [0008](0008-h3-resolution-zoom-bands.md) | H3 resolutions 5–9 with zoom bands and centroid tile assignment | Accepted | 2026-12-13 |
| [0009](0009-uncertainty-and-snow-depth-honesty.md) | Surface uncertainty; snow as a snowline band, not a per-cell field | Accepted | 2026-12-13 |
| [0010](0010-bare-worktree-repository-layout.md) | Bare worktree container with one worktree per branch | Accepted | 2026-12-13 |

## Template

```markdown
# NNNN. Short imperative title

- Status: Proposed | Accepted | Superseded by ADR-XXXX
- Date: YYYY-MM-DD
- Supersedes: ADR-XXXX (optional)

## Context

What problem or force makes a decision necessary. Facts, constraints, measurements.

## Decision

What we do, stated so that a reader can check compliance.

## Alternatives considered

Each rejected option with the reason it lost. At least one; “do nothing” counts.

## Consequences

Positive, negative, and what becomes harder. Follow-ups that are now required.
```
