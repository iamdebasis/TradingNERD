import { type Bar, defaultDrawingStyle } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import { formatPrice } from '../format';
import {
  cutAround,
  formatRangeVolume,
  MEASURE_LOOK,
  MEASURE_PLACE,
  MEASURE_STATS,
  measureParts,
  type RangeInput,
  rangeLabelLayout,
  rangeParts,
  rangeRows,
  volumeBetween,
} from './ranges';

const size = { width: 800, height: 500 };
const a = { x: 100, y: 400 };
const b = { x: 300, y: 100 };

describe('rangeParts', () => {
  it('draws a Price range’s lines at both prices, a middle line down with its arrow at point 2', () => {
    const parts = rangeParts('price', a, b, defaultDrawingStyle('price-range'), size);
    expect(parts.lines).toEqual([
      [
        { x: 100, y: 400 },
        { x: 300, y: 400 },
      ],
      [
        { x: 100, y: 100 },
        { x: 300, y: 100 },
      ],
    ]);
    expect(parts.middles).toEqual([
      [
        { x: 200, y: 400 },
        { x: 200, y: 100 },
      ],
    ]);
    // The tip at point 2's price, pointing away from point 1's.
    expect(parts.arrows).toEqual([
      [
        { x: 200, y: 100 },
        { x: 200, y: 400 },
      ],
    ]);
    expect(parts.box).toEqual({ left: 100, top: 100, right: 300, bottom: 400 });
    expect(parts.fills).toEqual([
      {
        points: [
          { x: 100, y: 100 },
          { x: 300, y: 100 },
          { x: 300, y: 400 },
          { x: 100, y: 400 },
        ],
        color: '#2962FF26',
        opacity: 1,
      },
    ]);
    expect(parts.handles).toEqual([
      { x: 100, y: 400, point: 0, square: false },
      { x: 300, y: 100, point: 1, square: false },
    ]);
    expect(parts.looks).toEqual([]);
  });

  it('draws a Date range’s lines at both times, a middle line across with its arrow at point 2', () => {
    const parts = rangeParts('time', a, b, defaultDrawingStyle('date-range'), size);
    expect(parts.lines).toEqual([
      [
        { x: 100, y: 100 },
        { x: 100, y: 400 },
      ],
      [
        { x: 300, y: 100 },
        { x: 300, y: 400 },
      ],
    ]);
    expect(parts.middles).toEqual([
      [
        { x: 100, y: 250 },
        { x: 300, y: 250 },
      ],
    ]);
    expect(parts.arrows).toEqual([
      [
        { x: 300, y: 250 },
        { x: 100, y: 250 },
      ],
    ]);
  });

  it('draws a Date and price range’s two middle lines, no edge lines, its border only when on', () => {
    const style = defaultDrawingStyle('date-price-range');
    const parts = rangeParts('both', a, b, style, size);
    expect(parts.lines).toEqual([]);
    expect(parts.middles).toHaveLength(2);
    expect(parts.arrows).toHaveLength(2);
    expect(parts.looks).toEqual([]);
    style.border = { visible: true, color: '#F23645', width: 3, lineStyle: 'dashed' };
    const bordered = rangeParts('both', a, b, style, size);
    expect(bordered.looks).toHaveLength(4);
    expect(bordered.looks[0]).toEqual({
      a: { x: 100, y: 100 },
      b: { x: 300, y: 100 },
      color: '#F23645',
      width: 3,
      lineStyle: 'dashed',
    });
    // A Price range's and a Date range's Border isn't theirs to draw.
    const price = defaultDrawingStyle('price-range');
    price.border = { ...style.border };
    expect(rangeParts('price', a, b, price, size).looks).toEqual([]);
  });

  it('extends a Price range left and right, a Date range up and down, never a Date and price range', () => {
    const style = defaultDrawingStyle('price-range');
    style.extendLeft = true;
    style.extendRight = true;
    style.extendTop = true;
    style.extendBottom = true;
    expect(rangeParts('price', a, b, style, size).box).toEqual({
      left: -4,
      top: 100,
      right: 804,
      bottom: 400,
    });
    expect(rangeParts('price', a, b, style, size).lines[0]).toEqual([
      { x: -4, y: 400 },
      { x: 804, y: 400 },
    ]);
    expect(rangeParts('time', a, b, style, size).box).toEqual({
      left: 100,
      top: -4,
      right: 300,
      bottom: 504,
    });
    expect(rangeParts('both', a, b, style, size).box).toEqual({
      left: 100,
      top: 100,
      right: 300,
      bottom: 400,
    });
    // The middle line stays between the points, the text's frame on the pane.
    const extended = rangeParts('price', a, b, style, size);
    expect(extended.middles[0]?.[0].x).toBe(200);
    expect(extended.frame?.upper[0]).toEqual({ x: 0, y: 100 });
    expect(extended.frame?.upper[1]).toEqual({ x: 800, y: 100 });
  });

  it('draws the arrow on a middle line 15 line widths long, 25 on a Date and price range', () => {
    const style = defaultDrawingStyle('price-range');
    const short = (dy: number, tool: 'price' | 'both') =>
      rangeParts(tool, { x: 100, y: 200 }, { x: 400, y: 200 - dy }, style, size).arrows?.length;
    expect(short(29, 'price')).toBe(0);
    expect(short(30, 'price')).toBe(1);
    // Its across line is 300 px, so only the down line's arrow comes and goes.
    expect(short(49, 'both')).toBe(1);
    expect(short(50, 'both')).toBe(2);
    style.width = 1;
    expect(short(15, 'price')).toBe(1);
  });

  it('takes a click inside its box only while it’s filled', () => {
    const style = defaultDrawingStyle('date-range');
    expect(rangeParts('time', a, b, style, size).fillsTakeClicks).toBe(true);
    style.fill.on = false;
    const empty = rangeParts('time', a, b, style, size);
    expect(empty.fillsTakeClicks).toBe(false);
    expect(empty.fills).toEqual([]);
  });
});

const input = (overrides: Partial<RangeInput> = {}): RangeInput => ({
  measures: 'both',
  from: { price: 4_958.6, time: 1_700_000_000 },
  to: { price: 1_918.6, time: 1_700_000_000 + 364 * 86_400 },
  bars: 52,
  stats: defaultDrawingStyle('date-price-range').stats,
  formatPrice: (value) => formatPrice(value, 2),
  tickSize: 0.01,
  volume: 3_580_000_000_000,
  ...overrides,
});

describe('rangeRows', () => {
  it('writes a fall as TradingView’s image of August 2026 does', () => {
    expect(rangeRows(input())).toEqual([
      '−3,040.00 (−61.31%) −304,000',
      '52 bars, 364d',
      'Vol 3.58\u202FT',
    ]);
  });

  it('writes a rise as TradingView’s Measure GIF of January 2025 does', () => {
    const rows = rangeRows(
      input({
        from: { price: 165.35, time: 0 },
        to: { price: 247.18, time: 244 * 86_400 },
        bars: 169,
        volume: 9_790_000_000,
      }),
    );
    expect(rows).toEqual(['81.83 (49.49%) 8,183', '169 bars, 244d', 'Vol 9.79\u202FB']);
  });

  it('writes no time for none, as TradingView’s Measure GIF of January 2025 does', () => {
    const none = input({
      from: { price: 165.36, time: 1_710_892_800 },
      to: { price: 165.36, time: 1_710_892_800 },
      bars: 0,
      volume: 53_423_100,
    });
    expect(rangeRows(none)).toEqual(['0.00 (0.00%) 0', '0 bars, ', 'Vol 53.42\u202FM']);
    const stats = { ...defaultDrawingStyle('date-range').stats, barsRange: false };
    expect(rangeRows(input({ ...none, measures: 'time', stats, volume: null }))).toEqual([]);
  });

  it('groups a percent, bars and days past 999, signed too', () => {
    const long = {
      from: { price: 4_000, time: 0 },
      to: { price: 92_000, time: 1_187 * 86_400 },
      bars: 1_187,
      volume: null,
    };
    expect(rangeRows(input(long))).toEqual([
      '88,000.00 (2,200.00%) 8,800,000',
      '1,187 bars, 1,187d',
    ]);
    const back = input({ ...long, from: long.to, to: long.from, bars: -1_187, measures: 'time' });
    expect(rangeRows(back)).toEqual(['−1,187 bars, −1,187d']);
  });

  it('writes one bar as “1 bars”, as TradingView does', () => {
    const one = input({ measures: 'time', bars: 1, to: { price: 1, time: 1_700_086_400 } });
    expect(rangeRows(one)[0]).toBe('1 bars, 1d');
  });

  it('shows only what the tool measures: a Price range’s prices, a Date range’s bars and volume', () => {
    expect(rangeRows(input({ measures: 'price' }))).toEqual(['−3,040.00 (−61.31%) −304,000']);
    expect(rangeRows(input({ measures: 'time' }))).toEqual(['52 bars, 364d', 'Vol 3.58\u202FT']);
  });

  it('leaves out each stat that’s off, the percent without brackets alone', () => {
    const stats = { ...defaultDrawingStyle('date-price-range').stats };
    stats.priceRange = false;
    stats.dateTimeRange = false;
    stats.volume = false;
    expect(rangeRows(input({ stats }))).toEqual(['−61.31% −304,000', '52 bars']);
    stats.pips = false;
    stats.barsRange = false;
    expect(rangeRows(input({ stats }))).toEqual(['−61.31%']);
    stats.percentChange = false;
    expect(rangeRows(input({ stats }))).toEqual([]);
  });

  it('shows no volume for a symbol without it, “Vol 0” for a range with none traded', () => {
    expect(rangeRows(input({ volume: null }))).toEqual([
      '−3,040.00 (−61.31%) −304,000',
      '52 bars, 364d',
    ]);
    expect(rangeRows(input({ volume: 0 }))[2]).toBe('Vol 0');
  });

  it('writes a range drawn back in time with true minuses, and no minus on nothing', () => {
    const back = input({
      from: { price: 10, time: 1_000_000 },
      to: { price: 10, time: 1_000_000 - 3 * 3_600 - 1_800 },
      bars: -14,
    });
    expect(rangeRows(back).slice(0, 2)).toEqual(['0.00 (0.00%) 0', '−14 bars, −3h 30m']);
  });

  it('writes the percent and pips of a price at zero as nothing to divide by', () => {
    const zero = input({ measures: 'price', from: { price: 0, time: 0 } });
    expect(rangeRows(zero)).toEqual(['1,918.60 191,860']);
  });
});

describe('cutAround', () => {
  const rect = { left: 90, top: 190, right: 110, bottom: 210 };

  it('leaves out the part of a middle line through its text’s box', () => {
    expect(
      cutAround(
        [
          { x: 100, y: 300 },
          { x: 100, y: 100 },
        ],
        rect,
      ),
    ).toEqual([
      [
        { x: 100, y: 300 },
        { x: 100, y: 210 },
      ],
      [
        { x: 100, y: 190 },
        { x: 100, y: 100 },
      ],
    ]);
    expect(
      cutAround(
        [
          { x: 0, y: 200 },
          { x: 300, y: 200 },
        ],
        rect,
      ),
    ).toEqual([
      [
        { x: 0, y: 200 },
        { x: 90, y: 200 },
      ],
      [
        { x: 110, y: 200 },
        { x: 300, y: 200 },
      ],
    ]);
  });

  it('keeps a line that misses the box whole', () => {
    const line: [{ x: number; y: number }, { x: number; y: number }] = [
      { x: 50, y: 300 },
      { x: 50, y: 100 },
    ];
    expect(cutAround(line, rect)).toEqual([line]);
  });
});

describe('the label’s numbers', () => {
  it('writes a volume with a narrow space before its unit', () => {
    expect(formatRangeVolume(3_580_000_000_000)).toBe('3.58\u202FT');
    expect(formatRangeVolume(12_340)).toBe('12.34\u202FK');
    expect(formatRangeVolume(532.471)).toBe('532.47');
    expect(formatRangeVolume(1.25e15)).toBe('1,250\u202FT');
  });
});

describe('volumeBetween', () => {
  const bar = (time: number, volume: number): Bar => ({
    time,
    open: 1,
    high: 1,
    low: 1,
    close: 1,
    volume,
  });
  const bars = [bar(0, 1), bar(60, 2), bar(120, 4), bar(180, 8), bar(240, 16)];

  // The points as the chart places them: their logical indexes.
  it('adds the bars from the earlier point’s to the later one’s, both counted', () => {
    expect(volumeBetween(bars, 1, 3)).toBe(2 + 4 + 8);
    expect(volumeBetween(bars, 3, 1)).toBe(2 + 4 + 8);
    expect(volumeBetween(bars, 0, 5)).toBe(31);
    expect(volumeBetween(bars, 1, 1)).toBe(2);
    expect(volumeBetween(bars, 5, 15)).toBe(0);
    expect(volumeBetween(bars, -3, -1)).toBe(0);
    expect(volumeBetween([], 0, 2)).toBe(0);
    expect(volumeBetween(bars, Number.NaN, 2)).toBe(0);
  });

  it('counts as TradingView’s Measure GIF of January 2025 does (AAPL, 1D)', () => {
    // 20 and 21 March 2024: "0 bars" shows the first's volume, "1 bars" both.
    const day = 1_710_892_800;
    const aapl = [bar(day, 53_423_100), bar(day + 86_400, 106_181_300)];
    expect(formatRangeVolume(volumeBetween(aapl, 0, 0))).toBe('53.42\u202FM');
    expect(formatRangeVolume(volumeBetween(aapl, 0, 1))).toBe('159.6\u202FM');
  });

  it('counts the bar a point between two bars’ opens is in, at either end', () => {
    // As a range drawn on 1h and seen on 4h has them: a point at 13:00 is in the bar of 12:00.
    expect(volumeBetween(bars, 1.5, 3.5)).toBe(2 + 4 + 8);
    expect(volumeBetween(bars, 3.25, 1.75)).toBe(2 + 4 + 8);
    expect(volumeBetween(bars, 1.5, 1.5)).toBe(2);
    // Before the first bar, from the first; inside the last bar, the last; past it, none.
    expect(volumeBetween(bars, -2.5, 1)).toBe(1 + 2);
    expect(volumeBetween(bars, 4.5, 9)).toBe(16);
    // A bar's own time a hair under its index, from a sum's rounding, is still that bar.
    expect(volumeBetween(bars, 2 - 1e-12, 2)).toBe(4);
  });
});

describe('rangeLabelLayout', () => {
  const measure = (text: string) => text.length * 7;
  const box = { left: 100, top: 100, right: 300, bottom: 400 };

  it('puts a rise’s label 10 px over its box, centred on its points, padded as TradingView’s', () => {
    const layout = rangeLabelLayout(['abc', 'abcdef'], box, a, b, 12, measure, size);
    // 42 px of text, 8.8 px each side; two rows of 12 px 8 px apart, 6.4 px over and under: on
    // whole pixels.
    expect(layout?.width).toBe(60);
    expect(layout?.height).toBe(45);
    expect(layout?.top).toBe(100 - 10 - 45);
    expect(layout?.left).toBe(170);
    expect(layout?.rows.map((row) => [row.text, row.x])).toEqual([
      ['abc', 200],
      ['abcdef', 200],
    ]);
    // The rows' 32 px block in the middle of the box's 45.
    expect(layout?.rows[0]?.y).toBeCloseTo(45 + 6.5 + 6);
    expect(layout?.rows[1]?.y).toBeCloseTo(45 + 6.5 + 6 + 20);
  });

  it('puts a fall’s label 10 px under its box, a row 25 px tall and three 65, as TradingView’s', () => {
    const layout = rangeLabelLayout(['abc'], box, b, a, 12, measure, size);
    expect(layout?.top).toBe(410);
    expect(layout?.height).toBe(25);
    expect(rangeLabelLayout(['a', 'b', 'c'], box, b, a, 12, measure, size)?.height).toBe(65);
  });

  it('turns to the other side where it doesn’t fit, and stays on the pane', () => {
    const high = { left: 100, top: 20, right: 300, bottom: 200 };
    expect(rangeLabelLayout(['abc'], high, a, b, 12, measure, size)?.top).toBe(210);
    const tall = { left: 100, top: 20, right: 300, bottom: 490 };
    expect(rangeLabelLayout(['abc'], tall, a, b, 12, measure, size)?.top).toBe(0);
    const edge = rangeLabelLayout(['abc'], box, { x: 0, y: 400 }, { x: 0, y: 100 }, 12, measure, {
      width: 800,
      height: 500,
    });
    expect(edge?.left).toBe(0);
  });

  it('has no label without rows', () => {
    expect(rangeLabelLayout([], box, a, b, 12, measure, size)).toBeNull();
  });

  it('pads Measure’s 9 px round its rows, three 70 px tall, as TradingView’s GIF of January 2025', () => {
    const rows = ['81.83 (49.49%) 8,183', '169 bars, 244d', 'Vol 9.79 B'];
    const layout = rangeLabelLayout(rows, box, a, b, 12, measure, size, MEASURE_PLACE);
    expect(layout?.height).toBe(70);
    expect(layout?.width).toBe(20 * 7 + 18);
    expect(layout?.top).toBe(100 - 10 - 70);
    expect(layout?.rows[0]?.y).toBeCloseTo(20 + 9 + 6);
  });

  it('keeps Measure’s on its side where it doesn’t fit, pushed onto the pane, as TradingView’s', () => {
    // A Shift+click near the pane's foot: its label stays under the point, over it.
    const point = { left: 100, top: 460, right: 100, bottom: 460 };
    const at = { x: 100, y: 460 };
    const rows = ['0.00 (0.00%) 0', '0 bars, ', 'Vol 53.42 M'];
    const foot = rangeLabelLayout(rows, point, at, at, 12, measure, size, MEASURE_PLACE);
    expect(foot?.top).toBe(500 - 70);
    // A rise near the top stays over it, pushed down onto the pane.
    const high = { left: 100, top: 20, right: 300, bottom: 200 };
    const rise = rangeLabelLayout(rows, high, a, b, 12, measure, size, MEASURE_PLACE);
    expect(rise?.top).toBe(0);
    expect(rangeLabelLayout(['abc'], high, a, b, 12, measure, size)?.top).toBe(210);
  });
});

describe('measureParts', () => {
  it('draws Measure’s lines across and down its middle, arrows at the second point', () => {
    const parts = measureParts({ x: 100, y: 400 }, { x: 300, y: 100 }, false);
    expect(parts.box).toEqual({ left: 100, top: 100, right: 300, bottom: 400 });
    expect(parts.lines).toEqual([
      [
        { x: 100, y: 250 },
        { x: 300, y: 250 },
      ],
      [
        { x: 200, y: 400 },
        { x: 200, y: 100 },
      ],
    ]);
    expect(parts.arrows).toEqual([
      [
        { x: 300, y: 250 },
        { x: 100, y: 250 },
      ],
      [
        { x: 200, y: 100 },
        { x: 200, y: 400 },
      ],
    ]);
    // TradingView's blue, its lines in the blue's 600 (its GIF of January 2025).
    expect([parts.color, parts.line]).toEqual(['#2962FF', '#1E53E5']);
  });

  it('shows an arrow from 50 px, as the GIF’s show none at 44 px and one at 53', () => {
    const short = measureParts({ x: 0, y: 0 }, { x: 44, y: 49.9 }, true);
    expect(short.lines).toHaveLength(2);
    expect(short.arrows).toEqual([]);
    const long = measureParts({ x: 0, y: 0 }, { x: 53, y: 50 }, true);
    expect(long.arrows).toHaveLength(2);
  });

  it('draws no line without width or height, and a fall in red', () => {
    expect(measureParts({ x: 10, y: 10 }, { x: 10, y: 10 }, false).lines).toEqual([]);
    const flat = measureParts({ x: 10, y: 10 }, { x: 90, y: 10 }, true);
    expect(flat.lines).toHaveLength(1);
    expect([flat.color, flat.line]).toEqual([MEASURE_LOOK.fall.color, MEASURE_LOOK.fall.line]);
  });

  it('labels every stat, as TradingView’s GIF does', () => {
    const rows = rangeRows(
      input({
        measures: 'both',
        stats: MEASURE_STATS,
        from: { price: 165.35, time: 0 },
        to: { price: 247.18, time: 244 * 86_400 },
        bars: 169,
        volume: 9_790_000_000,
      }),
    );
    expect(rows).toEqual(['81.83 (49.49%) 8,183', '169 bars, 244d', 'Vol 9.79\u202FB']);
  });
});
