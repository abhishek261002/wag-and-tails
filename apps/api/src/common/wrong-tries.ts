/**
 * Stops someone from finding a 4-digit code by trying them all: after `max` wrong tries for the same key, every further
 * try is refused until `waitMs` has passed since the last wrong one. Kept in memory, which is enough for one server.
 */
export class WrongTries {
  private seen = new Map<string, { count: number; at: number }>();
  constructor(private max = 8, private waitMs = 10 * 60_000, private now = () => Date.now()) {}

  /** Minutes still to wait, or 0 when a try is allowed. */
  waitMinutes(key: string): number {
    const s = this.seen.get(key);
    if (!s) return 0;
    const left = s.at + this.waitMs - this.now();
    if (left <= 0) { this.seen.delete(key); return 0; }
    return s.count >= this.max ? Math.ceil(left / 60_000) : 0;
  }

  wrong(key: string) {
    const s = this.seen.get(key);
    this.seen.set(key, { count: (s?.count ?? 0) + 1, at: this.now() });
    if (this.seen.size > 5000) for (const [k, v] of this.seen) if (v.at + this.waitMs < this.now()) this.seen.delete(k);
  }

  right(key: string) { this.seen.delete(key); }
}
