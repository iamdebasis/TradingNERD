import type { TextField } from '@tradingnerd/chart';
import { describe, expect, it } from 'vitest';
import { fieldStyle, TYPING_CARET } from './DrawingTextEditor';

/** A field as the chart lays one out: a line of 14 px text at (100, 50). */
const field = (change: Partial<TextField> = {}): TextField => ({
  left: 100,
  top: 50,
  width: 80,
  height: 17,
  lines: ['Hello'],
  lineHeight: 17,
  font: '14px Trebuchet MS',
  size: 14,
  color: '#2962FF',
  wrapWidth: null,
  breakWords: false,
  placeholder: false,
  box: null,
  gap: null,
  ...change,
});

/** The style's declarations by name. */
const parsed = (style: string) =>
  Object.fromEntries(
    style.split('; ').map((rule) => {
      const at = rule.indexOf(': ');
      return [rule.slice(0, at), rule.slice(at + 2)];
    }),
  );

describe('the field a drawing’s text is typed in (D5a)', () => {
  it('puts its lines where the chart draws them, with room after them for the caret', () => {
    const style = parsed(fieldStyle(field()));
    expect([style.left, style.top, style.width, style.height]).toEqual([
      '100px',
      '50px',
      '80px',
      '17px',
    ]);
    // The padding's right is the room for the caret: the size, rounded up.
    expect(style.padding).toBe('0px 14px 0px 0px');
    expect([style.font, style['line-height'], style.color]).toEqual([
      '14px Trebuchet MS',
      '17px',
      '#2962FF',
    ]);
    expect([style['white-space'], style['overflow-wrap']]).toEqual(['pre', 'normal']);
    expect(style['caret-color']).toBe(TYPING_CARET);
  });

  it('covers a Text’s box, padded to its lines, and wraps at its wrap width', () => {
    const box = { left: 96, top: 46, right: 196, bottom: 71 };
    const style = parsed(fieldStyle(field({ box, wrapWidth: 92, breakWords: true })));
    expect([style.left, style.top, style.width]).toEqual(['96px', '46px', '92px']);
    expect(style.padding).toBe('4px 4px 4px 4px');
    expect([style['white-space'], style['overflow-wrap']]).toEqual(['pre-wrap', 'break-word']);
  });

  it('shows the placeholder at half its text’s color, its own opacity too', () => {
    expect(parsed(fieldStyle(field()))['--placeholder']).toBe('rgba(41, 98, 255, 0.5)');
    expect(parsed(fieldStyle(field({ color: '#FF000080' })))['--placeholder']).toBe(
      'rgba(255, 0, 0, 0.251)',
    );
  });
});
