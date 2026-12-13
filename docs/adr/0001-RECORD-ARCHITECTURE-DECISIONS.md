# 0001. Record architecture decisions

- Status: Accepted
- Date: 2026-12-13

## Context

The project combines numerical weather interpolation, geospatial precomputation and a map UI.
Most non-obvious choices (why H3, why this tile transport, why this database) are invisible in the
code a year later, and several of them were reached only after probing external services and
rejecting plausible alternatives.

## Decision

Every non-trivial decision is written as an ADR in `docs/adr/` and linked from the index, before
or together with the change that implements it. ADRs are immutable: a reversal adds a new ADR and
marks the old one as superseded. Rejected alternatives are part of the record.

The policy is enforced socially, as part of the definition of done in `AGENTS.md`.

## Alternatives considered

- **Comments in code.** Rejected: decisions span several files and often precede any code; ADRs
  survive refactors.
- **A single design document.** Rejected: it becomes a wall of prose whose individual decisions
  are hard to supersede or review separately.
- **Commit messages only.** Rejected: discoverability is poor, and the reasoning is lost during
  rebases and rewrites.

## Consequences

- Small overhead per decision, in exchange for an auditable rationale.
- `docs/adr/README.md` must be kept in sync; a stale index is a defect.
- Reviewers can reject a change solely because an ADR is missing.
