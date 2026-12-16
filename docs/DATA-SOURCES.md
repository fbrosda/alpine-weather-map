# Data sources

Externally verified facts, probed **2026-12-13**. Upstream endpoints change without notice; when a
fact here is re-verified, update the date. Field mappings are what the implementation must honour.

## LWD Bayern — alpine stations (Phase 1, primary)

The public site (`lawinenwarndienst.bayern.de`) is a WordPress shell around an Angular “webclient”
that talks to an **undocumented** API. The webclient bundle
(`/webclient/main-*.js`) contains the endpoint strings; the base URL is:

```text
https://api-la-dok.bayern.de/
```

| Endpoint | Returns |
| --- | --- |
| `GET /public/weatherstations/all` | station metadata array (20 entries) |
| `GET /public/weatherWeb/{stationId}` | 10-minute measurement series, newest last |
| `GET /public/weather` | free-text avalanche/weather report (not station data) |
| `GET /public/weatherArchive` | links to archived station plots (PNG), seasonal |
| `GET /public/weatherstations/all/` | same as above, trailing slash variant |

No authentication, no documented rate limit. `curl` without a browser User-Agent is fine, but the
implementation must send an honest UA and poll no faster than the source cadence.

### Station metadata fields (subset)

| Field | Example | Note |
| --- | --- | --- |
| `stationId` | `15` | numeric, used in the series endpoint |
| `name` | `Herzogstand` | |
| `position.lat` / `position.lng` | `47.6068` / `11.3120` | `position.alt` is **null** |
| `altitude` | `"1625/1575 m ü. NN"` | **string**, often two values (wind vs snow sensor) |
| `altitudeWind`, `altitudeSnowheight`, `altitudeTemperature` | `"Fahrenberg (1625 m)"` | per-sensor elevations |
| `regionName` | `Bayerische Voralpen West` | 6 regions |
| `updatedAt` | ISO timestamp | metadata edit time, not observation time |

Adapter normalisation (verified 2026-12-14): `elevationM` is parsed as the **temperature-sensor**
elevation (`altitudeTemperature`) when present, else snow, else wind, else the first number in
`altitude` (e.g. Herzogstand -> 1575 m temp sensor, Zugspitze -> 2420 m Zugspitzplatt). `regionName`
is kept as display metadata only (it never defines coverage).

### Station set (20, all above 1340 m)

| Station | m | Station | m |
| --- | --- | --- | --- |
| Lenggrieser Hütte | 1340 | Schneibsteinhaus | 1670 |
| Schwarzenberg | 1355 | Hochgrat/Hörmoos | 1720 |
| Pürschling | 1370 | Tegelberg | 1720 |
| Kampenwand | 1520 | Reiteralpe | 1755 |
| Brauneck | 1550 | Osterfelder | 1800 |
| Dürrnbachhorn | 1580 | Wendelstein | 1838 |
| Herzogstand | 1625 | Fellhorn | 1960 |
| Brecherspitz/Spitzingsee | 1625 | Nebelhorn | 2220 |
| Rauschberg | 1635 | Karwendel | 2340 |
| | | Funtenseetauern/Kühroint | 2520 |
| | | Zugspitze | 2960 |

**Minimum 1340 m, median 1720 m, zero stations below 1200 m.** This is the central constraint of
the project: the network cannot observe valley temperatures or the inversion layer. DWD valley
stations are required to make the product defensible (ADR-0004).

### Series fields

| Field | Meaning | Verified detail |
| --- | --- | --- |
| `TS` | timestamp | 10-minute steps, `YYYY-MM-DD HH:MM:SS`, **local Bavarian time (no offset)**. Adapter parses as `Europe/Berlin` (CET/CEST DST-aware) and stores UTC epoch seconds. (verified 2026-12-14) |
| `TL` | air temperature | observed e.g. `1.3` (°C) |
| `TO` | surface/object temperature | observed e.g. `-2.8` (°C); exact semantics still to confirm with the source's own legend |
| `HS` | snow depth (cm) | observed e.g. `40.4` |
| `dd` | wind direction (°) | |
| `ff` | wind speed | **raw m/s**. Verified 2026-12-14 from the LWD webclient (`main-L57D6YNH.js`: displays `Math.round(ff * 3.6)` labelled `km/h`); adapter converts to km/h for the normalised `windSpeedKmh`. |
| `ffBoe` | gust | same as `ff` (raw m/s, converted to km/h) |
| `STATID` | internal | `0` in observed payloads |

Retention observed: **364–365 points ≈ 2.5 days per station**, all 20 sampled stations live and
current (newest point ~10 minutes old). The service keeps almost no history, so the backend must
persist its own archive from the first polling cycle.

### Licence and handling

Publicly published measurement data, described by the operator as raw, unchecked and provided
without warranty. **No explicit open licence was found.** Treat as: usable for this project,
**not redistributable**, not to be committed as raw dumps, not to be assumed permissible in a
public deployment. Fixtures for tests must be reduced and anonymised where practical.

## DWD — valley stations (Phase 1, secondary)

### Bright Sky (observations, simple JSON)

| Endpoint | Use |
| --- | --- |
| `GET https://api.brightsky.dev/current_weather?dwd_station_id=<id>` | latest 10-minute SYNOP-style values (`temperature`, `wind_speed_10/30/60`, `wind_direction_10/30/60`, gusts, …) |
| `GET https://api.brightsky.dev/weather?dwd_station_id=<id>&date=YYYY-MM-DD&last_date=…` | hourly records (`temperature`, `wind_speed`, `wind_direction`, …) |
| `GET https://api.brightsky.dev/synop?dwd_station_id=<id>&date=…` | 10-minute SYNOP-style records |

Station metadata comes back inline in `sources[]`: `dwd_station_id`, `station_name`, `height`,
`lat`, `lon`, `observation_type`. Probed 2026-12-14 (Kempten `02559`, Garmisch `01550`,
Oberstdorf `03730`, Kiefersfelden `03679`, Zugspitze `05792`, Regensburg `04104`, München Stadt
`03379`, Straubing `04911`).

Notes / verified mapping (2026-12-14, see fixtures under
`apps/backend/src/providers/dwd/__fixtures__/`):

- `timestamp` is ISO-8601 with explicit offset (UTC in probes) and is stored as UTC epoch seconds.
- `/current_weather` wind fields are suffixed (`wind_speed_10`, `wind_direction_10`, km/h,
  10-minute mean); `/weather` uses hourly `wind_speed` / `wind_direction` (km/h). The adapter
  prefers the 10-minute values when present.
- The `/weather` endpoint **requires** `date` (422 otherwise). Availability differs per station
  (many `null` fields). Bright Sky has **no snow depth**.
- Adapter policy: honest `User-Agent`, capped concurrency, conditional requests (ETag /
  If-Modified-Since, 304 reuse), retry/backoff on 429/5xx, and no polling faster than the source
  cadence. Future timestamps and stale current observations are rejected (not resampled).

### DWD CDC (snow depth and long series)

Open-data archive, CC-BY 4.0:

```text
https://opendata.dwd.de/climate_environment/CDC/observations_germany/climate/daily/kl/recent/
```

Daily KL files (`tageswerte_KL_<SSSSS>_akt.zip`) contain `produkt_klima_tag_*.txt` with
semicolon-delimited columns including `MESS_DATUM` (`YYYYMMDD`) and `SHK_TAG` (snow depth, cm);
`-999` means missing. The CDC adapter maps `MESS_DATUM` to 00:00:00 UTC epoch seconds (a day bucket,
not an observation instant) and normalises only `snowDepthCm` (other KL fields are out of scope).

Publication lag (verified 2026-12-14): the `recent` daily KL product for station `02559` contained
rows through `2026-12-13` while being fetched on `2026-12-14` (≈1 day lag; varies by station). The
adapter therefore polls at most daily and treats CDC snow as a delayed daily value.

Station lists are published as `KL_Tageswerte_Beschreibung_Stationen.txt` (fixed-width text).
10-minute CDC archives exist per parameter and are one zip **per station**, which is why Bright Sky
is preferred for live values.

Attribution: “Deutscher Wetterdienst (DWD), CC-BY 4.0” must be shown in the UI (required).

## Mapterhorn — terrain

```text
TileJSON:      https://tiles.mapterhorn.com/tilejson.json
Tiles:         https://tiles.mapterhorn.com/{z}/{x}/{y}.webp
Extracts:      https://download.mapterhorn.com/planet.pmtiles        (z0–z12)
               https://download.mapterhorn.com/<z>-<x>-<y>.pmtiles   (z13–z17, per cell)
```

- `encoding: terrarium`, `tileSize: 512`, `scheme: xyz`, attribution `© Mapterhorn`.
- Elevation decode: `(R·256 + G + B/256) − 32768`.
- Measured: a 512×512 tile is **lossless WebP (VP8L), ~182 KB** at z10/z12/z13. The DEM raster
  therefore dominates bandwidth by orders of magnitude compared with the weather payload, which
  is why the display source is capped at `maxzoom: 12` (the 30 m baseline is already oversampled
  at z12 = ~19 m/px).
- Extract (precompute only, never served to browsers):

```bash
pmtiles extract --bbox=9.9,47.2,13.1,47.75 https://download.mapterhorn.com/planet.pmtiles planet.pmtiles
```

- Measure the extract before committing to a bbox: there is no dry-run flag (verified 2026-12-13),
  so extract to a temporary file and check its size. `--maxzoom=13` roughly halves the archive for
  each level dropped; the display source is served by Mapterhorn anyway (ADR-0007).

- German resolution: baseline is Copernicus GLO-30, refined with national lidar where published.
  Confirm the Bavaria tiles' source during M0; LfU Bayern DGM1 is the documented upgrade path.

## OpenFreeMap — basemap

```text
Styles:  https://tiles.openfreemap.org/styles/positron
         https://tiles.openfreemap.org/styles/liberty
         https://tiles.openfreemap.org/styles/bright
         https://tiles.openfreemap.org/styles/dark
         https://tiles.openfreemap.org/styles/fiord3D
Tiles:   referenced by the style; served by OpenFreeMap, no key, no registration
```

- Data: OpenStreetMap under **ODbL**; schema unmodified OpenMapTiles; tooling MIT. Verified
  2026-12-13 on the project site and quick-start guide.
- Terms (verified 2026-12-13): commercial use allowed, no request limits claimed, **no SLA**, no
  cookies, no user database. Offline downloads are capped at 3 000 tiles / 50 MB per
  user-initiated download with ≤ 4 parallel requests and a unique User-Agent.
- Attribution required: `© OpenStreetMap contributors` (link to the ODbL/copyright page) and
  `© OpenMapTiles`; crediting OpenFreeMap is optional but courteous. The stock styles already
  register attribution with MapLibre, so it appears unless we suppress it — we must not.
- Use here: the style URL only, as configuration (`BASEMAP_STYLE_URL`). No tiles archived, no
  offline download, no prefetch beyond the viewport, browser cache only (ADR-0015).
- If a custom style is needed, host the style JSON ourselves (a document, not data) and keep using
  OpenFreeMap tiles, glyphs and sprites.
- Fallback: VersaTiles public instance — also key-less and free, but **Shortbread** schema, so it
  needs its own style document. Recorded as the switch target if OpenFreeMap disappears.

## Measured payload comparison (res-9 tile at z13, ~154 cells)

| Encoding | raw | gzip |
| --- | --- | --- |
| JSON, array values per cell | 6.5 KB | 2.9 KB |
| JSON, keyed objects per cell | 9.0 KB | 3.0 KB |
| MVT (7-point rings, 6 float32 properties) | ~6.6 KB | ~3.5–4 KB |
| Mapterhorn raster-dem tile (one) | 182 KB | (already compressed) |

Conclusion recorded in ADR-0003: the wire difference is noise; the decision was made on
implementation and caching properties, not bytes.

## MapLibre facts that the design depends on

- `fill`, `line`, `raster`, `hillshade` and `background` layers **drape onto 3D terrain**
  (render-to-texture). Hexagons follow the relief; `fill-extrusion` is not needed.
- Custom protocol handlers run on the **main thread** — relevant to ADR-0003, since the rejected
  client-side design would have needed its own worker.
- Vector tile geometry is not clipped to tile bounds by the renderer, so centroid-based cell
  assignment needs no buffer duplication.

## Contract fixtures

Every provider gets a checked-in fixture of a real response, reduced to a few records:

- `apps/backend/src/providers/<name>/__fixtures__/…json`
- Tests parse the fixture; **no test calls a live API**.
- A fixture update is its own commit with the probe date and the reason (new field, changed shape).

Current fixtures:
- `apps/backend/src/providers/lwd/__fixtures__/weatherstations-all.reduced.json` — 3 stations reduced from `GET /public/weatherstations/all` (probed 2026-12-14).
- `apps/backend/src/providers/lwd/__fixtures__/weatherWeb-15.reduced.json` — 4 rows reduced from `GET /public/weatherWeb/15` Herzogstand (probed 2026-12-14).
