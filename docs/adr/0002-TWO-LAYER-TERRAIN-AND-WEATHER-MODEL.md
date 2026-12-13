# 0002. Two-layer model: static H3 terrain grid + dynamic nowcast

- Status: Accepted (coverage amended by [ADR-0013](0013-COVERAGE-FROM-STATION-DATA.md))
- Date: 2026-12-13

## Context

Alpine weather is strongly elevation-dependent; a valley floor and a summit 1.5 km above it lie
within a few kilometres. Naive interpolation across a map plane puts valley conditions on ridges
and vice versa, and hides inversions entirely. At the same time, station data is sparse: ~140
stations for ~13,000 km², and cells at the finest resolution are ~0.1 km².

## Decision

Split the problem into two layers.

1. **Static terrain grid.** For every H3 cell in the region at resolutions 5–9, precompute mean
   elevation, slope, aspect and the nearest reference stations. Computed once per DEM version.
2. **Dynamic nowcast.** Poll stations, fit a vertical profile, and project it onto the
   precomputed cell elevations every 10 minutes.

The elevation is the model's independent variable, not a rendered detail: a cell's value is
`profile(z_cell)` plus a residual field, so the terrain drives the interpolation.

## Alternatives considered

- **2-D interpolation in the map plane (IDW/kriging on lat/lon).** Rejected: it cannot represent a
  lapse rate or an inversion, and produces systematically wrong valley values.
- **Raster grid instead of H3.** Rejected: no equal-area cells, awkward zoom-dependent
  aggregation, and a second geometry system next to the vector tiles.
- **Request-time DEM sampling.** Rejected: repeating slope/aspect work per request on a 2-core box,
  and it would put a raster reader on the request path.
- **Full NWP model output.** Rejected: different product, far heavier, and it would not be
  traceable to the local stations that make the map interesting.

## Consequences

- Precompute is the expensive step; it must be reproducible and versioned.
- The grid is a few MB and fits in memory, which later allows a database-free request path.
- Model quality is bounded by station density and must be communicated (ADR-0009).
- A new region is a polygon plus a DEM extract plus a station registry, not a rewrite.
