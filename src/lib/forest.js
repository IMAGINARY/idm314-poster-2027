/**
 * Forests: the genome the evolutionary search works on.
 *
 * A forest is a Uint8Array with one 0/1 slot per possible link (EDGES). The
 * operators here (random initialisation, mutations, crossover) only ever
 * produce forests that are acyclic and have no pip of degree 4, so those rules
 * hold by construction and need not be scored. Isolated pips can occur and are
 * left to the fitness function.
 *
 * Pips are addressed by index 0..PIP_COUNT-1 (forEachPip order) for speed;
 * toLinkMatrix converts to the link matrix of trees.js for rendering.
 */

import { COLUMNS, forEachPip } from './grid.js';
import {
  createLinkMatrix, findGraphs, linkSlot, setLink,
} from './trees.js';

/** No pip may have more links than this. */
export const MAX_DEGREE = 3;

// ---------------------------------------------------------------------------
// Pip and edge tables
// ---------------------------------------------------------------------------

const rows = [];
const cols = [];
const indexByKey = new Map();
forEachPip((row, col) => {
  indexByKey.set(row * COLUMNS + col, rows.length);
  rows.push(row);
  cols.push(col);
});

export const PIP_COUNT = rows.length;
export const PIP_ROW = Int32Array.from(rows);
export const PIP_COL = Int32Array.from(cols);

/** @returns {number} Index of pip (row, col), or -1 if there is no pip there. */
export function pipIndex(row, col) {
  return indexByKey.get(row * COLUMNS + col) ?? -1;
}

const edgeA = [];
const edgeB = [];
const edgeDir = [];
const incident = Array.from({ length: PIP_COUNT }, () => []);
for (let p = 0; p < PIP_COUNT; p += 1) {
  for (const [dir, dc] of [['SW', -1], ['SE', 1]]) {
    if (linkSlot(PIP_ROW[p], PIP_COL[p], dir) !== null) {
      const q = indexByKey.get((PIP_ROW[p] + 1) * COLUMNS + PIP_COL[p] + dc);
      incident[p].push(edgeA.length);
      incident[q].push(edgeA.length);
      edgeA.push(p);
      edgeB.push(q);
      edgeDir.push(dir);
    }
  }
}

/** Number of possible links, i.e. the length of a forest array. */
export const EDGE_COUNT = edgeA.length;
/** Endpoints of each edge: the upper pip and the lower pip. */
export const EDGE_A = Int32Array.from(edgeA);
export const EDGE_B = Int32Array.from(edgeB);
/** Edge indices touching each pip (2 to 4 of them). */
export const INCIDENT = incident.map((list) => Int32Array.from(list));

/** @returns {Uint8Array} A forest with no links. */
export function createForest() {
  return new Uint8Array(EDGE_COUNT);
}

/** @returns {number} Number of links at pip p. */
export function degree(forest, p) {
  let d = 0;
  for (const e of INCIDENT[p]) d += forest[e];
  return d;
}

function otherEnd(e, p) {
  return EDGE_A[e] === p ? EDGE_B[e] : EDGE_A[e];
}

/** Whether edge e is absent and adding it keeps both ends within MAX_DEGREE. */
function canAdd(forest, e) {
  return forest[e] === 0
    && degree(forest, EDGE_A[e]) < MAX_DEGREE
    && degree(forest, EDGE_B[e]) < MAX_DEGREE;
}

// ---------------------------------------------------------------------------
// Component queries
// ---------------------------------------------------------------------------

function createUnionFind(n) {
  const parent = Int32Array.from({ length: n }, (_, i) => i);
  const size = new Int32Array(n).fill(1);
  const find = (x) => {
    let r = x;
    while (parent[r] !== r) {
      parent[r] = parent[parent[r]];
      r = parent[r];
    }
    return r;
  };
  const union = (x, y) => {
    let rx = find(x);
    let ry = find(y);
    if (rx === ry) return rx;
    if (size[rx] < size[ry]) [rx, ry] = [ry, rx];
    parent[ry] = rx;
    size[rx] += size[ry];
    return rx;
  };
  return { find, union, size };
}

/**
 * Connected components (trees, including single isolated pips).
 *
 * @returns {{count: number, treeOf: Int32Array, sizes: Int32Array, degree3: Int32Array}}
 *   treeOf maps pip index to tree index; sizes and degree3 (number of pips
 *   with exactly three links) are per tree.
 */
export function components(forest) {
  const uf = createUnionFind(PIP_COUNT);
  for (let e = 0; e < EDGE_COUNT; e += 1) {
    if (forest[e]) uf.union(EDGE_A[e], EDGE_B[e]);
  }
  const labelOfRoot = new Int32Array(PIP_COUNT).fill(-1);
  const treeOf = new Int32Array(PIP_COUNT);
  let count = 0;
  for (let p = 0; p < PIP_COUNT; p += 1) {
    const root = uf.find(p);
    if (labelOfRoot[root] < 0) {
      labelOfRoot[root] = count;
      count += 1;
    }
    treeOf[p] = labelOfRoot[root];
  }
  const sizes = new Int32Array(count);
  const degree3 = new Int32Array(count);
  for (let p = 0; p < PIP_COUNT; p += 1) {
    sizes[treeOf[p]] += 1;
    if (degree(forest, p) === 3) degree3[treeOf[p]] += 1;
  }
  return {
    count, treeOf, sizes, degree3,
  };
}

// Scratch space for collectTree: a pip is visited iff visitMark[p] === visitStamp.
const visitMark = new Int32Array(PIP_COUNT);
let visitStamp = 0;

/**
 * The pips of the tree containing `start`, found by walking links. Afterwards
 * isInLastTree(p) tells whether p belongs to it (until the next call).
 */
function collectTree(forest, start) {
  visitStamp += 1;
  const pips = [start];
  visitMark[start] = visitStamp;
  for (let i = 0; i < pips.length; i += 1) {
    for (const e of INCIDENT[pips[i]]) {
      if (forest[e]) {
        const q = otherEnd(e, pips[i]);
        if (visitMark[q] !== visitStamp) {
          visitMark[q] = visitStamp;
          pips.push(q);
        }
      }
    }
  }
  return pips;
}

const isInLastTree = (p) => visitMark[p] === visitStamp;

/** @returns {number} A random edge index with forest[e] === value, or -1 if none found. */
function randomEdgeWithValue(forest, value, rng) {
  // Rejection sampling: links are roughly half the slots, so this is quick.
  for (let tries = 0; tries < 64; tries += 1) {
    const e = rng.int(EDGE_COUNT);
    if (forest[e] === value) return e;
  }
  const all = [];
  for (let e = 0; e < EDGE_COUNT; e += 1) if (forest[e] === value) all.push(e);
  return all.length > 0 ? rng.pick(all) : -1;
}

// ---------------------------------------------------------------------------
// Initialisation and repair
// ---------------------------------------------------------------------------

/**
 * Links each tree smaller than minSize to a neighbouring tree, through random
 * valid edges, where possible. Modifies and returns `forest`.
 */
export function absorbSmallTrees(forest, rng, minSize) {
  const uf = createUnionFind(PIP_COUNT);
  for (let e = 0; e < EDGE_COUNT; e += 1) {
    if (forest[e]) uf.union(EDGE_A[e], EDGE_B[e]);
  }
  const isSmall = (p) => uf.size[uf.find(p)] < minSize;
  const candidates = [];
  for (let e = 0; e < EDGE_COUNT; e += 1) {
    if (!forest[e] && (isSmall(EDGE_A[e]) || isSmall(EDGE_B[e]))) candidates.push(e);
  }
  rng.shuffle(candidates);
  for (const e of candidates) {
    const a = EDGE_A[e];
    const b = EDGE_B[e];
    if (uf.find(a) !== uf.find(b) && (isSmall(a) || isSmall(b)) && canAdd(forest, e)) {
      forest[e] = 1;
      uf.union(a, b);
    }
  }
  return forest;
}

/**
 * A random forest grown from `seedCount` random pips: repeatedly link a random
 * frontier pip (degree < MAX_DEGREE) to an unclaimed neighbour. Pips left
 * unreachable start new trees; leftover single pips are attached where possible.
 */
export function randomForest(rng, seedCount) {
  const forest = createForest();
  const claimed = new Uint8Array(PIP_COUNT);
  const frontier = [];
  const claim = (p) => {
    claimed[p] = 1;
    for (const e of INCIDENT[p]) if (!claimed[otherEnd(e, p)]) frontier.push(e);
  };

  const order = rng.shuffle(Array.from({ length: PIP_COUNT }, (_, i) => i));
  for (let i = 0; i < Math.min(seedCount, PIP_COUNT); i += 1) claim(order[i]);

  let unclaimed = PIP_COUNT - Math.min(seedCount, PIP_COUNT);
  let nextSeed = seedCount;
  while (unclaimed > 0) {
    if (frontier.length === 0) {
      while (claimed[order[nextSeed]]) nextSeed += 1;
      claim(order[nextSeed]);
      unclaimed -= 1;
    } else {
      const k = rng.int(frontier.length);
      const e = frontier[k];
      frontier[k] = frontier[frontier.length - 1];
      frontier.pop();
      const [from, to] = claimed[EDGE_A[e]] ? [EDGE_A[e], EDGE_B[e]] : [EDGE_B[e], EDGE_A[e]];
      if (!claimed[to] && degree(forest, from) < MAX_DEGREE) {
        forest[e] = 1;
        claim(to);
        unclaimed -= 1;
      }
    }
  }
  return absorbSmallTrees(forest, rng, 2);
}

// ---------------------------------------------------------------------------
// Mutations (each modifies `forest` in place and keeps it a valid forest)
// ---------------------------------------------------------------------------

/**
 * Cuts a random link, then reconnects one of the two parts through a random
 * valid edge to anything outside it: its old tree elsewhere (a reshape) or a
 * neighbouring tree (a size transfer). If no such edge exists it stays cut.
 */
export function mutateMoveBranch(forest, rng) {
  const cut = randomEdgeWithValue(forest, 1, rng);
  if (cut < 0) return;
  forest[cut] = 0;
  const part = collectTree(forest, rng.chance(0.5) ? EDGE_A[cut] : EDGE_B[cut]);
  const candidates = [];
  for (const p of part) {
    for (const e of INCIDENT[p]) {
      if (e !== cut && !isInLastTree(otherEnd(e, p)) && canAdd(forest, e)) candidates.push(e);
    }
  }
  if (candidates.length > 0) forest[rng.pick(candidates)] = 1;
}

/** Links two different neighbouring trees through a random valid edge. */
export function mutateMerge(forest, rng) {
  for (let tries = 0; tries < 16; tries += 1) {
    const e = randomEdgeWithValue(forest, 0, rng);
    if (e < 0) return;
    if (canAdd(forest, e)) {
      collectTree(forest, EDGE_A[e]);
      if (!isInLastTree(EDGE_B[e])) {
        forest[e] = 1;
        return;
      }
    }
  }
}

/** Removes a random link, splitting a tree in two. */
export function mutateSplit(forest, rng) {
  const e = randomEdgeWithValue(forest, 1, rng);
  if (e >= 0) forest[e] = 0;
}

// ---------------------------------------------------------------------------
// Crossover
// ---------------------------------------------------------------------------

/**
 * Tree-level crossover. The child keeps parent `a`'s whole trees on one side
 * of a line at a random angle, placed so that 30–70% of a's trees are kept.
 * The remaining pips take parent `b`'s links among themselves. Fragments
 * smaller than minFragment along the seam are then attached to neighbours.
 *
 * @returns {Uint8Array} A new forest.
 */
export function crossover(a, b, rng, minFragment) {
  const { count, treeOf, sizes } = components(a);
  const angle = rng.range(0, 2 * Math.PI);
  const ux = Math.cos(angle);
  const uy = Math.sin(angle);
  const projection = new Float64Array(count);
  for (let p = 0; p < PIP_COUNT; p += 1) {
    projection[treeOf[p]] += (PIP_COL[p] * ux + PIP_ROW[p] * uy) / sizes[treeOf[p]];
  }
  const sorted = Float64Array.from(projection).sort();
  const threshold = sorted[Math.floor(rng.range(0.3, 0.7) * count)];
  const fromA = (p) => projection[treeOf[p]] < threshold;

  const child = createForest();
  for (let e = 0; e < EDGE_COUNT; e += 1) {
    const inA = fromA(EDGE_A[e]);
    // A link of a lies within one tree, so both ends agree on fromA.
    if (inA && a[e]) child[e] = 1;
    else if (!inA && !fromA(EDGE_B[e]) && b[e]) child[e] = 1;
  }
  return absorbSmallTrees(child, rng, minFragment);
}

// ---------------------------------------------------------------------------
// Conversion and validation
// ---------------------------------------------------------------------------

/** @returns {string} The forest as a string of EDGE_COUNT '0'/'1' characters, for run.json. */
export function serializeForest(forest) {
  return Array.from(forest).join('');
}

/**
 * Inverse of serializeForest. Throws if the string does not fit the current
 * grid (e.g. it was saved before the grid configuration changed).
 *
 * @returns {Uint8Array}
 */
export function parseForest(text) {
  if (typeof text !== 'string' || text.length !== EDGE_COUNT || /[^01]/.test(text)) {
    throw new Error(`A saved forest must be ${EDGE_COUNT} characters of 0 and 1 `
      + `(got ${typeof text === 'string' ? `${text.length} characters` : typeof text}); `
      + 'was it saved with a different grid?');
  }
  return Uint8Array.from(text, (ch) => (ch === '1' ? 1 : 0));
}

/** @returns {Uint8Array[]} The forest as a link matrix (see trees.js). */
export function toLinkMatrix(forest) {
  const links = createLinkMatrix();
  for (let e = 0; e < EDGE_COUNT; e += 1) {
    if (forest[e]) setLink(links, PIP_ROW[EDGE_A[e]], PIP_COL[EDGE_A[e]], edgeDir[e]);
  }
  return links;
}

/**
 * Checks the rules independently of the operators above, through the link
 * matrix and findGraphs.
 *
 * @returns {{ok: boolean, trees: number, notTrees: number, isolated: number, maxDegree: number}}
 */
export function validate(forest) {
  const graphs = findGraphs(toLinkMatrix(forest));
  const degrees = new Map();
  const bump = (r, c) => degrees.set(r * COLUMNS + c, (degrees.get(r * COLUMNS + c) ?? 0) + 1);
  let notTrees = 0;
  for (const { pips, segments } of graphs) {
    if (segments.length !== pips.length - 1) notTrees += 1;
    for (const [r1, c1, r2, c2] of segments) {
      bump(r1, c1);
      bump(r2, c2);
    }
  }
  const isolated = graphs.filter((g) => g.pips.length === 1).length;
  const maxDegree = Math.max(0, ...degrees.values());
  return {
    ok: notTrees === 0 && isolated === 0 && maxDegree <= MAX_DEGREE,
    trees: graphs.length - isolated,
    notTrees,
    isolated,
    maxDegree,
  };
}
