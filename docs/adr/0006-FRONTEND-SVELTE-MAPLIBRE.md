# 0006. Frontend: Svelte 5 + Vite + MapLibre + uPlot, no H3 in the browser

- Status: Accepted
- Date: 2026-12-13

## Context

The UI is a single map view with an overlay of controls: legend, cell detail panel, station
series chart. The map itself is a `maplibre-gl` instance with a DEM source, hillshade, terrain and
five hex layers. ADR-0003 moved tile encoding to the server, which removes the need for
`h3-js`/`geojson-vt`/`vt-pbf` in the client.

## Decision

- **Svelte 5** (runes) with **Vite** and TypeScript. No state library, no router, no CSS framework;
  scoped component styles.
- MapLibre GL JS instantiated in a Svelte action; no React/Vue wrapper equivalents.
- **uPlot** for station time series (tiny, canvas-based, fast with 10-minute data).
- The client receives `h3` as a vector-tile property and resolves detail via `/api/cells/:h3`; it
  never computes the H3 grid.
- One vector source per resolution, `minzoom`/`maxzoom` per band, cross-fade at band edges.

## Alternatives considered

- **React + Vite.** Rejected: works fine, but the component tree is small and Svelte gives less
  boilerplate and a smaller runtime for an always-visible canvas app.
- **Vanilla TS.** Rejected: manual DOM for the panel and chart would grow faster than the
  framework cost.
- **`react-map-gl`/`svelte-maplibre` wrappers.** Rejected: direct MapLibre keeps style and layer
  lifecycle explicit, which matters for epoch-based tile refreshes and terrain.
- **Chart.js / D3.** Rejected: heavier than needed for dense line series.
- **Client-side H3 (original concept).** Rejected in ADR-0003.

## Consequences

- Client bundle contains only MapLibre, Svelte and uPlot.
- Hover/click depend on the `h3` string property, so changing the tile schema is a client change.
- Clicking requires a server round trip for detail; acceptable and cacheable.
- Svelte 5 runes are the baseline; no legacy store patterns.
