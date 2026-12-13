# Documentation

Reference material for the project. Everything here is versioned with the code and is expected
to be updated in the same change that makes it stale.

| File | Purpose |
| --- | --- |
| [`adr/`](adr/README.md) | Architecture Decision Records — **every decision is recorded here** |
| [`DATA-SOURCES.md`](DATA-SOURCES.md) | Probed endpoints, response shapes, field mappings, licences, caveats |
| [`SETUP.md`](SETUP.md) | Toolchain, install commands, dependency list, verification checks |

Top-level documents live next to the code: [`../README.md`](../README.md),
[`../ARCHITECTURE.md`](../ARCHITECTURE.md), [`../AGENTS.md`](../AGENTS.md).

## What belongs where

- **A decision.** → `adr/NNNN-short-title.md`. Even small ones, if a future reader could
  plausibly ask "why is it like this?". Never edit the decision in an old ADR; supersede it.
- **A fact about an external system** (endpoint, field, rate limit, licence). →
  `DATA-SOURCES.md`. Facts change; keep the probe date next to them.
- **How to install or run something.** → `SETUP.md`.
- **How the system fits together.** → `ARCHITECTURE.md`.
- **How to work in this repository.** → `AGENTS.md`.

## Conventions

- **Markdown file names are uppercase** (`README.md`, `ARCHITECTURE.md`, `DATA-SOURCES.md`,
  `adr/0001-RECORD-ARCHITECTURE-DECISIONS.md`); directory names stay lowercase. Links are
  case-sensitive, so rename with `git mv` and fix references in the same commit.
- Markdown, one sentence per line is not required; keep lines readable in a diff.
- Prefer tables for enumerable facts and short prose for reasoning.
- Date every externally verified fact (`verified 2026-12-13`), because upstream APIs move.
- Link with relative paths so the repository stays portable.
