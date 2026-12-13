# Alpine Weather Map

Interactive, terrain-aware weather map for the Alps. Live station measurements are projected
onto a high-resolution DEM using Uber H3 hexagons, so a valley, a slope and a summit a few
hundred metres apart can carry different values instead of one interpolated blob.

**Status: bootstrap skeleton.** The workspace, shared contracts, `tileCells`, a Fastify `/healthz`
and an empty Vite/Svelte dev server are on `main`; product behaviour starts on feature branches
([ADR-0014](docs/adr/0014-BOOTSTRAP-ON-MAIN-AND-FEATURE-BRANCHES.md)). The technical decisions are
recorded in [`docs/adr/`](docs/adr/README.md); the design is in [`ARCHITECTURE.md`](ARCHITECTURE.md);
working conventions for humans and AI agents are in [`AGENTS.md`](AGENTS.md).

## Getting started

Requires Node 26 and pnpm 12 — see [`docs/SETUP.md`](docs/SETUP.md).

```bash
pnpm install
pnpm check          # lint, format check, type check, unit tests
pnpm dev:api        # Fastify on http://127.0.0.1:3000, GET /healthz
pnpm dev:map        # Vite on http://127.0.0.1:5173 (proxies /api and /healthz)
```

Both servers bind `127.0.0.1` only; publishing them is a user-side step (Tailscale Serve or an SSH
tunnel).

## What it does

- **Terrain-aware field, not flat interpolation.** A static H3 grid (resolutions 5–9) stores mean
  elevation, slope and aspect per cell. Live station values are fitted to a vertical profile and
  then projected onto that terrain.
- **Zoom-dependent granularity.** Coarse overview hexagons at low zoom, valley- and slope-scale
  cells (~200 m edge at res 9) at high zoom.
- **Transparent cells.** Clicking a hexagon shows the modelled values, the confidence, and the
  reference stations the value was derived from, including their measured time series.
- **Honest uncertainty.** Modelled values are labelled as estimates, every cell carries a
  confidence value, and the model is validated leave-one-out against a nearest-station baseline.
- **3D relief.** Mapterhorn terrain with hillshading and optional terrain exaggeration; the hex
  layer drapes onto the terrain mesh.

## How it works

1. **Precompute (per source or DEM change, incremental).** Mapterhorn Terrarium DEM → mean
   elevation, slope and aspect per H3 cell (res 5–9) → SQLite, together with the nearest reference
   stations per cell. Coverage is the union of station influence disks, so it grows when sources
   are added — there is no region boundary to maintain.
2. **Ingest (every 10 minutes).** Provider adapters normalise LWD Bayern (10-minute, high alpine)
   and DWD via Bright Sky (hourly, valley stations) into one observation table.
3. **Model.** Robust elevation regression plus inverse-distance weighting of the residuals,
   including inversion detection and a per-cell confidence.
4. **Serve.** Fastify returns Mapbox Vector Tiles built server-side per `(res, z, x, y)`; the
   terrain grid and the current model snapshot live in memory, so no database is on the
   request path.
5. **Render.** MapLibre GL JS with Svelte 5: hosted OpenFreeMap basemap, Mapterhorn hillshade and
   terrain, one hex layer per resolution with zoom bands, station markers, cell detail panel and
   time-series chart. Cartography and the display DEM are fetched from their hosts by the browser;
   this service hosts only weather (ADR-0015).

## Repository layout

This repository uses the bare worktree-container layout (see
[ADR-0010](docs/adr/0010-BARE-WORKTREE-REPOSITORY-LAYOUT.md)): independent worktrees per
branch, so backend and frontend work never collide.

```text
alpine-weather-map/          # container: not a checkout itself
├── .bare/                   # the git repository
├── .git                     # pointer file: "gitdir: ./.bare"
└── main/                    # worktree for branch main (tracked files live here)
```

**One worktree per feature**, not per app area: named after the feature, created when work starts
and removed once merged (ADR-0012). Run from the container root:

```bash
git worktree add -b feat/terrain-precompute feat-terrain-precompute main
git worktree list
git worktree remove feat-terrain-precompute
```

Planned monorepo layout inside any worktree:

```text
packages/shared/      # shared types, H3 helpers, tile-cell assignment
apps/backend/         # Fastify API, providers, model, precompute scripts, SQLite
apps/frontend/        # Svelte 5 + Vite + MapLibre + uPlot
docs/                 # architecture decision records and reference notes
```

## Documentation

| Document | Content |
| --- | --- |
| [`ARCHITECTURE.md`](ARCHITECTURE.md) | System design, data flow, storage schema, API contract, model, milestones |
| [`AGENTS.md`](AGENTS.md) | Workflow and rules for AI-assisted development; decision-recording policy |
| [`docs/SETUP.md`](docs/SETUP.md) | Verified toolchain, install commands, dependency list |
| [`docs/DATA-SOURCES.md`](docs/DATA-SOURCES.md) | Probed endpoints, field mappings, licences, caveats |
| [`docs/adr/`](docs/adr/README.md) | Architecture Decision Records (every decision goes here) |

## Milestones

`main` first receives the bootstrap skeleton — workspace, shared contracts, `tileCells`, the Fastify
route registry and an empty Vite/Svelte dev server — and then stays frozen until a feature merges.
Everything with runtime behaviour is developed on a short-lived feature branch
([ADR-0014](docs/adr/0014-BOOTSTRAP-ON-MAIN-AND-FEATURE-BRANCHES.md)).

| # | Scope | Branches |
| --- | --- | --- |
| M0 | Toolchain, DEM decode spike, provider contract fixtures, payload/DEM benchmarks | `spike/dem-decode` |
| M1 | Terrain grid precompute (elevation, slope, aspect, nearest stations, tile index) | `feat/terrain-precompute` |
| M2 | Ingestion, persistence, model v0, tile + cell + station API | `feat/lwd-provider`, `feat/dwd-provider`, `feat/tile-serving`, then `feat/ingest-loop` |
| M3 | Map: terrain, hex layers, zoom bands, click panel, station chart | `feat/map-shell`, then `feat/weather-layers`, `feat/cell-detail` |
| M4 | Model v1: inversions, leave-one-out validation, confidence, snowline band | `feat/model-lapse-idw`, then `feat/snowline-band` |
| M5 | 24 h rewind, caching, mobile, end-to-end test, attribution page | `feat/time-rewind`, `feat/deploy-service`, `feat/e2e-smoke` |

Six wave-1 branches (`feat/terrain-precompute`, both provider adapters, `feat/model-lapse-idw`,
`feat/tile-serving`, `feat/map-shell`) can run in parallel because they consume only the contract
types. Wave-2 branches start when their two inputs are merged, not before.

## Scope and non-goals

This is a **visualisation and nowcasting aid**, not an official warning product. Values are
model estimates, not measurements; no avalanche danger ratings are derived from them. Coverage is
data-driven: the map shows hexagons wherever an active station is within influence distance, so it
starts in the Bavarian Alps with LWD and DWD and grows as providers are added (Austria, Switzerland,
South Tyrol). There is no hand-drawn region boundary.

## Data sources and attribution

- **LWD Bayern** (Lawinenwarndienst Bayern) — alpine stations, 10-minute data. Public web data
  published without warranty; the API used here is undocumented. **Not redistributable** without
  clarification; see [docs/DATA-SOURCES.md](docs/DATA-SOURCES.md).
- **Deutscher Wetterdienst (DWD)** — station observations via Bright Sky and the CDC open-data
  archive, licensed CC-BY 4.0; attribution required.
- **Mapterhorn** — Terrarium DEM tiles, free with attribution (`© Mapterhorn`).
- **OpenStreetMap via OpenFreeMap** — vector basemap, ODbL data (`© OpenStreetMap contributors`,
  `© OpenMapTiles`), hosted and key-less; no tiles are archived or redistributed here.

## License

Code and documentation in this repository are licensed under the **BSD 3-Clause License**
(`SPDX-License-Identifier: BSD-3-Clause`), see [LICENSE](LICENSE). Copyright (c) 2026 Fabian Brosda.

The licence covers this repository's code, not the upstream data: LWD Bayern observations remain
subject to the provider's terms and are not redistributed here, DWD data is CC-BY 4.0, and
Mapterhorn tiles require attribution. See [ADR-0011](docs/adr/0011-BSD-3-CLAUSE-LICENSE.md).
