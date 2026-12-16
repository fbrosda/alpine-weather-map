import { buildApp } from "./app.js";
import type { Config } from "./config.js";
import { ConfigError, loadConfig } from "./config.js";
import { buildFixtureSnapshot } from "./snapshot-fixture.js";
import { SnapshotStore } from "./snapshot-store.js";

/**
 * Process entry point: load config, listen on loopback, close cleanly.
 *
 * ADR-0016 explains why this is executed as TypeScript by `tsx`: there is no
 * build step yet. ADR-0014 keeps the process behaviour-free apart from this
 * seam and `/healthz`.
 *
 * Until the ingest loop (issue #7) exists, we boot with a deterministic
 * fixture snapshot so the tile/meta endpoints are exercisable end-to-end.
 */

function readConfig(): Config {
  try {
    return loadConfig();
  } catch (error) {
    if (error instanceof ConfigError) {
      console.error(`configuration error: ${error.message}`);
      process.exit(1);
    }
    throw error;
  }
}

const config = readConfig();
const snapshots = new SnapshotStore();
snapshots.set(buildFixtureSnapshot());

const app = buildApp({
  version: config.version,
  logLevel: config.logLevel,
  getSnapshot: () => snapshots.get(),
});

let shuttingDown = false;

async function shutdown(signal: NodeJS.Signals): Promise<void> {
  if (shuttingDown) {
    return;
  }
  shuttingDown = true;
  app.log.info({ signal }, "shutting down");

  // A hung close must not keep the unit in "deactivating" forever.
  const forceExit = setTimeout(() => {
    app.log.error("graceful shutdown timed out, exiting");
    process.exit(1);
  }, 10_000);
  forceExit.unref();

  try {
    await app.close();
    process.exit(0);
  } catch (error) {
    app.log.error({ err: error }, "shutdown failed");
    process.exit(1);
  }
}

for (const signal of ["SIGINT", "SIGTERM"] as const) {
  process.once(signal, () => {
    void shutdown(signal);
  });
}

try {
  const address = await app.listen({ host: config.host, port: config.port });
  app.log.info({ address, epoch: snapshots.get()?.epoch }, "listening");
} catch (error) {
  app.log.error({ err: error }, "failed to start");
  process.exit(1);
}
