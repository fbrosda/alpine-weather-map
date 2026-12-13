# Setup

Verified on 2026-12-13 on the target host (Arch Linux, unprivileged user, 2 cores). The system
packages are **installed**; the `pmtiles` CLI and the npm dependencies are not yet — they belong to
M0/M1 (ADR-0014). Accepted dependency set: ADR-0005, ADR-0006, ADR-0007.

## System packages (installed — changing them needs sudo)

| Package | Installed | Why |
| --- | --- | --- |
| `nodejs` | 26.15.0 (`extra`) | Node 26 LTS; provides `node:sqlite` |
| `pnpm` | 12.28.0 (`extra`) | workspace manager, lockfile pinning |
| `unzip` | 6.00 (`extra`) | DWD CDC archives |
| `sqlite` | 3.54.1 (`core`) | CLI for inspecting the database (the library is in Node) |

Reproducing this on a fresh Arch install:

```bash
sudo pacman -S --needed nodejs pnpm unzip
```

Arch ships `npm` as a **separate package**, so `command -v npm` finding nothing is expected and not
a broken install. `pnpm` is the package manager here; add `npm` only if a tool insists on shelling
out to it.

Node 26 is Active LTS (EOL 2029-04-30). `node:sqlite` is stability 1.2 (release candidate) in this
line: usable without flags, but keep all database access behind one module so a swap to
`better-sqlite3` stays a contained change (ADR-0005).

## Host limits

951 MB RAM total, 512 MB swap, 2 cores, 193 GB free disk. Build and test **serially**: two
concurrent `tsc` runs, or Vite next to a build, will thrash or get OOM-killed. The DEM precompute
must not run alongside a compile. If builds are killed, raise the swap file to 2 GB (it is the
`/swap/swapfile` entry already in `/etc/fstab`); that is the only cheap headroom available.

## `pmtiles` CLI (no root, precompute only — not installed yet)

Used to cut the DEM extract once per DEM version.

```bash
mkdir -p ~/.local/bin && cd /tmp
curl -fSLO https://github.com/protomaps/go-pmtiles/releases/download/v1.31.2/go-pmtiles_1.31.2_Linux_x86_64.tar.gz
tar -xzf go-pmtiles_1.31.2_Linux_x86_64.tar.gz
mv pmtiles ~/.local/bin/ && rm go-pmtiles_1.31.2_Linux_x86_64.tar.gz
~/.local/bin/pmtiles version
```

`~/.local/bin` must be on `PATH` (it is checked by the post-install block below).

## npm dependencies

| Workspace | Runtime | Dev |
| --- | --- | --- |
| root | — | `typescript` |
| `packages/shared` | `h3-js`, `zod` | — |
| `apps/backend` | `fastify`, `@fastify/compress`, `@fastify/static`, `h3-js`, `geojson-vt`, `vt-pbf`, `pmtiles`, `@jsquash/webp`, `p-limit`, `zod` | `tsx`, `vitest`, `@types/node`, `@types/geojson-vt`, `@types/vt-pbf` |
| `apps/frontend` | `svelte`, `maplibre-gl`, `uplot` | `vite`, `@sveltejs/vite-plugin-svelte`, `svelte-check`, `@playwright/test` |

```bash
pnpm add -w -D typescript
pnpm --filter @alpine/shared add h3-js zod
pnpm --filter @alpine/backend add fastify @fastify/compress @fastify/static h3-js geojson-vt vt-pbf pmtiles @jsquash/webp p-limit zod
pnpm --filter @alpine/backend add -D tsx vitest @types/node @types/geojson-vt @types/vt-pbf
pnpm --filter @alpine/frontend add svelte maplibre-gl uplot
pnpm --filter @alpine/frontend add -D vite @sveltejs/vite-plugin-svelte svelte-check @playwright/test
```

Notes:

- `@jsquash/webp` decodes the Mapterhorn lossless WebP tiles in pure WASM. `sharp` is the fallback
  if throughput is insufficient; it is a native module and therefore needs an ADR.
- No ORM, no ORM-like query builder, no `dotenv` (Node 26 `--env-file`), no `axios` (built-in
  `fetch`), no CSS framework, no client-side `h3-js`/`geojson-vt`/`vt-pbf` (server MVT).
- Optional: `npx playwright install --with-deps chromium` for the end-to-end test (needs sudo for
  system libraries).

## Post-install check

```bash
node -v             # v26.15.0 — verified 2026-12-13
pnpm -v             # 12.28.0 — verified
unzip -v | head -1  # UnZip 6.00 — verified

node -e "const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync(':memory:');d.exec('create table t(a)');console.log('node:sqlite ok')"
pmtiles version     # only after the CLI install above
```

The last two are **not yet verified**: they are the first checks of M0. Node 26 is the floor —
`node:sqlite` needs no flag from 26.0 onwards, and no experiment flag at any version here.

## Runtime layout (planned)

| Path | Content | Committed |
| --- | --- | --- |
| `apps/backend/data/terrain.db` | precomputed H3 grid | no |
| `apps/backend/data/archive.db` | observations, model runs | no |
| `apps/backend/data/dem/*.pmtiles` | Mapterhorn extract | no |
| `apps/backend/data/backups/` | `VACUUM INTO` snapshots | no |

Backups: `sqlite3 archive.db "VACUUM INTO 'backups/2026-12-13.db'"`, daily while the service runs;
keep the last 7. Restore is a file copy with the service stopped.

Secrets: none expected. Provider credentials, if any appear later, go into an environment file
outside the repository (`--env-file`), never into a commit.

## Service

The backend binds `127.0.0.1` only. Running it as a systemd unit, publishing it through Tailscale
Serve, or exposing it through an SSH tunnel are user-side steps and are not part of this
repository yet.
