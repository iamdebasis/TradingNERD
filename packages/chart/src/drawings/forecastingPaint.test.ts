import {
  DEFAULT_GHOST,
  DEFAULT_PATTERN,
  defaultDrawingStyle,
  type PatternBar,
} from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import { patternGuides, patternParts } from './barsPattern';
import { drawPattern } from './barsPatternPaint';
import { forecastParts, forecastWords } from './forecast';
import { drawForecast } from './forecastPaint';
import type { Pt } from './geometry';
import type { GhostBar, GhostParts } from './ghostFeed';
import { candleSizes, drawGhost } from './ghostFeedPaint';
import { sectorParts } from './sector';
import { drawSector } from './sectorPaint';

/** What the Position forecast, Bars pattern, Ghost feed and Sector paint, in which order (D9b). */

/** Writes down what's drawn, in CSS px, with the look set at each fill, stroke and text. */
class Recorder {
  calls: string[] = [];
  fillStyle: string | { stops: string[] } = '';
  strokeStyle = '';
  lineWidth = 1;
  lineCap = 'butt';
  lineJoin = 'miter';
  lineDashOffset = 0;
  font = '';
  textAlign = '';
  textBaseline = '';
  private path: string[] = [];
  private move = { x: 0, y: 0 };
  private saved: { x: number; y: number }[] = [];
  private readonly scale: number;
  constructor(scale: number) {
    this.scale = scale;
  }
  getTransform() {
    return { a: this.scale, d: this.scale };
  }
  save() {
    this.saved.push({ ...this.move });
  }
  restore() {
    this.move = this.saved.pop() ?? { x: 0, y: 0 };
  }
  translate(x: number, y: number) {
    this.move = { x: this.move.x + x, y: this.move.y + y };
  }
  setLineDash() {}
  beginPath() {
    this.path = [];
  }
  closePath() {
    this.path.push('Z');
  }
  moveTo(x: number, y: number) {
    this.path.push(`M${this.at(x, y)}`);
  }
  lineTo(x: number, y: number) {
    this.path.push(`L${this.at(x, y)}`);
  }
  arc(x: number, y: number, r: number) {
    this.path.push(`O${this.at(x, y)} r${round(r)}`);
  }
  arcTo(x: number, y: number, _x: number, _y: number, r: number) {
    this.path.push(`(${this.at(x, y)} r${r}`);
  }
  bezierCurveTo(...at: number[]) {
    this.path.push(`C${this.at(at[4] as number, at[5] as number)}`);
  }
  rect(x: number, y: number, width: number, height: number) {
    this.path.push(`${this.at(x, y)} ${round(width)}x${round(height)}`);
  }
  roundRect(x: number, y: number, width: number, height: number, r: number) {
    this.path.push(`${this.at(x, y)} ${round(width)}x${round(height)} r${r}`);
  }
  createRadialGradient(...at: number[]) {
    const stops: string[] = [`circle ${at.map(round)}`];
    return { stops, addColorStop: (at: number, color: string) => stops.push(`${at} ${color}`) };
  }
  fillRect(x: number, y: number, width: number, height: number) {
    this.calls.push(`box ${this.fillStyle} ${this.at(x, y)} ${round(width)}x${round(height)}`);
  }
  fill(rule = '') {
    const look =
      typeof this.fillStyle === 'string' ? this.fillStyle : this.fillStyle.stops.join('; ');
    this.calls.push(`fill${rule && ` ${rule}`} ${look} ${this.path.join(' ')}`);
  }
  stroke() {
    this.calls.push(`stroke ${this.strokeStyle} ${this.lineWidth} ${this.path.join(' ')}`);
  }
  fillText(text: string, x: number, y: number) {
    this.calls.push(`text ${this.fillStyle} ${this.font} "${text}" ${this.at(x, y)}`);
  }
  private at(x: number, y: number): string {
    return `${round(x + this.move.x)},${round(y + this.move.y)}`;
  }
}

const round = (value: number) => Math.round(value * 1000) / 1000 + 0;
const p = (x: number, y: number): Pt => ({ x, y });

function painted(draw: (ctx: CanvasRenderingContext2D) => void, scale = 2): string[] {
  const recorder = new Recorder(scale);
  draw(recorder as unknown as CanvasRenderingContext2D);
  return recorder.calls;
}

describe('painting a Position forecast', () => {
  const parts = (close: number | null) => {
    const anchors: [{ time: number; price: number }, { time: number; price: number }] = [
      { time: 0, price: 13 },
      { time: 864_000, price: 12 },
    ];
    const price = (value: number) => String(value);
    return forecastParts(
      {
        points: [p(100.2, 100), p(400, 200)],
        anchors,
        close,
        size: { width: 1000, height: 500 },
        style: defaultDrawingStyle('position-forecast'),
        family: 'Inter',
        measure: () => 60,
      },
      forecastWords(...anchors, price, price, () => 'date'),
    );
  };
  const draw = (close: number | null, background = '#0F0F0F') =>
    painted((ctx) => drawForecast(ctx, parts(close), background));

  it('puts the curve under the dots, the arrow over them, then the labels, then the result', () => {
    const kinds = draw(11.9).map((call) => call.split(' ').slice(0, 2).join(' '));
    expect(kinds).toEqual([
      'stroke #2962FF',
      'fill #FFFFFF',
      'fill #FFFFFF',
      'fill rgba(41,',
      // The source's: its box, its border over that, its two lines.
      'fill #2962FFE6',
      'stroke #2962FFE6',
      'text #FFFFFF',
      'text #FFFFFF',
      // The target's, with the clock.
      'fill #2962FFE6',
      'stroke #2962FFE6',
      'text #FFFFFF',
      'text #FFFFFF',
      'text #FFFFFF',
      'fill evenodd',
      // SUCCESS, its bar, its word and its check.
      'fill #4CAF50E6',
      'text #FFFFFF',
      'fill #FFFFFF',
    ]);
    // With no result yet, none of its bar.
    expect(draw(null)).toHaveLength(14);
  });

  it('has 6 px dots, white on a dark chart, black on a light one', () => {
    expect(draw(null)[1]).toBe('fill #FFFFFF O100.2,100 r3');
    expect(draw(null, '#FFFFFF')[1]).toBe('fill #000000 O100.2,100 r3');
  });

  it('has a box with its pointer in one, on whole device pixels, a 2 px border round it', () => {
    const [box, border] = draw(null).slice(4, 6);
    // From 80.2 to 80: a whole px of the screen's two a CSS px.
    const outline = 'M83,57 (152,57 r3 (152,89 r3 L105,89 L100,94 L95,89 (80,89 r3 (80,57 r3 Z';
    expect(box).toBe(`fill #2962FFE6 ${outline}`);
    expect(border).toBe(`stroke #2962FFE6 2 ${outline}`);
  });

  it('has a face with its mouth down before FAILURE, a bar with 5 px corners', () => {
    const calls = draw(12.5).slice(14);
    expect(calls[0]).toBe('fill #F23645E6 379,251 150.2x18 r5');
    expect(calls[1]).toBe('text #FFFFFF bold 14px Inter "FAILURE" 454.1,265.5');
    expect(calls).toHaveLength(4);
    expect(calls[3]).toMatch(/^stroke #FFFFFF 1.3 O.* r4$/);
  });
});

describe('painting a Bars pattern', () => {
  const BARS: PatternBar[] = [
    [10, 14, 9, 12],
    [12, 13, 8, 12],
  ];
  const laid = (mode: 'hl' | 'oc' | 'close', color = '#2962FF') =>
    patternParts({
      bars: BARS,
      settings: { ...DEFAULT_PATTERN, mode },
      x: [40, 50],
      prices: mode === 'hl' ? [54, 48] : mode === 'oc' ? [50, 52] : [52, 52],
      yOf: (price) => 100 - price,
      log: false,
      color,
      size: { width: 200, height: 100 },
    });

  it('is a box 3 px wide a bar, on whole device pixels, one that closed where it opened 1 px high', () => {
    expect(painted((ctx) => drawPattern(ctx, laid('hl')))).toEqual([
      'box rgba(41, 98, 255, 1) 38.5,46 3x5',
      'box rgba(41, 98, 255, 1) 48.5,47 3x5',
    ]);
    expect(painted((ctx) => drawPattern(ctx, laid('oc')))[1]).toBe(
      'box rgba(41, 98, 255, 1) 48.5,47.5 3x1',
    );
    // 3 device px at 1.25 a CSS px (measured), 1 at least.
    expect(painted((ctx) => drawPattern(ctx, laid('hl')), 1.25)[0]).toContain(' 2.4x');
    expect(painted((ctx) => drawPattern(ctx, laid('hl')), 1)[0]).toContain('39,46 3x5');
  });

  it('is filled once in a see-through color, so where bars lie over each other it’s no deeper', () => {
    expect(painted((ctx) => drawPattern(ctx, laid('hl', '#2962FF80')))).toEqual([
      'fill rgba(41, 98, 255, 0.502) 38.5,46 3x5 48.5,47 3x5',
    ]);
  });

  it('is a 2 px line in a line’s mode, and grey 1 px guides while it’s placed', () => {
    expect(painted((ctx) => drawPattern(ctx, laid('close')))).toEqual([
      'stroke #2962FF 2 M40,48 L50,48',
    ]);
    const guides = patternGuides([p(40, 30), p(60, 50)], '#2962FF', { width: 200, height: 100 });
    expect(painted((ctx) => drawPattern(ctx, guides))).toEqual([
      'stroke #808080 1 M40,0 L40,100 M60,0 L60,100 M40,30 L60,50',
    ]);
  });
});

describe('painting a Ghost feed', () => {
  const draw = (candle: Partial<GhostBar>, settings = {}, scale = 2, spacing = 10) => {
    const parts: GhostParts = {
      tool: 'ghost-feed',
      candles: [{ x: 50, high: 20, low: 60, open: 50, close: 30, ...candle }],
      line: [p(10, 40), p(90, 40)],
      lineLook: { color: '#808080', width: 1 },
      settings: { ...DEFAULT_GHOST, ...settings },
      spacing,
      opacity: 0.5,
    };
    return painted((ctx) => drawGhost(ctx, parts), scale);
  };
  const [UP, UP_EDGE, WICK] = [
    'rgba(172, 229, 220, 0.5)',
    'rgba(8, 153, 129, 0.5)',
    'rgba(128, 128, 128, 0.5)',
  ];

  it('paints the wick outside the body, the border inside its width, the body in it, no two over each other', () => {
    // 17 device px wide would be odd beside a 2 px wick: 16, 8 CSS px.
    expect(draw({})).toEqual([
      `box ${WICK} 49.5,20 1x10`,
      `box ${WICK} 49.5,50.5 1x10`,
      `box ${UP_EDGE} 46,30 8x1`,
      `box ${UP_EDGE} 46,49.5 8x1`,
      `box ${UP_EDGE} 46,31 1x18.5`,
      `box ${UP_EDGE} 53,31 1x18.5`,
      `box ${UP} 47,31 6x18.5`,
      // The line over them, never see-through.
      'stroke #808080 1 M10,40 L90,40',
    ]);
  });

  it('is the other color when it closed under its open, whole with no border, bare with no wick', () => {
    expect(draw({ open: 30, close: 50 }, { borders: false, wick: false })).toEqual([
      'box rgba(250, 161, 164, 0.5) 46,30 8x20.5',
      'stroke #808080 1 M10,40 L90,40',
    ]);
  });

  it('is its border alone where there’s no room for a body in it', () => {
    expect(draw({ open: 30, close: 30.5 }, { wick: false })[0]).toBe(
      'box rgba(242, 54, 69, 0.5) 46,30 8x1',
    );
    expect(draw({}, { wick: false }, 1, 2)).toHaveLength(2);
  });

  it('is as wide as Lightweight Charts’ own candles', () => {
    // optimalCandlestickWidth and PaneRendererCandlesticks (5.2.1), odd or even as the wick.
    expect(candleSizes(3, 1)).toEqual({ width: 3, wick: 1, edge: 1 });
    expect(candleSizes(3, 2)).toEqual({ width: 6, wick: 2, edge: 2 });
    expect(candleSizes(6, 1)).toEqual({ width: 5, wick: 1, edge: 1 });
    expect(candleSizes(10, 2)).toEqual({ width: 16, wick: 2, edge: 2 });
    expect(candleSizes(0.5, 1)).toEqual({ width: 1, wick: 1, edge: 1 });
  });
});

describe('painting a Sector', () => {
  it('strokes its sides and arc at once, then its background over them, its color going outwards', () => {
    const style = defaultDrawingStyle('sector');
    const parts = sectorParts(
      [p(100, 100), p(200, 100), p(100, 200)],
      style,
      { width: 400, height: 400 },
      6,
    );
    const calls = painted((ctx) => drawSector(ctx, parts));
    expect(calls).toHaveLength(2);
    expect(calls[0]).toMatch(/^stroke #9C9C9C 2 M100,100 L200,100 M100,100 L100,200 M200,100 C/);
    expect(calls[1]).toMatch(
      /^fill circle 100,100,0,100,100,100; 0 rgba\(41, 98, 255, 0.2\); 1 rgba\(156, 39, 176, 0.2\) M/,
    );
  });
});
