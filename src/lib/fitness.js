/**
 * Fitness: how well a forest meets the goals the operators in forest.js do
 * not already guarantee. Returned as a cost, so lower is better and 0 is
 * perfect.
 *
 * Each tree pays a penalty for its size and its number of degree-3 pips. Both
 * use the shape of a normal distribution's negative log-likelihood,
 * ((value − target) / sd)², so being a little off is cheap and being far off is
 * expensive. Isolated pips pay a large fixed penalty instead.
 */

import { components } from './forest.js';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/** Ideal number of pips in a tree, and how far from it is still acceptable. */
export const TARGET_TREE_SIZE = 24;
export const SIZE_SD = 6;

/** Ideal fraction of a tree's pips with three links, and the tolerance (in pips). */
export const DEGREE3_RATIO = 1 / 4;
export const DEGREE3_SD = 1.5;

/** Cost of each pip with no links. Large, so these are removed first. */
export const ISOLATED_WEIGHT = 100;

// ---------------------------------------------------------------------------
// Evaluation
// ---------------------------------------------------------------------------

/**
 * @returns {{cost: number, stats: object}} stats summarises the trees for logging.
 */
export function evaluate(forest) {
  const { count, sizes, degree3 } = components(forest);
  let cost = 0;
  let isolated = 0;
  let trees = 0;
  let sizeSum = 0;
  let sizeSqSum = 0;
  let minSize = Infinity;
  let maxSize = 0;
  let degree3Sum = 0;
  for (let t = 0; t < count; t += 1) {
    const size = sizes[t];
    if (size === 1) {
      isolated += 1;
      cost += ISOLATED_WEIGHT;
    } else {
      const sizeError = (size - TARGET_TREE_SIZE) / SIZE_SD;
      const degree3Error = (degree3[t] - size * DEGREE3_RATIO) / DEGREE3_SD;
      cost += sizeError ** 2 + degree3Error ** 2;
      trees += 1;
      sizeSum += size;
      sizeSqSum += size ** 2;
      minSize = Math.min(minSize, size);
      maxSize = Math.max(maxSize, size);
      degree3Sum += degree3[t];
    }
  }
  const meanSize = trees > 0 ? sizeSum / trees : 0;
  return {
    cost,
    stats: {
      trees,
      isolated,
      minSize: trees > 0 ? minSize : 0,
      meanSize,
      maxSize,
      sizeSd: trees > 0 ? Math.sqrt(Math.max(0, sizeSqSum / trees - meanSize ** 2)) : 0,
      degree3Ratio: sizeSum > 0 ? degree3Sum / sizeSum : 0,
    },
  };
}
