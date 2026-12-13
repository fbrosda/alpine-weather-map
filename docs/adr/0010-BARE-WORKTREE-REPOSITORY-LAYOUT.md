# 0010. Bare worktree container with one worktree per branch

- Status: Accepted (worktree naming amended by [ADR-0012](0012-FEATURE-NAMED-WORKTREES.md))
- Date: 2026-12-13

## Context

Work on this project proceeds in parallel areas (backend ingestion/model, frontend map) and often
with AI agents in separate sessions. Sharing one checkout means stashing, branch switching and
conflicts on unrelated files. The host already uses a bare worktree-container convention
(`opencode-server/git-wtc.sh`), so sticking to it keeps muscle memory and tooling consistent.

## Decision

The project directory is a **container**, not a checkout:

```text
alpine-weather-map/
├── .bare/     # repository (git init --bare -b main .bare)
├── .git       # pointer file: "gitdir: ./.bare"
├── main/      # worktree for branch main; all tracked files live here
├── backend/   # optional worktree(s) for feature branches
└── frontend/
```

- `main` exists from the start and is created with `git worktree add --orphan -b main main`
  (git ≥ 2.42).
- Feature work uses `git worktree add -b <branch> <dir> main` and merges back into `main`.
- Bare and worktree directories are never nested inside each other; no `.git` directories inside
  `main/`.
- Repository-local identity is `OpenCode Agent <agent@opencode.local>`.

## Alternatives considered

- **Plain single checkout.** Rejected: branch switching in a shared tree, and agents would collide
  on the same working directory.
- **Clone-per-branch.** Rejected: duplicated objects, divergent remotes, no shared history.
- **Submodules or monorepo-per-app repositories.** Rejected: over-structured for one deployable
  application with two apps and a shared package.
- **Putting the checkout at the container root** (`.bare` beside working files). Rejected: feature
  worktrees would appear as untracked directories inside `main`, creating permanent `git status`
  noise.

## Consequences

- The repository root is not where files live; new contributors must be told to work in `main/`.
- `AGENTS.md` discovery depends on the session's working directory being `main/`, since the
  container root is not itself a checkout.
- `git worktree list` is the source of truth for what is checked out where.
- Removing a worktree requires it to be clean, which is a useful safety property for agent work.
