import { describe, expect, it } from 'vitest';
import { MAX_GLYPH_SIZE, MIN_GLYPH_SIZE } from './drawingGlyphs.ts';
import {
  ANNOTATION_TOOLS,
  ARROW_DOWN_RED,
  ARROW_MARKER_BLUE,
  ARROW_TOOLS,
  ARROW_UP_GREEN,
  BRUSH_TOOLS,
  CHANNEL_TOOLS,
  CONTENT_TOOLS,
  CYCLE_TOOLS,
  copyStyle,
  curveThroughPoints,
  DRAWING_BLUE,
  DRAWING_RED,
  DRAWING_TOOLS,
  type Drawing,
  type DrawingLevel,
  type DrawingTool,
  type DrawingVisibility,
  defaultDrawingStyle,
  defaultVisibility,
  displayName,
  drawingName,
  drawingsFileOf,
  drawingsKey,
  ELLIOTT_DEGREE_NAMES,
  ELLIOTT_DEGREES,
  ELLIOTT_TOOLS,
  FIB_FAN_LEVELS,
  FIB_LEVELS,
  FIB_PRICE_TOOLS,
  FIB_RING_LEVELS,
  FIB_ROUND_TOOLS,
  FIB_TIME_TOOLS,
  FIB_TIME_ZONE_LEVELS,
  FIB_TOOLS,
  FIB_WEDGE_LEVELS,
  FORECASTING_TOOLS,
  GANN_ANGLES,
  GANN_ARCS,
  GANN_BOX_LEVELS,
  GANN_FAN_LEVELS,
  GANN_FANS,
  GANN_SQUARE_LEVELS,
  GANN_TOOLS,
  GEOMETRIC_TOOLS,
  gannName,
  HIGHLIGHTER_WIDTH,
  hasAnyPoints,
  ICON_TOOLS,
  imageContentType,
  intervalVisibility,
  isAnnotationTool,
  isArrowMark,
  isArrowTool,
  isBrushTool,
  isClickTool,
  isContentTool,
  isCycleTool,
  isElliottTool,
  isFibOrGannTool,
  isFibPriceTool,
  isFibRoundTool,
  isFibTimeTool,
  isFibTool,
  isForecastGroupTool,
  isForecastingTool,
  isGannSquareTool,
  isGannTool,
  isGeometricTool,
  isIconTool,
  isImageFile,
  isLineTool,
  isMeasurerTool,
  isNoteTool,
  isPatternGroupTool,
  isPatternTool,
  isPositionTool,
  isProfileTool,
  isShapeTool,
  isVolumeTool,
  layoutDrawingOf,
  levelName,
  levelText,
  MAX_DRAWING_NAME,
  MAX_DRAWING_POINTS,
  MAX_DRAWING_TEXT,
  MAX_DRAWINGS_PER_SYMBOL,
  MAX_IMAGE_PIXELS,
  MAX_IMAGE_SIDE,
  MAX_LEVEL_COEFF,
  MAX_LEVEL_TEXT,
  MAX_WRAP_WIDTH,
  MEASURER_TOOLS,
  MIN_IMAGE_SIDE,
  MIN_WRAP_WIDTH,
  NOTE_TOOLS,
  newDrawing,
  newDrawingId,
  newDrawingText,
  newGlyph,
  newImageDrawing,
  newPatternDrawing,
  PATTERN_TOOLS,
  PITCHFAN_LEVELS,
  PITCHFORK_LEVELS,
  PITCHFORK_TOOLS,
  POSITION_TOOLS,
  parseDrawing,
  parseDrawingStyle,
  parseDrawingsChange,
  parseDrawingsFile,
  parseDrawingsRemoval,
  parseLayoutDrawings,
  parseSymbolDrawings,
  pointsFit,
  recolorDrawing,
  SHAPE_TOOLS,
  sameDrawing,
  settledPoints,
  stampDrawings,
  TOOL_NAMES,
  TOOL_OPTIONS,
  TOOL_POINTS,
  TREND_FIB_TIME_LEVELS,
  TREND_LINE_TOOLS,
  toolClicks,
  VOLUME_TOOLS,
  type VolumeTool,
  visibilityRowOf,
  visibleOn,
  withChange,
  withLineStyle,
  withLineWidth,
} from './drawings.ts';
import { applyDrawingStyle, styleWithoutText } from './drawingTemplates.ts';
import {
  DEFAULT_FORECAST,
  DEFAULT_GHOST,
  DEFAULT_PATTERN,
  DEFAULT_SECTOR,
  ghostSeed,
  MAX_PATTERN_BARS,
  type PatternBar,
} from './forecasts.ts';
import { BARS, OLDER } from './paintOrder.ts';
import { DEFAULT_POSITION, MIN_POSITION_NUMBER } from './positions.ts';
import { PROTOCOL_VERSION } from './protocol.ts';
import { parseResolution } from './resolution.ts';
import {
  DEFAULT_PROFILE,
  DEFAULT_VWAP,
  type ProfileSettings,
  type VwapSettings,
} from './volumeTools.ts';

const res = (text: string) => {
  const parsed = parseResolution(text);
  if (!parsed) throw new Error(`not an interval: ${text}`);
  return parsed;
};

const line = () =>
  newDrawing('d1', 'trend-line', [
    { time: 1_700_000_000, price: 1.5 },
    { time: 1_700_086_400, price: 1.7 },
  ]);

/** The lines whose text is typed on the chart, in the tools' order (TradingView's). */
const LINES_TYPED_ON = [
  'trend-line',
  'ray',
  'info-line',
  'extended-line',
  'horizontal-line',
  'horizontal-ray',
  'vertical-line',
  'arrow',
];

describe('a tool starts with TradingView’s style (provisional, §11)', () => {
  it('draws the line tools in TradingView’s blue at 2 px, solid', () => {
    for (const tool of ['trend-line', 'ray', 'horizontal-line', 'vertical-line'] as const) {
      const style = defaultDrawingStyle(tool);
      expect([style.color, style.width, style.lineStyle]).toEqual([DRAWING_BLUE, 2, 'solid']);
    }
  });

  it('extends a ray to the right and an extended line both ways; a trendline not at all', () => {
    const extend = (tool: Parameters<typeof defaultDrawingStyle>[0]) => {
      const style = defaultDrawingStyle(tool);
      return [style.extendLeft, style.extendRight];
    };
    expect(extend('trend-line')).toEqual([false, false]);
    expect(extend('ray')).toEqual([false, true]);
    expect(extend('extended-line')).toEqual([true, true]);
  });

  it('shows every stat on an info line, always; none on a trendline', () => {
    const info = defaultDrawingStyle('info-line');
    // Every stat of its Stats drop-down: the Volume is a measurer's alone (D6a).
    const { volume, ...lines } = info.stats;
    expect(Object.values(lines).every(Boolean)).toBe(true);
    expect(volume).toBe(false);
    expect(info.alwaysShowStats).toBe(true);
    expect(Object.values(defaultDrawingStyle('trend-line').stats).some(Boolean)).toBe(false);
  });

  it('labels a horizontal line’s price, a vertical line’s time and both on a crossline', () => {
    const labels = (tool: Parameters<typeof defaultDrawingStyle>[0]) => {
      const style = defaultDrawingStyle(tool);
      return [style.showPrice, style.showTime];
    };
    expect(labels('horizontal-line')).toEqual([true, false]);
    expect(labels('horizontal-ray')).toEqual([true, false]);
    expect(labels('vertical-line')).toEqual([false, true]);
    expect(labels('cross-line')).toEqual([true, true]);
  });

  it('gives each drawing its own style, not a shared one', () => {
    const a = newDrawing('a', 'ray', [
      { time: 1, price: 1 },
      { time: 2, price: 2 },
    ]);
    const b = newDrawing('b', 'ray', [
      { time: 1, price: 1 },
      { time: 2, price: 2 },
    ]);
    a.style.stats.angle = true;
    expect(b.style.stats.angle).toBe(false);
  });
});

describe('a stored drawing', () => {
  it('reads back as it was written', () => {
    const drawing = line();
    drawing.style.text.value = 'Breakout';
    drawing.locked = true;
    expect(parseDrawing(JSON.parse(JSON.stringify(drawing)))).toEqual(drawing);
  });

  it('is refused with the wrong number of points, a bad number, an unknown tool or id', () => {
    const base = JSON.parse(JSON.stringify(line()));
    expect(parseDrawing({ ...base, points: [base.points[0]] })).toBeNull();
    expect(parseDrawing({ ...base, points: [base.points[0], { time: 1, price: NaN }] })).toBeNull();
    expect(parseDrawing({ ...base, tool: 'elliott-wave' })).toBeNull();
    expect(parseDrawing({ ...base, id: 'a b' })).toBeNull();
    expect(parseDrawing({ ...base, pane: '' })).toBeNull();
  });

  it('takes its tool’s defaults for a style field that’s missing or wrong, so older files read', () => {
    const base = JSON.parse(JSON.stringify(line()));
    const parsed = parseDrawing({
      ...base,
      style: { color: 'blue', width: 7, lineStyle: 'wavy', text: { size: 'big' } },
    });
    expect(parsed?.style).toEqual(defaultDrawingStyle('trend-line'));
  });

  it('keeps a text up to its limit', () => {
    const base = JSON.parse(JSON.stringify(line()));
    base.style.text.value = 'x'.repeat(MAX_DRAWING_TEXT + 10);
    expect(parseDrawing(base)?.style.text.value).toHaveLength(MAX_DRAWING_TEXT);
  });

  it('sits on an indicator’s pane by the indicator’s id', () => {
    const base = JSON.parse(JSON.stringify(line()));
    expect(parseDrawing({ ...base, pane: 'rsi-1' })?.pane).toBe('rsi-1');
  });

  it('keeps its place in the paint order (protocol 33)', () => {
    const base = JSON.parse(JSON.stringify(line()));
    expect(parseDrawing({ ...base, z: -12.5 })?.z).toBe(-12.5);
    expect(parseDrawing({ ...base, z: 'top' })?.z).toBe(OLDER.drawing(0, null));
    expect(parseDrawing({ ...base, below: true })).not.toHaveProperty('below');
  });
});

describe('a drawing’s name (D3c)', () => {
  const line = () =>
    newDrawing('a', 'trend-line', [
      { time: 1, price: 1 },
      { time: 2, price: 2 },
    ]);

  it('is its tool’s until it’s given one', () => {
    expect(line().name).toBe('');
    expect(displayName(line())).toBe('Trendline');
    expect(displayName({ ...line(), name: 'Neckline' })).toBe('Neckline');
  });

  it('is kept trimmed, each run of spaces one, and at most its length', () => {
    expect(drawingName('  Weekly \t  low ')).toBe('Weekly low');
    expect(drawingName('x'.repeat(MAX_DRAWING_NAME + 10))).toHaveLength(MAX_DRAWING_NAME);
    expect(parseDrawing({ ...line(), name: '  Neck   line ' })?.name).toBe('Neck line');
  });

  it('reads an older file’s drawing, or one with a name that isn’t text, as having none', () => {
    const { name: _name, ...older } = line();
    expect(parseDrawing(older)?.name).toBe('');
    expect(parseDrawing({ ...line(), name: 7 })?.name).toBe('');
  });
});

describe('a new drawing’s id', () => {
  it('is never the same twice, and is letters and digits as a stored id must be', () => {
    const ids = new Set(Array.from({ length: 10_000 }, () => newDrawingId()));
    expect(ids.size).toBe(10_000);
    for (const id of [...ids].slice(0, 50)) {
      expect(parseDrawing({ ...JSON.parse(JSON.stringify(line())), id })?.id).toBe(id);
    }
  });
});

describe('a symbol’s drawings', () => {
  it('belong to the symbol as the chart names it, case aside', () => {
    expect(drawingsKey(' binance:xrpusdt ')).toBe('BINANCE:XRPUSDT');
    expect(parseSymbolDrawings({ symbol: 'binance:xrpusdt', drawings: [line()] })?.symbol).toBe(
      'BINANCE:XRPUSDT',
    );
  });

  it('are refused with two drawings of one id, or more than the limit', () => {
    expect(parseSymbolDrawings({ symbol: 'A', drawings: [line(), line()] })).toBeNull();
    const many = Array.from({ length: MAX_DRAWINGS_PER_SYMBOL + 1 }, (_, i) => ({
      ...line(),
      id: `d${i}`,
    }));
    expect(parseSymbolDrawings({ symbol: 'A', drawings: many })).toBeNull();
  });

  it('are kept in the file by symbol, a symbol without any left out', () => {
    const file = parseDrawingsFile({ version: 1, symbols: { 'binance:btcusdt': [line()], X: [] } });
    expect(Object.keys(file?.symbols ?? {})).toEqual(['BINANCE:BTCUSDT']);
    expect(parseDrawingsFile({ version: 2, symbols: {} })).toBeNull();
  });

  /** A drawing as an app before protocol 33 wrote it: `below`, and no place. */
  const older = (id: string, below: boolean, pane: string | null = null) => {
    const { z: _, ...rest } = { ...line(), id, pane };
    return { ...rest, below };
  };

  it('puts an older file’s behind the candles and over the indicators, once (protocol 33)', () => {
    const drawings = [
      older('front', false),
      older('back', true),
      older('r', false, 'rsi-1'),
      older('top', false),
    ];
    const file = parseDrawingsFile({ version: 1, symbols: { 'A:B': drawings } });
    const list = file?.symbols['A:B'] ?? [];
    // Those sent to the back behind the others; an indicator pane's behind that pane's lines.
    expect(list.map((d) => d.id)).toEqual(['r', 'back', 'front', 'top']);
    const place = (id: string) => list.find((d) => d.id === id)?.z ?? Number.NaN;
    for (const id of ['back', 'front', 'top']) {
      expect(place(id)).toBeLessThan(BARS.z);
      expect(place(id)).toBeGreaterThan(OLDER.indicator(0));
    }
    expect(place('r')).toBeLessThan(OLDER.indicator(200));
    expect(list.some((d) => 'below' in d)).toBe(false);
    // Read again as written, nothing moves: one brought over the candles since stays there.
    const moved = list.map((d) => (d.id === 'back' ? { ...d, z: 1 } : d));
    const again = parseDrawingsFile({ version: 1, symbols: { 'A:B': moved } });
    expect(again?.symbols['A:B']?.map((d) => [d.id, d.z])).toEqual([
      ['r', place('r')],
      ['front', place('front')],
      ['top', place('top')],
      ['back', 1],
    ]);
  });

  it('are listed in their paint order, two at one place set apart', () => {
    const at = (id: string, z: number) => ({ ...line(), id, z });
    const list = parseSymbolDrawings({
      symbol: 'A',
      drawings: [at('c', 4), at('a', -2), at('b', -2)],
    })?.drawings;
    expect(list?.map((d) => d.id)).toEqual(['a', 'b', 'c']);
    expect(list?.[0]?.z).toBe(-2);
    expect(list?.[1]?.z).toBeGreaterThan(-2);
    expect(list?.[2]?.z).toBe(4);
  });

  it('keep to their side of the candles when they are set apart, none at the candles’ own place', () => {
    const at = (id: string, z: number, pane: string | null = null) => ({ ...line(), id, z, pane });
    const places = (drawings: Drawing[]) => {
      const list = parseSymbolDrawings({ symbol: 'A', drawings })?.drawings ?? [];
      expect(list.every((d, i) => i === 0 || (list[i - 1]?.z ?? 0) < d.z)).toBe(true);
      return list.map((d) => [d.id, Math.sign(d.z - BARS.z)]);
    };
    // Two just behind the candles: the second doesn't cross them.
    expect(places([at('a', -1), at('b', -1)])).toEqual([
      ['a', -1],
      ['b', -1],
    ]);
    // At the candles' place, one alone, and two with others on each side: behind them.
    expect(places([at('a', 0)])).toEqual([['a', -1]]);
    expect(places([at('d', 3), at('b', 0), at('c', 0), at('a', -4)])).toEqual([
      ['a', -1],
      ['b', -1],
      ['c', -1],
      ['d', 1],
    ]);
    // An indicator's pane has no candles: 0 is a place there as any other.
    const list = parseSymbolDrawings({ symbol: 'A', drawings: [at('r', 0, 'rsi-1')] })?.drawings;
    expect(list?.[0]?.z).toBe(0);
  });

  it('start behind the candles as they’re made, before a place of their own is given', () => {
    expect(line().z).toBeLessThan(BARS.z);
    expect(line().z).toBeGreaterThan(OLDER.indicator(0));
  });
});

describe('visibility on intervals (the Visibility tab)', () => {
  it('reads an interval as the row TradingView lists it under', () => {
    expect(visibilityRowOf(res('5'))).toEqual(['minutes', 5]);
    expect(visibilityRowOf(res('60'))).toEqual(['hours', 1]);
    expect(visibilityRowOf(res('240'))).toEqual(['hours', 4]);
    expect(visibilityRowOf(res('90'))).toEqual(['hours', 1.5]);
    expect(visibilityRowOf(res('1D'))).toEqual(['days', 1]);
    expect(visibilityRowOf(res('1W'))).toEqual(['weeks', 1]);
    expect(visibilityRowOf(res('3M'))).toEqual(['months', 3]);
    expect(visibilityRowOf(res('5S'))).toEqual(['seconds', 5]);
    expect(visibilityRowOf(res('100T'))).toEqual(['ticks', 100]);
  });

  it('shows a new drawing on every interval', () => {
    const all = defaultVisibility();
    for (const text of ['1', '45', '60', '90', '720', '1D', '365D', '1W', '12M', '1S', '10T']) {
      expect(visibleOn(all, res(text))).toBe(true);
    }
  });

  it('hides it on a row turned off, or outside its row’s range', () => {
    const rows = defaultVisibility();
    rows.minutes.on = false;
    rows.hours = { on: true, from: 1, to: 4 };
    expect(visibleOn(rows, res('15'))).toBe(false);
    expect(visibleOn(rows, res('60'))).toBe(true);
    expect(visibleOn(rows, res('240'))).toBe(true);
    expect(visibleOn(rows, res('720'))).toBe(false);
    expect(visibleOn(rows, res('1D'))).toBe(true);
  });
});

describe('the Visibility on intervals menu’s quick choices (D3a)', () => {
  const EVERY = ['1T', '10S', '1', '30', '60', '240', '720', '1D', '1W', '1M', '12M'];
  const shownOn = (rows: DrawingVisibility, list: readonly string[] = EVERY) =>
    list.filter((text) => visibleOn(rows, res(text)));
  const hiddenEverywhere = () => {
    const rows = defaultVisibility();
    for (const row of Object.values(rows)) row.on = false;
    return rows;
  };

  it('shows a drawing on 4 hours and longer with “Current interval and above” on 4h', () => {
    const rows = intervalVisibility('current-and-above', res('240'), defaultVisibility());
    expect(shownOn(rows)).toEqual(['240', '720', '1D', '1W', '1M', '12M']);
    expect(rows.hours).toEqual({ on: true, from: 4, to: 24 });
    expect(rows.minutes.on).toBe(false);
    expect(rows.days).toEqual({ on: true, from: 1, to: 366 });
  });

  it('shows it on 4 hours and shorter with “Current interval and below”', () => {
    const rows = intervalVisibility('current-and-below', res('240'), hiddenEverywhere());
    expect(shownOn(rows)).toEqual(['1T', '10S', '1', '30', '60', '240']);
    expect(rows.hours).toEqual({ on: true, from: 1, to: 4 });
    expect(rows.seconds).toEqual({ on: true, from: 1, to: 59 });
  });

  it('shows it on 4 hours alone with “Current interval only”', () => {
    const rows = intervalVisibility('current-only', res('240'), defaultVisibility());
    expect(shownOn(rows)).toEqual(['240']);
    expect(rows.hours).toEqual({ on: true, from: 4, to: 4 });
  });

  it('shows it everywhere again with “All intervals”', () => {
    expect(intervalVisibility('all', res('240'), hiddenEverywhere())).toEqual(defaultVisibility());
  });

  it('reads each interval in its own row: ticks, seconds, minutes, days and months', () => {
    const from = defaultVisibility();
    expect(shownOn(intervalVisibility('current-only', res('1'), from))).toEqual(['1']);
    expect(shownOn(intervalVisibility('current-only', res('10S'), from))).toEqual(['10S']);
    expect(shownOn(intervalVisibility('current-only', res('1T'), from))).toEqual(['1T']);
    expect(shownOn(intervalVisibility('current-and-above', res('1T'), from))).toEqual(EVERY);
    expect(shownOn(intervalVisibility('current-and-above', res('1D'), from))).toEqual([
      '1D',
      '1W',
      '1M',
      '12M',
    ]);
    expect(shownOn(intervalVisibility('current-and-below', res('1M'), from))).toEqual(
      EVERY.slice(0, -1),
    );
    expect(shownOn(intervalVisibility('current-and-above', res('12M'), from))).toEqual(['12M']);
  });

  it('keeps the counts around an interval that isn’t a whole one of its row (90 minutes)', () => {
    const only = intervalVisibility('current-only', res('90'), defaultVisibility());
    expect(only.hours).toEqual({ on: true, from: 1, to: 2 });
    expect(shownOn(only, ['30', '60', '90', '120', '180'])).toEqual(['60', '90', '120']);
    const above = intervalVisibility('current-and-above', res('90'), defaultVisibility());
    expect(shownOn(above, ['30', '90', '180', '1D'])).toEqual(['90', '180', '1D']);
  });

  it('leaves Ranges as it was, but for All intervals', () => {
    const from = hiddenEverywhere();
    expect(intervalVisibility('current-and-above', res('60'), from).ranges.on).toBe(false);
    from.ranges.on = true;
    expect(intervalVisibility('current-only', res('60'), from).ranges.on).toBe(true);
    expect(intervalVisibility('all', res('60'), hiddenEverywhere()).ranges.on).toBe(true);
  });
});

const channel = () =>
  newDrawing('c1', 'parallel-channel', [
    { time: 1_700_000_000, price: 10 },
    { time: 1_700_864_000, price: 20 },
    { time: 1_700_000_000, price: 14 },
  ]);

describe('the channels and pitchforks (D2)', () => {
  it('follow the Lines in TradingView’s menu, as the user’s screenshot names them', () => {
    expect(TREND_LINE_TOOLS.slice(9).map((tool) => TOOL_NAMES[tool])).toEqual([
      'Parallel channel',
      'Regression trend',
      'Flat top/bottom',
      'Disjoint channel',
      'Pitchfork',
      'Schiff pitchfork',
      'Modified Schiff pitchfork',
      'Inside pitchfork',
    ]);
  });

  it('take three points, but a regression trend two', () => {
    for (const tool of [...CHANNEL_TOOLS, ...PITCHFORK_TOOLS]) {
      expect(TOOL_POINTS[tool]).toBe(tool === 'regression-trend' ? 2 : 3);
    }
  });

  it('start a parallel channel blue at 2 px, filled at 20%, with only its dashed middle level on', () => {
    const style = defaultDrawingStyle('parallel-channel');
    expect([style.color, style.width, style.lineStyle]).toEqual([DRAWING_BLUE, 2, 'solid']);
    expect(style.fill).toEqual({ on: true, color: '#2962FF33' });
    expect(style.levels.map((level) => level.coeff)).toEqual([-0.25, 0.25, 0.5, 0.75, 1.25]);
    expect(style.levels.filter((level) => level.visible)).toEqual([
      { coeff: 0.5, visible: true, color: DRAWING_BLUE, width: 1, lineStyle: 'dashed', text: '' },
    ]);
    expect([style.text.alignH, style.text.alignV, style.text.size]).toEqual(['left', 'bottom', 14]);
  });

  it('start a regression trend at ±2 deviations of the closes, its base red and dashed', () => {
    const style = defaultDrawingStyle('regression-trend');
    expect([style.color, style.width, style.lineStyle]).toEqual([DRAWING_RED, 1, 'dashed']);
    const { regression } = style;
    expect([regression.upperDeviation, regression.lowerDeviation, regression.source]).toEqual([
      2,
      -2,
      'close',
    ]);
    expect([regression.useUpperDeviation, regression.useLowerDeviation]).toEqual([true, true]);
    expect(regression.up).toEqual({
      visible: true,
      color: DRAWING_BLUE,
      width: 2,
      lineStyle: 'solid',
    });
    expect(regression.down).toEqual(regression.up);
    expect(regression.showPearsons).toBe(true);
    expect(style.fill.color.slice(7)).toBe('4D');
  });

  it('start a flat top/bottom orange and a disjoint channel green, each filled at 20%', () => {
    expect(defaultDrawingStyle('flat-top-bottom').color).toBe('#FF9800');
    expect(defaultDrawingStyle('flat-top-bottom').fill).toEqual({ on: true, color: '#FF980033' });
    expect(defaultDrawingStyle('disjoint-channel').color).toBe('#089981');
    expect(defaultDrawingStyle('disjoint-channel').fill).toEqual({ on: true, color: '#08998133' });
  });

  it('start every pitchfork with a red median and its 0.5 and 1 levels on', () => {
    for (const tool of PITCHFORK_TOOLS) {
      const style = defaultDrawingStyle(tool);
      expect([style.color, style.width, style.lineVisible]).toEqual([DRAWING_RED, 2, true]);
      expect(style.levels).toHaveLength(9);
      expect(
        style.levels.filter((level) => level.visible).map((level) => [level.coeff, level.color]),
      ).toEqual([
        [0.5, '#089981'],
        [1, DRAWING_BLUE],
      ]);
      expect(style.fill).toEqual({ on: true, color: '#00000033' });
    }
  });

  it('read back as written, with their levels, fill and inputs', () => {
    const drawing = channel();
    drawing.style.levels[0] = {
      ...(drawing.style.levels[0] as DrawingLevel),
      visible: true,
      coeff: -0.5,
    };
    drawing.style.fill = { on: false, color: '#FF000080' };
    expect(parseDrawing(JSON.parse(JSON.stringify(drawing)))).toEqual(drawing);
    const regression = newDrawing('r1', 'regression-trend', [
      { time: 1, price: 1 },
      { time: 2, price: 2 },
    ]);
    regression.style.regression.source = 'hlc3';
    regression.style.regression.useUpperDeviation = false;
    expect(parseDrawing(JSON.parse(JSON.stringify(regression)))).toEqual(regression);
  });

  it('read a D1 file’s drawing, written before these fields, with their defaults', () => {
    const stored = JSON.parse(JSON.stringify(line()));
    for (const key of ['lineVisible', 'extendLines', 'levels', 'fill', 'regression']) {
      delete stored.style[key];
    }
    expect(parseDrawing(stored)).toEqual(line());
  });

  it('keep a tool’s own number of levels, each bad value its default', () => {
    const stored = JSON.parse(JSON.stringify(channel()));
    stored.style.levels = [
      { coeff: 1e9, visible: 'yes', color: 'red', width: 9, lineStyle: 'wavy' },
      null,
      ...stored.style.levels.slice(2),
      { coeff: 3, visible: true, color: '#000000', width: 1, lineStyle: 'solid' },
    ];
    const levels = parseDrawing(stored)?.style.levels;
    const defaults = defaultDrawingStyle('parallel-channel').levels;
    expect(levels).toHaveLength(5);
    expect(levels?.[0]).toEqual({ ...defaults[0], coeff: MAX_LEVEL_COEFF });
    expect(levels?.slice(1)).toEqual(defaults.slice(1));
  });

  it('are refused without their third point', () => {
    const stored = JSON.parse(JSON.stringify(channel()));
    expect(parseDrawing({ ...stored, points: stored.points.slice(0, 2) })).toBeNull();
  });
});

describe('one color for the whole drawing (the floating toolbar’s Line color)', () => {
  it('colors a line tool’s line and nothing else', () => {
    const recolored = recolorDrawing(line(), '#FF0000');
    expect(recolored.style).toEqual({ ...line().style, color: '#FF0000' });
  });

  it('colors a channel’s lines and levels, its background keeping its opacity, its text its color', () => {
    const recolored = recolorDrawing(channel(), '#FF0000');
    expect(recolored.style.color).toBe('#FF0000');
    expect(recolored.style.levels.every((level) => level.color === '#FF0000')).toBe(true);
    expect(recolored.style.fill.color).toBe('#FF000033');
    expect(recolored.style.text.color).toBe(DRAWING_BLUE);
    expect(channel().style.levels[2]?.color).toBe(DRAWING_BLUE);
  });

  it('colors a regression trend’s base, Up and Down lines', () => {
    const drawing = newDrawing('r', 'regression-trend', [
      { time: 1, price: 1 },
      { time: 2, price: 2 },
    ]);
    const { style } = recolorDrawing(drawing, '#00FF00');
    expect([style.color, style.regression.up.color, style.regression.down.color]).toEqual([
      '#00FF00',
      '#00FF00',
      '#00FF00',
    ]);
  });
});

describe('a drawing’s last change (Manage layout drawings, D3c3)', () => {
  const at = Date.UTC(2026, 10, 29, 9, 30);

  it('has none when made: the gateway gives it one as it saves it', () => {
    expect(line().modified).toBeNull();
  });

  it('reads back as written, in whole ms, and as none when missing, bad or out of range', () => {
    const read = (modified: unknown) => parseDrawing({ ...line(), modified })?.modified;
    expect(read(at)).toBe(at);
    expect(read(at + 0.4)).toBe(at);
    expect(read(undefined)).toBeNull();
    expect(read('2026-11-29')).toBeNull();
    expect(read(-5)).toBeNull();
    expect(read(0)).toBeNull();
    expect(read(Number.NaN)).toBeNull();
    expect(read(9e15)).toBeNull();
  });

  it('reads a protocol 18 file’s drawings, written without it, as not yet known', () => {
    const { modified: _, ...older } = { ...line(), modified: at };
    expect(parseDrawing(older)?.modified).toBeNull();
  });

  it('counts as the same drawing whatever its time; any other change makes it another', () => {
    const one = { ...line(), modified: at };
    expect(sameDrawing(one, { ...one, modified: null })).toBe(true);
    expect(sameDrawing(one, { ...one, locked: true })).toBe(false);
    expect(sameDrawing(one, { ...one, name: 'Top' })).toBe(false);
    expect(
      sameDrawing(one, { ...one, points: [{ time: 1, price: 1 }, ...one.points.slice(1)] }),
    ).toBe(false);
  });
});

describe('the gateway’s stamps on a save (D3c3)', () => {
  const before = Date.UTC(2026, 10, 1);
  const now = Date.UTC(2026, 10, 29, 10, 0);
  const a = { ...line(), id: 'a', modified: before };
  const b = { ...line(), id: 'b', modified: null };

  it('gives a new drawing the time of the save', () => {
    const fresh = { ...line(), id: 'c' };
    expect(stampDrawings([a], [a, fresh], now).map((d) => d.modified)).toEqual([before, now]);
  });

  it('keeps an unchanged drawing’s own time, none included, and the very same object', () => {
    const stamped = stampDrawings([a, b], [a, b], now);
    expect(stamped.map((d) => d.modified)).toEqual([before, null]);
    expect(stamped[0]).toBe(a);
  });

  it('gives a changed drawing the time of the save: moved, restyled, locked, hidden, renamed', () => {
    const changes = [
      { ...a, points: [{ time: 5, price: 5 }, ...a.points.slice(1)] },
      { ...a, style: { ...a.style, color: '#FF0000' } },
      { ...a, locked: true },
      { ...a, hidden: true },
      { ...a, name: 'Support' },
      { ...a, groups: [{ id: 'g1', name: 'Group 1' }] },
    ];
    for (const changed of changes) {
      expect(stampDrawings([a], [changed], now)[0]?.modified).toBe(now);
    }
  });

  it('never takes the time the page sends: only what changed counts', () => {
    expect(stampDrawings([a], [{ ...a, modified: now + 1000 }], now)[0]?.modified).toBe(before);
    expect(stampDrawings([a], [{ ...a, hidden: true, modified: 1 }], now)[0]?.modified).toBe(now);
  });

  it('counts a move in the visual order as no change (provisional §11)', () => {
    expect(stampDrawings([a, b], [b, a], now).map((d) => d.modified)).toEqual([null, before]);
    expect(stampDrawings([a], [{ ...a, z: 12 }], now)[0]).toMatchObject({
      z: 12,
      modified: before,
    });
  });
});

describe('the list “Manage layout drawings” shows (GET /api/drawings/symbols)', () => {
  const drawing = { ...layoutDrawingOf({ ...line(), name: 'Top' }), modified: 1_764_400_000_000 };

  it('names each drawing by its id, tool, own name and last change', () => {
    expect(drawing).toEqual({
      id: 'd1',
      tool: 'trend-line',
      name: 'Top',
      modified: 1_764_400_000_000,
    });
  });

  it('reads back as sent, its symbols as the chart names them, and leaves out a symbol with none', () => {
    const parsed = parseLayoutDrawings({
      symbols: [
        { symbol: 'binance:xrpusdt', drawings: [drawing] },
        { symbol: 'BINANCE:BTCUSDT', drawings: [] },
      ],
    });
    expect(parsed).toEqual({ symbols: [{ symbol: 'BINANCE:XRPUSDT', drawings: [drawing] }] });
  });

  it('is refused when a symbol comes twice, a drawing isn’t one or the list isn’t one', () => {
    const twice = { symbol: 'BINANCE:XRPUSDT', drawings: [drawing] };
    expect(parseLayoutDrawings({ symbols: [twice, twice] })).toBeNull();
    expect(
      parseLayoutDrawings({
        symbols: [{ symbol: 'A', drawings: [{ ...drawing, tool: 'not-a-tool' }] }],
      }),
    ).toBeNull();
    expect(parseLayoutDrawings({ symbols: 'all' })).toBeNull();
    expect(parseLayoutDrawings(null)).toBeNull();
  });
});

describe('a removal’s body (POST /api/drawings/remove)', () => {
  it('names the drawings to go, each once, or every one of the symbol without ids', () => {
    expect(parseDrawingsRemoval({ symbol: 'binance:xrpusdt', ids: ['a', 'b', 'a'] })).toEqual({
      symbol: 'BINANCE:XRPUSDT',
      ids: ['a', 'b'],
    });
    expect(parseDrawingsRemoval({ symbol: 'BINANCE:XRPUSDT' })).toEqual({
      symbol: 'BINANCE:XRPUSDT',
      ids: null,
    });
  });

  it('is refused without a symbol, or with an id that isn’t one', () => {
    expect(parseDrawingsRemoval({ ids: ['a'] })).toBeNull();
    expect(parseDrawingsRemoval({ symbol: '  ' })).toBeNull();
    expect(parseDrawingsRemoval({ symbol: 'A', ids: ['a b'] })).toBeNull();
    expect(parseDrawingsRemoval({ symbol: 'A', ids: 'a' })).toBeNull();
  });
});

/** D4a's eight shapes, of a set number of points. */
const D4A_SHAPES = SHAPE_TOOLS.filter((tool) => !isClickTool(tool));

describe('what changed of a symbol’s drawings (PATCH /api/drawings)', () => {
  const at = (id: string, z: number, price = 1): Drawing => ({
    ...newDrawing(id, 'horizontal-line', [{ time: 1_700_000_000, price }]),
    z,
  });

  it('came with protocol 36: reads the changed drawings with their places and the ids that went, each once', () => {
    expect(PROTOCOL_VERSION).toBeGreaterThanOrEqual(36);
    const drawings = [at('a', 3), at('b', 5)];
    expect(parseDrawingsChange({ symbol: 'okx:btcusdt', drawings, removed: ['c', 'c'] })).toEqual({
      symbol: 'OKX:BTCUSDT',
      drawings,
      removed: ['c'],
    });
    expect(parseDrawingsChange({ symbol: 'A', drawings: [], removed: [] })).toEqual({
      symbol: 'A',
      drawings: [],
      removed: [],
    });
  });

  it('refuses what isn’t a change: no list of ids that went would mean every one', () => {
    expect(parseDrawingsChange({ symbol: 'A', drawings: [] })).toBeNull();
    expect(parseDrawingsChange({ symbol: 'A', drawings: [], removed: null })).toBeNull();
    expect(parseDrawingsChange({ symbol: 'A', drawings: [], removed: ['a b'] })).toBeNull();
    expect(parseDrawingsChange({ symbol: 'A', removed: ['a'] })).toBeNull();
    expect(parseDrawingsChange({ symbol: '', drawings: [], removed: [] })).toBeNull();
    expect(parseDrawingsChange({ symbol: 'A', drawings: [{ id: 'a' }], removed: [] })).toBeNull();
    expect(parseDrawingsChange(null)).toBeNull();
  });

  it('is laid into the drawings by their places, the rest as they are', () => {
    const [a, b, c] = [at('a', 3), at('b', 5), at('c', 7)];
    const moved = at('a', 6, 2);
    const next = withChange([a, b, c], { drawings: [moved, at('d', 9)], removed: ['c'] });
    expect(next).toEqual([b, moved, at('d', 9)]);
    expect(next[0]).toBe(b);
    // The same change again leaves the same drawings.
    expect(withChange(next, { drawings: [moved, at('d', 9)], removed: ['c'] })).toEqual(next);
  });

  it('sets a new drawing apart from one another page left at its place', () => {
    const next = withChange([at('a', 3), at('b', 5)], { drawings: [at('c', 5)], removed: [] });
    expect(next.map((drawing) => drawing.id)).toEqual(['a', 'b', 'c']);
    expect(new Set(next.map((drawing) => drawing.z)).size).toBe(3);
  });
});

describe('the geometric shapes (D4a)', () => {
  it('lists the Shapes section in TradingView’s menu order, after the trend line tools', () => {
    expect(D4A_SHAPES).toEqual([
      'rectangle',
      'rotated-rectangle',
      'circle',
      'ellipse',
      'triangle',
      'arc',
      'curve',
      'double-curve',
    ]);
    expect(DRAWING_TOOLS).toEqual([
      ...TREND_LINE_TOOLS,
      ...FIB_TOOLS,
      ...GANN_TOOLS,
      ...PATTERN_TOOLS,
      ...ELLIOTT_TOOLS,
      ...CYCLE_TOOLS,
      ...FORECASTING_TOOLS,
      ...VOLUME_TOOLS,
      ...MEASURER_TOOLS,
      ...GEOMETRIC_TOOLS,
      ...ANNOTATION_TOOLS,
      ...CONTENT_TOOLS,
      ...ICON_TOOLS,
    ]);
    expect(D4A_SHAPES.map((tool) => TOOL_NAMES[tool])).toEqual([
      'Rectangle',
      'Rotated rectangle',
      'Circle',
      'Ellipse',
      'Triangle',
      'Arc',
      'Curve',
      'Double curve',
    ]);
    expect(isShapeTool('ellipse')).toBe(true);
    expect(isShapeTool('trend-line')).toBe(false);
  });

  it('keeps each shape’s points, a curve’s bend points placed for it from its two clicks', () => {
    expect(D4A_SHAPES.map((tool) => TOOL_POINTS[tool])).toEqual([2, 3, 2, 3, 3, 3, 3, 4]);
    expect(D4A_SHAPES.map((tool) => toolClicks(tool))).toEqual([2, 3, 2, 3, 3, 3, 2, 2]);
    expect(toolClicks('pitchfork')).toBe(3);
  });

  it('starts each shape in TradingView’s own colors, filled at 20% but the curves', () => {
    const looks = D4A_SHAPES.map((tool) => {
      const { color, width, lineStyle, fill } = defaultDrawingStyle(tool);
      return [tool, color, width, lineStyle, fill.on, fill.color];
    });
    expect(looks).toEqual([
      ['rectangle', '#9C27B0', 2, 'solid', true, '#9C27B033'],
      ['rotated-rectangle', '#4CAF50', 2, 'solid', true, '#4CAF5033'],
      ['circle', '#FF9800', 2, 'solid', true, '#FF980033'],
      ['ellipse', '#F23645', 2, 'solid', true, '#F2364533'],
      ['triangle', '#089981', 2, 'solid', true, '#08998133'],
      ['arc', '#E91E63', 2, 'solid', true, '#E91E6333'],
      ['curve', DRAWING_BLUE, 2, 'solid', false, '#2962FF33'],
      ['double-curve', '#673AB7', 2, 'solid', false, '#673AB733'],
    ]);
  });

  it('writes a rectangle’s text in its color in its middle, its middle line off, dashed', () => {
    const style = defaultDrawingStyle('rectangle');
    expect(style.text).toMatchObject({
      color: '#9C27B0',
      size: 14,
      alignH: 'center',
      alignV: 'middle',
    });
    expect(style.middleLine).toEqual({
      visible: false,
      color: '#9C27B0',
      width: 1,
      lineStyle: 'dashed',
    });
    expect(defaultDrawingStyle('circle').text).toMatchObject({
      color: '#FF9800',
      alignV: 'middle',
    });
    expect(defaultDrawingStyle('ellipse').text.color).toBe('#F23645');
    // A copy's middle line is its own (a clone's, a template's).
    const copy = copyStyle(style);
    copy.middleLine.visible = true;
    expect(style.middleLine.visible).toBe(false);
  });

  it('offers each shape’s settings as TradingView’s dialogs show them', () => {
    const rows = D4A_SHAPES.map((tool) => {
      const o = TOOL_OPTIONS[tool];
      return [
        tool,
        o.lineName,
        o.fill,
        o.text,
        o.textPlace,
        o.coordinates,
        o.extendMenu,
        o.middleLine,
        o.ends,
      ];
    });
    expect(rows).toEqual([
      ['rectangle', 'Border', 'color', true, 'box', true, true, true, false],
      ['rotated-rectangle', 'Border', 'color', false, 'line', false, false, false, false],
      ['circle', 'Border', 'color', true, 'centre', true, false, false, false],
      ['ellipse', 'Border', 'color', true, 'centre', false, false, false, false],
      ['triangle', 'Border', 'color', false, 'line', true, false, false, false],
      ['arc', 'Border', 'color', false, 'line', false, false, false, false],
      ['curve', 'Line', 'color', false, 'line', true, true, false, true],
      ['double-curve', 'Line', 'color', false, 'line', true, true, false, true],
    ]);
    // The tools before them keep theirs.
    expect(TOOL_OPTIONS['trend-line']).toMatchObject({
      lineName: 'Line',
      coordinates: true,
      middleLine: false,
    });
  });

  it('reads a stored shape, its middle line from the defaults where an older file has none', () => {
    const rect = newDrawing('r1', 'rectangle', [
      { time: 100, price: 5 },
      { time: 200, price: 3 },
    ]);
    const stored = JSON.parse(JSON.stringify(rect));
    stored.style.middleLine = { visible: true, color: '#00ff00', width: 3, lineStyle: 'dotted' };
    expect(parseDrawing(stored)?.style.middleLine).toEqual({
      visible: true,
      color: '#00FF00',
      width: 3,
      lineStyle: 'dotted',
    });
    delete stored.style.middleLine;
    expect(parseDrawing(stored)?.style.middleLine).toEqual(
      defaultDrawingStyle('rectangle').middleLine,
    );
    // A double curve keeps four points, no more and no fewer.
    const curve = newDrawing('c1', 'double-curve', [
      { time: 100, price: 1 },
      { time: 400, price: 2 },
      { time: 200, price: 3 },
      { time: 300, price: 0 },
    ]);
    expect(parseDrawing(JSON.parse(JSON.stringify(curve)))?.points).toHaveLength(4);
    expect(
      parseDrawing({ ...JSON.parse(JSON.stringify(curve)), points: curve.points.slice(0, 3) }),
    ).toBeNull();
  });

  it('gives a shape’s border alone a new color: its background has a button of its own', () => {
    const ellipse = newDrawing('e1', 'ellipse', [
      { time: 1, price: 1 },
      { time: 2, price: 2 },
      { time: 3, price: 1 },
    ]);
    const recolored = recolorDrawing(ellipse, '#2962FF');
    expect(recolored.style.color).toBe('#2962FF');
    expect(recolored.style.fill).toEqual(ellipse.style.fill);
    expect(recolored.style.text.color).toBe('#F23645');
    // A channel's background still follows its lines (D2).
    const channel = newDrawing('p1', 'parallel-channel', [
      { time: 1, price: 1 },
      { time: 2, price: 2 },
      { time: 1, price: 3 },
    ]);
    expect(recolorDrawing(channel, '#FF0000').style.fill.color).toBe('#FF000033');
  });
});

describe('the Path, Polyline, Brush and Highlighter (D4b)', () => {
  const at = (time: number, price: number) => ({ time, price });

  it('lists the Brushes, then the Shapes with the Path and Polyline, as TradingView’s menu', () => {
    expect(BRUSH_TOOLS).toEqual(['brush', 'highlighter']);
    expect(SHAPE_TOOLS).toEqual([
      'rectangle',
      'rotated-rectangle',
      'path',
      'circle',
      'ellipse',
      'polyline',
      'triangle',
      'arc',
      'curve',
      'double-curve',
    ]);
    expect(GEOMETRIC_TOOLS).toEqual([...BRUSH_TOOLS, ...ARROW_TOOLS, ...SHAPE_TOOLS]);
    expect(
      ['brush', 'highlighter', 'path', 'polyline'].map((t) => TOOL_NAMES[t as 'path']),
    ).toEqual(['Brush', 'Highlighter', 'Path', 'Polyline']);
    expect([
      isBrushTool('brush'),
      isBrushTool('path'),
      isClickTool('path'),
      isClickTool('brush'),
    ]).toEqual([true, false, true, false]);
    expect(isGeometricTool('highlighter')).toBe(true);
    expect(isGeometricTool('ray')).toBe(false);
    // And D9b's Ghost feed, clicked as a Path is.
    expect(DRAWING_TOOLS.filter(hasAnyPoints)).toEqual([
      'ghost-feed',
      'brush',
      'highlighter',
      'path',
      'polyline',
    ]);
  });

  it('keeps 2 to 1,000 points for them, and a set number for every other tool', () => {
    for (const tool of ['brush', 'highlighter', 'path', 'polyline'] as const) {
      expect(
        [1, 2, 3, 40, MAX_DRAWING_POINTS, MAX_DRAWING_POINTS + 1].map((n) => pointsFit(tool, n)),
      ).toEqual([false, true, true, true, true, false]);
    }
    expect([1, 2, 3].map((n) => pointsFit('trend-line', n))).toEqual([false, true, false]);
    expect([3, 4, 5].map((n) => pointsFit('double-curve', n))).toEqual([false, true, false]);
    const path = newDrawing('p1', 'path', [at(1, 1), at(2, 3), at(3, 2), at(4, 5)]);
    expect(parseDrawing(JSON.parse(JSON.stringify(path)))?.points).toHaveLength(4);
    const long = {
      ...path,
      points: Array.from({ length: MAX_DRAWING_POINTS + 1 }, (_, i) => at(i, i)),
    };
    expect(parseDrawing(long)).toBeNull();
    expect(parseDrawing({ ...path, points: [at(1, 1)] })).toBeNull();
  });

  it('keeps a polyline closed when it has three corners or more; nothing else is ever closed', () => {
    const corners = [at(1, 1), at(2, 3), at(3, 1)];
    const polyline = { ...newDrawing('q1', 'polyline', corners), closed: true };
    expect(newDrawing('q0', 'polyline', corners).closed).toBe(false);
    expect(parseDrawing(polyline)?.closed).toBe(true);
    expect(parseDrawing({ ...polyline, points: corners.slice(0, 2) })?.closed).toBe(false);
    expect(parseDrawing({ ...polyline, closed: 'yes' })?.closed).toBe(false);
    expect(parseDrawing({ ...newDrawing('x', 'path', corners), closed: true })?.closed).toBe(false);
    // An older file's drawings read as open.
    const { closed: _closed, ...older } = newDrawing('q2', 'polyline', corners);
    expect(parseDrawing(older)?.closed).toBe(false);
  });

  it('starts each in TradingView’s own look (the Charting Library’s, measured on its images)', () => {
    const looks = (['path', 'polyline', 'brush', 'highlighter'] as const).map((tool) => {
      const { color, width, lineStyle, leftEnd, rightEnd, fill } = defaultDrawingStyle(tool);
      return [tool, color, width, lineStyle, leftEnd, rightEnd, fill.on, fill.color];
    });
    expect(looks).toEqual([
      ['path', DRAWING_BLUE, 2, 'solid', 'normal', 'arrow', false, '#2962FF33'],
      ['polyline', '#00BCD4', 2, 'solid', 'normal', 'normal', true, '#00BCD433'],
      ['brush', '#00BCD4', 2, 'solid', 'normal', 'normal', false, '#00BCD41A'],
      [
        'highlighter',
        '#F2364533',
        HIGHLIGHTER_WIDTH,
        'solid',
        'normal',
        'normal',
        false,
        '#2962FF33',
      ],
    ]);
    expect(HIGHLIGHTER_WIDTH).toBe(20);
    // A stored highlighter keeps its width, though it's none the line picker offers.
    const stroke = newDrawing('h1', 'highlighter', [at(1, 1), at(2, 2)]);
    expect(parseDrawing(JSON.parse(JSON.stringify(stroke)))?.style.width).toBe(20);
  });

  it('offers each one’s settings, and a Background button on the toolbar for the filled shapes', () => {
    const rows = (['path', 'polyline', 'brush', 'highlighter'] as const).map((tool) => {
      const o = TOOL_OPTIONS[tool];
      return [tool, o.lineName, o.fill, o.ends, o.coordinates, o.colorOnly, o.toolbarFill];
    });
    expect(rows).toEqual([
      ['path', 'Line', 'none', true, false, false, false],
      ['polyline', 'Border', 'color', false, false, false, true],
      ['brush', 'Line', 'color', true, false, false, false],
      ['highlighter', 'Line', 'none', false, false, true, false],
    ]);
    // D4a's: the filled shapes have the button, the curves (TradingView's toolbar) not.
    expect(SHAPE_TOOLS.filter((tool) => TOOL_OPTIONS[tool].toolbarFill)).toEqual([
      'rectangle',
      'rotated-rectangle',
      'circle',
      'ellipse',
      'polyline',
      'triangle',
      'arc',
    ]);
    expect(TOOL_OPTIONS['parallel-channel'].toolbarFill).toBe(false);
  });

  it('gives the line color to a brush’s or polyline’s line alone, the highlighter’s with its opacity', () => {
    const brush = newDrawing('b1', 'brush', [at(1, 1), at(2, 2)]);
    const recolored = recolorDrawing(brush, '#FF0000');
    expect([recolored.style.color, recolored.style.fill.color]).toEqual(['#FF0000', '#00BCD41A']);
    const polyline = recolorDrawing(newDrawing('q', 'polyline', [at(1, 1), at(2, 2)]), '#00FF00');
    expect([polyline.style.color, polyline.style.fill.color]).toEqual(['#00FF00', '#00BCD433']);
    // The color editor keeps the opacity it was opened with.
    const marker = recolorDrawing(
      newDrawing('h', 'highlighter', [at(1, 1), at(2, 2)]),
      '#2962FF33',
    );
    expect(marker.style.color).toBe('#2962FF33');
  });
});

describe('the Arrows (D4c)', () => {
  const at = (time: number, price: number) => ({ time, price });

  it('lists the Arrows between the Brushes and the Shapes, as TradingView’s menu', () => {
    expect(ARROW_TOOLS).toEqual(['arrow-marker', 'arrow', 'arrow-mark-up', 'arrow-mark-down']);
    expect(GEOMETRIC_TOOLS.slice(0, 6)).toEqual([
      'brush',
      'highlighter',
      'arrow-marker',
      'arrow',
      'arrow-mark-up',
      'arrow-mark-down',
    ]);
    expect(ARROW_TOOLS.map((tool) => TOOL_NAMES[tool])).toEqual([
      'Arrow marker',
      'Arrow',
      'Arrow mark up',
      'Arrow mark down',
    ]);
    expect(ARROW_TOOLS.every((tool) => isArrowTool(tool) && isGeometricTool(tool))).toBe(true);
    expect([isArrowTool('brush'), isArrowTool('trend-line')]).toEqual([false, false]);
    expect(ARROW_TOOLS.filter(isArrowMark)).toEqual(['arrow-mark-up', 'arrow-mark-down']);
  });

  it('draws the Arrow as a line, the rest as shapes', () => {
    expect(DRAWING_TOOLS.filter(isLineTool)).toEqual([
      'trend-line',
      'ray',
      'info-line',
      'extended-line',
      'trend-angle',
      'horizontal-line',
      'horizontal-ray',
      'vertical-line',
      'cross-line',
      'arrow',
    ]);
    expect(TOOL_OPTIONS.arrow).toEqual(TOOL_OPTIONS['trend-line']);
  });

  it('keeps a marker’s tail and tip, and a mark’s one point, its tip', () => {
    expect(ARROW_TOOLS.map((tool) => TOOL_POINTS[tool])).toEqual([2, 2, 1, 1]);
    expect([1, 2, 3].map((n) => pointsFit('arrow-marker', n))).toEqual([false, true, false]);
    expect([0, 1, 2].map((n) => pointsFit('arrow-mark-up', n))).toEqual([false, true, false]);
    const mark = newDrawing('m1', 'arrow-mark-down', [at(5, 10)]);
    expect(parseDrawing(JSON.parse(JSON.stringify(mark)))).toEqual(mark);
    expect(parseDrawing({ ...mark, points: [at(5, 10), at(6, 11)] })).toBeNull();
    const marker = newDrawing('a1', 'arrow-marker', [at(1, 1), at(2, 3)]);
    expect(parseDrawing(JSON.parse(JSON.stringify(marker)))).toEqual(marker);
  });

  it('starts each in TradingView’s own look (the Charting Library’s, measured on its images)', () => {
    const marker = defaultDrawingStyle('arrow-marker');
    expect([marker.color, marker.text.color, marker.text.size, marker.text.bold]).toEqual([
      ARROW_MARKER_BLUE,
      ARROW_MARKER_BLUE,
      16,
      true,
    ]);
    expect(ARROW_MARKER_BLUE).toBe('#1E53E5');
    const arrow = defaultDrawingStyle('arrow');
    expect([arrow.color, arrow.width, arrow.leftEnd, arrow.rightEnd]).toEqual([
      DRAWING_BLUE,
      2,
      'normal',
      'arrow',
    ]);
    expect([arrow.text.size, arrow.text.alignH, arrow.text.alignV]).toEqual([
      14,
      'center',
      'bottom',
    ]);
    expect([
      arrow.showMiddlePoint,
      arrow.showPriceLabels,
      arrow.extendLeft,
      arrow.extendRight,
    ]).toEqual([false, false, false, false]);
    const up = defaultDrawingStyle('arrow-mark-up');
    const down = defaultDrawingStyle('arrow-mark-down');
    expect([up.color, up.text.color, up.text.size, up.text.bold]).toEqual([
      ARROW_UP_GREEN,
      ARROW_UP_GREEN,
      14,
      false,
    ]);
    expect([down.color, down.text.color, down.text.size]).toEqual([
      ARROW_DOWN_RED,
      ARROW_DOWN_RED,
      14,
    ]);
    expect([ARROW_UP_GREEN, ARROW_DOWN_RED]).toEqual(['#089981', '#CC2F3C']);
  });

  it('offers each one’s settings as TradingView’s dialogs show them', () => {
    const rows = (['arrow-marker', 'arrow-mark-up', 'arrow-mark-down'] as const).map((tool) => {
      const o = TOOL_OPTIONS[tool];
      return [tool, o.lineName, o.colorOnly, o.text, o.textPlace, o.coordinates, o.fill, o.ends];
    });
    expect(rows).toEqual([
      ['arrow-marker', 'Background', true, true, 'marker', true, 'none', false],
      ['arrow-mark-up', 'Arrow', true, true, 'mark', true, 'none', false],
      ['arrow-mark-down', 'Arrow', true, true, 'mark', true, 'none', false],
    ]);
  });

  it('gives a marker’s or mark’s color to its arrow alone: its text keeps its own', () => {
    const marker = recolorDrawing(newDrawing('a', 'arrow-marker', [at(1, 1), at(2, 2)]), '#FF0000');
    expect([marker.style.color, marker.style.text.color]).toEqual(['#FF0000', ARROW_MARKER_BLUE]);
    const mark = recolorDrawing(newDrawing('m', 'arrow-mark-up', [at(1, 1)]), '#000000');
    expect([mark.style.color, mark.style.text.color]).toEqual(['#000000', ARROW_UP_GREEN]);
  });
});

describe('the Text (D5a)', () => {
  const at = (time: number, price: number) => ({ time, price });

  it('is the Annotation group’s first tool, after the Geometric shapes, as TradingView’s menu', () => {
    expect(ANNOTATION_TOOLS[0]).toBe('text');
    const first = DRAWING_TOOLS.indexOf('text');
    expect(DRAWING_TOOLS.slice(first - 1, first + ANNOTATION_TOOLS.length)).toEqual([
      'double-curve',
      ...ANNOTATION_TOOLS,
    ]);
    expect([TOOL_NAMES.text, TOOL_POINTS.text]).toEqual(['Text', 1]);
    expect([
      isAnnotationTool('text'),
      isAnnotationTool('rectangle'),
      isGeometricTool('text'),
    ]).toEqual([true, false, false]);
    expect([0, 1, 2].map((n) => pointsFit('text', n))).toEqual([false, true, false]);
  });

  it('starts in TradingView’s own look: blue, 14 px, its box’s background, border and wrap off', () => {
    const { text } = defaultDrawingStyle('text');
    expect([text.color, text.size, text.bold, text.italic]).toEqual([
      DRAWING_BLUE,
      14,
      false,
      false,
    ]);
    // rgba(41, 98, 255, 0.25), #707070, 200 px (Charting Library docs, TextLineToolOverrides).
    expect(text.background).toEqual({ on: false, color: '#2962FF40' });
    expect(text.border).toEqual({ on: false, color: '#707070' });
    expect([text.wrap, text.wrapWidth]).toEqual([false, 200]);
    expect([text.alignH, text.alignV]).toEqual(['left', 'top']);
  });

  it('offers its Text tab and Visibility only, its text typed on the chart, anchored or not', () => {
    const o = TOOL_OPTIONS.text;
    expect([o.styleTab, o.text, o.coordinates, o.textPlace]).toEqual([false, true, false, 'point']);
    expect([o.typing, o.textBox, o.anchor]).toEqual([true, true, true]);
    expect([o.fill, o.toolbarFill]).toEqual(['none', false]);
  });

  it('takes typing on the chart in the lines with text, a rectangle, a circle and an ellipse too, and nowhere else', () => {
    // And D5b's Note, Callout and Comment; D5c's Table, in its cells, and Signpost. D7a's Fib
    // retracement and extension have their levels' texts typed on instead (`levelText`).
    expect(
      DRAWING_TOOLS.filter((tool) => TOOL_OPTIONS[tool].typing && !TOOL_OPTIONS[tool].levelText),
    ).toEqual([
      ...LINES_TYPED_ON,
      'rectangle',
      'circle',
      'ellipse',
      'text',
      'note',
      'table',
      'callout',
      'comment',
      'signpost',
    ]);
    expect(DRAWING_TOOLS.filter((tool) => TOOL_OPTIONS[tool].textBox)).toEqual([
      'text',
      'note',
      'pin',
      'callout',
      'comment',
      'price-label',
    ]);
    expect(DRAWING_TOOLS.filter((tool) => TOOL_OPTIONS[tool].anchor)).toEqual([
      'text',
      'pin',
      'table',
    ]);
    // The Signpost's Style tab holds its Emoji pin (D5d1); an emoji has nothing to style.
    expect(DRAWING_TOOLS.filter((tool) => !TOOL_OPTIONS[tool].styleTab)).toEqual([
      'text',
      'callout',
      'comment',
      'emoji',
    ]);
  });

  it('puts a Text color button on a Text’s and a line’s toolbar always, on a circle’s and an ellipse’s with text, a size on a Text’s', () => {
    // TradingView's GIFs of November 2024: a rectangle's toolbar has no T, before or after typing;
    // a circle's and an ellipse's just drawn have none; a circle's with its Text box ticked has.
    // Its images of September 2025: every line's has one, with text or without.
    const rule = (kind: string) =>
      DRAWING_TOOLS.filter((tool) => TOOL_OPTIONS[tool].toolbarText === kind);
    // D5b's notes with text: always (a Note's and a Pin's toolbars in TradingView's images of 2025
    // and 2026; the others' provisional §11), a size on a Pin's ("14", its image of 2026).
    // D5c's Table's too (its images of September 2025), not a Signpost's, whose text has no color.
    // D6a's measurers' too (TradingView's images of August 2026), D8a's chart patterns'
    // (videos' stills of 2024 to 2026) and D9a's positions' (TradingView's video of August 2026).
    const noted = ['note', 'price-note', 'pin', 'table', 'callout', 'comment', 'price-label'];
    const lines = LINES_TYPED_ON.filter((tool) => tool !== 'arrow');
    const labeled = [...PATTERN_TOOLS, ...POSITION_TOOLS, ...MEASURER_TOOLS];
    expect(rule('always')).toEqual([...lines, ...labeled, 'arrow', 'text', ...noted]);
    expect(rule('with-text')).toEqual(['circle', 'ellipse']);
    expect(rule('none')).toHaveLength(
      DRAWING_TOOLS.length - LINES_TYPED_ON.length - labeled.length - 1 - noted.length - 2,
    );
    expect(DRAWING_TOOLS.filter((tool) => TOOL_OPTIONS[tool].toolbarSize)).toEqual([
      'text',
      'pin',
      'callout',
      'comment',
      'price-label',
      'signpost',
    ]);
  });

  it('puts a Line style button on every line’s toolbar but a circle’s, ellipse’s, triangle’s, arc’s and brush’s, as TradingView', () => {
    // TradingView's Help Center (read 6 December 2026): a color and a thickness alone for the
    // circle's, ellipse's, arc's and brush's lines; a style for the rectangle's border (its
    // blog, 5 February 2025) and the rotated rectangle's. No article for the triangle; the
    // Charting Library's properties have no style for the five.
    // Nor any of D5b's notes: a line, marker, border or flag of one look; nor D5c's Table, whose
    // lines are a color alone, nor its Signpost; nor D5d2's image and D5d1's emoji and icon,
    // which have no line; nor D6a's measurers (a color and a thickness: TradingView's Help
    // Center, Date and price range drawing tools, and its images of August 2026); nor D7e's Gann
    // squares (the Charting Library's properties: a color and a width for each of their lines),
    // and D8a's chart patterns (the same properties, their dialogs' images and videos' stills),
    // nor D8b's Elliott waves (the same), nor D9a's positions ("the color and thickness of the
    // line": its Help Center, Long position) and D9b's four (no property has one), nor D9c's
    // volume profiles, whose lines have looks of their own.
    expect(DRAWING_TOOLS.filter((tool) => !TOOL_OPTIONS[tool].styledLine)).toEqual([
      'gann-square-fixed',
      'gann-square',
      ...PATTERN_TOOLS,
      ...ELLIOTT_TOOLS,
      ...FORECASTING_TOOLS,
      'fixed-range-profile',
      'anchored-profile',
      ...MEASURER_TOOLS,
      'brush',
      'circle',
      'ellipse',
      'triangle',
      'arc',
      ...ANNOTATION_TOOLS.filter((tool) => tool !== 'text'),
      'image',
      ...ICON_TOOLS,
    ]);
  });

  it('reads a circle’s, ellipse’s, triangle’s, arc’s and brush’s line as solid whatever its file says, as TradingView’s have no style', () => {
    // Older files may have one: their settings offered a style until 19 December 2026
    // (docs/SPEC.md §11 item 292). A rectangle's, rotated rectangle's and polyline's keep theirs.
    const points = { brush: 2, circle: 2, ellipse: 3, triangle: 3, arc: 3 } as const;
    for (const [tool, count] of Object.entries(points) as [DrawingTool, number][]) {
      const drawing = newDrawing(
        'd1',
        tool,
        Array.from({ length: count }, (_, i) => at(1_700_000_000 + i * 60, 2 + i)),
      );
      drawing.style.lineStyle = 'dashed';
      expect(parseDrawing(JSON.parse(JSON.stringify(drawing)))?.style.lineStyle, tool).toBe(
        'solid',
      );
      expect(parseDrawingStyle({ lineStyle: 'dotted' }, tool).lineStyle, tool).toBe('solid');
    }
    for (const tool of ['rectangle', 'rotated-rectangle', 'polyline', 'trend-line'] as const) {
      expect(parseDrawingStyle({ lineStyle: 'dotted' }, tool).lineStyle, tool).toBe('dotted');
    }
  });

  it('reads back as written, its box and its anchored place with it', () => {
    const text = newDrawing('t1', 'text', [at(1_700_000_000, 2.5)]);
    text.style.text.value = 'Hello\nthere';
    text.style.text.background = { on: true, color: '#FF000080' };
    text.style.text.border = { on: true, color: '#00FF00' };
    text.style.text.wrap = true;
    text.style.text.wrapWidth = 120;
    const anchored = { ...text, anchored: { x: 0.25, y: 0.75 } };
    expect(parseDrawing(JSON.parse(JSON.stringify(text)))).toEqual(text);
    expect(parseDrawing(JSON.parse(JSON.stringify(anchored)))).toEqual(anchored);
  });

  it('reads a protocol 22 file’s text without a box as the defaults, and isn’t anchored', () => {
    const old = JSON.parse(JSON.stringify(line()));
    for (const key of ['background', 'border', 'wrap', 'wrapWidth']) delete old.style.text[key];
    delete old.anchored;
    const read = parseDrawing(old);
    expect(read?.style.text.background).toEqual({ on: false, color: '#2962FF40' });
    expect(read?.style.text.border).toEqual({ on: false, color: '#707070' });
    expect([read?.style.text.wrap, read?.style.text.wrapWidth, read?.anchored]).toEqual([
      false,
      200,
      null,
    ]);
  });

  it('keeps a wrap width whole and in range, each bad part of its box its default', () => {
    const text = JSON.parse(JSON.stringify(newDrawing('t', 'text', [at(1, 1)])));
    const read = (change: Record<string, unknown>) =>
      parseDrawing({ ...text, style: { ...text.style, text: { ...text.style.text, ...change } } })
        ?.style.text;
    expect(read({ wrapWidth: 150.6 })?.wrapWidth).toBe(151);
    expect(read({ wrapWidth: 1 })?.wrapWidth).toBe(MIN_WRAP_WIDTH);
    expect(read({ wrapWidth: 1e9 })?.wrapWidth).toBe(MAX_WRAP_WIDTH);
    expect(read({ wrapWidth: 'wide' })?.wrapWidth).toBe(200);
    expect(read({ background: { on: 'yes', color: 'blue' } })?.background).toEqual({
      on: false,
      color: '#2962FF40',
    });
    expect(read({ border: 7 })?.border).toEqual({ on: false, color: '#707070' });
  });

  it('keeps an anchored place in the pane, and only for a tool that can be anchored', () => {
    const text = JSON.parse(JSON.stringify(newDrawing('t', 'text', [at(1, 1)])));
    const place = (anchored: unknown) => parseDrawing({ ...text, anchored })?.anchored;
    expect(place({ x: -0.5, y: 1.5 })).toEqual({ x: 0, y: 1 });
    expect(place({ x: 0.5 })).toBeNull();
    expect(place({ x: '0.5', y: 0.5 })).toBeNull();
    expect(place(null)).toBeNull();
    const trend = JSON.parse(JSON.stringify(line()));
    expect(parseDrawing({ ...trend, anchored: { x: 0.5, y: 0.5 } })?.anchored).toBeNull();
  });

  it('gives each text box its own background and border, not a shared one', () => {
    const style = defaultDrawingStyle('text');
    const copy = copyStyle(style);
    copy.text.background.on = true;
    copy.text.border.color = '#000000';
    expect([style.text.background.on, style.text.border.color]).toEqual([false, '#707070']);
  });
});

describe('the notes (D5b)', () => {
  const at = (time: number, price: number) => ({ time, price });
  const two = [at(1_700_000_000, 2.5), at(1_700_086_400, 2.7)];
  const one = [at(1_700_000_000, 2.5)];

  it('follow the Text in TradingView’s menu order, as its menu of spring 2026 names them', () => {
    // D5c's Table and Signpost among them (see the Table and the Signpost).
    expect(ANNOTATION_TOOLS.filter((tool) => tool !== 'table' && tool !== 'signpost')).toEqual([
      'text',
      ...NOTE_TOOLS,
    ]);
    expect(NOTE_TOOLS.map((tool) => TOOL_NAMES[tool])).toEqual([
      'Note',
      'Price note',
      'Pin',
      'Callout',
      'Comment',
      'Price label',
      'Flag mark',
    ]);
    expect(NOTE_TOOLS.every((tool) => isNoteTool(tool) && isAnnotationTool(tool))).toBe(true);
    expect([isNoteTool('text'), isGeometricTool('note'), isLineTool('price-note')]).toEqual([
      false,
      false,
      false,
    ]);
  });

  it('keep a point and where their box is (Note, Price note, Callout), else one point', () => {
    expect(NOTE_TOOLS.map((tool) => TOOL_POINTS[tool])).toEqual([2, 2, 1, 2, 1, 1, 1]);
    expect(NOTE_TOOLS.map((tool) => toolClicks(tool))).toEqual([2, 2, 1, 2, 1, 1, 1]);
    expect([1, 2, 3].map((n) => pointsFit('note', n))).toEqual([false, true, false]);
    expect([0, 1, 2].map((n) => pointsFit('pin', n))).toEqual([false, true, false]);
    expect(NOTE_TOOLS.some((tool) => hasAnyPoints(tool))).toBe(false);
  });

  it('start a Note and a Pin in the dark theme’s grey box, the third-party capture’s (§11)', () => {
    const note = defaultDrawingStyle('note');
    expect([note.color, note.width]).toEqual(['#DBDBDB', 1]);
    expect([note.text.color, note.text.size, note.text.bold, note.text.italic]).toEqual([
      '#DBDBDB',
      14,
      false,
      false,
    ]);
    expect(note.text.background).toEqual({ on: true, color: '#2E2E2E' });
    expect(note.text.border).toEqual({ on: false, color: '#4A4A4A' });
    const pin = defaultDrawingStyle('pin');
    expect(pin.color).toBe(DRAWING_BLUE);
    expect([pin.text.color, pin.text.size]).toEqual(['#DBDBDB', 14]);
    expect([pin.text.background, pin.text.border]).toEqual([
      note.text.background,
      note.text.border,
    ]);
  });

  it('start a Price note blue, 1 px, its label white 12 px on blue and its text a trend line’s', () => {
    const style = defaultDrawingStyle('price-note');
    expect([style.color, style.width]).toEqual([DRAWING_BLUE, 1]);
    expect(style.label).toEqual({
      color: '#FFFFFF',
      size: 12,
      bold: false,
      italic: false,
      background: DRAWING_BLUE,
      border: DRAWING_BLUE,
      filled: true,
    });
    // Blue, 14 px, centred over the line (the trend line's; the third-party capture's).
    const { text } = style;
    expect([text.color, text.size, text.alignH, text.alignV]).toEqual([
      DRAWING_BLUE,
      14,
      'center',
      'bottom',
    ]);
  });

  it('start a Callout, a Comment and a Price label in TradingView’s colors, white text', () => {
    const callout = defaultDrawingStyle('callout');
    // #0097A7 at 70% (its GIF of November 2024 over white: #4CB5C2), its border 2 px.
    expect([callout.color, callout.width, callout.text.background]).toEqual([
      '#0097A7',
      2,
      { on: true, color: '#0097A7B3' },
    ]);
    expect([callout.text.color, callout.text.size, callout.text.wrap]).toEqual([
      '#FFFFFF',
      14,
      false,
    ]);
    expect(callout.text.wrapWidth).toBe(200);
    const comment = defaultDrawingStyle('comment');
    expect([comment.color, comment.width, comment.text.background]).toEqual([
      DRAWING_BLUE,
      2,
      { on: true, color: DRAWING_BLUE },
    ]);
    expect([comment.text.color, comment.text.size]).toEqual(['#FFFFFF', 16]);
    const label = defaultDrawingStyle('price-label');
    expect([label.color, label.text.background]).toEqual([
      DRAWING_BLUE,
      { on: true, color: DRAWING_BLUE },
    ]);
    expect([label.text.color, label.text.size, label.text.bold]).toEqual(['#FFFFFF', 14, true]);
    expect(defaultDrawingStyle('flag-mark').color).toBe(DRAWING_BLUE);
  });

  it('start a new Comment saying “Text”, every other drawing empty; a style keeps no text', () => {
    expect(newDrawing('c', 'comment', one).style.text.value).toBe('Text');
    expect(newDrawingText('comment')).toBe('Text');
    expect(NOTE_TOOLS.filter((tool) => newDrawingText(tool) !== '')).toEqual(['comment']);
    expect(newDrawing('n', 'note', two).style.text.value).toBe('');
    expect(defaultDrawingStyle('comment').text.value).toBe('');
  });

  it('offer each one’s tabs as TradingView’s dialogs show them', () => {
    const tabs = (tool: (typeof NOTE_TOOLS)[number]) => {
      const o = TOOL_OPTIONS[tool];
      return [o.styleTab, o.text, o.coordinates];
    };
    expect(NOTE_TOOLS.map(tabs)).toEqual([
      [true, true, true],
      [true, true, true],
      [true, true, true],
      [false, true, true],
      [false, true, true],
      [true, false, true],
      [true, false, true],
    ]);
    // A Price note's text runs along its line, its alignment a trend line's; the rest in a box.
    expect(NOTE_TOOLS.map((tool) => TOOL_OPTIONS[tool].textPlace)).toEqual([
      'note',
      'line',
      'note',
      'note',
      'note',
      'note',
      'line',
    ]);
  });

  it('put Line color on a Note’s, Price note’s, Pin’s, Callout’s and Flag mark’s toolbars, a Background on the boxes’', () => {
    const which = (key: 'toolbarLine' | 'toolbarFill') =>
      NOTE_TOOLS.filter((tool) => TOOL_OPTIONS[tool][key]);
    expect(which('toolbarLine')).toEqual(['note', 'price-note', 'pin', 'callout', 'flag-mark']);
    expect(which('toolbarFill')).toEqual(['note', 'callout', 'comment', 'price-label']);
    // Their lines a color alone, but a Callout's border, which has a thickness.
    expect(NOTE_TOOLS.filter((tool) => TOOL_OPTIONS[tool].colorOnly)).toEqual([
      'note',
      'price-note',
      'pin',
      'flag-mark',
    ]);
    // And D5c's Table's lines (its pencil, TradingView's images of September 2025), D5d1's
    // icon's color (provisional §11), D6a's measurers' lines (its images of August 2026) and
    // D8a's chart patterns' borders (videos' stills of 2024 to 2026), D8b's Elliott waves
    // (a video's stills), and D8c's cycles (videos' stills of 2023 to 2026); D9b's Position
    // forecast's line (provisional §11), never a Sector's border's; D9c's Anchored VWAP's (its
    // blog's image of January 2022).
    expect(DRAWING_TOOLS.filter((tool) => TOOL_OPTIONS[tool].toolbarLine)).toEqual([
      ...PATTERN_TOOLS,
      ...ELLIOTT_TOOLS,
      ...CYCLE_TOOLS,
      'position-forecast',
      'anchored-vwap',
      ...MEASURER_TOOLS,
      'note',
      'price-note',
      'pin',
      'table',
      'callout',
      'flag-mark',
      'icon',
    ]);
  });

  it('read back as written, a Price note with its label', () => {
    const note = newDrawing('p1', 'price-note', two);
    note.style.text.value = 'Target';
    note.style.label = {
      color: '#000000',
      size: 16,
      bold: true,
      italic: true,
      background: '#FFEB3B',
      border: '#F23645',
      filled: true,
    };
    expect(parseDrawing(JSON.parse(JSON.stringify(note)))).toEqual(note);
    for (const tool of NOTE_TOOLS) {
      const drawing = newDrawing('n1', tool, TOOL_POINTS[tool] === 2 ? two : one);
      expect(parseDrawing(JSON.parse(JSON.stringify(drawing)))).toEqual(drawing);
    }
  });

  it('read a protocol 24 file’s drawing, written without a label, with the label’s defaults', () => {
    const old = JSON.parse(JSON.stringify(line()));
    delete old.style.label;
    expect(parseDrawing(old)?.style.label).toEqual(defaultDrawingStyle('trend-line').label);
  });

  it('keep a label’s size whole and in range, each bad part of it its default', () => {
    const stored = JSON.parse(JSON.stringify(newDrawing('p', 'price-note', two)));
    const read = (label: unknown) =>
      parseDrawing({ ...stored, style: { ...stored.style, label } })?.style.label;
    const base = defaultDrawingStyle('price-note').label;
    expect(read({ ...base, size: 13.6 })?.size).toBe(14);
    expect(read({ ...base, size: 1 })?.size).toBe(6);
    expect(read({ ...base, size: 500 })?.size).toBe(100);
    expect(read({ color: 'white', background: '#12345', border: 3, bold: 'yes' })).toEqual(base);
    expect(read('blue')).toEqual(base);
    expect(read({ ...base, background: '#00ff0080' })?.background).toBe('#00FF0080');
  });

  it('give each style its own label, not a shared one', () => {
    const style = defaultDrawingStyle('price-note');
    const copy = copyStyle(style);
    copy.label.background = '#000000';
    expect(style.label.background).toBe(DRAWING_BLUE);
  });

  it('anchor a Pin, as a Text; no other note', () => {
    const pin = JSON.parse(JSON.stringify(newDrawing('p', 'pin', one)));
    expect(parseDrawing({ ...pin, anchored: { x: 0.5, y: 0.25 } })?.anchored).toEqual({
      x: 0.5,
      y: 0.25,
    });
    const note = JSON.parse(JSON.stringify(newDrawing('n', 'note', two)));
    expect(parseDrawing({ ...note, anchored: { x: 0.5, y: 0.25 } })?.anchored).toBeNull();
  });

  it('give a Note’s line, a Pin’s marker and a Callout’s border the line color alone', () => {
    for (const tool of ['note', 'pin', 'callout', 'flag-mark'] as const) {
      const drawing = newDrawing('n', tool, TOOL_POINTS[tool] === 2 ? two : one);
      const colored = recolorDrawing(drawing, '#F23645');
      expect(colored.style.color).toBe('#F23645');
      expect(colored.style.text).toEqual(drawing.style.text);
      expect(colored.style.fill).toEqual(drawing.style.fill);
    }
  });
});

describe('the Table and the Signpost (D5c)', () => {
  const at = (time: number, price: number) => ({ time, price });
  const one = [at(1_700_000_000, 2.5)];

  it('sit in TradingView’s menu, the Table after the Pin and the Signpost before the Flag mark', () => {
    expect(ANNOTATION_TOOLS.map((tool) => TOOL_NAMES[tool])).toEqual([
      'Text',
      'Note',
      'Price note',
      'Pin',
      'Table',
      'Callout',
      'Comment',
      'Price label',
      'Signpost',
      'Flag mark',
    ]);
    expect([isAnnotationTool('table'), isAnnotationTool('signpost')]).toEqual([true, true]);
    expect([isNoteTool('table'), isNoteTool('signpost'), isGeometricTool('table')]).toEqual([
      false,
      false,
      false,
    ]);
  });

  it('keep one point each, a Signpost placed with two clicks: its bar, then its label’s height', () => {
    expect([TOOL_POINTS.table, TOOL_POINTS.signpost]).toEqual([1, 1]);
    expect([toolClicks('table'), toolClicks('signpost')]).toEqual([1, 2]);
    expect([0, 1, 2].map((n) => pointsFit('table', n))).toEqual([false, true, false]);
    expect([0, 1, 2].map((n) => pointsFit('signpost', n))).toEqual([false, true, false]);
  });

  it('start a Table three by three, its columns 120 px, its rows as tall as their text', () => {
    const table = newDrawing('t', 'table', one);
    expect(table.table).toEqual({
      cells: [
        ['', '', ''],
        ['', '', ''],
        ['', '', ''],
      ],
      widths: [120, 120, 120],
      heights: [0, 0, 0],
    });
    expect(table.position).toBeNull();
    // Each row its own.
    const cells = table.table?.cells ?? [];
    expect(cells[0]).not.toBe(cells[1]);
  });

  it('start a Signpost halfway up from its bar; every other drawing has no grid or height', () => {
    const signpost = newDrawing('s', 'signpost', one);
    expect([signpost.position, signpost.table]).toEqual([50, null]);
    for (const tool of DRAWING_TOOLS.filter((t) => t !== 'table' && t !== 'signpost')) {
      const points = Array.from({ length: TOOL_POINTS[tool] }, (_, i) => at(i * 60, 1 + i));
      const drawing = newDrawing('x', tool, points);
      expect([drawing.table, drawing.position]).toEqual([null, null]);
    }
  });

  it('start a Table in the dark theme’s colors, the third-party capture’s (§11): text 14 px, left', () => {
    const style = defaultDrawingStyle('table');
    expect([style.color, style.width]).toEqual(['#575757', 1]);
    expect(style.fill).toEqual({ on: true, color: '#0F0F0F' });
    expect([style.text.color, style.text.size, style.text.alignH]).toEqual(['#DBDBDB', 14, 'left']);
    expect([style.text.bold, style.text.italic]).toEqual([false, false]);
  });

  it('start a Signpost’s text at 12 px, not bold or italic (the Charting Library’s defaults)', () => {
    const style = defaultDrawingStyle('signpost');
    expect([style.text.size, style.text.bold, style.text.italic]).toEqual([12, false, false]);
    expect(newDrawingText('signpost')).toBe('');
    expect(newDrawingText('table')).toBe('');
  });

  it('offer a Table’s Style and Visibility, a Signpost’s Style, Text, Coordinates and Visibility', () => {
    const tabs = (tool: 'table' | 'signpost') => {
      const o = TOOL_OPTIONS[tool];
      return [o.styleTab, o.text, o.coordinates];
    };
    expect(tabs('table')).toEqual([true, false, false]);
    // Its Style tab, its Emoji pin, since D5d1.
    expect(tabs('signpost')).toEqual([true, true, true]);
    const table = TOOL_OPTIONS.table;
    expect([table.lineName, table.fill, table.colorOnly, table.anchor, table.typing]).toEqual([
      'Border',
      'color',
      true,
      true,
      true,
    ]);
    expect([table.toolbarLine, table.toolbarFill, table.toolbarText, table.toolbarSize]).toEqual([
      true,
      true,
      'always',
      false,
    ]);
    const signpost = TOOL_OPTIONS.signpost;
    expect([signpost.typing, signpost.anchor, signpost.toolbarSize]).toEqual([true, false, true]);
    expect([signpost.toolbarLine, signpost.toolbarFill, signpost.toolbarText]).toEqual([
      false,
      false,
      'none',
    ]);
  });

  it('give a Table’s lines the line color alone: its background has the bucket of its own', () => {
    const table = newDrawing('t', 'table', one);
    const colored = recolorDrawing(table, '#F23645');
    expect(colored.style.color).toBe('#F23645');
    expect(colored.style.fill).toEqual(table.style.fill);
    expect(colored.style.text).toEqual(table.style.text);
    expect(colored.table).toBe(table.table);
  });

  it('read back as written, a Table with its grid and a Signpost with its height', () => {
    const table = newDrawing('t', 'table', one);
    table.table = {
      cells: [
        ['Entry', '1.25'],
        ['Stop\nloss', ''],
      ],
      widths: [96.5, 200],
      heights: [0, 64],
    };
    expect(parseDrawing(JSON.parse(JSON.stringify(table)))).toEqual(table);
    const signpost = newDrawing('s', 'signpost', one);
    signpost.position = -37.5;
    signpost.style.text.value = 'CPI';
    expect(parseDrawing(JSON.parse(JSON.stringify(signpost)))).toEqual(signpost);
  });

  it('read a Table’s grid as stored: rows as long as the longest, sizes in range, text cut', () => {
    const stored = JSON.parse(JSON.stringify(newDrawing('t', 'table', one)));
    const read = (table: unknown) => parseDrawing({ ...stored, table })?.table;
    expect(
      read({ cells: [['a'], ['b', 'c', 7]], widths: [50, 'x', -3], heights: [9, null] }),
    ).toEqual({
      cells: [
        ['a', '', ''],
        ['b', 'c', ''],
      ],
      widths: [50, 120, 1],
      heights: [9, 0],
    });
    expect(read({ cells: [['a']], widths: [1e9], heights: [-5] })).toEqual({
      cells: [['a']],
      widths: [10_000],
      heights: [0],
    });
    const long = 'x'.repeat(MAX_DRAWING_TEXT + 10);
    expect(read({ cells: [[long]] })?.cells[0]?.[0]).toHaveLength(MAX_DRAWING_TEXT);
    // At most 100 rows and 100 columns.
    const wide = Array.from({ length: 120 }, () => Array.from({ length: 130 }, () => 'v'));
    const big = read({ cells: wide });
    expect([
      big?.cells.length,
      big?.cells[0]?.length,
      big?.widths.length,
      big?.heights.length,
    ]).toEqual([100, 100, 100, 100]);
    // No grid, or an empty one: a new table's.
    const fresh = newDrawing('t', 'table', one).table;
    for (const bad of [undefined, null, 'grid', { cells: [] }, { cells: [[]] }, { cells: 'a' }]) {
      expect(read(bad)).toEqual(fresh);
    }
  });

  it('keep a Signpost’s height between -100 and 100, 50 when it’s missing; no other tool has one', () => {
    const stored = JSON.parse(JSON.stringify(newDrawing('s', 'signpost', one)));
    const read = (position: unknown) => parseDrawing({ ...stored, position })?.position;
    expect([read(250), read(-250), read(-0.5), read('up'), read(undefined)]).toEqual([
      100, -100, -0.5, 50, 50,
    ]);
    const pin = JSON.parse(JSON.stringify(newDrawing('p', 'pin', one)));
    expect(parseDrawing({ ...pin, position: 20, table: { cells: [['a']] } })).toMatchObject({
      position: null,
      table: null,
    });
  });

  it('read a protocol 25 file, written with neither field, as before', () => {
    const old = JSON.parse(JSON.stringify(line()));
    delete old.table;
    delete old.position;
    expect(parseDrawing(old)).toEqual(line());
  });

  it('tell a Table changed in a cell from the same Table', () => {
    const a = newDrawing('t', 'table', one);
    const b = { ...a, table: { ...(a.table as NonNullable<typeof a.table>), cells: [['x']] } };
    expect(sameDrawing(a, { ...a })).toBe(true);
    expect(sameDrawing(a, b)).toBe(false);
    expect(sameDrawing(a, { ...a, position: 10 })).toBe(false);
  });
});

describe('a horizontal line’s text (D4c)', () => {
  it('starts on the line, centred, as TradingView’s; a horizontal ray’s under it', () => {
    const line = defaultDrawingStyle('horizontal-line').text;
    const ray = defaultDrawingStyle('horizontal-ray').text;
    expect([line.alignV, line.alignH, line.size]).toEqual(['middle', 'center', 12]);
    expect([ray.alignV, ray.alignH, ray.size]).toEqual(['top', 'center', 12]);
  });
});

describe('typing on lines', () => {
  it('types on every line with text, as TradingView’s, and not on a trend angle or a crossline', () => {
    for (const tool of LINES_TYPED_ON) {
      const o = TOOL_OPTIONS[tool as keyof typeof TOOL_OPTIONS];
      expect([tool, o.text, o.typing, o.toolbarText, o.textPlace]).toEqual([
        tool,
        true,
        true,
        'always',
        'line',
      ]);
    }
    for (const tool of ['trend-angle', 'cross-line'] as const) {
      const o = TOOL_OPTIONS[tool];
      expect([tool, o.text, o.typing, o.toolbarText]).toEqual([tool, false, false, 'none']);
    }
  });

  it('starts a vertical line’s text along it, as TradingView’s (textOrientation: vertical)', () => {
    const text = defaultDrawingStyle('vertical-line').text;
    expect([text.orientation, text.alignV, text.alignH, text.size]).toEqual([
      'vertical',
      'middle',
      'center',
      14,
    ]);
  });

  it('reads a vertical line’s text orientation back as written', () => {
    const vertical = newDrawing('v', 'vertical-line', [{ time: 1_700_000_000, price: 1 }]);
    vertical.style.text.orientation = 'horizontal';
    vertical.style.text.value = 'Halving';
    expect(parseDrawing(JSON.parse(JSON.stringify(vertical)))).toEqual(vertical);
  });

  it('reads a protocol 23 file’s text, or a wrong orientation, as vertical', () => {
    const vertical = newDrawing('v', 'vertical-line', [{ time: 1_700_000_000, price: 1 }]);
    const old = JSON.parse(JSON.stringify(vertical));
    delete old.style.text.orientation;
    expect(parseDrawing(old)?.style.text.orientation).toBe('vertical');
    old.style.text.orientation = 'diagonal';
    expect(parseDrawing(old)?.style.text.orientation).toBe('vertical');
    old.style.text.orientation = 'horizontal';
    expect(parseDrawing(old)?.style.text.orientation).toBe('horizontal');
  });

  it('copies a style’s orientation with it, nothing shared', () => {
    const style = defaultDrawingStyle('vertical-line');
    const copy = copyStyle(style);
    copy.text.orientation = 'horizontal';
    expect(style.text.orientation).toBe('vertical');
  });
});

describe('a vertical line’s Extend (protocol 27)', () => {
  const at = (time: number, price: number) => ({ time, price });

  it('is on at first, and in a file from before it; only a vertical line has one', () => {
    // TradingView's vertical line crosses every pane at first (the Charting Library's
    // extendLine, true by default); its Style tab's Extend keeps it to its own (item 304).
    expect(DRAWING_TOOLS.filter((tool) => TOOL_OPTIONS[tool].extendPanes)).toEqual([
      'vertical-line',
    ]);
    const line = newDrawing('v1', 'vertical-line', [at(1_700_000_000, 2)]);
    expect(line.style.extendPanes).toBe(true);
    const older = JSON.parse(JSON.stringify(line));
    delete older.style.extendPanes;
    expect(parseDrawing(older)?.style.extendPanes).toBe(true);
    line.style.extendPanes = false;
    expect(parseDrawing(JSON.parse(JSON.stringify(line)))?.style.extendPanes).toBe(false);
  });
});

describe('emojis, icons and the Signpost’s Emoji pin (D5d1)', () => {
  const at = (time: number, price: number) => ({ time, price });
  const one = [at(1_700_000_000, 2.5)];

  it('are TradingView’s Icons group, after its Annotation group, one point each', () => {
    expect(ICON_TOOLS).toEqual(['emoji', 'icon']);
    // The Annotation group's Text and notes, then its Content (D5d2), then the Icons.
    expect(DRAWING_TOOLS.slice(-4)).toEqual(['flag-mark', 'image', 'emoji', 'icon']);
    expect(
      ICON_TOOLS.map((tool) => [TOOL_NAMES[tool], TOOL_POINTS[tool], toolClicks(tool)]),
    ).toEqual([
      ['Emoji', 1, 1],
      ['Icon', 1, 1],
    ]);
    expect([
      isIconTool('emoji'),
      isIconTool('icon'),
      isIconTool('text'),
      isAnnotationTool('emoji'),
      isGeometricTool('icon'),
    ]).toEqual([true, true, false, false, false]);
    expect([0, 1, 2].map((n) => pointsFit('emoji', n))).toEqual([false, true, false]);
    expect([0, 1, 2].map((n) => pointsFit('icon', n))).toEqual([false, true, false]);
  });

  it('start as the Charting Library’s Emoji and Icon tools: 😀 or a smile, 40 px, upright, an icon blue', () => {
    const emoji = newDrawing('e', 'emoji', one);
    const icon = newDrawing('i', 'icon', one);
    const look = { emoji: '😀', icon: 0xf118, size: 40, angle: Math.PI / 2 };
    expect([emoji.glyph, icon.glyph]).toEqual([look, look]);
    expect(emoji.glyph).not.toBe(icon.glyph);
    expect(icon.style.color).toBe(DRAWING_BLUE);
    for (const tool of DRAWING_TOOLS.filter((t) => !isIconTool(t))) {
      const points = Array.from({ length: TOOL_POINTS[tool] }, (_, i) => at(i * 60, 1 + i));
      expect(newDrawing('x', tool, points).glyph, tool).toBeNull();
    }
  });

  it('offer an emoji’s Coordinates and Visibility, an icon’s Style too, its color on its toolbar', () => {
    const tabs = (tool: 'emoji' | 'icon') => {
      const o = TOOL_OPTIONS[tool];
      return [o.styleTab, o.text, o.coordinates, o.typing, o.anchor];
    };
    expect(tabs('emoji')).toEqual([false, false, true, false, false]);
    expect(tabs('icon')).toEqual([true, false, true, false, false]);
    expect([TOOL_OPTIONS.emoji.toolbarLine, TOOL_OPTIONS.icon.toolbarLine]).toEqual([false, true]);
    const icon = TOOL_OPTIONS.icon;
    expect([icon.colorOnly, icon.styledLine, icon.fill, icon.toolbarText]).toEqual([
      true,
      false,
      'none',
      'none',
    ]);
    // Its toolbar's color is its alone: nothing else of it changes.
    const recolored = recolorDrawing(newDrawing('i', 'icon', one), '#F23645');
    expect([recolored.style.color, recolored.glyph]).toEqual(['#F23645', newGlyph()]);
  });

  it('read back as written', () => {
    const emoji = newDrawing('e', 'emoji', one);
    emoji.glyph = { emoji: '🚀', icon: 0xf118, size: 72.5, angle: -0.25 };
    expect(parseDrawing(JSON.parse(JSON.stringify(emoji)))).toEqual(emoji);
    const icon = newDrawing('i', 'icon', one);
    icon.glyph = { emoji: '😀', icon: 0xf053, size: 12, angle: Math.PI };
    icon.style.color = '#089981';
    expect(parseDrawing(JSON.parse(JSON.stringify(icon)))).toEqual(icon);
  });

  it('read a part that’s missing or wrong as its default, a size within its limits, an angle in (−π, π]', () => {
    const stored = (glyph: unknown) => {
      const drawing = JSON.parse(JSON.stringify(newDrawing('e', 'emoji', one)));
      drawing.glyph = glyph;
      return parseDrawing(drawing)?.glyph;
    };
    // A file of before protocol 28 can't have one.
    expect(stored(undefined)).toEqual(newGlyph());
    expect(stored({ emoji: '☺', icon: 1, size: '40', angle: 'up' })).toEqual(newGlyph());
    expect(stored({ size: 1e9 })?.size).toBe(MAX_GLYPH_SIZE);
    expect(stored({ size: 0 })?.size).toBe(MIN_GLYPH_SIZE);
    expect(stored({ size: Number.NaN })?.size).toBe(40);
    expect(stored({ angle: 3 * Math.PI })?.angle).toBeCloseTo(Math.PI, 12);
    expect(stored({ angle: -Math.PI })?.angle).toBe(Math.PI);
    expect(stored({ angle: Number.POSITIVE_INFINITY })?.angle).toBe(Math.PI / 2);
    // Another tool's is dropped.
    const line = JSON.parse(JSON.stringify(newDrawing('l', 'trend-line', [at(1, 1), at(2, 2)])));
    line.glyph = newGlyph();
    expect(parseDrawing(line)?.glyph).toBeNull();
  });

  it('give a Signpost an Emoji pin, off, 🙂 on blue, as the Charting Library’s', () => {
    const style = defaultDrawingStyle('signpost');
    expect(style.pin).toEqual({ on: false, emoji: '🙂', plate: DRAWING_BLUE });
    const signpost = newDrawing('s', 'signpost', one);
    signpost.style.pin = { on: true, emoji: '🚀', plate: '#FF9800' };
    expect(parseDrawing(JSON.parse(JSON.stringify(signpost)))?.style.pin).toEqual({
      on: true,
      emoji: '🚀',
      plate: '#FF9800',
    });
    // A file of before protocol 28: the defaults; a part that's wrong: its default.
    const older = JSON.parse(JSON.stringify(signpost));
    delete older.style.pin;
    expect(parseDrawing(older)?.style.pin).toEqual(style.pin);
    older.style.pin = { on: 'yes', emoji: 'x', plate: 'blue' };
    expect(parseDrawing(older)?.style.pin).toEqual(style.pin);
    // A copied style's pin is its own.
    const copy = copyStyle(signpost.style);
    copy.pin.on = false;
    expect(signpost.style.pin.on).toBe(true);
  });
});

describe('the Image (D5d2)', () => {
  const centre = { time: 1_700_000_000, price: 1.5 };
  const FILE = `${'ab'.repeat(32)}.png`;
  const picture = { file: FILE, fileWidth: 800, fileHeight: 600, width: 400, height: 300 };

  it('is the Annotation group’s Content section, after its Text and notes, one point at its centre', () => {
    expect(CONTENT_TOOLS).toEqual(['image']);
    const first = DRAWING_TOOLS.indexOf('image');
    expect(DRAWING_TOOLS.slice(first - 1, first + 2)).toEqual(['flag-mark', 'image', 'emoji']);
    expect([TOOL_NAMES.image, TOOL_POINTS.image, toolClicks('image')]).toEqual(['Image', 1, 1]);
    expect([
      isAnnotationTool('image'),
      isContentTool('image'),
      isContentTool('text'),
      isIconTool('image'),
      isGeometricTool('image'),
      isNoteTool('image'),
    ]).toEqual([true, true, false, false, false, false]);
    expect([0, 1, 2].map((n) => pointsFit('image', n))).toEqual([false, true, false]);
  });

  it('has a Style and a Visibility tab, no Text or Coordinates, nothing to color on its toolbar', () => {
    const image = TOOL_OPTIONS.image;
    expect([image.styleTab, image.text, image.coordinates, image.regression]).toEqual([
      true,
      false,
      false,
      false,
    ]);
    expect([image.fill, image.toolbarFill, image.toolbarLine, image.toolbarText]).toEqual([
      'none',
      false,
      false,
      'none',
    ]);
    expect([image.typing, image.anchor, image.styledLine]).toEqual([false, false, false]);
  });

  it('starts with its picture and box, at Transparency 0', () => {
    const image = newImageDrawing('i', centre, picture, 'rsi-1');
    expect(image).toMatchObject({
      id: 'i',
      tool: 'image',
      points: [centre],
      pane: 'rsi-1',
      image: picture,
      glyph: null,
      table: null,
    });
    expect(image.style.transparency).toBe(0);
    // Its own copy of the picture's box.
    expect(image.image).not.toBe(picture);
    // Every other tool has none, and no transparency to speak of.
    expect(newDrawing('t', 'trend-line', [centre, centre]).image).toBeNull();
    expect(defaultDrawingStyle('rectangle').transparency).toBe(0);
  });

  it('keeps its picture and box as stored, a side out of bounds brought to the nearer limit', () => {
    const image = newImageDrawing('i', centre, picture);
    image.style.transparency = 40;
    const stored = JSON.parse(JSON.stringify(image));
    expect(parseDrawing(stored)).toEqual(image);
    // A box's sides may be fractions (a corner dragged), within 1 to 10,000 CSS px.
    stored.image.width = 0.25;
    stored.image.height = 123.456;
    expect(parseDrawing(stored)?.image).toEqual({
      ...picture,
      width: MIN_IMAGE_SIDE,
      height: 123.456,
    });
    stored.image.width = 20_000;
    expect(parseDrawing(stored)?.image?.width).toBe(MAX_IMAGE_SIDE);
  });

  it('is no drawing without a picture it can show', () => {
    const stored = JSON.parse(JSON.stringify(newImageDrawing('i', centre, picture)));
    const without = (change: (image: Record<string, unknown>) => void) => {
      const copy = JSON.parse(JSON.stringify(stored));
      change(copy.image);
      return parseDrawing(copy);
    };
    expect(parseDrawing({ ...stored, image: null })).toBeNull();
    expect(parseDrawing({ ...stored, image: undefined })).toBeNull();
    expect(without((image) => (image.file = 'picture.png'))).toBeNull();
    expect(without((image) => (image.file = `${'AB'.repeat(32)}.png`))).toBeNull();
    expect(without((image) => (image.file = `${'ab'.repeat(32)}.gif`))).toBeNull();
    expect(without((image) => (image.file = `../${'ab'.repeat(32)}.png`))).toBeNull();
    expect(without((image) => (image.fileWidth = MAX_IMAGE_PIXELS + 1))).toBeNull();
    expect(without((image) => (image.fileHeight = 0))).toBeNull();
    expect(without((image) => (image.fileWidth = 1.5))).toBeNull();
    expect(without((image) => (image.width = Number.NaN))).toBeNull();
    expect(without((image) => (image.height = '300'))).toBeNull();
    // A file holding one goes aside whole, as one with any drawing it can't read does.
    expect(parseSymbolDrawings({ symbol: 'A:B', drawings: [{ ...stored, image: null }] })).toBe(
      null,
    );
  });

  it('gives no other tool a picture, whatever its file says', () => {
    const line = JSON.parse(JSON.stringify(newDrawing('t', 'trend-line', [centre, centre])));
    line.image = picture;
    expect(parseDrawing(line)?.image).toBeNull();
  });

  it('reads Transparency as a whole number from 0 to 100, an older file’s as 0', () => {
    const read = (transparency: unknown) =>
      parseDrawingStyle({ ...defaultDrawingStyle('image'), transparency }, 'image').transparency;
    expect([read(37.6), read(-5), read(150), read('50'), read(undefined)]).toEqual([
      38, 0, 100, 0, 0,
    ]);
  });

  it('keeps its Transparency in a template and a tool’s last style, its picture never', () => {
    const image = newImageDrawing('i', centre, picture);
    image.style.transparency = 65;
    const kept = styleWithoutText(image.style);
    expect(kept.transparency).toBe(65);
    expect('image' in kept).toBe(false);
    // A style keeps its transparency when copied, its own.
    const copy = copyStyle(image.style);
    copy.transparency = 10;
    expect(image.style.transparency).toBe(65);
  });

  it('names a picture’s file by its SHA-256 in hex and its kind', () => {
    const hex = 'ab'.repeat(32);
    expect(
      [
        `${hex}.png`,
        `${hex}.jpg`,
        `${hex}.webp`,
        `${hex}.jpeg`,
        `${hex}.PNG`,
        hex,
        `${hex}x.png`,
      ].map(isImageFile),
    ).toEqual([true, true, true, false, false, false, false]);
    expect([`${hex}.png`, `${hex}.jpg`, `${hex}.webp`].map(imageContentType)).toEqual([
      'image/png',
      'image/jpeg',
      'image/webp',
    ]);
  });
});

describe('the Long position and the Short position (D9a)', () => {
  const box = (tool: DrawingTool) => {
    const [target, stop] = tool === 'long-position' ? [110, 95] : [95, 110];
    return [
      { time: 1000, price: 100 },
      { time: 4600, price: 100 },
      { time: 1000, price: target as number },
      { time: 1000, price: stop as number },
    ];
  };

  it('start the Forecasting and measurement tools’ menu, with TradingView’s names', () => {
    expect([...POSITION_TOOLS]).toEqual(['long-position', 'short-position']);
    const from = DRAWING_TOOLS.indexOf('sine-line');
    expect(DRAWING_TOOLS.slice(from + 1, from + 7)).toEqual([...FORECASTING_TOOLS]);
    expect(FORECASTING_TOOLS.slice(0, 2)).toEqual([...POSITION_TOOLS]);
    expect(POSITION_TOOLS.map((tool) => TOOL_NAMES[tool])).toEqual([
      'Long position',
      'Short position',
    ]);
    expect(DRAWING_TOOLS.filter(isPositionTool)).toEqual([...POSITION_TOOLS]);
    expect(DRAWING_TOOLS.filter(isForecastingTool)).toEqual([...FORECASTING_TOOLS]);
    expect(DRAWING_TOOLS.filter(isForecastGroupTool)).toEqual([
      ...FORECASTING_TOOLS,
      ...VOLUME_TOOLS,
      ...MEASURER_TOOLS,
    ]);
  });

  it('keep four points and take one click', () => {
    expect(POSITION_TOOLS.map((tool) => TOOL_POINTS[tool])).toEqual([4, 4]);
    expect(POSITION_TOOLS.map(toolClicks)).toEqual([1, 1]);
  });

  it('start as TradingView’s: grey 1 px lines, white 12 px text, prices on the axis', () => {
    for (const tool of POSITION_TOOLS) {
      const style = defaultDrawingStyle(tool);
      expect(style).toMatchObject({
        color: '#808080',
        width: 1,
        lineStyle: 'solid',
        showPriceLabels: true,
        alwaysShowStats: false,
        position: DEFAULT_POSITION,
      });
      expect(style.text).toMatchObject({ color: '#FFFFFF', size: 12 });
    }
  });

  it('have no Text tab, line style nor Coordinates, and no thickness on their toolbar', () => {
    for (const tool of POSITION_TOOLS) {
      expect(TOOL_OPTIONS[tool]).toMatchObject({
        lineName: 'Lines',
        text: false,
        typing: false,
        styledLine: false,
        coordinates: false,
        toolbarLine: false,
        toolbarFill: false,
        toolbarText: 'always',
        toolbarWidth: false,
        toolbarLineStyle: false,
      });
    }
  });

  it('read back as written, only with all four of their points', () => {
    for (const tool of POSITION_TOOLS) {
      const drawing = newDrawing('a', tool, box(tool));
      drawing.style.alwaysShowStats = true;
      Object.assign(drawing.style.position, {
        accountSize: 25_000,
        currency: 'EUR',
        lotSize: 0.1,
        risk: 150,
        riskMode: 'amount',
        leverage: 20,
        qtyPrecision: 4,
        profitColor: '#00FF0080',
        stopColor: '#FF0000',
        compact: true,
      });
      drawing.style.position.stats.tpPnl = true;
      drawing.style.position.stats.ratio = false;
      expect(parseDrawing(JSON.parse(JSON.stringify(drawing)))).toEqual(drawing);
      expect(parseDrawing({ ...drawing, points: box(tool).slice(0, 3) })).toBeNull();
      expect(parseDrawing({ ...drawing, points: [...box(tool), box(tool)[0]] })).toBeNull();
    }
  });

  it('read points that don’t make a box as the box at their entry', () => {
    const drawing = newDrawing('a', 'long-position', box('long-position'));
    const [entry, , , stop] = drawing.points;
    const points = [entry, { time: 1, price: 7 }, { time: 9, price: 80 }, stop];
    expect(parseDrawing({ ...drawing, points })?.points).toEqual([
      { time: 1000, price: 100 },
      { time: 1000, price: 100 },
      { time: 1000, price: 100 },
      { time: 1000, price: 95 },
    ]);
  });

  it('read a setting there isn’t, or none, as its default', () => {
    const odd = parseDrawingStyle(
      {
        position: {
          accountSize: -5,
          currency: 'XYZ',
          lotSize: 'x',
          risk: Number.NaN,
          riskMode: 'lots',
          leverage: 0,
          qtyPrecision: 3.6,
          profitColor: 'green',
          stats: { qty: 'no', ratio: false },
        },
      },
      'short-position',
    ).position;
    expect(odd).toEqual({
      ...DEFAULT_POSITION,
      accountSize: MIN_POSITION_NUMBER,
      leverage: MIN_POSITION_NUMBER,
      qtyPrecision: 4,
      stats: { ...DEFAULT_POSITION.stats, ratio: false },
    });
    // Files from before protocol 40 have none.
    expect(parseDrawingStyle({}, 'long-position').position).toEqual(DEFAULT_POSITION);
  });

  it('give each drawing settings of its own', () => {
    const style = defaultDrawingStyle('long-position');
    const copy = copyStyle(style);
    copy.position.accountSize = 5;
    copy.position.stats.qty = false;
    expect(style.position).toEqual(DEFAULT_POSITION);
    expect(DEFAULT_POSITION.stats.qty).toBe(true);
    expect(defaultDrawingStyle('long-position').position.stats).not.toBe(DEFAULT_POSITION.stats);
    expect(parseDrawingStyle({}, 'long-position').position.stats).not.toBe(DEFAULT_POSITION.stats);
  });

  it('take a color for several on their lines alone, their zones and text left', () => {
    const drawing = newDrawing('a', 'long-position', box('long-position'));
    const { style } = drawing;
    expect(recolorDrawing(drawing, '#FF0000').style).toEqual({ ...style, color: '#FF0000' });
  });
});

describe('the Position forecast, Bars pattern, Ghost feed and Sector (D9b)', () => {
  const FOUR = ['position-forecast', 'bars-pattern', 'ghost-feed', 'sector'] as const;
  const at = (time: number, price: number) => ({ time, price });
  const BARS: PatternBar[] = [
    [10, 14, 9, 12],
    [12, 13, 8, 9],
    [9, 11, 7, 10.5],
  ];
  const make = (tool: (typeof FOUR)[number]): Drawing => {
    if (tool === 'bars-pattern') return newPatternDrawing('a', BARS, [at(1, 20), at(3, 0)]);
    const points = [at(1000, 5), at(2000, 6), at(3000, 5.5)];
    return newDrawing('a', tool, tool === 'position-forecast' ? points.slice(0, 2) : points);
  };

  it('come after the positions, in the menu’s order, with TradingView’s names', () => {
    expect(FORECASTING_TOOLS.slice(2)).toEqual([...FOUR]);
    expect(FOUR.map((tool) => TOOL_NAMES[tool])).toEqual([
      'Position forecast',
      'Bars pattern',
      'Ghost feed',
      'Sector',
    ]);
    expect(FOUR.some(isPositionTool)).toBe(false);
    expect(PROTOCOL_VERSION).toBeGreaterThanOrEqual(41);
  });

  it('take two, two, any number of and three points, a click each', () => {
    expect(FOUR.map((tool) => TOOL_POINTS[tool])).toEqual([2, 2, 2, 3]);
    expect(FOUR.map(toolClicks)).toEqual([2, 2, 2, 3]);
    expect(FOUR.map((tool) => isClickTool(tool))).toEqual([false, false, true, false]);
    expect(pointsFit('ghost-feed', 1)).toBe(false);
    expect(pointsFit('ghost-feed', MAX_DRAWING_POINTS)).toBe(true);
    expect(pointsFit('sector', 2)).toBe(false);
  });

  it('start as TradingView’s', () => {
    const [forecast, pattern, ghost, sector] = FOUR.map(defaultDrawingStyle);
    expect(forecast).toMatchObject({ color: '#2962FF', width: 2, forecast: DEFAULT_FORECAST });
    expect(pattern).toMatchObject({ color: '#2962FF', pattern: DEFAULT_PATTERN });
    expect(ghost).toMatchObject({
      color: '#808080',
      width: 1,
      transparency: 50,
      ghost: DEFAULT_GHOST,
    });
    expect(sector).toMatchObject({ color: '#9C9C9C', width: 2, sector: DEFAULT_SECTOR });
  });

  it('have the tabs and toolbar buttons of TradingView’s', () => {
    const pick = FOUR.map((tool) => {
      const { coordinates, toolbarLine, toolbarWidth, colorOnly, text, fill } = TOOL_OPTIONS[tool];
      return [coordinates, toolbarLine, toolbarWidth, colorOnly, text, fill];
    });
    expect(pick).toEqual([
      [true, true, true, false, false, 'none'],
      [false, false, false, true, false, 'none'],
      [true, false, false, true, false, 'none'],
      [false, false, true, false, false, 'none'],
    ]);
    expect(TOOL_OPTIONS.sector.lineName).toBe('Border');
  });

  it('read back as written, with every setting', () => {
    for (const tool of FOUR) {
      const drawing = make(tool);
      const { style } = drawing;
      style.forecast.failureText = '#01020304';
      style.pattern = { mode: 'hl2', mirrored: true, flipped: true };
      Object.assign(style.ghost, { averageHL: 480, variance: 100, up: '#010203', wick: false });
      style.sector.to = '#0A0B0C0D';
      expect(parseDrawing(JSON.parse(JSON.stringify(drawing)))).toEqual(drawing);
    }
  });

  it('read a setting there isn’t, or none, as its default', () => {
    const odd = parseDrawingStyle(
      {
        forecast: { sourceText: 'white', targetText: 7 },
        pattern: { mode: 'bars', mirrored: 1 },
        ghost: { averageHL: -3, variance: 250.4, up: null, borders: 'yes' },
        sector: 'red',
      },
      'ghost-feed',
    );
    expect(odd.forecast).toEqual(DEFAULT_FORECAST);
    expect(odd.pattern).toEqual(DEFAULT_PATTERN);
    expect(odd.ghost).toEqual({ ...DEFAULT_GHOST, averageHL: 1, variance: 100 });
    expect(odd.sector).toEqual(DEFAULT_SECTOR);
    expect(parseDrawingStyle({}, 'sector')).toEqual(defaultDrawingStyle('sector'));
  });

  it('are no Bars pattern without its bars, two at least, of four prices each', () => {
    const drawing = make('bars-pattern');
    expect(drawing.bars).toEqual(BARS);
    const wrong = [
      null,
      [],
      [BARS[0]],
      [BARS[0], [1, 2, 3]],
      [BARS[0], [1, 2, 3, 'x']],
      [BARS[0], [1, 2, 3, Number.NaN]],
      Array.from({ length: MAX_PATTERN_BARS + 1 }, () => BARS[0]),
    ];
    for (const bars of wrong) expect(parseDrawing({ ...drawing, bars })).toBeNull();
    const most = Array.from({ length: MAX_PATTERN_BARS }, () => BARS[0]);
    expect(parseDrawing({ ...drawing, bars: most })?.bars).toHaveLength(MAX_PATTERN_BARS);
    // Another tool's are left out, as a Ghost feed's seed is.
    const line = { ...newDrawing('b', 'ray', [at(1, 1), at(2, 2)]), bars: BARS, seed: 5 };
    expect(parseDrawing(line)).toMatchObject({ bars: null, seed: null });
  });

  it('keep a Ghost feed’s seed, a wrong one made from its id', () => {
    const drawing = make('ghost-feed');
    expect(drawing.seed).toBe(ghostSeed('a'));
    expect(parseDrawing({ ...drawing, seed: 4_294_967_295 })?.seed).toBe(4_294_967_295);
    for (const seed of [null, -1, 1.5, 2 ** 32, '7', undefined]) {
      expect(parseDrawing({ ...drawing, seed })?.seed).toBe(ghostSeed('a'));
    }
    expect(make('sector').seed).toBeNull();
  });

  it('give each drawing settings of its own', () => {
    const style = defaultDrawingStyle('ghost-feed');
    const copy = copyStyle(style);
    copy.forecast.sourceText = '#000000';
    copy.pattern.mirrored = true;
    copy.ghost.averageHL = 7;
    copy.sector.from = '#000000';
    expect(style).toEqual(defaultDrawingStyle('ghost-feed'));
    expect(DEFAULT_GHOST.averageHL).toBe(20);
  });

  it('take a color for several on their lines alone, their other colors left', () => {
    for (const tool of FOUR) {
      const drawing = make(tool);
      const { style } = drawing;
      expect(recolorDrawing(drawing, '#FF0000').style).toEqual({ ...style, color: '#FF0000' });
    }
  });

  it('take a template’s style, a Bars pattern’s second point with it', () => {
    const drawing = make('bars-pattern');
    // Its first high at 20, its last low 7 under it.
    expect(drawing.points).toEqual([at(1, 20), at(3, 13)]);
    const style = defaultDrawingStyle('bars-pattern');
    style.pattern.mode = 'oc';
    expect(applyDrawingStyle(drawing, style).points).toEqual([at(1, 20), at(3, 20.5)]);
    expect(applyDrawingStyle(drawing, defaultDrawingStyle('bars-pattern'))).toBe(drawing);
    style.pattern.mode = 'hl';
    style.color = '#FF0000';
    expect(applyDrawingStyle(drawing, style).points).toEqual(drawing.points);
  });
});

describe('the Anchored VWAP and the volume profiles (D9c)', () => {
  const at = (time: number, price: number) => ({ time, price });
  const two = [at(1_700_000_000, 2.5), at(1_700_604_800, 2.7)];
  const placed = (tool: VolumeTool) => newDrawing('v1', tool, two.slice(0, TOOL_POINTS[tool]));

  it('come after the forecasting tools, in the menu’s order, with TradingView’s names', () => {
    const from = DRAWING_TOOLS.indexOf('sector');
    expect(DRAWING_TOOLS.slice(from + 1, from + 4)).toEqual([...VOLUME_TOOLS]);
    expect(VOLUME_TOOLS.map((tool) => TOOL_NAMES[tool])).toEqual([
      'Anchored VWAP',
      'Fixed range volume profile',
      'Anchored volume profile',
    ]);
    expect(VOLUME_TOOLS.map((tool) => TOOL_POINTS[tool])).toEqual([1, 2, 1]);
    expect(VOLUME_TOOLS.map(toolClicks)).toEqual([1, 2, 1]);
    expect(DRAWING_TOOLS.filter(isVolumeTool)).toEqual([...VOLUME_TOOLS]);
    expect(DRAWING_TOOLS.filter(isProfileTool)).toEqual(VOLUME_TOOLS.slice(1));
    expect(PROTOCOL_VERSION).toBe(42);
  });

  it('start as TradingView’s do on its dark theme', () => {
    const { color, width, lineStyle, vwap } = defaultDrawingStyle('anchored-vwap');
    expect([color, width, lineStyle]).toEqual(['#1E88E5', 1, 'solid']);
    expect(vwap?.source).toBe('hlc3');
    expect(vwap?.bands.map(({ on, multiplier, lower }) => [on, multiplier, lower.color])).toEqual([
      [true, 1, '#4CAF50'],
      [false, 2, '#808000'],
      [false, 3, '#00897B'],
    ]);
    const fixed = defaultDrawingStyle('fixed-range-profile').profile;
    expect(fixed).toMatchObject({
      layout: 'rows',
      rowSize: 24,
      volume: 'updown',
      valueArea: 70,
      extendRight: false,
      histogram: true,
      values: false,
      width: 30,
      placement: 'left',
      poc: { visible: true, color: '#DBDBDB', width: 2, lineStyle: 'solid' },
    });
    // Half see-through outside the value area, a quarter inside it, the box next to nothing.
    expect([fixed?.up, fixed?.areaDown, fixed?.box]).toEqual([
      '#26C6DA80',
      '#EC407ABF',
      '#26C6DA0D',
    ]);
    const others = [fixed?.vah, fixed?.val, fixed?.developingPoc, fixed?.developingArea];
    expect(others.map((line) => line?.visible)).toEqual([false, false, false, false]);
    // An Anchored one stands at the price scale; the rest is the same.
    expect(defaultDrawingStyle('anchored-profile').profile).toEqual({
      ...fixed,
      placement: 'right',
    });
  });

  it('keep their settings to themselves: every other tool has none, and stays as small', () => {
    for (const tool of DRAWING_TOOLS) {
      const { vwap, profile } = defaultDrawingStyle(tool);
      expect(vwap !== null, tool).toBe(tool === 'anchored-vwap');
      expect(profile !== null, tool).toBe(isProfileTool(tool));
    }
  });

  it('read back as written, with every setting', () => {
    for (const tool of VOLUME_TOOLS) {
      const drawing = placed(tool);
      expect(parseDrawing(JSON.parse(JSON.stringify(drawing)))).toEqual(drawing);
    }
    const drawing = placed('anchored-vwap');
    const vwap = drawing.style.vwap as VwapSettings;
    Object.assign(vwap, { source: 'hlcc4', mode: 'percent', priceLabel: false });
    Object.assign(vwap.bands[2] as object, { on: true, multiplier: 2.5 });
    (vwap.bands[2] as VwapSettings['bands'][number]).upper.lineStyle = 'dotted';
    expect(parseDrawing(JSON.parse(JSON.stringify(drawing)))).toEqual(drawing);
    const profile = placed('fixed-range-profile');
    Object.assign(profile.style.profile as object, {
      layout: 'ticks',
      rowSize: 1_000_000,
      volume: 'delta',
      valueArea: 100,
      extendRight: true,
      values: true,
      width: 75,
      placement: 'right',
      box: '#112233',
    });
    expect(parseDrawing(JSON.parse(JSON.stringify(profile)))).toEqual(profile);
  });

  it('take the default for a setting that’s wrong, and keep numbers within their limits', () => {
    const { vwap } = parseDrawingStyle(
      { vwap: { source: 'volume', bands: [{ multiplier: -3 }, 'no'], background: 1 } },
      'anchored-vwap',
    );
    expect(vwap).toEqual({
      ...DEFAULT_VWAP,
      bands: [{ ...DEFAULT_VWAP.bands[0], multiplier: 0 }, ...DEFAULT_VWAP.bands.slice(1)],
    });
    const { profile } = parseDrawingStyle(
      { profile: { rowSize: 0, valueArea: 140, width: -1, volume: 'sideways', poc: null } },
      'fixed-range-profile',
    );
    expect(profile).toEqual({ ...DEFAULT_PROFILE, rowSize: 1, valueArea: 100, width: 0 });
    expect(parseDrawingStyle({ vwap: {}, profile: {} }, 'trend-line')).toMatchObject({
      vwap: null,
      profile: null,
    });
  });

  it('copy without sharing a thing, as a template and a clone do', () => {
    const style = defaultDrawingStyle('anchored-vwap');
    const copy = copyStyle(style);
    const { background, bands } = copy.vwap as VwapSettings;
    background.on = false;
    (bands[0] as VwapSettings['bands'][number]).lower.width = 4;
    expect(style.vwap).toEqual(DEFAULT_VWAP);
    const other = defaultDrawingStyle('anchored-profile');
    (copyStyle(other).profile as ProfileSettings).poc.width = 4;
    expect(other.profile?.poc.width).toBe(2);
  });

  it('take the toolbar’s color on the VWAP’s own line alone', () => {
    const red = recolorDrawing(placed('anchored-vwap'), '#FF0000');
    expect(red.style.color).toBe('#FF0000');
    expect(red.style.vwap).toEqual(DEFAULT_VWAP);
  });
});

describe('the measurers: the Price range, the Date range and the Date and price range (D6a)', () => {
  const at = (time: number, price: number) => ({ time, price });
  const two = [at(1_700_000_000, 2.5), at(1_700_604_800, 2.7)];

  it('come after the volume-based tools, in the menu’s order, with TradingView’s names', () => {
    expect([...MEASURER_TOOLS]).toEqual(['price-range', 'date-range', 'date-price-range']);
    const from = DRAWING_TOOLS.indexOf('anchored-profile');
    expect(DRAWING_TOOLS.slice(from + 1, from + 4)).toEqual([...MEASURER_TOOLS]);
    expect(MEASURER_TOOLS.map((tool) => TOOL_NAMES[tool])).toEqual([
      'Price range',
      'Date range',
      'Date and price range',
    ]);
    expect(MEASURER_TOOLS.map((tool) => TOOL_POINTS[tool])).toEqual([2, 2, 2]);
    expect(DRAWING_TOOLS.filter(isMeasurerTool)).toEqual([...MEASURER_TOOLS]);
    expect(['trend-line', 'rectangle', 'measure', 7].some(isMeasurerTool)).toBe(false);
  });

  it('measure prices, time or both, with a background and centred text but no line style', () => {
    expect(MEASURER_TOOLS.map((tool) => TOOL_OPTIONS[tool].measures)).toEqual([
      'price',
      'time',
      'both',
    ]);
    for (const tool of MEASURER_TOOLS) {
      const options = TOOL_OPTIONS[tool];
      expect(options.fill).toBe('color');
      expect(options.textPlace).toBe('centre');
      expect(options.toolbarFill && options.toolbarLine).toBe(true);
      expect(options.toolbarText).toBe('always');
      expect(options.styledLine).toBe(false);
      expect(options.stats || options.extend || options.typing).toBe(false);
    }
    expect(TOOL_OPTIONS['trend-line'].measures).toBeNull();
  });

  it('start as TradingView’s: 2 px blue lines, the box blue at 15%, each tool’s own stats', () => {
    const price = defaultDrawingStyle('price-range');
    expect([price.color, price.width, price.lineStyle]).toEqual([DRAWING_BLUE, 2, 'solid']);
    expect(price.fill).toEqual({ on: true, color: '#2962FF26' });
    expect(price.label).toMatchObject({ color: '#FFFFFF', size: 12, background: '#2E2E2E' });
    expect(price.label.filled).toBe(true);
    expect(price.text).toMatchObject({ color: DRAWING_BLUE, size: 12, bold: false, italic: false });
    expect(price.alwaysShowStats).toBe(true);
    expect(price.border).toEqual({
      visible: false,
      color: DRAWING_BLUE,
      width: 1,
      lineStyle: 'solid',
    });
    const shown = (tool: (typeof MEASURER_TOOLS)[number]) =>
      Object.entries(defaultDrawingStyle(tool).stats)
        .filter(([, on]) => on)
        .map(([name]) => name);
    expect(shown('price-range')).toEqual(['priceRange', 'percentChange', 'pips']);
    expect(shown('date-range')).toEqual(['barsRange', 'dateTimeRange', 'volume']);
    expect(shown('date-price-range')).toEqual([
      'priceRange',
      'percentChange',
      'pips',
      'barsRange',
      'dateTimeRange',
      'volume',
    ]);
    const extend = defaultDrawingStyle('date-range');
    expect([extend.extendLeft, extend.extendRight, extend.extendTop, extend.extendBottom]).toEqual([
      false,
      false,
      false,
      false,
    ]);
  });

  it('leave every other tool’s volume, extends, border and label switch as they were', () => {
    const line = defaultDrawingStyle('info-line');
    expect(line.stats.volume).toBe(false);
    expect(line.stats.distance).toBe(true);
    expect([line.extendTop, line.extendBottom, line.border.visible]).toEqual([false, false, false]);
    expect(defaultDrawingStyle('price-note').label.filled).toBe(true);
  });

  it('read back as written: extends, border, the label switch and the volume', () => {
    const range = newDrawing('m1', 'date-range', two);
    range.style.extendTop = true;
    range.style.extendBottom = true;
    range.style.stats.volume = false;
    range.style.label.filled = false;
    range.style.label.color = '#FFEB3B80';
    range.style.text.value = 'Halving';
    const both = newDrawing('m2', 'date-price-range', two);
    both.style.border = { visible: true, color: '#F23645', width: 3, lineStyle: 'dashed' };
    for (const drawing of [range, both]) {
      expect(parseDrawing(JSON.parse(JSON.stringify(drawing)))).toEqual(drawing);
    }
  });

  it('read an older file’s style (before protocol 30) with the new fields’ defaults', () => {
    const style = JSON.parse(JSON.stringify(defaultDrawingStyle('info-line')));
    delete style.extendTop;
    delete style.extendBottom;
    delete style.border;
    delete style.label.filled;
    delete style.stats.volume;
    const read = parseDrawingStyle(style, 'info-line');
    expect([read.extendTop, read.extendBottom, read.stats.volume]).toEqual([false, false, false]);
    expect(read.border.visible).toBe(false);
    expect(read.label.filled).toBe(true);
    expect(read).toEqual(defaultDrawingStyle('info-line'));
  });

  it('keep each part a style of its own when copied', () => {
    const style = defaultDrawingStyle('date-price-range');
    const copy = copyStyle(style);
    copy.border.width = 4;
    copy.stats.volume = false;
    expect(style.border.width).toBe(1);
    expect(style.stats.volume).toBe(true);
  });

  it('take a new line color on their lines alone, their background its own (its toolbar’s bucket)', () => {
    const range = newDrawing('m3', 'price-range', two);
    const red = recolorDrawing(range, '#F23645');
    expect(red.style.color).toBe('#F23645');
    expect(red.style.fill).toEqual({ on: true, color: '#2962FF26' });
  });
});

describe('the Fib retracement, the Trend-based fib extension and the Fib channel (D7a)', () => {
  const at = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ time: 1000 + i * 60, price: 10 + i }));

  it('come after the lines, channels and pitchforks, with the names TradingView’s menu has', () => {
    expect([...FIB_PRICE_TOOLS]).toEqual([
      'fib-retracement',
      'trend-based-fib-extension',
      'fib-channel',
    ]);
    expect(FIB_TOOLS.slice(0, 3)).toEqual([...FIB_PRICE_TOOLS]);
    const first = DRAWING_TOOLS.indexOf('fib-retracement');
    expect(DRAWING_TOOLS[first - 1]).toBe('inside-pitchfork');
    expect(DRAWING_TOOLS[first + FIB_TOOLS.length]).toBe('gann-box');
    expect(FIB_PRICE_TOOLS.map((tool) => TOOL_NAMES[tool])).toEqual([
      'Fib retracement',
      'Trend-based fib extension',
      'Fib channel',
    ]);
    expect(DRAWING_TOOLS.filter(isFibTool)).toEqual([...FIB_TOOLS]);
    expect(DRAWING_TOOLS.filter(isFibPriceTool)).toEqual([...FIB_PRICE_TOOLS]);
    expect(FIB_PRICE_TOOLS.map((tool) => TOOL_POINTS[tool])).toEqual([2, 3, 3]);
  });

  it('start with TradingView’s 24 levels, eleven of them on, in its dialog’s order', () => {
    expect(FIB_LEVELS.map((level) => level.coeff).join(' ')).toBe(
      '0 0.236 0.382 0.5 0.618 0.786 1 1.618 2.618 3.618 4.236 ' +
        '1.272 1.414 2.272 2.414 2 3 3.272 3.414 4 4.272 4.414 4.618 4.764',
    );
    expect(FIB_LEVELS.map((level) => level.visible)).toEqual(
      Array.from({ length: 24 }, (_, i) => i < 11),
    );
    expect(FIB_LEVELS.slice(0, 11).map((level) => level.color)).toEqual([
      '#808080',
      '#F23645',
      '#FF9800',
      '#4CAF50',
      '#089981',
      '#00BCD4',
      '#808080',
      '#2962FF',
      '#F23645',
      '#9C27B0',
      '#E91E63',
    ]);
    for (const tool of FIB_PRICE_TOOLS) {
      const { levels } = defaultDrawingStyle(tool);
      expect(levels).toEqual(FIB_LEVELS);
      expect(levels.every((l) => l.width === 2 && l.lineStyle === 'solid' && l.text === '')).toBe(
        true,
      );
    }
  });

  it('start as the Charting Library’s: a grey dashed trend line, bands at 20%, labels at the left', () => {
    for (const tool of FIB_PRICE_TOOLS) {
      const style = defaultDrawingStyle(tool);
      expect(style).toMatchObject({
        color: '#808080',
        width: 2,
        lineStyle: 'dashed',
        lineVisible: true,
        extendLeft: false,
        extendRight: false,
        fill: { on: true, color: '#00000033' },
      });
      expect(style.fib).toEqual({
        reverse: false,
        showPrices: true,
        showLevels: true,
        percents: false,
        labelH: 'left',
        labelV: 'middle',
        showText: true,
        textH: 'center',
        textV: 'middle',
        size: 12,
        logScale: false,
        fullCircles: false,
        counterclockwise: false,
      });
    }
  });

  it('offer what each dialog and toolbar has: no Trend line, Reverse or Text for a channel', () => {
    for (const tool of ['fib-retracement', 'trend-based-fib-extension'] as const) {
      expect(TOOL_OPTIONS[tool]).toMatchObject({
        text: false,
        levels: true,
        fill: 'opacity',
        extendMenu: true,
        hideLine: true,
        reverse: true,
        levelText: true,
        typing: true,
        coordinates: true,
        // "— 2px" on the floating toolbar, no Line style.
        toolbarWidth: true,
        toolbarLineStyle: false,
      });
    }
    expect(TOOL_OPTIONS['fib-channel']).toMatchObject({
      text: false,
      levels: true,
      fill: 'opacity',
      extendMenu: true,
      hideLine: false,
      reverse: false,
      levelText: false,
      typing: false,
      coordinates: true,
      toolbarWidth: false,
      toolbarLineStyle: false,
    });
  });

  it('leave every other tool’s toolbar lines, levels’ texts and settings as they were', () => {
    // A position's toolbar has neither, in TradingView's video of August 2026 (D9a), nor a Bars
    // pattern's and a Ghost feed's (its images of 2025 and a video's still); a Sector's has the
    // thickness (videos' stills), and a Position forecast's (provisional §11; D9b). A volume
    // profile's neither, and an Anchored VWAP's the thickness (D9c).
    const bare = (tool: DrawingTool) =>
      isPositionTool(tool) ||
      tool === 'bars-pattern' ||
      tool === 'ghost-feed' ||
      isProfileTool(tool);
    for (const tool of DRAWING_TOOLS.filter((each) => !isFibOrGannTool(each))) {
      expect(TOOL_OPTIONS[tool]).toMatchObject({
        reverse: false,
        levelText: false,
        toolbarWidth: !bare(tool),
        // Cyclic lines' has none, in a video's still of December 2025 (D8c).
        toolbarLineStyle:
          tool !== 'cyclic-lines' && !isForecastingTool(tool) && !isVolumeTool(tool),
      });
      expect(defaultDrawingStyle(tool).levels.every((level) => level.text === '')).toBe(true);
    }
  });

  it('read back as written: levels with their texts, and every setting', () => {
    const drawing = newDrawing('a', 'fib-retracement', at(2), null);
    drawing.style.levels[4] = {
      coeff: 0.65,
      visible: false,
      color: '#11223380',
      width: 4,
      lineStyle: 'dotted',
      text: 'golden pocket',
    };
    drawing.style.fib = {
      reverse: true,
      showPrices: false,
      showLevels: false,
      percents: true,
      labelH: 'right',
      labelV: 'bottom',
      showText: false,
      textH: 'left',
      textV: 'top',
      size: 20,
      logScale: true,
      fullCircles: true,
      counterclockwise: true,
    };
    expect(parseDrawing(JSON.parse(JSON.stringify(drawing)))).toEqual(drawing);
  });

  it('read a setting that’s missing or wrong as its default, a level’s text as one line of 50', () => {
    const style = parseDrawingStyle(
      {
        fib: { reverse: 'yes', labelH: 'middle', labelV: 'left', size: 900, percents: true },
        levels: [{ text: `one\r\ntwo\n${'x'.repeat(80)}` }, { text: 7 }],
      },
      'fib-retracement',
    );
    expect(style.fib).toEqual({
      ...defaultDrawingStyle('fib-retracement').fib,
      percents: true,
      size: 100,
    });
    expect(style.levels[0]?.text).toBe(`one two ${'x'.repeat(42)}`);
    expect(style.levels[1]?.text).toBe('');
    expect(style.levels).toHaveLength(24);
    expect(levelText('a b  c ')).toBe('a b  c ');
    expect(levelText('y'.repeat(51))).toHaveLength(MAX_LEVEL_TEXT);
  });

  it('read an older file’s levels (before protocol 31) without a text', () => {
    const stored = JSON.parse(JSON.stringify(newDrawing('a', 'pitchfork', at(3), null))) as {
      style: { levels: { text?: string }[]; fib?: unknown };
    };
    for (const level of stored.style.levels) delete level.text;
    delete stored.style.fib;
    expect(parseDrawing(stored)).toEqual(newDrawing('a', 'pitchfork', at(3), null));
  });

  it('keep their settings and levels their own when copied', () => {
    const style = defaultDrawingStyle('fib-channel');
    const copy = copyStyle(style);
    copy.fib.size = 20;
    (copy.levels[0] as DrawingLevel).text = 'mine';
    expect(style.fib.size).toBe(12);
    expect(style.levels[0]?.text).toBe('');
    expect(defaultDrawingStyle('fib-channel').fib.size).toBe(12);
  });

  it('take one color on their trend line and every level, the bands’ opacity kept', () => {
    const drawing = newDrawing('a', 'fib-retracement', at(2), null);
    const red = recolorDrawing(drawing, '#F23645');
    expect(red.style.color).toBe('#F23645');
    expect(new Set(red.style.levels.map((level) => level.color))).toEqual(new Set(['#F23645']));
    expect(red.style.fill).toEqual({ on: true, color: '#00000033' });
  });

  it('take one thickness on their trend line and every level; a pitchfork’s its median alone', () => {
    const fib = withLineWidth(defaultDrawingStyle('fib-retracement'), 'fib-retracement', 4);
    expect(fib.width).toBe(4);
    expect(new Set(fib.levels.map((level) => level.width))).toEqual(new Set([4]));
    const fork = withLineWidth(defaultDrawingStyle('pitchfork'), 'pitchfork', 4);
    expect(fork.width).toBe(4);
    expect(new Set(fork.levels.map((level) => level.width))).toEqual(new Set([2]));
    // The style given is left as it was.
    expect(defaultDrawingStyle('fib-retracement').levels[0]?.width).toBe(2);
  });
});

describe('the Fib time zone, speed resistance fan, Trend-based fib time and Pitchfan (D7c)', () => {
  const at = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ time: 1000 + i * 60, price: 10 + i }));
  const D7C = [
    'fib-time-zone',
    'fib-speed-resistance-fan',
    'trend-based-fib-time',
    'pitchfan',
  ] as const;
  /** A tool's levels as "coefficient color", an off one's in brackets. */
  const shown = (levels: readonly DrawingLevel[]) =>
    levels
      .map(({ coeff, color, visible }) => (visible ? `${coeff} ${color}` : `(${coeff} ${color})`))
      .join(' ');

  it('come after the Fib channel, in the order and with the names TradingView’s menu has', () => {
    expect(FIB_TOOLS.slice(3).filter((tool) => !isFibRoundTool(tool))).toEqual([...D7C]);
    expect(D7C.map((tool) => TOOL_NAMES[tool])).toEqual([
      'Fib time zone',
      'Fib speed resistance fan',
      'Trend-based fib time',
      'Pitchfan',
    ]);
    expect(D7C.map((tool) => TOOL_POINTS[tool])).toEqual([2, 2, 3, 3]);
    expect(D7C.map((tool) => toolClicks(tool))).toEqual([2, 2, 3, 3]);
    expect(D7C.every(isFibTool)).toBe(true);
    expect(D7C.some(isFibPriceTool)).toBe(false);
    expect(DRAWING_TOOLS.filter(isFibTimeTool)).toEqual([...FIB_TIME_TOOLS]);
    expect([...FIB_TIME_TOOLS]).toEqual(['fib-time-zone', 'trend-based-fib-time']);
  });

  it('start with TradingView’s levels and colors, each solid and 2 px', () => {
    expect(shown(FIB_TIME_ZONE_LEVELS)).toBe(
      '0 #808080 1 #2962FF 2 #2962FF 3 #2962FF 5 #2962FF 8 #2962FF 13 #2962FF 21 #2962FF ' +
        '34 #2962FF 55 #2962FF 89 #2962FF',
    );
    expect(shown(TREND_FIB_TIME_LEVELS)).toBe(
      '0 #808080 0.382 #F23645 (0.5 #81C784) 0.618 #4CAF50 1 #089981 1.382 #00BCD4 ' +
        '1.618 #808080 2 #2962FF 2.382 #E91E63 2.618 #9C27B0 3 #673AB7',
    );
    expect(shown(FIB_FAN_LEVELS)).toBe(
      '0 #808080 0.25 #FF9800 0.382 #00BCD4 0.5 #4CAF50 0.618 #089981 0.75 #2962FF 1 #808080',
    );
    expect(shown(PITCHFAN_LEVELS)).toBe(
      '(0.25 #FFB74D) (0.382 #81C784) 0.5 #00BCD4 (0.618 #089981) (0.75 #00BCD4) 1 #2962FF ' +
        '(1.5 #9C27B0) (1.75 #E91E63) (2 #F77C80)',
    );
    // A pitchfork's but for 0.5, which is teal there.
    expect(
      PITCHFAN_LEVELS.filter((level, i) => level.color !== PITCHFORK_LEVELS[i]?.color).map(
        (level) => level.coeff,
      ),
    ).toEqual([0.5]);
    const own = {
      'fib-time-zone': FIB_TIME_ZONE_LEVELS,
      'fib-speed-resistance-fan': FIB_FAN_LEVELS,
      'trend-based-fib-time': TREND_FIB_TIME_LEVELS,
      pitchfan: PITCHFAN_LEVELS,
    };
    for (const tool of D7C) {
      const { levels, timeLevels } = defaultDrawingStyle(tool);
      expect(levels).toEqual(own[tool]);
      expect(levels.every((l) => l.width === 2 && l.lineStyle === 'solid' && l.text === '')).toBe(
        true,
      );
      expect(timeLevels).toEqual(tool === 'fib-speed-resistance-fan' ? FIB_FAN_LEVELS : []);
    }
  });

  it('start as the Charting Library’s: each one’s main line, background, labels and grid', () => {
    const look = (tool: DrawingTool) => {
      const { color, width, lineStyle, lineVisible, fill } = defaultDrawingStyle(tool);
      return [color, width, lineStyle, lineVisible, fill.on, fill.color];
    };
    expect(look('fib-time-zone')).toEqual(['#808080', 1, 'dashed', true, false, '#00000033']);
    expect(look('trend-based-fib-time')).toEqual(['#808080', 2, 'dashed', true, true, '#00000033']);
    // The fan's width and style are its rays', its color unused.
    expect(look('fib-speed-resistance-fan').slice(1)).toEqual([
      2,
      'solid',
      true,
      true,
      '#00000033',
    ]);
    expect(look('pitchfan')).toEqual(['#F23645', 2, 'solid', true, true, '#00000033']);
    for (const tool of FIB_TIME_TOOLS) {
      expect(defaultDrawingStyle(tool).fib).toMatchObject({
        showLevels: true,
        labelH: 'right',
        labelV: 'bottom',
      });
    }
    const fan = defaultDrawingStyle('fib-speed-resistance-fan');
    expect(fan.labelSides).toEqual({ left: true, right: true, top: true, bottom: true });
    // rgba(21, 56, 153, 0.8).
    expect(fan.grid).toEqual({ visible: true, color: '#153899CC', width: 1, lineStyle: 'solid' });
    expect(fan.fib.reverse).toBe(false);
    expect(defaultDrawingStyle('trend-line').grid.visible).toBe(false);
  });

  it('offer what each dialog and toolbar has', () => {
    const shared = {
      text: false,
      typing: false,
      levels: true,
      levelText: false,
      fill: 'opacity',
      extendMenu: false,
      extendLines: false,
      coordinates: true,
      toolbarWidth: true,
      toolbarText: 'none',
      toolbarFill: false,
    };
    const own: Record<(typeof D7C)[number], object> = {
      // No row for the line between its points; "— 2px" and the Line style.
      'fib-time-zone': { hideLine: false, reverse: false, toolbarLineStyle: true },
      'fib-speed-resistance-fan': { hideLine: false, reverse: true, toolbarLineStyle: true },
      'trend-based-fib-time': { hideLine: true, reverse: false, toolbarLineStyle: false },
      pitchfan: { hideLine: true, reverse: false, toolbarLineStyle: false },
    };
    for (const tool of D7C) expect(TOOL_OPTIONS[tool]).toMatchObject({ ...shared, ...own[tool] });
  });

  it('read back as written: the fan’s two lists of levels, its sides, its grid', () => {
    const fan = newDrawing('a', 'fib-speed-resistance-fan', at(2), null);
    fan.style.timeLevels[2] = {
      coeff: 0.4,
      visible: false,
      color: '#11223380',
      width: 4,
      lineStyle: 'dotted',
      text: '',
    };
    fan.style.labelSides = { left: false, right: true, top: false, bottom: true };
    fan.style.grid = { visible: false, color: '#FF000080', width: 3, lineStyle: 'dashed' };
    fan.style.fib.reverse = true;
    expect(parseDrawing(JSON.parse(JSON.stringify(fan)))).toEqual(fan);
    for (const tool of D7C) {
      const drawing = newDrawing('b', tool, at(TOOL_POINTS[tool]), null);
      expect(parseDrawing(JSON.parse(JSON.stringify(drawing)))).toEqual(drawing);
      expect(parseDrawing({ ...drawing, points: drawing.points.slice(1) })).toBeNull();
    }
  });

  it('read what’s missing or wrong as the defaults, and an older file’s drawings as they were', () => {
    const style = parseDrawingStyle(
      { timeLevels: [{ coeff: 5 }], labelSides: { left: 'no', top: false }, grid: 7 },
      'fib-speed-resistance-fan',
    );
    const base = defaultDrawingStyle('fib-speed-resistance-fan');
    expect(style.timeLevels.map((level) => level.coeff)).toEqual([
      5, 0.25, 0.382, 0.5, 0.618, 0.75, 1,
    ]);
    expect(style.labelSides).toEqual({ left: true, right: true, top: false, bottom: true });
    expect(style.grid).toEqual(base.grid);
    // Before protocol 32: no such fields. Another tool given time levels keeps none.
    const stored = JSON.parse(JSON.stringify(newDrawing('a', 'fib-channel', at(3), null)));
    for (const field of ['timeLevels', 'labelSides', 'grid']) delete stored.style[field];
    expect(parseDrawing(stored)).toEqual(newDrawing('a', 'fib-channel', at(3), null));
    expect(parseDrawingStyle({ timeLevels: base.timeLevels }, 'fib-channel').timeLevels).toEqual(
      [],
    );
  });

  it('take a time zone’s next Fibonacci numbers: a coefficient up to 1,000 either way', () => {
    expect(MAX_LEVEL_COEFF).toBe(1000);
    const { levels } = parseDrawingStyle(
      { levels: [{ coeff: 987 }, { coeff: 5000 }, { coeff: -5000 }] },
      'fib-time-zone',
    );
    expect(levels.slice(0, 3).map((level) => level.coeff)).toEqual([987, 1000, -1000]);
  });

  it('keep the fan’s time levels, sides and grid their own when copied', () => {
    const style = defaultDrawingStyle('fib-speed-resistance-fan');
    const before = JSON.parse(JSON.stringify(style));
    // Its two lists begin alike, each its own.
    expect(style.timeLevels[0]).not.toBe(style.levels[0]);
    const copy = copyStyle(style);
    (copy.timeLevels[0] as DrawingLevel).visible = false;
    copy.labelSides.left = false;
    copy.grid.width = 4;
    expect(style).toEqual(before);
    expect(defaultDrawingStyle('fib-speed-resistance-fan')).toEqual(before);
  });

  it('take one color on every line and level, a fan’s grid keeping its own', () => {
    for (const tool of D7C) {
      const { style } = recolorDrawing(
        newDrawing('a', tool, at(TOOL_POINTS[tool]), null),
        '#123456',
      );
      const levels = [...style.levels, ...style.timeLevels];
      expect(new Set(levels.map((level) => level.color))).toEqual(new Set(['#123456']));
      expect(style.color).toBe('#123456');
      expect(style.grid.color).toBe('#153899CC');
      expect(style.fill.color).toBe('#00000033');
    }
  });

  it('take the toolbar’s thickness and style on a time zone’s levels, the line between its points left', () => {
    const zone = withLineStyle(
      withLineWidth(defaultDrawingStyle('fib-time-zone'), 'fib-time-zone', 4),
      'fib-time-zone',
      'dotted',
    );
    expect([zone.width, zone.lineStyle]).toEqual([1, 'dashed']);
    expect(zone.levels.every((l) => l.width === 4 && l.lineStyle === 'dotted')).toBe(true);
    // A fan's rays are drawn in its own width and style; a pitchfan's and a trend-based time's
    // thickness is their main line's and every level's.
    const fan = withLineStyle(
      withLineWidth(defaultDrawingStyle('fib-speed-resistance-fan'), 'fib-speed-resistance-fan', 3),
      'fib-speed-resistance-fan',
      'dashed',
    );
    expect([fan.width, fan.lineStyle]).toEqual([3, 'dashed']);
    for (const tool of ['trend-based-fib-time', 'pitchfan'] as const) {
      const style = withLineWidth(defaultDrawingStyle(tool), tool, 1);
      expect([style.width, ...style.levels.map((level) => level.width)]).toEqual(
        Array.from({ length: style.levels.length + 1 }, () => 1),
      );
    }
    const line = withLineStyle(defaultDrawingStyle('trend-line'), 'trend-line', 'dotted');
    expect(line.lineStyle).toBe('dotted');
    // The style given is left as it was.
    expect(defaultDrawingStyle('fib-time-zone').levels[0]).toMatchObject({
      width: 2,
      lineStyle: 'solid',
    });
  });
});

describe('the Fib circles, spiral, speed resistance arcs and wedge (D7d)', () => {
  const at = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ time: 1000 + i * 60, price: 10 + i }));
  /** A tool's levels as "coefficient color", an off one's in brackets. */
  const shown = (levels: readonly DrawingLevel[]) =>
    levels
      .map(({ coeff, color, visible }) => (visible ? `${coeff} ${color}` : `(${coeff} ${color})`))
      .join(' ');

  it('come between the Trend-based fib time and the Pitchfan, as in TradingView’s menu', () => {
    expect([...FIB_TOOLS]).toEqual([
      ...FIB_TOOLS.slice(0, 5),
      'trend-based-fib-time',
      ...FIB_ROUND_TOOLS,
      'pitchfan',
    ]);
    expect(FIB_TOOLS).toHaveLength(11);
    expect(FIB_ROUND_TOOLS.map((tool) => TOOL_NAMES[tool])).toEqual([
      'Fib circles',
      'Fib spiral',
      'Fib speed resistance arcs',
      'Fib wedge',
    ]);
    expect(FIB_ROUND_TOOLS.map((tool) => TOOL_POINTS[tool])).toEqual([2, 2, 2, 3]);
    expect(FIB_ROUND_TOOLS.map((tool) => toolClicks(tool))).toEqual([2, 2, 2, 3]);
    expect(FIB_ROUND_TOOLS.every(isFibTool)).toBe(true);
    expect(DRAWING_TOOLS.filter(isFibRoundTool)).toEqual([...FIB_ROUND_TOOLS]);
    expect(FIB_ROUND_TOOLS.some((tool) => isFibPriceTool(tool) || isFibTimeTool(tool))).toBe(false);
  });

  it('start with TradingView’s levels and colors, each solid and 2 px', () => {
    expect(shown(FIB_RING_LEVELS)).toBe(
      '0.236 #F23645 0.382 #FF9800 0.5 #089981 0.618 #4CAF50 0.786 #00BCD4 1 #808080 ' +
        '1.618 #2962FF 2.618 #E91E63 3.618 #2962FF 4.236 #E91E63 4.618 #F23645',
    );
    expect(shown(FIB_WEDGE_LEVELS)).toBe(
      '0.236 #F23645 0.382 #FF9800 0.5 #4CAF50 0.618 #089981 0.786 #00BCD4 1 #808080 ' +
        '(1.618 #2962FF) (2.618 #F23645) (3.618 #673AB7) (4.236 #E91E63) (4.618 #E91E63)',
    );
    const own = {
      'fib-circles': FIB_RING_LEVELS,
      'fib-spiral': [],
      'fib-speed-resistance-arcs': FIB_RING_LEVELS,
      'fib-wedge': FIB_WEDGE_LEVELS,
    };
    for (const tool of FIB_ROUND_TOOLS) {
      const { levels, timeLevels } = defaultDrawingStyle(tool);
      expect(levels).toEqual(own[tool]);
      expect(levels.every((l) => l.width === 2 && l.lineStyle === 'solid' && l.text === '')).toBe(
        true,
      );
      expect(timeLevels).toEqual([]);
    }
    // Each drawing's its own, nothing shared with the list.
    (defaultDrawingStyle('fib-circles').levels[0] as DrawingLevel).visible = false;
    expect(FIB_RING_LEVELS[0]?.visible).toBe(true);
  });

  it('start as TradingView’s: dashed trend line, solid sides, a 2 px cyan spiral, bands at 20%', () => {
    const look = (tool: DrawingTool) => {
      const { color, width, lineStyle, lineVisible, fill } = defaultDrawingStyle(tool);
      return [color, width, lineStyle, lineVisible, fill.on, fill.color];
    };
    expect(look('fib-circles')).toEqual(['#808080', 2, 'dashed', true, true, '#00000033']);
    expect(look('fib-speed-resistance-arcs')).toEqual(look('fib-circles'));
    expect(look('fib-wedge')).toEqual(['#808080', 2, 'solid', true, true, '#00000033']);
    expect(look('fib-spiral').slice(0, 5)).toEqual(['#00BCD4', 2, 'solid', true, false]);
    for (const tool of FIB_ROUND_TOOLS) {
      expect(defaultDrawingStyle(tool).fib).toMatchObject({
        showLevels: true,
        percents: false,
        fullCircles: false,
        counterclockwise: false,
      });
    }
  });

  it('offer what each dialog and toolbar has', () => {
    const rings = {
      text: false,
      typing: false,
      levelText: false,
      reverse: false,
      extendMenu: false,
      levels: true,
      fill: 'opacity',
      hideLine: true,
      coordinates: true,
      // "— 2px" on the floating toolbar, no Line style.
      toolbarWidth: true,
      toolbarLineStyle: false,
      toolbarText: 'none',
      toolbarFill: false,
    };
    expect(TOOL_OPTIONS['fib-circles']).toMatchObject(rings);
    expect(TOOL_OPTIONS['fib-speed-resistance-arcs']).toMatchObject(rings);
    // Its dialog has Style and Visibility alone.
    expect(TOOL_OPTIONS['fib-wedge']).toMatchObject({ ...rings, coordinates: false });
    expect(TOOL_OPTIONS['fib-spiral']).toMatchObject({
      ...rings,
      levels: false,
      fill: 'none',
      hideLine: false,
      styledLine: true,
    });
  });

  it('read back as written, the arcs’ Full circles and the spiral’s Counterclockwise with them', () => {
    for (const tool of FIB_ROUND_TOOLS) {
      const drawing = newDrawing('a', tool, at(TOOL_POINTS[tool]), null);
      drawing.style.fib.fullCircles = true;
      drawing.style.fib.counterclockwise = true;
      expect(parseDrawing(JSON.parse(JSON.stringify(drawing)))).toEqual(drawing);
      expect(parseDrawing({ ...drawing, points: drawing.points.slice(1) })).toBeNull();
    }
  });

  it('read an older file’s Fib settings (before protocol 34) with both off, a wrong one too', () => {
    const drawing = newDrawing('a', 'pitchfan', at(3), null);
    const stored = JSON.parse(JSON.stringify(drawing));
    delete stored.style.fib.fullCircles;
    delete stored.style.fib.counterclockwise;
    expect(parseDrawing(stored)).toEqual(drawing);
    const { fib } = parseDrawingStyle(
      { fib: { fullCircles: 'yes', counterclockwise: 1 } },
      'fib-spiral',
    );
    expect([fib.fullCircles, fib.counterclockwise]).toEqual([false, false]);
  });

  it('take one color and one thickness on their line and every level, the bands’ opacity kept', () => {
    for (const tool of FIB_ROUND_TOOLS) {
      const drawing = newDrawing('a', tool, at(TOOL_POINTS[tool]), null);
      const { style } = recolorDrawing(drawing, '#123456');
      expect([style.color, ...style.levels.map((level) => level.color)]).toEqual(
        Array.from({ length: style.levels.length + 1 }, () => '#123456'),
      );
      expect(style.fill).toEqual(drawing.style.fill);
      const thick = withLineWidth(drawing.style, tool, 4);
      expect([thick.width, ...thick.levels.map((level) => level.width)]).toEqual(
        Array.from({ length: thick.levels.length + 1 }, () => 4),
      );
    }
  });
});

describe('the Gann box, square, square fixed and fan (D7e)', () => {
  const at = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ time: 1000 + i * 60, price: 10 + i }));

  it('are after the Fib tools in TradingView’s menu order, with its names', () => {
    expect([...GANN_TOOLS]).toEqual(['gann-box', 'gann-square-fixed', 'gann-square', 'gann-fan']);
    const from = DRAWING_TOOLS.indexOf('pitchfan');
    expect(DRAWING_TOOLS.slice(from + 1, from + 5)).toEqual([...GANN_TOOLS]);
    expect(GANN_TOOLS.map((tool) => TOOL_NAMES[tool])).toEqual([
      'Gann box',
      'Gann square fixed',
      'Gann square',
      'Gann fan',
    ]);
    expect(GANN_TOOLS.map((tool) => [TOOL_POINTS[tool], toolClicks(tool)])).toEqual(
      GANN_TOOLS.map(() => [2, 2]),
    );
    expect(DRAWING_TOOLS.filter(isGannTool)).toEqual([...GANN_TOOLS]);
    expect(DRAWING_TOOLS.filter(isGannSquareTool)).toEqual(['gann-square-fixed', 'gann-square']);
    expect(DRAWING_TOOLS.filter(isFibOrGannTool)).toEqual([...FIB_TOOLS, ...GANN_TOOLS]);
    expect(GANN_TOOLS.some(isFibTool)).toBe(false);
  });

  it('start with TradingView’s levels, fans and arcs, every one solid and 2 px', () => {
    const rows = (levels: readonly DrawingLevel[]) =>
      levels.map(({ coeff, color }) => `${coeff} ${color}`).join(' ');
    expect(rows(GANN_BOX_LEVELS)).toBe(
      '0 #808080 0.25 #FF9800 0.382 #00BCD4 0.5 #4CAF50 0.618 #089981 0.75 #2962FF 1 #808080',
    );
    expect(rows(GANN_SQUARE_LEVELS)).toBe(
      '0 #808080 1 #FF9800 2 #00BCD4 3 #4CAF50 4 #089981 5 #808080',
    );
    expect(GANN_FAN_LEVELS.map(({ color }, i) => `${levelName('gann-fan', i)} ${color}`)).toEqual([
      '1/8 #FF9800',
      '1/4 #089981',
      '1/3 #4CAF50',
      '1/2 #089981',
      '1/1 #00BCD4',
      '2/1 #2962FF',
      '3/1 #9C27B0',
      '4/1 #E91E63',
      '8/1 #F23645',
    ]);
    // 1/8, one unit of time to eight of price, is eight times as steep as 1/1.
    expect(GANN_FAN_LEVELS.map((level) => level.coeff)).toEqual([
      8,
      4,
      3,
      2,
      1,
      1 / 2,
      1 / 3,
      1 / 4,
      1 / 8,
    ]);
    const box = defaultDrawingStyle('gann-box');
    expect([box.levels, box.timeLevels]).toEqual([GANN_BOX_LEVELS, GANN_BOX_LEVELS]);
    for (const tool of ['gann-square', 'gann-square-fixed'] as const) {
      const { levels, timeLevels, gann } = defaultDrawingStyle(tool);
      expect([levels, timeLevels]).toEqual([GANN_SQUARE_LEVELS, []]);
      const shown = (list: typeof GANN_FANS, lines: typeof gann.fans) =>
        list
          .map((row, i) => [gannName(row), lines[i]] as const)
          .map(([name, own]) => (own?.visible ? `${name} ${own.color}` : `(${name} ${own?.color})`))
          .join(' ');
      expect(shown(GANN_FANS, gann.fans)).toBe(
        '(8x1 #B39DDB) (5x1 #F23645) (4x1 #808080) (3x1 #FF9800) 2x1 #00BCD4 1x1 #4CAF50 ' +
          '1x2 #089981 (1x3 #089981) (1x4 #2962FF) (1x5 #9575CD) (1x8 #B39DDB)',
      );
      expect(shown(GANN_ARCS, gann.arcs)).toBe(
        '1x0 #FF9800 1x1 #FF9800 1.5x0 #FF9800 2x0 #00BCD4 2x1 #00BCD4 3x0 #4CAF50 3x1 #4CAF50 ' +
          '4x0 #089981 4x1 #089981 5x0 #2962FF 5x1 #2962FF',
      );
      expect([...gann.fans, ...gann.arcs].every((own) => own.width === 2)).toBe(true);
    }
    for (const tool of GANN_TOOLS) {
      const { levels, timeLevels } = defaultDrawingStyle(tool);
      expect(
        [...levels, ...timeLevels].every(
          (l) => l.visible && l.width === 2 && l.lineStyle === 'solid' && l.text === '',
        ),
      ).toBe(true);
    }
  });

  it('start as TradingView’s: bands at 20%, Angles off, every label on, a square’s 12 px', () => {
    for (const tool of GANN_TOOLS) {
      const { fill, fib, gann, width, lineStyle, labelSides } = defaultDrawingStyle(tool);
      expect([width, lineStyle]).toEqual([2, 'solid']);
      expect(fill).toEqual({ on: true, color: '#00000033' });
      expect(gann.timeFill).toEqual({ on: true, color: '#00000033' });
      expect(gann.angles).toEqual({ on: false, color: '#9C9C9C' });
      expect(gann.metrics).toEqual({ on: true, size: 12, bold: false, italic: false });
      expect([fib.reverse, fib.showLevels]).toEqual([false, true]);
      expect(labelSides).toEqual({ left: true, right: true, top: true, bottom: true });
    }
    // Every other tool has no fans or arcs to carry in its file.
    for (const tool of DRAWING_TOOLS.filter((each) => !isGannSquareTool(each))) {
      const { fans, arcs } = defaultDrawingStyle(tool).gann;
      expect([fans, arcs]).toEqual([[], []]);
    }
  });

  it('offer what each dialog and toolbar has', () => {
    const box = {
      levels: true,
      fill: 'opacity',
      reverse: true,
      fixedLevels: false,
      hideLine: false,
      coordinates: true,
      text: false,
      typing: false,
      toolbarText: 'none',
      toolbarFill: false,
      styledLine: true,
      toolbarWidth: true,
      toolbarLineStyle: true,
    };
    expect(TOOL_OPTIONS['gann-box']).toMatchObject(box);
    const square = { ...box, fixedLevels: true, styledLine: false, toolbarLineStyle: false };
    expect(TOOL_OPTIONS['gann-square']).toMatchObject(square);
    expect(TOOL_OPTIONS['gann-square-fixed']).toMatchObject(square);
    expect(TOOL_OPTIONS['gann-fan']).toMatchObject({
      ...square,
      reverse: false,
      styledLine: true,
    });
  });

  it('name their set levels, a box’s and the Fib tools’ having values', () => {
    expect(GANN_ANGLES).toHaveLength(GANN_FAN_LEVELS.length);
    expect([0, 4, 8, 9].map((i) => levelName('gann-fan', i))).toEqual(['1/8', '1/1', '8/1', null]);
    expect([0, 5].map((i) => levelName('gann-square', i))).toEqual(['0', '5']);
    expect(levelName('gann-box', 0)).toBeNull();
    expect(levelName('pitchfan', 0)).toBeNull();
  });

  it('read back as written, every setting of their own with it', () => {
    for (const tool of GANN_TOOLS) {
      const drawing = newDrawing('a', tool, at(2), null);
      const { gann, fib } = drawing.style;
      gann.timeFill = { on: false, color: '#00000080' };
      gann.angles = { on: true, color: '#11223344' };
      gann.metrics = { on: false, size: 20, bold: true, italic: true };
      if (isGannSquareTool(tool)) {
        gann.fans[0] = { visible: true, color: '#ABCDEF', width: 4 };
        gann.arcs[10] = { visible: false, color: '#ABCDEF80', width: 1 };
      }
      fib.reverse = true;
      expect(parseDrawing(JSON.parse(JSON.stringify(drawing)))).toEqual(drawing);
      expect(parseDrawing({ ...drawing, points: drawing.points.slice(1) })).toBeNull();
      expect(parseDrawing({ ...drawing, points: at(3) })).toBeNull();
    }
  });

  it('read what’s missing or wrong as the defaults, and an older file’s drawings as they were', () => {
    const { gann, levels } = parseDrawingStyle(
      {
        levels: [{ coeff: 7, visible: false }],
        gann: {
          fans: [{ visible: 1, color: 'red', width: 9 }],
          arcs: 'x',
          metrics: { size: 5000 },
        },
      },
      'gann-square',
    );
    const base = defaultDrawingStyle('gann-square');
    expect(gann).toEqual({ ...base.gann, metrics: { ...base.gann.metrics, size: 100 } });
    // A set level's name is its value: a file can't change it, unlike a box's.
    expect(levels.map((level) => [level.coeff, level.visible]).slice(0, 2)).toEqual([
      [0, false],
      [1, true],
    ]);
    expect(parseDrawingStyle({ levels: [{ coeff: 0.1 }] }, 'gann-box').levels[0]?.coeff).toBe(0.1);
    // Before protocol 35: no such field. Another tool given fans keeps none.
    const old = newDrawing('a', 'trend-line', at(2), null);
    const stored = JSON.parse(JSON.stringify(old));
    delete stored.style.gann;
    expect(parseDrawing(stored)).toEqual(old);
    expect(parseDrawingStyle({ gann: base.gann }, 'trend-line').gann.fans).toEqual([]);
  });

  it('keep their settings their own when copied', () => {
    const style = defaultDrawingStyle('gann-square');
    const before = JSON.parse(JSON.stringify(style));
    const { gann } = copyStyle(style);
    (gann.fans[0] as { visible: boolean }).visible = true;
    (gann.arcs[0] as { width: number }).width = 4;
    gann.metrics.size = 20;
    gann.angles.on = true;
    gann.timeFill.on = false;
    expect(style).toEqual(before);
    expect(defaultDrawingStyle('gann-square')).toEqual(before);
  });

  it('take one color and one thickness on every line, the bands’ opacity kept', () => {
    for (const tool of GANN_TOOLS) {
      const drawing = newDrawing('a', tool, at(2), null);
      const { style } = recolorDrawing(drawing, '#123456');
      const lines = [...style.levels, ...style.timeLevels, ...style.gann.fans, ...style.gann.arcs];
      expect(new Set(lines.map((own) => own.color))).toEqual(new Set(['#123456']));
      expect(style.gann.angles).toEqual({ on: false, color: '#123456' });
      expect([style.fill, style.gann.timeFill]).toEqual([
        drawing.style.fill,
        drawing.style.gann.timeFill,
      ]);
      const thick = withLineWidth(drawing.style, tool, 4);
      const widths = [thick, ...thick.levels, ...thick.gann.fans, ...thick.gann.arcs];
      expect(new Set(widths.map((own) => own.width))).toEqual(new Set([4]));
    }
    // Nor does another tool's one color reach a Gann tool's settings.
    const fan = recolorDrawing(newDrawing('a', 'pitchfan', at(3), null), '#123456');
    expect(fan.style.gann.angles.color).toBe('#9C9C9C');
  });
});

describe('curves bending through their points, an older file’s converted once (D4b)', () => {
  const at = (time: number, price: number) => ({ time, price });

  it('turns a curve’s control point into its middle, (start + 2 × control + end) / 4', () => {
    const curve = newDrawing('c', 'curve', [at(0, 0), at(400, 0), at(200, 100)]);
    expect(curveThroughPoints(curve).points).toEqual([at(0, 0), at(400, 0), at(200, 50)]);
  });

  it('turns a double curve’s two controls into its points a third and two thirds along', () => {
    const double = newDrawing('d', 'double-curve', [
      at(0, 0),
      at(270, 0),
      at(0, 270),
      at(270, 270),
    ]);
    // The cubic (0,0) (0,270) (270,270) (270,0) at t = 1/3 and 2/3.
    const [, , third, twoThirds] = curveThroughPoints(double).points;
    expect(third?.time).toBeCloseTo(70, 9);
    expect(third?.price).toBeCloseTo(180, 9);
    expect(twoThirds?.time).toBeCloseTo(200, 9);
    expect(twoThirds?.price).toBeCloseTo(180, 9);
  });

  it('leaves every other drawing as it is', () => {
    const line = newDrawing('l', 'trend-line', [at(0, 0), at(10, 10)]);
    const triangle = newDrawing('t', 'triangle', [at(0, 0), at(10, 10), at(20, 0)]);
    expect(curveThroughPoints(line)).toBe(line);
    expect(curveThroughPoints(triangle)).toBe(triangle);
  });

  it('converts an older file’s curves as it’s read, and not a file that says they bend through', () => {
    const curve = newDrawing('c', 'curve', [at(0, 0), at(400, 0), at(200, 100)]);
    const older = JSON.parse(JSON.stringify({ version: 1, symbols: { 'A:B': [curve] } }));
    expect(parseDrawingsFile(older)?.symbols['A:B']?.[0]?.points[2]).toEqual(at(200, 50));
    const current = JSON.parse(JSON.stringify(drawingsFileOf({ 'A:B': [curve] })));
    expect(current.curvesThrough).toBe(true);
    expect(parseDrawingsFile(current)?.symbols['A:B']?.[0]?.points[2]).toEqual(at(200, 100));
    // Read again, it stays as it is.
    expect(parseDrawingsFile(parseDrawingsFile(older))?.symbols['A:B']?.[0]?.points[2]).toEqual(
      at(200, 50),
    );
  });
});

describe('the chart patterns: XABCD, Cypher, Head and shoulders, ABCD, Triangle, Three drives (D8a)', () => {
  const at = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ time: 1000 + i * 60, price: 10 + (i % 2) * 5 + i }));
  const filled = ['xabcd-pattern', 'cypher-pattern', 'head-and-shoulders', 'triangle-pattern'];

  it('are after the Gann tools in TradingView’s menu order, with its names', () => {
    expect([...PATTERN_TOOLS]).toEqual([
      'xabcd-pattern',
      'cypher-pattern',
      'head-and-shoulders',
      'abcd-pattern',
      'triangle-pattern',
      'three-drives-pattern',
    ]);
    const from = DRAWING_TOOLS.indexOf('gann-fan');
    expect(DRAWING_TOOLS.slice(from + 1, from + 7)).toEqual([...PATTERN_TOOLS]);
    expect(PATTERN_TOOLS.map((tool) => TOOL_NAMES[tool])).toEqual([
      'XABCD pattern',
      'Cypher pattern',
      'Head and shoulders',
      'ABCD pattern',
      'Triangle pattern',
      'Three drives pattern',
    ]);
    expect(DRAWING_TOOLS.filter(isPatternTool)).toEqual([...PATTERN_TOOLS]);
    // The shape named Triangle isn't one, nor is an Elliott wave of the same menu.
    expect(['triangle', 'elliott-impulse-wave', 'gann-fan', null, 5].some(isPatternTool)).toBe(
      false,
    );
  });

  it('take a click for each of their points: 5, 5, 7, 4, 4 and 7', () => {
    expect(PATTERN_TOOLS.map((tool) => TOOL_POINTS[tool])).toEqual([5, 5, 7, 4, 4, 7]);
    expect(PATTERN_TOOLS.map(toolClicks)).toEqual([5, 5, 7, 4, 4, 7]);
  });

  it('start with TradingView’s colors: 2 px, a background at 15%, white 12 px labels', () => {
    const looks = PATTERN_TOOLS.map((tool) => {
      const { color, width, lineStyle, fill, text } = defaultDrawingStyle(tool);
      expect([width, lineStyle]).toEqual([2, 'solid']);
      expect([text.color, text.size, text.bold, text.italic]).toEqual([
        '#FFFFFF',
        12,
        false,
        false,
      ]);
      return `${color} ${fill.on ? fill.color : 'none'}`;
    });
    expect(looks).toEqual([
      '#2962FF #2962FF26',
      '#2962FF #2962FF26',
      '#089981 #08998126',
      '#089981 none',
      '#673AB7 #673AB726',
      '#673AB7 none',
    ]);
  });

  it('offer Label, Border and, but for an ABCD and a Three drives, Background', () => {
    for (const tool of PATTERN_TOOLS) {
      const background = filled.includes(tool);
      expect(TOOL_OPTIONS[tool]).toMatchObject({
        lineName: 'Border',
        fill: background ? 'color' : 'none',
        text: false,
        typing: false,
        coordinates: true,
        styleTab: true,
        styledLine: false,
        colorOnly: false,
        levels: false,
        anchor: false,
        toolbarLine: true,
        toolbarFill: background,
        toolbarText: 'always',
        toolbarSize: false,
        toolbarWidth: true,
      });
    }
  });

  it('read back as written, only with every one of their points', () => {
    for (const tool of PATTERN_TOOLS) {
      const count = TOOL_POINTS[tool];
      const drawing = newDrawing('a', tool, at(count), null);
      drawing.style.color = '#ABCDEF';
      drawing.style.width = 4;
      drawing.style.fill = { on: !drawing.style.fill.on, color: '#11223344' };
      Object.assign(drawing.style.text, { color: '#000000', size: 20, bold: true, italic: true });
      expect(parseDrawing(JSON.parse(JSON.stringify(drawing)))).toEqual(drawing);
      expect(parseDrawing({ ...drawing, points: at(count - 1) })).toBeNull();
      expect(parseDrawing({ ...drawing, points: at(count + 1) })).toBeNull();
      // They have no line style: one a file gives them reads as solid.
      expect(parseDrawingStyle({ lineStyle: 'dashed' }, tool).lineStyle).toBe('solid');
    }
  });

  it('take Line color on their lines and labels’ boxes alone, their Background apart', () => {
    for (const tool of PATTERN_TOOLS) {
      const drawing = newDrawing('a', tool, at(TOOL_POINTS[tool]), null);
      const { style } = recolorDrawing(drawing, '#FF0000');
      expect(style).toEqual({ ...drawing.style, color: '#FF0000' });
    }
  });
});

describe('the Elliott waves: impulse, correction, triangle, double and triple combo (D8b)', () => {
  const at = (n: number) =>
    Array.from({ length: n }, (_, i) => ({ time: 1000 + i * 60, price: 10 + (i % 2) * 5 + i }));

  it('come after the chart patterns in TradingView’s menu order, with its names', () => {
    expect([...ELLIOTT_TOOLS]).toEqual([
      'elliott-impulse-wave',
      'elliott-correction-wave',
      'elliott-triangle-wave',
      'elliott-double-combo-wave',
      'elliott-triple-combo-wave',
    ]);
    const from = DRAWING_TOOLS.indexOf('three-drives-pattern');
    expect(DRAWING_TOOLS.slice(from + 1, from + 6)).toEqual([...ELLIOTT_TOOLS]);
    expect(ELLIOTT_TOOLS.map((tool) => TOOL_NAMES[tool])).toEqual([
      'Elliott impulse wave (1·2·3·4·5)',
      'Elliott correction wave (A·B·C)',
      'Elliott triangle wave (A·B·C·D·E)',
      'Elliott double combo wave (W·X·Y)',
      'Elliott triple combo wave (W·X·Y·X·Z)',
    ]);
    expect(DRAWING_TOOLS.filter(isElliottTool)).toEqual([...ELLIOTT_TOOLS]);
    expect(DRAWING_TOOLS.filter(isPatternGroupTool)).toEqual([
      ...PATTERN_TOOLS,
      ...ELLIOTT_TOOLS,
      ...CYCLE_TOOLS,
    ]);
    expect(['xabcd-pattern', 'triangle', 'cyclic-lines', null, 5].some(isElliottTool)).toBe(false);
    expect(['gann-fan', 'price-range', 'triangle', null].some(isPatternGroupTool)).toBe(false);
  });

  it('take a click for their start and one for each wave: 6, 4, 6, 4 and 6', () => {
    expect(ELLIOTT_TOOLS.map((tool) => TOOL_POINTS[tool])).toEqual([6, 4, 6, 4, 6]);
    expect(ELLIOTT_TOOLS.map(toolClicks)).toEqual([6, 4, 6, 4, 6]);
  });

  it('start with TradingView’s colors, 2 px lines that show, and Intermediate', () => {
    const looks = ELLIOTT_TOOLS.map((tool) => {
      const { color, width, lineStyle, lineVisible, degree } = defaultDrawingStyle(tool);
      expect([width, lineStyle, lineVisible]).toEqual([2, 'solid', true]);
      return `${color} ${degree}`;
    });
    expect(looks).toEqual([
      '#3D85C6 intermediate',
      '#3D85C6 intermediate',
      '#FF9800 intermediate',
      '#6AA84F intermediate',
      '#6AA84F intermediate',
    ]);
  });

  it('have 15 degrees, the largest first, Intermediate the eighth', () => {
    expect(ELLIOTT_DEGREES.map((degree) => ELLIOTT_DEGREE_NAMES[degree])).toEqual([
      'Supermillennium',
      'Millennium',
      'Submillennium',
      'Grand supercycle',
      'Supercycle',
      'Cycle',
      'Primary',
      'Intermediate',
      'Minor',
      'Minute',
      'Minuette',
      'Subminuette',
      'Micro',
      'Submicro',
      'Miniscule',
    ]);
    // The Charting Library docs' `degree: 7`, counted from 0.
    expect(ELLIOTT_DEGREES[7]).toBe('intermediate');
  });

  it('offer Color, Wave with its thickness and Degree: no line style, Background or text', () => {
    for (const tool of ELLIOTT_TOOLS) {
      expect(TOOL_OPTIONS[tool]).toMatchObject({
        hideLine: true,
        fill: 'none',
        text: false,
        typing: false,
        coordinates: true,
        styleTab: true,
        styledLine: false,
        colorOnly: false,
        levels: false,
        anchor: false,
        toolbarLine: true,
        toolbarFill: false,
        toolbarText: 'none',
        toolbarSize: false,
        toolbarWidth: true,
      });
    }
  });

  it('read back as written, only with every one of their points', () => {
    for (const tool of ELLIOTT_TOOLS) {
      const count = TOOL_POINTS[tool];
      const drawing = newDrawing('a', tool, at(count), null);
      Object.assign(drawing.style, {
        color: '#ABCDEF',
        width: 4,
        lineVisible: false,
        degree: 'minute',
      });
      expect(parseDrawing(JSON.parse(JSON.stringify(drawing)))).toEqual(drawing);
      expect(parseDrawing({ ...drawing, points: at(count - 1) })).toBeNull();
      expect(parseDrawing({ ...drawing, points: at(count + 1) })).toBeNull();
      // They have no line style: one a file gives them reads as solid.
      expect(parseDrawingStyle({ lineStyle: 'dashed' }, tool).lineStyle).toBe('solid');
    }
  });

  it('read a degree there isn’t, or none, as Intermediate', () => {
    for (const degree of ['Minor', 'grand supercycle', 8, null, undefined]) {
      expect(parseDrawingStyle({ degree }, 'elliott-impulse-wave').degree).toBe('intermediate');
    }
    for (const degree of ELLIOTT_DEGREES) {
      expect(parseDrawingStyle({ degree }, 'elliott-impulse-wave').degree).toBe(degree);
    }
  });

  it('take Line color on their lines and labels, one color, and Line thickness', () => {
    for (const tool of ELLIOTT_TOOLS) {
      const drawing = newDrawing('a', tool, at(TOOL_POINTS[tool]), null);
      const { style } = drawing;
      expect(recolorDrawing(drawing, '#FF0000').style).toEqual({ ...style, color: '#FF0000' });
      expect(withLineWidth(style, tool, 3)).toEqual({ ...style, width: 3 });
    }
  });
});

describe('the cycles: Cyclic lines, Time cycles and the Sine line (D8c)', () => {
  const two = [
    { time: 1000, price: 10 },
    { time: 4600, price: 14.5 },
  ];
  /** Two points as each tool keeps them: Time cycles' at one price. */
  const kept = (tool: DrawingTool) =>
    tool === 'time-cycles' ? two.map((point) => ({ ...point, price: 10 })) : two;

  it('end the Patterns menu, in its order, with TradingView’s names', () => {
    expect([...CYCLE_TOOLS]).toEqual(['cyclic-lines', 'time-cycles', 'sine-line']);
    const from = DRAWING_TOOLS.indexOf('elliott-triple-combo-wave');
    expect(DRAWING_TOOLS.slice(from + 1, from + 4)).toEqual([...CYCLE_TOOLS]);
    expect(CYCLE_TOOLS.map((tool) => TOOL_NAMES[tool])).toEqual([
      'Cyclic lines',
      'Time cycles',
      'Sine line',
    ]);
    expect(DRAWING_TOOLS.filter(isCycleTool)).toEqual([...CYCLE_TOOLS]);
    expect(['vertical-line', 'fib-time-zone', 'elliott-impulse-wave', null].some(isCycleTool)).toBe(
      false,
    );
  });

  it('take two clicks', () => {
    expect(CYCLE_TOOLS.map((tool) => TOOL_POINTS[tool])).toEqual([2, 2, 2]);
    expect(CYCLE_TOOLS.map(toolClicks)).toEqual([2, 2, 2]);
  });

  it('start as TradingView’s: Cyclic lines #80CCDB at 1 px, the other two #159980 at 2 px', () => {
    const looks = CYCLE_TOOLS.map((tool) => {
      const { color, width, lineStyle, lineVisible } = defaultDrawingStyle(tool);
      expect(lineVisible).toBe(true);
      return `${color} ${width} ${lineStyle}`;
    });
    expect(looks).toEqual(['#80CCDB 1 solid', '#159980 2 solid', '#159980 2 solid']);
    // rgba(106, 168, 79, 0.5), Time cycles' alone.
    expect(defaultDrawingStyle('time-cycles').fill).toEqual({ on: true, color: '#6AA84F80' });
    expect(TOOL_OPTIONS['cyclic-lines'].fill).toBe('none');
    expect(TOOL_OPTIONS['sine-line'].fill).toBe('none');
  });

  it('offer Lines or Line with a color, a thickness and a style, Time cycles a Background', () => {
    for (const tool of CYCLE_TOOLS) {
      expect(TOOL_OPTIONS[tool]).toMatchObject({
        fill: tool === 'time-cycles' ? 'color' : 'none',
        lineName: tool === 'time-cycles' ? 'Line' : 'Lines',
        hideLine: false,
        text: false,
        typing: false,
        coordinates: true,
        styleTab: true,
        styledLine: true,
        colorOnly: false,
        levels: false,
        anchor: false,
        // Its floating toolbar: Line color, Background, the thickness and Line style.
        toolbarLine: true,
        toolbarFill: tool === 'time-cycles',
        toolbarText: 'none',
        toolbarSize: false,
        toolbarWidth: true,
        toolbarLineStyle: tool !== 'cyclic-lines',
      });
    }
  });

  it('read back as written, only with both of their points', () => {
    for (const tool of CYCLE_TOOLS) {
      const drawing = newDrawing('a', tool, kept(tool), 'rsi');
      Object.assign(drawing.style, { color: '#ABCDEF', width: 4, lineStyle: 'dotted' });
      expect(parseDrawing(JSON.parse(JSON.stringify(drawing)))).toEqual(drawing);
      expect(parseDrawing({ ...drawing, points: two.slice(0, 1) })).toBeNull();
      expect(parseDrawing({ ...drawing, points: [...two, two[0]] })).toBeNull();
    }
  });

  it('keep Time cycles’ two points at one price, the others’ each at its own', () => {
    expect(settledPoints('time-cycles', two, 0).map((point) => point.price)).toEqual([10, 10]);
    expect(settledPoints('time-cycles', two, 1).map((point) => point.price)).toEqual([14.5, 14.5]);
    expect(settledPoints('time-cycles', two, 1).map((point) => point.time)).toEqual([1000, 4600]);
    expect(settledPoints('time-cycles', two.slice(0, 1), 1)).toEqual(two.slice(0, 1));
    for (const tool of ['cyclic-lines', 'sine-line', 'trend-line'] as const) {
      expect(settledPoints(tool, two, 1)).toEqual(two);
    }
    // A file with two prices reads as at the first point's.
    const read = parseDrawing({
      ...newDrawing('a', 'time-cycles', kept('time-cycles')),
      points: two,
    });
    expect(read?.points).toEqual(kept('time-cycles'));
  });

  it('take Line color on their lines alone, Time cycles’ Background left, and Line thickness', () => {
    for (const tool of CYCLE_TOOLS) {
      const drawing = newDrawing('a', tool, kept(tool));
      const { style } = drawing;
      expect(recolorDrawing(drawing, '#FF0000').style).toEqual({ ...style, color: '#FF0000' });
      expect(withLineWidth(style, tool, 3)).toEqual({ ...style, width: 3 });
    }
  });

  it('came with protocol 39', () => {
    expect(PROTOCOL_VERSION).toBeGreaterThanOrEqual(39);
  });
});
