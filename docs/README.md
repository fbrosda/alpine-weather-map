# Documentation

Reference material for the project. Everything here is versioned with the code and is expected
to be updated in the same change that makes it stale.

| File | Purpose |
| --- | --- |
| [`adr/`](adr/README.md) | Architecture Decision Records — **every decision is recorded here** |
| [`data-sources.md`](data-sources.md) | Probed endpoints, response shapes, field mappings, licences, caveats |
| [`setup.md`](setup.md) | Toolchain, install commands, dependency list, verification checks |

Top-level documents live next to the code: [`../README.md`](../README.md),
[`../architecture.md`](../architecture.md), [`../agents.md`](../agents.md).

## What belongs where

- **A decision.** → `adr/NNNN-short-title.md`. Even small ones, if a future reader could
  plausibly ask "why is it like this?". Never edit the decision in an old ADR; supersede it.
- **A fact about an external system** (endpoint, field, rate limit, licence). →
  `data-sources.md`. Facts change; keep the probe date next to them.
- **How to install or run something.** → `setup.md`.
- **How the system fits together.** → `architecture.md`.
- **How to work in this repository.** → `agents.md`.

## Conventions

- Markdown, one sentence per line is not required; keep lines readable in a diff.
- Prefer tables for enumerable facts and short prose for reasoning.
- Date every externally verified fact (`verified 2026-12-13`), because upstream APIs move.
- Link with relative paths so the repository stays portable.
