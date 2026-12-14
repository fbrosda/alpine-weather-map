import { describe, expect, it, vi } from "vitest";
import type { StyleSpecification } from "maplibre-gl";
import fixtureStyle from "../../test/fixture-style.json";
import {
  FALLBACK_STYLE,
  HILLSHADE_LAYER_ID,
  MAPTERHORN_SOURCE_ID,
} from "./config.js";
import { resolveStyle } from "./createMap.js";

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json" },
  });
}

describe("resolveStyle", () => {
  it("loads and enriches the basemap style with hillshade", async () => {
    const fetchStyle = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse(structuredClone(fixtureStyle)));

    const result = await resolveStyle(
      "http://example.test/style.json",
      fetchStyle,
    );

    expect(result.degraded).toBe(false);
    expect(fetchStyle).toHaveBeenCalledWith("http://example.test/style.json");
    const style = result.style as StyleSpecification;
    expect(style.sources[MAPTERHORN_SOURCE_ID]).toBeDefined();
    expect(
      (style.layers ?? []).some((layer) => layer.id === HILLSHADE_LAYER_ID),
    ).toBe(true);
  });

  it("falls back to a grey background when the style request fails", async () => {
    const fetchStyle = vi
      .fn<typeof fetch>()
      .mockRejectedValue(new Error("network down"));

    const result = await resolveStyle(
      "http://example.test/style.json",
      fetchStyle,
    );

    expect(result.degraded).toBe(true);
    expect(result.style).toEqual(FALLBACK_STYLE);
    expect(result.error).toBeInstanceOf(Error);
  });

  it("falls back when the style endpoint returns a non-ok status", async () => {
    const fetchStyle = vi
      .fn<typeof fetch>()
      .mockResolvedValue(
        new Response("nope", { status: 404, statusText: "Not Found" }),
      );

    const result = await resolveStyle(
      "http://example.test/missing.json",
      fetchStyle,
    );

    expect(result.degraded).toBe(true);
    expect(result.style).toEqual(FALLBACK_STYLE);
  });

  it("falls back when the response is not valid style JSON", async () => {
    const fetchStyle = vi
      .fn<typeof fetch>()
      .mockResolvedValue(new Response("not json", { status: 200 }));

    const result = await resolveStyle(
      "http://example.test/style.json",
      fetchStyle,
    );

    expect(result.degraded).toBe(true);
    expect(result.style).toEqual(FALLBACK_STYLE);
  });

  it("does not fetch OpenFreeMap/Mapterhorn URLs in tests by construction", async () => {
    const fetchStyle = vi
      .fn<typeof fetch>()
      .mockResolvedValue(jsonResponse(structuredClone(fixtureStyle)));

    await resolveStyle("/fixtures/style.json", fetchStyle);

    const calledUrls = fetchStyle.mock.calls.map(([url]) => String(url));
    expect(calledUrls).toEqual(["/fixtures/style.json"]);
    expect(calledUrls.join(" ")).not.toContain("openfreemap.org");
    expect(calledUrls.join(" ")).not.toContain("mapterhorn.com");
  });
});
