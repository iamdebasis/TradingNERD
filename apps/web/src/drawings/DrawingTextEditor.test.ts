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
  align: 'left',
  placeholder: false,
  box: null,
  gap: null,
  angle: 0,
  pivot: { x: 100, y: 50 },
  ...change,
});

/** Where a CSS matrix(a, b, c, d, e, f) takes a point. */
const matrixOf = (transform: string | undefined) => {
  const [a = 0, b = 0, c = 0, d = 0, e = 0, f = 0] = (
    /^matrix\((.*)\)$/.exec(transform ?? '')?.[1] ?? ''
  )
    .split(',')
    .map(Number);
  return ({ x, y }: { x: number; y: number }) => ({ x: a * x + c * y + e, y: b * x + d * y + f });
};

/** The style's declarations by name. */
const parsed = (style: string) =>
  Object.fromEntries(
    style.split('; ').map((rule) => {
      const at = rule.indexOf(': ');
      return [rule.slice(0, at), rule.slice(at + 2)];
    }),
  );

describe('the field a drawing’s text is typed in (D5a)', () => {
  it('puts its lines where the chart draws them, with room round them and for the caret', () => {
    const style = parsed(fieldStyle(field()));
    // Half its size round its lines, so their glyphs' descenders and accents aren't cut: the
    // field's box starts that far up and left of them.
    expect([style.left, style.top, style.width, style.height]).toEqual([
      '93px',
      '43px',
      '80px',
      '17px',
    ]);
    // The padding's right is the room for the caret too: the size, rounded up.
    expect(style.padding).toBe('7px 21px 7px 7px');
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

  it('turns a line’s field round the point the chart turns its text round, placed by the turn alone', () => {
    const level = parsed(fieldStyle(field()));
    expect(level.transform).toBeUndefined();
    expect(level['transform-origin']).toBeUndefined();
    // A vertical line's text, read upwards from its foot at (90, 80). The page puts a turned
    // box's own place on a whole device px, off the chart's text by up to half a device px
    // (measured 2026-12-07), so the box is at the pane's top left and its transform does it all.
    const style = parsed(fieldStyle(field({ angle: -Math.PI / 2, pivot: { x: 90, y: 80 } })));
    expect([style.left, style.top, style['transform-origin']]).toEqual(['0px', '0px', '0px 0px']);
    // Its first line starts 7 px in and down in the box (its room round the lines), and the turn
    // takes it where the chart starts drawing it: (100, 50) turned a quarter round (90, 80),
    // against the clock, is (60, 70); the line runs up from there.
    const move = matrixOf(style.transform);
    expect(move({ x: 7, y: 7 }).x).toBeCloseTo(60, 9);
    expect(move({ x: 7, y: 7 }).y).toBeCloseTo(70, 9);
    expect(move({ x: 17, y: 7 }).x).toBeCloseTo(60, 9);
    expect(move({ x: 17, y: 7 }).y).toBeCloseTo(60, 9);
  });

  it('moves its lines onto the chart’s baseline by the shift given, its box where it is', () => {
    // The page's baseline a CSS px under the chart's (14 px text at 2×, measured): up 1 px.
    const up = parsed(fieldStyle(field(), -1));
    expect(up.padding).toBe('6px 21px 8px 7px');
    expect([up.left, up.top, up.height]).toEqual(['93px', '43px', '17px']);
    // Half a px over it: down half a px.
    expect(parsed(fieldStyle(field(), 0.5)).padding).toBe('7.5px 21px 6.5px 7px');
    // A turned field's lines move across it, in its own turned frame.
    expect(parsed(fieldStyle(field({ angle: 0.3 }), -1)).padding).toBe('6px 21px 8px 7px');
    // Never less than no padding: a Text's box padded 4 px, the shift 5 px.
    const box = { left: 96, top: 46, right: 196, bottom: 71 };
    expect(parsed(fieldStyle(field({ box, wrapWidth: 92, breakWords: true }), 5)).padding).toBe(
      '9px 4px 0px 4px',
    );
  });

  it('shows the placeholder at half its text’s color, its own opacity too', () => {
    expect(parsed(fieldStyle(field()))['--placeholder']).toBe('rgba(41, 98, 255, 0.5)');
    expect(parsed(fieldStyle(field({ color: '#FF000080' })))['--placeholder']).toBe(
      'rgba(255, 0, 0, 0.251)',
    );
  });
});
