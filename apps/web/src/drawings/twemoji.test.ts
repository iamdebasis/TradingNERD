import { DEFAULT_EMOJI, EMOJI_CATEGORIES, PIN_EMOJI, twemojiName } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import { emojiSrc } from './icons';

/**
 * Twemoji's pictures in public/twemoji, as tools/artwork wrote them (docs/SPEC.md §5.27, D5d1):
 * one for each emoji of the Icons panel's Emojis tab, and no other, each a plain SVG that loads
 * nothing (docs/SECURITY.md: the browser loads nothing from outside). The folder is read as it is
 * now: Vite's import.meta.glob, cached by Vitest, kept a list of files from an earlier run
 * (19 December 2026).
 */
interface Files {
  readdirSync(path: URL): string[];
  readFileSync(path: URL, encoding: 'utf8'): string;
}
/** Node's files, which the web app's types (the browser's) leave out. */
const fs = (
  globalThis as unknown as { process: { getBuiltinModule(name: 'node:fs'): Files } }
).process.getBuiltinModule('node:fs');
const FOLDER = new URL('../../public/twemoji/', import.meta.url);
const pictures = new Map(
  fs
    .readdirSync(FOLDER)
    .map((name) => [`/twemoji/${name}`, fs.readFileSync(new URL(name, FOLDER), 'utf8')]),
);
const emojis = EMOJI_CATEGORIES.flatMap((category) => category.emojis);

describe('the emojis’ pictures (D5d1)', () => {
  it('has one for each emoji of the Emojis tab, and no other', () => {
    expect(emojis).toHaveLength(1738);
    const wanted = emojis.map(emojiSrc);
    // No two emojis share a picture.
    expect(new Set(wanted).size).toBe(emojis.length);
    expect([...pictures.keys()].sort()).toEqual([...wanted].sort());
    expect(pictures.has(emojiSrc(DEFAULT_EMOJI))).toBe(true);
    expect(pictures.has(emojiSrc(PIN_EMOJI))).toBe(true);
  });

  it('asks for each by its code points, without variation selectors', () => {
    expect(emojiSrc('😀')).toBe('/twemoji/1f600.svg');
    expect(emojiSrc('❤️')).toBe('/twemoji/2764.svg');
    expect(emojiSrc('🇺🇳')).toBe('/twemoji/1f1fa-1f1f3.svg');
    expect(emojiSrc('👩‍💻')).toBe(`/twemoji/${twemojiName('👩‍💻')}.svg`);
    expect(pictures.has('/twemoji/1f469-200d-1f4bb.svg')).toBe(true);
  });

  it('are plain 36-unit SVGs that load nothing and run nothing', () => {
    for (const [name, svg] of pictures) {
      const problems = [
        !svg.startsWith('<svg ') && 'not an SVG',
        !svg.includes('viewBox="0 0 36 36"') && 'not 36 units',
        /<script|<foreignObject|<image|<use\b|<style/i.test(svg) && 'an element that loads or runs',
        /\son[a-z]+\s*=|href\s*=|url\(|@import/i.test(svg) && 'a handler or a reference',
        svg.replaceAll('http://www.w3.org/2000/svg', '').includes('http') && 'an address',
      ].filter(Boolean);
      expect(problems, name).toEqual([]);
    }
  });
});
