# Design

Everything visual about CleanScroll is drawn here in SVG, HTML and CSS, and
rendered to PNG by a headless browser, so it can be changed in a text
editor and rebuilt with one command.

| File | What it is | Rebuild |
| --- | --- | --- |
| `logo.svg` | The mark, 32px and up | `node scripts/icons.mjs` |
| `logo-16.svg` | The toolbar icon, pixel-aligned at 16px | `node scripts/icons.mjs` |
| `glyph.svg` | One-colour mark for in-feed controls | |
| `store.html` | Store screenshots (1280×800), promo tiles, README hero | `node design/render.mjs` |

`store.html` opens in any browser and shows every frame at its real size.
The feeds in it are drawn, not captured, so no real account appears.
Rendered images go to `out/`.
