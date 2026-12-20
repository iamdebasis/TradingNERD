# The Icons panel's artwork

The emojis and icons of the left toolbar's Icons group (docs/SPEC.md §5.27, D5d1), made from four open sources, as TradingView makes its own.

- **What it reads:** four sources, downloaded by hand and kept outside the repository:
  - Twemoji 13.0.2's pictures (`assets/svg` of https://github.com/twitter/twemoji at the tag `v13.0.2`). The Charting Library's Drawings List says "The library uses Twemoji v13.0".
  - emoji-datasource 5.0.1's list of emojis (`emoji.json` of the npm package): Emoji 12.1, with each emoji's Unicode group and order.
  - Font Awesome Free 5.15.4's glyphs (`svgs` of the npm package `@fortawesome/fontawesome-free`). TradingView's icons are Font Awesome 4.7's codes, drawn with Font Awesome 5's glyphs.
  - Font Awesome 4.7.0's font (`fonts/fontawesome-webfont.svg` of the npm package `font-awesome`), for the one glyph TradingView keeps from it.
- **What it writes:**
  - `apps/web/public/twemoji/<name>.svg`: one picture per emoji, which the app serves itself (the browser loads nothing from outside: docs/SECURITY.md);
  - `packages/core/src/drawingEmojis.ts`: the emojis, by category;
  - `packages/core/src/drawingIcons.ts`: the icons, by category, with their outlines.
- **What it never does:** contact tradingview.com, or download anything.

```sh
node tools/artwork/artwork.ts \
  --twemoji <twemoji 13.0.2>/assets/svg \
  --emoji-data <emoji-datasource 5.0.1>/emoji.json \
  --font-awesome <@fortawesome/fontawesome-free 5.15.4>/svgs \
  --font-awesome-4 <font-awesome 4.7.0>/fonts/fontawesome-webfont.svg
```

Run again on the same sources, it writes the same files.

## The rules

- **The categories:** Smiles & People, Animals & Nature, Food & Drink, Activity, Travel & Places, Objects, Symbols and Flags, each filled from its Unicode groups.
  - Smiles & People starts with TradingView's first 117 emojis, in its order. They're read from its Help Center's picture of the panel (How to chart with emojis, September 2025), which is Apple's keyboard order.
  - The rest follow Unicode's order until Apple's own list is read on the Mac (docs/SPEC.md §11).
  - The skin tones' five swatches are left out: Apple's keyboard and TradingView's panel don't show them.
- **A picture's name:** the emoji's code points in lower-case hex, joined by `-`, without its variation selectors (FE0F). Core's `twemojiName` follows the same rule.
- **Each picture** is Twemoji's file with `width="36" height="36"` added, the size its viewBox gives, which a canvas needs to draw an SVG in some browsers. Nothing else in it changes.
- **The icons:** TradingView's 196, in its 7 categories and order, from the Charting Library's picture of them.
  - Each is drawn with the glyph that picture shows. Every glyph of Font Awesome 4.7, 5 (5.0.0 to 5.15.4) and 6 was compared with it, pixel by pixel (19 December 2026), and Font Awesome Free 5.15.4's match best.
  - Most are the glyphs Font Awesome's v4 shims give. Fifteen aren't:
    - F358, F359, F35A, F35B, F3D1 and F073 are regular, and F03E, F06E, F070, F080 and F2DC solid;
    - F10C is the thick ring, "genderless", as F22D is;
    - F0A7 is hand-point-down mirrored, and F0E6 the regular comments with the back bubble filled (the solid glyph's two bubbles, with the regular glyph's hole in the front one);
    - F046 is Font Awesome 4.7.0's own glyph, whose check reaches out of its box. No glyph of 5 or 6 does that.
  - Each glyph is one path in a box 512 high, Font Awesome 5's em. The tool stops if a Font Awesome 5 glyph isn't. The changed glyphs are written with absolute commands, to a thousandth.
  - Measured against that picture, all 196 match at least as well as the best single glyph of any version. The soft overlap of their ink has a mean of 0.935 and a lowest of 0.813 (F11D, the flag, whose best glyph is the same).

## Licences

| Source | Licence | What's credited where |
|---|---|---|
| Twemoji 13.0.2 | Graphics CC-BY 4.0, code MIT. Copyright 2019 Twitter, Inc and other contributors | README, NOTICE, `drawingEmojis.ts` |
| Font Awesome Free 5.15.4 | Icons CC BY 4.0, fonts SIL OFL 1.1, code MIT. The brands' glyphs are their owners' trademarks | README, NOTICE, `drawingIcons.ts` |
| Font Awesome 4.7.0 (one glyph, F046) | Font SIL OFL 1.1, CSS MIT. Copyright Dave Gandy 2016 | NOTICE, with the licence's text; `drawingIcons.ts` |
| emoji-datasource 5.0.1 | MIT. Copyright 2013 Cal Henderson | NOTICE, with the licence's text; `drawingEmojis.ts` (only its list and order are used) |
