// Sample project used by benchmarks/live-ab.mjs. Contains one intentional bug.
export function add(a, b) {
  return a + b;
}

export function clamp(value, min, max) {
  // BUG (intentional, for the benchmark): min and max are swapped.
  return Math.max(max, Math.min(min, value));
}
