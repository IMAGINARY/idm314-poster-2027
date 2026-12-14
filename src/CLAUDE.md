# idm314-poster-2027

Generates the base artwork for the 2027 International Day of Mathematics (IDM, 14 March) poster, themed "Mathematics, AI and Our Future". The art is generative (but not using a neural network).

## Purpose and final result

- The output is a single **A3 portrait SVG**, written to `../out/poster.svg` (gitignored).
- That SVG is only the base layer. It gets **finished by hand in Adobe Illustrator**: someone adds the logo and text, then converts the file to CMYK. That work is outside this project, but decisions here should keep the SVG easy to use in Illustrator:
  - Units are pt, with 1 SVG unit = 1 pt.
  - There are no dependencies and the SVG is written as plain text.
  - Top-level groups with ids stand in for layers.
  - Each element group carries its own styling.
- The image is a grid of squares rotated 45°:
  - **Pips**: small white dots, one on every grid intersection.
  - **Trees**: thick strokes running along the diagonal grid lines between pips. Each tree is a tree graph: connected, with no loops.
  - Pips sit on top of the strokes, centred on each stroke's round end caps and joints, which gives an "erector set" look.
- Each tree gets a colour from the IDM palette (`lib/palette.js`). Touching trees never get colours that are too similar, each colour covers about the same area, and equal or similar colours are spread over the page. The SVG group of each tree is named after its colour (e.g. `tree-12-green`), so it shows in Illustrator's Layers panel.
- A blank rectangle in the middle holds no pips or trees. Text goes there later in Illustrator. The bottom margin is deliberately large for the same reason.

## Layout of the code

The source lives in this folder (`src/`), a Node ES-module package (`package.json` is here, not in the repo root). Paths in this file are relative to `src/`.

| File | Role |
|---|---|
| `lib/grid.js` | Where the pips are. Row and column pip counts, the blank area, and the coordinate system. Pure layout logic with no units. |
| `lib/trees.js` | The link matrix (which pips are connected) and graph queries such as `findGraphs`. |
| `lib/random.js` | Seeded PRNG (mulberry32) and helpers, so runs are reproducible. |
| `lib/palette.js` | IDM colours (sRGB hex values converted from CMYK) and the list of colours too similar to place side by side. |
| `lib/forest.js` | The GA genome: a `Uint8Array` with one slot per possible link (`EDGES`), plus random initialisation, mutations, crossover, `toLinkMatrix`, `validate`, and `serializeForest`/`parseForest` for run.json. |
| `lib/fitness.js` | `evaluate(forest)`: the cost (lower is better) and stats. Holds the goal constants (target tree size, degree-3 ratio, tolerances). |
| `lib/evolution.js` | The genetic algorithm loop (`evolve`): population, tournament selection, elitism, and the run limits. |
| `lib/coloring.js` | The colour search for a finished layout: precomputed geometry (`prepareColoring`), cost (`evaluateColoring`), search loop (`evolveColoring`) and `colorLookup` for rendering. |
| `lib/poster.js` | Page size, margins, pip and stroke sizes and colours, pt layout, and `renderSvg(links, treeColor)`. Takes colours through a callback, so it doesn't import palette or coloring. |
| `index.js` | Entry point. Runs the GA, colours the result, and writes a run folder, plus `../out/poster.svg`. |

Each file only uses the ones above it in the table, and none refers back up the chain. Keep it that way: no SVG or unit concerns in `grid.js`, `trees.js` or the GA files.

### The genetic algorithm

- **Hard rules hold by construction.** Every operator in `forest.js` keeps the forest acyclic with degree ≤ 3, so fitness never checks for cycles or degree-4 pips.
- **Soft rules are scored.** Isolated pips pay a large fixed cost (`ISOLATED_WEIGHT`). Each tree pays `((size − TARGET_TREE_SIZE) / SIZE_SD)²` plus `((d3 − size·DEGREE3_RATIO) / DEGREE3_SD)²`, where d3 is its number of degree-3 pips.
- **Mutations** are blind random edits; selection does the guiding.
  - *Move branch*: cut a link and reattach one part elsewhere.
  - *Merge*: link two trees.
  - *Split*: remove a link.
- **Crossover** keeps whole trees from parent A on one side of a random-angle line (30–70% of A's trees) and fills the rest from parent B. Seam fragments are then attached to neighbours.
- **Initial forests** grow from a random number of seed pips, so the target size has to be discovered, not given.

### Colouring

A second, smaller evolutionary search runs after the layout is fixed. It is not part of the layout GA.

- **Genome:** one palette index per tree (trees of ≥ 2 pips).
- **Precomputed once per layout:**
  - *Contacts*: two trees touch when an unlinked edge joins them.
  - *Closeness* of every tree pair: the mean over their pip pairs of `exp(−(d/SPREAD_RADIUS)²)`, plus `NEAR_WEIGHT · exp(−(gap/NEAR_RADIUS)²)`. Here d is in lattice units and gap is the distance between the two trees' nearest pips. The mean alone barely notices two trees that nearly touch.
  - *Centroid* of each tree's pips, and of all coloured pips (the page centroid).
- **Cost:**
  - `CONFLICT_WEIGHT` for each touching pair with similar colours. `areSimilar` includes identical colours.
  - Plus Σ over colours of `((area − total/9) / AREA_SD)²`, where area is in pips.
  - Plus closeness × `SAME_SPREAD_WEIGHT` or `SIMILAR_SPREAD_WEIGHT` for each pair of trees with identical or similar colours.
  - Plus Σ over colours of `(distance from the colour's area-weighted centroid to the page centroid / CENTER_SD)²`. Without this, nothing stops a colour from gathering in one half of the page, because the closeness terms are local.
- **Search:** tournament selection and elitism, with one mutation per child: *recolour* one tree, or *swap* two trees' colours. There's no crossover. The landscape has many local optima of similar quality, so different seeds give different but comparably good colourings. Use `--layout` to try several.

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
node index.js      # or: npm start
node index.js --seed 123 --generations 500 --seconds 30
node index.js --layout ../out/2026-12-02T18-45-03 --seed 7   # recolour a saved layout
```

- Each run writes `../out/<local timestamp>/` (e.g. `2026-12-02T18-45-03`, with `-2` added if a folder already exists). It contains:
  - `s1-gen-NNNNN.svg` for generations 0, 1, 2, 5, 10, 25, 50, 75, 100, 250, …, plus the last generation, uncoloured (black)
  - `s2-color-NNNNN.svg` for the same generations of the colour search, coloured. The last (50000) matches `final.svg`.
  - `final.svg`, coloured
  - `log-s1-gen.csv`, with one line of layout stats per generation
  - `log-s2-color.csv`, with one line of colouring stats per colour generation
  - The `s1`/`s2` (step) prefixes keep files in run order when sorted by name.
  - `run.json`, with the seed, all constants, the final validation, the colouring, and the layout itself (`layout.forest`)
- The final result is also copied to `../out/poster.svg`.
- The same seed and generation count give the same result. The time limit (`MAX_SECONDS`) only decides where a run stops.
- `--layout <run folder>` skips the layout GA. It reads `layout.forest` from that folder's `run.json` and only colours it, into a new run folder with `s2-color-*.svg` but no `s1-gen-*.svg` or `log-s1-gen.csv`.
  - The colouring uses its own random stream from the seed, so the original seed reproduces the original colours, as long as the coloring constants are unchanged.
  - Runs from before colouring existed saved no layout and can't be recoloured.

There's no test suite yet. To check the output visually, run `rsvg-convert -w 700 -b '#ccc' ../out/poster.svg -o preview.png`.

## Conventions

- ES modules only (`import`/`export`).
- No runtime dependencies unless there's a strong reason.
- Conventional commits, plus a custom `design:` type for changes that only affect how the poster looks.
