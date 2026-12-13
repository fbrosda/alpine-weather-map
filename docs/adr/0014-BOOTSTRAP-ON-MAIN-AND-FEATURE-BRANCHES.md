# 0014. Bootstrap on main, one branch per observable outcome

- Status: Accepted
- Date: 2026-12-13
- Relates: ADR-0010 (worktree container), ADR-0012 (feature-named worktrees)

## Context

ADR-0012 defines *where* work happens (one worktree per feature) but not *what belongs on `main`
versus what starts on a branch*. The first weeks of the project consist of six or more largely
independent pieces: terrain precompute, two provider adapters, the numeric model, MVT serving, the
map shell. If each starts from an empty repository, every one of them creates its own workspace
file, `tsconfig`, Fastify bootstrap and shared type file, and the first merge becomes a manual
three-way reconciliation instead of an integration.

At the same time, `main` must not become the place where features are built: with no CI, one
integration branch, 2 CPU cores and ~1 GB of RAM, an unmergeable `main` blocks every worktree at
once.

Requirement: a rule that keeps `main` small, gives parallel branches a stable common ancestor, and
is checkable by a reader of the repository.

## Decision

### Decision rule

Apply these in order when deciding where work starts:

1. **Does it produce runtime behaviour someone can see or query?** → branch.
2. **Would every other branch otherwise create the same file?** → `main`, as a seam with a
   deliberately trivial implementation.
3. **Is the outcome unknown until measured?** → `spike/<short-name>`, throwaway; only findings
   survive the merge.

### Bootstrap on main

`main` receives exactly the skeleton, in five small commits, then stops changing until a feature
merges:

| Commit | Content | Why not a branch |
| --- | --- | --- |
| `chore(repo): pnpm workspace skeleton` | `pnpm-workspace.yaml`, root `package.json`, `tsconfig.base.json`, the three package manifests with empty `src/`, `.editorconfig`, Prettier config | every branch would otherwise create conflicting workspace files |
| `feat(shared): domain contracts` | types only: `Observation`, `ModelSnapshot`, `CellPayload`, API request/response shapes, resolution and zoom-band constants | a frozen interface is the precondition for parallel work |
| `feat(shared): tile-cell assignment` | `tileCells(res, z, x, y)` plus unit test | precompute and tile serving must agree exactly; a second implementation is drift by construction (ADR-0003) |
| `chore(api): Fastify bootstrap` | server, config, graceful shutdown, `/healthz`, empty `routes/index.ts` registry | routes are added by four later branches; without the registry, one file is the conflict hotspot |
| `chore(map): Vite and Svelte dev server` | one component, no MapLibre, no data | every UI branch needs a working dev server |

**Bootstrap is finished** when all of these hold on `main`:

```bash
pnpm -r exec tsc --noEmit      # clean in every workspace
pnpm -r test                   # at least one real test (tileCells)
pnpm --filter @alpine/api dev  # /healthz answers 200
pnpm --filter @alpine/map dev  # dev server renders the placeholder
```

Package names above are illustrative; the point is that main is verifiably green and empty of
product behaviour.

Explicitly **not** on `main`: any provider adapter, any route that returns weather data, the map
shell, the model, the precompute script, database files, or a DEM extract.

### Branches

**Wave 1** — parallel; each consumes only the contract types, never another branch's code.

| Branch | Outcome | Milestone |
| --- | --- | --- |
| `feat/terrain-precompute` | DEM extract → per-cell elevation/slope/aspect and nearest stations → `terrain.db` | M1 |
| `feat/lwd-provider` | adapter, real-response fixture, parsing test | M2 |
| `feat/dwd-provider` | Bright Sky and CDC adapters, fixtures | M2 |
| `feat/model-lapse-idw` | pure regression, residual IDW and leave-one-out harness, evaluated on fixture observations | M4 |
| `feat/tile-serving` | MVT encoding, `/api/tiles`, LRU and `ETag`, fixture snapshot | M2 |
| `feat/map-shell` | MapLibre, Mapterhorn `raster-dem`, 3D terrain, zoom-band switching, no weather | M3 |

`feat/model-lapse-idw` is deliberately early: it needs no network and no database, so the
scientific work can be validated on fixtures while ingestion is still being written.

**Wave 2** — each needs two wave-1 results merged before it starts:

| Branch | Needs | Milestone |
| --- | --- | --- |
| `feat/ingest-loop` | both providers, model | M2 |
| `feat/weather-layers` | tile serving, map shell | M3 |
| `feat/cell-detail` | map shell, cell and station endpoints | M3 |
| `feat/snowline-band` | model, snapshot in serving | M4 |

**Wave 3** — M5: `feat/time-rewind`, `feat/deploy-service`, `feat/e2e-smoke`.

### Contract discipline

- `packages/shared` is split by domain (`terrain.ts`, `weather.ts`, `api.ts`, `h3.ts`), so
  concurrent branches edit different files.
- A contract change is its own short-lived branch merged into `main` within hours. Other branches
  **merge `main` in**; they do not rebase, per the no-rebase rule in `AGENTS.md`.
- Adding a field to a contract is cheap; renaming or removing one is a contract change and follows
  the previous rule.

### Spikes

`spike/<short-name>` branches answer one measured question (DEM decode memory, provider payload
shape) and are deleted after the answer is recorded in an ADR amendment or `docs/DATA-SOURCES.md`.
Spike code is not merged.

### Concurrency ceiling

Two active worktrees at most on this host: 2 cores, ~300 MB RAM free, 512 MB swap. Parallel
*branches*, serial *installs and builds*. The DEM precompute must not run concurrently with a
compile or a dev server.

## Alternatives considered

- **Trunk-based, everything on `main` behind feature flags.** Rejected: no CI to guard `main`, and
  flags would add branching code to a prototype that has none yet. Revisit if CI and a deploy
  target exist.
- **One branch per milestone (M1, M2, …).** Rejected: M2 alone contains four independent pieces;
  the branch would live for weeks and merge as one unreviewable bundle.
- **One branch per layer (backend/frontend/shared).** Already rejected in ADR-0012 for the same
  reason — a feature crosses layers.
- **A single sequential branch until the prototype works.** Rejected: no parallelism, and the only
  integration would happen at the end, which is when conflicts are most expensive.
- **Put the bootstrap on a feature branch too.** Rejected: every other branch would then need that
  branch as its base, making the whole graph depend on an unmerged branch.
- **Publish `packages/shared` as a versioned package instead of in-repo contracts.** Rejected:
  premature for one repository; versioning adds release ceremony without a second consumer.
- **Generate contracts from provider fixtures.** Rejected as a starting point: fixtures are
  provider-specific and would leak field names into the model, which ADR-0004 forbids. Contracts
  stay hand-written and domain-shaped.

## Consequences

- `main` is green and behaviour-free after five commits; the first merge is `feat/ingest-loop`, a
  thin wiring change over already-tested parts.
- Six branches can start without stepping on each other, provided the contract files stay split by
  domain. Contract churn is the one remaining shared cost.
- The milestone table in `README.md` now names branches, so the roadmap and the branch naming
  scheme cannot drift apart silently.
- Two-branch concurrency is a real limit on this host, not a stylistic choice; it must be revisited
  if the machine gains cores or memory.
- Deploy and hosting remain undocumented: no ADR covers how the service runs outside this host yet.
  That gap becomes visible at M5.
