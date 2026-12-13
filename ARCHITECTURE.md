# Architecture

Status: design accepted; bootstrap skeleton in place, no product behaviour yet. Every decision
referenced here is recorded in [`docs/adr/`](docs/adr/README.md); this document describes the
resulting system and is updated when ADRs change it.

## 1. Goals and non-goals

**Goals**

- Show live weather station measurements across alpine terrain with elevation-aware detail
  down to ~200 m (H3 res 9), from a coarse regional overview up.
- Make the derivation legible: any cell can be traced to the stations and parameters behind it.
- Keep the pipeline small enough to run on a single unprivileged 2-core machine, with no
  service dependencies beyond the Node process.
- Stay open to additional station networks without reworking the core.

**Non-goals**

- Official warnings, avalanche danger assessment, or any safety-critical claim.
- Nowcasting/prediction beyond interpolation of current observations.
- Multi-tenant hosting, user accounts, write APIs.
- Publishing redistributable copies of restricted upstream data.

## 2. System context

```text
            ┌────────────────────────────┐
  LWD Bayern│ api-la-dok.bayern.de       │ 10 min, 20 alpine stations
  DWD       │ Bright Sky + CDC open data │ hourly/current + daily snow, ~120 valley stations
  Mapterhorn│ Terrarium DEM (PMTiles)    │ static, 30 m baseline, lidar where published
            └──────────────┬─────────────┘
                           │
        ┌──────────────────┴──────────────────┐
        │  BACKEND (single Node 26 process)   │
        │                                     │
        │  providers/   adapters + normaliser │
        │  ingest/      10-min scheduler      │
        │  store/       SQLite (node:sqlite)  │
        │  model/       snapshot + estimator  │
        │  tiles/       MVT encoder + LRU     │
        │  http/        Fastify routes        │
        └──────────────────┬──────────────────┘
                           │  JSON + MVT over HTTP (loopback)
        ┌──────────────────┴──────────────────┐
        │  FRONTEND (Svelte 5 + MapLibre)     │
        │  DEM + hillshade + terrain          │
        │  hex layers r5…r9 with zoom bands   │
        │  station markers, cell panel, chart │
        └─────────────────────────────────────┘
```

## 3. Domain model: two layers

**Layer 1 — static terrain.** H3 cells covered by the active station network — the union of station
influence disks, no geometric region (ADR-0013) — precomputed per DEM version: mean elevation,
slope, aspect, plus the nearest reference stations and their distance/elevation difference.
Deterministic given the station registry, the influence radius and the DEM version; loaded into
memory at boot and extended incrementally when sources are added.

**Layer 2 — dynamic weather.** Observations per station, a model snapshot recomputed every
10 minutes (lapse-rate fit, residuals, snowline), and per-cell values derived from the snapshot
on demand. Nothing dynamic is persisted as cell values; only observations and model metadata are.

This split is why the system stays small: the expensive part (on the order of 200k cells × DEM
sampling) runs once per source or DEM change, and the 10-minute cycle is a fit over ~140 stations.

## 4. Data sources

| Source | Parameters | Cadence | Coverage | Licence |
| --- | --- | --- | --- | --- |
| LWD Bayern | air temp, surface temp, snow depth, wind | 10 min, ~2.5 days history | 20 stations, 1340–2960 m | public data, no explicit open licence, undocumented API |
| DWD Bright Sky | air temp, wind, humidity, pressure | hourly / current | ~120 Bavarian stations incl. valleys | CC-BY 4.0 |
| DWD CDC daily | snow depth, daily aggregates | daily | ~150 Bavarian stations | CC-BY 4.0 |
| Mapterhorn | Terrarium elevation, 512 px tiles | static, versioned | global 30 m, lidar where available | free with attribution |
| OpenFreeMap (OSM) | vector basemap: water, roads, boundaries, labels | hosted, continuously updated | global | ODbL data, OpenMapTiles schema, attribution |

Exact endpoints, field mappings and caveats: [`docs/DATA-SOURCES.md`](docs/DATA-SOURCES.md).
The absence of valley stations in LWD alone is why DWD is a Phase 1 requirement, not an
extension (ADR-0004).

## 5. Static precompute

Input: the active station registry, the influence radius `R`, and Mapterhorn DEM tiles. **No region
polygon**: coverage is derived from the stations (ADR-0013).

1. **Coverage envelope.** bbox = bounding box of active stations, expanded by `R`. Enumerate cells
   per resolution inside the bbox with `h3-js` and keep those whose centroid is within `R` of at
   least one active station. This is the covered cell set; it grows and shrinks with the sources.
2. **DEM extract.** `pmtiles extract --bbox=…` over the envelope bbox; only needed by this
   pipeline, never served to browsers (ADR-0007).
3. **Terrain sampling, incremental.** For every covered cell that has no terrain row yet: mean
   elevation from the DEM pixels inside the hexagon, slope and aspect from a plane fit on the
   surrounding ~30 m neighbourhood, centroid coordinates. Decode Terrarium WebP tile by tile into
   per-cell buckets (no full mosaic in memory); existing rows are reused as-is.
4. **Station ranking.** Top-k nearest stations per cell (horizontal distance and elevation
   difference), biased to keep both high and low stations. The same distance feeds coverage and
   confidence.
5. **Tile index.** Cells assigned to a tile by **centroid**, stored in `tiles(res, z, x, y, h3)`.
   Centroid assignment means each hexagon exists in exactly one tile and needs no clipping or
   duplication at tile edges.

Output: one SQLite file, a few MB, reproducible from station registry + radius + DEM version. A new
source means "run again", not "redraw a boundary"; only new cells are sampled.

Expected scale: the current network (~140 stations, `R` = 25 km) covers roughly 1.5× the former
Bavarian-Alps polygon, on the order of 200k cells at r9 (~29k at r8, ~4k at r7). Measure in M1 and
watch it as providers are added.

The basemap is deliberately outside this pipeline: it is hosted by OpenFreeMap and requested by the
browser directly, so growing coverage never triggers a base-map extraction (ADR-0015).

## 6. Runtime pipeline

Every 10 minutes:

1. **Fetch** — providers polled with politeness (single configured User-Agent, capped concurrency,
   conditional requests, backoff). A failing provider never aborts the cycle.
2. **Normalise** — map provider fields to `Observation {stationId, ts, t, hs, wind, quality}`
   and upsert into `obs`. Future timestamps and stale data are rejected, not resampled.
3. **Snapshot** — fit the model, produce `{epoch, params, perCell values, eval}` in memory and a
   `model_runs` row. `epoch` is the cache-busting key for tiles.

Model (v1, see ADR-0002 and §8): robust elevation regression `T ≈ a + β·z` per ~20 km window,
residual IDW in a 3-D metric with an elevation penalty, freshness weighting, inversion flag when
β > 0, and a leave-one-out error estimate per elevation band.

## 7. Serving

| Endpoint | Purpose |
| --- | --- |
| `GET /api/tiles/{res}/{z}/{x}/{y}.mvt?e=<epoch>` | MVT for one tile, ~150 features at r9/z13 |
| `GET /api/cells/:h3` | Full cell detail: values, confidence, contributing stations |
| `GET /api/stations` | Registry + latest values + per-station freshness |
| `GET /api/stations/:id/series?from=&to=` | Measurement series for the detail chart |
| `GET /api/meta` | Epoch, model params, validation summary, data attribution, coverage (radius, bbox, station/provider counts, cell counts) |
| `GET /healthz` | Liveness plus per-provider freshness |

Properties per feature: `t`, `ts` (surface temp), `h` (elevation), `sl`, `as`, `sd` (experimental),
`ci` (confidence), and `h3` as a string (numeric feature ids are uint64 and lose precision in JS).
No coordinates are sent for geometry; MapLibre receives real MVT polygons.

Delivery: built in-process from the in-memory snapshot and grid, cached in an LRU keyed by
`(res, z, x, y, epoch)`, served with `ETag: "<epoch>-<res>-<z>-<x>-<y>"`,
`Cache-Control: public, max-age=60, stale-while-revalidate=300`, gzip via Fastify. The database is
never on the request path (ADR-0005). Typical cost per tile: ~1–2 ms of encoding, ~4 KB gzipped.

Cartography is not served from here: the browser requests the basemap from OpenFreeMap and the
display DEM from Mapterhorn directly (ADR-0007, ADR-0015). A failed basemap request leaves a grey
background with working hexagons, not an empty page.

**Why MVT server-side** — measured on a res-9 tile (~154 cells): JSON payload 6.5 KB raw /
2.9 KB gzip, MVT ~6.6 KB raw / ~4 KB gzip. The difference is noise next to a single Mapterhorn
raster tile (~182 KB). Server-side MVT removes two browser dependencies, keeps one implementation
of cell→tile assignment, and gives HTTP caching; see ADR-0003.

## 8. Uncertainty and honesty

- Every cell carries `ci`, derived from distance to the nearest usable stations and the
  leave-one-out error; the frontend renders it as opacity/hatching, not as a hidden number.
- Modelled temperature is labelled an estimate; snow depth is **not** offered as a per-cell field
  by default — the shipped snow visualisation is a snowline band derived from station snow depths.
- Model changes are only accepted with a leave-one-out evaluation against a nearest-station
  baseline, and the result is recorded in `model_runs.eval_json` and shown in the UI footer.
- The footer states the network limitation (e.g. no LWD station below 1340 m) when relevant.

## 9. Frontend

Single map view, no routing:

- Mapterhorn `raster-dem` (`terrarium`, 512 px, display `maxzoom: 12`, overzoomed above) as a single
  source for both `map.setTerrain()` and an explicit `hillshade` layer — relief is what makes the
  map read as terrain. Fill layers drape onto the terrain mesh, so hexagons follow the relief
  without extrusion.
- Basemap: hosted OpenFreeMap style (`positron` light, `dark`), quiet by default; the style URL is
  configuration, and no cartography is served by this app (ADR-0015). Layer order: water and
  landcover → hillshade → roads and boundaries → labels → weather hexagons → legend.
- Five vector sources (`r5`…`r9`), each with `minzoom`/`maxzoom` matching its band and
  `maxzoom` set at the band top, cross-faded over ~0.5 zoom because H3 resolutions do not nest.
- Colour ramps for temperature and snow bands with an explicit legend; cells with low `ci` are
  visually softened.
- Click → `queryRenderedFeatures` gives the `h3` string → `/api/cells/:h3` → panel with values,
  confidence, contributing stations and a uPlot series per station.
- Svelte 5 runes, no state library, no CSS framework. MapLibre is instantiated in a Svelte action.

No `h3-js` in the browser: the server assigns cells and ships the id, so the client never
computes the grid (ADR-0006).

## 10. Storage

SQLite via `node:sqlite` (built into Node 26, no driver dependency):

```text
stations(id, provider, external_id, name, lat, lon, elevation_m, role, active, UNIQUE(provider, external_id))
obs(station_id, ts, t_c, hs_cm, wind_dir, wind_kmh, quality, PK(station_id, ts)) WITHOUT ROWID
terrain(h3, res, lon, lat, elev_m, slope_deg, aspect_deg, dem_version, PK(h3))
terrain_stations(h3, station_id, dist_m, dz_m, rank, PK(h3, rank))
tiles(res, z, x, y, h3, PK(res, z, x, y, h3))
coverage(epoch, radius_m, bbox, provider_ids, station_count, cell_count_json, created_at, PK(epoch))
model_runs(epoch, created_at, params_json, eval_json, PK(epoch))
```

`stations.region_name` is display metadata from the provider only; it does not define coverage.
Terrain rows are keyed by `h3`, so builds are incremental and mergeable across regions.

`journal_mode=WAL`, `synchronous=NORMAL`, bulk loads in one transaction. Migrations are numbered
SQL files tracked with `PRAGMA user_version`. Backups with `VACUUM INTO`. Retention: raw 10-minute
observations 30 days, hourly rollups kept.

## 11. Failure modes

| Failure | Behaviour |
| --- | --- |
| LWD API changes or disappears | adapter throws, last good snapshot keeps serving, `/healthz` reports stale, UI shows data age |
| DEM source unavailable | precompute only; runtime unaffected |
| Model has too few fresh stations | snapshot marked degraded; cells fall back to climatological lapse rate with low `ci` |
| Tile encoding overload | LRU + gzip; per-epoch immutability makes responses safely cacheable |

## 12. Upgrade paths

- **PostGIS** replaces SQLite only if a documented trigger fires (concurrent writers,
  per-request spatial aggregation, on-demand tiles at arbitrary resolution). See ADR-0005.
- **Additional networks** (GeoSphere, SLF, South Tyrol) are a provider adapter plus station
  registry rows; the coverage envelope grows automatically and the precompute samples only the new
  cells (ADR-0013).
- **Higher-detail terrain** (LfU Bayern DGM1, 1 m) is a DEM-version bump in the precompute; the
  schema does not change.
- **Time slider** reads `obs` history; already covered by the archive and the epoch field.

## 13. Milestones

M0 toolchain + spikes → M1 terrain grid → M2 ingest/model/API → M3 map → M4 model v1 +
validation → M5 polish. Details and acceptance criteria in [`AGENTS.md`](AGENTS.md) and the
README table.

## 14. Open questions

- Influence radius `R`: initial 25 km is a starting value, not a validated one. Needs a
  distance-vs-error analysis from leave-one-out and a decision on whether it varies by parameter
  (temperature vs snow) or by region.
- Whether the LWD endpoint may be used publicly at all; determines if LWD can ship in a
  deployed instance or only DWD.
- Snow line definition threshold (e.g. modelled depth crossing 5 cm) and how it is regionalised.
- Display DEM: keep Mapterhorn (~182 KB/tile) or add a lighter terrarium PNG source for
  bandwidth-constrained clients.
