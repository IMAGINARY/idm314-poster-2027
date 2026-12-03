/**
 * The pip grid: which intersections of the 45°-rotated square grid hold a
 * pip. Purely topological (no units, no rendering).
 *
 * Coordinates
 * -----------
 * Everything is 0-based. A pip is addressed by its lattice position
 * (row, col): `row` counts horizontal rows of pips top to bottom, `col` counts
 * vertical columns of pips left to right. Because the grid is rotated 45°,
 * adjacent rows are offset by one column, so only every other (row, col) is
 * an intersection: rows with ODD_ROW_PIPS use one column parity, rows with
 * EVEN_ROW_PIPS the other. The four neighbours of (r, c) are
 * NW (r-1, c-1), NE (r-1, c+1), SW (r+1, c-1) and SE (r+1, c+1).
 *
 * In the 1-based "row, n-th pip in row" notation, pip 1,1 is (0, 1),
 * pip 2,1 is (1, 0), pip 2,2 is (1, 2), and so on.
 */

// ---------------------------------------------------------------------------
// Configuration
// ---------------------------------------------------------------------------

/**
 * Pips per row and per column, counting rows and columns from 1. Odd and even
 * counts must differ by exactly one (the longer rows/columns stick out half a
 * step on each side). Checked for consistency below.
 */
export const ODD_ROW_PIPS = 22;
export const EVEN_ROW_PIPS = 23;
export const ODD_COLUMN_PIPS = 26;
export const EVEN_COLUMN_PIPS = 27;

/**
 * Blank rectangle (for text) with no pips: rows BLANK_FIRST_ROW through
 * BLANK_LAST_ROW (0-based, inclusive; rows 22–32 counting from 1, leaving 21
 * rows above and below), spanning the full width except BLANK_SIDE_COLUMNS
 * columns on each side.
 */
export const BLANK_FIRST_ROW = 21;
export const BLANK_LAST_ROW = 31;
export const BLANK_SIDE_COLUMNS = 6;

// ---------------------------------------------------------------------------
// Derived values
// ---------------------------------------------------------------------------

export const ROWS = ODD_COLUMN_PIPS + EVEN_COLUMN_PIPS;
export const COLUMNS = ODD_ROW_PIPS + EVEN_ROW_PIPS;

/** (row + col) % 2 of every intersection. Row 0 uses the odd columns iff it is the shorter row. */
const PARITY = ODD_ROW_PIPS < EVEN_ROW_PIPS ? 1 : 0;

const BLANK_FIRST_COLUMN = BLANK_SIDE_COLUMNS;
const BLANK_LAST_COLUMN = COLUMNS - 1 - BLANK_SIDE_COLUMNS;

(function assertConsistentCounts() {
  const countWhere = (n, pred) => Array.from({ length: n }, (_, k) => k).filter(pred).length;
  const actual = {
    ODD_ROW_PIPS: countWhere(COLUMNS, (c) => (0 + c) % 2 === PARITY),
    EVEN_ROW_PIPS: countWhere(COLUMNS, (c) => (1 + c) % 2 === PARITY),
    ODD_COLUMN_PIPS: countWhere(ROWS, (r) => (r + 0) % 2 === PARITY),
    EVEN_COLUMN_PIPS: countWhere(ROWS, (r) => (r + 1) % 2 === PARITY),
  };
  const expected = { ODD_ROW_PIPS, EVEN_ROW_PIPS, ODD_COLUMN_PIPS, EVEN_COLUMN_PIPS };
  if (Math.abs(ODD_ROW_PIPS - EVEN_ROW_PIPS) !== 1
    || Math.abs(ODD_COLUMN_PIPS - EVEN_COLUMN_PIPS) !== 1
    || Object.keys(expected).some((k) => expected[k] !== actual[k])) {
    throw new Error(
      `Inconsistent pip counts: configured ${JSON.stringify(expected)}, `
      + `but a ${ROWS}×${COLUMNS} lattice gives ${JSON.stringify(actual)}`,
    );
  }
}());

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export const DIRECTIONS = Object.freeze({
  NW: Object.freeze({ dr: -1, dc: -1 }),
  NE: Object.freeze({ dr: -1, dc: 1 }),
  SW: Object.freeze({ dr: 1, dc: -1 }),
  SE: Object.freeze({ dr: 1, dc: 1 }),
});

/** Whether (row, col) is an intersection of the rotated grid, ignoring the blank area. */
export function isLatticePoint(row, col) {
  return row >= 0 && row < ROWS && col >= 0 && col < COLUMNS && (row + col) % 2 === PARITY;
}

function isBlank(row, col) {
  return row >= BLANK_FIRST_ROW && row <= BLANK_LAST_ROW
    && col >= BLANK_FIRST_COLUMN && col <= BLANK_LAST_COLUMN;
}

/** Whether there is a pip at (row, col). */
export function isPip(row, col) {
  return isLatticePoint(row, col) && !isBlank(row, col);
}

/** Calls fn(row, col) for every pip, top to bottom, left to right. */
export function forEachPip(fn) {
  for (let row = 0; row < ROWS; row += 1) {
    for (let col = 0; col < COLUMNS; col += 1) {
      if (isPip(row, col)) fn(row, col);
    }
  }
}
