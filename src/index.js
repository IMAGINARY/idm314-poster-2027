/**
 * Evolves a poster layout with the genetic algorithm, colours its trees with a
 * second, smaller search, and writes a run folder:
 *
 *   out/<timestamp>/s1-gen-NNNNN.svg   best layout at generations 0, 1, 2, 5, 10, 25,
 *                                      50, 75, 100, 250, … and the last one (uncoloured)
 *   out/<timestamp>/s2-color-NNNNN.svg best colouring at the same generations of its search
 *   out/<timestamp>/final.svg          the coloured result (also copied to out/poster.svg)
 *   out/<timestamp>/log-s1-gen.csv     one line of layout stats per generation
 *   out/<timestamp>/log-s2-color.csv   one line of colouring stats per generation
 *   out/<timestamp>/run.json           seed, configuration, the layout and the colouring
 *
 * The "s1"/"s2" (step) prefixes keep the files in run order when sorted by name.
 *
 * With --layout, the layout is read from an earlier run folder's run.json
 * instead of evolved, and only the colouring runs. The colouring uses its own
 * random stream from the seed, so the same seed gives the same colours for the
 * same layout either way.
 *
 * Usage: node src/index.js [--seed N] [--generations N] [--seconds N]
 *        node src/index.js --layout out/<run> [--seed N]
 */

import {
  copyFile, mkdir, readFile, writeFile,
} from 'node:fs/promises';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import * as coloring from './lib/coloring.js';
import * as evolution from './lib/evolution.js';
import * as fitness from './lib/fitness.js';
import {
  parseForest, serializeForest, toLinkMatrix, validate,
} from './lib/forest.js';
import { renderSvg } from './lib/poster.js';
import { createRng, randomSeed } from './lib/random.js';

const { values: args } = parseArgs({
  options: {
    seed: { type: 'string' },
    generations: { type: 'string' },
    seconds: { type: 'string' },
    layout: { type: 'string' },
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

/**
 * Snapshot generations: 0, 1, 2, 5, then 1, 2.5, 5 and 7.5 × each power of ten
 * (10, 25, 50, 75, 100, 250, …), dense early on, where most of the change happens.
 */
function isSnapshotGeneration(g) {
  if (g < 10) return [0, 1, 2, 5].includes(g);
  return ['1', '25', '5', '75'].includes(String(g).replace(/0+$/, ''));
}

/** Exported upper-case constants of a module, for the run record. */
const constantsOf = (module) => Object.fromEntries(
  Object.entries(module).filter(([k, v]) => /^[A-Z0-9_]+$/.test(k) && typeof v === 'number'),
);

const fmt = (n, digits = 1) => n.toFixed(digits);
const describe = ({ cost, stats: s }) => `cost ${fmt(cost)} | ${s.trees} trees, `
  + `size ${s.minSize}–${s.maxSize} (mean ${fmt(s.meanSize)}, sd ${fmt(s.sizeSd)}), `
  + `deg-3 ratio ${fmt(s.degree3Ratio, 3)}, isolated ${s.isolated}`;
const describeColors = ({ cost, stats: s }) => `cost ${fmt(cost)} | conflicts ${s.conflicts}, `
  + `balance ${fmt(s.balance)}, spread ${fmt(s.spread)}, centering ${fmt(s.centering)}`;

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

/** Reads the layout saved in an earlier run folder. Exits with a message if there is none. */
async function readLayout(dir) {
  const file = resolve(dir, 'run.json');
  const run = JSON.parse(await readFile(file, 'utf8'));
  if (typeof run.layout?.forest !== 'string') {
    console.error(`${file} has no saved layout (runs from before colouring existed `
      + 'did not save one), so it cannot be recoloured.');
    process.exit(1);
  }
  const forest = parseForest(run.layout.forest);
  const validation = validate(forest);
  if (!validation.ok) {
    console.error(`The layout in ${file} is not a valid forest: ${JSON.stringify(validation)}`);
    process.exit(1);
  }
  return forest;
}

// Read the layout first, so a bad --layout fails before a run folder is made.
const layoutFrom = args.layout !== undefined ? resolve(args.layout) : null;
const savedForest = layoutFrom !== null ? await readLayout(layoutFrom) : null;

const outDir = new URL('../out/', import.meta.url);
const runDir = await createRunDir(outDir, timestamp());
console.log(`seed ${seed}, writing to ${fileURLToPath(runDir)}`);

const snapshotName = (prefix, g) => `${prefix}-${String(g).padStart(5, '0')}.svg`;
const pendingWrites = [];

// ---------------------------------------------------------------------------
// Layout: evolved, or read from an earlier run
// ---------------------------------------------------------------------------

let forest;
let layoutRecord;
if (savedForest !== null) {
  forest = savedForest;
  const { cost, stats } = fitness.evaluate(forest);
  console.log(`layout from ${layoutFrom}: ${describe({ cost, stats })}`);
  layoutRecord = { layoutFrom, final: { cost, stats, validation: validate(forest) } };
} else {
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
        pendingWrites.push(writeFile(new URL(snapshotName('s1-gen', generation), runDir),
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
  pendingWrites.push(writeFile(new URL('log-s1-gen.csv', runDir), `${log.join('\n')}\n`));
  // The time limit stops runs at arbitrary generations: always keep the last one.
  if (!isSnapshotGeneration(generation)) {
    pendingWrites.push(writeFile(new URL(snapshotName('s1-gen', generation), runDir),
      renderSvg(toLinkMatrix(best.forest))));
  }

  forest = best.forest;
  layoutRecord = {
    maxGenerations,
    maxSeconds,
    generations: generation,
    elapsedMs: Math.round(elapsedMs),
    final: { cost: best.cost, stats: best.stats, validation },
  };
}

// ---------------------------------------------------------------------------
// Colouring
// ---------------------------------------------------------------------------

const links = toLinkMatrix(forest);
const prep = coloring.prepareColoring(forest);
const colorLog = ['generation,best_cost,mean_cost,conflicts,balance,spread,centering'];
const colorStart = performance.now();
const { best: colored } = coloring.evolveColoring({
  prep,
  rng: createRng(seed),
  onGeneration({ generation, best, meanCost }) {
    const s = best.stats;
    colorLog.push([generation, fmt(best.cost, 3), fmt(meanCost, 3), s.conflicts,
      fmt(s.balance, 3), fmt(s.spread, 3), fmt(s.centering, 3)].join(','));
    if (isSnapshotGeneration(generation)) {
      pendingWrites.push(writeFile(new URL(snapshotName('s2-color', generation), runDir),
        renderSvg(links, coloring.colorLookup(prep, best.colors))));
    }
  },
});
const colorSummary = coloring.describeColoring(colored);
console.log(`colouring: ${prep.treeCount} trees, `
  + `${fmt((performance.now() - colorStart) / 1000)}s  ${describeColors(colored)}`);
console.log(`  area by colour (target ${fmt(prep.totalArea / coloring.COLOR_IDS.length)}): `
  + Object.entries(colorSummary.byColor).map(([id, { trees, area }]) => `${id} ${area}/${trees}`)
    .join(', '));
if (colored.stats.conflicts > 0) {
  console.warn(`WARNING: ${colored.stats.conflicts} pair(s) of touching trees have similar `
    + 'colours. Try another --seed or raise coloring GENERATIONS.');
}

// ---------------------------------------------------------------------------
// Output
// ---------------------------------------------------------------------------

const finalFile = new URL('final.svg', runDir);
await Promise.all(pendingWrites);
await writeFile(finalFile, renderSvg(links, coloring.colorLookup(prep, colored.colors)));
await writeFile(new URL('log-s2-color.csv', runDir), `${colorLog.join('\n')}\n`);
await writeFile(new URL('run.json', runDir), `${JSON.stringify({
  seed,
  ...layoutRecord,
  config: {
    fitness: constantsOf(fitness),
    evolution: constantsOf(evolution),
    coloring: constantsOf(coloring),
  },
  coloring: colorSummary,
  layout: { forest: serializeForest(forest) },
}, null, 2)}\n`);
await copyFile(finalFile, new URL('poster.svg', outDir));
console.log(`wrote ${fileURLToPath(runDir)} and out/poster.svg`);
