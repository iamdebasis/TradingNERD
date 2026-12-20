// The Icons panel's artwork (docs/SPEC.md §5.27, D5d1): its emojis, drawn with Twemoji 13.0.2's
// pictures (the Charting Library's Drawings List: "The library uses Twemoji v13.0"), and its
// icons, Font Awesome Free 5.15.4's glyphs (one of them Font Awesome 4.7.0's), in TradingView's
// categories and order. It reads the four sources given, downloaded by hand (nothing is fetched
// here), and writes:
//
//   apps/web/public/twemoji/<name>.svg    each emoji's picture, which the app serves itself
//   packages/core/src/drawingEmojis.ts    the emojis, by category
//   packages/core/src/drawingIcons.ts     the icons, by category, with their glyphs
//
//   node tools/artwork/artwork.ts \
//     --twemoji <twemoji 13.0.2>/assets/svg \
//     --emoji-data <emoji-datasource 5.0.1>/emoji.json \
//     --font-awesome <@fortawesome/fontawesome-free 5.15.4>/svgs \
//     --font-awesome-4 <font-awesome 4.7.0>/fonts/fontawesome-webfont.svg
//
// Run again on the same sources, it writes the same files: they're checked in, so a change to
// the sources or to the rules here shows as a diff. It never contacts tradingview.com.

import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const PICTURES = join(ROOT, 'apps', 'web', 'public', 'twemoji');
const EMOJI_MODULE = join(ROOT, 'packages', 'core', 'src', 'drawingEmojis.ts');
const ICON_MODULE = join(ROOT, 'packages', 'core', 'src', 'drawingIcons.ts');

/**
 * The first 117 emojis of TradingView's Smiles & People, in its order: its Help Center's image of
 * the Icons panel (How to chart with emojis, September 2025), 13 rows of 9, read at 2.5 device
 * px a CSS px. They're Apple's keyboard order (iOS 13), with the yawning face of Emoji 12 and no
 * face of Emoji 13: the rest of each category waits for Apple's own list, read on the Mac
 * (docs/SPEC.md §11), and follows Unicode's order meanwhile.
 */
const TRADINGVIEW_FACES = [
  '😀😃😄😁😆😅😂🤣☺️',
  '😊😇🙂🙃😉😌😍🥰😘',
  '😗😙😚😋😛😝😜🤪🤨',
  '🧐🤓😎🤩🥳😏😒😞😔',
  '😟😕🙁☹️😣😖😫😩🥺',
  '😢😭😤😠😡🤬🤯😳🥵',
  '🥶😱😨😰😥😓🤗🤔🤭',
  '🤫🤥😶😐😑😬🙄😯😦',
  '😧😮😲🥱😴🤤😪😵🤐',
  '🥴🤢🤮🤧😷🤒🤕🤑🤠',
  '😈👿👹👺🤡💩👻💀☠️',
  '👽👾🤖🎃😺😸😹😻😼',
  '😽🙀😿😾👋🤚🖐️✋🖖',
];

/**
 * The emoji panel's categories, its tabs' order (TradingView's image: Smiles & People, then
 * Apple's seven, the flag last), each with the Unicode groups that fill it until Apple's own
 * list is read (docs/SPEC.md §11). "Smiles & People" is TradingView's title; the others are
 * Apple's names, provisional.
 */
const EMOJI_CATEGORIES: readonly { id: string; name: string; groups: readonly string[] }[] = [
  { id: 'people', name: 'Smiles & People', groups: ['People & Body', 'Smileys & Emotion'] },
  { id: 'nature', name: 'Animals & Nature', groups: ['Animals & Nature'] },
  { id: 'food', name: 'Food & Drink', groups: ['Food & Drink'] },
  { id: 'activity', name: 'Activity', groups: ['Activities'] },
  { id: 'travel', name: 'Travel & Places', groups: ['Travel & Places'] },
  { id: 'objects', name: 'Objects', groups: ['Objects'] },
  { id: 'symbols', name: 'Symbols', groups: ['Symbols'] },
  { id: 'flags', name: 'Flags', groups: ['Flags'] },
];

/** Where a glyph comes from: a style of Font Awesome Free 5.15.4, or Font Awesome 4.7.0's font. */
type Source = 'solid' | 'regular' | 'brands' | '4.7';

/**
 * How a glyph is changed to look as TradingView's: mirrored left to right, or with the back one
 * of its two shapes filled (the regular glyph's back bubble as the solid glyph's).
 */
type Change = 'mirrored' | 'back filled';

/**
 * TradingView's icons, in its categories and order: the Charting Library's picture of them (its
 * Drawings List page), 196 code points of Font Awesome. Each is its Font Awesome 4.7 code, as
 * TradingView's icon property keeps it (61720, F118, a smile, is its default), drawn with the
 * glyph that picture shows: every glyph of Font Awesome 4.7, 5 (5.0.0 to 5.15.4) and 6 was
 * compared with it, pixel by pixel (19 December 2026), and Font Awesome Free 5.15.4's explain it
 * best. Most are the glyphs Font Awesome's own v4 shims give; these aren't:
 * - F358, F359, F35A, F35B, F3D1 and F073 are regular, and F03E, F06E, F070, F080 and F2DC solid;
 * - F10C is the thick ring, "genderless", as F22D;
 * - F0A7 is hand-point-down mirrored, F0E6 the regular comments with the back bubble filled, and
 *   F046 Font Awesome 4.7.0's own glyph, whose check reaches out of its box (no glyph of 5 or 6
 *   does).
 */
const TRADINGVIEW_ICONS: readonly [string, readonly [number, string, Source, Change?][]][] = [
  [
    'Arrows',
    [
      [0xf053, 'chevron-left', 'solid'],
      [0xf054, 'chevron-right', 'solid'],
      [0xf060, 'arrow-left', 'solid'],
      [0xf061, 'arrow-right', 'solid'],
      [0xf062, 'arrow-up', 'solid'],
      [0xf063, 'arrow-down', 'solid'],
      [0xf064, 'share', 'solid'],
      [0xf077, 'chevron-up', 'solid'],
      [0xf078, 'chevron-down', 'solid'],
      [0xf0a8, 'arrow-circle-left', 'solid'],
      [0xf0a9, 'arrow-circle-right', 'solid'],
      [0xf0aa, 'arrow-circle-up', 'solid'],
      [0xf0ab, 'arrow-circle-down', 'solid'],
      [0xf0d7, 'caret-down', 'solid'],
      [0xf0d8, 'caret-up', 'solid'],
      [0xf0d9, 'caret-left', 'solid'],
      [0xf0da, 'caret-right', 'solid'],
      [0xf100, 'angle-double-left', 'solid'],
      [0xf101, 'angle-double-right', 'solid'],
      [0xf102, 'angle-double-up', 'solid'],
      [0xf103, 'angle-double-down', 'solid'],
      [0xf104, 'angle-left', 'solid'],
      [0xf105, 'angle-right', 'solid'],
      [0xf106, 'angle-up', 'solid'],
      [0xf107, 'angle-down', 'solid'],
      [0xf137, 'chevron-circle-left', 'solid'],
      [0xf138, 'chevron-circle-right', 'solid'],
      [0xf139, 'chevron-circle-up', 'solid'],
      [0xf13a, 'chevron-circle-down', 'solid'],
      [0xf150, 'caret-square-down', 'regular'],
      [0xf151, 'caret-square-up', 'regular'],
      [0xf152, 'caret-square-right', 'regular'],
      [0xf191, 'caret-square-left', 'regular'],
      [0xf309, 'long-arrow-alt-down', 'solid'],
      [0xf30a, 'long-arrow-alt-left', 'solid'],
      [0xf30b, 'long-arrow-alt-right', 'solid'],
      [0xf30c, 'long-arrow-alt-up', 'solid'],
      [0xf337, 'arrows-alt-h', 'solid'],
      [0xf338, 'arrows-alt-v', 'solid'],
      [0xf358, 'arrow-alt-circle-down', 'regular'],
      [0xf359, 'arrow-alt-circle-left', 'regular'],
      [0xf35a, 'arrow-alt-circle-right', 'regular'],
      [0xf35b, 'arrow-alt-circle-up', 'regular'],
      [0xf360, 'external-link-square-alt', 'solid'],
      [0xf3be, 'level-down-alt', 'solid'],
      [0xf3bf, 'level-up-alt', 'solid'],
      [0xf3e5, 'reply', 'solid'],
      [0xf422, 'compress-alt', 'solid'],
      [0xf424, 'expand-alt', 'solid'],
    ],
  ],
  [
    'Currency',
    [
      [0xf153, 'euro-sign', 'solid'],
      [0xf154, 'pound-sign', 'solid'],
      [0xf155, 'dollar-sign', 'solid'],
      [0xf156, 'rupee-sign', 'solid'],
      [0xf157, 'yen-sign', 'solid'],
      [0xf158, 'ruble-sign', 'solid'],
      [0xf159, 'won-sign', 'solid'],
      [0xf15a, 'btc', 'brands'],
      [0xf195, 'lira-sign', 'solid'],
    ],
  ],
  [
    'Gestures and smileys',
    [
      [0xf007, 'user', 'solid'],
      [0xf087, 'thumbs-up', 'regular'],
      [0xf088, 'thumbs-down', 'regular'],
      [0xf0a4, 'hand-point-right', 'regular'],
      [0xf0a5, 'hand-point-left', 'regular'],
      [0xf0a6, 'hand-point-up', 'regular'],
      [0xf0a7, 'hand-point-down', 'regular', 'mirrored'],
      [0xf118, 'smile', 'regular'],
      [0xf119, 'frown', 'regular'],
      [0xf11a, 'meh', 'regular'],
      [0xf164, 'thumbs-up', 'solid'],
      [0xf165, 'thumbs-down', 'solid'],
      [0xf182, 'female', 'solid'],
      [0xf183, 'male', 'solid'],
    ],
  ],
  [
    'Nature',
    [
      [0xf06c, 'leaf', 'solid'],
      [0xf094, 'lemon', 'regular'],
      [0xf185, 'sun', 'regular'],
      [0xf186, 'moon', 'regular'],
      [0xf188, 'bug', 'solid'],
      [0xf2dc, 'snowflake', 'solid'],
      [0xf4d8, 'seedling', 'solid'],
    ],
  ],
  [
    'Objects',
    [
      [0xf000, 'glass-martini', 'solid'],
      [0xf002, 'search', 'solid'],
      [0xf008, 'film', 'solid'],
      [0xf00e, 'search-plus', 'solid'],
      [0xf010, 'search-minus', 'solid'],
      [0xf013, 'cog', 'solid'],
      [0xf015, 'home', 'solid'],
      [0xf017, 'clock', 'regular'],
      [0xf018, 'road', 'solid'],
      [0xf023, 'lock', 'solid'],
      [0xf030, 'camera', 'solid'],
      [0xf03e, 'image', 'solid'],
      [0xf043, 'tint', 'solid'],
      [0xf06b, 'gift', 'solid'],
      [0xf072, 'plane', 'solid'],
      [0xf073, 'calendar-alt', 'regular'],
      [0xf076, 'magnet', 'solid'],
      [0xf080, 'chart-bar', 'solid'],
      [0xf084, 'key', 'solid'],
      [0xf09c, 'unlock', 'solid'],
      [0xf09d, 'credit-card', 'regular'],
      [0xf0a1, 'bullhorn', 'solid'],
      [0xf0a2, 'bell', 'regular'],
      [0xf0b0, 'filter', 'solid'],
      [0xf0c3, 'flask', 'solid'],
      [0xf0d0, 'magic', 'solid'],
      [0xf0d1, 'truck', 'solid'],
      [0xf0db, 'columns', 'solid'],
      [0xf0e3, 'gavel', 'solid'],
      [0xf0e9, 'umbrella', 'solid'],
      [0xf0eb, 'lightbulb', 'regular'],
      [0xf0f1, 'stethoscope', 'solid'],
      [0xf0f2, 'suitcase', 'solid'],
      [0xf0f3, 'bell', 'solid'],
      [0xf0f4, 'coffee', 'solid'],
      [0xf108, 'desktop', 'solid'],
      [0xf109, 'laptop', 'solid'],
      [0xf10c, 'genderless', 'solid'],
      [0xf133, 'calendar', 'regular'],
      [0xf134, 'fire-extinguisher', 'solid'],
      [0xf135, 'rocket', 'solid'],
      [0xf13d, 'anchor', 'solid'],
      [0xf14e, 'compass', 'regular'],
      [0xf187, 'archive', 'solid'],
      [0xf2ed, 'trash-alt', 'solid'],
      [0xf303, 'pencil-alt', 'solid'],
      [0xf3cd, 'mobile-alt', 'solid'],
      [0xf3d1, 'money-bill-alt', 'regular'],
      [0xf3ed, 'shield-alt', 'solid'],
      [0xf3fa, 'tablet-alt', 'solid'],
      [0xf552, 'toolbox', 'solid'],
    ],
  ],
  ['Special', [[0xf2fe, 'poo', 'solid']]],
  [
    'Symbols and flags',
    [
      [0xf004, 'heart', 'solid'],
      [0xf005, 'star', 'solid'],
      [0xf006, 'star', 'regular'],
      [0xf00c, 'check', 'solid'],
      [0xf00d, 'times', 'solid'],
      [0xf011, 'power-off', 'solid'],
      [0xf012, 'signal', 'solid'],
      [0xf01d, 'play-circle', 'regular'],
      [0xf01e, 'redo', 'solid'],
      [0xf024, 'flag', 'solid'],
      [0xf046, 'check-square-o', '4.7'],
      [0xf055, 'plus-circle', 'solid'],
      [0xf056, 'minus-circle', 'solid'],
      [0xf057, 'times-circle', 'solid'],
      [0xf058, 'check-circle', 'solid'],
      [0xf059, 'question-circle', 'solid'],
      [0xf05a, 'info-circle', 'solid'],
      [0xf05b, 'crosshairs', 'solid'],
      [0xf05c, 'times-circle', 'regular'],
      [0xf05d, 'check-circle', 'regular'],
      [0xf05e, 'ban', 'solid'],
      [0xf067, 'plus', 'solid'],
      [0xf068, 'minus', 'solid'],
      [0xf069, 'asterisk', 'solid'],
      [0xf06a, 'exclamation-circle', 'solid'],
      [0xf06e, 'eye', 'solid'],
      [0xf070, 'eye-slash', 'solid'],
      [0xf071, 'exclamation-triangle', 'solid'],
      [0xf075, 'comment', 'solid'],
      [0xf086, 'comments', 'solid'],
      [0xf08a, 'heart', 'regular'],
      [0xf0a3, 'certificate', 'solid'],
      [0xf0e2, 'undo', 'solid'],
      [0xf0e5, 'comment', 'regular'],
      [0xf0e6, 'comments', 'regular', 'back filled'],
      [0xf0e7, 'bolt', 'solid'],
      [0xf110, 'spinner', 'solid'],
      [0xf111, 'circle', 'solid'],
      [0xf113, 'github-alt', 'brands'],
      [0xf11d, 'flag', 'regular'],
      [0xf11e, 'flag-checkered', 'solid'],
      [0xf124, 'location-arrow', 'solid'],
      [0xf128, 'question', 'solid'],
      [0xf129, 'info', 'solid'],
      [0xf12a, 'exclamation', 'solid'],
      [0xf140, 'bullseye', 'solid'],
      [0xf144, 'play-circle', 'solid'],
      [0xf14a, 'check-square', 'solid'],
      [0xf14b, 'pen-square', 'solid'],
      [0xf16a, 'youtube', 'brands'],
      [0xf173, 'tumblr', 'brands'],
      [0xf174, 'tumblr-square', 'brands'],
      [0xf179, 'apple', 'brands'],
      [0xf17a, 'windows', 'brands'],
      [0xf17b, 'android', 'brands'],
      [0xf17c, 'linux', 'brands'],
      [0xf17d, 'dribbble', 'brands'],
      [0xf184, 'gratipay', 'brands'],
      [0xf192, 'dot-circle', 'regular'],
      [0xf22d, 'genderless', 'solid'],
      [0xf2f1, 'sync-alt', 'solid'],
      [0xf3b5, 'itunes-note', 'brands'],
      [0xf3c5, 'map-marker-alt', 'solid'],
      [0xf542, 'project-diagram', 'solid'],
      [0xf5c0, 'star-half-alt', 'solid'],
    ],
  ],
];

const { values } = parseArgs({
  options: {
    twemoji: { type: 'string' },
    'emoji-data': { type: 'string' },
    'font-awesome': { type: 'string' },
    'font-awesome-4': { type: 'string' },
  },
});
const twemoji = values.twemoji;
const emojiData = values['emoji-data'];
const fontAwesome = values['font-awesome'];
const fontAwesome4 = values['font-awesome-4'];
if (!twemoji || !emojiData || !fontAwesome || !fontAwesome4) {
  console.error(
    'node tools/artwork/artwork.ts --twemoji <dir> --emoji-data <emoji.json> ' +
      '--font-awesome <dir> --font-awesome-4 <fontawesome-webfont.svg>',
  );
  process.exit(2);
}

const segmenter = new Intl.Segmenter('en', { granularity: 'grapheme' });
/** A row of emojis, one by one, each with its variation selector and joiners. */
const emojisOf = (row: string) => [...segmenter.segment(row)].map((part) => part.segment);

/** An emoji written out from its code points ("263A-FE0F"). */
const fromUnified = (unified: string) =>
  String.fromCodePoint(...unified.split('-').map((hex) => Number.parseInt(hex, 16)));

/** Its code points, each in lower-case hex. */
const codesOf = (emoji: string) =>
  [...emoji].map((char) => (char.codePointAt(0) ?? 0).toString(16));

/**
 * An emoji's picture's name here: its code points in lower-case hex, joined by "-", without its
 * variation selectors (FE0F), the rule core's `twemojiName` follows.
 */
const pictureName = (emoji: string) =>
  codesOf(emoji)
    .filter((code) => code !== 'fe0f')
    .join('-');

/**
 * Twemoji's own name for it: its selectors left out unless it has a joiner (200D), Twemoji's
 * rule; its eye in a speech bubble keeps none, though it has one.
 */
function twemojiFile(emoji: string): string | null {
  const codes = codesOf(emoji);
  const own = codes.includes('200d') ? codes.join('-') : pictureName(emoji);
  for (const name of [own, pictureName(emoji)]) {
    const file = join(twemoji as string, `${name}.svg`);
    if (existsSync(file)) return file;
  }
  return null;
}

interface DataEmoji {
  unified: string;
  category: string;
  sort_order: number;
}

// The emojis: emoji-datasource's (Emoji 12.1) but the skin tones' swatches, which Apple's
// keyboard and TradingView's panel don't show.
const data = (JSON.parse(readFileSync(emojiData, 'utf8')) as DataEmoji[]).filter(
  (item) => item.category !== 'Skin Tones',
);
const byEmoji = new Map(data.map((item) => [fromUnified(item.unified), item]));
const known = new Map([...byEmoji.keys()].map((emoji) => [pictureName(emoji), emoji]));

const faces = TRADINGVIEW_FACES.map(emojisOf);
if (faces.some((row) => row.length !== 9)) throw new Error("TradingView's rows are 9 emojis each");

const placed = new Set<string>();
const categories = EMOJI_CATEGORIES.map(({ id, name, groups }) => {
  const emojis: string[] = [];
  if (id === 'people') {
    for (const face of faces.flat()) {
      const emoji = known.get(pictureName(face));
      if (!emoji) throw new Error(`TradingView's ${face} isn't in emoji-datasource`);
      emojis.push(emoji);
      placed.add(emoji);
    }
  }
  for (const group of groups) {
    const members = data
      .filter((item) => item.category === group)
      .sort((a, b) => a.sort_order - b.sort_order);
    for (const item of members) {
      const emoji = fromUnified(item.unified);
      if (placed.has(emoji)) continue;
      emojis.push(emoji);
      placed.add(emoji);
    }
  }
  return { id, name, emojis };
});
const unplaced = data.filter((item) => !placed.has(fromUnified(item.unified)));
if (unplaced.length > 0) {
  throw new Error(`Emojis in no category: ${unplaced.map((item) => item.unified).join(', ')}`);
}

// Their pictures: each Twemoji file with a size of its own (36 px, its viewBox's), which a canvas
// needs to draw an SVG in some browsers; nothing else changed. Those of emojis no longer listed
// go.
mkdirSync(PICTURES, { recursive: true });
const wanted = new Set<string>();
for (const emoji of placed) {
  const name = pictureName(emoji);
  if (wanted.has(name)) throw new Error(`Two emojis share the picture ${name}`);
  wanted.add(name);
  const file = twemojiFile(emoji);
  if (!file) throw new Error(`No Twemoji picture for ${emoji} (${name})`);
  const svg = readFileSync(file, 'utf8').trim();
  if (!svg.startsWith('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36">')) {
    throw new Error(`Twemoji's ${name} isn't 36 by 36`);
  }
  writeFileSync(join(PICTURES, `${name}.svg`), `<svg width="36" height="36" ${svg.slice(5)}\n`);
}
for (const file of readdirSync(PICTURES)) {
  if (file.endsWith('.svg') && !wanted.has(file.slice(0, -4))) rmSync(join(PICTURES, file));
}

// The icons' glyphs: TradingView's 196 codes, each once.
const codes = TRADINGVIEW_ICONS.flatMap(([, icons]) => icons.map(([code]) => code));
if (codes.length !== 196 || new Set(codes).size !== codes.length) {
  throw new Error("TradingView's icons are 196 codes, each once");
}

// The icons' glyphs: each one path in a box 512 high (Font Awesome 5's em), as wide as its glyph.

/** A path's command, made absolute, with its numbers. */
interface Segment {
  command: string;
  args: number[];
}

const ARGUMENTS: Record<string, number> = { M: 2, L: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, T: 2, A: 7 };

/** An SVG path's commands, every one made absolute (relative ones from the point before). */
function absolute(d: string): Segment[] {
  const out: Segment[] = [];
  let at = 0;
  const skip = () => {
    while (at < d.length && /[\s,]/.test(d.charAt(at))) at++;
  };
  const number = () => {
    skip();
    const match = /^[-+]?(?:\d*\.\d+|\d+\.?)(?:[eE][-+]?\d+)?/.exec(d.slice(at));
    if (!match) throw new Error(`No number at ${at} of a path: ${d.slice(at, at + 20)}`);
    at += match[0].length;
    return Number(match[0]);
  };
  // An arc's two flags are single digits, which may touch what follows ("a8 8 0 016 6").
  const flag = () => {
    skip();
    const digit = d.charAt(at);
    if (digit !== '0' && digit !== '1') throw new Error(`No arc flag at ${at} of a path`);
    at++;
    return Number(digit);
  };
  let x = 0;
  let y = 0;
  let startX = 0;
  let startY = 0;
  let command = '';
  for (skip(); at < d.length; skip()) {
    const char = d.charAt(at);
    if (/[A-Za-z]/.test(char)) {
      command = char;
      at++;
    } else if (command === 'M' || command === 'm') {
      // Numbers after a move draw lines.
      command = command === 'M' ? 'L' : 'l';
    } else if (command === '' || command === 'Z' || command === 'z') {
      throw new Error(`A number without a command at ${at} of a path`);
    }
    const upper = command.toUpperCase();
    if (upper === 'Z') {
      out.push({ command: 'Z', args: [] });
      x = startX;
      y = startY;
      continue;
    }
    const count = ARGUMENTS[upper];
    if (count === undefined) throw new Error(`An unknown path command ${command}`);
    const args =
      upper === 'A'
        ? [number(), number(), number(), flag(), flag(), number(), number()]
        : Array.from({ length: count }, number);
    // A path's first move is absolute, even when it's written "m".
    const relative = command !== upper && out.length > 0;
    if (relative) {
      if (upper === 'H') args[0] = (args[0] ?? 0) + x;
      else if (upper === 'V') args[0] = (args[0] ?? 0) + y;
      else if (upper === 'A') {
        args[5] = (args[5] ?? 0) + x;
        args[6] = (args[6] ?? 0) + y;
      } else {
        for (let i = 0; i < args.length; i += 2) {
          args[i] = (args[i] ?? 0) + x;
          args[i + 1] = (args[i + 1] ?? 0) + y;
        }
      }
    }
    if (upper === 'H') x = args[0] ?? x;
    else if (upper === 'V') y = args[0] ?? y;
    else {
      x = args[args.length - 2] ?? x;
      y = args[args.length - 1] ?? y;
    }
    if (upper === 'M') {
      startX = x;
      startY = y;
    }
    out.push({ command: upper, args });
  }
  return out;
}

/**
 * A path moved by a scale and a shift on each axis (x × scaleX + shiftX, and the same for y),
 * the two scales of one size: an arc keeps its shape, and turns the other way when the path is
 * mirrored.
 */
function transformed(
  path: readonly Segment[],
  scaleX: number,
  shiftX: number,
  scaleY: number,
  shiftY: number,
): Segment[] {
  const mirrored = scaleX * scaleY < 0;
  const size = Math.abs(scaleX);
  return path.map(({ command, args }) => {
    if (command === 'H') return { command, args: [(args[0] ?? 0) * scaleX + shiftX] };
    if (command === 'V') return { command, args: [(args[0] ?? 0) * scaleY + shiftY] };
    if (command === 'A') {
      const [rx = 0, ry = 0, turn = 0, large = 0, sweep = 0, ex = 0, ey = 0] = args;
      return {
        command,
        args: [
          rx * size,
          ry * size,
          mirrored ? -turn : turn,
          large,
          mirrored ? 1 - sweep : sweep,
          ex * scaleX + shiftX,
          ey * scaleY + shiftY,
        ],
      };
    }
    return {
      command,
      args: args.map((value, i) =>
        i % 2 === 0 ? value * scaleX + shiftX : value * scaleY + shiftY,
      ),
    };
  });
}

/** A path's outlines, each from its move to before the next. */
function outlines(path: readonly Segment[]): Segment[][] {
  const out: Segment[][] = [];
  for (const segment of path) {
    if (segment.command === 'M' || out.length === 0) out.push([]);
    out[out.length - 1]?.push(segment);
  }
  return out;
}

/** A path written out, its numbers to a thousandth. */
function written(path: readonly Segment[]): string {
  const figure = (value: number) => {
    const text = String(Math.round(value * 1000) / 1000);
    return text === '-0' ? '0' : text;
  };
  return path.map(({ command, args }) => `${command}${args.map(figure).join(' ')}`).join('');
}

/** Font Awesome 5's glyph of that name and style: its one path and its box's width. */
function glyphOf(style: string, name: string): { width: number; path: string } {
  const svg = readFileSync(join(fontAwesome as string, style, `${name}.svg`), 'utf8');
  const box = /viewBox="0 0 (\d+) 512"/.exec(svg);
  const paths = [...svg.matchAll(/<path d="([^"]+)"/g)];
  const [first] = paths;
  if (!box?.[1] || paths.length !== 1 || !first?.[1]) {
    throw new Error(`Font Awesome's ${style} ${name} isn't one path 512 high`);
  }
  return { width: Number(box[1]), path: first[1] };
}

/**
 * Font Awesome 4.7.0's glyph of that code, from its SVG font (1,792 units an em, 1,536 above
 * the baseline, y upwards), in Font Awesome 5's box: 512 high, y downwards.
 */
function glyphOf4(code: number): { width: number; path: string } {
  const font = readFileSync(fontAwesome4 as string, 'utf8');
  const tag = [...font.matchAll(/<glyph\s[^>]*>/g)]
    .map((match) => match[0])
    .find((glyph) => glyph.includes(`unicode="&#x${code.toString(16)};"`));
  const d = tag && /\sd="([^"]+)"/.exec(tag)?.[1];
  const advance = tag && /horiz-adv-x="(\d+)"/.exec(tag)?.[1];
  if (!d || !advance) throw new Error(`Font Awesome 4.7.0 has no glyph ${code.toString(16)}`);
  const em = 512 / 1792;
  return {
    width: Math.round(Number(advance) * em * 100) / 100,
    path: written(transformed(absolute(d), em, 0, -em, 1536 * em)),
  };
}

/** A glyph changed to look as TradingView's (docs/SPEC.md §5.27, D5d1). */
function changed(
  name: string,
  change: Change,
  glyph: { width: number; path: string },
): { width: number; path: string } {
  if (change === 'mirrored') {
    return {
      width: glyph.width,
      path: written(transformed(absolute(glyph.path), -1, glyph.width, 1, 0)),
    };
  }
  // The regular glyph's front outline over the solid glyph's back shape: the solid glyph's two
  // shapes (front, back), with the regular glyph's hole in the front one.
  const regular = outlines(absolute(glyph.path));
  const solid = outlines(absolute(glyphOf('solid', name).path));
  const [front, back] = solid;
  const hole = regular[1];
  if (regular.length !== 3 || solid.length !== 2 || !front || !back || !hole) {
    throw new Error(`Font Awesome's ${name} isn't two shapes, one in front of the other`);
  }
  return { width: glyph.width, path: written([...front, ...hole, ...back]) };
}

const iconCategories = TRADINGVIEW_ICONS.map(([name, icons]) => ({
  name,
  icons: icons.map(([code, glyph, source, change]) => {
    const drawn =
      source === '4.7'
        ? glyphOf4(code)
        : change
          ? changed(glyph, change, glyphOf(source, glyph))
          : glyphOf(source, glyph);
    const from = source === '4.7' ? 'Font Awesome 4.7.0' : change ? `${source}, ${change}` : source;
    return { code, glyph, from, ...drawn };
  }),
}));

const header = (sources: string) =>
  [
    `// Made by tools/artwork/artwork.ts from ${sources}.`,
    "// Don't edit it by hand: change the tool and run it again.",
    '',
  ].join('\n');

const emojiModule = `${header('emoji-datasource 5.0.1 (MIT) and Twemoji 13.0.2')}
// Twemoji 13.0.2, Copyright 2019 Twitter, Inc and other contributors:
// https://github.com/twitter/twemoji. Graphics licensed under CC-BY 4.0:
// https://creativecommons.org/licenses/by/4.0/. Each file in apps/web/public/twemoji is
// Twemoji's, with a width and height of 36 added to it.

/**
 * The Icons panel's emojis, by category, in its tabs' order (docs/SPEC.md §5.27, D5d1): the
 * ${placed.size} of Emoji 12.1, each drawn with its Twemoji picture. Smiles & People starts with
 * TradingView's first 117, in its order; the rest follow Unicode's order until Apple's own list
 * is read (docs/SPEC.md §11). Each category's emojis are one string, separated by spaces.
 */
export const EMOJI_LIST = ${JSON.stringify(
  categories.map(({ id, name, emojis }) => ({ id, name, emojis: emojis.join(' ') })),
)} as const;
`;

const iconModule = `${header('Font Awesome Free 5.15.4')}
// Font Awesome Free 5.15.4 by @fontawesome - https://fontawesome.com License -
// https://fontawesome.com/license/free (Icons: CC BY 4.0, Fonts: SIL OFL 1.1, Code: MIT License)
// F046's glyph: Font Awesome 4.7.0 by @davegandy - http://fontawesome.io - @fontawesome License -
// http://fontawesome.io/license (Font: SIL OFL 1.1, CSS: MIT License). Copyright Dave Gandy 2016.
// The SIL Open Font License 1.1's text is in NOTICE.

/**
 * An icon: TradingView's code (Font Awesome 4.7's); its glyph's name; where the glyph is from
 * (Font Awesome 5's style, how it's changed to look as TradingView's, or Font Awesome 4.7.0);
 * its box's width (it's 512 high, Font Awesome 5's em); and its outline, to fill.
 */
export type IconEntry = readonly [
  code: number,
  glyph: string,
  from: string,
  width: number,
  path: string,
];

/** A category of the Icons panel's icons. */
export interface IconCategory {
  readonly name: string;
  readonly icons: readonly IconEntry[];
}

/**
 * The Icons panel's icons, by category, in TradingView's order (docs/SPEC.md §5.27, D5d1), each
 * outline Font Awesome Free 5.15.4's SVG (icons CC BY 4.0), unchanged but for F046 (Font Awesome
 * 4.7.0's), F0A7 (mirrored) and F0E6 (its back bubble filled), as TradingView draws them. The
 * brands' glyphs are their owners' trademarks, for the company, product or service each names.
 */
export const ICON_LIST: readonly IconCategory[] = [
${iconCategories
  .map(
    ({ name, icons }) =>
      `{ name: ${JSON.stringify(name)}, icons: [\n${icons
        .map(
          ({ code, glyph, from, width, path }) =>
            `[0x${code.toString(16)}, '${glyph}', '${from}', ${width}, '${path}'],`,
        )
        .join('\n')}\n] },`,
  )
  .join('\n')}
];
`;

writeFileSync(EMOJI_MODULE, emojiModule);
writeFileSync(ICON_MODULE, iconModule);
// In the repository's own format, so a second run changes nothing.
execFileSync(
  join(ROOT, 'node_modules', '.bin', 'biome'),
  ['format', '--write', EMOJI_MODULE, ICON_MODULE],
  {
    cwd: ROOT,
    stdio: 'inherit',
  },
);

const icons = iconCategories.reduce((sum, { icons: list }) => sum + list.length, 0);
console.log(
  `${placed.size} emojis in ${categories.length} categories (${relative(ROOT, PICTURES)}), ` +
    `${icons} icons in ${iconCategories.length}`,
);
