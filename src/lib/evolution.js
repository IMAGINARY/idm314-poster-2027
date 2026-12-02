/**
 * The genetic algorithm: a population of forests is improved generation by
 * generation through selection, crossover and mutation, guided only by the
 * cost from fitness.js.
 */

import {
  PIP_COUNT, crossover, mutateMerge, mutateMoveBranch, mutateSplit, randomForest,
} from './forest.js';
import { evaluate } from './fitness.js';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/** Individuals per generation, and how many of the best are copied unchanged. */
export const POPULATION = 100;
export const ELITE = 2;

/** Parents are the best of this many random individuals. */
export const TOURNAMENT = 3;

/** Probability that a child comes from crossover rather than copying one parent. */
export const CROSSOVER_RATE = 0.5;

/** Seam fragments smaller than this are attached to a neighbour after crossover. */
export const SEAM_MIN_FRAGMENT = 6;

/** Every child gets 1 + (0..MAX_EXTRA_MUTATIONS) mutations. */
export const MAX_EXTRA_MUTATIONS = 3;

/** Relative probabilities of each mutation. */
export const MOVE_BRANCH_WEIGHT = 0.6;
export const MERGE_WEIGHT = 0.2;
export const SPLIT_WEIGHT = 0.2;

/**
 * Initial forests grow from a random number of seed pips in this range, so
 * initial tree sizes vary widely (about 8 to 60 pips on average).
 */
export const MIN_INITIAL_TREES = Math.round(PIP_COUNT / 60);
export const MAX_INITIAL_TREES = Math.round(PIP_COUNT / 8);

/** The run stops at whichever limit is reached first. */
export const MAX_GENERATIONS = 3000;
export const MAX_SECONDS = 60;

// ---------------------------------------------------------------------------
// Algorithm
// ---------------------------------------------------------------------------

function individual(forest) {
  return { forest, ...evaluate(forest) };
}

function mutate(forest, rng) {
  const total = MOVE_BRANCH_WEIGHT + MERGE_WEIGHT + SPLIT_WEIGHT;
  const x = rng.next() * total;
  if (x < MOVE_BRANCH_WEIGHT) mutateMoveBranch(forest, rng);
  else if (x < MOVE_BRANCH_WEIGHT + MERGE_WEIGHT) mutateMerge(forest, rng);
  else mutateSplit(forest, rng);
}

const byCost = (x, y) => x.cost - y.cost;

/**
 * Runs the genetic algorithm.
 *
 * @param {object} options
 * @param {ReturnType<import('./random.js').createRng>} options.rng
 * @param {number} [options.maxGenerations] Defaults to MAX_GENERATIONS.
 * @param {number} [options.maxSeconds] Defaults to MAX_SECONDS.
 * @param {(progress: {generation: number, elapsedMs: number, best: object,
 *   meanCost: number}) => void} [options.onGeneration] Called once per
 *   generation, starting with the random generation 0.
 * @returns {{best: object, generation: number, elapsedMs: number}} best has
 *   forest, cost and stats. Given the same seed, the same generation is the
 *   same result; the time limit only decides where the run stops.
 */
export function evolve({
  rng, maxGenerations = MAX_GENERATIONS, maxSeconds = MAX_SECONDS, onGeneration = () => {},
}) {
  const start = performance.now();
  let population = Array.from({ length: POPULATION }, () => individual(
    randomForest(rng, MIN_INITIAL_TREES + rng.int(MAX_INITIAL_TREES - MIN_INITIAL_TREES + 1)),
  )).sort(byCost);

  // The population is sorted, so the lowest index drawn is the fittest.
  const select = () => {
    let best = rng.int(POPULATION);
    for (let i = 1; i < TOURNAMENT; i += 1) best = Math.min(best, rng.int(POPULATION));
    return population[best];
  };

  for (let generation = 0; ; generation += 1) {
    const elapsedMs = performance.now() - start;
    const meanCost = population.reduce((sum, ind) => sum + ind.cost, 0) / POPULATION;
    onGeneration({
      generation, elapsedMs, best: population[0], meanCost,
    });
    if (generation >= maxGenerations || elapsedMs >= maxSeconds * 1000) {
      return { best: population[0], generation, elapsedMs };
    }

    const next = population.slice(0, ELITE);
    while (next.length < POPULATION) {
      const parent = select();
      const child = rng.chance(CROSSOVER_RATE)
        ? crossover(parent.forest, select().forest, rng, SEAM_MIN_FRAGMENT)
        : parent.forest.slice();
      const mutations = 1 + rng.int(MAX_EXTRA_MUTATIONS + 1);
      for (let i = 0; i < mutations; i += 1) mutate(child, rng);
      next.push(individual(child));
    }
    population = next.sort(byCost);
  }
}
