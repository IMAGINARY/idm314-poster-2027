/**
 * Trees: links between pips, stored in a link matrix, and the graphs they form.
 * See grid.js for the pip coordinate system.
 *
 * Link matrix
 * -----------
 * Connections between pips live in a dense matrix `links[i][j]` (0 or 1),
 * with ROWS - 1 rows of LINKS_PER_ROW slots each. Row `i` holds every
 * possible link between pip rows `i` and `i + 1`; slot `j` is the one link
 * whose ends lie in columns `j` and `j + 1`. In 1-based pip notation the first
 * row reads: 1,1–2,1 · 1,1–2,2 · 1,2–2,2 · 1,2–2,3 · …
 *
 * From a pip (r, c): SE is links[r][c], SW is links[r][c-1],
 * NE is links[r-1][c], NW is links[r-1][c-1].
 */

import {
  COLUMNS, DIRECTIONS, ROWS, forEachPip, isLatticePoint, isPip,
} from './grid.js';

export const LINKS_PER_ROW = COLUMNS - 1;

/** @returns {Uint8Array[]} An all-zero link matrix, ROWS - 1 by LINKS_PER_ROW. */
export function createLinkMatrix() {
  return Array.from({ length: ROWS - 1 }, () => new Uint8Array(LINKS_PER_ROW));
}

/**
 * @param {string} dir One of the DIRECTIONS keys.
 * @returns {[number, number] | null} The [i, j] slot of the link from pip
 *   (row, col) in direction `dir`, or null if either end is not a pip.
 */
export function linkSlot(row, col, dir) {
  const d = DIRECTIONS[dir];
  if (!d) throw new Error(`Unknown direction: "${dir}"`);
  const row2 = row + d.dr;
  const col2 = col + d.dc;
  if (!isPip(row, col) || !isPip(row2, col2)) return null;
  return [Math.min(row, row2), Math.min(col, col2)];
}

/** @returns {boolean} Whether pip (row, col) is linked in direction `dir`. */
export function getLink(links, row, col, dir) {
  const slot = linkSlot(row, col, dir);
  return slot !== null && links[slot[0]][slot[1]] === 1;
}

/** Sets (or with value 0, clears) the link from pip (row, col) in direction `dir`. */
export function setLink(links, row, col, dir, value = 1) {
  const slot = linkSlot(row, col, dir);
  if (slot === null) {
    throw new Error(`No link possible from (${row}, ${col}) towards ${dir}`);
  }
  links[slot[0]][slot[1]] = value ? 1 : 0;
}

/** @returns {[[number, number], [number, number]]} The two lattice points joined by slot [i, j], upper one first. */
export function linkEndpoints(i, j) {
  return isLatticePoint(i, j) ? [[i, j], [i + 1, j + 1]] : [[i, j + 1], [i + 1, j]];
}

/** @returns {[number, number][]} Pips linked to pip (row, col). Its degree is the length. */
export function linkedNeighbours(links, row, col) {
  const result = [];
  for (const [dir, { dr, dc }] of Object.entries(DIRECTIONS)) {
    if (getLink(links, row, col, dir)) result.push([row + dr, col + dc]);
  }
  return result;
}

/** Throws unless `links` has the right shape and every set link joins two pips. */
function assertValidLinks(links) {
  if (links.length !== ROWS - 1 || links.some((r) => r.length !== LINKS_PER_ROW)) {
    throw new Error(`Link matrix must be ${ROWS - 1}×${LINKS_PER_ROW}`);
  }
  for (let i = 0; i < links.length; i += 1) {
    for (let j = 0; j < LINKS_PER_ROW; j += 1) {
      if (links[i][j]) {
        const [[r1, c1], [r2, c2]] = linkEndpoints(i, j);
        if (!isPip(r1, c1) || !isPip(r2, c2)) {
          throw new Error(`Link [${i}][${j}] (${r1}, ${c1})–(${r2}, ${c2}) touches a position without a pip`);
        }
      }
    }
  }
}

/**
 * Connected components of the pip graph defined by `links`. Pips without
 * links form single-pip components. A component is a tree iff
 * segments.length === pips.length - 1.
 *
 * @returns {{pips: [number, number][], segments: [number, number, number, number][]}[]}
 *   Segments are [row1, col1, row2, col2].
 */
export function findGraphs(links) {
  assertValidLinks(links);
  const key = (r, c) => r * COLUMNS + c;
  const visited = new Set();
  const graphs = [];
  forEachPip((startRow, startCol) => {
    if (visited.has(key(startRow, startCol))) return;
    const pips = [];
    const segments = [];
    const queue = [[startRow, startCol]];
    visited.add(key(startRow, startCol));
    while (queue.length > 0) {
      const [r, c] = queue.shift();
      pips.push([r, c]);
      for (const [r2, c2] of linkedNeighbours(links, r, c)) {
        // Record each segment once, from its lower-keyed end.
        if (key(r2, c2) > key(r, c)) segments.push([r, c, r2, c2]);
        if (!visited.has(key(r2, c2))) {
          visited.add(key(r2, c2));
          queue.push([r2, c2]);
        }
      }
    }
    graphs.push({ pips, segments });
  });
  return graphs;
}
