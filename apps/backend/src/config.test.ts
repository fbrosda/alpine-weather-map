import { describe, expect, it } from "vitest";
import {
  ConfigError,
  DEFAULT_HOST,
  DEFAULT_PORT,
  loadConfig,
} from "./config.js";

describe("loadConfig", () => {
  it("defaults to loopback on port 3000", () => {
    expect(loadConfig({})).toEqual({
      host: DEFAULT_HOST,
      port: DEFAULT_PORT,
      version: "0.0.0",
      logLevel: "info",
    });
  });

  it("reads the documented environment variables", () => {
    expect(
      loadConfig({
        HOST: "::1",
        PORT: "8080",
        APP_VERSION: "1.2.3",
        LOG_LEVEL: "debug",
      }),
    ).toEqual({ host: "::1", port: 8080, version: "1.2.3", logLevel: "debug" });
  });

  it("refuses to bind anything but a loopback address", () => {
    expect(() => loadConfig({ HOST: "0.0.0.0" })).toThrow(ConfigError);
    expect(() => loadConfig({ HOST: "192.168.1.10" })).toThrow(ConfigError);
  });

  it("rejects an invalid port", () => {
    expect(() => loadConfig({ PORT: "http" })).toThrow(ConfigError);
    expect(() => loadConfig({ PORT: "65536" })).toThrow(ConfigError);
    expect(() => loadConfig({ PORT: "-1" })).toThrow(ConfigError);
  });

  it("rejects an unknown log level", () => {
    expect(() => loadConfig({ LOG_LEVEL: "loud" })).toThrow(ConfigError);
  });
});
