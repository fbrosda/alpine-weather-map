# 0018. Vitest for unit tests

- Status: Accepted
- Date: 2026-12-13
- Relates: ADR-0006 (Vite frontend), ADR-0014 (bootstrap), ADR-0016 (source workspaces),
  ADR-0017 (lint/format)

## Context

`AGENTS.md` §9 requires unit tests for new numerical and parsing code, and ADR-0014 makes
`pnpm -r test` part of the bootstrap gate (at least one real test: `tileCells`). The code is
TypeScript executed from source (ADR-0016), so the test runner must consume TypeScript without a
separate build and without a second transform configuration.

The stack already contains Vite and esbuild for the frontend; the backend is plain Node ESM.

## Decision

- **Vitest** is the unit-test runner in every workspace that has tests, at one version resolved by
  the workspace. Test files are colocated with the code as `*.test.ts`.
- **`pnpm -r test`** is the entry point; each package's `test` script is `vitest run` (watch mode
  is `pnpm --filter <pkg> exec vitest`). The root `pnpm check` runs tests last (ADR-0017).
- **Tests exercise source, not a build**: Vitest resolves `@alpine/shared` the same way
  `tsx`/`svelte-check` do, so there is no test-only compilation path.
- **Backend HTTP behaviour is tested with `app.inject()`**, Fastify's in-process request method —
  no port binding, no network in tests.
- **Frontend components are not unit-tested in the bootstrap.** The end-to-end smoke test arrives
  with `feat/e2e-smoke` (Playwright, M5); a component test library is added only when a component
  has logic worth isolating.

## Alternatives considered

- **`node:test` with `tsx`.** The zero-extra-dependency option: Node 26 runs TypeScript directly
  and `node --test` is built in. Rejected because assertions, mocking, inline snapshots and watch
  ergonomics are thinner, and it would still need a loader/flag setup that Vitest gets from the
  existing Vite toolchain.
- **Jest.** Rejected: a second transform pipeline (ts-jest/Babel or SWC) and slower startup for a
  rule set Vitest already covers.
- **Playwright component tests only.** Rejected: browser-level tests are the wrong feedback loop
  for `tileCells` and, later, regression/IDW maths.
- **No tests until M1.** Rejected by ADR-0014: `tileCells` is shared by precompute and serving and
  is exactly the kind of code that must not diverge silently (ADR-0003, ADR-0008).
- **A separate `tests/` tree outside the workspaces.** Rejected: colocated tests resolve imports
  and types with the code they test and move with it when a branch is merged.

## Consequences

- `vitest` and its Vite/esbuild dependencies are dev dependencies; the production dependency set
  is unchanged.
- Test files live next to the source; `tsc --noEmit` type-checks them with the rest of the
  workspace, so a broken test fails the type gate before it runs.
- `pnpm check` is the one command to run before a commit; CI, when it exists, runs the same
  command.
- Coverage reporting is not configured yet; it becomes meaningful once the model exists and is a
  later, separate decision.
