/**
 * Client-side brake against bursts of code attempts. The server must still enforce its own
 * limits and lockouts; this only stops accidental hammering from one tab.
 */
export function createRateLimiter(limit: number, windowMs: number) {
  const hits: number[] = [];
  return {
    /** Returns milliseconds to wait, or 0 if the attempt may go ahead (and records it). */
    take(now = Date.now()): number {
      while (hits.length && now - hits[0]! >= windowMs) hits.shift();
      if (hits.length >= limit) return windowMs - (now - hits[0]!);
      hits.push(now);
      return 0;
    },
  };
}
