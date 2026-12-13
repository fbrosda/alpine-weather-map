# 0013. Derive coverage from station data; no region polygon

- Status: Accepted
- Date: 2026-12-13
- Amends: ADR-0002, ADR-0007, ADR-0008 (they assume a fixed region polygon)

## Context

ADR-0002 and ADR-0008 clip the grid to a hand-drawn region polygon (initially the Bavarian Alps).
That polygon is an arbitrary boundary with three problems:

1. It is maintained by hand and drifts from reality — areas with stations can fall outside it, and
   areas inside it may have no station within useful distance.
2. It contradicts the intended growth model. Adding a provider (GeoSphere, SLF, South Tyrol) would
   require redrawing the boundary, so coverage would change by editing data rather than by adding
   data.
3. It is redundant. The map is already limited by where observations exist; a separate geometric
   mask adds a second, competing definition of "covered".

Requirement: show data **wherever it is available**, and let coverage grow and shrink with the set
of active sources.

## Decision

No region polygon anywhere in the pipeline. Coverage is derived from the station registry.

- **Coverage envelope** = union over active stations of a disk of influence radius `R`
  (model parameter, initial value 25 km, validated by leave-one-out error as a function of station
  distance). A cell is covered if its centroid lies within `R` of at least one active station.
- **Precompute** takes the station registry and `R`, not a polygon:
  1. bbox = bounding box of active stations, expanded by `R`;
  2. enumerate cells per resolution inside the bbox with `h3-js`;
  3. keep cells whose centroid is within `R` of an active station (the nearest-station index gives
     this for free);
  4. sample DEM elevation/slope/aspect **only for cells that have no terrain row yet**.
- **Incremental and idempotent**: terrain rows are keyed by `h3`, so a rebuild inserts only new
  cells. Removed stations shrink the served coverage; their terrain rows stay for reuse if the
  station returns, but are not served.
- **Serving** uses the active coverage cell set. There is no hard edge on the map: cell confidence
  already decays with distance, so opacity reaches zero at `R` (ADR-0009).
- **DEM extract** is cut from the envelope bbox instead of a fixed region; the global
  `planet.pmtiles` remains the source.
- **`/api/meta`** reports coverage: bbox, `R`, station and provider counts, covered cell counts per
  resolution, coverage epoch, and station-distance error statistics.
- Coverage is recomputed when the station registry changes (station added, removed, or a provider
  enabled), not on the 10-minute weather cycle.

## Alternatives considered

- **Keep a hand-drawn polygon (previous decision).** Rejected for the reasons in Context; it makes
  "add a provider" a mapping task and creates phantom covered/uncovered areas.
- **Bounding box of stations as the cell set.** Rejected: the corners of a bbox can be 100 km from
  the nearest station, so the map would claim coverage it cannot support, and one outlier station
  expands the box quadratically.
- **Global precompute of all land.** Rejected: DEM sampling and storage would explode for cells no
  station can inform; it also implies coverage where there is no data.
- **Elevation mask (e.g. cells above 300 m).** Rejected: it is a terrain criterion, not a data
  criterion — it would paint unmonitored ranges and exclude monitored valleys.
- **Administrative boundaries (states/countries).** Rejected: prevents border-crossing growth and
  reintroduces exactly the maintenance problem.
- **Compute cell terrain on demand for requested cells.** Rejected: DEM decode and neighbourhood
  sampling move onto the request path, breaking the memory-only serving model (ADR-0005), and
  slope/aspect need neighbouring pixels anyway.
- **Provider-declared polygon masks.** Not modelled now; adapters may supply an optional mask later
  if a source's real coverage is polygonal (new ADR).

## Consequences

- Coverage is emergent: enabling a provider grows the map, disabling one shrinks it, with no
  geometry to maintain. A station removed from a region leaves no coloured hexagons behind.
- The precompute becomes incremental; adding a provider samples only the new cells.
- The `terrain.region` column disappears; coverage metadata replaces it. Terrain rows are a
  global, h3-keyed cache that regional builds can be merged into.
- Cell count scales with the number of stations: the current ~140 stations with a 25 km radius
  cover roughly 1.5× the former polygon area, on the order of 200k cells at res 9. This must be
  measured in M1 and watched as sources are added.
- `R` is now a user-visible parameter that determines both what is shown and how much is
  precomputed. It must be documented, validated, and reported in `/api/meta`; changing it is an ADR.
- The map has no "border" to explain; the footer and legend therefore need a short statement that
  fading means distance from stations, not absence of weather.
