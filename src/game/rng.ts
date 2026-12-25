/** Mulberry32. Same seed always yields the same sequence. */
export function createRng(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function rngRange(rng: () => number, min: number, max: number): number {
  return min + (max - min) * rng();
}

/** Approximate normal draw from two uniform samples, clamped to ±limit. */
export function rngSpread(rng: () => number, sigma: number, limit: number): number {
  const u = Math.max(1e-9, rng());
  const v = rng();
  const mag = Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
  return Math.max(-limit, Math.min(limit, mag * sigma));
}
