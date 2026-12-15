# 0019. Flat 2D camera with terrain on by default and higher-zoom Mapterhorn hillshade

- Status: Accepted
- Date: 2026-12-15
- Amends: ADR-0007 (display `maxzoom`), ADR-0015 (display `maxzoom` and initial view)
- Relates: ADR-0006 (frontend), ADR-0015 (hosted basemap and hillshade)

## Context

Issue #6 was reviewed on a phone through the Tailscale-forwarded frontend. Two observations drove
this decision:

- "Start in 2D" was ambiguous. A flat **camera** (pitch 0) and a flat **map** (no terrain mesh and
  no hillshade) are different states. ADR-0015 makes the latter the explicit debug/low-end toggle,
  so the default must keep terrain and hillshade on while simply pointing the camera straight down.
- The hillshade read softer and less detailed than Mapterhorn's own rendering at the Allgäu zoom
  levels. ADR-0007 / ADR-0015 capped the `raster-dem` display source at `maxzoom: 12` and let
  MapLibre overzoom it; the Mapterhorn TileJSON now advertises tiles through `z17`, so the cap was
  throwing away available detail.

The initial view is also fixed to the Allgäu (Bavarian Alps) rather than the Karwendel area named
in ADR-0015, so the first load shows the region the weather product is about.

## Decision

- The initial camera is **2D in the geometric sense only**: `pitch: 0`, `bearing: 0`,
  `center: [10.28, 47.52]`, `zoom: 9.2` (Allgäu). The navigation control still allows pitching.
- **3D terrain and hillshade are on by default.** `createMap()` calls `setTerrain()` on load when
  the DEM source is available; the menu toggle switches *off* into the flat-map view (no terrain
  mesh and hidden hillshade), as described in ADR-0015. The toggle's initial label is therefore
  `On`, and it is reset from `isTerrainEnabled()` once the style has loaded.
- The Mapterhorn `raster-dem` source uses **`maxzoom: 17`** (matching the published TileJSON)
  instead of overzooming a `z12` cap. Hillshade exaggeration scales with zoom (`0.25` at z8,
  `0.45` at z11, `0.6` at z14) so relief stays readable without washing out basemap labels.
- The rest of ADR-0007 and ADR-0015 is unchanged: hosted tiles only, one DEM source feeding both
  terrain and hillshade, browser caching only, and the same layer order and attribution.

## Alternatives considered

- **Keep `maxzoom: 12` and rely on MapLibre overzooming.** Rejected: user testing at Allgäu zooms
  showed visible loss of relief detail compared with Mapterhorn; the tiles are already published at
  higher zoom, so the cap was a cost-saving measure with a visible quality cost.
- **Start pitched (the earlier `pitch: 45`, `bearing: -20`).** Rejected: the reviewer explicitly
  asked for a 2D start. Pitching remains a user action via the navigation control.
- **Default to the flat-map mode (terrain and hillshade off).** Rejected: it contradicts ADR-0015
  and hides the relief that carries the map's visual weight. Flat-map is retained as the toggle's
  off state.
- **Serve our own higher-resolution DEM extract to the browser.** Rejected: the project hosts no
  cartography or terrain data (ADR-0015), and the hosted source already provides the detail.
- **Raise exaggeration uniformly instead of by zoom.** Rejected: a single strong value washed out
  low-zoom context and a weak one lost high-zoom detail.

## Consequences

- The first view is top-down but still shows Mapterhorn relief; the menu toggle reads `On` until
  the user switches to flat-map mode.
- Higher-zoom DEM tiles increase viewport bandwidth at z13–z17. Browser caching is the only
  mitigation; the ≤1.5 MB viewport budget from ADR-0007 must be re-measured in M0 before shipping
  a weather overlay on top. No prefetch or offline download is added.
- ADR-0007's display cap and ADR-0015's display cap are amended; their precompute, licensing,
  layer-order, fallback and attribution decisions remain in force.
- Tests keep using the local fixture style, so no test fetches OpenFreeMap or Mapterhorn.
