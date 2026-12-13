# 0016. TypeScript source workspaces, no build step in development

- Status: Accepted
- Date: 2026-12-13
- Relates: ADR-0005 (Node runtime), ADR-0006 (Vite/Svelte), ADR-0014 (bootstrap), ADR-0017
  (lint/format), ADR-0018 (tests)

## Context

Three workspaces (`@alpine/shared`, `@alpine/backend`, `@alpine/frontend`) share types and one
numerical helper. Branches work in parallel on a 2-core host, so every extra build step is a step
each branch must run and keep in sync. The bootstrap check fixed in ADR-0014 is
`pnpm -r exec tsc --noEmit` — a type check, not an emit — and the dev loop must stay fast.

Two questions have to be answered once, or every package answers them differently:

- How does a consumer resolve `@alpine/shared` in development, in the type check and in tests?
- What runs the TypeScript that Node executes?

The downside to avoid is a `dist/` directory that some tools read and others do not: stale output
that type-checks as if it were current is the classic monorepo failure.

## Decision

- **Packages publish source, not build output.** `packages/shared/package.json` points `types` and
  `exports` at `./src/index.ts`. Consumers import `@alpine/shared` by package name; there are no
  path aliases, no `composite` project references, and no `dist/` for shared.
- **`tsc --noEmit` is the only compiler invocation.** Each workspace has a `tsconfig.json`
  extending `tsconfig.base.json`; `pnpm typecheck` runs `pnpm -r exec tsc --noEmit`. The type
  check therefore validates exactly the files that execute.
- **Node executes TypeScript through `tsx`.** The backend's `dev` and `start` scripts are
  `tsx watch src/index.ts` and `tsx src/index.ts`. `tsx` is a dev dependency; it is not part of a
  production artefact because there is no production artefact yet.
- **Vite compiles the frontend**, including TypeScript in components
  (`vitePreprocess`), and `svelte-check` type-checks the components.
- **Production packaging is deferred** to `feat/deploy-service` (M5), which records the build step
  in its own ADR. Nothing in the repository emits JavaScript today.
- **One dependency may run an install script.** pnpm 12 blocks lifecycle scripts by default;
  `pnpm-workspace.yaml` allow-lists `esbuild` only (`allowBuilds`), because it links its platform
  binary. Every other dependency must work without a postinstall; a new exception is a
  supply-chain decision made in a commit, not a silent `--allow-build`.
- **TypeScript is pinned to the 5.x line.** 7.x is the native compiler, but `typescript-eslint`,
  `svelte-check` and parts of the Vite toolchain still declare support for `<6.1.0`; installing 7
  breaks the lint toolchain (ADR-0017) and the Svelte type check. Revisit when the peers support
  it; the pin is a compatibility decision, not a preference for older syntax.

## Alternatives considered

- **Composite projects and `tsc -b` with real `dist/` output.** Rejected: `noEmit` and `composite`
  are mutually exclusive, so the agreed bootstrap check would have to change; consumers would read
  emitted declarations while runtime reads source (the stale-output failure), and every branch
  would need a watched build.
- **Bundle each package with tsup/esbuild.** Rejected: extra config and output directories for no
  runtime benefit on a single host, and another artefact that can be out of date.
- **Path aliases in every `tsconfig.json`.** Rejected: the mapping is duplicated per workspace,
  `tsx` and Vite resolve differently, and the alias drifts from the real package name.
- **Publish `@alpine/shared` to a registry.** Already rejected in ADR-0014: one repository, one
  consumer set, no release ceremony.
- **Commit a build step and run only compiled JavaScript.** Rejected: it slows every branch and
  adds a failure mode (forgotten build) without improving runtime behaviour.
- **Use the TypeScript 7 native compiler now.** Rejected for this bootstrap because the lint and
  Svelte toolchains reject it; adopting it is a version bump once peers catch up.

## Consequences

- One source of truth: the type check, the tests and the running process read the same files, and
  there is no `dist/` to forget to rebuild.
- `tsx` and Vite's esbuild are dev dependencies that never reach the browser bundle; the frontend
  still ships what Vite emits, and the backend has no emitted artefact yet.
- The first deploy must choose and record a build step; until then "production" means running
  `tsx` on the host, which is acceptable for a loopback prototype and not for later.
- A new package must point its `exports` at TypeScript source or document why it does not, or the
  build story silently forks.
- The TypeScript pin must be revisited deliberately; `pnpm peers check` is part of the upgrade
  routine.
