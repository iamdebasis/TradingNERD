import { EMOJI_LIST } from './drawingEmojis.ts';
import { ICON_LIST, type IconCategory, type IconEntry } from './drawingIcons.ts';

export type { IconCategory, IconEntry } from './drawingIcons.ts';

/**
 * The Icons group's emojis and icons (docs/SPEC.md §5.27, D5d1): the left toolbar's group after
 * the Annotation group (TradingView's Help Center, Drawing tools available, its image of August
 * 2026), and its panel's Emojis and Icons tabs (its Help Center, How to chart with emojis, its
 * images of September 2025). A placed one is a drawing of one point, its centre, with a size and
 * an angle (`DrawingGlyph` in drawings.ts), as the Charting Library's Emoji and Icon tools are
 * (their overrides: size 40, angle π/2). The emojis are drawn with Twemoji 13.0.2's pictures,
 * which the app serves itself, and the icons with Font Awesome's outlines (tools/artwork).
 */

/** A category of the Emojis tab: its id, its name (its section's title), its emojis in order. */
export interface EmojiCategory {
  readonly id: string;
  readonly name: string;
  readonly emojis: readonly string[];
}

/** The Emojis tab's categories, in its tabs' order (drawingEmojis.ts). */
export const EMOJI_CATEGORIES: readonly EmojiCategory[] = EMOJI_LIST.map(
  ({ id, name, emojis }) => ({
    id,
    name,
    emojis: emojis.split(' '),
  }),
);

/** The Icons tab's categories, in TradingView's order (drawingIcons.ts). */
export const ICON_CATEGORIES: readonly IconCategory[] = ICON_LIST;

const EMOJIS: ReadonlySet<string> = new Set(EMOJI_CATEGORIES.flatMap(({ emojis }) => emojis));

const ICONS: ReadonlyMap<number, IconEntry> = new Map(
  ICON_CATEGORIES.flatMap(({ icons }) => icons.map((icon) => [icon[0], icon] as const)),
);

/** One of the Emojis tab's emojis, written as the tab writes it (its selectors included). */
export function isEmoji(value: unknown): value is string {
  return typeof value === 'string' && EMOJIS.has(value);
}

/** One of the Icons tab's codes (TradingView's, Font Awesome 4.7's: 0xF118 a smile). */
export function isIcon(value: unknown): value is number {
  return typeof value === 'number' && ICONS.has(value);
}

/** An icon's glyph: its outline and its box (see `IconEntry`); none for a code not in the tab. */
export function iconOf(code: number): IconEntry | undefined {
  return ICONS.get(code);
}

/**
 * Icons named otherwise than by their glyph: F10C is Font Awesome 4's circle-o, drawn with
 * genderless's ring, as F22D, genderless itself, is (tools/artwork/README.md).
 */
const ICON_NAMES: ReadonlyMap<number, string> = new Map([[0xf10c, 'Circle outline']]);

/**
 * An icon's name, for its button in the Icons panel (ours: TradingView's buttons there aren't in
 * its images): its glyph's words ("arrow-left" is "Arrow left"), and "outline" after an outlined
 * one's, Font Awesome's regular glyphs and 4's "-o", so that the filled and the outlined thumbs-up,
 * star, heart and the rest, 12 pairs in the tab, are told apart. Each of the 196 has its own.
 */
export function iconName(code: number): string {
  const named = ICON_NAMES.get(code);
  const icon = ICONS.get(code);
  if (named || !icon) return named ?? 'Icon';
  const [, glyph, from] = icon;
  const outline = from.startsWith('regular') || glyph.endsWith('-o');
  const words = `${glyph.replace(/-o$/, '').replace(/-/g, ' ')}${outline ? ' outline' : ''}`;
  return words.charAt(0).toUpperCase() + words.slice(1);
}

/**
 * An emoji's picture's name, `/twemoji/<name>.svg`: its code points in lower-case hex, joined by
 * "-", without its variation selectors (FE0F), the rule tools/artwork names the files by.
 */
export function twemojiName(emoji: string): string {
  return [...emoji]
    .map((char) => (char.codePointAt(0) ?? 0).toString(16))
    .filter((code) => code !== 'fe0f')
    .join('-');
}

/** A new emoji: 😀 (the Charting Library's Emoji tool, emoji). */
export const DEFAULT_EMOJI = '😀';
/** A new icon: F118, a smile (its Icon tool, icon 61720). */
export const DEFAULT_ICON = 0xf118;
/** A new emoji's or icon's size, CSS px, whatever the chart's zoom (both tools' size, 40). */
export const GLYPH_SIZE = 40;
/** Upright (both tools' angle, π/2): the direction from its centre to its handle. */
export const GLYPH_ANGLE = Math.PI / 2;
/**
 * Its size stays within these, CSS px, its handle dragged in or out (ours: TradingView doesn't
 * say; provisional, docs/SPEC.md §11).
 */
export const MIN_GLYPH_SIZE = 10;
export const MAX_GLYPH_SIZE = 2_000;
/** The Signpost's Emoji pin's emoji at first: 🙂 (SignpostLineToolOverrides, emoji). */
export const PIN_EMOJI = '🙂';

/** An angle in radians as kept: the same direction, in (−π, π]. */
export function glyphAngle(angle: number): number {
  const turn = 2 * Math.PI;
  const within = angle % turn;
  if (within > Math.PI) return within - turn;
  if (within <= -Math.PI) return within + turn;
  return within;
}
