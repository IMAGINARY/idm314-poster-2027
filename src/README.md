# Poster generator

This program makes the base artwork for the 2027 International Day of Mathematics poster.
A genetic algorithm builds a pattern of coloured trees on a diagonal grid and writes it as an SVG file.
The program makes only the coloured trees. The text and the logo are added by hand afterwards
in an image editing program such as Adobe Illustrator, Affinity or Inkscape.

## Requirements

[Node.js](https://nodejs.org/en/download) 20 or later. Nothing else is needed: the program has no
dependencies, so there is no `npm install` step.

## Running

From this folder:

```sh
node index.js
```

or `npm start`. Each run writes a folder of results to `../out/<date and time>/`
and copies the final image to `../out/poster.svg`.

Options:

- `--seed N`: set the seed number, which starts the random number generator.
  The same seed number always gives the same poster, so try different numbers to get different posters.
  Without this option, the program picks a seed number itself and saves it in the run folder.
- `--generations N`, `--seconds N`: limit how long the search runs.
- `--layout ../out/<run folder>`: keep the layout of an earlier run and only recolour it.

For example:

```sh
node index.js --seed 123 --generations 500 --seconds 30
```
