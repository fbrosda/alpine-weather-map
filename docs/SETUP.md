# Setup

Verified on 2026-12-13 on the target host (Arch Linux, unprivileged user, 2 cores). The system
packages are **installed**; the npm dependencies for the bootstrap skeleton (ADR-0014) are installed,
the `pmtiles` CLI is not yet — it belongs to M1. Accepted dependency set: ADR-0005, ADR-0006,
ADR-0007.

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

Accepted set; the bootstrap (ADR-0014) installs only the part needed for the skeleton — the
rest lands with the branch that needs it.

| Workspace | Runtime | Dev |
| --- | --- | --- |
| root | — | `typescript` (5.x), `prettier`, `prettier-plugin-svelte`, `eslint`, `@eslint/js`, `typescript-eslint`, `eslint-config-prettier`, `eslint-plugin-svelte`, `svelte-eslint-parser`, `globals`, `svelte` (peer of the Svelte plugin) |
| `packages/shared` | `h3-js`, `zod` | `vitest` |
| `apps/backend` | `fastify`, `@fastify/compress`, `@fastify/static`, `h3-js`, `geojson-vt`, `vt-pbf`, `pmtiles`, `@jsquash/webp`, `p-limit`, `zod` | `tsx`, `vitest`, `@types/node`, `@types/geojson-vt`, `@types/vt-pbf` |
| `apps/frontend` | `svelte`, `maplibre-gl`, `uplot` | `vite`, `@sveltejs/vite-plugin-svelte`, `svelte-check`, `@playwright/test` |

```bash
pnpm add -w -D typescript@5 prettier eslint @eslint/js typescript-eslint \
  eslint-config-prettier eslint-plugin-svelte svelte-eslint-parser globals svelte
pnpm --filter @alpine/shared add h3-js
pnpm --filter @alpine/shared add -D vitest
pnpm --filter @alpine/backend add fastify
pnpm --filter @alpine/backend add -D tsx vitest @types/node
pnpm --filter @alpine/frontend add svelte
pnpm --filter @alpine/frontend add -D vite @sveltejs/vite-plugin-svelte svelte-check
```

`typescript` is pinned to the 5.x line: `typescript-eslint`, `svelte-check` and parts of the Vite
toolchain still reject the 7.x native compiler (ADR-0016). Re-check with `pnpm peers check` before
bumping it.

### Install scripts

pnpm 12 blocks dependency lifecycle scripts by default. The only allow-listed one is `esbuild`,
which links its platform binary; it is declared in `pnpm-workspace.yaml` as
`allowBuilds: { esbuild: true }` (ADR-0016). A new dependency that wants a postinstall is a
supply-chain decision: add it there deliberately and say why in the commit or ADR.

## Running the bootstrap

```bash
pnpm dev:api   # Fastify on 127.0.0.1:3000, GET /healthz
pnpm dev:map   # Vite on 127.0.0.1:5173, proxies /api and /healthz to the API
```

Both bind loopback only; the API refuses `HOST=0.0.0.0` (ADR-0014). `PORT`, `HOST`,
`APP_VERSION` and `LOG_LEVEL` are the only environment variables it reads so far.

Published through Tailscale Serve, the dev server receives the tailnet host name in the forwarded
request, so `vite.config.ts` allows `.ts.net` hosts; without that Vite answers `403 Blocked
request`. The API has no such check — it only ever binds loopback.

## Quality gate

```bash
pnpm check     # lint + format:check + typecheck + test
```

`pnpm lint` is ESLint with the root flat config; `pnpm format` / `pnpm format:check` are Prettier
with defaults; `pnpm typecheck` is `tsc --noEmit` in every workspace; `pnpm test` is `vitest run`
in every workspace (ADR-0017, ADR-0018).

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
