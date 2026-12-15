import { describe, expect, it } from "vitest";
import type { StyleSpecification } from "maplibre-gl";
import fixtureStyle from "../../test/fixture-style.json";
import {
  HILLSHADE_LAYER_ID,
  MAPTERHORN_SOURCE_ID,
  REQUIRED_ATTRIBUTION,
} from "./config.js";
import { applyHillshade } from "./style.js";

function layerIds(style: StyleSpecification): string[] {
  return (style.layers ?? []).map((layer) => layer.id);
}

describe("applyHillshade", () => {
  it("adds the Mapterhorn DEM source and hillshade layer", () => {
    const result = applyHillshade(
      structuredClone(fixtureStyle) as StyleSpecification,
    );

    expect(result.sources[MAPTERHORN_SOURCE_ID]).toMatchObject({
      type: "raster-dem",
      encoding: "terrarium",
      tileSize: 512,
    });
    expect(
      (result.sources[MAPTERHORN_SOURCE_ID] as { maxzoom?: number }).maxzoom,
    ).toBeGreaterThanOrEqual(12);
    expect(layerIds(result)).toContain(HILLSHADE_LAYER_ID);
  });

  it("places hillshade above fills and below roads/boundaries/labels", () => {
    const result = applyHillshade(
      structuredClone(fixtureStyle) as StyleSpecification,
    );
    const ids = layerIds(result);

    expect(ids.indexOf("landcover")).toBeLessThan(
      ids.indexOf(HILLSHADE_LAYER_ID),
    );
    expect(ids.indexOf(HILLSHADE_LAYER_ID)).toBeLessThan(ids.indexOf("road"));
    expect(ids.indexOf("road")).toBeLessThan(ids.indexOf("place-label"));
    expect(ids.indexOf("boundary")).toBeLessThan(ids.indexOf("place-label"));
  });

  it("keeps existing basemap layer order stable within buckets", () => {
    const result = applyHillshade(
      structuredClone(fixtureStyle) as StyleSpecification,
    );
    const ids = layerIds(result);

    expect(ids.indexOf("water")).toBeLessThan(ids.indexOf("landcover"));
    expect(ids.indexOf("road")).toBeLessThan(ids.indexOf("boundary"));
  });

  it("replaces an existing hillshade layer instead of duplicating it", () => {
    const once = applyHillshade(
      structuredClone(fixtureStyle) as StyleSpecification,
    );
    const twice = applyHillshade(once);
    const count = layerIds(twice).filter(
      (id) => id === HILLSHADE_LAYER_ID,
    ).length;
    expect(count).toBe(1);
  });

  it("does not mutate the input style", () => {
    const input = structuredClone(fixtureStyle) as StyleSpecification;
    const before = JSON.stringify(input);
    applyHillshade(input);
    expect(JSON.stringify(input)).toBe(before);
  });
});

describe("required attribution", () => {
  it("contains the required data credits", () => {
    expect(REQUIRED_ATTRIBUTION).toContain("OpenStreetMap");
    expect(REQUIRED_ATTRIBUTION).toContain("OpenMapTiles");
    expect(REQUIRED_ATTRIBUTION).toContain("Mapterhorn");
  });
});
