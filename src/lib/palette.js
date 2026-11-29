/**
 * IDM official color palette.
 *
 * Source swatches are CMYK (from the IDM Illustrator file). Hex values are
 * sRGB, converted via the Coated FOGRA39 ICC profile (relative colorimetric,
 * black-point compensation), for use in SVG fill/stroke attributes.
 */
export const palette = Object.freeze({
  yellow:      '#FFCC00', // C0   M20  Y100 K0
  orange:      '#EF7D00', // C0   M60  Y100 K0
  yellowGreen: '#AFCA0B', // C40  M0   Y100 K0
  green:       '#009640', // C100 M0   Y100 K0
  cyan:        '#009FE3', // C100 M0   Y0   K0
  blue:        '#005CA9', // C100 M60  Y0   K0
  violet:      '#7C6EB0', // C60  M60  Y0   K0
  magenta:     '#CA4F97', // C20  M80  Y0   K0
  red:         '#E30613', // C0   M100 Y100 K0
});

/**
 * Pairs of colors too similar to be placed next to each other.
 *
 * Each pair only needs to be listed once, in either direction: the relation
 * is made symmetric and reflexive (every color is similar to itself) by
 * similarityTable(). It is not transitive: yellow ~ yellowGreen and
 * yellowGreen ~ green does not make yellow ~ green.
 */
export const similarColors = Object.freeze({
  yellow:      ['yellowGreen'],
  orange:      ['yellow'],
  yellowGreen: ['yellow', 'green'],
  cyan:        ['blue'],
  blue:        ['violet'],
  violet:      ['magenta'],
  magenta:     ['red'],
});

function assertColorId(id) {
  if (!Object.hasOwn(palette, id)) {
    throw new Error(`Unknown color ID: "${id}"`);
  }
}

let memoizedSimilarityTable = null;

/**
 * Full similarity relation derived from similarColors, built once.
 *
 * @returns {Map<string, Set<string>>} Every palette ID mapped to the set of
 *   IDs it is similar to, including itself.
 */
export function similarityTable() {
  if (memoizedSimilarityTable === null) {
    const table = new Map(Object.keys(palette).map((id) => [id, new Set([id])]));
    for (const [a, others] of Object.entries(similarColors)) {
      assertColorId(a);
      for (const b of others) {
        assertColorId(b);
        table.get(a).add(b);
        table.get(b).add(a);
      }
    }
    memoizedSimilarityTable = table;
  }
  return memoizedSimilarityTable;
}

/**
 * @param {string} a Color ID
 * @param {string} b Color ID
 * @returns {boolean} Whether the two colors are too similar to be adjacent.
 */
export function areSimilar(a, b) {
  assertColorId(a);
  assertColorId(b);
  return similarityTable().get(a).has(b);
}

/**
 * @param {string} id Color ID
 * @returns {string[]} IDs of all colors that are not similar to the given one,
 *   in palette order. Never includes the color itself.
 */
export function dissimilarColors(id) {
  assertColorId(id);
  const similar = similarityTable().get(id);
  return Object.keys(palette).filter((other) => !similar.has(other));
}
