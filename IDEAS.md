# Ideas for future development

Possible next steps that have come up but aren't decided. Pick from here when you want to; nothing here is a commitment.

## Colour

- Assign each tree a colour from `src/lib/palette.js`, so that neighbouring trees don't get colours that are too similar.
  - This is a graph-colouring problem on the tree adjacency graph. It could be a separate fitness term, or a second small search run after the layout is fixed.

## Aesthetics (new fitness terms)

- **Straightness vs. turns.** Reward or penalise long straight runs, or zig-zags, along a tree.
- **Compactness.** Prefer blobby trees over long, stringy ones, or the opposite. One measure is the bounding-box area or perimeter compared with the tree's size.
- Compare against the hand-drawn reference poster to decide which of these matter, and how much.

## Tree sizes

- The tree count settles early: 38 trees averaging 25.3 pips for seed 1, against an ideal of 40 at 24. That's fine for now.
- If an exact average matters later, add a mutation that splits a large tree and rebalances the pieces in one step. Today, changing the count means first making one tree much worse, which selection rarely accepts.

## The algorithm

- **Is crossover worth it?** With 3000 generations, seed 1 reached cost 6.8 with crossover and 4.5 without; seed 2 reached 4.3 with and 9.8 without. Crossover also makes each generation take about twice as long. Test more seeds before keeping or dropping it (`CROSSOVER_RATE`).
- Try bigger populations, longer runs, or different mutation weights once the fitness terms settle.
- The run limits (`MAX_GENERATIONS`, `MAX_SECONDS`) are deliberately low for quick looks. Raise them for final renders.

## Tooling

- Add a coloured debug preview (one colour per tree) to the run output. Black-only renders make individual trees hard to tell apart.
- Plot `log.csv` (best and mean cost per generation) to compare runs.
- Add a small test suite, starting with `validate()` on random forests and after each operator.
