/** Token buckets kept in memory: `take(key, perSecond, burst)` is false once someone goes too fast. */
export class Limits {
  constructor() { this.m = new Map(); this.timer = setInterval(() => { const now = Date.now(); for (const [k, b] of this.m) if (now - b.t > b.idle) this.m.delete(k); }, 60000).unref(); }
  take(key, rate, burst) {
    const now = Date.now(), b = this.m.get(key) || { n: burst, t: now, idle: burst / rate * 1000 };
    b.n = Math.min(burst, b.n + (now - b.t) / 1000 * rate); b.t = now; this.m.set(key, b);
    if (b.n < 1) return false; b.n--; return true;
  }
  close() { clearInterval(this.timer); }
}
