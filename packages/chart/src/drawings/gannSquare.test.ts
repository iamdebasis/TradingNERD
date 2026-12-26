import { type DrawingStyle, defaultDrawingStyle, type GannSquareTool } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import { fixedCorner, type GannMetrics, gannRatio, gannRatioText, gannSquare } from './gannSquare';
import { insidePolygon, type Pt } from './geometry';

/** The Help Center's images: the square's of 2025, 2.5 device px to a CSS px; the fixed one's, 2. */
const SIZE = { width: 1362, height: 800 };
const at = (x: number, y: number, ratio = 2.5): Pt => ({ x: x / ratio, y: y / ratio });
const CORNERS = [at(953.5, 1330.5), at(2226.5, 277.5)];
const FIXED = [at(488, 1435, 2), at(570, 1124, 2)];
const METRICS: GannMetrics = { range: '33.35', bars: 31, ratio: 1.0757901 };

const draw = (
  tool: GannSquareTool,
  points: Pt[],
  change: (style: DrawingStyle) => void = () => {},
  metrics: GannMetrics | null = null,
) => {
  const style = defaultDrawingStyle(tool);
  change(style);
  const text = (value: string) => value.length * 6;
  const parts = gannSquare(tool, points, metrics, style, SIZE, 'sans', text);
  if (!parts) throw new Error('nothing drawn');
  return { ...parts, arcs: parts.arcs ?? [], labels: parts.labels ?? [], steps: parts.steps ?? [] };
};
const near = (values: number[], device: number[], ratio: number) => {
  expect(values).toHaveLength(device.length);
  values.forEach((value, i) => {
    expect(Math.abs(value - (device[i] as number) / ratio)).toBeLessThan(0.6);
  });
};
const of = (list: string | undefined) => (line: { list?: string }) => line.list === list;

describe('a Gann square', () => {
  it('has its lines where TradingView’s image has them: even fifths, not on whole bars', () => {
    const lines = draw('gann-square', CORNERS).looks.filter(of(undefined));
    expect(lines).toHaveLength(12);
    const across = lines.filter((line) => line.a.y === line.b.y);
    const down = lines.filter((line) => line.a.x === line.b.x);
    near(
      across.map((line) => line.a.y),
      [1330.5, 1120.7, 909.5, 698.5, 488.7, 277.5],
      2.5,
    );
    near(
      down.map((line) => line.a.x),
      [953.5, 1208.5, 1462.5, 1717.3, 1971.5, 2226.5],
      2.5,
    );
    // Its 31 bars' fifths are 6.2 bars each.
    expect((down[1]?.a.x ?? 0) - (down[0]?.a.x ?? 0)).toBeCloseTo((1273 / 2.5 / 31) * 6.2);
  });

  it('sends each fan from its first corner through its units, to the square’s edge', () => {
    const every = (style: DrawingStyle) => {
      for (const fan of style.gann.fans) fan.visible = true;
    };
    const points = [
      { x: 100, y: 600 },
      { x: 600, y: 100 },
    ];
    const fans = draw('gann-square', points, every).looks.filter(of('fans'));
    expect(fans.map((fan) => [fan.b.x, fan.b.y])).toEqual([
      [600, 537.5],
      [600, 500],
      [600, 475],
      [600, expect.closeTo(433.33, 1)],
      [600, 350],
      [600, 100],
      [350, 100],
      [expect.closeTo(266.67, 1), 100],
      [225, 100],
      [200, 100],
      [162.5, 100],
    ]);
    expect(fans.every((fan) => fan.a.x === 100 && fan.a.y === 600)).toBe(true);
    const shown = draw('gann-square', points).looks.filter(of('fans'));
    expect(shown.map((fan) => [fan.level, fan.color])).toEqual([
      [4, '#00BCD4'],
      [5, '#4CAF50'],
      [6, '#089981'],
    ]);
  });

  it('has its arcs as ellipses round that corner, as far as the square goes', () => {
    const points = [
      { x: 100, y: 600 },
      { x: 1100, y: 100 },
    ];
    const { arcs } = draw('gann-square', points);
    const reach = [1, Math.SQRT2, 1.5, 2, Math.sqrt(5), 3, Math.sqrt(10), 4, Math.sqrt(17), 5];
    expect(arcs.map((arc) => [arc.rx, arc.ry])).toEqual(
      [...reach, Math.sqrt(26)].map((r) => [expect.closeTo(200 * r), expect.closeTo(100 * r)]),
    );
    expect(arcs.every((arc) => arc.centre.x === 100 && arc.centre.y === 600)).toBe(true);
    // A quarter each, up and to the right, but the last, cut at the square's two far sides.
    expect(arcs.slice(0, 10).every((arc) => arc.from === 1.5 * Math.PI)).toBe(true);
    expect(arcs[9]?.to).toBeCloseTo(2 * Math.PI);
    const last = arcs[10];
    expect(Math.cos((last?.to ?? 0) - 0) * (last?.rx ?? 0)).toBeCloseTo(1000);
    expect(Math.sin(last?.from ?? 0) * (last?.ry ?? 0)).toBeCloseTo(-500);
  });

  it('opens to the side its second point is on, all four ways', () => {
    const middle = { x: 600, y: 400 };
    const start = (x: number, y: number) =>
      draw('gann-square', [middle, { x, y }]).arcs[0]?.from ?? -1;
    expect([start(700, 500), start(500, 500), start(500, 300), start(700, 300)]).toEqual([
      0,
      0.5 * Math.PI,
      Math.PI,
      1.5 * Math.PI,
    ]);
  });

  it('counts all of it from the opposite corner with Reverse, its points and texts staying', () => {
    const reverse = (style: DrawingStyle) => {
      style.fib.reverse = true;
    };
    const plain = draw('gann-square', CORNERS, undefined, METRICS);
    const turned = draw('gann-square', CORNERS, reverse, METRICS);
    const [p1, p2] = CORNERS as [Pt, Pt];
    expect(plain.arcs[0]?.centre).toEqual(p1);
    expect(turned.arcs[0]?.centre).toEqual(p2);
    expect(turned.looks[0]?.a.y).toBe(p2.y);
    const fan = turned.looks.find(of('fans'));
    expect(fan?.a.x).toBeCloseTo(p2.x);
    expect(turned.handles).toEqual(plain.handles);
    expect(turned.labels).toEqual(plain.labels);
  });

  it('is painted levels, fans, then each arc’s band under its line, none past the last', () => {
    const { steps } = draw('gann-square', CORNERS, undefined, METRICS);
    const kinds = steps.map((step) => Object.keys(step)[0]);
    expect(kinds).toEqual([
      ...Array.from({ length: 15 }, () => 'line'),
      ...Array.from({ length: 11 }, () => ['band', 'curve']).flat(),
      ...Array.from({ length: 3 }, () => 'text'),
    ]);
    // A level's two lines together, a later level's over an earlier's.
    const colors = steps.slice(0, 4).map((step) => ('line' in step ? step.line.color : ''));
    expect(colors).toEqual(['#808080', '#808080', '#FF9800', '#FF9800']);
    const bands = steps.flatMap((step) => ('band' in step ? [step.band] : []));
    expect(bands.map((band) => band.loops.length)).toEqual([1, ...Array(10).fill(2)]);
    expect(bands[2]?.color).toBe('#FF9800');
    expect(bands.every((band) => Math.abs(band.opacity - 0.2) < 0.001)).toBe(true);
  });

  it('bridges hidden arcs, and has no band with Background off', () => {
    const { steps, arcs } = draw('gann-square', CORNERS, (style) => {
      style.gann.arcs.forEach((arc, i) => {
        arc.visible = i === 3 || i === 9;
      });
    });
    expect(arcs.map((arc) => arc.level)).toEqual([3, 9]);
    const bands = steps.flatMap((step) => ('band' in step ? [step.band] : []));
    expect(bands.map((band) => [band.color, band.loops.length])).toEqual([
      ['#00BCD4', 1],
      ['#2962FF', 2],
    ]);
    const off = draw('gann-square', CORNERS, (style) => {
      style.fill.on = false;
    });
    expect(off.steps.some((step) => 'band' in step)).toBe(false);
    expect(off.fills).toEqual([]);
  });

  it('takes a click on its bands, none in the corner past its last arc', () => {
    const points = [
      { x: 100, y: 600 },
      { x: 600, y: 100 },
    ];
    const inside = (x: number, y: number) =>
      draw('gann-square', points).fills.some((fill) => insidePolygon({ x, y }, fill.points));
    expect(draw('gann-square', points).fillsTakeClicks).toBe(true);
    expect([inside(120, 580), inside(440, 260), inside(595, 510)]).toEqual([true, true, true]);
    expect([inside(580, 120), inside(90, 400), inside(300, 610)]).toEqual([false, false, false]);
  });

  it('writes its price range, ratio and bars outside their corners, where its image does', () => {
    const { labels } = draw('gann-square', CORNERS, undefined, METRICS);
    expect(labels.map((label) => label.lines[0])).toEqual(['33.35', '1.0757901', '31']);
    const [range, ratio, bars] = labels;
    const [p1, p2] = CORNERS as [Pt, Pt];
    // The digits' own margin is about 1 px: 15 px beside; their foot 10 px down their line of 12.
    expect((range?.left ?? 0) + (range?.width ?? 0)).toBeCloseTo(p1.x - 14);
    expect(ratio?.left).toBeCloseTo(p2.x + 14);
    expect(bars?.left).toBeCloseTo(p2.x + 14);
    expect([range?.top, ratio?.top].map((top) => p2.y - ((top ?? 0) + 10))).toEqual([
      expect.closeTo(13.5),
      expect.closeTo(13.5),
    ]);
    expect((bars?.top ?? 0) + 1.6 - p1.y).toBeCloseTo(16.1);
    expect(labels.every((label) => label.color === '#808080' && label.size === 12)).toBe(true);
  });

  it('puts them outside whichever corners those are, and leaves the ratio out on one bar', () => {
    const [p1, p2] = CORNERS as [Pt, Pt];
    const down = draw('gann-square', [p2, p1], undefined, { ...METRICS, bars: -31 });
    const [range, ratio, bars] = down.labels;
    expect(range?.left).toBeGreaterThan(p2.x);
    expect(range?.top).toBeGreaterThan(p1.y);
    expect(ratio?.left).toBeLessThan(p1.x);
    expect(ratio?.top).toBeGreaterThan(p1.y);
    expect(bars?.top).toBeLessThan(p2.y);
    expect(bars?.lines).toEqual(['−31']);
    const one = draw('gann-square', CORNERS, undefined, { range: '1', bars: 0, ratio: null });
    expect(one.labels.map((label) => label.lines[0])).toEqual(['1', '0']);
  });

  it('writes them in their own size, Bold and Italic, in the sides’ color, or not at all', () => {
    const { labels } = draw(
      'gann-square',
      CORNERS,
      (style) => {
        style.gann.metrics = { on: true, size: 24, bold: true, italic: true };
        const side = style.levels[5];
        if (side) side.color = '#00BCD4';
      },
      METRICS,
    );
    expect(labels[0]).toMatchObject({ size: 24, color: '#00BCD4', font: 'italic bold 24px sans' });
    expect(labels[1]?.left).toBeCloseTo((CORNERS[1]?.x ?? 0) + 18);
    const off = draw(
      'gann-square',
      CORNERS,
      (style) => {
        style.gann.metrics.on = false;
      },
      METRICS,
    );
    expect(off.labels).toEqual([]);
  });

  it('writes 7 decimals of its ratio, more for a ratio 7 would leave next to nothing of', () => {
    expect([33.35 / 31, 0.0037254412, 0.00001234, 250].map(gannRatioText)).toEqual([
      '1.0758065',
      '0.0037254',
      '0.0000123',
      '250.0000000',
    ]);
    expect([0.0000012345, 3.21e-8, 0].map(gannRatioText)).toEqual([
      '0.00000123',
      '0.0000000321',
      '0.0000000',
    ]);
  });

  it('reads its ratio as the price range a bar, always above 0', () => {
    expect(gannRatio([221.07, 254.42], [0, 31])).toBeCloseTo(33.35 / 31);
    expect(gannRatio([254.42, 221.07], [0, 31])).toBeCloseTo(33.35 / 31);
    expect(gannRatio([254.42, 221.07], [31, 0])).toBeCloseTo(33.35 / 31);
    expect(gannRatio([1, 2], [5, 5])).toBeNull();
    expect(gannRatio([1], [5])).toBeNull();
  });

  it('has lines alone, no arc or band, with no width or no height', () => {
    const flat = draw('gann-square', [
      { x: 100, y: 300 },
      { x: 500, y: 300 },
    ]);
    expect([flat.arcs, flat.fills]).toEqual([[], []]);
    expect(flat.looks.length).toBeGreaterThan(0);
  });
});

describe('a Gann square fixed', () => {
  it('is five times its points’ distance a side, as TradingView’s image has it', () => {
    const { looks, handles } = draw('gann-square-fixed', FIXED);
    const lines = looks.filter(of(undefined));
    const down = lines.filter((line) => line.a.x === line.b.x);
    const across = lines.filter((line) => line.a.y === line.b.y);
    near(
      down.map((line) => line.a.x),
      [488, 809, 1131, 1453, 1775, 2096],
      2,
    );
    near(
      across.map((line) => line.a.y),
      [1435.5, 1113, 792, 470, 148],
      2,
    );
    expect(handles).toMatchObject([FIXED[0] as Pt, FIXED[1] as Pt]);
  });

  it('has round arcs, the first through its second point', () => {
    const { arcs } = draw('gann-square-fixed', FIXED);
    const [p1, p2] = FIXED as [Pt, Pt];
    const unit = Math.hypot(p2.x - p1.x, p2.y - p1.y);
    expect(arcs[0]).toMatchObject({ centre: p1, rx: expect.closeTo(unit) });
    expect(arcs.every((arc) => Math.abs(arc.rx - arc.ry) < 1e-9)).toBe(true);
    // Where its image's arcs meet its left side, up from point 1.
    near(
      arcs.slice(0, 7).map((arc) => p1.y - arc.ry),
      [1113.3, 980.3, 952.7, 791.9, 715.8, 470, 417.7],
      2,
    );
  });

  it('opens to its second point’s side, right and up where that’s straight above or level', () => {
    const p1 = { x: 500, y: 400 };
    expect(fixedCorner(p1, { x: 530, y: 440 })).toEqual({ x: 750, y: 650 });
    expect(fixedCorner(p1, { x: 470, y: 440 })).toEqual({ x: 250, y: 650 });
    expect(fixedCorner(p1, { x: 470, y: 360 })).toEqual({ x: 250, y: 150 });
    expect(fixedCorner(p1, { x: 500, y: 350 })).toEqual({ x: 750, y: 150 });
    expect(fixedCorner(p1, { x: 550, y: 400 })).toEqual({ x: 750, y: 150 });
  });

  it('has no texts at its corners, and turns round on Reverse', () => {
    const turned = draw('gann-square-fixed', FIXED, (style) => {
      style.fib.reverse = true;
    });
    expect(turned.labels).toEqual([]);
    expect(turned.arcs[0]?.centre).toEqual(fixedCorner(FIXED[0] as Pt, FIXED[1] as Pt));
  });
});
