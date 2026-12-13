# 0003. Serve Mapbox Vector Tiles from the backend instead of a client-side `h3://` protocol

- Status: Accepted
- Date: 2026-12-13

## Context

The original concept avoided sending polygon geometry: the browser would register a MapLibre
custom protocol, compute the visible H3 cells itself, fetch values as JSON from the API and encode
an MVT in memory with `h3-js` + `geojson-vt` + `vt-pbf`.

Measured for a res-9 tile at z13 (~154 cells, ~16 km² per tile):

| Encoding | raw | gzip |
| --- | --- | --- |
| JSON, array values per cell | 6.5 KB | 2.9 KB |
| JSON, keyed objects per cell | 9.0 KB | 3.0 KB |
| MVT (7-point rings, 6 float32 props) | ~6.6 KB | ~3.5–4 KB |
| one Mapterhorn raster-dem tile | 182 KB | already compressed |

The bandwidth argument is therefore small (~1 KB/tile, ~1.5 % of the DEM traffic). Meanwhile the
client design would need a ~2.7 KB request URL per tile (or an uncacheable POST), execute
`MapLibre` protocol handlers on the main thread, and ship ~70 KB of encoder code to every client.

## Decision

Build MVTs on the server:

- `GET /api/tiles/{res}/{z}/{x}/{y}.mvt?e=<epoch>`; cell→tile assignment lives in
  `packages/shared` and is unit-tested once.
- The cell id travels as a **string property** `h3`, because MVT numeric feature ids are uint64 and
  lose precision in JavaScript.
- Responses are ETag/`max-age` cacheable per epoch and cached in an in-process LRU.
- The frontend uses plain MapLibre vector sources; no H3, `geojson-vt` or `vt-pbf` in the browser.

## Alternatives considered

- **Client-side `h3://` protocol (original concept).** Rejected: three browser dependencies, main
  thread work, large tile URLs, no HTTP caching, duplicated assignment logic — for ~1 KB/tile.
- **Server JSON with client-side encoding.** Rejected: keeps the browser encoder and a second round
  trip while gaining no meaningful bytes.
- **Geometry-free binary payload with a custom renderer.** Rejected: far more work than the problem
  justifies.

## Consequences

- One authoritative implementation of tiling; the browser stays thin and cacheable.
- Server CPU: ~1–2 ms per tile. Acceptable at this scale (2 cores), and cached per epoch.
- A full-tile redraw after a new epoch costs a wave of tile requests; mitigated by
  `setTiles()` with the new epoch and `stale-while-revalidate`.
- If profiling ever shows client CPU is better spent locally, the shared `buildTileCells()` allows
  adding the protocol variant without changing the API contract.
