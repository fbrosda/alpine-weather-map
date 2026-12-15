# 0007. Mapterhorn DEM: local extract for precompute, capped raster for display, WASM decode

- Status: Accepted (extent amended by [ADR-0013](0013-COVERAGE-FROM-STATION-DATA.md), display zoom amended by [ADR-0019](0019-FLAT-2D-CAMERA-WITH-TERRAIN-ON-AND-HIGHER-DEM-DISPLAY-ZOOM.md))
- Date: 2026-12-13

## Context

Mapterhorn publishes Terrarium-encoded terrain as 512×512 WebP tiles and as PMTiles archives
(`planet.pmtiles` for z0–z12, per-cell archives for z13–z17). Probes showed:

- TileJSON: `encoding: terrarium`, `tileSize: 512`, `scheme: xyz`, free with attribution.
- A single tile is **lossless** WebP (VP8L) at **~182 KB** at z10/z12/z13.
- The baseline is 30 m (Copernicus GLO-30), refined with national lidar where published. At z12 a
  512 px tile is ~19 m/px, so z13 adds no real information.

Two consumers with different needs: the precompute wants raw elevation for ~127k cells; the map
wants a light raster for hillshade and 3D terrain.

## Decision

- **Precompute** reads a local `pmtiles extract --bbox=…` of `planet.pmtiles`, decodes tiles with a
  **WASM WebP decoder** (`@jsquash/webp`), and streams tile-by-tile into per-cell buckets. The
  extract is never served to browsers and never committed.
- **Display** uses `https://tiles.mapterhorn.com/{z}/{x}/{y}.webp` as a `raster-dem` source with
  `encoding: terrarium` and `tileSize: 512`. The original `maxzoom: 12` cap (with MapLibre overzoom)
  is amended to `maxzoom: 17` by [ADR-0019](0019-FLAT-2D-CAMERA-WITH-TERRAIN-ON-AND-HIGHER-DEM-DISPLAY-ZOOM.md);
  the precompute decision above is unaffected.
- `sharp` is only a fallback if WASM throughput disappoints; it is a native module and therefore
  requires a new ADR.
- Attribution `© Mapterhorn` in the UI.

## Alternatives considered

- **Serve the local extract to the browser via a PMTiles range route.** Deferred: adds server
  bandwidth and a range-request path for no user-visible gain; remains an option for offline use.
- **Use a lighter global terrarium PNG source (e.g. Mapzen).** Held as fallback: lower geomorphic
  detail, but ~4× smaller tiles if viewport cost exceeds budget.
- **`sharp` for decoding.** Deferred: native module, ABI coupling to Node majors, build toolchain.
- **LfU Bayern DGM1 (1 m) for slope/aspect.** Not now: much larger data, licensing and storage
  questions, and res-9 cells average 200 m anyway. Documented upgrade path.
- **Deriving slope from the browser DEM at runtime.** Rejected: the point is to precompute once.

## Consequences

- No native dependency in the build; Node upgrades cannot break the decoder.
- Display bandwidth is dominated by the DEM (~182 KB/tile); the viewport budget must be measured in
  M0 (target ≤1.5 MB) and the fallback source is pre-approved in this ADR's context.
- Precompute is tied to a DEM version; record it alongside the region polygon so the grid is
  reproducible.
- Elevation decode is fixed to `(R·256 + G + B/256) − 32768`; the formula belongs in one tested
  function shared by precompute and any future verification script.
