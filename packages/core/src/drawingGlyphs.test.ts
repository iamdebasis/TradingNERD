import { describe, expect, it } from 'vitest';
import {
  DEFAULT_EMOJI,
  DEFAULT_ICON,
  EMOJI_CATEGORIES,
  GLYPH_ANGLE,
  GLYPH_SIZE,
  glyphAngle,
  ICON_CATEGORIES,
  iconName,
  iconOf,
  isEmoji,
  isIcon,
  MAX_GLYPH_SIZE,
  MIN_GLYPH_SIZE,
  PIN_EMOJI,
  twemojiName,
} from './drawingGlyphs.ts';

describe('the Icons panel’s emojis and icons (D5d1)', () => {
  it('lists 1,738 emojis in the Emojis tab’s 8 categories, none twice', () => {
    expect(EMOJI_CATEGORIES.map(({ id, name }) => `${id} ${name}`)).toEqual([
      'people Smiles & People',
      'nature Animals & Nature',
      'food Food & Drink',
      'activity Activity',
      'travel Travel & Places',
      'objects Objects',
      'symbols Symbols',
      'flags Flags',
    ]);
    const all = EMOJI_CATEGORIES.flatMap(({ emojis }) => emojis);
    expect(all).toHaveLength(1_738);
    expect(new Set(all).size).toBe(all.length);
    expect(all.every((emoji) => emoji.length > 0 && !/\s/.test(emoji))).toBe(true);
  });

  it('starts Smiles & People with TradingView’s faces, in its order', () => {
    // Its Help Center's picture of the panel (How to chart with emojis, September 2025), which
    // is Apple's keyboard order.
    expect(EMOJI_CATEGORIES[0]?.emojis.slice(0, 12).join(' ')).toBe(
      '😀 😃 😄 😁 😆 😅 😂 🤣 ☺️ 😊 😇 🙂',
    );
  });

  it('lists TradingView’s 196 icons in its 7 categories, none twice', () => {
    // The Charting Library's picture of its Icons tab.
    expect(ICON_CATEGORIES.map(({ name, icons }) => `${name} ${icons.length}`)).toEqual([
      'Arrows 49',
      'Currency 9',
      'Gestures and smileys 14',
      'Nature 7',
      'Objects 51',
      'Special 1',
      'Symbols and flags 65',
    ]);
    const codes = ICON_CATEGORIES.flatMap(({ icons }) => icons.map(([code]) => code));
    expect(new Set(codes).size).toBe(196);
  });

  it('names each icon its own way, an outlined one apart from a filled one', () => {
    const codes = ICON_CATEGORIES.flatMap(({ icons }) => icons.map(([code]) => code));
    const names = codes.map(iconName);
    expect(new Set(names).size).toBe(196);
    expect(iconName(0xf062)).toBe('Arrow up');
    expect(iconName(0xf053)).toBe('Chevron left');
    // Font Awesome's solid and regular thumbs-up, Font Awesome 4's thumbs-up and thumbs-o-up.
    expect(iconName(0xf164)).toBe('Thumbs up');
    expect(iconName(0xf087)).toBe('Thumbs up outline');
    expect(iconName(0xf0e6)).toBe('Comments outline');
    // Font Awesome 4.7.0's own check-square-o.
    expect(iconName(0xf046)).toBe('Check square outline');
    // Two thick rings: Font Awesome 4's circle-o and genderless.
    expect(iconName(0xf10c)).toBe('Circle outline');
    expect(iconName(0xf22d)).toBe('Genderless');
    expect(iconName(0)).toBe('Icon');
  });

  it('draws each icon from one outline in a box 512 high, as wide as its glyph', () => {
    for (const { icons } of ICON_CATEGORIES) {
      for (const [code, glyph, , width, path] of icons) {
        expect(iconOf(code)?.[1]).toBe(glyph);
        expect(width).toBeGreaterThan(0);
        expect(width).toBeLessThanOrEqual(640);
        expect(path).toMatch(/^M[\d.-]/);
        expect(path).toMatch(/^[MLHVCSQTAZmlhvcsqtaz\d.,\s-]+$/);
      }
    }
    expect(iconOf(0xf118)?.slice(0, 4)).toEqual([0xf118, 'smile', 'regular', 496]);
    expect(iconOf(0)).toBeUndefined();
  });

  it('knows its own emojis and icons only, written as the tabs write them', () => {
    expect([isEmoji(DEFAULT_EMOJI), isEmoji(PIN_EMOJI), isEmoji('🚀'), isEmoji('☺️')]).toEqual([
      true,
      true,
      true,
      true,
    ]);
    // Without its selector, a letter, two emojis, a number.
    expect([isEmoji('☺'), isEmoji('a'), isEmoji('😀😀'), isEmoji(1)]).toEqual([
      false,
      false,
      false,
      false,
    ]);
    expect([isIcon(DEFAULT_ICON), isIcon(0xf053), isIcon(0), isIcon(0xf118 + 0.5)]).toEqual([
      true,
      true,
      false,
      false,
    ]);
    expect(isIcon('61720')).toBe(false);
  });

  it('names an emoji’s picture by its code points, its selectors left out', () => {
    expect(twemojiName('😀')).toBe('1f600');
    expect(twemojiName('☺️')).toBe('263a');
    expect(twemojiName('👨‍🦰')).toBe('1f468-200d-1f9b0');
    expect(twemojiName('🏳️‍🌈')).toBe('1f3f3-200d-1f308');
    expect(twemojiName('🇺🇸')).toBe('1f1fa-1f1f8');
  });

  it('starts an emoji and an icon as the Charting Library’s tools: 😀, a smile, 40 px, upright', () => {
    expect([DEFAULT_EMOJI, DEFAULT_ICON, GLYPH_SIZE, GLYPH_ANGLE, PIN_EMOJI]).toEqual([
      '😀',
      61720,
      40,
      Math.PI / 2,
      '🙂',
    ]);
    expect(MIN_GLYPH_SIZE).toBeLessThan(GLYPH_SIZE);
    expect(MAX_GLYPH_SIZE).toBeGreaterThan(GLYPH_SIZE);
  });

  it('keeps an angle as the same direction, in (−π, π]', () => {
    expect(glyphAngle(Math.PI / 2)).toBe(Math.PI / 2);
    expect(glyphAngle(0)).toBe(0);
    expect(glyphAngle(-1)).toBe(-1);
    expect(glyphAngle(Math.PI)).toBe(Math.PI);
    expect(glyphAngle(-Math.PI)).toBe(Math.PI);
    expect(glyphAngle((5 * Math.PI) / 2)).toBeCloseTo(Math.PI / 2, 12);
    expect(glyphAngle((-3 * Math.PI) / 2)).toBeCloseTo(Math.PI / 2, 12);
    expect(glyphAngle(7)).toBeCloseTo(7 - 2 * Math.PI, 12);
  });
});
