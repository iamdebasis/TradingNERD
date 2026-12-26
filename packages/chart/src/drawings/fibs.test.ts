import { type DrawingStyle, defaultDrawingStyle, type FibPriceTool } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import { fromLogUnits, toLogUnits } from '../logPrice';
import {
  coeffText,
  type FibLevel,
  fibParts,
  fibPrice,
  LABEL_OFFSET,
  levelLabel,
  levelTexts,
  type PriceScale,
} from './fibs';
import type { Pt } from './geometry';

const SIZE = { width: 1000, height: 600 };
/** 1 px a price unit, 600 at the pane's top: a price's y is 600 less it. */
const LINEAR: PriceScale = { y: (price) => 600 - price, price: (y) => 600 - y };
/** A logarithmic one: 100 px for a price ten times another. */
const LOG: PriceScale = {
  y: (price) => 1_000 - 100 * toLogUnits(price, 4),
  price: (y) => fromLogUnits((1_000 - y) / 100, 4),
  log: true,
};
/** 6 px a character, whatever the font. */
const measure = (text: string) => text.length * 6;
const FAMILY = 'sans-serif';

const styleOf = (tool: FibPriceTool, change: (style: DrawingStyle) => void = () => {}) => {
  const style = defaultDrawingStyle(tool);
  change(style);
  return style;
};
/** The tool's parts from points given as [x, price]. */
const partsOf = (
  tool: FibPriceTool,
  at: [number, number][],
  change?: (style: DrawingStyle) => void,
  scale = LINEAR,
) => {
  const parts = fibParts(
    tool,
    at.map(([x, price]) => ({ x, y: scale.y(price) as number })),
    at.map(([, price]) => price),
    styleOf(tool, change),
    SIZE,
    scale,
  );
  if (!parts) throw new Error('no parts');
  return parts;
};
/** Only these levels on, in the dialog's own places. */
const only =
  (...shown: number[]) =>
  (style: DrawingStyle) => {
    for (const level of style.levels) level.visible = shown.includes(level.coeff);
  };

describe('a Fib level’s price (D7a)', () => {
  // TradingView's own images, their labels' prices as written: its Help Center's extension
  // (43000518137: points at 199.64, 180.33 and 236.58) and its GIF of typing on a retracement
  // (43000518158: 167.26, then 183.59). Their points show rounded to the cent, so 2 cents.
  it('is TradingView’s for a retracement: 0 at its second point, 1 at its first', () => {
    const at = (coeff: number) => fibPrice('fib-retracement', [167.26, 183.59], coeff, false);
    for (const [coeff, price] of [
      [0, 183.59],
      [0.236, 179.73],
      [0.382, 177.35],
      [0.5, 175.42],
      [0.618, 173.5],
      [0.786, 170.76],
      [1, 167.26],
      [1.618, 157.18],
      [2.618, 140.85],
      [3.618, 124.53],
    ] as const) {
      expect(Math.abs(at(coeff) - price), String(coeff)).toBeLessThan(0.025);
    }
  });

  it('is TradingView’s for an extension: the first two points’ move from the third', () => {
    const points = [199.64, 180.33, 236.58];
    const at = (coeff: number) => fibPrice('trend-based-fib-extension', points, coeff, false);
    for (const [coeff, price] of [
      [0, 236.58],
      [0.236, 232.02],
      [0.382, 229.2],
      [0.5, 226.92],
      [0.618, 224.64],
      [0.786, 221.4],
      [1, 217.27],
      [1.618, 205.33],
      [2.618, 186.01],
      [3.618, 166.7],
      [4.236, 154.76],
    ] as const) {
      expect(Math.abs(at(coeff) - price), String(coeff)).toBeLessThan(0.025);
    }
  });

  it('counts from the first point with Reverse, an extension’s move the other way', () => {
    expect(fibPrice('fib-retracement', [100, 200], 0, true)).toBe(100);
    expect(fibPrice('fib-retracement', [100, 200], 0.25, true)).toBe(125);
    expect(fibPrice('fib-retracement', [100, 200], 1, true)).toBe(200);
    expect(fibPrice('trend-based-fib-extension', [100, 200, 150], 1, false)).toBe(250);
    expect(fibPrice('trend-based-fib-extension', [100, 200, 150], 1, true)).toBe(50);
  });

  // Charts published on tradingview.com with "Fib levels based on log scale" on, their labels as
  // written (docs/SPEC.md §4.50): ETHBTC by the month (H4iFC5W3), whose digits tell a scale's
  // offset of 0.00001 from any other, and Bitcoin by the month (VYmnYtJd).
  it('is TradingView’s based on log scale, to the last decimal it writes', () => {
    const eth = (coeff: number) =>
      fibPrice('fib-retracement', [0.0015748, 0.156357], coeff, false, true);
    for (const [coeff, price] of [
      [0, '0.15635700'],
      [0.5, '0.01573200'],
      [0.618, '0.00914688'],
      [0.786, '0.00422377'],
      [1, '0.00157480'],
    ] as const) {
      expect(eth(coeff).toFixed(8), String(coeff)).toBe(price);
    }
    const btc = fibPrice('fib-retracement', [68_997.75, 15_473.78], 0.886, false, true);
    expect(btc).toBeCloseTo(58_186.43355663, 7);
  });

  it('is an extension’s move in the logarithms based on log scale, and Reverse’s', () => {
    const at = (coeff: number, reverse: boolean) =>
      fibPrice('trend-based-fib-extension', [100, 200, 150], coeff, reverse, true);
    expect(at(1, false)).toBeCloseTo(300, 3);
    expect(at(2, false)).toBeCloseTo(600, 3);
    expect(at(1, true)).toBeCloseTo(75, 3);
  });
});

describe('the levels on a logarithmic scale (D7f)', () => {
  const POINTS: [number, number][] = [
    [200, 1_000],
    [500, 100],
  ];
  const byLog = (style: DrawingStyle) => {
    only(0, 0.236, 0.5, 1, 1.618)(style);
    style.fib.logScale = true;
  };
  const ysOf = (levels: readonly FibLevel[]) => levels.map((level) => level.ends[0].y);

  it('are as far apart as their coefficients on screen with the option on', () => {
    const { levels } = partsOf('fib-retracement', POINTS, byLog, LOG);
    const [y0 = 0, y1 = 0] = [LOG.y(100) ?? 0, LOG.y(1_000) ?? 0];
    levels.forEach((level, i) => {
      expect(ysOf(levels)[i]).toBeCloseTo(y0 + level.coeff * (y1 - y0), 9);
      const price = fibPrice('fib-retracement', [1_000, 100], level.coeff, false, true);
      expect((level.price ?? 0) / price).toBeCloseTo(1, 10);
    });
    expect(levels.map((level) => level.price?.toFixed(2))).toEqual([
      '100.00',
      '172.19',
      '316.23',
      '1000.00',
      '4149.54',
    ]);
  });

  it('stay at their prices with the option off, as they do on a regular scale with it on', () => {
    const off = partsOf('fib-retracement', POINTS, only(0, 0.236, 0.5, 1, 1.618), LOG).levels;
    const regular = partsOf('fib-retracement', POINTS, byLog).levels;
    const prices = [100, 312.4, 550, 1_000, 1_556.2];
    for (const levels of [off, regular]) {
      levels.forEach((level, i) => {
        expect(level.price).toBeCloseTo(prices[i] ?? 0, 9);
      });
    }
    expect(ysOf(off)).toEqual(prices.map((price) => expect.closeTo(LOG.y(price) ?? 0, 9)));
    expect(ysOf(regular)).toEqual(prices.map((price) => expect.closeTo(600 - price, 9)));
  });

  it('are an extension’s too, from its third point, and with Reverse', () => {
    const three: [number, number][] = [
      [200, 100],
      [400, 1_000],
      [600, 500],
    ];
    const prices = (reverse: boolean) =>
      partsOf(
        'trend-based-fib-extension',
        three,
        (style) => {
          only(0, 0.5, 1)(style);
          Object.assign(style.fib, { logScale: true, reverse });
        },
        LOG,
      ).levels.map((level) => level.price?.toFixed(1));
    expect(prices(false)).toEqual(['500.0', '1581.1', '5000.0']);
    expect(prices(true)).toEqual(['500.0', '158.1', '50.0']);
  });
});

describe('a Fib tool on a pane (D7a)', () => {
  it('draws a retracement’s shown levels from its left point to its right, however it’s drawn', () => {
    const forward = partsOf('fib-retracement', [
      [200, 100],
      [500, 300],
    ]);
    const back = partsOf('fib-retracement', [
      [500, 100],
      [200, 300],
    ]);
    for (const parts of [forward, back]) {
      expect(parts.levels.map((level) => level.coeff)).toEqual([
        0, 0.236, 0.382, 0.5, 0.618, 0.786, 1, 1.618, 2.618, 3.618, 4.236,
      ]);
      const half = parts.looks.find((look) => look.coeff === 0.5);
      expect(half).toMatchObject({
        a: { x: 200, y: 400 },
        b: { x: 500, y: 400 },
        color: '#4CAF50',
        width: 2,
        lineStyle: 'solid',
        level: 3,
      });
    }
    // Its trend line in the drawing's own look, its two points its handles.
    expect(forward.lines).toEqual([
      [
        { x: 200, y: 500 },
        { x: 500, y: 300 },
      ],
    ]);
    expect(forward.handles.map(({ point, square }) => [point, square])).toEqual([
      [0, false],
      [1, false],
    ]);
  });

  it('draws an extension’s levels across its last two points, its trend line through all three', () => {
    const parts = partsOf('trend-based-fib-extension', [
      [100, 300],
      [200, 200],
      [600, 500],
    ]);
    expect(parts.looks.find((look) => look.coeff === 1)).toMatchObject({
      a: { x: 200, y: 200 },
      b: { x: 600, y: 200 },
    });
    expect(parts.lines).toHaveLength(2);
    expect(parts.lines[1]).toEqual([
      { x: 200, y: 400 },
      { x: 600, y: 100 },
    ]);
    expect(parts.handles).toHaveLength(3);
  });

  it('draws a channel’s levels parallel to its first line, 1 through its third point', () => {
    // TradingView's image of one (Help Center, 43000791610) at 2x: its points at (460.5, 1352.5),
    // (1902.5, 998.5) and (1600.5, 221.5); on its log scale the 0.236, 0.382, 0.5, 0.618 and
    // 0.786 levels start at x 365, 448, 515, 583 and 679 CSS px (read off the image).
    const points: Pt[] = [
      { x: 460.5 / 2, y: 1352.5 / 2 },
      { x: 1902.5 / 2, y: 998.5 / 2 },
      { x: 1600.5 / 2, y: 221.5 / 2 },
    ];
    // Its scale's logarithm between 878.73 at its first point and 4958.69 at its third.
    const per = Math.log(4958.69 / 878.73) / (1352.5 / 2 - 221.5 / 2);
    const log: PriceScale = {
      y: () => null,
      price: (y) => 878.73 * Math.exp((1352.5 / 2 - y) * per),
    };
    const parts = fibParts(
      'fib-channel',
      points,
      [878.73, 1511, 4958.69],
      styleOf('fib-channel'),
      { width: 1160, height: 730 },
      log,
    );
    const level = (coeff: number) => parts?.levels.find((each) => each.coeff === coeff) as FibLevel;
    for (const [coeff, x, price] of [
      [0, 230, 878.73],
      [0.236, 365, 1321.94],
      [0.382, 448, 1701.9],
      [0.5, 515, 2087.43],
      [0.618, 583, 2560.29],
      [0.786, 679, 3424.08],
      [1, 800, 4958.69],
    ] as const) {
      expect(Math.abs(level(coeff).ends[0].x - x), `${coeff}: x`).toBeLessThan(2);
      // The labels' prices, within half a pixel of its scale (0.15% a pixel).
      expect(Math.abs((level(coeff).price as number) / price - 1), `${coeff}`).toBeLessThan(0.002);
    }
    // No trend line of its own.
    expect(parts?.lines).toEqual([]);
  });

  it('runs on to the pane’s edges with Extend, its trend line as it was', () => {
    const at: [number, number][] = [
      [200, 100],
      [500, 300],
    ];
    const xs = (change: (style: DrawingStyle) => void) => {
      const { looks, lines } = partsOf('fib-retracement', at, change);
      expect(lines[0]?.map((p) => p.x)).toEqual([200, 500]);
      const half = looks.find((look) => look.coeff === 0.5);
      return [half && half.a.x <= 0, half && half.b.x >= SIZE.width];
    };
    expect(xs(() => {})).toEqual([false, false]);
    expect(
      xs((style) => {
        style.extendLeft = true;
      }),
    ).toEqual([true, false]);
    expect(
      xs((style) => {
        style.extendRight = true;
      }),
    ).toEqual([false, true]);
  });

  it('fills from each shown level to the next, at the background’s opacity, never taking a click', () => {
    const parts = partsOf(
      'fib-retracement',
      [
        [200, 100],
        [500, 300],
      ],
      only(0, 0.5, 1),
    );
    expect(parts.fillsTakeClicks).toBe(false);
    expect(parts.fills).toEqual([
      {
        points: [
          { x: 200, y: 300 },
          { x: 500, y: 300 },
          { x: 500, y: 400 },
          { x: 200, y: 400 },
        ],
        color: '#4CAF50',
        opacity: 0.2,
      },
      expect.objectContaining({ color: '#808080' }),
    ]);
  });

  it('goes by the dialog’s order, not the coefficients’: 1.272 after 4.236 runs back over them', () => {
    const { fills } = partsOf(
      'fib-retracement',
      [
        [200, 400],
        [500, 500],
      ],
      only(1, 4.236, 1.272),
    );
    expect(fills.map((fill) => fill.color)).toEqual(['#E91E63', '#FF9800']);
    // From 4.236 back to 1.272.
    expect(fills[1]?.points[0]?.y).toBeCloseTo(600 - (500 - 423.6), 6);
    expect(fills[1]?.points[2]?.y).toBeCloseTo(600 - (500 - 127.2), 6);
  });

  it('colors a channel’s bands by their first level, the others’ by their second', () => {
    const at: [number, number][] = [
      [200, 100],
      [500, 150],
      [250, 300],
    ];
    const shown = only(0, 0.236, 0.382);
    expect(partsOf('fib-channel', at, shown).fills.map((fill) => fill.color)).toEqual([
      '#808080',
      '#F23645',
    ]);
    expect(partsOf('trend-based-fib-extension', at, shown).fills.map((f) => f.color)).toEqual([
      '#F23645',
      '#FF9800',
    ]);
  });

  it('hides its trend line or its background, and leaves a level off the scale out', () => {
    const at: [number, number][] = [
      [200, 100],
      [500, 300],
    ];
    const bare = partsOf('fib-retracement', at, (style) => {
      style.lineVisible = false;
      style.fill.on = false;
    });
    expect([bare.lines, bare.fills]).toEqual([[], []]);
    expect(bare.looks.length).toBeGreaterThan(0);
    // A scale that only holds prices over 0 (a logarithmic one).
    const positive: PriceScale = { ...LINEAR, y: (p) => (p > 0 ? 600 - p : null) };
    const kept = partsOf('fib-retracement', at, undefined, positive);
    expect(Math.max(...kept.levels.map((level) => level.coeff))).toBe(1);
  });

  it('keeps a band whose level is far off the pane within what a canvas can draw', () => {
    const { fills } = partsOf('fib-retracement', [
      [200, 100],
      [500, 3_000_000],
    ]);
    expect(fills).toHaveLength(10);
    for (const fill of fills) {
      for (const point of fill.points) expect(Math.abs(point.y)).toBeLessThanOrEqual(100_000);
    }
  });
});

describe('a Fib level’s label and text (D7a)', () => {
  const level: FibLevel = {
    index: 1,
    coeff: 0.236,
    price: 179.73,
    color: '#F23645',
    ends: [
      { x: 200, y: 300 },
      { x: 500, y: 300 },
    ],
    extendLeft: false,
    extendRight: false,
  };
  const { fib } = defaultDrawingStyle('fib-retracement');
  const typed = (value: string) => ({ value, placeholder: false, exact: false });
  const laid = (
    text: string | null,
    change: Partial<typeof fib> = {},
    of: Partial<FibLevel> = {},
    label = '0.236 (179.73)',
  ) =>
    levelTexts(
      { ...level, ...of },
      label,
      text === null ? null : typed(text),
      { ...fib, ...change },
      SIZE.width,
      FAMILY,
      measure,
    );

  it('reads "0.236 (179.73)", its level alone without Prices, its price in brackets without Levels', () => {
    const at = { coeff: 0.236 };
    expect(levelLabel(at, '179.73', fib)).toBe('0.236 (179.73)');
    expect(levelLabel(at, '179.73', { ...fib, showPrices: false })).toBe('0.236');
    expect(levelLabel(at, '179.73', { ...fib, showLevels: false })).toBe('(179.73)');
    expect(levelLabel(at, '179.73', { ...fib, showLevels: false, showPrices: false })).toBe('');
    expect(levelLabel(at, '179.73', { ...fib, percents: true })).toBe('23.60% (179.73)');
  });

  it('writes a coefficient without zeros at its end, at most 4 decimals, a channel’s 3', () => {
    expect([0, 1, 0.5, -0.27, 1.23456].map((c) => coeffText(c, false))).toEqual([
      '0',
      '1',
      '0.5',
      '-0.27',
      '1.2346',
    ]);
    expect(coeffText(1.23456, false, 3)).toBe('1.235');
    expect(coeffText(-0.00001, false)).toBe('0');
    expect([0, 0.618, 1].map((c) => coeffText(c, true))).toEqual(['0.00%', '61.80%', '100.00%']);
  });

  it('sits left of its level, as far off as TradingView’s, centred on the line, which stays whole', () => {
    const { label, text, gaps } = laid(null);
    expect(text).toBeNull();
    expect(gaps).toEqual([]);
    // 8 px from the level's end to the text's: 4 px, then a third of 12 (its images: 8.8 to the
    // last bracket's ink).
    expect((label?.left ?? 0) + (label?.width ?? 0)).toBe(200 - LABEL_OFFSET - 4);
    expect((label?.top ?? 0) + (label?.height ?? 0) / 2).toBe(300);
    expect(label).toMatchObject({ color: '#F23645', size: 12, lines: ['0.236 (179.73)'] });
  });

  it('starts inside the pane’s edge its level runs on to, over it at Top, as TradingView’s GIF', () => {
    const out = laid(null, { labelV: 'bottom' }, { extendLeft: true });
    expect(out.label?.left).toBe(8);
    // Over the line, a third of its size: the line whole.
    expect((out.label?.top ?? 0) + 12).toBe(296);
    expect(out.gaps).toEqual([]);
    // On the line, the line is left out round it.
    const on = laid(null, {}, { extendLeft: true });
    expect(on.gaps).toEqual([{ left: 4, top: 290, right: 8 + 14 * 6 + 4, bottom: 310 }]);
  });

  it('sits right of its level, or inside the pane’s right edge its level runs on to', () => {
    expect(laid(null, { labelH: 'right' }).label?.left).toBe(508);
    const out = laid(null, { labelH: 'right' }, { extendRight: true });
    expect((out.label?.left ?? 0) + (out.label?.width ?? 0)).toBe(SIZE.width - 8);
  });

  it('sits in the middle of its level as drawn, under it at Bottom', () => {
    const out = laid(null, { labelH: 'center', labelV: 'top' });
    expect(out.label?.left).toBe(350 - 42);
    expect(out.label?.top).toBe(304);
    const wide = laid(null, { labelH: 'center' }, { extendRight: true });
    expect((wide.label?.left ?? 0) + 42).toBe((200 + SIZE.width) / 2);
  });

  it('puts its text on the middle of its level, the line left out 4 px each side of it', () => {
    const { text, label, gaps } = laid('Text1');
    expect(label?.lines).toEqual(['0.236 (179.73)']);
    expect(text).toMatchObject({ lines: ['Text1'], left: 335, width: 30, placeholder: false });
    expect(gaps).toEqual([{ left: 331, top: 290, right: 369, bottom: 310 }]);
  });

  it('joins a label and a text in the same place with a dot, as TradingView does', () => {
    const { label, text, gaps } = laid('Text2', { textH: 'left' });
    expect([label?.lines[0], text?.lines[0]]).toEqual(['0.236 (179.73) · ', 'Text2']);
    // One run of text, ending where a label alone would.
    expect(text?.left).toBe((label?.left ?? 0) + (label?.width ?? 0));
    expect((text?.left ?? 0) + (text?.width ?? 0)).toBe(192);
    expect(text?.top).toBe(label?.top);
    expect(gaps).toEqual([]);
    // Another row: each at its own place.
    const apart = laid('Text2', { textH: 'left', textV: 'bottom' });
    expect(apart.label?.lines).toEqual(['0.236 (179.73)']);
    expect((apart.text?.left ?? 0) + (apart.text?.width ?? 0)).toBe(192);
    expect(apart.text?.top).toBe(300 - 4 - 12);
    // No label: its text alone, no dot.
    expect(laid('Text2', { textH: 'left' }, {}, '').text?.lines).toEqual(['Text2']);
  });

  it('writes no blank text, but keeps an empty one’s place while it’s typed in', () => {
    expect(laid('   ').text).toBeNull();
    const typing = levelTexts(
      level,
      '',
      { value: '', placeholder: false, exact: true },
      fib,
      SIZE.width,
      FAMILY,
      measure,
    );
    // TradingView's GIF: 8 px of the line left out round the caret.
    expect(typing.text).toMatchObject({ left: 350, width: 0 });
    expect(typing.gaps).toEqual([{ left: 346, top: 290, right: 354, bottom: 310 }]);
  });

  it('says when it’s a placeholder', () => {
    const { text } = levelTexts(
      level,
      '',
      { value: '+ Add text', placeholder: true, exact: false },
      fib,
      SIZE.width,
      FAMILY,
      measure,
    );
    expect(text?.placeholder).toBe(true);
  });

  it('sits beside a channel’s sloped level at its own end, level itself', () => {
    const sloped: Partial<FibLevel> = {
      ends: [
        { x: 200, y: 300 },
        { x: 500, y: 200 },
      ],
      extendLeft: true,
    };
    const left = laid(null, {}, sloped);
    expect((left.label?.left ?? 0) + (left.label?.width ?? 0)).toBe(192);
    expect((left.label?.top ?? 0) + 6).toBe(300);
    expect(left.label?.angle).toBe(0);
    // Its line runs on under it: left out in the label's box.
    expect(left.gaps).toEqual([{ left: 192 - 84 - 4, top: 290, right: 196, bottom: 310 }]);
    // Not extended, its line starts past the label.
    expect(laid(null, {}, { ...sloped, extendLeft: false }).gaps).toEqual([]);
    const centre = laid(null, { labelH: 'center' }, sloped);
    expect((centre.label?.top ?? 0) + 6).toBe(250);
    expect(centre.gaps).toHaveLength(1);
  });
});
