# AGENTS.md

Instructions for AI coding agents (and humans) working in this repository. Read this file, then
[`ARCHITECTURE.md`](ARCHITECTURE.md), before changing anything.

## 1. Decision rule (mandatory)

**Every non-trivial decision is written down as an Architecture Decision Record in
[`docs/adr/`](docs/adr/README.md) — before or together with the change that implements it.**

This includes, but is not limited to:

- architecture and data-flow changes;
- library, framework, runtime and storage choices (and a deliberate rejection of an alternative);
- data sources, endpoints, licences and field mappings;
- model parameters, interpolation methods and validation thresholds;
- API contracts, tile formats, caching strategy, schema and migration strategy;
- anything that reverses a previous ADR.

Rules for ADRs:

1. One decision per file, numbered sequentially (`0011-…`); never renumber or delete an ADR.
   A reversed decision gets a new ADR, and the old one's status becomes `Superseded by ADR-XXXX`.
2. Use the template in [`docs/adr/README.md`](docs/adr/README.md): Status, Date, Context,
   Decision, Alternatives considered, Consequences.
3. **Always record the alternatives that were rejected and why.** A decision without rejected
   options is usually an undocumented assumption.
4. If a change needs code that contradicts an accepted ADR, stop and raise it instead of
   silently drifting.
5. Add the new ADR to the index table in `docs/adr/README.md`.

A commit that changes behaviour without an ADR when one is required is incomplete.

## 2. Repository layout

The repository uses the bare worktree-container layout (ADR-0010, naming per ADR-0012). The
directory you clone into is **not** a checkout:

```text
alpine-weather-map/            # container
├── .bare/                     # git repository
├── .git                       # pointer file ("gitdir: ./.bare")
├── main/                      # worktree for branch main — the only permanent one
├── feat-terrain-precompute/   # worktree while that feature is in progress
└── fix-idw-weighting/         # worktree while that fix is in progress
```

**One worktree per feature**, named after the feature (`branch` with `/` → `-`), created on demand
and removed when the feature is merged. Nothing is created speculatively.

```bash
git worktree add -b feat/terrain-precompute feat-terrain-precompute main   # start
git worktree list                                                          # inspect
git worktree remove feat-terrain-precompute                                # finish (clean only)
```

Never work on two branches in one worktree, never reuse a worktree for a second feature, and never
create a nested checkout inside `main/`.

## 3. Branches and commits

- `main` = integration branch, always in a documented, consistent state. No direct commits for
  ongoing work; short-lived branches merged into `main`.
- `main` receives the bootstrap skeleton only — workspace, shared contracts, `tileCells`, the route
  registry, an empty dev server — and then stays frozen until a feature merges. Anything with
  runtime behaviour, a provider, a route or a view is a branch (ADR-0014).
- Branch names: `feat/<area>-<short-name>`, `fix/<short-name>`, `docs/<short-name>`,
  `spike/<short-name>`. `<area>` is one of `terrain`, `ingest`, `model`, `api`, `map`, `docs`.
- Commits are conventional and scoped: `feat(terrain): sample hex mean elevation from DEM`,
  `docs(adr): record SQLite over DuckDB`. Explain *why* in the body when it is not obvious.
- Commits are authored as `OpenCode Agent <agent@opencode.local>`, intentionally distinct from
  the user's identity.
- `git push` requires explicit confirmation (guardrail). `origin` is
  `github.com/fbrosda/alpine-weather-map`; pushing when asked is fine, pushing without being asked
  is not.
- Never commit secrets, database files, DEM extracts or exported provider payloads.

## 4. Environment

- Arch Linux host, unprivileged user `opencode`, **no sudo**, 2 CPU cores. Never attempt to
  escalate, add sudoers entries or work around the guardrails; ask the user for privileged steps.
- Node 26 LTS (Active LTS, EOL 2029-04), pnpm workspaces, SQLite via the built-in `node:sqlite`.
- No native modules: keep the dependency set to pure JS/WASM (ADR-0005, ADR-0007). A dependency
  that needs a compiler or ABI-matched prebuild requires an ADR first.
- Bind servers to `127.0.0.1` only. Publishing via Tailscale Serve or a tunnel is the user's step.
- No periodic automations, mail notifications or extra schedulers are set up in this repo; the
  10-minute ingest loop lives inside the backend process.

## 5. Code conventions

- TypeScript, strict mode, ESM. Shared contracts live in `packages/shared` and are never
  duplicated in an app.
- `packages/shared` owns H3 logic, payload types and `tileCells(res, z, x, y)` — the single
  definition of cell→tile assignment. Backend and tests use it; the frontend does not compute
  cells (ADR-0003, ADR-0006).
- Providers implement one interface and return normalised observations. Provider-specific
  quirks stay inside the adapter; no provider field names leak into the model or API.
- The request path is memory-only: no SQLite query per tile request (ADR-0005). Static grid and
  model snapshot are loaded at boot and swapped on a new epoch.
- Errors are values at the boundary (HTTP responses, per-provider results), exceptions inside
  modules. A failing provider degrades the snapshot, it does not crash the process.
- Prefer small pure functions for anything numerical (sampling, regression, IDW) so they are
  testable without I/O.
- Formatting and linting: Prettier defaults (`pnpm format`, `pnpm format:check`) and ESLint with the
  root flat config (`pnpm lint`). `tsc --noEmit` must pass; the linter is not type-aware (ADR-0017).

## 6. Data and licence rules

- **LWD Bayern** data is public web data without an explicit open licence, served by an
  undocumented endpoint. Do not redistribute payloads, do not commit archives of it, do not
  assume it may ship in a public deployment. Treat the endpoint as best-effort: fixtures, not
  live calls, in tests.
- **DWD** data (Bright Sky, CDC) is CC-BY 4.0: attribution required in the UI.
- **Mapterhorn** requires attribution (`© Mapterhorn`) in the UI and in generated documents.
- **OpenStreetMap via OpenFreeMap** (ODbL, OpenMapTiles schema): `© OpenStreetMap contributors`
  and `© OpenMapTiles` must be visible. Do not archive tiles, add an offline-download feature or
  prefetch beyond the viewport without re-reading OpenFreeMap's terms (ADR-0015).
- The code is BSD-3-Clause ([ADR-0011](docs/adr/0011-BSD-3-CLAUSE-LICENSE.md)); it does not grant
  rights to upstream data. New runtime dependencies must be permissively licensed; anything else
  needs an ADR first.
- Network calls from the backend set an honest User-Agent, cap concurrency, use conditional
  requests where supported, and back off on errors. Never poll faster than the source's cadence.
- Station timestamps are stored as UTC epoch seconds. Local time is a presentation concern.

## 7. Scientific integrity

- Never present a modelled value as a measurement. UI copy, API field names and docs must keep
  the distinction visible.
- Any model change must be evaluated leave-one-out against the nearest-station baseline, and the
  result recorded in `model_runs.eval_json` and reported in the ADR.
- Do not tune parameters against a single day's impression. Use a fixed multi-day window and
  report error by elevation band.
- Confidence (`ci`) is derived from data density and validation error; it must not be silently
  hidden or replaced by visual interpolation smoothness.
- Snow depth is shipped as a snowline band, not a per-cell field (ADR-0009). Do not "improve" the
  snow field into the default view without an ADR and validation.

## 8. Adding a station provider

1. Read the source's terms and confirm what may be stored and shown; record it in an ADR.
2. Create the adapter under `apps/backend/src/providers/`, implement the provider interface,
   keep rate limits and quirks local.
3. Add the station registry rows (provider, external id, coordinates, elevation, role).
4. Add a contract fixture from a real response and a parsing test; use the fixture in all tests.
5. Update `docs/DATA-SOURCES.md` with endpoints, fields and caveats.
6. If the provider changes model behaviour (new elevation bands, new parameters), record it.

## 9. Definition of done

- `tsc --noEmit` clean in every touched workspace; `pnpm lint` and `pnpm format:check` clean.
- Unit tests for new numerical or parsing code (vitest); contract tests use fixtures, never live
  APIs.
- `bash -n` for any shell script.
- If the change is visible in the UI, verify a hexagon click end-to-end (Playwright smoke test
  once it exists).
- ADR written or updated; `docs/DATA-SOURCES.md` / `ARCHITECTURE.md` updated where affected.
- No new runtime dependency without an ADR; no native module at all.

## 10. Things not to do

- Do not bind `0.0.0.0`, open a public port, or add a daemon/queue/cache service.
- Do not introduce an ORM, a graph database, PostGIS, DuckDB or a vector database without a
  documented trigger (ADR-0005).
- Do not move H3 grid logic into the browser, and do not switch the tile transport back to a
  custom protocol without benchmarking (ADR-0003).
- Do not commit generated data (`*.db`, `*.pmtiles`, exports, backups).
- Do not rewrite history on `main`, force-push, or rebase shared branches.
- Do not reformat unrelated files in a functional commit.

## 11. Where to look first

| Question | File |
| --- | --- |
| Why does it work this way? | `docs/adr/` |
| How is it structured? | `ARCHITECTURE.md` |
| Which endpoint, which field, which caveat? | `docs/DATA-SOURCES.md` |
| What is installed, how do I run it? | `docs/SETUP.md` |
| What is in scope, what is the roadmap? | `README.md` |
