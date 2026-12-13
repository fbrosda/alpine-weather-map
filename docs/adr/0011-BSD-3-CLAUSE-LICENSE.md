# 0011. Licence the code under BSD-3-Clause

- Status: Accepted
- Date: 2026-12-13

## Context

The repository needs a licence before any code is published. Two distinct rights are involved:

1. **The code** written in this repository.
2. **The data** it consumes and serves: LWD Bayern (no explicit open licence, not
   redistributable — ADR-0004, `docs/DATA-SOURCES.md`), DWD (CC-BY 4.0, attribution required) and
   Mapterhorn (attribution required).

A permissive licence keeps the code reusable without implying that downstream users acquire rights
to the upstream station data, which this project explicitly does not grant.

## Decision

- The source code in this repository is licensed under **BSD-3-Clause** (`SPDX-License-Identifier:
  BSD-3-Clause`), see [`../../LICENSE`](../../LICENSE). Copyright holder: Fabian Brosda.
- The licence covers **code and documentation only**. It does not cover upstream observation data,
  DEM tiles or derived exports, which remain subject to their providers' terms.
- The UI and any generated documents keep the required attributions (DWD CC-BY 4.0, `© Mapterhorn`,
  LWD Bayern source reference).
- New runtime dependencies must be licence-compatible with a permissive BSD-3-Clause project; a
  copyleft or otherwise restrictive dependency requires an ADR before it is added.

## Alternatives considered

- **MIT.** Nearly equivalent and shorter, but BSD-3-Clause adds the no-endorsement clause, which is
  useful for a project that republishes third-party measurements and should not appear endorsed by
  the avalanche services or DWD.
- **Apache-2.0.** Better patent and contribution terms, but adds a NOTICE-file obligation and more
  ceremony than a single-author visualisation project needs.
- **GPL-3.0.** Would force downstream openness, but conflicts with the goal of letting others embed
  the tile pipeline or reuse the model, and says nothing about the data problem anyway.
- **No licence.** Rejected: without one, nobody may legally reuse the code.

## Consequences

- Anyone may reuse, modify and redistribute the code with attribution and without endorsement
  claims.
- The absence of an explicit patent grant (present in Apache-2.0) is accepted as a trade-off.
- Licence compatibility of dependencies becomes a review criterion; the current set (fastify, h3-js,
  geojson-vt, vt-pbf, maplibre-gl, svelte, uplot) is permissively licensed.
- Data rights stay a separate, documented concern; the licence must never be read as granting them.
