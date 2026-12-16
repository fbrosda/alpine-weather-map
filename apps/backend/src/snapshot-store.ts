import type { RuntimeSnapshot } from "./snapshot.js";

/**
 * In-memory holder for the current runtime snapshot.
 *
 * Swapped atomically by reference on epoch change. The request path reads it
 * but never mutates it and never touches the database (ADR-0005).
 */
export class SnapshotStore {
  private current: RuntimeSnapshot | null = null;

  get(): RuntimeSnapshot | null {
    return this.current;
  }

  set(snapshot: RuntimeSnapshot): void {
    this.current = snapshot;
  }
}
