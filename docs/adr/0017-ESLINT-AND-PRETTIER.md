# 0017. ESLint and Prettier for linting and formatting

- Status: Accepted
- Date: 2026-12-13
- Relates: ADR-0014 (bootstrap), ADR-0016 (source workspaces), ADR-0018 (tests)

## Context

`AGENTS.md` §5 previously said "no linter until it earns its place". The bootstrap now needs a
quality gate that every branch runs identically and that contributors can wire into an editor:
one linter, one formatter, no debate per pull request.

Constraints:

- TypeScript everywhere, Svelte 5 components in the frontend, plain JS for the root config files.
- The formatter must not fight the linter; a rule that Prettier also owns is noise in review.
- 2 cores, ~300 MB free RAM: the gate has to be fast enough to run on every commit.
- Tools must be the accepted default for their job, so a newcomer recognises them.

## Decision

- **Prettier is the only formatter.** Default settings (`{}` in `.prettierrc.json`, per
  `AGENTS.md` §5), `prettier-plugin-svelte` so `.svelte` files are formatted by the same formatter
  instead of being excluded, `.prettierignore` for `node_modules`, build output, the lockfile,
  generated data and Markdown (prose is hand-wrapped and reviewed by reading). `pnpm format` writes,
  `pnpm format:check` verifies; formatting is never delegated to ESLint.
- **ESLint 10 with a flat config at the repository root** (`eslint.config.js`):
  `@eslint/js` recommended, `typescript-eslint` recommended **without type information**,
  `eslint-plugin-svelte` recommended for `.svelte`, `eslint-config-prettier` last so stylistic
  rules stay off.
- **Type checking is not duplicated in the linter.** `tsc --noEmit` (ADR-0016) is the type gate;
  type-aware lint rules are deliberately not enabled yet.
- **One gate command**: `pnpm check` = `lint` → `format:check` → `typecheck` → `test`. The
  individual scripts stay available for watch mode and editor integration.
- **Node globals for Node files, browser globals for `apps/frontend/src` and components**, so a
  stray `process` in the browser bundle is a lint error instead of a runtime surprise.

## Alternatives considered

- **Biome** (formatter + linter in one Rust binary). Rejected: the Svelte plugin story and editor
  integration are weaker, and it would introduce a second configuration ecosystem next to the
  ESLint/Prettier pair every other tool in the stack documents. Revisit if ESLint runtime becomes
  a bottleneck.
- **`typescript-eslint` type-aware rules (`recommendedTypeChecked`).** Rejected for now: it needs
  a program for every lint run, roughly doubling the slowest step on this host, and repeats what
  `tsc --noEmit` already enforces. Revisit when a bug class slips through that `tsc` cannot catch.
- **StandardJS or `oxlint`.** Rejected: no first-class Svelte support and a narrower rule set; the
  user asked for the default tool for each job.
- **Prettier with project-specific options** (tabs, no semicolons, wider print width). Rejected:
  the repository already documents "Prettier defaults" (`AGENTS.md` §5); changing them needs a
  reason beyond taste.
- **Keep the previous "no linter" rule.** Superseded by the requirement to lint and format the
  source in the setup.
- **Lint Markdown as well.** Rejected for now: prose is hand-wrapped in this repository and a
  Markdown linter would create churn in documents that are reviewed by reading. Prettier still
  formats fenced code.

## Consequences

- `AGENTS.md` §5 is updated: the definition of done includes `pnpm lint` and `pnpm format:check`,
  and "no linter until it earns its place" is replaced by this decision.
- The root config must stay compatible with new workspaces and plugins; a new file type is a
  one-line `files` entry, not a new config.
- Formatting churn is confined to Prettier; review diffs are not polluted by rule reordering.
- Non-type-aware lint misses type-level mistakes by design; `tsc --noEmit` remains mandatory and
  runs before tests in `pnpm check`.
