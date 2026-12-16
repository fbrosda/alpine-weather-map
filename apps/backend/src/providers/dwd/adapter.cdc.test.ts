import { describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { DwdCdcSnowProvider } from "./adapter.js";

function textFixture(name: string): string {
  const path = fileURLToPath(
    new URL(`./__fixtures__/${name}`, import.meta.url),
  );
  return readFileSync(path, "utf8");
}

describe("DwdCdcSnowProvider.parseTextPayload", () => {
  it("normalises CDC daily KL snow rows into observations (no DWD field names)", () => {
    const provider = new DwdCdcSnowProvider();
    const station = provider
      .listStations()
      .find((s) => s.externalId === "02559")!;
    const obs = provider.parseTextPayload(
      textFixture("cdc-kl-02559.reduced.txt"),
      station,
    );

    expect(obs).toHaveLength(3);
    expect(obs[0]).toMatchObject({
      stationId: "dwd-cdc:02559",
      ts: Date.UTC(2026, 11, 11) / 1000,
      snowDepthCm: null,
      airTempC: null,
      surfaceTempC: null,
      windDirDeg: null,
      windSpeedKmh: null,
      quality: "ok",
    });
    expect(obs[1]!.snowDepthCm).toBe(0);
    expect(obs[2]!.snowDepthCm).toBe(5);
    const asRecord = obs[0] as unknown as Record<string, unknown>;
    expect(asRecord.SHK_TAG).toBeUndefined();
    expect(asRecord.MESS_DATUM).toBeUndefined();
  });

  it("applies since filter", () => {
    const provider = new DwdCdcSnowProvider();
    const station = provider
      .listStations()
      .find((s) => s.externalId === "02559")!;
    const since = Date.UTC(2026, 11, 12) / 1000;
    const obs = provider.parseTextPayload(
      textFixture("cdc-kl-02559.reduced.txt"),
      station,
      { sinceEpochS: since },
    );
    expect(obs).toHaveLength(1);
    expect(obs[0]!.ts).toBe(Date.UTC(2026, 11, 13) / 1000);
  });
});

describe("DwdCdcSnowProvider.fetchObservations", () => {
  it("downloads, extracts via python zipfile, and parses (mocked fetch)", async () => {
    // build a tiny zip in-memory using python would be heavy; instead mock getBuffer by
    // subclassing isn't easy. So we exercise fetchObservations with a real small zip
    // created on the fly via python3 available on the system.
    const { execFileSync } = await import("node:child_process");
    const {
      mkdtempSync,
      readFileSync: rfs,
      writeFileSync,
      rmSync,
    } = await import("node:fs");
    const { tmpdir } = await import("node:os");
    const { join } = await import("node:path");

    const dir = mkdtempSync(join(tmpdir(), "cdc-test-"));
    const product = join(dir, "produkt_klima_tag_20250612_20261213_02559.txt");
    const zipPath = join(dir, "t.zip");
    writeFileSync(product, textFixture("cdc-kl-02559.reduced.txt"));
    execFileSync("python3", [
      "-c",
      "import sys,zipfile; z=zipfile.ZipFile(sys.argv[1],'w'); z.write(sys.argv[2], arcname='produkt_klima_tag_20250612_20261213_02559.txt'); z.close()",
      zipPath,
      product,
    ]);
    const zipBytes = rfs(zipPath);
    rmSync(dir, { recursive: true, force: true });

    const fetchFn = vi.fn<typeof fetch>(
      async () =>
        new Response(zipBytes, { status: 200, headers: { etag: '"z1"' } }),
    );
    const provider = new DwdCdcSnowProvider({
      fetchFn: fetchFn as unknown as typeof fetch,
      now: () => Date.UTC(2026, 11, 14, 20, 40, 0),
      minPollIntervalMs: 0,
    });
    const station = provider
      .listStations()
      .find((s) => s.externalId === "02559")!;
    const obs = await provider.fetchObservations(station);
    expect(fetchFn).toHaveBeenCalledTimes(1);
    const firstCall = fetchFn.mock.calls.at(0);
    expect(firstCall).toBeDefined();
    if (!firstCall) throw new Error("expected fetch call");
    const url = String(firstCall[0]);
    expect(url).toContain("/tageswerte_KL_02559_akt.zip");
    expect(obs).toHaveLength(3);
    expect(obs[0]!.stationId).toBe("dwd-cdc:02559");
  });
});
