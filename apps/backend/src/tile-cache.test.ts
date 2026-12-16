import { describe, expect, it } from "vitest";
import { LruCache, tileCacheKey } from "./tile-cache.js";

describe("LruCache", () => {
  it("stores and retrieves values", () => {
    const cache = new LruCache<number>(2);
    cache.set("a", 1);
    expect(cache.get("a")).toBe(1);
    expect(cache.get("b")).toBeUndefined();
  });

  it("evicts the least recently used entry", () => {
    const cache = new LruCache<number>(2);
    cache.set("a", 1);
    cache.set("b", 2);
    cache.get("a"); // make b the LRU
    cache.set("c", 3);
    expect(cache.get("b")).toBeUndefined();
    expect(cache.get("a")).toBe(1);
    expect(cache.get("c")).toBe(3);
  });

  it("reports stats", () => {
    const cache = new LruCache<number>(1);
    cache.set("a", 1);
    cache.set("b", 2); // evicts a
    cache.get("b");
    cache.get("a");
    expect(cache.stats()).toMatchObject({
      size: 1,
      max: 1,
      hits: 1,
      misses: 1,
      sets: 2,
      evictions: 1,
    });
  });
});

describe("tileCacheKey", () => {
  it("includes epoch so keys are immutable per snapshot", () => {
    expect(tileCacheKey(9, 13, 1, 2, 100)).toBe("9/13/1/2@100");
    expect(tileCacheKey(9, 13, 1, 2, 101)).toBe("9/13/1/2@101");
  });
});
