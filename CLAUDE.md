# idm314-poster-2027

Generates the base artwork for the 2027 International Day of Mathematics (IDM, 14 March) poster, themed "Mathematics, AI and Our Future". The art is generative (but not using a neural network).

## Purpose and final result

- The output is a single **A3 portrait SVG**, written to `out/poster.svg` (gitignored).
- That SVG is only the base layer. It gets **finished by hand in Adobe Illustrator**: someone adds the logo and text, then converts the file to CMYK. That work is outside this project, but decisions here should keep the SVG easy to use in Illustrator:
  - Units are pt, with 1 SVG unit = 1 pt.
  - There are no dependencies and the SVG is written as plain text.
  - Top-level groups with ids stand in for layers.
  - Each element group carries its own styling.
- The image is a grid of squares rotated 45°:
  - **Pips**: small white dots, one on every grid intersection.
  - **Trees**: thick strokes running along the diagonal grid lines between pips. Each tree is a tree graph: connected, with no loops.
  - Pips sit on top of the strokes, centred on each stroke's round end caps and joints, which gives an "erector set" look.
- Each tree will get a colour from the IDM palette (`src/lib/palette.js`), and neighbouring trees should avoid colours that are too similar. For now trees are rendered black.
- A blank rectangle in the middle holds no pips or trees. Text goes there later in Illustrator. The bottom margin is deliberately large for the same reason.

## Layout of the code

The source lives in `src/`, a Node ES-module package (`package.json` is in `src/`, not the repo root).

| File | Role |
|---|---|
| `src/lib/grid.js` | Where the pips are. Row and column pip counts, the blank area, and the coordinate system. Pure layout logic with no units. |
| `src/lib/trees.js` | The link matrix (which pips are connected) and graph queries such as `findGraphs`. |
| `src/lib/poster.js` | Page size, margins, pip and stroke sizes and colours, pt layout, and `renderSvg(links)`. |
| `src/lib/palette.js` | IDM colours (sRGB hex values converted from CMYK) and the list of colours too similar to place side by side. |
| `src/index.js` | Entry point. It currently runs a smoke test that draws every maximal NW–SE diagonal and writes `out/poster.svg`. |

Each file only uses the ones above it in the table, and none refers back up the chain. Keep it that way: no SVG or unit concerns in `grid.js` or `trees.js`.

### Key concepts

- **Coordinates** are 0-based lattice positions `(row, col)`. Only positions with the right parity exist, because rows alternate between 22 and 23 pips. Neighbours: NW `(r-1,c-1)`, NE `(r-1,c+1)`, SW `(r+1,c-1)`, SE `(r+1,c+1)`. See the header comment in `grid.js`.
- **Link matrix** `links[i][j]` (0/1) has 52 rows of 44 slots.
  - Row `i` holds the links between pip rows `i` and `i+1`.
  - Slot `j` is the link whose ends are in columns `j` and `j+1`.
  - Generators should write to it through `setLink(links, row, col, dir)`.
- **Validation:** the renderer draws any graph and does not reject loops. It does throw when a link touches a position without a pip, such as one in the blank area. Checking that the input really is a set of trees is the generator's job. `findGraphs` helps: a component is a tree iff `segments.length === pips.length - 1`.
- **Configuration** is done through constants at the top of each file: the counts and blank area in `grid.js`, and the sizes, colours and margin in `poster.js`.
  - Pip spacing is worked out from the margin, which is measured to the outer edge of the stroke caps. Changing the stroke width therefore changes the spacing slightly.
  - The pip-count constants are checked for consistency when `grid.js` loads.

## Running

```sh
node src/index.js      # or: cd src && npm start
```

There's no test suite yet. To check the output visually, run `rsvg-convert -w 700 -b '#ccc' out/poster.svg -o preview.png`.

## Conventions

- ES modules only (`import`/`export`).
- No runtime dependencies unless there's a strong reason.
- Conventional commits, plus a custom `design:` type for changes that only affect how the poster looks.
