/**
 * The base poster image as SVG: pips (white dots) on every grid intersection
 * over trees (thick strokes) along the diagonal grid lines, laid out on
 * an A3 page for further manual work in Illustrator. All lengths are in pt.
 */

import { COLUMNS, forEachPip } from './grid.js';
import { findGraphs } from './trees.js';

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

export const PT_PER_MM = 72 / 25.4;

/** A3 portrait. */
export const PAGE_WIDTH_MM = 297;
export const PAGE_HEIGHT_MM = 420;

/**
 * Left, right and top margin, measured to the outer edge of the tree strokes
 * (their round caps). The bottom margin is whatever is left over.
 */
export const MARGIN_MM = 15;

/** Pips: solid circles, no stroke. Diameter in pt. */
export const PIP_DIAMETER = 6;
export const PIP_COLOR = '#FFFFFF';

/** Trees: stroke width in pt, round caps and joins. */
export const TREE_STROKE_WIDTH = 12;
export const TREE_COLOR = '#000000';

// ---------------------------------------------------------------------------
// Layout
// ---------------------------------------------------------------------------

export const PAGE_WIDTH = PAGE_WIDTH_MM * PT_PER_MM;
export const PAGE_HEIGHT = PAGE_HEIGHT_MM * PT_PER_MM;
export const MARGIN = MARGIN_MM * PT_PER_MM;

/**
 * Distance in pt between adjacent pip rows, and between adjacent pip columns.
 * Pips along a stroke are SPACING·√2 apart.
 */
export const SPACING = (PAGE_WIDTH - 2 * MARGIN - TREE_STROKE_WIDTH) / (COLUMNS - 1);

/** Position of lattice point (0, 0), whether or not it holds a pip. */
const ORIGIN_X = MARGIN + TREE_STROKE_WIDTH / 2;
const ORIGIN_Y = MARGIN + TREE_STROKE_WIDTH / 2;

/** Center of pip (row, col) in pt from the top-left page corner. */
export function pipPosition(row, col) {
  return { x: ORIGIN_X + col * SPACING, y: ORIGIN_Y + row * SPACING };
}

// ---------------------------------------------------------------------------
// SVG output
// ---------------------------------------------------------------------------

const num = (n) => String(Math.round(n * 1000) / 1000);

/**
 * Renders the poster as an SVG document. The viewBox is in pt. SVG has no
 * layers, so the "trees" and "pips" layers are top-level groups, trees first
 * (bottom). Each connected component of links is its own group inside
 * "trees", carrying its stroke color. A named color is added to the group id
 * (e.g. "tree-12-green"), so it shows in Illustrator's Layers panel.
 *
 * @param {Uint8Array[]|number[][]} links Link matrix (see trees.js).
 * @param {(row: number, col: number) => {id: string|null, hex: string}} [treeColor]
 *   Color of the tree containing pip (row, col). Defaults to TREE_COLOR, unnamed.
 * @returns {string}
 */
export function renderSvg(links, treeColor = () => ({ id: null, hex: TREE_COLOR })) {
  const trees = findGraphs(links).filter((g) => g.segments.length > 0);

  const treeGroups = trees.map((tree, index) => {
    const lines = tree.segments.map(([r1, c1, r2, c2]) => {
      const a = pipPosition(r1, c1);
      const b = pipPosition(r2, c2);
      return `      <line x1="${num(a.x)}" y1="${num(a.y)}" x2="${num(b.x)}" y2="${num(b.y)}"/>`;
    });
    const { id, hex } = treeColor(...tree.pips[0]);
    const groupId = `tree-${index + 1}${id ? `-${id}` : ''}`;
    return [`    <g id="${groupId}" stroke="${hex}">`, ...lines, '    </g>'].join('\n');
  });

  const circles = [];
  forEachPip((row, col) => {
    const { x, y } = pipPosition(row, col);
    circles.push(`    <circle cx="${num(x)}" cy="${num(y)}" r="${num(PIP_DIAMETER / 2)}"/>`);
  });

  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    `<svg xmlns="http://www.w3.org/2000/svg" width="${PAGE_WIDTH_MM}mm" height="${PAGE_HEIGHT_MM}mm" `
      + `viewBox="0 0 ${num(PAGE_WIDTH)} ${num(PAGE_HEIGHT)}">`,
    `  <g id="trees" fill="none" stroke-width="${num(TREE_STROKE_WIDTH)}" `
      + 'stroke-linecap="round" stroke-linejoin="round">',
    ...treeGroups,
    '  </g>',
    `  <g id="pips" fill="${PIP_COLOR}" stroke="none">`,
    ...circles,
    '  </g>',
    '</svg>',
    '',
  ].join('\n');
}
