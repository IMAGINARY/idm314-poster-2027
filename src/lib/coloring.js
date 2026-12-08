/**
 * Colouring: gives each tree of a finished layout a colour from the IDM
 * palette, through a small evolutionary search of its own, run after the
 * layout GA.
 *
 * Goals, scored as a cost (lower is better):
 *  - Touching trees must not get similar (or identical) colours. Two trees
 *    touch when an unlinked edge joins them. Large fixed cost per pair.
 *  - Every colour should cover about the same ink area (number of pips).
 *  - Identical and similar colours should be spread over the page: each pair
 *    of such trees pays in proportion to how close their pips are, on
 *    average and at their nearest point.
 *  - Each colour should be spread over the whole page, not gathered in one
 *    part of it: its area-weighted centroid is pulled toward the page's.
 *
 * The layout is fixed, so everything geometric is computed once by
 * prepareColoring(); evaluating a colouring is then cheap.
 */

import {
  EDGE_A, EDGE_B, EDGE_COUNT, PIP_COL, PIP_COUNT, PIP_ROW, components, pipIndex,
} from './forest.js';
import { areSimilar, palette } from './palette.js';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/** Cost of each pair of touching trees with similar colours. */
export const CONFLICT_WEIGHT = 100;

/** Tolerance, in pips, for each colour's area around an equal share. */
export const AREA_SD = 12;

/**
 * Closeness of two pips at distance d (in lattice units, where adjacent rows
 * are 1 apart) is exp(−(d / SPREAD_RADIUS)²). Two trees' closeness is the
 * mean over all their pip pairs.
 */
export const SPREAD_RADIUS = 12;

/**
 * The mean above dilutes two trees that nearly touch, so closeness also adds
 * NEAR_WEIGHT · exp(−(gap / NEAR_RADIUS)²), where gap is the distance between
 * the two trees' nearest pips.
 */
export const NEAR_RADIUS = 8;
export const NEAR_WEIGHT = 1;

/** Cost per unit of closeness between trees of identical / similar colours. */
export const SAME_SPREAD_WEIGHT = 10;
export const SIMILAR_SPREAD_WEIGHT = 4;

/**
 * Tolerance, in lattice units, for the distance between each colour's
 * area-weighted centroid and the page's. Each colour pays (distance / CENTER_SD)².
 */
export const CENTER_SD = 4;

/** Search: individuals per generation, elite copied unchanged, tournament size. */
export const POPULATION = 50;
export const ELITE = 2;
export const TOURNAMENT = 3;

/** Every child gets 1 + (0..MAX_EXTRA_MUTATIONS) mutations. */
export const MAX_EXTRA_MUTATIONS = 0;

/** Relative probabilities of each mutation. */
export const RECOLOR_WEIGHT = 0.5;
export const SWAP_WEIGHT = 0.5;

/** Length of the search: a few seconds, so there is no time limit. */
export const GENERATIONS = 50000;

// ---------------------------------------------------------------------------
// Precomputation
// ---------------------------------------------------------------------------

/** Palette IDs in palette order. A colouring stores indices into this. */
export const COLOR_IDS = Object.freeze(Object.keys(palette));
const COLOR_COUNT = COLOR_IDS.length;

/** similar[a * COLOR_COUNT + b] is 1 iff colours a and b are similar (or equal). */
const similar = new Uint8Array(COLOR_COUNT * COLOR_COUNT);
for (let a = 0; a < COLOR_COUNT; a += 1) {
  for (let b = 0; b < COLOR_COUNT; b += 1) {
    similar[a * COLOR_COUNT + b] = areSimilar(COLOR_IDS[a], COLOR_IDS[b]) ? 1 : 0;
  }
}

/**
 * Everything about a layout the colouring cost needs. Only trees of two or
 * more pips are coloured (isolated pips draw nothing); they are numbered
 * 0..treeCount-1 in forEachPip order of their first pip.
 *
 * @returns {{treeCount: number, treeOfPip: Int32Array, areas: Int32Array,
 *   totalArea: number, contactA: Int32Array, contactB: Int32Array,
 *   closeness: Float64Array, centroidRow: Float64Array,
 *   centroidCol: Float64Array, pageRow: number, pageCol: number}}
 *   contactA/B list each touching pair once; closeness is
 *   treeCount × treeCount; centroidRow/Col hold each tree's pip centroid and
 *   pageRow/Col the centroid of all coloured pips.
 */
export function prepareColoring(forest) {
  const { count, treeOf, sizes } = components(forest);
  const treeOfComponent = new Int32Array(count).fill(-1);
  let treeCount = 0;
  for (let p = 0; p < PIP_COUNT; p += 1) {
    const c = treeOf[p];
    if (sizes[c] >= 2 && treeOfComponent[c] < 0) {
      treeOfComponent[c] = treeCount;
      treeCount += 1;
    }
  }
  const treeOfPip = Int32Array.from(treeOf, (c) => treeOfComponent[c]);

  const areas = new Int32Array(treeCount);
  const pipsOf = Array.from({ length: treeCount }, () => []);
  for (let p = 0; p < PIP_COUNT; p += 1) {
    if (treeOfPip[p] >= 0) {
      areas[treeOfPip[p]] += 1;
      pipsOf[treeOfPip[p]].push(p);
    }
  }
  const totalArea = areas.reduce((sum, a) => sum + a, 0);

  const centroidRow = new Float64Array(treeCount);
  const centroidCol = new Float64Array(treeCount);
  let pageRow = 0;
  let pageCol = 0;
  for (let t = 0; t < treeCount; t += 1) {
    for (const p of pipsOf[t]) {
      centroidRow[t] += PIP_ROW[p];
      centroidCol[t] += PIP_COL[p];
    }
    pageRow += centroidRow[t];
    pageCol += centroidCol[t];
    centroidRow[t] /= areas[t];
    centroidCol[t] /= areas[t];
  }
  pageRow /= totalArea;
  pageCol /= totalArea;

  const touching = new Set();
  for (let e = 0; e < EDGE_COUNT; e += 1) {
    const i = treeOfPip[EDGE_A[e]];
    const j = treeOfPip[EDGE_B[e]];
    if (!forest[e] && i >= 0 && j >= 0 && i !== j) {
      touching.add(Math.min(i, j) * treeCount + Math.max(i, j));
    }
  }
  const pairs = [...touching].sort((x, y) => x - y);
  const contactA = Int32Array.from(pairs, (k) => Math.floor(k / treeCount));
  const contactB = Int32Array.from(pairs, (k) => k % treeCount);

  const closeness = new Float64Array(treeCount * treeCount);
  const r2 = SPREAD_RADIUS ** 2;
  const near2 = NEAR_RADIUS ** 2;
  for (let i = 0; i < treeCount; i += 1) {
    for (let j = i + 1; j < treeCount; j += 1) {
      let sum = 0;
      let gap2 = Infinity;
      for (const p of pipsOf[i]) {
        for (const q of pipsOf[j]) {
          const d2 = (PIP_ROW[p] - PIP_ROW[q]) ** 2 + (PIP_COL[p] - PIP_COL[q]) ** 2;
          sum += Math.exp(-d2 / r2);
          if (d2 < gap2) gap2 = d2;
        }
      }
      const value = sum / (areas[i] * areas[j]) + NEAR_WEIGHT * Math.exp(-gap2 / near2);
      closeness[i * treeCount + j] = value;
      closeness[j * treeCount + i] = value;
    }
  }

  return {
    treeCount, treeOfPip, areas, totalArea, contactA, contactB, closeness,
    centroidRow, centroidCol, pageRow, pageCol,
  };
}

// ---------------------------------------------------------------------------
// Evaluation
// ---------------------------------------------------------------------------

/**
 * @param {ReturnType<typeof prepareColoring>} prep
 * @param {Uint8Array} colors Palette index (into COLOR_IDS) per tree.
 * @returns {{cost: number, stats: {conflicts: number, balance: number,
 *   spread: number, centering: number, areaByColor: Int32Array,
 *   treesByColor: Int32Array}}}
 */
export function evaluateColoring(prep, colors) {
  const {
    treeCount, areas, totalArea, contactA, contactB, closeness,
    centroidRow, centroidCol, pageRow, pageCol,
  } = prep;

  let conflicts = 0;
  for (let k = 0; k < contactA.length; k += 1) {
    conflicts += similar[colors[contactA[k]] * COLOR_COUNT + colors[contactB[k]]];
  }

  const areaByColor = new Int32Array(COLOR_COUNT);
  const treesByColor = new Int32Array(COLOR_COUNT);
  const rowSum = new Float64Array(COLOR_COUNT);
  const colSum = new Float64Array(COLOR_COUNT);
  for (let t = 0; t < treeCount; t += 1) {
    const c = colors[t];
    areaByColor[c] += areas[t];
    treesByColor[c] += 1;
    rowSum[c] += centroidRow[t] * areas[t];
    colSum[c] += centroidCol[t] * areas[t];
  }
  const share = totalArea / COLOR_COUNT;
  let balance = 0;
  let centering = 0;
  for (let c = 0; c < COLOR_COUNT; c += 1) {
    balance += ((areaByColor[c] - share) / AREA_SD) ** 2;
    if (areaByColor[c] > 0) {
      centering += ((rowSum[c] / areaByColor[c] - pageRow) ** 2
        + (colSum[c] / areaByColor[c] - pageCol) ** 2) / CENTER_SD ** 2;
    }
  }

  let spread = 0;
  for (let i = 0; i < treeCount; i += 1) {
    const ci = colors[i];
    for (let j = i + 1; j < treeCount; j += 1) {
      const cj = colors[j];
      if (ci === cj) spread += SAME_SPREAD_WEIGHT * closeness[i * treeCount + j];
      else if (similar[ci * COLOR_COUNT + cj]) {
        spread += SIMILAR_SPREAD_WEIGHT * closeness[i * treeCount + j];
      }
    }
  }

  return {
    cost: CONFLICT_WEIGHT * conflicts + balance + spread + centering,
    stats: {
      conflicts, balance, spread, centering, areaByColor, treesByColor,
    },
  };
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------

/** A random tree gets a different random colour. */
function mutateRecolor(colors, rng) {
  const t = rng.int(colors.length);
  colors[t] = (colors[t] + 1 + rng.int(COLOR_COUNT - 1)) % COLOR_COUNT;
}

/** Two random trees exchange colours. */
function mutateSwap(colors, rng) {
  const a = rng.int(colors.length);
  const b = rng.int(colors.length);
  [colors[a], colors[b]] = [colors[b], colors[a]];
}

function mutate(colors, rng) {
  if (rng.next() * (RECOLOR_WEIGHT + SWAP_WEIGHT) < RECOLOR_WEIGHT) mutateRecolor(colors, rng);
  else mutateSwap(colors, rng);
}

const byCost = (x, y) => x.cost - y.cost;

/**
 * Evolves a colouring for a prepared layout. Same scheme as evolution.js
 * (tournament selection, elitism, mutation), without crossover.
 *
 * @param {object} options
 * @param {ReturnType<typeof prepareColoring>} options.prep
 * @param {ReturnType<import('./random.js').createRng>} options.rng
 * @param {number} [options.generations] Defaults to GENERATIONS.
 * @param {(progress: {generation: number, best: object, meanCost: number}) => void}
 *   [options.onGeneration] Called once per generation, starting with the random generation 0.
 * @returns {{best: {colors: Uint8Array, cost: number, stats: object}, generation: number}}
 */
export function evolveColoring({
  prep, rng, generations = GENERATIONS, onGeneration = () => {},
}) {
  const individual = (colors) => ({ colors, ...evaluateColoring(prep, colors) });
  let population = Array.from({ length: POPULATION }, () => individual(
    Uint8Array.from({ length: prep.treeCount }, () => rng.int(COLOR_COUNT)),
  )).sort(byCost);

  const select = () => {
    let best = rng.int(POPULATION);
    for (let i = 1; i < TOURNAMENT; i += 1) best = Math.min(best, rng.int(POPULATION));
    return population[best];
  };

  for (let generation = 0; ; generation += 1) {
    const meanCost = population.reduce((sum, ind) => sum + ind.cost, 0) / POPULATION;
    onGeneration({ generation, best: population[0], meanCost });
    if (generation >= generations) return { best: population[0], generation };

    const next = population.slice(0, ELITE);
    while (next.length < POPULATION) {
      const child = select().colors.slice();
      const mutations = 1 + rng.int(MAX_EXTRA_MUTATIONS + 1);
      for (let i = 0; i < mutations; i += 1) mutate(child, rng);
      next.push(individual(child));
    }
    population = next.sort(byCost);
  }
}

// ---------------------------------------------------------------------------
// Output helpers
// ---------------------------------------------------------------------------

/**
 * @returns {(row: number, col: number) => {id: string, hex: string}} The
 *   colour of the tree containing pip (row, col). Throws for a pip that is
 *   not in a coloured tree.
 */
export function colorLookup(prep, colors) {
  return (row, col) => {
    const p = pipIndex(row, col);
    const t = p >= 0 ? prep.treeOfPip[p] : -1;
    if (t < 0) throw new Error(`Pip (${row}, ${col}) is not in a coloured tree`);
    const id = COLOR_IDS[colors[t]];
    return { id, hex: palette[id] };
  };
}

/** @returns {object} A plain, readable summary of a colouring for logs and run.json. */
export function describeColoring({ colors, cost, stats }) {
  return {
    cost,
    conflicts: stats.conflicts,
    balance: stats.balance,
    spread: stats.spread,
    centering: stats.centering,
    byColor: Object.fromEntries(COLOR_IDS.map((id, c) => [id, {
      trees: stats.treesByColor[c], area: stats.areaByColor[c],
    }])),
    colors: Array.from(colors, (c) => COLOR_IDS[c]),
  };
}
