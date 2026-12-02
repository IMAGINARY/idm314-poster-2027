/**
 * Seeded pseudo-random numbers, so a run can be reproduced from its seed.
 * Uses mulberry32: tiny, fast and good enough for search heuristics.
 */

/** @returns {number} A random 32-bit unsigned seed (not reproducible). */
export function randomSeed() {
  return Math.floor(Math.random() * 2 ** 32) >>> 0;
}

/**
 * @param {number} seed 32-bit unsigned integer.
 * @returns A generator with helpers. All draws come from the one sequence.
 */
export function createRng(seed) {
  let state = seed >>> 0;

  /** @returns {number} Uniform in [0, 1). */
  function next() {
    state = (state + 0x6D2B79F5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  return {
    seed,
    next,
    /** @returns {number} Integer in [0, n). */
    int: (n) => Math.floor(next() * n),
    /** @returns {number} Uniform in [min, max). */
    range: (min, max) => min + next() * (max - min),
    /** @returns {boolean} True with probability p. */
    chance: (p) => next() < p,
    /** @returns A random element of a non-empty array. */
    pick: (arr) => arr[Math.floor(next() * arr.length)],
    /** Shuffles `arr` in place and returns it. */
    shuffle(arr) {
      for (let i = arr.length - 1; i > 0; i -= 1) {
        const j = Math.floor(next() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    },
  };
}
