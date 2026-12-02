import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { forEachPip } from './lib/grid.js';
import {
  createLinkMatrix, findGraphs, linkSlot, setLink,
} from './lib/trees.js';
import { renderSvg } from './lib/poster.js';

// Smoke test: every maximal straight NW–SE line, interrupted by the blank area.
const links = createLinkMatrix();
forEachPip((row, col) => {
  if (linkSlot(row, col, 'SE') !== null) setLink(links, row, col, 'SE');
});

const graphs = findGraphs(links);
const trees = graphs.filter((g) => g.segments.length > 0);
const pipCount = graphs.reduce((n, g) => n + g.pips.length, 0);
const segmentCount = trees.reduce((n, g) => n + g.segments.length, 0);
console.log(`pips: ${pipCount}, trees: ${trees.length}, segments: ${segmentCount}, `
  + `isolated pips: ${graphs.length - trees.length}`);

const outDir = new URL('../out/', import.meta.url);
await mkdir(outDir, { recursive: true });
const outFile = new URL('poster.svg', outDir);
await writeFile(outFile, renderSvg(links));
console.log(`wrote ${fileURLToPath(outFile)}`);
