/**
 * Tiny LRU for immutable per-epoch MVT payloads.
 *
 * Entries are keyed by `(res,z,x,y,epoch)`. A new epoch naturally produces new
 * keys; the cap bounds memory when clients pan across many tiles.
 */
export interface CacheStats {
  readonly size: number;
  readonly max: number;
  readonly hits: number;
  readonly misses: number;
  readonly sets: number;
  readonly evictions: number;
}

export class LruCache<T> {
  private readonly max: number;
  private readonly entries = new Map<string, T>();
  private hits = 0;
  private misses = 0;
  private sets = 0;
  private evictions = 0;

  constructor(max: number) {
    if (!Number.isInteger(max) || max < 1) {
      throw new RangeError(`cache max must be a positive integer, got ${max}`);
    }
    this.max = max;
  }

  get(key: string): T | undefined {
    const value = this.entries.get(key);
    if (value === undefined) {
      this.misses += 1;
      return undefined;
    }
    // Refresh recency (Map preserves insertion order).
    this.entries.delete(key);
    this.entries.set(key, value);
    this.hits += 1;
    return value;
  }

  set(key: string, value: T): void {
    if (this.entries.has(key)) {
      this.entries.delete(key);
    }
    this.entries.set(key, value);
    this.sets += 1;
    while (this.entries.size > this.max) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
      this.evictions += 1;
    }
  }

  stats(): CacheStats {
    return {
      size: this.entries.size,
      max: this.max,
      hits: this.hits,
      misses: this.misses,
      sets: this.sets,
      evictions: this.evictions,
    };
  }
}

export function tileCacheKey(
  res: number,
  z: number,
  x: number,
  y: number,
  epoch: number,
): string {
  return `${res}/${z}/${x}/${y}@${epoch}`;
}
