# 0005. SQLite via `node:sqlite`, database off the request path

- Status: Accepted
- Date: 2026-12-13

## Context

Three storage candidates were on the table: DuckDB (`@duckdb/node-api`, the original concept),
PostgreSQL + PostGIS, and SQLite. The data is small and mostly static:

- ~127k terrain cells at res 9, ~18k at res 8, ~2.6k at res 7;
- ~150k tile-index rows;
- ~140 stations, ~20k observations per day.

Because the precomputed grid and the model snapshot fit comfortably in memory (a few MB), the
database never has to answer a tile request. Its remaining jobs are the analytical precompute and
the observation archive.

## Decision

- **SQLite** through the built-in `node:sqlite` module (Node 26, no flag, stability 1.2).
- All access behind one `store.ts` module, so `better-sqlite3` is a contained fallback if the RC
  API churns.
- **Nothing queries the database on the request path.** Grid and snapshot are loaded at boot and
  swapped per epoch.
- Pragmas: `journal_mode=WAL`, `synchronous=NORMAL`, `foreign_keys=ON`, `temp_store=MEMORY`;
  bulk loads inside one transaction with `synchronous=OFF`.
- Migrations: numbered SQL files, version tracked in `PRAGMA user_version`; no ORM.
- Backups: `VACUUM INTO`; retention: 30 days raw observations, hourly rollups kept.

## Alternatives considered

- **DuckDB.** Rejected: its advantage is columnar scans over large datasets, which we do not have;
  the analytical precompute is a one-off over 127k rows. It also adds a native module and a
  second file format for no runtime benefit once the DB left the request path.
- **PostgreSQL + PostGIS.** Rejected as overkill: `ST_AsMVT` and `h3-pg` are genuinely good, but
  they would put a daemon, connection pool, roles, backups and major-version upgrades into a
  single-process, single-writer, 2-core, unprivileged deployment — the largest operational
  component of the system for the smallest dataset in it. Documented triggers to revisit:
  concurrent writers, per-request spatial aggregation, on-demand tiles at arbitrary resolution,
  station counts in the thousands.
- **An ORM (Drizzle/Prisma).** Rejected: six tables, hand-written SQL, and migrations are simpler
  without a code generator.
- **Flat files / JSON snapshots.** Rejected: the observation archive needs indexed time queries and
  transactional upserts.

## Consequences

- Zero database dependencies, nothing to compile, no service to run, trivially backed up.
- A rolling Node major upgrade cannot break a native driver (the project stays pure JS/WASM).
- Single-writer model: fine while the only writer is the ingest loop.
- Analytical SQL is less pleasant than in DuckDB; acceptable at this data volume and confined to
  the precompute script.
