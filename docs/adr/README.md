# Architecture Decision Records

Every non-trivial decision in this repository is recorded here (policy:
[`AGENTS.md`](../../AGENTS.md) §1). An ADR is immutable once accepted: to change a decision, add a
new ADR and mark the old one `Superseded by ADR-XXXX`.

## Index

| # | Title | Status | Date |
| --- | --- | --- | --- |
| [0001](0001-RECORD-ARCHITECTURE-DECISIONS.md) | Record architecture decisions | Accepted | 2026-12-13 |
| [0002](0002-TWO-LAYER-TERRAIN-AND-WEATHER-MODEL.md) | Two-layer model: static H3 terrain grid + dynamic nowcast | Accepted | 2026-12-13 |
| [0003](0003-SERVER-SIDE-MVT-OVER-CLIENT-SIDE-PROTOCOL.md) | Serve Mapbox Vector Tiles from the backend instead of a client-side `h3://` protocol | Accepted | 2026-12-13 |
| [0004](0004-STATION-PROVIDERS-LWD-AND-DWD.md) | Ingest LWD Bayern and DWD in Phase 1 behind provider adapters | Accepted | 2026-12-13 |
| [0005](0005-SQLITE-INSTEAD-OF-DUCKDB-OR-POSTGIS.md) | SQLite via `node:sqlite`, database off the request path | Accepted | 2026-12-13 |
| [0006](0006-FRONTEND-SVELTE-MAPLIBRE.md) | Frontend: Svelte 5 + Vite + MapLibre + uPlot, no H3 in the browser | Accepted | 2026-12-13 |
| [0007](0007-MAPTERHORN-DEM-USAGE.md) | Mapterhorn DEM: local extract for precompute, capped raster for display, WASM decode | Accepted | 2026-12-13 |
| [0008](0008-H3-RESOLUTION-ZOOM-BANDS.md) | H3 resolutions 5–9 with zoom bands and centroid tile assignment | Accepted | 2026-12-13 |
| [0009](0009-UNCERTAINTY-AND-SNOW-DEPTH-HONESTY.md) | Surface uncertainty; snow as a snowline band, not a per-cell field | Accepted | 2026-12-13 |
| [0010](0010-BARE-WORKTREE-REPOSITORY-LAYOUT.md) | Bare worktree container with one worktree per branch | Accepted | 2026-12-13 |
| [0011](0011-BSD-3-CLAUSE-LICENSE.md) | Licence the code under BSD-3-Clause | Accepted | 2026-12-13 |
| [0012](0012-FEATURE-NAMED-WORKTREES.md) | Name worktrees after individual features, not areas | Accepted | 2026-12-13 |
| [0013](0013-COVERAGE-FROM-STATION-DATA.md) | Derive coverage from station data; no region polygon | Accepted | 2026-12-13 |
| [0014](0014-BOOTSTRAP-ON-MAIN-AND-FEATURE-BRANCHES.md) | Bootstrap on main, one branch per observable outcome | Accepted | 2026-12-13 |
| [0015](0015-HOSTED-OPENFREEMAP-BASEMAP-WITH-HILLSHADE.md) | Hosted OpenFreeMap basemap with Mapterhorn hillshade | Accepted | 2026-12-13 |
| [0016](0016-TYPESCRIPT-SOURCE-WORKSPACES.md) | TypeScript source workspaces, no build step in development | Accepted | 2026-12-13 |
| [0017](0017-ESLINT-AND-PRETTIER.md) | ESLint and Prettier for linting and formatting | Accepted | 2026-12-13 |
| [0018](0018-VITEST-FOR-UNIT-TESTS.md) | Vitest for unit tests | Accepted | 2026-12-13 |
| [0019](0019-FLAT-2D-CAMERA-WITH-TERRAIN-ON-AND-HIGHER-DEM-DISPLAY-ZOOM.md) | Flat 2D camera with terrain on and higher-zoom hillshade | Accepted | 2026-12-15 |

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
