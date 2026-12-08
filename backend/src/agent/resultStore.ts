import { LIMITS } from '../config/limits.js';

export interface StoredResult {
  id: string;
  tool: string;
  args: unknown;
  rows: Record<string, unknown>[];
  createdAt: number;
}

/**
 * Full tool results for one conversation (plan §9.6). The model only sees a preview and the id;
 * charts, tables and reports are built from the stored rows so numbers are never retyped.
 */
export class ResultStore {
  private readonly entries = new Map<string, StoredResult>();
  private counter = 0;

  constructor(
    private readonly now: () => number = Date.now,
    private readonly ttlMs: number = LIMITS.resultTtlHours * 3_600_000,
  ) {}

  // [FLOW 1.8.5.4] Called by data tools (e.g. getTopProducts). Stores the FULL rows and returns
  // [FLOW 1.8.5.4]   an id like "r1". Later create_chart / create_table receive only that id and
  // [FLOW 1.8.5.4]   read the rows back (agent/tools/shared.ts requireResult), so the model never
  // [FLOW 1.8.5.4]   retypes numbers. Entries expire after LIMITS.resultTtlHours.
  save(tool: string, args: unknown, rows: Record<string, unknown>[]): string {
    this.prune();
    this.counter += 1;
    const id = `r${this.counter}`;
    this.entries.set(id, { id, tool, args, rows, createdAt: this.now() });
    return id;
  }

  /** Returns undefined for unknown or expired ids. */
  get(id: string): StoredResult | undefined {
    const entry = this.entries.get(id);
    if (!entry) return undefined;
    if (this.now() - entry.createdAt > this.ttlMs) {
      this.entries.delete(id);
      return undefined;
    }
    return entry;
  }

  get size(): number {
    this.prune();
    return this.entries.size;
  }

  private prune(): void {
    const cutoff = this.now() - this.ttlMs;
    for (const [id, entry] of this.entries) {
      if (entry.createdAt < cutoff) this.entries.delete(id);
    }
  }
}
