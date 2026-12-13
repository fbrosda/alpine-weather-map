# 0008. H3 resolutions 5–9 with zoom bands and centroid tile assignment

- Status: Accepted (coverage amended by [ADR-0013](0013-COVERAGE-FROM-STATION-DATA.md))
- Date: 2026-12-13

## Context

The map must stay legible from a regional overview to slope scale. H3 offers equal-area cells with
stable ids and a cheap hierarchy, but resolutions do not nest (aperture 7), and a cell set per tile
must be assigned deterministically or hexagons are duplicated or cut at tile borders.

Area reference: res 5 ≈ 252 km², res 7 ≈ 5.2 km², res 8 ≈ 0.74 km², res 9 ≈ 0.105 km² (edge
≈ 200 m). For the ~13,300 km² region that is ~127k cells at res 9 and negligible counts below res 7.

## Decision

- Materialise **resolutions 5 to 9**, one vector source and one hex layer per resolution.
- Zoom bands: r5 ≤ z6, r6 z7–8, r7 z9–10, r8 z11–12, r9 ≥ z13. Each source sets `maxzoom` at its
  band top so tiles are fetched at the resolution's own zoom and overzoomed above it.
- **Centroid assignment**: a cell belongs to exactly one tile, the tile containing its centroid,
  precomputed into `tiles(res, z, x, y, h3)`. No clipping, no buffer duplication, no duplicate
  features across tiles.
- Cross-fade layers over ~0.5 zoom at band edges to hide the visible re-mosaic caused by
  non-nesting resolutions.
- All cells are clipped to a region polygon; the polygon and its version are part of the
  precompute input.

## Alternatives considered

- **Nested/single-resolution display with client aggregation.** Rejected: aggregating res-9 values
  on the fly would either lose information or misrepresent inversion structure.
- **Hexagons furthest from the viewer (“view-dependent” resolution).** Rejected: complex, and
  screen-space distortion tricks are not needed at this scale.
- **Clip hexagons to tile bounds and duplicate them across borders.** Rejected: doubles geometry,
  produces seams, and is exactly the artefact the concept set out to avoid.
- **Centroid of the tile buffer instead of the tile.** Rejected: undefined ownership rules for edge
  cells; the two-line filter is easier to test.
- **Slippy-tile-only, no H3.** Rejected in ADR-0002.

## Consequences

- H3 ids are the primary key everywhere; the grid is resolution-addressable at every zoom.
- The tile index adds ~150k rows to the precompute (a few MB), exchanged for a trivial request path.
- The click handler must know the active resolution to resolve the tapped cell; the `h3` property in
  the tile provides it without client-side geometry maths.
- Changing a band boundary is a frontend-only change, but changing the resolution set is a
  precompute and ADR change.
