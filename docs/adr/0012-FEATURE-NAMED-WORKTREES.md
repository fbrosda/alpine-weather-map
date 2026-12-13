# 0012. Name worktrees after individual features, not areas

- Status: Accepted
- Date: 2026-12-13
- Amends: ADR-0010 (naming scheme only; the bare container and one-worktree-per-branch rule stand)

## Context

ADR-0010 introduced the bare worktree container and left the naming to an example with `backend/`
and `frontend/`. That implies two long-lived worktrees, one per app area. Area is not a unit of
work: backend and frontend change together for a feature (a tile schema change touches both), so
long-lived per-area branches drift and produce exactly the merge conflicts worktrees were meant to
avoid. Meanwhile several features should be able to proceed in parallel without sharing a tree.

## Decision

- **One worktree per feature branch, created on demand, named after the feature.** `main` stays the
  only permanent worktree.
- Directory name = branch name with `/` replaced by `-`:

  | Branch | Worktree directory |
  | --- | --- |
  | `feat/terrain-precompute` | `feat-terrain-precompute/` |
  | `feat/lwd-provider` | `feat-lwd-provider/` |
  | `fix/idw-weighting` | `fix-idw-weighting/` |
  | `docs/adr-licence` | `docs-adr-licence/` |

- Creation always from the container root, always branching off `main`:

  ```bash
  git worktree add -b feat/terrain-precompute feat-terrain-precompute main
  ```

- The worktree is removed as part of finishing the feature (after the branch is merged into
  `main`): `git worktree remove feat-terrain-precompute`. Merging happens from the container root,
  not inside the worktree.
- A worktree exists only while a feature is in progress. Abandoned ones are removed, and
  `git worktree prune` cleans registrations whose directory is gone.

## Alternatives considered

- **Per-area worktrees (`backend/`, `frontend/`).** Rejected: two permanent branches that must be
  merged into each other continuously, with cross-cutting changes always in flight; the layout
  would encode a boundary the work does not have.
- **Nested directory equal to the branch name (`feat/terrain-precompute/`).** Rejected: fills the
  container root with nested single-child directories, and `git worktree add <path>` derives a
  branch from the path basename, so the branch and directory would silently diverge.
- **Directory = bare feature name (`terrain-precompute/`).** Rejected: loses the `feat`/`fix`/`docs`
  distinction and makes collisions between a feature and a fix of the same name likely.
- **A single long-lived worktree per contributor or per agent.** Rejected: it is a shared checkout
  again, and branch switching returns.

## Consequences

- `ls` on the container root lists exactly the features in flight, which doubles as a status view.
- Every feature starts from a consistent `main`, so parallel worktrees never inherit half-finished
  state.
- Finishing a feature has an explicit cleanup step; forgetting it leaves a visible stale directory
  rather than hidden state.
- Nothing is created speculatively: worktrees appear when work starts, not before.
