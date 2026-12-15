# 0015. Hosted OpenFreeMap basemap with Mapterhorn hillshade

- Status: Accepted
- Date: 2026-12-13
- Relates: ADR-0006 (frontend), ADR-0007 (Mapterhorn), ADR-0013 (coverage envelope)

## Context

The map needs geographic context — water, roads, boundaries, place names — so a hexagon can be
located. No ADR covered where that base map comes from. The constraints:

- **This project hosts weather, not cartography.** The service runs on a 2-core, ~1 GB host. Serving
  the base map would mean storing, refreshing and bandwidth-serving a tile archive for the entire
  covered area — infrastructure that exists, well maintained, elsewhere.
- **Vector, not raster.** Hexagons are semi-transparent and drape onto a 3D terrain mesh; raster
  tiles cannot be recoloured, faded, or draped, and their labels cannot be suppressed where the
  weather layer needs to be read.
- **No keys, no accounts, no per-view billing.** A prototype should not carry a credential that a
  shared link can exhaust.
- **Relief is the point.** The base map supplies orientation; the *shape* of the terrain carries
  the visual weight. Mapterhorn already provides the elevation model for the precompute, and its
  display tiles were already accepted in ADR-0007.
- **A basemap outage must not take the app down.** The weather layer is the product; the base map
  is context.

## Decision

### Base map: OpenFreeMap public instance

- Vector tiles and MapLibre styles from the **OpenFreeMap public instance**
  (`https://tiles.openfreemap.org/styles/{positron,liberty,bright,dark,fiord3D}`). Data is
  OpenStreetMap under **ODbL**, schema OpenMapTiles, tooling MIT. No registration, no key, no
  request limit claimed, no cookies, no user database.
- **We host no basemap data, no glyphs and no sprites.** The style URL is configuration
  (`BASEMAP_STYLE_URL`), so switching provider is an environment change, not a code change.
- Start with the stock **`positron`** (light) and **`dark`** styles: both are quiet and low-contrast,
  which is what a weather overlay needs. If the trim is insufficient (POIs, buildings, landuse
  competing with the hexagons), the customisation is a **style document in our repository** that
  reuses OpenFreeMap's tiles, glyphs and sprites — still no data hosted, and reviewable in diffs.
- Native MapLibre to make the base map disappear under a weather overlay: label layers can be
  dimmed via `paint` properties rather than removed.
- Browser caching only. No offline download, no prefetching beyond the viewport: that stays inside
  OpenFreeMap's terms (offline downloads are capped at 3 000 tiles / 50 MB per user-initiated
  download anyway, and we do not implement them).
- **Fallback**: another hosted, key-less vector service (VersaTiles is the documented candidate).
  Because OpenFreeMap uses the OpenMapTiles schema and VersaTiles uses Shortbread, the fallback
  needs its own style document — a config change and a style file, not a re-architecture. A styled
  blank background is the last resort, and the weather layer keeps working on it.

### Relief: Mapterhorn as one source used twice

- One `raster-dem` source (`terrarium`, 512 px) feeds both `map.setTerrain()` and an explicit
  `hillshade` layer. Nothing about it is hosted by us. The display `maxzoom` was raised from `12`
  (ADR-0007) to `17` by
  [ADR-0019](0019-FLAT-2D-CAMERA-WITH-TERRAIN-ON-AND-HIGHER-DEM-DISPLAY-ZOOM.md).
- **Layer order, bottom to top**: background → water and landcover → **hillshade** (illumination
  315°, opacity ~0.3, tuned in M3 and recorded in the style) → roads and boundaries → place labels
  → weather hexagons (translucent) → weather legend and labels.
- Hillshade sits above the flat fills and below linework and labels: relief shows exactly where the
  base map is empty, without washing out text. This is the layer that makes the map read as terrain
  rather than as a diagram.
- Hexagon fill opacity has a floor so relief stays legible through the weather layer. The floor is a
  style value, not a data field; confidence still drives visual softening (ADR-0009).
- Relief is now available through z17
  ([ADR-0019](0019-FLAT-2D-CAMERA-WITH-TERRAIN-ON-AND-HIGHER-DEM-DISPLAY-ZOOM.md)); the earlier
  softening above z12 is no longer accepted as the default.
- A "flat map" toggle (no terrain, no hillshade) exists for low-end clients and for debugging. It
  is **off** by default: ADR-0019 keeps terrain and hillshade on while starting the camera flat.

### Attribution

Visible in the map footer and in an "About this map" panel, machine-readable in `/api/meta`:

| Source | Requirement |
| --- | --- |
| OpenStreetMap | `© OpenStreetMap contributors`, ODbL link |
| OpenMapTiles | `© OpenMapTiles` (schema credit, required by the styles) |
| Mapterhorn | `© Mapterhorn` |
| DWD | CC-BY 4.0 |

Attribution must not be hidden behind a toggle that defaults to closed.

## Alternatives considered

- **Self-host a regional Protomaps extract.** Rejected by requirement: the project should not host
  cartography. The actual cost is on the record — planet build is ~120 GB, a z0–z14 Alps cutout
  ~200–500 MB, monthly rebuild, plus range-serving and a style to maintain. Revisit only if the
  service must work without internet.
- **`tile.openstreetmap.org` raster tiles.** Rejected: the OSMF usage policy is best-effort with no
  SLA, prohibits bulk and offline use, requires caches to honour ≥ 7 days, and raster cannot be
  recoloured, faded or draped. It is also donated infrastructure.
- **OSMF vector tiles (`vector.openstreetmap.org`).** Rejected for now: separate policy, no SLA, and
  not positioned as a general basemap API. Revisit if it stabilises.
- **Hotlinking the Protomaps daily builds.** Rejected: Protomaps explicitly discourages hotlinking
  and asks users to copy tilesets to their own storage — which is the self-hosting we just excluded.
- **Mapbox.** Rejected: key required, and terms restrict caching and offline use without an
  enterprise agreement.
- **MapTiler, Stadia, Thunderforest.** Rejected: key plus quota; every view becomes someone else's
  capacity decision, and free tiers change.
- **VersaTiles as the default.** Rejected only because one default is enough; it is the named
  fallback. Its DEM/hillshade could even replace Mapterhorn for display, which is a separate
  decision with its own quality comparison.
- **No base map at all — hillshade plus our own labels.** Rejected as default: visually strong and
  honest, but place names and boundaries would have to be built from scratch. Kept as the "terrain
  only" debug view.
- **Committing or vendoring any basemap asset.** Rejected: the point is to host none.

## Consequences

- The hosted surface stays what it should be: our weather MVT, the station API, the static frontend.
  No tile archive to refresh, no 200 MB artifact, no monthly job, no ODbL derived database.
- The basemap is always reasonably fresh without a rebuild step, and coverage can grow (ADR-0013)
  without touching the base map at all — it is global.
- If OpenFreeMap or Mapterhorn is unreachable, the app degrades to a grey background with hexagons
  and the legend, not to an empty page. That failure mode is worth keeping; a hard error on a failed
  base map request would be wrong.
- No SLA anywhere in the stack. Mitigation is configuration: style URL and DEM URL are settings, and
  the fallback styles are documents rather than code. This is a deliberate trade of operational
  control for zero hosting responsibility.
- Tests must not touch the internet: Playwright and local dev point `BASEMAP_STYLE_URL` at a local
  fixture style (blank background, no tile source). This is the only offline requirement that
  survives the decision.
- Requests to both hosts come from the browser, so user IP and User-Agent are visible to them; we
  send no identifiers and set no cookies. Recorded here because "no user data leaves the app" would
  otherwise be an unverified claim.
- Style overrides are now a place where map appearance lives. They stay in code (or a reviewed JSON
  document), not in a hand-edited file on a server.
