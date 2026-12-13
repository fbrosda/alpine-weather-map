# 0009. Surface uncertainty; snow as a snowline band, not a per-cell field

- Status: Accepted
- Date: 2026-12-13

## Context

The product visualises a modelled field at a resolution the observing network cannot support:
~0.1 km² cells versus ~140 stations over ~13,000 km² (nearest-neighbour spacing on the order of
10–25 km). Snow depth is worse than temperature: the LWD snow sensors sit on exposed ridges chosen
for research, so wind redistribution makes them unrepresentative of sheltered slopes, and the DWD
snow measurements are daily and valley-biased.

A map that renders all of this as a confident continuous field is a safety-adjacent lie, even
though the project is explicitly not a warning service.

## Decision

- Every cell exposes **`ci` (0–1)**, derived from distance to usable stations and the model's
  leave-one-out error; the frontend renders it as opacity/hatching, and the cell panel shows it
  numerically with its basis.
- **Temperature** is labelled an estimate in UI copy and API docs; values are derived from a fitted
  vertical profile plus a residual field.
- **Snow depth** is not a default per-cell field. The shipped visualisation is a **snowline band**
  computed from station snow depths and cell elevation, with the depth field available only behind
  an experimental flag.
- **Validation is a gate**: a model change is accepted only with a leave-one-out comparison against
  a nearest-station baseline over a fixed multi-day window, reported by elevation band and stored in
  `model_runs.eval_json`. The summary is shown in the map footer.
- Footers/notes state structural limitations (e.g. no station below 1340 m, provider freshness) when
  they affect the view.

## Alternatives considered

- **Hide uncertainty for a cleaner map.** Rejected: the map is used to reason about local
  conditions; an unexplained smooth field invites over-trust.
- **Per-cell RMSE instead of a single `ci`.** Deferred: more honest, but needs a spatial error model
  that the station density cannot support yet. `ci` is the coarse version and can be superseded.
- **Smooth snow depth everywhere as the headline feature.** Rejected: unrepresentative at ridge
  stations, and the underlying process (wind redistribution) is not captured by elevation alone.
- **Drop snow entirely.** Rejected: snowline is genuinely observable from the station set and is
  the avalanche-relevant signal that survives interpolation.
- **Add a disclaimer only.** Rejected: a disclaimer does not prevent a reader from interpreting a
  coloured cell as a measurement.

## Consequences

- The UI must carry confidence and provenance, which constrains the visual design (hatching must
  stay readable, low-confidence cells must not vanish).
- Model work is judged by measured improvement, not visual smoothness.
- Snowline thresholds (e.g. modelled depth crossing 5 cm) become a documented parameter with an ADR
  follow-up once tuned.
- More work per release, in exchange for a product that cannot quietly overclaim.
