import { type DrawingStyle, defaultDrawingStyle, type PatternTool } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import type { Pt } from './geometry';
import type { PaintStep, ShapeParts } from './parts';
import { labelAbove, neckline, patternParts, ratioText, triangleOutline } from './patterns';

/** The Help Center's images are 3,420 × 1,966 device px, 2.5 to a CSS px. */
const SIZE = { width: 1368, height: 786.4 };
const css = (x: number, y: number): Pt => ({ x: x / 2.5, y: y / 2.5 });

const draw = (
  tool: PatternTool,
  points: Pt[],
  prices = points.map((point) => -point.y),
  change: (style: DrawingStyle) => void = () => {},
) => {
  const style = defaultDrawingStyle(tool);
  change(style);
  const measure = (text: string) => text.length * 6 + 0.4;
  const parts = patternParts(tool, { points, prices, style, size: SIZE, family: 'sans', measure });
  if (!parts) throw new Error('nothing drawn');
  return parts;
};
const kinds = (parts: ShapeParts) => (parts.steps ?? []).map((step) => Object.keys(step)[0]);
const texts = (parts: ShapeParts) => (parts.labels ?? []).map((label) => label.lines[0]);
const boxOf = (parts: ShapeParts, text: string) => {
  const box = parts.labels?.find((label) => label.lines[0] === text)?.box;
  if (!box) throw new Error(`no label ${text}`);
  return box;
};
const middle = (parts: ShapeParts, text: string) => {
  const box = boxOf(parts, text);
  return { x: (box.left + box.right) / 2, y: (box.top + box.bottom) / 2 };
};
const dots = (parts: ShapeParts) =>
  (parts.steps ?? []).flatMap((step: PaintStep) => ('dots' in step ? [step.dots] : []));
/** A line's ends, rounded to a hundredth of a px. */
const ends = ({ a, b }: { a: Pt; b: Pt }) =>
  [a.x, a.y, b.x, b.y].map((value) => Math.round(value * 100) / 100);

/** Its image's points, from its letters' boxes and their 5 px gap; its axis' prices. */
const XABCD = [css(1391, 1054.5), css(1559, 473.5), css(2021, 838.5), css(2272.5, 331.5)];
const XABCD_D = css(2861.5, 884.5);
const XABCD_PRICES = [214.16, 232.8, 221.07, 237.39, 219.62];

describe('a ratio', () => {
  it('has three decimals, the zeros at its end dropped, whichever way its legs run', () => {
    expect(ratioText(-11.73, 18.64, 3)).toBe('0.629');
    expect(ratioText(16.32, -11.73, 3)).toBe('1.391');
    expect(ratioText(1.9, 2, 3)).toBe('0.95');
    expect(ratioText(4, 2, 3)).toBe('2');
    expect(ratioText(0, 5, 3)).toBe('0');
  });

  it('is left out when the leg it’s measured by has no range', () => {
    expect(ratioText(3, 0, 3)).toBeNull();
    expect(ratioText(0, 0, 3)).toBeNull();
  });
});

describe('a point’s label', () => {
  it('is over a point higher than the one before it, and under a lower one', () => {
    // C rises from B, which rose from A: both over theirs, as in a video's XABCD.
    const prices = [10, 5, 8, 12, 9];
    expect(prices.map((_, i) => labelAbove(prices, i))).toEqual([true, false, true, true, false]);
  });

  it('is on the first point’s other side from the second’s', () => {
    expect(labelAbove([1, 2], 0)).toBe(false);
    expect(labelAbove([2, 1], 0)).toBe(true);
    expect(labelAbove([2], 0)).toBe(true);
  });

  it('is under a point at the price of the one before it', () => {
    expect(labelAbove([2, 2], 1)).toBe(false);
    expect(labelAbove([2, 2], 0)).toBe(true);
  });
});

describe('an XABCD pattern', () => {
  const parts = draw('xabcd-pattern', [...XABCD, XABCD_D], XABCD_PRICES);

  it('has its ratios where TradingView’s image has them, on the middle of their lines', () => {
    // The image writes 1.39 for the BC leg by the AB one, whose axis prices, rounded, give 1.391.
    expect(texts(parts)).toEqual(['1.391', '0.629', '1.089', '0.707', 'X', 'A', 'B', 'C', 'D']);
    const near = (text: string, left: number, top: number, wide: number) => {
      const at = middle(parts, text);
      expect(Math.abs(at.x - (left + wide / 2) / 2.5)).toBeLessThan(0.5);
      expect(Math.abs(at.y - (top + 25) / 2.5)).toBeLessThan(0.5);
    };
    near('1.391', 1873, 378, 85);
    near('0.629', 1653, 922, 105);
    near('1.089', 2388, 836, 105);
    near('0.707', 2073, 944, 105);
  });

  it('has its letters 5 px over or under their points, in boxes 20 px high', () => {
    const [x, a, b, c] = XABCD as [Pt, Pt, Pt, Pt];
    expect(boxOf(parts, 'X').top).toBeCloseTo(x.y + 5);
    expect(boxOf(parts, 'A').bottom).toBeCloseTo(a.y - 5);
    expect(boxOf(parts, 'B').top).toBeCloseTo(b.y + 5);
    expect(boxOf(parts, 'C').bottom).toBeCloseTo(c.y - 5);
    expect(boxOf(parts, 'D').top).toBeCloseTo(XABCD_D.y + 5);
    for (const label of parts.labels ?? []) {
      const box = label.box ?? { left: 0, right: 0, top: 0, bottom: 0 };
      expect(box.bottom - box.top).toBeCloseTo(20);
      // The text's width rounded up (6.4 px to 7, 30.4 to 31) and 4 px each side.
      const text = label.lines[0] ?? '';
      expect(box.right - box.left).toBeCloseTo(Math.ceil(text.length * 6 + 0.4) + 8);
      expect(label.color).toBe('#FFFFFF');
    }
  });

  it('has a third of its text’s size round it at any size', () => {
    const big = draw('xabcd-pattern', XABCD, XABCD_PRICES.slice(0, 4), (style) => {
      style.text.size = 14;
      style.text.bold = true;
    });
    // 14 px text: 23.33 px high (35 device px at 1.5, measured), 9.33 px wider than the text.
    const box = boxOf(big, 'X');
    expect(box.bottom - box.top).toBeCloseTo(23.333);
    expect(box.right - box.left).toBeCloseTo(7 + 9.333);
    expect(box.top).toBeCloseTo((XABCD[0] as Pt).y + 5);
    expect(big.labels?.[0]?.font).toBe('bold 14px sans');
  });

  it('is a solid line through its points, 1 px dotted ones over two filled triangles', () => {
    expect(kinds(parts)).toEqual([
      ...['fill', 'fill', 'dots', 'dots', 'dots', 'dots', 'path'],
      ...Array(9).fill('label'),
    ]);
    const [x, a, b, c] = XABCD as [Pt, Pt, Pt, Pt];
    expect(parts.fills.map((fill) => fill.points)).toEqual([
      [x, a, b],
      [b, c, XABCD_D],
    ]);
    // The color's own alpha is the whole of the background's opacity: nothing laid on top of it.
    expect(parts.fills.map(({ color, opacity }) => [color, opacity])).toEqual([
      ['#2962FF26', 1],
      ['#2962FF26', 1],
    ]);
    expect(dots(parts).map(({ line }) => ends(line))).toEqual(
      [
        { a, b: c },
        { a: x, b },
        { a: b, b: XABCD_D },
        { a: x, b: XABCD_D },
      ].map(ends),
    );
    expect(dots(parts).every(({ line }) => line.width === 1)).toBe(true);
    expect(parts.steps?.[6]).toEqual({
      path: { points: [...XABCD, XABCD_D], closed: false, color: '#2962FF', width: 2 },
    });
    expect(parts.handles.map((handle) => handle.point)).toEqual([0, 1, 2, 3, 4]);
    expect(parts.fillsTakeClicks).toBe(true);
  });

  it('keeps its dotted lines 1 px at any thickness, and has no fills with its Background off', () => {
    const thick = draw('xabcd-pattern', XABCD, XABCD_PRICES.slice(0, 4), (style) => {
      style.width = 4;
      style.fill.on = false;
    });
    expect(dots(thick).map(({ line }) => line.width)).toEqual([1, 1]);
    expect(thick.steps?.find((step) => 'path' in step)).toMatchObject({ path: { width: 4 } });
    expect(thick.fills).toEqual([]);
    expect(kinds(thick)).not.toContain('fill');
  });

  it('shows what its points so far make while it’s placed', () => {
    const two = draw('xabcd-pattern', XABCD.slice(0, 2), XABCD_PRICES.slice(0, 2));
    expect(kinds(two)).toEqual(['path', 'label', 'label']);
    const three = draw('xabcd-pattern', XABCD.slice(0, 3), XABCD_PRICES.slice(0, 3));
    expect(texts(three)).toEqual(['0.629', 'X', 'A', 'B']);
    expect(three.fills).toHaveLength(1);
    expect(dots(three)).toHaveLength(1);
  });

  it('writes a ratio by its prices, not by where they are on a log scale', () => {
    const squeezed = XABCD.map((point) => ({ x: point.x, y: Math.sqrt(point.y) }));
    const parts = draw('xabcd-pattern', squeezed, XABCD_PRICES.slice(0, 4));
    expect(texts(parts)).toEqual(['1.391', '0.629', 'X', 'A', 'B', 'C']);
  });

  it('leaves out the ratios of a leg with no range, its lines staying', () => {
    const flat = draw('xabcd-pattern', [...XABCD, XABCD_D], [5, 5, 8, 9, 7]);
    // XA has none: AB by XA and AD by XA are left out.
    expect(texts(flat)).toEqual(['0.333', '2', 'X', 'A', 'B', 'C', 'D']);
    expect(dots(flat)).toHaveLength(4);
  });
});

describe('a Cypher pattern', () => {
  it('measures XC by XA, and CD by XC', () => {
    // Its image's: 0.643, 1.072, 1.426 and 0.95, from its own points, X at 0 and A at 1,000.
    const c = 1072;
    const b = 1000 - 643;
    const d = c - 1.426 * (c - b);
    const parts = draw('cypher-pattern', [...XABCD, XABCD_D], [0, 1000, b, c, d]);
    expect(texts(parts).slice(0, 4)).toEqual(['1.072', '0.643', '1.426', '0.951']);
    expect(texts(parts).slice(4)).toEqual(['X', 'A', 'B', 'C', 'D']);
    expect(dots(parts).every(({ line }) => line.width === 1)).toBe(true);
    expect(parts.fills).toHaveLength(2);
  });
});

describe('an ABCD pattern', () => {
  it('has TradingView’s image’s two ratios on lines of its border’s width, and no fill', () => {
    const prices = [1.37366, 1.33762, 1.35852, 1.3131];
    const points = [css(500, 200), css(800, 900), css(1100, 500), css(1500, 1200)];
    const parts = draw('abcd-pattern', points, prices, (style) => {
      style.width = 3;
    });
    expect(texts(parts)).toEqual(['0.58', '2.173', 'A', 'B', 'C', 'D']);
    expect(dots(parts).map(({ line }) => line.width)).toEqual([3, 3]);
    expect(dots(parts).map(({ line }) => ends(line))).toEqual([
      [200, 80, 440, 200],
      [320, 360, 600, 480],
    ]);
    expect(parts.fills).toEqual([]);
    expect(parts.handles).toHaveLength(4);
  });
});

describe('a Three drives pattern', () => {
  it('has its image’s two ratios with two decimals, no letters and no fill', () => {
    const prices = [299.86, 212.2, 279.27, 194, 264.66, 173.88, 202.62];
    const points = prices.map((price, i) => css(300 * i + 200, 3000 - price * 8));
    const parts = draw('three-drives-pattern', points, prices);
    expect(texts(parts)).toEqual(['1.27', '1.28']);
    expect(kinds(parts)).toEqual(['dots', 'dots', 'path', 'label', 'label']);
    const at = (i: number) => points[i] as Pt;
    expect(dots(parts).map(({ line }) => ends(line))).toEqual(
      [
        { a: at(1), b: at(3) },
        { a: at(3), b: at(5) },
      ].map(ends),
    );
    expect(dots(parts).every(({ line }) => line.width === 2)).toBe(true);
    expect(parts.handles).toHaveLength(7);
  });
});

describe('a Head and shoulders pattern', () => {
  /** Points 1 to 7; its neckline is level at 300 through points 3 and 5. */
  const points = (first = 400, last = 400): Pt[] => [
    { x: 100, y: first },
    { x: 200, y: 200 },
    { x: 300, y: 300 },
    { x: 400, y: 100 },
    { x: 500, y: 300 },
    { x: 600, y: 200 },
    { x: 700, y: last },
  ];

  it('names its points 2, 4 and 6, and draws its neckline from leg to leg', () => {
    const parts = draw('head-and-shoulders', points());
    expect(texts(parts)).toEqual(['Left shoulder', 'Head', 'Right shoulder']);
    expect(middle(parts, 'Head')).toEqual({ x: 400, y: 100 - 5 - 10 });
    expect(dots(parts).map(({ line }) => ends(line))).toEqual([[150, 300, 650, 300]]);
    expect(dots(parts)[0]?.start).toBe(0);
    expect(dots(parts)[0]?.line.width).toBe(2);
    // The left shoulder, the head and the right shoulder, over their neckline.
    expect(parts.fills.map((fill) => fill.points.map(({ x }) => Math.round(x)))).toEqual([
      [150, 200, 300],
      [300, 400, 500],
      [500, 600, 650],
    ]);
    expect(parts.handles).toHaveLength(7);
  });

  it('runs its neckline to the pane’s edge past a leg it doesn’t meet, and fills no shoulder there', () => {
    const parts = draw('head-and-shoulders', points(250, 280));
    const [neck] = dots(parts);
    const [x0, y0, x1, y1] = ends(neck?.line as { a: Pt; b: Pt });
    expect([y0, y1]).toEqual([300, 300]);
    expect(x0).toBeLessThanOrEqual(0);
    expect(x1).toBeGreaterThanOrEqual(SIZE.width);
    // Its dots are counted from point 3, so they stay put as the chart is dragged.
    expect(neck?.start).toBeCloseTo((x0 as number) - 300);
    expect(parts.fills).toHaveLength(1);
    expect(neckline(points(250, 400))?.left).toBeNull();
    expect(neckline(points(250, 400))?.right?.x).toBeCloseTo(650);
  });

  it('meets a leg that starts or ends on the neckline itself', () => {
    const sloped = points();
    sloped[2] = { x: 300, y: 310.1 };
    sloped[4] = { x: 500, y: 290.7 };
    const at = (x: number) => 310.1 + ((290.7 - 310.1) * (x - 300)) / 200;
    sloped[0] = { x: 100, y: at(100) };
    sloped[6] = { x: 700, y: at(700) };
    const neck = neckline(sloped);
    expect(neck?.left?.x).toBeCloseTo(100);
    expect(neck?.right?.x).toBeCloseTo(700);
  });

  it('is the same upside down, its names under its lows, and drawn right to left', () => {
    const down = draw(
      'head-and-shoulders',
      points().map(({ x, y }) => ({ x, y: 500 - y })),
    );
    expect(boxOf(down, 'Head').top).toBeCloseTo(405);
    expect(down.fills).toHaveLength(3);
    const back = draw(
      'head-and-shoulders',
      points().map(({ x, y }) => ({ x: 800 - x, y })),
    );
    // By its points' order: its left shoulder is on the right (a published chart, §4.54).
    expect(middle(back, 'Left shoulder').x).toBe(600);
    expect(dots(back).map(({ line }) => ends(line))).toEqual([[650, 300, 150, 300]]);
  });

  it('has its neckline and its head once its fifth point is there, running on to the right', () => {
    expect(kinds(draw('head-and-shoulders', points().slice(0, 4)))).toEqual([
      ...['path', 'label', 'label'],
    ]);
    const five = draw('head-and-shoulders', points().slice(0, 5));
    expect(five.fills).toHaveLength(2);
    const [x0, , x1] = ends(dots(five)[0]?.line as { a: Pt; b: Pt });
    expect(x0).toBe(150);
    expect(x1).toBeGreaterThanOrEqual(SIZE.width);
  });
});

describe('a Triangle pattern', () => {
  const [a, b, c, d] = [
    { x: 100, y: 100 },
    { x: 200, y: 500 },
    { x: 300, y: 200 },
    { x: 400, y: 400 },
  ] as [Pt, Pt, Pt, Pt];

  it('runs its two lines from A’s bar to where they meet, filled between them', () => {
    // Through A and C: down 0.5 a px. Through B and D: up 0.5, so 550 at A's bar. They meet at 550.
    const parts = draw('triangle-pattern', [a, b, c, d]);
    expect(dots(parts).map(({ line }) => ends(line))).toEqual([
      [100, 100, 550, 325],
      [100, 550, 550, 325],
      [100, 100, 100, 550],
    ]);
    expect(parts.fills.map((fill) => fill.points)).toEqual([
      [a, { x: 550, y: 325 }, { x: 100, y: 550 }],
    ]);
    expect(texts(parts)).toEqual(['A', 'B', 'C', 'D']);
    expect(dots(parts).every(({ line }) => line.width === 2)).toBe(true);
    expect(kinds(parts)).toEqual([
      ...['fill', 'dots', 'dots', 'dots', 'path'],
      ...Array(4).fill('label'),
    ]);
  });

  it('is the same with A under them, and drawn right to left', () => {
    const under = triangleOutline([a, b, c, d].map(({ x, y }) => ({ x, y: 600 - y })));
    expect(under?.area[1]).toEqual({ x: 550, y: 275 });
    const back = triangleOutline([a, b, c, d].map(({ x, y }) => ({ x: 500 - x, y })));
    expect(back?.area).toEqual([
      { x: 400, y: 100 },
      { x: -50, y: 325 },
      { x: 400, y: 550 },
    ]);
  });

  it('closes at D’s bar when its lines spread apart, from the point they come from', () => {
    // Through A and C: up 0.5 a px. Through B and D: down 0.5, so 350 at A's bar. They meet at 50.
    const spread = triangleOutline([
      { x: 100, y: 300 },
      { x: 200, y: 400 },
      { x: 300, y: 200 },
      { x: 400, y: 500 },
    ]);
    expect(spread?.area).toEqual([
      { x: 400, y: 150 },
      { x: 50, y: 325 },
      { x: 400, y: 500 },
    ]);
    // Lines that meet at A itself run from it.
    const fromA = triangleOutline([
      { x: 100, y: 300 },
      { x: 200, y: 350 },
      { x: 300, y: 200 },
      { x: 400, y: 450 },
    ]);
    expect(fromA?.area).toEqual([
      { x: 400, y: 150 },
      { x: 100, y: 300 },
      { x: 400, y: 450 },
    ]);
  });

  it('draws only its two lines, from A’s bar to D’s, when they’re parallel', () => {
    const parts = draw('triangle-pattern', [
      { x: 100, y: 300 },
      { x: 200, y: 450 },
      { x: 300, y: 200 },
      { x: 400, y: 350 },
    ]);
    expect(dots(parts).map(({ line }) => ends(line))).toEqual([
      [100, 300, 400, 150],
      [100, 500, 400, 350],
    ]);
    expect(parts.fills).toEqual([]);
  });

  it('draws the lines between its points when one of them is straight up and down', () => {
    const outline = triangleOutline([a, b, { x: 100, y: 200 }, d]);
    expect(outline).toEqual({
      lines: [
        [a, { x: 100, y: 200 }],
        [b, d],
      ],
      area: [],
    });
  });

  it('is cut to the pane when its lines meet years away', () => {
    const parts = draw('triangle-pattern', [
      { x: 100, y: 300 },
      { x: 200, y: 450 },
      { x: 300, y: 300 },
      { x: 400, y: 449.9999 },
    ]);
    for (const { line } of dots(parts)) expect(line.b.x).toBeLessThan(SIZE.width + 10);
    const xs = parts.fills.flatMap((fill) => fill.points.map(({ x }) => x));
    expect(Math.max(...xs)).toBeLessThan(SIZE.width + 10);
    expect(parts.fills).toHaveLength(1);
  });

  it('shows only its legs until its last point is there', () => {
    expect(kinds(draw('triangle-pattern', [a, b, c]))).toEqual([
      ...['path', 'label', 'label', 'label'],
    ]);
  });
});
