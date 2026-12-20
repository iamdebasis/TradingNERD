import { type DrawingText, defaultDrawingStyle } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import { outlinePoints } from './notes';
import {
  type BarSpan,
  edgeOfPosition,
  onSignpost,
  positionAt,
  SIGNPOST,
  type SignpostInput,
  type SignpostParts,
  signpostParts,
  signpostTouches,
} from './signpost';
import type { Measure } from './textBox';

/**
 * TradingView's text widths in its image of a Signpost, CSS px; 6 px a character for any other.
 * "Buy the dip" at 12 px: its label 82 px wide outside, 80 inside, 8 px padding each side.
 */
const WIDTHS: Record<string, number> = { 'Buy the dip': 63.5 };
const measure: Measure = (text) => WIDTHS[text] ?? text.length * 6;

const PANE = { width: 800, height: 500 };
/** A bar from 200 down to 260 on the pane. */
const BAR: BarSpan = { high: 200, low: 260 };

function textOf(change: Partial<DrawingText> = {}): DrawingText {
  return { ...defaultDrawingStyle('signpost').text, ...change };
}

function partsOf(
  change: Partial<SignpostInput> = {},
  text: Partial<DrawingText> = { value: 'Buy the dip' },
): SignpostParts {
  return signpostParts({
    x: 300,
    bar: BAR,
    position: 50,
    size: PANE,
    text: textOf(text),
    family: 'sans-serif',
    measure,
    exact: false,
    pin: null,
    ...change,
  });
}

/** The box round an outline's points. */
function boundsOf(parts: SignpostParts) {
  const points = outlinePoints(parts.label.outline);
  const xs = points.map((point) => point.x);
  const ys = points.map((point) => point.y);
  return {
    left: Math.min(...xs),
    top: Math.min(...ys),
    right: Math.max(...xs),
    bottom: Math.max(...ys),
  };
}

describe('the Signpost’s height (D5c)', () => {
  it('puts its label that share of the way from its bar’s high to the pane’s top', () => {
    expect(edgeOfPosition(50, BAR, 500)).toBe(100);
    expect(edgeOfPosition(100, BAR, 500)).toBe(0);
    expect(edgeOfPosition(0, BAR, 500)).toBe(200);
    expect(positionAt(100, BAR, 500)).toBe(50);
    expect(positionAt(150, BAR, 500)).toBe(25);
  });

  it('puts it under its bar’s low, towards the pane’s bottom, below 0', () => {
    // From 260 to 500: 240 px of room.
    expect(edgeOfPosition(-50, BAR, 500)).toBe(380);
    expect(edgeOfPosition(-100, BAR, 500)).toBe(500);
    expect(positionAt(380, BAR, 500)).toBe(-50);
    expect(positionAt(320, BAR, 500)).toBe(-25);
  });

  it('goes over the bar while the pointer is over its low, measured from its high', () => {
    // At the low exactly, and between the high and the low: over it (the capture's rule).
    expect(positionAt(260, BAR, 500)).toBeGreaterThan(0);
    expect(positionAt(230, BAR, 500)).toBe(15);
    expect(positionAt(260.5, BAR, 500)).toBeLessThan(0);
  });

  it('keeps its position between -100 and 100', () => {
    expect(positionAt(-80, BAR, 500)).toBe(100);
    expect(positionAt(900, BAR, 500)).toBe(-100);
  });

  it('is measured from the pane’s middle off the bars', () => {
    expect(positionAt(100, null, 500)).toBe(60);
    expect(positionAt(400, null, 500)).toBe(-60);
    expect(edgeOfPosition(60, null, 500)).toBe(100);
    expect(edgeOfPosition(-60, null, 500)).toBe(400);
  });

  it('goes half way when its bar leaves it no room', () => {
    expect(positionAt(-10, { high: -20, low: -5 }, 500)).toBe(50);
    expect(positionAt(520, { high: 505, low: 510 }, 500)).toBe(-50);
  });
});

describe('the Signpost’s look (D5c)', () => {
  it('makes its label as TradingView’s: 80 × 24 inside for “Buy the dip” at 12 px, 82 × 26 with its border', () => {
    const parts = partsOf();
    const edge = parts.label.frame;
    if (!edge) throw new Error('no frame');
    // Its border's middle half a px outside its box.
    expect(edge.right - edge.left).toBe(81);
    expect(edge.bottom - edge.top).toBe(25);
    const bounds = boundsOf(parts);
    expect(bounds.right - bounds.left).toBeCloseTo(81, 6);
    expect(parts.label.border).toEqual({ color: SIGNPOST.edge, width: 1 });
    expect(parts.label.fill).toBe('#0F0F0F');
    expect(parts.label.shadow).toBe(false);
  });

  it('makes its label’s width even, one more when it would be odd, as TradingView’s text boxes', () => {
    // 65 px of text and 8 px each side: 81, made 82 inside, its border's middle 83 apart.
    const frame = partsOf({ measure: () => 65 }).label.frame;
    expect(frame && frame.right - frame.left).toBe(83);
    const even = partsOf({ measure: () => 64 }).label.frame;
    expect(even && even.right - even.left).toBe(81);
  });

  it('centres its label on its bar, its far edge at its position', () => {
    const parts = partsOf();
    const edge = parts.label.frame;
    if (!edge) throw new Error('no frame');
    // Its outside from 259 to 341 across, from 100 down: the far edge where 50% puts it.
    expect(edge.left - 0.5).toBe(259);
    expect(edge.right + 0.5).toBe(341);
    expect(edge.top - 0.5).toBe(100);
    expect(edge.bottom + 0.5).toBe(126);
    expect(parts.handle).toEqual({ x: 300, y: 100, point: 0, square: true });
    expect(parts.above).toBe(true);
  });

  it('runs its pole from 3 px over its bar’s high up to its label', () => {
    const parts = partsOf();
    expect(parts.pole).toEqual([
      { x: 300, y: 197 },
      { x: 300, y: 126 },
    ]);
  });

  it('hangs under its bar below 0, its pole from 3 px under its low', () => {
    const parts = partsOf({ position: -50 });
    const edge = parts.label.frame;
    if (!edge) throw new Error('no frame');
    // Its far edge, its bottom, at 380; its top 26 px up.
    expect(edge.bottom + 0.5).toBe(380);
    expect(edge.top - 0.5).toBe(354);
    expect(parts.pole).toEqual([
      { x: 300, y: 263 },
      { x: 300, y: 354 },
    ]);
    expect(parts.handle).toEqual({ x: 300, y: 380, point: 0, square: true });
    expect(parts.above).toBe(false);
  });

  it('keeps its label clear of its bar however low its position', () => {
    const over = partsOf({ position: 1 });
    expect(over.pole[1].y).toBe(197);
    expect(over.handle.y).toBe(197 - 26);
    const under = partsOf({ position: -1 });
    expect(under.pole[1].y).toBe(263);
    expect(under.handle.y).toBe(263 + 26);
  });

  it('stands its pole on the pane’s bottom off the bars, or hangs it from its top under the middle', () => {
    const over = partsOf({ bar: null, position: 60 });
    expect(over.pole[0]).toEqual({ x: 300, y: 500 });
    expect(over.handle.y).toBe(100);
    const under = partsOf({ bar: null, position: -60 });
    expect(under.pole[0]).toEqual({ x: 300, y: 0 });
    expect(under.handle.y).toBe(400);
  });

  it('writes its text centred, 12 px, its first line’s middle 6 + 0.55 × 12 under the box’s top', () => {
    const parts = partsOf();
    const { field } = parts;
    expect(field.lines).toEqual(['Buy the dip']);
    expect(field.align).toBe('center');
    expect(field.left + field.width / 2).toBe(300);
    expect(field.width).toBe(SIGNPOST.wrap);
    expect(field.wrapWidth).toBe(SIGNPOST.wrap);
    expect(field.lineHeight).toBe(15);
    expect(field.font).toBe('12px sans-serif');
    expect(field.color).toBe('#DBDBDB');
    // The box's inside from 101 down: 101 + 6 + 6.6.
    expect(field.top + field.lineHeight / 2).toBeCloseTo(113.6, 10);
    expect(field.placeholder).toBe(false);
  });

  it('breaks its text to fit 134 px, its lines its size and 3 px apart, the label as tall', () => {
    // 6 px a character: 22 fit in 134 px.
    const parts = partsOf({}, { value: 'aaaaaaaaaa bbbbbbbbbb cccccccccc' });
    expect(parts.field.lines).toEqual(['aaaaaaaaaa bbbbbbbbbb', 'cccccccccc']);
    const edge = parts.label.frame;
    if (!edge) throw new Error('no frame');
    // Two lines of 12 px, 3 between them, 6 over and under, and its border.
    expect(edge.bottom - edge.top + 1).toBe(12 + 3 + 12 + 12 + 2);
    // As wide as its widest line, padded and made even: 126 + 16 = 142, with its border 144.
    expect(edge.right - edge.left + 1).toBe(144);
  });

  it('writes a faint “Add text” with no text, as a Note does, and only with none while typed in', () => {
    const blank = partsOf({}, { value: '  ' });
    expect(blank.field.lines).toEqual(['Add text']);
    expect(blank.field.placeholder).toBe(true);
    const typed = partsOf({ exact: true }, { value: '  ' });
    expect(typed.field.lines).toEqual(['  ']);
    expect(typed.field.placeholder).toBe(false);
    const empty = partsOf({ exact: true }, { value: '' });
    expect(empty.field.placeholder).toBe(true);
  });

  it('uses its text’s size, Bold and Italic', () => {
    const parts = partsOf({}, { value: 'Hi', size: 20, bold: true, italic: true });
    expect(parts.field.font).toBe('italic bold 20px sans-serif');
    expect(parts.field.lineHeight).toBe(23);
  });

  it('takes the pointer on its label and by its pole, not beside them', () => {
    const parts = partsOf();
    expect(onSignpost(parts, { x: 300, y: 112 })).toBe(true);
    expect(onSignpost(parts, { x: 340, y: 101 })).toBe(true);
    expect(onSignpost(parts, { x: 304, y: 160 })).toBe(true);
    expect(onSignpost(parts, { x: 306, y: 160 })).toBe(false);
    expect(onSignpost(parts, { x: 360, y: 112 })).toBe(false);
    expect(onSignpost(parts, { x: 300, y: 205 })).toBe(false);
  });

  it('is in a box that its pole or label touches', () => {
    const parts = partsOf();
    expect(signpostTouches(parts, { left: 290, top: 150, right: 310, bottom: 160 })).toBe(true);
    expect(signpostTouches(parts, { left: 330, top: 90, right: 400, bottom: 110 })).toBe(true);
    expect(signpostTouches(parts, { left: 280, top: 105, right: 320, bottom: 120 })).toBe(true);
    expect(signpostTouches(parts, { left: 350, top: 90, right: 400, bottom: 110 })).toBe(false);
  });
});

describe('the Signpost’s Emoji pin (D5d1)', () => {
  const PIN = { emoji: '🙂', plate: '#2962FF' };

  it('has none while it’s off', () => {
    expect(partsOf().pin).toBeNull();
  });

  it('puts it under its label over the bar: 8 px of pole, a 35 px plate ringed 1 px, its emoji 32', () => {
    // At 80, the label's far edge 160 px up from the high (200), at 40; its near edge at 66.
    const parts = partsOf({ position: 80, pin: PIN });
    expect(parts.handle.y).toBe(40);
    expect(parts.pin).toEqual({
      centre: { x: 300, y: 66 + 8 + 1 + 35 },
      radius: 35,
      ring: 1,
      plate: '#2962FF',
      emoji: '🙂',
      size: 32,
    });
    // The pole runs on whole from its bar to the label, under the plate.
    expect(parts.pole).toEqual([
      { x: 300, y: 197 },
      { x: 300, y: 66 },
    ]);
  });

  it('keeps its label clear of its bar by the pin too: 80 px more', () => {
    // At 10 the label would stand 26 px over the pole's start (197): with its pin, 80 px higher.
    expect(partsOf({ position: 10 }).handle.y).toBe(197 - 26);
    const parts = partsOf({ position: 10, pin: PIN });
    expect(parts.handle.y).toBe(197 - 26 - 80);
    // The ring's far side on the pole's start.
    expect((parts.pin?.centre.y ?? 0) + 35 + 1).toBe(197);
  });

  it('puts it over its label under the bar, mirrored', () => {
    // At -50 the label's far edge half way from the low (260) to the bottom (500), at 380; its
    // near edge at 354.
    const parts = partsOf({ position: -50, pin: PIN });
    expect(parts.pin?.centre).toEqual({ x: 300, y: 354 - 44 });
    // Close to the bar, its ring's far side on the pole's start, 3 px under the low.
    const near = partsOf({ position: -5, pin: PIN });
    expect((near.pin?.centre.y ?? 0) - 35 - 1).toBe(263);
  });

  it('takes the pointer on its plate and ring, not beside them', () => {
    const parts = partsOf({ position: 80, pin: PIN });
    const centre = parts.pin?.centre ?? { x: 0, y: 0 };
    expect(onSignpost(parts, { x: centre.x + 30, y: centre.y })).toBe(true);
    expect(onSignpost(parts, { x: centre.x, y: centre.y + 35.5 })).toBe(true);
    expect(onSignpost(parts, { x: centre.x + 37, y: centre.y })).toBe(false);
    expect(onSignpost(partsOf({ position: 80 }), { x: centre.x + 30, y: centre.y })).toBe(false);
  });

  it('is in a box that touches its plate, its pole and label aside', () => {
    const parts = partsOf({ position: 80, pin: PIN });
    const { x, y } = parts.pin?.centre ?? { x: 0, y: 0 };
    const beside = (left: number) => ({ left, top: y - 5, right: left + 10, bottom: y + 5 });
    expect(signpostTouches(parts, beside(x + 30))).toBe(true);
    expect(signpostTouches(parts, beside(x + 37))).toBe(false);
    // By its edge at 45°, within its ring, and just past it.
    const reach = 35.5 / Math.SQRT2;
    const corner = (d: number) => ({ left: x + d, top: y + d, right: x + 50, bottom: y + 50 });
    expect(signpostTouches(parts, corner(reach))).toBe(true);
    expect(signpostTouches(parts, corner(36.5 / Math.SQRT2))).toBe(false);
  });
});
