/**
 * Server configuration, read once at boot.
 *
 * The host guard is deliberate: this process is a loopback prototype
 * (AGENTS.md §4), so binding anything but a loopback address is a hard error
 * instead of a deployment surprise.
 */

export interface Config {
  readonly host: string;
  readonly port: number;
  readonly version: string;
  readonly logLevel: string;
}

const LOOPBACK_HOSTS = new Set(["127.0.0.1", "::1", "localhost"]);

const LOG_LEVELS = new Set([
  "fatal",
  "error",
  "warn",
  "info",
  "debug",
  "trace",
  "silent",
]);

export const DEFAULT_HOST = "127.0.0.1";
export const DEFAULT_PORT = 3000;

export class ConfigError extends Error {
  override readonly name = "ConfigError";
}

function parsePort(raw: string): number {
  const port = Number(raw);
  if (!Number.isInteger(port) || port < 0 || port > 65_535) {
    throw new ConfigError(
      `PORT must be an integer between 0 and 65535, got "${raw}"`,
    );
  }
  return port;
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): Config {
  const host = env.HOST?.trim() || DEFAULT_HOST;
  if (!LOOPBACK_HOSTS.has(host)) {
    throw new ConfigError(
      `HOST must be a loopback address (${[...LOOPBACK_HOSTS].join(", ")}), got "${host}"`,
    );
  }

  const port = env.PORT ? parsePort(env.PORT) : DEFAULT_PORT;

  const logLevel = env.LOG_LEVEL?.trim() || "info";
  if (!LOG_LEVELS.has(logLevel)) {
    throw new ConfigError(
      `LOG_LEVEL must be one of ${[...LOG_LEVELS].join(", ")}, got "${logLevel}"`,
    );
  }

  return { host, port, logLevel, version: env.APP_VERSION?.trim() || "0.0.0" };
}
