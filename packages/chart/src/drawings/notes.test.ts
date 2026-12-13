import { type DrawingStyle, defaultDrawingStyle, type NoteTool } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import { distanceToSegment, type Pt, type Rect } from './geometry';
import {
  type Arc,
  boxAt,
  boxSide,
  CALLOUT,
  COMMENT,
  calloutOutline,
  circleOutline,
  FLAG,
  isArc,
  NOTE_BOX,
  NOTE_DOT,
  type NoteInput,
  type NoteParts,
  noteParts,
  noteTouches,
  type Outline,
  onBody,
  onNote,
  outlinePoints,
  PIN,
  PIN_TIP,
  PRICE_LABEL,
  PRICE_NOTE_LABEL,
  pinOutline,
  roundedRect,
  sweepOf,
  tipOutline,
} from './notes';
import type { Measure } from './textBox';

/**
 * TradingView's text widths in its images, CSS px, for the texts they show; 6 px a character for
 * any other. Each font asked for is kept, so a test can see which was measured.
 */
const WIDTHS: Record<string, number> = {
  // The Note's image, 2024: a 92 px box at 14 px, 8 px padding each side.
  'Hello there!': 76,
  // The Price note's images, 2026: 70 px outside for 8 characters at 12 px.
  '12345.67': 52,
  // The Comment's images: 56 px outside for "Text" at 16 px, 82 px for "Maybe?".
  Text: 30,
  'Maybe?': 55.75,
  // The Price label's image, 2025: 73 px outside for "144.89", bold, at 14 px.
  '144.89': 51,
  // A width between whole px, as a canvas measures most texts.
  'Odd width': 60.4,
};
const fonts: string[] = [];
const measure: Measure = (text, font) => {
  fonts.push(font);
  return WIDTHS[text] ?? text.length * 6;
};

const PANE = { width: 800, height: 500 };

/** A tool's defaults, with some of its text's changed. */
function styleOf(tool: NoteTool, text: Partial<DrawingStyle['text']> = {}): DrawingStyle {
  const style = defaultDrawingStyle(tool);
  return { ...style, text: { ...style.text, ...text } };
}

function partsOf(
  tool: NoteTool,
  points: Pt[],
  over: Partial<NoteInput> = {},
  text: Partial<DrawingStyle['text']> = {},
): NoteParts {
  const parts = noteParts(tool, {
    points,
    style: styleOf(tool, text),
    size: PANE,
    family: 'sans-serif',
    measure,
    price: '12345.67',
    exact: false,
    ...over,
  });
  if (!parts) throw new Error(`no ${tool}`);
  return parts;
}

/** An outline's box: its points' least and greatest x and y. */
function boundsOf(outline: Outline): Rect {
  const points = outlinePoints(outline);
  return {
    left: Math.min(...points.map((p) => p.x)),
    top: Math.min(...points.map((p) => p.y)),
    right: Math.max(...points.map((p) => p.x)),
    bottom: Math.max(...points.map((p) => p.y)),
  };
}

const sizeOf = (rect: Rect) => ({ width: rect.right - rect.left, height: rect.bottom - rect.top });

/** A body's outline as its border's outer edge shows it: grown by half its border's width. */
function outerOf(parts: NoteParts, body = 0): Rect {
  const item = parts.bodies[body];
  if (!item) throw new Error('no body');
  const half = (item.border?.width ?? 0) / 2;
  const rect = boundsOf(item.outline);
  return {
    left: rect.left - half,
    top: rect.top - half,
    right: rect.right + half,
    bottom: rect.bottom + half,
  };
}

const arcsOf = (outline: Outline): Arc[] => outline.filter(isArc);
const pointsOf = (outline: Outline): Pt[] => outline.filter((step): step is Pt => !isArc(step));

describe('boxSide (D5b)', () => {
  const from = { x: 100, y: 100 };
  const at = (degrees: number): Pt => ({
    x: 100 + 50 * Math.cos((degrees * Math.PI) / 180),
    y: 100 + 50 * Math.sin((degrees * Math.PI) / 180),
  });

  it('puts a box over, right of, under or left of the second point by the line, in whole degrees', () => {
    expect(boxSide(from, at(-90))).toBe('above');
    expect(boxSide(from, at(-135))).toBe('above');
    expect(boxSide(from, at(-45))).toBe('above');
    expect(boxSide(from, at(-44))).toBe('right');
    expect(boxSide(from, at(0))).toBe('right');
    expect(boxSide(from, at(44))).toBe('right');
    expect(boxSide(from, at(45))).toBe('below');
    expect(boxSide(from, at(135))).toBe('below');
    expect(boxSide(from, at(136))).toBe('left');
    expect(boxSide(from, at(180))).toBe('left');
    expect(boxSide(from, at(-136))).toBe('left');
  });

  it('rounds the angle to a whole degree first', () => {
    // -44.6° rounds to -45°: over it; 44.6° to 45°: under it.
    expect(boxSide(from, at(-44.6))).toBe('above');
    expect(boxSide(from, at(44.6))).toBe('below');
    expect(boxSide(from, at(-44.4))).toBe('right');
  });

  it('puts the box right of two points in one place', () => {
    expect(boxSide(from, from)).toBe('right');
  });

  it('places a box centred over or under its point, or starting or ending at it halfway down', () => {
    const p = { x: 200, y: 100 };
    expect(boxAt(p, 'above', 40, 20)).toEqual({ left: 180, top: 80, right: 220, bottom: 100 });
    expect(boxAt(p, 'below', 40, 20)).toEqual({ left: 180, top: 100, right: 220, bottom: 120 });
    expect(boxAt(p, 'right', 40, 20)).toEqual({ left: 200, top: 90, right: 240, bottom: 110 });
    expect(boxAt(p, 'left', 40, 20)).toEqual({ left: 160, top: 90, right: 200, bottom: 110 });
  });
});

describe('outlines (D5b)', () => {
  it('runs an arc clockwise or back the way asked, a whole turn kept whole', () => {
    expect(
      sweepOf({ cx: 0, cy: 0, r: 1, from: Math.PI, to: 1.5 * Math.PI, back: false }),
    ).toBeCloseTo(Math.PI / 2);
    expect(sweepOf({ cx: 0, cy: 0, r: 1, from: 0, to: 2 * Math.PI, back: false })).toBeCloseTo(
      2 * Math.PI,
    );
    // Back from 30° to 150°: the long way, over the top.
    const back = sweepOf({
      cx: 0,
      cy: 0,
      r: 1,
      from: Math.PI / 6,
      to: (5 * Math.PI) / 6,
      back: true,
    });
    expect(back).toBeCloseTo(-(4 * Math.PI) / 3);
  });

  it('gives an arc in pieces within 0.1 px of it', () => {
    for (const r of [2, 4, 8, 12, 40]) {
      const points = outlinePoints(circleOutline({ x: 0, y: 0 }, r));
      for (let i = 1; i < points.length; i++) {
        const a = points[i - 1] as Pt;
        const b = points[i] as Pt;
        expect(Math.hypot(a.x, a.y)).toBeCloseTo(r, 9);
        const middle = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        expect(r - Math.hypot(middle.x, middle.y)).toBeLessThanOrEqual(0.1);
      }
    }
  });

  it("keeps a box's corners no rounder than half its width or height", () => {
    const outline = roundedRect({ left: 0, top: 0, right: 10, bottom: 40 }, 8);
    expect(arcsOf(outline).map((step) => step.r)).toEqual([5, 5, 5, 5]);
    expect(sizeOf(boundsOf(outline))).toEqual({ width: 10, height: 40 });
  });

  it('rounds each corner by its own radius, top left first and on clockwise', () => {
    const outline = roundedRect({ left: 0, top: 0, right: 60, bottom: 40 }, [20, 10, 6, 2]);
    expect(arcsOf(outline).map((step) => [step.cx, step.cy, step.r])).toEqual([
      [20, 20, 20],
      [50, 10, 10],
      [54, 34, 6],
      [2, 38, 2],
    ]);
  });
});

describe('the Note (D5b)', () => {
  const a = { x: 100, y: 200 };
  const b = { x: 160, y: 150 };

  it('is a box 16 px wider and 12 px taller than its text, 92 × 26 for "Hello there!" at 14 px', () => {
    // TradingView's image of a Note, 2024, at 2.5 device px.
    const parts = partsOf('note', [a, b], {}, { value: 'Hello there!' });
    expect(sizeOf(boundsOf(parts.bodies[0]?.outline ?? []))).toEqual({ width: 92, height: 26 });
    expect(arcsOf(parts.bodies[0]?.outline ?? []).map((step) => step.r)).toEqual([4, 4, 4, 4]);
  });

  it('puts its box on the side its line runs to from its first point', () => {
    const box = (to: Pt) =>
      boundsOf(partsOf('note', [a, to], {}, { value: 'abc' }).bodies[0]?.outline ?? []);
    // 18 + 16 = 34 wide, 14 + 12 = 26 tall.
    expect(box({ x: 200, y: 200 })).toEqual({ left: 200, top: 187, right: 234, bottom: 213 });
    expect(box({ x: 100, y: 120 })).toEqual({ left: 83, top: 94, right: 117, bottom: 120 });
    expect(box({ x: 100, y: 280 })).toEqual({ left: 83, top: 280, right: 117, bottom: 306 });
    expect(box({ x: 20, y: 200 })).toEqual({ left: -14, top: 187, right: 20, bottom: 213 });
  });

  it('draws a line from its first point to its second, a dot 2 px round at the first, no ring', () => {
    const parts = partsOf('note', [a, b], {}, { value: 'x' });
    expect(parts.leader).toEqual({
      from: a,
      to: b,
      color: '#DBDBDB',
      dot: { at: a, radius: 2, ring: 0, color: '#DBDBDB' },
    });
  });

  it('lays its lines out 8 px in and 6 px down in its box, its size apart, the box as tall as they are', () => {
    const parts = partsOf('note', [a, { x: 200, y: 200 }], {}, { value: 'one\ntwo lines' });
    const field = parts.field;
    expect(field).toMatchObject({
      left: 200 + NOTE_BOX.padX,
      lines: ['one', 'two lines'],
      lineHeight: 14,
      width: 54,
      height: 28,
      placeholder: false,
    });
    const box = boundsOf(parts.bodies[0]?.outline ?? []);
    expect(sizeOf(box)).toEqual({ width: 54 + 16, height: 28 + 12 });
    expect(field?.top).toBe(box.top + NOTE_BOX.padY);
    // The field typed in goes over the whole box.
    expect(field?.box).toEqual(box);
  });

  it('shows "Add text" faint with no text, and while it is typed in only when it is empty', () => {
    expect(partsOf('note', [a, b], {}, { value: '  ' }).field).toMatchObject({
      lines: ['Add text'],
      placeholder: true,
    });
    expect(partsOf('note', [a, b], { exact: true }, { value: '' }).field).toMatchObject({
      lines: ['Add text'],
      placeholder: true,
    });
    // A line typed blank stays as typed.
    expect(partsOf('note', [a, b], { exact: true }, { value: 'a\n' }).field).toMatchObject({
      lines: ['a', ''],
      placeholder: false,
    });
  });

  it('fills its box with its background and edges it in its border, each when on, shadowed', () => {
    const plain = partsOf('note', [a, b], {}, { value: 'x' }).bodies[0];
    expect(plain).toMatchObject({ fill: '#2E2E2E', border: null, shadow: true });
    const edged = partsOf(
      'note',
      [a, b],
      {},
      {
        value: 'x',
        border: { on: true, color: '#4A4A4A' },
        background: { on: false, color: '#2E2E2E' },
      },
    ).bodies[0];
    expect(edged).toMatchObject({
      fill: null,
      border: { color: '#4A4A4A', width: 1 },
      shadow: true,
    });
    const bare = partsOf(
      'note',
      [a, b],
      {},
      { value: 'x', background: { on: false, color: '#2E2E2E' } },
    ).bodies[0];
    expect(bare).toMatchObject({ fill: null, border: null, shadow: false });
  });

  it('has a handle at each point, and needs both', () => {
    expect(partsOf('note', [a, b]).handles).toEqual([
      { ...a, point: 0, square: false },
      { ...b, point: 1, square: false },
    ]);
    const style = defaultDrawingStyle('note');
    const input = { style, size: PANE, family: 'f', measure, price: '', exact: false };
    expect(noteParts('note', { ...input, points: [a] })).toBeNull();
    expect(noteParts('note', { ...input, points: [] })).toBeNull();
  });
});

describe('the Price note (D5b)', () => {
  const a = { x: 100, y: 200 };

  it('writes its price in a label 70 × 26 outside for 8 characters at 12 px, corners 5 px round', () => {
    // TradingView's image of a Price note, 2026, at 2 device px.
    const parts = partsOf('price-note', [a, { x: 200, y: 200 }]);
    expect(sizeOf(outerOf(parts))).toEqual({ width: 70, height: 26 });
    const body = parts.bodies[0];
    expect(body?.border).toEqual({ color: '#2962FF', width: PRICE_NOTE_LABEL.border });
    expect(body?.fill).toBe('#2962FF');
    // Its path 4 px round, its border's outer edge 5.
    expect(arcsOf(body?.outline ?? []).map((step) => step.r + 1)).toEqual([5, 5, 5, 5]);
  });

  it("measures the price in its label's look and centres it there", () => {
    fonts.length = 0;
    const parts = partsOf('price-note', [a, { x: 200, y: 200 }], { price: '1.5' });
    expect(fonts[0]).toBe('12px sans-serif');
    // 18 px of text: round(18 + 16) = 34, even; the text 8 px in.
    const box = boundsOf(parts.bodies[0]?.outline ?? []);
    expect(sizeOf(box)).toEqual({ width: 34, height: 24 });
    expect(parts.price).toMatchObject({
      lines: ['1.5'],
      left: box.left + 8,
      top: box.top + PRICE_NOTE_LABEL.padY,
      color: '#FFFFFF',
      size: 12,
      font: '12px sans-serif',
    });
  });

  it('makes its label an even number of px wide, its price centred in it', () => {
    // 17 px of text: 33 px, made 34; the text half a px further in each side.
    const parts = partsOf('price-note', [a, { x: 200, y: 200 }], { price: 'abc' }, {});
    const box = boundsOf(parts.bodies[0]?.outline ?? []);
    expect(box.right - box.left).toBe(34);
    expect(parts.price?.left).toBe(box.left + 8);
    const odd = noteParts('price-note', {
      points: [a, { x: 200, y: 200 }],
      style: defaultDrawingStyle('price-note'),
      size: PANE,
      family: 'f',
      measure: () => 17,
      price: 'x',
      exact: false,
    });
    const oddBox = boundsOf(odd?.bodies[0]?.outline ?? []);
    expect(oddBox.right - oddBox.left).toBe(34);
    expect(odd?.price?.left).toBe(oddBox.left + 8.5);
  });

  it('puts its label on the side its line runs to, as a Note its box', () => {
    const label = (to: Pt) => boundsOf(partsOf('price-note', [a, to]).bodies[0]?.outline ?? []);
    expect(label({ x: 100, y: 120 })).toEqual({ left: 66, top: 96, right: 134, bottom: 120 });
    expect(label({ x: 30, y: 200 })).toEqual({ left: -38, top: 188, right: 30, bottom: 212 });
  });

  it("rings its dot 1 px in the chart's background, which cuts its line", () => {
    const parts = partsOf('price-note', [a, { x: 200, y: 150 }]);
    expect(parts.leader?.dot).toEqual({
      at: a,
      radius: NOTE_DOT.radius,
      ring: 1,
      color: '#2962FF',
    });
    expect(parts.leader?.color).toBe('#2962FF');
  });

  it("lays its text along its line as a trend line's, centred over it, and none with none", () => {
    const b = { x: 300, y: 200 };
    expect(partsOf('price-note', [a, b]).field).toBeNull();
    const field = partsOf('price-note', [a, b], {}, { value: 'Target' }).field;
    // 36 px of text centred on the 200 px line, a third of 14 px over it.
    expect(field).toMatchObject({ lines: ['Target'], left: 182, angle: 0, color: '#2962FF' });
    expect(field?.top).toBeCloseTo(200 - 14 / 3 - 14);
  });

  it('has a handle at each point', () => {
    const b = { x: 200, y: 150 };
    expect(partsOf('price-note', [a, b]).handles.map((h) => h.point)).toEqual([0, 1]);
  });
});

describe('the Pin (D5b)', () => {
  const p = { x: 400, y: 300 };

  it('stands a 24 × 30 marker on its point: a head 12 px round 18 px up, its sides on it', () => {
    const outline = pinOutline(p);
    const box = boundsOf(outline);
    // Within the 0.1 px its arcs' pieces keep to.
    expect(box.left).toBeCloseTo(388, 1);
    expect(box.right).toBeCloseTo(412, 1);
    expect(box.top).toBeCloseTo(270, 1);
    expect(box.bottom).toBe(300);
    // Each side touches the head: as far from its centre as its radius, square to it.
    const centre = { x: 400, y: 282 };
    const points = outlinePoints(outline);
    const tip = points[0] as Pt;
    const right = points[1] as Pt;
    const left = points[points.length - 1] as Pt;
    expect(tip).toEqual(p);
    for (const end of [right, left]) {
      expect(Math.hypot(end.x - centre.x, end.y - centre.y)).toBeCloseTo(PIN.radius, 9);
      expect(distanceToSegment(centre, tip, end)).toBeCloseTo(PIN.radius, 9);
    }
  });

  it('is in its color with a hole 5 px round in its head', () => {
    const marker = partsOf('pin', [p]).bodies[0];
    expect(marker?.fill).toBe('#2962FF');
    expect(marker?.holes).toEqual([circleOutline({ x: 400, y: 282 }, PIN.hole)]);
    expect(marker?.border).toBeNull();
  });

  it('puts its text in a box 236 × 38 for a line at 14 px, its bottom 43 px over the point', () => {
    // TradingView's image of a Pin, 2026: 236 × 38, its bottom 43.5 px over the point.
    const tip = partsOf('pin', [p], {}, { value: 'A pin' }).tip;
    const box = boundsOf(tip?.body.outline ?? []);
    // The caret reaches 10 px past the box, at the pin.
    expect(box).toEqual({ left: 282, top: 219, right: 518, bottom: 267 });
    expect(box.bottom - PIN_TIP.caretHeight).toBe(257);
    expect(p.y - (box.bottom - PIN_TIP.caretHeight)).toBe(43);
    expect(tip?.field).toMatchObject({ lines: ['A pin'], left: 282 + 12, color: '#DBDBDB' });
    // Each line's middle where a line 14 px tall, 12 px in, would have it.
    const field = tip?.field;
    expect((field?.top ?? 0) + (field?.lineHeight ?? 0) / 2).toBe(219 + 12 + 7);
  });

  it('breaks its text to fit 212 px, its lines 5 px apart', () => {
    // 6 px a character: 35 characters a line at most.
    const words = Array.from({ length: 12 }, () => 'word').join(' ');
    const tip = partsOf('pin', [p], {}, { value: words }).tip;
    expect(tip?.field.lines).toEqual([
      'word word word word word word word',
      'word word word word word',
    ]);
    const box = boundsOf(tip?.body.outline ?? []);
    // 2 × 14 + 24 + 5, and the caret.
    expect(box.bottom - PIN_TIP.caretHeight - box.top).toBe(57);
    expect(tip?.field.lineHeight).toBe(19);
  });

  it("goes under the pin, its caret on top, when it would come within 10 px of the pane's top", () => {
    // 10 px from the top stays over the pin: 43 + 38 + 10 = 91.
    const stays = boundsOf(
      partsOf('pin', [{ x: 400, y: 91 }], {}, { value: 'x' }).tip?.body.outline ?? [],
    );
    expect(stays.top).toBe(10);
    const high = { x: 400, y: 80 };
    const tip = partsOf('pin', [high], {}, { value: 'x' }).tip;
    const box = boundsOf(tip?.body.outline ?? []);
    expect(box.top).toBe(80 + 13 - PIN_TIP.caretHeight);
    expect(box.bottom).toBe(80 + 13 + 38);
    // The caret's tip, at the pin's x.
    const steps = pointsOf(tip?.body.outline ?? []);
    expect(steps).toContainEqual({ x: 400, y: 83 });
  });

  it("stays 10 px in from the pane's sides, with no caret within 24 px of one", () => {
    const near = partsOf('pin', [{ x: 60, y: 300 }], {}, { value: 'x' }).tip;
    const box = boundsOf(near?.body.outline ?? []);
    expect(box.left).toBe(10);
    // Still a caret: 60 px from the side.
    expect(box.bottom - box.top).toBe(48);
    const edge = partsOf('pin', [{ x: 20, y: 300 }], {}, { value: 'x' }).tip;
    const edgeBox = boundsOf(edge?.body.outline ?? []);
    expect(edgeBox.left).toBe(10);
    expect(edgeBox.bottom - edgeBox.top).toBe(38);
    // 24 px from the side has its caret; any nearer, none.
    const caretAt = (x: number) => {
      const tip = partsOf('pin', [{ x, y: 300 }], {}, { value: 'x' }).tip;
      const rect = boundsOf(tip?.body.outline ?? []);
      return rect.bottom - rect.top === 48;
    };
    expect(caretAt(24)).toBe(true);
    expect(caretAt(23.9)).toBe(false);
    expect(caretAt(776)).toBe(true);
    expect(caretAt(776.1)).toBe(false);
    const right = partsOf('pin', [{ x: 790, y: 300 }], {}, { value: 'x' }).tip;
    const rightBox = boundsOf(right?.body.outline ?? []);
    expect(rightBox.right).toBe(790);
    expect(rightBox.bottom - rightBox.top).toBe(38);
  });

  it('is never wider than the pane', () => {
    const tip = partsOf(
      'pin',
      [{ x: 100, y: 300 }],
      { size: { width: 200, height: 500 } },
      { value: 'x' },
    ).tip;
    const box = boundsOf(tip?.body.outline ?? []);
    expect(box.right - box.left).toBe(200);
  });

  it('shows "Add text" faint with no text', () => {
    expect(partsOf('pin', [p]).tip?.field).toMatchObject({
      lines: ['Add text'],
      placeholder: true,
    });
  });

  it('fills its text box with its background, its border when on, shadowed', () => {
    expect(partsOf('pin', [p]).tip?.body).toMatchObject({
      fill: '#2E2E2E',
      border: null,
      shadow: true,
    });
    const edged = partsOf('pin', [p], {}, { border: { on: true, color: '#4A4A4A' } }).tip?.body;
    expect(edged?.border).toEqual({ color: '#4A4A4A', width: 1 });
  });

  it('has one handle, at its point, and no field of its own', () => {
    const parts = partsOf('pin', [p], {}, { value: 'x' });
    expect(parts.handles).toEqual([{ ...p, point: 0, square: false }]);
    expect(parts.field).toBeNull();
  });

  it('puts the caret on the facing side, 12 px wide and 10 tall, at the pin', () => {
    const rect = { left: 0, top: 0, right: 100, bottom: 40 };
    expect(pointsOf(tipOutline(rect, 50, 'bottom'))).toEqual([
      { x: 56, y: 40 },
      { x: 50, y: 50 },
      { x: 44, y: 40 },
    ]);
    expect(pointsOf(tipOutline(rect, 50, 'top'))).toEqual([
      { x: 44, y: 0 },
      { x: 50, y: -10 },
      { x: 56, y: 0 },
    ]);
    expect(pointsOf(tipOutline(rect, 50, null))).toEqual([]);
  });
});

describe('the Callout (D5b)', () => {
  const b = { x: 400, y: 300 };

  it('centres a box 20 px wider and taller than its text on its second point, 8 px round', () => {
    // "abcde": 30 × 14.
    const parts = partsOf('callout', [b, b], {}, { value: 'abcde' });
    const box = boundsOf(parts.bodies[0]?.outline ?? []);
    expect(box).toEqual({ left: 375, top: 283, right: 425, bottom: 317 });
    expect(arcsOf(parts.bodies[0]?.outline ?? []).map((step) => step.r)).toEqual([8, 8, 8, 8]);
    expect(parts.field).toMatchObject({ left: 385, top: 293, width: 30, height: 14 });
    expect(parts.field?.box).toEqual(box);
  });

  it("points from the side its first point is past, its base 16 px wide on the box's middle", () => {
    // TradingView's image of a Callout, 2025: the base centred on the box's middle, ±8.4 px.
    const to = { x: 600, y: 310 };
    const outline = partsOf('callout', [to, b], {}, { value: 'abcde' }).bodies[0]?.outline ?? [];
    expect(pointsOf(outline)).toEqual([{ x: 425, y: 292 }, to, { x: 425, y: 308 }]);
    // No corner is lost.
    expect(arcsOf(outline)).toHaveLength(4);
    const above = calloutOutline({ left: 0, top: 0, right: 100, bottom: 40 }, { x: 30, y: -50 });
    expect(pointsOf(above)).toEqual([
      { x: 42, y: 0 },
      { x: 30, y: -50 },
      { x: 58, y: 0 },
    ]);
    const left = calloutOutline({ left: 0, top: 0, right: 100, bottom: 40 }, { x: -50, y: 30 });
    expect(pointsOf(left)).toEqual([
      { x: 0, y: 28 },
      { x: -50, y: 30 },
      { x: 0, y: 12 },
    ]);
    const below = calloutOutline({ left: 0, top: 0, right: 100, bottom: 40 }, { x: 70, y: 90 });
    expect(pointsOf(below)).toEqual([
      { x: 58, y: 40 },
      { x: 70, y: 90 },
      { x: 42, y: 40 },
    ]);
  });

  it('points from the whole straight part of a side too short for that base', () => {
    // 36 px tall: 20 px straight, more than 16; 30 px tall: 14, less.
    const tall = calloutOutline({ left: 0, top: 0, right: 100, bottom: 36 }, { x: 150, y: 18 });
    expect(pointsOf(tall)).toEqual([
      { x: 100, y: 10 },
      { x: 150, y: 18 },
      { x: 100, y: 26 },
    ]);
    // Exactly 16 px straight is too short: the base must be shorter than the side (32 px tall).
    const exact = calloutOutline({ left: 0, top: 0, right: 100, bottom: 32 }, { x: 150, y: 16 });
    expect(pointsOf(exact)).toEqual([{ x: 150, y: 16 }]);
    const narrow = calloutOutline({ left: 0, top: 0, right: 32, bottom: 100 }, { x: 16, y: 150 });
    expect(pointsOf(narrow)).toEqual([{ x: 16, y: 150 }]);
    const short = calloutOutline({ left: 0, top: 0, right: 100, bottom: 30 }, { x: 150, y: 15 });
    expect(pointsOf(short)).toEqual([{ x: 150, y: 15 }]);
    expect(arcsOf(short)).toHaveLength(4);
  });

  it('points from a corner in its place when its first point is past the corner', () => {
    const rect = { left: 0, top: 0, right: 100, bottom: 40 };
    const topRight = calloutOutline(rect, { x: 150, y: -30 });
    expect(pointsOf(topRight)).toEqual([
      { x: 92, y: 0 },
      { x: 150, y: -30 },
      { x: 100, y: 8 },
    ]);
    expect(arcsOf(topRight).map((step) => [step.cx, step.cy])).toEqual([
      [8, 8],
      [92, 32],
      [8, 32],
    ]);
    const bottomLeft = calloutOutline(rect, { x: -20, y: 60 });
    expect(pointsOf(bottomLeft)).toEqual([
      { x: 8, y: 40 },
      { x: -20, y: 60 },
      { x: 0, y: 32 },
    ]);
    const topLeft = calloutOutline(rect, { x: -1, y: -1 });
    expect(pointsOf(topLeft)).toEqual([
      { x: 0, y: 8 },
      { x: -1, y: -1 },
      { x: 8, y: 0 },
    ]);
    const bottomRight = calloutOutline(rect, { x: 101, y: 41 });
    expect(pointsOf(bottomRight)).toEqual([
      { x: 100, y: 32 },
      { x: 101, y: 41 },
      { x: 92, y: 40 },
    ]);
  });

  it('has no pointer when its first point is inside its box', () => {
    const outline = calloutOutline({ left: 0, top: 0, right: 100, bottom: 40 }, { x: 50, y: 20 });
    expect(pointsOf(outline)).toEqual([]);
    expect(arcsOf(outline)).toHaveLength(4);
  });

  it('with Text wrap is its wrap width and 20 px wide, its lines broken to fit, a handle setting it', () => {
    const value = 'one two three four five six';
    const parts = partsOf(
      'callout',
      [{ x: 100, y: 100 }, b],
      {},
      { value, wrap: true, wrapWidth: 70 },
    );
    // The box itself, without its pointer out to the first point: its four corners.
    const box = boundsOf(arcsOf(parts.bodies[0]?.outline ?? []));
    expect(parts.field?.box).toEqual(box);
    // As wide as its wrap width, wider than its widest line (60 px).
    expect(box.right - box.left).toBe(90);
    // 6 px a character: 11 characters a line at most.
    expect(parts.field?.lines).toEqual(['one two', 'three four', 'five six']);
    expect(parts.field?.wrapWidth).toBe(70);
    expect(parts.field?.width).toBe(70);
    expect(box.bottom - box.top).toBe(3 * 14 + 20);
    expect(parts.handles).toEqual([
      { x: 100, y: 100, point: 0, square: false },
      { x: box.right, y: b.y, point: 2, square: true },
    ]);
  });

  it('has one handle, at its first point: its box moves its second', () => {
    expect(partsOf('callout', [{ x: 100, y: 100 }, b]).handles).toEqual([
      { x: 100, y: 100, point: 0, square: false },
    ]);
  });

  it("is filled with its background and edged in its line's color and width", () => {
    expect(partsOf('callout', [{ x: 100, y: 100 }, b]).bodies[0]).toMatchObject({
      fill: '#0097A7B3',
      border: { color: '#0097A7', width: 2 },
      shadow: false,
    });
    expect(CALLOUT).toEqual({ pad: 10, radius: 8, base: 8 });
  });
});

describe('the Comment (D5b)', () => {
  const p = { x: 100, y: 300 };

  it('puts a balloon 56 × 42 outside for "Text" at 16 px over and right of its point', () => {
    // TradingView's images of a Comment, 2024 and 2025.
    const parts = partsOf('comment', [p], {}, { value: 'Text' });
    const outer = outerOf(parts);
    expect(sizeOf(outer)).toEqual({ width: 56, height: 42 });
    // Its path's bottom left corner on the point.
    const box = boundsOf(parts.bodies[0]?.outline ?? []);
    expect(box.left).toBe(100);
    expect(box.bottom).toBe(300);
    expect(sizeOf(outerOf(partsOf('comment', [p], {}, { value: 'Maybe?' })))).toEqual({
      width: 82,
      height: 42,
    });
  });

  it("rounds three corners half its height and the point's 2 px, edged 2 px", () => {
    const body = partsOf('comment', [p], {}, { value: 'Text' }).bodies[0];
    expect(arcsOf(body?.outline ?? []).map((step) => step.r)).toEqual([20, 20, 20, 2]);
    expect(body).toMatchObject({
      fill: '#2962FF',
      border: { color: '#2962FF', width: COMMENT.border },
    });
  });

  it('pads its text 12 px across and its size ÷ 1.3 down', () => {
    const parts = partsOf('comment', [p], {}, { value: 'Text', size: 20 });
    // round(20 / 1.3) = 15: 20 + 30 tall.
    const box = boundsOf(parts.bodies[0]?.outline ?? []);
    expect(box.bottom - box.top).toBe(50);
    expect(parts.field).toMatchObject({ left: 112, top: box.top + 15, lines: ['Text'] });
    expect(parts.field?.box).toEqual(box);
  });

  it('makes its width even', () => {
    // 5 characters: 30 + 24 = 54; 7: 42 + 24 = 66; an odd 55 made 56.
    const odd = noteParts('comment', {
      points: [p],
      style: defaultDrawingStyle('comment'),
      size: PANE,
      family: 'f',
      measure: () => 31,
      price: '',
      exact: false,
    });
    const box = boundsOf(odd?.bodies[0]?.outline ?? []);
    expect(box.right - box.left).toBe(56);
  });

  it("keeps one line's radius for several lines", () => {
    const body = partsOf('comment', [p], {}, { value: 'one\ntwo\nthree' }).bodies[0];
    const box = boundsOf(body?.outline ?? []);
    expect(box.bottom - box.top).toBe(3 * 16 + 24);
    expect(arcsOf(body?.outline ?? []).map((step) => step.r)).toEqual([20, 20, 20, 2]);
  });

  it('shows "Add text" faint with no text, and has one handle, at its point', () => {
    expect(partsOf('comment', [p], {}, { value: '' }).field).toMatchObject({
      lines: ['Add text'],
      placeholder: true,
    });
    expect(partsOf('comment', [p]).handles).toEqual([{ ...p, point: 0, square: false }]);
  });
});

describe('the Price label (D5b)', () => {
  const p = { x: 100, y: 300 };

  it('writes its price in a label 73 × 26 outside for "144.89" at 14 px, 8 px right and 14 over', () => {
    // TradingView's image of a Price label, 2025, at 2.5 device px.
    const parts = partsOf('price-label', [p], { price: '144.89' });
    const body = parts.bodies[0];
    const outline = body?.outline ?? [];
    // Its label without the tail: the four corners' arcs.
    const label = boundsOf(arcsOf(outline));
    const half = PRICE_LABEL.border / 2;
    expect(label.right - label.left + 2 * half).toBe(73);
    expect(label.bottom - label.top + 2 * half).toBe(26);
    expect(label.left - half - p.x).toBe(8);
    expect(p.y - (label.bottom + half)).toBe(14);
    expect(arcsOf(outline).map((step) => step.r)).toEqual([3, 3, 3, 3]);
    expect(body?.border).toEqual({ color: '#2962FF', width: 2 });
  });

  it('draws a tail from its bottom edge 5 to 12 px in down to the point', () => {
    const outline = partsOf('price-label', [p], { price: '144.89' }).bodies[0]?.outline ?? [];
    expect(pointsOf(outline)).toEqual([{ x: 100 + 9 + 12, y: 285 }, p, { x: 100 + 9 + 5, y: 285 }]);
  });

  it('writes the price bold in its text look, 10 px in and centred down', () => {
    fonts.length = 0;
    const parts = partsOf('price-label', [p], { price: '144.89' });
    expect(fonts[0]).toBe('bold 14px sans-serif');
    expect(parts.price).toMatchObject({
      lines: ['144.89'],
      left: 119,
      top: 300 - 15 - 24 + 5,
      color: '#FFFFFF',
      font: 'bold 14px sans-serif',
    });
  });

  it('rings a dot at its point in its line color', () => {
    expect(partsOf('price-label', [p]).dot).toEqual({
      at: p,
      radius: 2,
      ring: 1,
      color: '#2962FF',
    });
    expect(partsOf('price-label', [p]).leader).toBeNull();
  });
});

describe('the Flag mark (D5b)', () => {
  it('flies a pennant 16.8 × 10 with a 2.8 px notch 1 px right of a grey pole 19.2 px tall on its point', () => {
    const p = { x: 100, y: 300 };
    const parts = partsOf('flag-mark', [p]);
    const [pole, pennant] = parts.bodies;
    expect(pole?.fill).toBe('#808080');
    expect(boundsOf(pole?.outline ?? [])).toEqual({
      left: 99.5,
      top: 280.8,
      right: 100.5,
      bottom: 300,
    });
    expect(pennant?.fill).toBe('#2962FF');
    expect(pointsOf(pennant?.outline ?? [])).toEqual([
      { x: 101.5, y: 280.8 },
      { x: 101.5 + FLAG.width, y: 280.8 },
      { x: 101.5 + FLAG.width - FLAG.notch, y: 285.8 },
      { x: 101.5 + FLAG.width, y: 290.8 },
      { x: 101.5, y: 290.8 },
    ]);
    expect(parts.handles).toEqual([{ ...p, point: 0, square: false }]);
    expect(parts.field).toBeNull();
  });
});

describe("the notes' boxes on whole px (D5b)", () => {
  it("makes a Note's, a Callout's and a Price label's box a whole number of px wide", () => {
    const note = partsOf(
      'note',
      [
        { x: 100, y: 200 },
        { x: 200, y: 200 },
      ],
      {},
      { value: 'Odd width' },
    );
    // 60.4 + 16 = 76.4: 76.
    expect(note.bodies[0]?.frame).toEqual({ left: 200, top: 187, right: 276, bottom: 213 });
    const callout = partsOf(
      'callout',
      [
        { x: 100, y: 300 },
        { x: 200, y: 200 },
      ],
      {},
      { value: 'Odd width' },
    );
    // 60.4 + 20 = 80.4: 80, centred on 200.
    expect(callout.bodies[0]?.frame).toEqual({ left: 160, top: 183, right: 240, bottom: 217 });
    expect(callout.field?.box).toEqual(callout.bodies[0]?.frame);
    const label = partsOf('price-label', [{ x: 100, y: 300 }], { price: 'Odd width' });
    // 9 right of the point, 15 over it; 60.4 + 20 = 80.4: 80 wide, bold 14 + 10 tall.
    expect(label.bodies[0]?.frame).toEqual({ left: 109, top: 261, right: 189, bottom: 285 });
  });

  it('gives each body the box the painting puts on whole device px', () => {
    const comment = partsOf('comment', [{ x: 100, y: 300 }], {}, { value: 'Text' });
    expect(comment.bodies[0]?.frame).toEqual(comment.field?.box);
    const priceNote = partsOf('price-note', [
      { x: 100, y: 200 },
      { x: 200, y: 200 },
    ]);
    // Its path's box, 68 × 24 (70 × 26 outside its 2 px border).
    expect(priceNote.bodies[0]?.frame).toEqual({ left: 200, top: 188, right: 268, bottom: 212 });
    const pin = partsOf('pin', [{ x: 400, y: 300 }]);
    // Its marker has none; its text box is one.
    expect(pin.bodies[0]?.frame).toBeNull();
    // 236 × 38, its caret under it left out.
    expect(pin.tip?.body.frame).toEqual({ left: 282, top: 219, right: 518, bottom: 257 });
    const flag = partsOf('flag-mark', [{ x: 100, y: 300 }]);
    // The pole's, for the pole and the pennant alike.
    const pole = { left: 99.5, top: 280.8, right: 100.5, bottom: 300 };
    expect(flag.bodies.map((body) => body.frame)).toEqual([pole, pole]);
  });
});

describe('hits on the notes (D5b)', () => {
  it('takes the line within reach, the dot, and a body inside or within reach of its edge', () => {
    const parts = partsOf(
      'note',
      [
        { x: 100, y: 200 },
        { x: 200, y: 200 },
      ],
      {},
      { value: 'abc' },
    );
    expect(onNote(parts, { x: 150, y: 205 })).toBe(true);
    expect(onNote(parts, { x: 150, y: 206 })).toBe(false);
    // Inside the box, and 5 px past its right edge (234).
    expect(onNote(parts, { x: 220, y: 200 })).toBe(true);
    expect(onNote(parts, { x: 239, y: 200 })).toBe(true);
    expect(onNote(parts, { x: 240, y: 200 })).toBe(false);
  });

  it("takes a Price label's dot, and a Pin's marker with its hole", () => {
    const label = partsOf('price-label', [{ x: 100, y: 300 }]);
    expect(onNote(label, { x: 98, y: 305 })).toBe(true);
    const pin = partsOf('pin', [{ x: 400, y: 300 }]);
    expect(onNote(pin, { x: 400, y: 282 })).toBe(true);
    expect(onNote(pin, { x: 400, y: 330 })).toBe(false);
    // Its text isn't a part the pointer takes here: only while it shows (the engine's).
    expect(onNote(pin, { x: 300, y: 240 })).toBe(false);
  });

  it("reaches as far past a body's edge as half its border more", () => {
    const body = partsOf('comment', [{ x: 100, y: 300 }], {}, { value: 'Text' }).bodies[0];
    if (!body) throw new Error('no body');
    // Its bottom edge at 300, a 2 px border: 6 px reach.
    expect(onBody(body, { x: 120, y: 306 })).toBe(true);
    expect(onBody(body, { x: 120, y: 306.5 })).toBe(false);
  });

  it('is touched by a box through its line, round its dot, across an edge or inside a body', () => {
    const note = partsOf(
      'note',
      [
        { x: 100, y: 200 },
        { x: 200, y: 200 },
      ],
      {},
      { value: 'abc' },
    );
    expect(noteTouches(note, { left: 140, top: 190, right: 150, bottom: 210 })).toBe(true);
    expect(noteTouches(note, { left: 210, top: 195, right: 215, bottom: 198 })).toBe(true);
    expect(noteTouches(note, { left: 300, top: 300, right: 310, bottom: 310 })).toBe(false);
    const label = partsOf('price-label', [{ x: 100, y: 300 }]);
    expect(noteTouches(label, { left: 95, top: 295, right: 105, bottom: 305 })).toBe(true);
  });
});

describe("the notes' constants (D5b)", () => {
  it("hold TradingView's measured numbers", () => {
    expect(NOTE_BOX).toEqual({ padX: 8, padY: 6, radius: 4, border: 1 });
    expect(PIN).toEqual({ radius: 12, centre: 18, hole: 5, height: 30 });
    expect(PIN_TIP).toMatchObject({
      width: 236,
      pad: 12,
      spacing: 5,
      gap: 13,
      margin: 10,
      edge: 24,
    });
    expect(PRICE_LABEL).toMatchObject({ padX: 10, padY: 5, radius: 3, right: 9, up: 15 });
  });
});
