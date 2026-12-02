/**
 * Evolves a poster layout with the genetic algorithm and writes a run folder:
 *
 *   out/<timestamp>/gen-NNNNN.svg  best individual at generations 0, 10, 100, …
 *   out/<timestamp>/final.svg      best individual at the end (also out/poster.svg)
 *   out/<timestamp>/log.csv        one line of stats per generation
 *   out/<timestamp>/run.json       seed, configuration and final result
 *
 * Usage: node src/index.js [--seed N] [--generations N] [--seconds N]
 */

import { copyFile, mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import * as evolution from './lib/evolution.js';
import * as fitness from './lib/fitness.js';
import { toLinkMatrix, validate } from './lib/forest.js';
import { renderSvg } from './lib/poster.js';
import { createRng, randomSeed } from './lib/random.js';

const { values: args } = parseArgs({
  options: {
    seed: { type: 'string' },
    generations: { type: 'string' },
    seconds: { type: 'string' },
  },
});
const seed = args.seed !== undefined ? Number(args.seed) >>> 0 : randomSeed();
const maxGenerations = args.generations !== undefined
  ? Number(args.generations) : evolution.MAX_GENERATIONS;
const maxSeconds = args.seconds !== undefined ? Number(args.seconds) : evolution.MAX_SECONDS;

/** Local time as e.g. 2026-12-02T18-45-03 (no colons: Finder and Windows dislike them). */
function timestamp(date = new Date()) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
    + `T${pad(date.getHours())}-${pad(date.getMinutes())}-${pad(date.getSeconds())}`;
}

/** Snapshots at generation 0 and every power of ten. */
const isSnapshotGeneration = (g) => g === 0 || /^10*$/.test(String(g));

/** Exported upper-case constants of a module, for the run record. */
const constantsOf = (module) => Object.fromEntries(
  Object.entries(module).filter(([k, v]) => /^[A-Z0-9_]+$/.test(k) && typeof v === 'number'),
);

const fmt = (n, digits = 1) => n.toFixed(digits);
const describe = ({ cost, stats: s }) => `cost ${fmt(cost)} | ${s.trees} trees, `
  + `size ${s.minSize}–${s.maxSize} (mean ${fmt(s.meanSize)}, sd ${fmt(s.sizeSd)}), `
  + `deg-3 ratio ${fmt(s.degree3Ratio, 3)}, isolated ${s.isolated}`;

/** Creates a new run folder, adding -2, -3, … if runs start in the same second. */
async function createRunDir(parent, name) {
  await mkdir(parent, { recursive: true });
  for (let n = 1; ; n += 1) {
    const dir = new URL(`${name}${n > 1 ? `-${n}` : ''}/`, parent);
    try {
      await mkdir(dir);
      return dir;
    } catch (error) {
      if (error.code !== 'EEXIST') throw error;
    }
  }
}

const outDir = new URL('../out/', import.meta.url);
const runDir = await createRunDir(outDir, timestamp());
console.log(`seed ${seed}, writing to ${fileURLToPath(runDir)}`);

const svgName = (g) => `gen-${String(g).padStart(5, '0')}.svg`;
const pendingWrites = [];
const log = ['generation,elapsed_ms,best_cost,mean_cost,trees,isolated,min_size,mean_size,'
  + 'max_size,size_sd,degree3_ratio'];

const result = evolution.evolve({
  rng: createRng(seed),
  maxGenerations,
  maxSeconds,
  onGeneration({
    generation, elapsedMs, best, meanCost,
  }) {
    const s = best.stats;
    log.push([generation, Math.round(elapsedMs), fmt(best.cost, 3), fmt(meanCost, 3), s.trees,
      s.isolated, s.minSize, fmt(s.meanSize, 2), s.maxSize, fmt(s.sizeSd, 2),
      fmt(s.degree3Ratio, 4)].join(','));
    if (isSnapshotGeneration(generation)) {
      pendingWrites.push(writeFile(new URL(svgName(generation), runDir),
        renderSvg(toLinkMatrix(best.forest))));
    }
    if (generation % 100 === 0) {
      console.log(`gen ${String(generation).padStart(5)} ${fmt(elapsedMs / 1000).padStart(5)}s  `
        + `${describe(best)} | mean cost ${fmt(meanCost)}`);
    }
  },
});

const { best, generation, elapsedMs } = result;
const validation = validate(best.forest);
console.log(`done: gen ${generation}, ${fmt(elapsedMs / 1000)}s  ${describe(best)}`);
console.log(`validation: ${JSON.stringify(validation)}`);

const finalFile = new URL('final.svg', runDir);
await Promise.all(pendingWrites);
await writeFile(finalFile, renderSvg(toLinkMatrix(best.forest)));
await writeFile(new URL('log.csv', runDir), `${log.join('\n')}\n`);
await writeFile(new URL('run.json', runDir), `${JSON.stringify({
  seed,
  maxGenerations,
  maxSeconds,
  generations: generation,
  elapsedMs: Math.round(elapsedMs),
  config: { fitness: constantsOf(fitness), evolution: constantsOf(evolution) },
  final: { cost: best.cost, stats: best.stats, validation },
}, null, 2)}\n`);
await copyFile(finalFile, new URL('poster.svg', outDir));
console.log(`wrote ${fileURLToPath(runDir)} and out/poster.svg`);
