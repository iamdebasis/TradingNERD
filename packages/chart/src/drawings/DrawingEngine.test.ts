import {
  type Bar,
  CYCLE_TOOLS,
  type CycleTool,
  copyStyle,
  type Drawing,
  type DrawingPoint,
  type DrawingStyle,
  type DrawingText,
  type DrawingTool,
  defaultDrawingStyle,
  ELLIOTT_TOOLS,
  GANN_ARCS,
  GANN_FANS,
  GANN_TOOLS,
  gannName,
  ghostAverage,
  MAX_DRAWING_POINTS,
  newDrawing,
  newGlyph,
  newImageDrawing,
  newPatternDrawing,
  PATTERN_TOOLS,
  type PatternBar,
  POSITION_TOOLS,
  type PositionTool,
  type ProfileSettings,
  type Resolution,
  removedFrom,
  VOLUME_TOOLS,
  type VwapSettings,
  withCellText,
} from '@tradingnerd/core';
import { beforeEach, describe, expect, it } from 'vitest';
import { type AlertMark, STOPPED_MARK_COLOR } from './alertMark';
import type { PatternParts } from './barsPattern';
import type { CycleParts } from './cycles';
import {
  DrawingEngine,
  type DrawingHost,
  type MeasureState,
  type PointerInput,
  type ZoomArea,
} from './DrawingEngine';
import type { ForecastParts } from './forecast';
import type { GhostParts } from './ghostFeed';
import type { ProfileBars, ProfileFeed, ProfileRange } from './profileFeed';
import type { ProfileParts } from './profileRows';
import type { SectorParts } from './sector';
import { edgeHandle } from './table';
import type { WaitingParts } from './volume';
import type { VwapParts } from './vwapLines';

const T0 = 1_700_000_000;
const STEP = 60;
const at = (bar: number) => T0 + bar * STEP;

// Minute bars: bar i opens at 100 + i, its high 110 + i, low 90 + i and close 105 + i.
const BARS: Bar[] = Array.from({ length: 100 }, (_, i) => ({
  time: at(i),
  open: 100 + i,
  high: 110 + i,
  low: 90 + i,
  close: 105 + i,
  volume: 1,
}));

/**
 * A chart of two panes: the price pane (800 × 500, a price p at y = 500 − p) and an RSI pane
 * (800 × 200, a value v at y = 200 − 2v). Bar i is at x = 10i + 5.
 */
class FakeHost implements DrawingHost {
  panning: boolean[] = [];
  cursor: string | null = null;
  updates = 0;
  interval: Resolution = { unit: 'minute', count: 1 };
  panes: { key: string | null; height: number }[] = [
    { key: null, height: 500 },
    { key: 'rsi', height: 200 },
  ];
  /** The chart scrolled this many px to the right (a test's pan). */
  shift = 0;
  logicalToX(logical: number) {
    return 10 * logical + 5 + this.shift;
  }
  xToLogical(x: number) {
    return (x - 5 - this.shift) / 10;
  }
  priceToY(pane: number, price: number) {
    return pane === 0 ? 500 - price : 200 - 2 * price;
  }
  yToPrice(pane: number, y: number) {
    return pane === 0 ? 500 - y : (200 - y) / 2;
  }
  paneKey(pane: number) {
    return this.panes[pane]?.key;
  }
  paneIndex(key: string | null) {
    const index = this.panes.findIndex((pane) => pane.key === key);
    return index < 0 ? null : index;
  }
  paneSize(pane: number) {
    const found = this.panes[pane];
    return found ? { width: 800, height: found.height } : null;
  }
  /** The chart's bars: a test may replace the last, as a live tick does. */
  series: Bar[] = BARS;
  bars() {
    return this.series;
  }
  resolution() {
    return this.interval;
  }
  /** The history asked for (bars before the first), and whether there's none older. */
  asked: number[] = [];
  ended = false;
  needHistory(bars: number) {
    this.asked.push(bars);
  }
  historyEnded() {
    return this.ended;
  }
  requestUpdate() {
    this.updates++;
  }
  setPanning(enabled: boolean) {
    this.panning.push(enabled);
  }
  setCursor(cursor: string | null) {
    this.cursor = cursor;
  }
  /** The price pane's scale as a logarithmic one says it is; its ys stay as they are here. */
  log = false;
  isLog(pane: number) {
    return pane === 0 && this.log;
  }
  /** The smallest price move, whole shares, and what account currencies are worth (D9a). */
  tick = 0.01;
  tickSize(pane: number) {
    return pane === 0 ? this.tick : 0.01;
  }
  shares = false;
  wholeShares() {
    return this.shares;
  }
  rates: Record<string, number | null> = {};
  accountRate(currency: string | null) {
    return currency === null ? 1 : (this.rates[currency] ?? null);
  }
  tooltip: string | null = null;
  setTooltip(text: string | null) {
    this.tooltip = text;
  }
  /** Whether the symbol trades volume, and the volume profiles' feed (D9c). */
  volume = true;
  hasVolume() {
    return this.volume;
  }
  feed: FakeFeed | null = null;
  profileFeed() {
    return this.feed;
  }
  ringBars(from: number, to: number) {
    return [from, to];
  }
}

/** The volume profiles' bars: each ask written down, and whatever a test says is in. */
class FakeFeed implements ProfileFeed {
  asks: ProfileRange[][] = [];
  ready = new Map<string, ProfileBars>();
  want(ranges: readonly ProfileRange[]) {
    this.asks.push([...ranges]);
  }
  bars(id: string) {
    return this.ready.get(id) ?? null;
  }
}

let host: FakeHost;
let engine: DrawingEngine;
let edits: Drawing[][];
let selections: string[][];
let toolDone: number;
let ids: number;

beforeEach(() => {
  host = new FakeHost();
  edits = [];
  selections = [];
  toolDone = 0;
  ids = 0;
  engine = new DrawingEngine(host, {
    onEdit: (drawings) => edits.push(drawings),
    onSelect: (selected) => selections.push([...selected]),
    onToolDone: () => toolDone++,
    newId: () => `n${++ids}`,
  });
});

const input = (x: number, y: number, extra: Partial<PointerInput> = {}): PointerInput => ({
  pane: 0,
  x,
  y,
  shift: false,
  mod: false,
  ...extra,
});

/** A press and its release at one place. */
function click(x: number, y: number, extra: Partial<PointerInput> = {}): void {
  engine.pointerDown(input(x, y, extra));
  engine.pointerUp(input(x, y, extra));
}

/** A press, moves to each place in turn with the button down, and the release at the last. */
function drag(from: [number, number], to: [number, number], extra: Partial<PointerInput> = {}) {
  const taken = engine.pointerDown(input(from[0], from[1], extra));
  const steps = 4;
  for (let i = 1; i <= steps; i++) {
    const x = from[0] + ((to[0] - from[0]) * i) / steps;
    const y = from[1] + ((to[1] - from[1]) * i) / steps;
    engine.pointerMove(input(x, y, extra), true);
  }
  engine.pointerUp(input(to[0], to[1], extra));
  return taken;
}

const lastEdit = () => edits.at(-1) ?? [];

/** A drawing placed by the tests' own hand, at bars and prices. */
function given(
  id: string,
  tool: DrawingTool,
  points: [number, number][],
  options: Partial<Drawing> = {},
): Drawing {
  const anchors: DrawingPoint[] = points.map(([bar, price]) => ({ time: at(bar), price }));
  return { ...newDrawing(id, tool, anchors), ...options };
}

describe('placing a drawing', () => {
  it('places a trend line with a click, a move and a click, at its bars’ times and prices', () => {
    engine.setSettings({ tool: 'trend-line' });
    click(105, 300);
    engine.pointerMove(input(205, 250), false);
    // The second point follows the pointer before the second click.
    expect(engine.debug().placing?.points).toEqual([
      { time: at(10), price: 200 },
      { time: at(20), price: 250 },
    ]);
    click(205, 250);
    expect(edits).toHaveLength(1);
    const [line] = lastEdit();
    expect(line?.tool).toBe('trend-line');
    expect(line?.pane).toBeNull();
    expect(line?.points).toEqual([
      { time: at(10), price: 200 },
      { time: at(20), price: 250 },
    ]);
    expect(engine.selection()).toEqual(['n1']);
    expect(toolDone).toBe(1);
  });

  it('places a trend line in one press, drag and release', () => {
    engine.setSettings({ tool: 'trend-line' });
    drag([105, 300], [305, 100]);
    expect(lastEdit()[0]?.points).toEqual([
      { time: at(10), price: 200 },
      { time: at(30), price: 400 },
    ]);
  });

  it('draws nothing for two points in one place, and gives the cursor back', () => {
    engine.setSettings({ tool: 'trend-line' });
    click(105, 300);
    click(105, 300);
    expect(edits).toHaveLength(0);
    expect(toolDone).toBe(1);
  });

  it('keeps the tool after each drawing while Keep drawing is on', () => {
    engine.setSettings({ tool: 'horizontal-line', keepDrawing: true });
    click(105, 300);
    click(205, 200);
    expect(lastEdit()).toHaveLength(2);
    expect(toolDone).toBe(0);
  });

  it('places a horizontal line with one click, across the whole pane, its handle at 90%', () => {
    engine.setSettings({ tool: 'horizontal-line' });
    click(305, 120);
    expect(lastEdit()[0]?.points).toEqual([{ time: at(30), price: 380 }]);
    const [shape] = engine.shapes(0);
    expect(shape?.lines).toEqual([
      [
        { x: -4, y: 120 },
        { x: 804, y: 120 },
      ],
    ]);
    expect(shape?.handles).toEqual([{ x: 720, y: 120, point: 0, square: true }]);
  });

  it('places a drawing on the indicator pane it was drawn in', () => {
    engine.setSettings({ tool: 'horizontal-ray' });
    engine.pointerDown(input(105, 60, { pane: 1 }));
    engine.pointerUp(input(105, 60, { pane: 1 }));
    expect(lastEdit()[0]).toMatchObject({ pane: 'rsi', points: [{ time: at(10), price: 70 }] });
    expect(engine.shapes(0)).toHaveLength(0);
    expect(engine.shapes(1)).toHaveLength(1);
  });

  it('lets go of a drawing being placed on Escape, and the tool with it', () => {
    engine.setSettings({ tool: 'trend-line' });
    click(105, 300);
    expect(engine.cancel()).toBe(true);
    expect(engine.debug().placing).toBeNull();
    expect(edits).toHaveLength(0);
    expect(toolDone).toBe(1);
  });
});

describe('the magnet', () => {
  // Bar 10's high is 120, at y = 380.
  it('weak mode snaps to the bar’s nearest price within 12 px, and only then', () => {
    engine.setSettings({
      tool: 'horizontal-line',
      magnetOn: true,
      magnet: 'weak',
      keepDrawing: true,
    });
    click(105, 377);
    click(105, 360);
    expect(lastEdit().map((drawing) => drawing.points[0]?.price)).toEqual([120, 140]);
  });

  it('strong mode snaps from anywhere', () => {
    engine.setSettings({ tool: 'horizontal-line', magnetOn: true, magnet: 'strong' });
    click(105, 300);
    expect(lastEdit()[0]?.points[0]?.price).toBe(120);
  });

  it('is turned off by Ctrl/⌘ while it’s on, and on while it’s off', () => {
    engine.setSettings({
      tool: 'horizontal-line',
      magnetOn: true,
      magnet: 'weak',
      keepDrawing: true,
    });
    click(105, 377, { mod: true });
    engine.setSettings({ magnetOn: false });
    click(105, 377, { mod: true });
    expect(lastEdit().map((drawing) => drawing.points[0]?.price)).toEqual([123, 120]);
  });
});

describe('Shift', () => {
  it('keeps the second point at a 45° step from the first', () => {
    engine.setSettings({ tool: 'trend-line' });
    click(105, 300);
    click(205, 205, { shift: true });
    expect(lastEdit()[0]?.points).toEqual([
      { time: at(10), price: 200 },
      { time: at(20), price: 300 },
    ]);
  });
});

describe('editing', () => {
  const line = () =>
    given('a', 'trend-line', [
      [10, 200],
      [20, 250],
    ]);

  it('moves only the point whose handle is dragged', () => {
    engine.setDrawings([line()]);
    engine.select(['a']);
    drag([205, 250], [305, 150]);
    expect(lastEdit()[0]?.points).toEqual([
      { time: at(10), price: 200 },
      { time: at(30), price: 350 },
    ]);
  });

  it('moves the whole drawing by whole bars and the pointer’s own pixels', () => {
    engine.setDrawings([line()]);
    expect(drag([155, 275], [175, 255])).toBe(true);
    expect(lastEdit()[0]?.points).toEqual([
      { time: at(12), price: 220 },
      { time: at(22), price: 270 },
    ]);
    expect(engine.selection()).toEqual(['a']);
  });

  it('clones a drawing dragged with Ctrl/⌘, moving the copy', () => {
    engine.setDrawings([line()]);
    drag([155, 275], [175, 255], { mod: true });
    const [original, copy] = lastEdit();
    expect(original).toEqual(line());
    expect(copy?.id).toBe('n1');
    expect(copy?.points[0]).toEqual({ time: at(12), price: 220 });
    expect(engine.selection()).toEqual(['n1']);
  });

  it('puts a dragged drawing back on Escape', () => {
    engine.setDrawings([line()]);
    engine.pointerDown(input(155, 275));
    engine.pointerMove(input(185, 245), true);
    expect(engine.cancel()).toBe(true);
    engine.pointerUp(input(185, 245));
    expect(edits).toHaveLength(0);
    expect(engine.shapes(0)[0]?.points[0]).toEqual({ x: 105, y: 300 });
  });

  it('selects a locked drawing but neither moves nor deletes it', () => {
    engine.setDrawings([{ ...line(), locked: true }]);
    drag([155, 275], [205, 200]);
    expect(engine.selection()).toEqual(['a']);
    expect(engine.removeSelected()).toBe(false);
    expect(edits).toHaveLength(0);
  });

  it('keeps every drawing still and in place while Lock all is on', () => {
    engine.setDrawings([line()]);
    engine.setSettings({ lockAll: true });
    drag([155, 275], [205, 200]);
    expect(engine.removeSelected()).toBe(false);
    expect(edits).toHaveLength(0);
  });

  it('deletes the selected drawings', () => {
    engine.setDrawings([line(), given('b', 'horizontal-line', [[5, 100]])]);
    engine.select(['a']);
    expect(engine.removeSelected()).toBe(true);
    expect(lastEdit().map((drawing) => drawing.id)).toEqual(['b']);
    expect(engine.selection()).toEqual([]);
  });

  it('erases the drawing the eraser clicks', () => {
    engine.setDrawings([line()]);
    engine.setSettings({ cursor: 'eraser' });
    click(155, 275);
    expect(lastEdit()).toEqual([]);
  });

  it('moves a horizontal line only in price and a vertical line only in time', () => {
    engine.setDrawings([
      given('h', 'horizontal-line', [[10, 100]]),
      given('v', 'vertical-line', [[40, 100]]),
    ]);
    drag([555, 400], [575, 380]);
    drag([405, 250], [455, 200]);
    const [h, v] = lastEdit();
    expect(h?.points).toEqual([{ time: at(10), price: 120 }]);
    expect(v?.points).toEqual([{ time: at(45), price: 100 }]);
  });

  it('drops a selection whose drawing is gone', () => {
    engine.setDrawings([line()]);
    engine.select(['a']);
    engine.setDrawings([]);
    expect(engine.selection()).toEqual([]);
    expect(selections.at(-1)).toEqual([]);
  });
});

describe('several drawings at once (D3a)', () => {
  // a: bars 10 to 20, prices 200 to 250 (its middle at x 155, y 275); b: bars 40 to 50, prices
  // 100 to 150 (x 405 to 505, y 400 to 350); r on the RSI pane: bars 10 to 20, values 30 to 50.
  const a = () =>
    given('a', 'trend-line', [
      [10, 200],
      [20, 250],
    ]);
  const b = (options: Partial<Drawing> = {}) =>
    given(
      'b',
      'trend-line',
      [
        [40, 100],
        [50, 150],
      ],
      options,
    );
  const r = () => ({
    ...given('r', 'trend-line', [
      [10, 30],
      [20, 50],
    ]),
    pane: 'rsi',
  });

  it('adds a drawing to the selection with Ctrl/⌘ + click, and takes it out again', () => {
    engine.setDrawings([a(), b({ locked: true })]);
    click(155, 275);
    click(455, 375, { mod: true });
    expect(engine.selection()).toEqual(['a', 'b']);
    click(155, 275, { mod: true });
    expect(engine.selection()).toEqual(['b']);
    expect(edits).toHaveLength(0);
  });

  it('selects one of several alone on a plain click', () => {
    engine.setDrawings([a(), b()]);
    engine.select(['a', 'b']);
    click(155, 275);
    expect(engine.selection()).toEqual(['a']);
  });

  it('selects what a Ctrl/⌘ box touches, adding it to the selection', () => {
    engine.setDrawings([a(), b(), given('c', 'horizontal-line', [[5, 50]])]);
    engine.select(['c']);
    expect(engine.pointerDown(input(90, 240, { mod: true }))).toBe(true);
    engine.pointerMove(input(300, 300, { mod: true }), true);
    expect(engine.selectionBox(0)).toEqual({ left: 90, top: 240, right: 300, bottom: 300 });
    expect(engine.selectionBox(1)).toBeNull();
    expect(host.panning.at(-1)).toBe(false);
    engine.pointerMove(input(520, 410, { mod: true }), true);
    engine.pointerUp(input(520, 410, { mod: true }));
    expect(engine.selection()).toEqual(['a', 'b', 'c']);
    expect(engine.selectionBox(0)).toBeNull();
    expect(host.panning.at(-1)).toBe(true);
    expect(edits).toHaveLength(0);
  });

  it('takes only what the box touches, and nothing on a Ctrl/⌘ click on no drawing', () => {
    engine.setDrawings([a(), b()]);
    drag([90, 240], [260, 310], { mod: true });
    expect(engine.selection()).toEqual(['a']);
    click(700, 50, { mod: true });
    expect(engine.selection()).toEqual(['a']);
  });

  it('lets go of a box on Escape, the selection as it was', () => {
    engine.setDrawings([a(), b()]);
    engine.select(['b']);
    engine.pointerDown(input(90, 240, { mod: true }));
    engine.pointerMove(input(260, 310, { mod: true }), true);
    expect(engine.cancel()).toBe(true);
    engine.pointerUp(input(260, 310, { mod: true }));
    expect(engine.selection()).toEqual(['b']);
    expect(engine.selectionBox(0)).toBeNull();
  });

  it('moves every selected drawing together, by the same bars and pixels on their own panes', () => {
    engine.setDrawings([a(), b({ locked: true }), r()]);
    engine.select(['a', 'b', 'r']);
    engine.pointerDown(input(155, 275));
    engine.pointerMove(input(175, 255), true);
    expect(engine.activeIds()).toEqual(new Set(['a', 'r']));
    engine.pointerUp(input(175, 255));
    const [movedA, keptB, movedR] = lastEdit();
    expect(movedA?.points).toEqual([
      { time: at(12), price: 220 },
      { time: at(22), price: 270 },
    ]);
    // A locked one stays where it is.
    expect(keptB).toEqual(b({ locked: true }));
    // 20 px up on the RSI pane is 10 of its values.
    expect(movedR?.points).toEqual([
      { time: at(12), price: 40 },
      { time: at(22), price: 60 },
    ]);
    expect(engine.selection()).toEqual(['a', 'b', 'r']);
  });

  it('clones every selected drawing with Ctrl/⌘ + drag, selecting the copies', () => {
    engine.setDrawings([a(), b()]);
    engine.select(['a', 'b']);
    drag([155, 275], [175, 255], { mod: true });
    const [keptA, keptB, copyA, copyB] = lastEdit();
    expect([keptA, keptB]).toEqual([a(), b()]);
    expect(copyA?.id).toBe('n1');
    expect(copyA?.points[0]).toEqual({ time: at(12), price: 220 });
    expect(copyB?.id).toBe('n2');
    expect(copyB?.points[0]).toEqual({ time: at(42), price: 120 });
    expect(engine.selection()).toEqual(['n1', 'n2']);
  });

  it('clones only the drawing pressed when it isn’t one of those selected', () => {
    engine.setDrawings([a(), b()]);
    engine.select(['b']);
    drag([155, 275], [175, 255], { mod: true });
    expect(lastEdit().map((drawing) => drawing.id)).toEqual(['a', 'b', 'n1']);
    expect(engine.selection()).toEqual(['n1']);
  });

  it('holds a drag with Shift to across, or to up and down, the way the pointer went further', () => {
    engine.setDrawings([a()]);
    drag([155, 275], [195, 265], { shift: true });
    expect(lastEdit()[0]?.points).toEqual([
      { time: at(14), price: 200 },
      { time: at(24), price: 250 },
    ]);
    engine.setDrawings([a()]);
    drag([155, 275], [165, 235], { shift: true });
    expect(lastEdit()[0]?.points).toEqual([
      { time: at(10), price: 240 },
      { time: at(20), price: 290 },
    ]);
  });

  it('moves the selection with the arrow keys, a bar across or a pixel up or down', () => {
    engine.setDrawings([a(), b({ locked: true })]);
    expect(engine.nudge(1, 0)).toBe(false);
    engine.select(['a', 'b']);
    expect(engine.nudge(1, 0)).toBe(true);
    expect(engine.nudge(0, -1)).toBe(true);
    const [movedA, keptB] = lastEdit();
    expect(movedA?.points).toEqual([
      { time: at(11), price: 201 },
      { time: at(21), price: 251 },
    ]);
    expect(keptB).toEqual(b({ locked: true }));
    // Lock all: the keys still belong to the selection, but nothing moves.
    engine.setSettings({ lockAll: true });
    expect(engine.nudge(1, 0)).toBe(true);
    expect(edits).toHaveLength(2);
  });

  it('gives a right-click’s drawing, selecting it unless it’s one of those selected', () => {
    engine.setDrawings([a(), b()]);
    expect(engine.contextAt(input(155, 275))).toBe('a');
    expect(engine.selection()).toEqual(['a']);
    engine.select(['a', 'b']);
    expect(engine.contextAt(input(455, 375))).toBe('b');
    expect(engine.selection()).toEqual(['a', 'b']);
    expect(engine.contextAt(input(700, 50))).toBeNull();
    engine.setSettings({ tool: 'trend-line' });
    expect(engine.contextAt(input(155, 275))).toBeNull();
  });

  it('opens the menu on a Mac’s Ctrl + click, its right-click, leaving the selection alone', () => {
    engine.setDrawings([a(), b()]);
    engine.select(['b']);
    // The press comes first, with Ctrl: it would add a to the selection on its release.
    engine.pointerDown(input(155, 275, { mod: true }));
    expect(engine.contextAt(input(155, 275, { mod: true }))).toBe('a');
    engine.pointerUp(input(155, 275, { mod: true }));
    expect(engine.selection()).toEqual(['a']);
    expect(host.panning.at(-1)).toBe(true);
    // On no drawing, the box it began goes too.
    engine.pointerDown(input(700, 50, { mod: true }));
    expect(engine.contextAt(input(700, 50, { mod: true }))).toBeNull();
    expect(engine.selectionBox(0)).toBeNull();
  });

  it('lets a selection go on a plain press elsewhere, all of it', () => {
    engine.setDrawings([a(), b()]);
    engine.select(['a', 'b']);
    expect(engine.pointerDown(input(700, 50))).toBe(false);
    expect(engine.selection()).toEqual([]);
  });
});

describe('what shows', () => {
  it('runs a ray from its first point through its second to the pane’s edge', () => {
    engine.setDrawings([
      given('r', 'ray', [
        [10, 200],
        [20, 250],
      ]),
    ]);
    const [segment] = engine.shapes(0)[0]?.lines ?? [];
    // Rising half a price a pixel, it leaves through the top edge.
    expect(segment?.[0]).toEqual({ x: 105, y: 300 });
    expect(segment?.[1]?.x).toBeCloseTo(713, 9);
    expect(segment?.[1]?.y).toBeCloseTo(-4, 9);
  });

  it('places a point past the last bar at the interval’s length', () => {
    engine.setDrawings([
      given('f', 'trend-line', [
        [90, 200],
        [104, 250],
      ]),
    ]);
    expect(engine.shapes(0)[0]?.points[1]).toEqual({ x: 1_045, y: 250 });
  });

  it('crosses every pane with a vertical line, but gives it a handle on its own only', () => {
    engine.setDrawings([{ ...given('v', 'vertical-line', [[10, 50]]), pane: 'rsi' }]);
    engine.select(['v']);
    const [onPrice] = engine.shapes(0);
    const [onRsi] = engine.shapes(1);
    expect(onPrice?.own).toBe(false);
    expect(onPrice?.handles).toEqual([]);
    expect(onRsi?.handles).toEqual([{ x: 105, y: 180, point: 0, square: true }]);
  });

  it('keeps a vertical line on its own pane while its Extend is off, as TradingView', () => {
    // Its Help Center images (2025): "Extend off" in its own pane (docs/SPEC.md §11 item 304).
    const line = { ...given('v', 'vertical-line', [[10, 50]]), pane: 'rsi' };
    line.style.extendPanes = false;
    engine.setDrawings([line]);
    expect(engine.shapes(0)).toEqual([]);
    expect(engine.shapes(1).map((shape) => shape.own)).toEqual([true]);
    expect(engine.hitTest(0, 105, 100)).toBeNull();
    expect(engine.hitTest(1, 105, 100)?.id).toBe('v');
  });

  it('shows nothing of a drawing whose indicator pane is gone', () => {
    engine.setDrawings([{ ...given('m', 'vertical-line', [[10, 50]]), pane: 'macd' }]);
    expect(engine.shapes(0)).toEqual([]);
    expect(engine.shapes(1)).toEqual([]);
  });

  it('hides every drawing with Hide all, and a hidden one on its own', () => {
    const line = given('a', 'trend-line', [
      [10, 200],
      [20, 250],
    ]);
    engine.setDrawings([line, given('b', 'horizontal-line', [[5, 100]], { hidden: true })]);
    expect(engine.shapes(0).map((shape) => shape.drawing.id)).toEqual(['a']);
    engine.setSettings({ hideAll: true });
    expect(engine.shapes(0)).toEqual([]);
    expect(engine.hitTest(0, 155, 275)).toBeNull();
  });

  it('shows a drawing only on the intervals its Visibility tab leaves on', () => {
    const line = given('a', 'trend-line', [
      [10, 200],
      [20, 250],
    ]);
    line.visibility.minutes = { on: true, from: 5, to: 59 };
    engine.setDrawings([line]);
    expect(engine.shapes(0)).toEqual([]);
    host.interval = { unit: 'minute', count: 5 };
    expect(engine.shapes(0)).toHaveLength(1);
  });

  it('shows a hovered drawing’s handles unless it’s locked, and marks the handle under the pointer', () => {
    engine.setDrawings([
      given('a', 'trend-line', [
        [10, 200],
        [20, 250],
      ]),
    ]);
    engine.pointerMove(input(155, 275), false);
    const [shape] = engine.shapes(0);
    expect(shape && engine.showsHandles(shape.drawing)).toBe(true);
    engine.pointerMove(input(108, 302), false);
    expect(engine.hoveredHandle()).toEqual({ id: 'a', point: 0 });
    engine.setDrawings([
      given(
        'a',
        'trend-line',
        [
          [10, 200],
          [20, 250],
        ],
        { locked: true },
      ),
    ]);
    engine.pointerMove(input(155, 275), false);
    const [locked] = engine.shapes(0);
    expect(locked && engine.showsHandles(locked.drawing)).toBe(false);
  });

  it('puts an arrow at an end that has one', () => {
    const line = given('a', 'trend-line', [
      [10, 200],
      [20, 250],
    ]);
    line.style.rightEnd = 'arrow';
    engine.setDrawings([line]);
    expect(engine.shapes(0)[0]?.arrows).toEqual([
      [
        { x: 205, y: 250 },
        { x: 105, y: 300 },
      ],
    ]);
  });

  it('keeps an end’s arrow at its point when the line extends past it, as TradingView’s', () => {
    const line = given('a', 'trend-line', [
      [10, 200],
      [20, 250],
    ]);
    line.style = {
      ...line.style,
      leftEnd: 'arrow',
      rightEnd: 'arrow',
      extendLeft: true,
      extendRight: true,
    };
    engine.setDrawings([line]);
    const [shape] = engine.shapes(0);
    expect(shape?.arrows).toEqual([
      [
        { x: 105, y: 300 },
        { x: 205, y: 250 },
      ],
      [
        { x: 205, y: 250 },
        { x: 105, y: 300 },
      ],
    ]);
    // The line itself runs on to the pane's edges.
    const [segment] = shape?.lines ?? [];
    expect(segment && Math.min(segment[0].x, segment[1].x)).toBeLessThan(0);
  });
});

describe('the chart around it', () => {
  it('pauses the chart’s panning while a drawing is drawn or dragged, and gives it back', () => {
    engine.setSettings({ tool: 'trend-line' });
    drag([105, 300], [205, 250]);
    expect(host.panning).toEqual([false, true]);
    drag([155, 275], [175, 255]);
    expect(host.panning).toEqual([false, true, false, true]);
  });

  it('leaves the chart to pan from where no drawing is', () => {
    engine.setDrawings([
      given('a', 'trend-line', [
        [10, 200],
        [20, 250],
      ]),
    ]);
    expect(engine.pointerDown(input(600, 50))).toBe(false);
    engine.pointerUp(input(600, 50));
    expect(host.panning).toEqual([]);
  });

  it('shows a crosshair while drawing, a pointer over a drawing, and the mode’s cursor else', () => {
    engine.setDrawings([
      given('a', 'trend-line', [
        [10, 200],
        [20, 250],
      ]),
    ]);
    engine.setSettings({ cursor: 'arrow' });
    expect(host.cursor).toBe('default');
    engine.pointerMove(input(155, 275), false);
    expect(host.cursor).toBe('pointer');
    engine.setSettings({ cursor: 'eraser' });
    expect(host.cursor).toBe('eraser');
    engine.pointerMove(input(600, 50), false);
    expect(host.cursor).toBe('eraser');
    engine.setSettings({ cursor: 'dot' });
    expect(host.cursor).toBe('dot');
    engine.setSettings({ cursor: 'cross' });
    expect(host.cursor).toBe('crosshair');
    engine.setSettings({ tool: 'ray' });
    engine.pointerMove(input(155, 275), false);
    expect(host.cursor).toBe('crosshair');
  });
});

describe('a tool’s last style (D3b)', () => {
  /** The app's last styles: a trend line red, 4 px, dashed, with text the new one mustn't take. */
  const red = () => {
    const style = defaultDrawingStyle('trend-line');
    style.color = '#F23645';
    style.width = 4;
    style.lineStyle = 'dashed';
    style.text.value = 'not carried';
    return style;
  };
  const withLastStyles = (styles: Partial<Record<DrawingTool, DrawingStyle>>) => {
    engine = new DrawingEngine(host, {
      onEdit: (drawings) => edits.push(drawings),
      newId: () => `n${++ids}`,
      styleOf: (tool) => styles[tool],
    });
  };

  it('gives a new drawing the style the app has for its tool, without its text', () => {
    withLastStyles({ 'trend-line': red() });
    engine.setSettings({ tool: 'trend-line', keepDrawing: true });
    click(105, 300);
    // The line being placed shows in it too.
    engine.pointerMove(input(205, 250), false);
    expect(engine.shapes(0)[0]?.drawing.style.color).toBe('#F23645');
    click(205, 250);
    const style = lastEdit()[0]?.style;
    expect(style).toEqual({ ...red(), text: { ...red().text, value: '' } });
    // Another tool, with none, starts from its defaults.
    engine.setSettings({ tool: 'ray' });
    click(105, 200);
    click(205, 150);
    expect(lastEdit()[1]?.style).toEqual(defaultDrawingStyle('ray'));
  });

  it('shows a three-point tool’s first line in its last look', () => {
    const wide = defaultDrawingStyle('parallel-channel');
    wide.color = '#089981';
    wide.width = 3;
    withLastStyles({ 'parallel-channel': wide });
    engine.setSettings({ tool: 'parallel-channel' });
    click(105, 200);
    engine.pointerMove(input(305, 100), false);
    const preview = engine.shapes(0).find((shape) => shape.drawing.id === 'preview');
    expect([preview?.drawing.style.color, preview?.drawing.style.width]).toEqual(['#089981', 3]);
    click(305, 100);
    click(205, 190);
    expect(lastEdit()[0]?.style).toEqual(wide);
  });

  it('keeps no hold on the app’s style: a later change to it leaves the drawing as drawn', () => {
    const style = red();
    withLastStyles({ 'trend-line': style });
    engine.setSettings({ tool: 'trend-line' });
    click(105, 300);
    click(205, 250);
    style.color = '#000000';
    style.levels.push({
      coeff: 1,
      visible: true,
      color: '#000000',
      width: 1,
      lineStyle: 'solid',
      text: '',
    });
    expect(lastEdit()[0]?.style.color).toBe('#F23645');
    expect(lastEdit()[0]?.style.levels).toEqual([]);
  });
});

describe('channels and pitchforks (D2)', () => {
  const shapeOf = (id: string) => engine.shapes(0).find((shape) => shape.drawing.id === id);

  it('places a parallel channel with three clicks, its third point kept at the first’s bar', () => {
    engine.setSettings({ tool: 'parallel-channel' });
    click(105, 200);
    engine.pointerMove(input(305, 100), false);
    // Until its second point is down, it shows as its first line, in its color.
    const preview = engine.shapes(0).find((shape) => shape.drawing.id === 'preview');
    expect([preview?.drawing.tool, preview?.drawing.style.color]).toEqual([
      'trend-line',
      '#2962FF',
    ]);
    click(305, 100);
    expect(edits).toHaveLength(0);
    expect(engine.debug().placing?.index).toBe(2);
    engine.pointerMove(input(205, 190), false);
    click(205, 190);
    // 40 px under the first line at bar 20: kept 40 under it at bar 10, at 300 − 40.
    expect(lastEdit()[0]?.points).toEqual([
      { time: at(10), price: 300 },
      { time: at(30), price: 400 },
      { time: at(10), price: 260 },
    ]);
    expect(toolDone).toBe(1);
  });

  it('places a channel’s first line in one drag, then its third point with a click', () => {
    engine.setSettings({ tool: 'parallel-channel' });
    drag([105, 200], [305, 100]);
    expect(edits).toHaveLength(0);
    expect(engine.debug().placing?.index).toBe(2);
    engine.pointerMove(input(205, 190), false);
    click(205, 190);
    expect(lastEdit()[0]?.points.map((point) => point.price)).toEqual([300, 400, 260]);
  });

  it('places a pitchfork’s three points where they’re clicked', () => {
    engine.setSettings({ tool: 'pitchfork' });
    click(105, 300);
    click(205, 100);
    click(305, 200);
    expect(lastEdit()[0]?.points).toEqual([
      { time: at(10), price: 200 },
      { time: at(20), price: 400 },
      { time: at(30), price: 300 },
    ]);
  });

  it('draws no channel whose first line’s two points are in one place', () => {
    engine.setSettings({ tool: 'parallel-channel' });
    click(105, 200);
    click(105, 200);
    click(205, 150);
    expect(edits).toHaveLength(0);
    expect(toolDone).toBe(1);
  });

  it('marks a parallel channel’s four corners on the axes', () => {
    engine.setDrawings([
      given('c', 'parallel-channel', [
        [10, 300],
        [30, 400],
        [10, 260],
      ]),
    ]);
    expect(shapeOf('c')?.axis.map((point) => [point.price, point.time])).toEqual([
      [300, at(10)],
      [400, at(30)],
      [260, at(10)],
      [360, at(30)],
    ]);
  });

  it('sets a parallel channel’s width by its second line’s middle handle', () => {
    engine.setDrawings([
      given('c', 'parallel-channel', [
        [10, 300],
        [30, 400],
        [10, 260],
      ]),
    ]);
    engine.select(['c']);
    // The second line's middle sits at bar 20, 40 px under the first line's (y 150).
    drag([205, 190], [205, 170]);
    expect(lastEdit()[0]?.points).toEqual([
      { time: at(10), price: 300 },
      { time: at(30), price: 400 },
      { time: at(10), price: 280 },
    ]);
  });

  it('keeps a parallel channel’s width when its first point moves', () => {
    engine.setDrawings([
      given('c', 'parallel-channel', [
        [10, 300],
        [30, 400],
        [10, 260],
      ]),
    ]);
    engine.select(['c']);
    drag([105, 200], [125, 180]);
    expect(lastEdit()[0]?.points).toEqual([
      { time: at(12), price: 320 },
      { time: at(30), price: 400 },
      { time: at(12), price: 280 },
    ]);
  });

  it('moves only a flat top/bottom’s flat price by its flat line’s handle', () => {
    engine.setDrawings([
      given('f', 'flat-top-bottom', [
        [10, 300],
        [30, 400],
        [30, 240],
      ]),
    ]);
    engine.select(['f']);
    drag([105, 260], [155, 280]);
    expect(lastEdit()[0]?.points).toEqual([
      { time: at(10), price: 300 },
      { time: at(30), price: 400 },
      { time: at(30), price: 220 },
    ]);
  });

  it('mirrors a disjoint channel’s second line’s start onto its first point', () => {
    engine.setDrawings([
      given('d', 'disjoint-channel', [
        [10, 300],
        [30, 400],
        [30, 240],
      ]),
    ]);
    engine.select(['d']);
    // Its second line runs from (105, 160) to (305, 260), the first's mirror.
    drag([105, 160], [105, 150]);
    expect(lastEdit()[0]?.points[0]).toEqual({ time: at(10), price: 290 });
    const start = shapeOf('d')?.handles.find((handle) => handle.point === 3);
    expect([start?.x, start?.y]).toEqual([105, 150]);
  });

  it('takes a click inside a channel’s background, but not inside a pitchfork’s', () => {
    engine.setDrawings([
      given('c', 'parallel-channel', [
        [10, 300],
        [30, 400],
        [10, 260],
      ]),
      given('p', 'pitchfork', [
        [50, 200],
        [60, 400],
        [70, 300],
      ]),
    ]);
    // Between the channel's first line (y 175 at bar 15) and its middle level (y 195).
    expect(engine.pointerDown(input(155, 185))).toBe(true);
    engine.pointerUp(input(155, 185));
    expect(engine.selection()).toEqual(['c']);
    // Inside the pitchfork's band between its median and its 0.5 level, off every line.
    const p = shapeOf('p');
    const band = p?.fills[0]?.points;
    expect(band).toBeDefined();
    const [a, b, c, d] = band ?? [];
    const inside = {
      x: ((a?.x ?? 0) + (b?.x ?? 0) + (c?.x ?? 0) + (d?.x ?? 0)) / 4,
      y: ((a?.y ?? 0) + (b?.y ?? 0) + (c?.y ?? 0) + (d?.y ?? 0)) / 4,
    };
    expect(engine.hitTest(0, inside.x, inside.y)).toBeNull();
  });

  it('fits a regression trend to the closes between its bars, its handles on the line', () => {
    engine.setSettings({ tool: 'regression-trend' });
    click(105, 300);
    click(305, 300);
    const [drawing] = lastEdit();
    expect(drawing?.points.map((point) => point.time)).toEqual([at(10), at(30)]);
    const shape = shapeOf(drawing?.id ?? '');
    // Closes 105 + i: a straight line from 115 at bar 10 to 135 at bar 30, no spread.
    expect(shape?.lines).toEqual([
      [
        { x: 105, y: 385 },
        { x: 305, y: 365 },
      ],
    ]);
    expect(shape?.handles.map(({ x, y, point }) => [x, y, point])).toEqual([
      [105, 385, 0],
      [305, 365, 1],
    ]);
    expect(shape?.label?.text).toBe('1');
    expect(shape?.axis.map((point) => point.price)).toEqual([115, 135]);
  });

  it('draws a regression trend only on the price pane', () => {
    engine.setSettings({ tool: 'regression-trend' });
    engine.pointerDown(input(105, 100, { pane: 1 }));
    engine.pointerUp(input(105, 100, { pane: 1 }));
    expect(engine.debug().placing).toBeNull();
    expect(edits).toHaveLength(0);
  });

  it('asks for the history a regression trend needs, and is worked out only once it’s all in', () => {
    engine.setDrawings([
      given('r', 'regression-trend', [
        [-20, 0],
        [10, 0],
      ]),
    ]);
    expect(host.asked).toEqual([20]);
    // Until then, only a line between its points: nothing worked out from part of its bars.
    expect(shapeOf('r')?.looks).toEqual([]);
    expect(shapeOf('r')?.label).toBeNull();
    // The exchange has none older: it's worked out on the bars there are.
    host.ended = true;
    engine.barsChanged();
    expect(host.asked).toEqual([20]);
    expect(shapeOf('r')?.axis.map((point) => point.price)).toEqual([105, 115]);
  });

  it('follows a live tick on its last bar, though nothing else changed', () => {
    host.series = BARS.slice();
    engine.setDrawings([
      given('r', 'regression-trend', [
        [90, 0],
        [99, 0],
      ]),
    ]);
    // Closes rising one a bar: a perfect line, Pearson's R 1.
    expect(shapeOf('r')?.label?.text).toBe('1');
    const last = host.series[99] as Bar;
    host.series[99] = { ...last, close: last.close - 50 };
    expect(shapeOf('r')?.label?.text).not.toBe('1');
  });

  it('asks for no more than its limit of history', () => {
    engine.setDrawings([
      given('r', 'regression-trend', [
        [-60_000, 0],
        [10, 0],
      ]),
    ]);
    expect(host.asked).toEqual([]);
  });
});

describe('hidden drawings (D3c)', () => {
  it('leave the selection when hidden, and can’t be selected while they are', () => {
    const a = given('a', 'trend-line', [
      [10, 200],
      [20, 250],
    ]);
    const b = given('b', 'ray', [
      [30, 200],
      [40, 250],
    ]);
    engine.setDrawings([a, b]);
    engine.select(['a', 'b']);
    expect(engine.selection()).toEqual(['a', 'b']);
    engine.setDrawings([{ ...a, hidden: true }, b]);
    expect(engine.selection()).toEqual(['b']);
    engine.select(['a', 'b']);
    expect(engine.selection()).toEqual(['b']);
    // Shown again, it can be selected again.
    engine.setDrawings([a, b]);
    engine.select(['a']);
    expect(engine.selection()).toEqual(['a']);
  });
});

describe('the geometric shapes (D4a)', () => {
  it('places a rectangle by two clicks at its opposite corners, or by a drag', () => {
    engine.setSettings({ tool: 'rectangle' });
    click(105, 300);
    click(205, 250);
    expect(lastEdit()[0]?.points).toEqual([
      { time: at(10), price: 200 },
      { time: at(20), price: 250 },
    ]);
    engine.setSettings({ tool: 'rectangle' });
    drag([305, 300], [405, 200]);
    expect(lastEdit()[1]?.points).toEqual([
      { time: at(30), price: 200 },
      { time: at(40), price: 300 },
    ]);
  });

  it('makes a square of a rectangle with Shift, as wide as the pointer is across', () => {
    engine.setSettings({ tool: 'rectangle' });
    click(105, 300);
    click(207, 280, { shift: true });
    // 100 px across (bar 20), so 100 px up: price 300.
    expect(lastEdit()[0]?.points).toEqual([
      { time: at(10), price: 200 },
      { time: at(20), price: 300 },
    ]);
  });

  it('places a rotated rectangle, an arc and a triangle by three clicks, first as a line', () => {
    for (const tool of ['rotated-rectangle', 'arc', 'triangle'] as const) {
      engine.setSettings({ tool });
      click(105, 300);
      engine.pointerMove(input(205, 300), false);
      expect(engine.shapes(0).at(-1)?.drawing.tool).toBe('trend-line');
      click(205, 300);
      engine.pointerMove(input(155, 350), false);
      expect(engine.shapes(0).at(-1)?.drawing.tool).toBe(tool);
      click(155, 350);
      expect(lastEdit().at(-1)?.points).toEqual([
        { time: at(10), price: 200 },
        { time: at(20), price: 200 },
        { time: at(15), price: 150 },
      ]);
    }
  });

  it('finishes an ellipse at its second click with Shift held, a circle', () => {
    engine.setSettings({ tool: 'ellipse' });
    click(105, 300);
    click(205, 300, { shift: true });
    expect(engine.debug().placing).toBeNull();
    // Its other axis as long as its first: 50 px below the middle.
    expect(lastEdit()[0]?.points).toEqual([
      { time: at(10), price: 200 },
      { time: at(20), price: 200 },
      { time: at(15), price: 150 },
    ]);
  });

  it('places a curve by its two ends, its bend point worked out from them', () => {
    engine.setSettings({ tool: 'curve' });
    click(105, 300);
    engine.pointerMove(input(305, 300), false);
    // It shows whole while its second end follows the pointer.
    expect(engine.shapes(0).at(-1)?.drawing.points).toHaveLength(3);
    click(305, 300);
    // On the curve, 7.5% of its 200 px off its middle, a quarter turn round: 15 px down (D4b).
    expect(lastEdit()[0]?.points).toEqual([
      { time: at(10), price: 200 },
      { time: at(30), price: 200 },
      { time: at(20), price: 185 },
    ]);
    engine.setSettings({ tool: 'double-curve' });
    click(105, 300);
    click(405, 300);
    // A third and two thirds of the way along, 10% of its 300 px off: 30 px down.
    expect(lastEdit()[1]?.points).toEqual([
      { time: at(10), price: 200 },
      { time: at(40), price: 200 },
      { time: at(20), price: 170 },
      { time: at(30), price: 170 },
    ]);
  });

  it('leaves Shift out of a triangle’s second point', () => {
    engine.setSettings({ tool: 'triangle' });
    click(105, 300);
    engine.pointerMove(input(203, 281, { shift: true }), false);
    expect(engine.debug().placing?.points[1]).toEqual({ time: at(20), price: 219 });
  });

  it('takes a line under a filled shape before the shape, and the shape inside it elsewhere', () => {
    engine.setDrawings([
      given('line', 'trend-line', [
        [10, 200],
        [50, 200],
      ]),
      given('box', 'rectangle', [
        [5, 250],
        [60, 150],
      ]),
    ]);
    expect(engine.hitTest(0, 255, 300)).toEqual({ id: 'line', handle: null });
    expect(engine.hitTest(0, 255, 330)).toEqual({ id: 'box', handle: null });
    // Outside it, nothing.
    expect(engine.hitTest(0, 700, 330)).toBeNull();
  });

  it('lets a press through an arc’s background, taking its line', () => {
    engine.setDrawings([
      given('arc', 'arc', [
        [10, 200],
        [50, 200],
        [30, 100],
      ]),
    ]);
    expect(engine.hitTest(0, 305, 320)).toBeNull();
    expect(engine.hitTest(0, 305, 400)).toEqual({ id: 'arc', handle: null });
  });

  it('drags a rectangle’s corner and its edge’s middle by their own rules', () => {
    engine.setDrawings([
      given('box', 'rectangle', [
        [10, 200],
        [30, 100],
      ]),
    ]);
    engine.select(['box']);
    // Corner 1 is the second point's bar at the first point's price.
    drag([305, 300], [405, 250]);
    expect(lastEdit()[0]?.points).toEqual([
      { time: at(10), price: 250 },
      { time: at(40), price: 100 },
    ]);
    // The middle of the second point's column moves only it.
    drag([405, 325], [455, 999]);
    expect(lastEdit()[0]?.points).toEqual([
      { time: at(10), price: 250 },
      { time: at(45), price: 100 },
    ]);
  });

  it('moves a circle whole from its centre, and turns its edge point at 45° with Shift', () => {
    engine.setDrawings([
      given('ring', 'circle', [
        [20, 200],
        [25, 200],
      ]),
    ]);
    engine.select(['ring']);
    drag([205, 300], [305, 250]);
    expect(lastEdit()[0]?.points).toEqual([
      { time: at(30), price: 250 },
      { time: at(35), price: 250 },
    ]);
    // 100 px across and 90 up: turned to 45°, as far up as across.
    drag([355, 250], [404, 160], { shift: true });
    const [, edge] = lastEdit()[0]?.points ?? [];
    expect(edge).toEqual({ time: at(40), price: 350 });
  });

  it('makes nothing of a shape whose points lie in one place', () => {
    engine.setSettings({ tool: 'circle' });
    click(105, 300);
    click(105, 300);
    expect(edits).toHaveLength(0);
    engine.setSettings({ tool: 'triangle' });
    click(105, 300);
    click(105, 300);
    click(105, 300);
    expect(edits).toHaveLength(0);
    // Only when all three meet: two corners in one place and the third elsewhere still make one,
    // as a pitchfork's points do.
    engine.setSettings({ tool: 'triangle' });
    click(105, 300);
    click(105, 300);
    click(205, 250);
    expect(edits).toHaveLength(1);
  });

  it('keeps a square as a rectangle’s corner is dragged with Shift, the corner across staying', () => {
    engine.setDrawings([
      given('box', 'rectangle', [
        [10, 200],
        [30, 100],
      ]),
    ]);
    engine.select(['box']);
    // Corner 2, the second point, 150 px left of where it was and 10 px down: as tall as wide.
    drag([305, 400], [255, 410], { shift: true });
    expect(lastEdit()[0]?.points).toEqual([
      { time: at(10), price: 200 },
      { time: at(25), price: 50 },
    ]);
  });

  it('takes a shape into a Ctrl/⌘ box that crosses only its outline', () => {
    const ring = given('ring', 'circle', [
      [30, 200],
      [40, 200],
    ]);
    ring.style.fill.on = false;
    engine.setDrawings([ring]);
    // Round the top of the ring, its centre and edge point outside the box.
    drag([290, 190], [320, 210], { mod: true });
    expect(engine.selection()).toEqual(['ring']);
  });
});

describe('the Path, Polyline, Brush and Highlighter (D4b)', () => {
  it('places a path click by click, its next point following the pointer, finished by a double-click', () => {
    engine.setSettings({ tool: 'path' });
    click(105, 300);
    click(205, 250);
    engine.pointerMove(input(305, 300), false);
    expect(engine.debug().placing?.points).toEqual([
      { time: at(10), price: 200 },
      { time: at(20), price: 250 },
      { time: at(30), price: 200 },
    ]);
    // A double-click: its first click places the point, its second, on it, finishes the path.
    click(305, 300);
    expect(edits).toHaveLength(0);
    engine.pointerDown(input(306, 301));
    expect(engine.pointerUp(input(306, 301))).toBe(true);
    const [path] = lastEdit();
    expect(path).toMatchObject({ tool: 'path', closed: false });
    expect(path?.points).toEqual([
      { time: at(10), price: 200 },
      { time: at(20), price: 250 },
      { time: at(30), price: 200 },
    ]);
    expect(engine.selection()).toEqual(['n1']);
    expect(toolDone).toBe(1);
  });

  it('finishes a path or polyline on Escape and on a right-click, the point at the pointer left out', () => {
    engine.setSettings({ tool: 'path' });
    click(105, 300);
    click(205, 250);
    engine.pointerMove(input(305, 300), false);
    expect(engine.cancel()).toBe(true);
    expect(lastEdit()[0]?.points).toHaveLength(2);
    expect(toolDone).toBe(1);
    engine.setSettings({ tool: 'polyline' });
    click(105, 300);
    click(205, 250);
    click(305, 300);
    engine.pointerMove(input(405, 250), false);
    expect(engine.rightClick()).toBe(true);
    expect(engine.debug().placing).toBeNull();
    expect(lastEdit()[1]).toMatchObject({ tool: 'polyline', closed: false });
    expect(lastEdit()[1]?.points).toHaveLength(3);
    expect(toolDone).toBe(2);
  });

  it('closes a polyline with a click on its first point once it has three, and fills it', () => {
    engine.setSettings({ tool: 'polyline' });
    click(105, 300);
    click(205, 300);
    click(205, 200);
    engine.pointerDown(input(108, 304));
    expect(engine.debug().placing?.closed).toBe(true);
    expect(engine.pointerUp(input(108, 304))).toBe(true);
    const [shape] = lastEdit();
    expect(shape).toMatchObject({ tool: 'polyline', closed: true });
    expect(shape?.points).toEqual([
      { time: at(10), price: 200 },
      { time: at(20), price: 200 },
      { time: at(20), price: 300 },
    ]);
    const [placed] = engine.shapes(0);
    expect(placed?.paths[0]?.closed).toBe(true);
    expect(placed?.fills).toHaveLength(1);
    // Its inside takes a press, as a shape's does.
    expect(engine.hitTest(0, 180, 270)).toEqual({ id: 'n1', handle: null });
  });

  it('places a point on a polyline’s first with only two placed, and leaves it open', () => {
    engine.setSettings({ tool: 'polyline' });
    click(105, 300);
    click(205, 300);
    click(105, 300);
    expect(engine.debug().placing?.index).toBe(3);
    engine.cancel();
    expect(lastEdit()[0]).toMatchObject({ closed: false });
    expect(lastEdit()[0]?.points).toHaveLength(3);
    // Open, its inside takes no press and it has no background.
    expect(engine.shapes(0)[0]?.fills).toEqual([]);
  });

  it('leaves out a point repeating the one before it, and makes nothing of one place', () => {
    // The strong magnet takes both presses on bar 10 to its high, 120.
    engine.setSettings({ tool: 'path', magnetOn: true, magnet: 'strong' });
    click(105, 381);
    click(105, 360);
    click(305, 300);
    engine.cancel();
    expect(lastEdit()[0]?.points).toEqual([
      { time: at(10), price: 120 },
      { time: at(30), price: 140 },
    ]);
    // A double-click where it starts: nothing.
    engine.setSettings({ tool: 'path', magnetOn: false });
    click(105, 300);
    click(105, 300);
    expect(engine.debug().placing).toBeNull();
    expect(edits).toHaveLength(1);
  });

  it('finishes a path the click its magnet moved, pressed again where it was clicked', () => {
    engine.setSettings({ tool: 'path', magnetOn: true, magnet: 'strong' });
    click(105, 300);
    // Bar 20's nearest price to y = 250 is its high, 130, at y = 370: 120 px from the press.
    click(205, 250);
    click(205, 250);
    expect(lastEdit()[0]?.points).toEqual([
      { time: at(10), price: 120 },
      { time: at(20), price: 130 },
    ]);
  });

  it('has no 45° rule for a path’s points with Shift', () => {
    engine.setSettings({ tool: 'path' });
    click(105, 300);
    engine.pointerMove(input(203, 281, { shift: true }), false);
    expect(engine.debug().placing?.points[1]).toEqual({ time: at(20), price: 219 });
  });

  it('keeps a path’s points when the browser takes the press away', () => {
    engine.setSettings({ tool: 'path' });
    click(105, 300);
    engine.pointerDown(input(205, 250));
    engine.pointerCancel();
    expect(engine.debug().placing?.index).toBe(1);
    click(205, 250);
    expect(engine.debug().placing?.index).toBe(2);
  });

  it('stops a path at the most points a drawing keeps', () => {
    engine.setSettings({ tool: 'path' });
    for (let i = 0; i < MAX_DRAWING_POINTS; i++) click(5 + 20 * (i % 40), 100 + 30 * (i % 2));
    expect(engine.debug().placing).toBeNull();
    expect(lastEdit()[0]?.points.length).toBeLessThanOrEqual(MAX_DRAWING_POINTS);
  });

  it('draws a brush stroke as the pointer goes, between bars, with no magnet, and keeps the tool', () => {
    engine.setSettings({ tool: 'brush', magnetOn: true, magnet: 'strong' });
    engine.pointerDown(input(100, 300));
    // A point each time the pointer is 3 px from the last.
    engine.pointerMove(input(101, 300), true);
    engine.pointerMove(input(103, 300), true);
    engine.pointerMove(input(110, 305), true);
    engine.pointerMove(input(111, 305), true);
    // It shows as it's drawn, with no handles yet.
    const drawn = engine.shapes(0).at(-1);
    expect(drawn?.drawing.tool).toBe('brush');
    expect(drawn?.handles).toEqual([]);
    engine.pointerUp(input(120, 310));
    const [stroke] = lastEdit();
    expect(stroke?.tool).toBe('brush');
    expect(stroke?.points).toEqual([
      { time: at(9.5), price: 200 },
      { time: at(9.8), price: 200 },
      { time: at(10.5), price: 195 },
      { time: at(11.5), price: 190 },
    ]);
    expect(engine.selection()).toEqual(['n1']);
    expect(toolDone).toBe(0);
    // The tool is still chosen: the next stroke.
    drag([300, 200], [400, 250]);
    expect(lastEdit()).toHaveLength(2);
    expect(lastEdit()[1]?.tool).toBe('brush');
  });

  it('makes nothing of a press with a brush that doesn’t move', () => {
    engine.setSettings({ tool: 'highlighter' });
    click(100, 300);
    expect(edits).toHaveLength(0);
    expect(toolDone).toBe(0);
  });

  it('thins a long stroke to the most points a drawing keeps, its ends kept', () => {
    engine.setSettings({ tool: 'highlighter' });
    engine.pointerDown(input(0, 250));
    let x = 0;
    let way = 3;
    for (let i = 0; i < 4_000; i++) {
      if (x + way > 800 || x + way < 0) way = -way;
      x += way;
      engine.pointerMove(input(x, 250 + (i % 7)), true);
    }
    engine.pointerUp(input(x, 250));
    const points = lastEdit()[0]?.points ?? [];
    expect(points.length).toBeLessThanOrEqual(MAX_DRAWING_POINTS);
    expect(points.length).toBeGreaterThan(MAX_DRAWING_POINTS / 4);
    expect(points[0]).toEqual({ time: at(-0.5), price: 250 });
  });

  it('leaves a brush on a right-click, a stroke its press began let go', () => {
    engine.setSettings({ tool: 'brush' });
    expect(engine.rightClick()).toBe(true);
    expect(toolDone).toBe(1);
    // A Mac's Ctrl + click: the press comes first.
    engine.setSettings({ tool: 'highlighter' });
    engine.pointerDown(input(100, 300, { mod: true }));
    expect(engine.rightClick()).toBe(true);
    expect(engine.debug().placing).toBeNull();
    expect(edits).toHaveLength(0);
    expect(toolDone).toBe(2);
    // Any other tool's right-click is the chart's.
    engine.setSettings({ tool: 'trend-line' });
    expect(engine.rightClick()).toBe(false);
  });

  it('moves a stroke whole by either end, as by its line', () => {
    engine.setDrawings([
      given('s', 'brush', [
        [10, 200],
        [12, 210],
        [14, 200],
      ]),
    ]);
    engine.select(['s']);
    expect(engine.hitTest(0, 145, 300)).toEqual({ id: 's', handle: 2 });
    drag([145, 300], [195, 280]);
    expect(lastEdit()[0]?.points).toEqual([
      { time: at(15), price: 220 },
      { time: at(17), price: 230 },
      { time: at(19), price: 220 },
    ]);
  });

  it('marks only the band its points span on the axes, for any number of points', () => {
    engine.setDrawings([
      given('p', 'polyline', [
        [10, 200],
        [20, 250],
        [30, 220],
      ]),
      given('t', 'trend-line', [
        [10, 200],
        [20, 250],
      ]),
    ]);
    const [polyline, line] = engine.shapes(0);
    expect(polyline?.axisLabels).toBe(false);
    expect(polyline?.axis).toHaveLength(3);
    expect(line?.axisLabels).toBe(true);
  });

  it('shows a path’s arrow at its end, and takes a press on its line only', () => {
    engine.setDrawings([
      given('p', 'path', [
        [10, 200],
        [20, 250],
        [30, 200],
      ]),
    ]);
    const [path] = engine.shapes(0);
    expect(path?.arrows).toEqual([
      [
        { x: 305, y: 300 },
        { x: 205, y: 250 },
      ],
    ]);
    expect(engine.hitTest(0, 255, 275)).toEqual({ id: 'p', handle: null });
    expect(engine.hitTest(0, 205, 290)).toBeNull();
  });

  it('keeps each drawing’s shape while it and the view stay, working out only the one placed', () => {
    engine.setDrawings([
      given('line', 'trend-line', [
        [10, 200],
        [20, 250],
      ]),
      given('stroke', 'brush', [
        [30, 200],
        [31, 210],
        [32, 205],
      ]),
    ]);
    const [line, stroke] = engine.shapes(0);
    engine.setSettings({ tool: 'path' });
    click(105, 300);
    engine.pointerMove(input(205, 250), false);
    const placing = engine.shapes(0);
    // The same shapes, and the path being placed after them.
    expect(placing[0]).toBe(line);
    expect(placing[1]).toBe(stroke);
    expect(placing).toHaveLength(3);
    engine.pointerMove(input(305, 250), false);
    expect(engine.shapes(0)[1]).toBe(stroke);
    // A pan: worked out again, where they are now.
    host.shift = 20;
    const panned = engine.shapes(0);
    expect(panned[0]).not.toBe(line);
    expect(panned[0]?.points[0]).toEqual({ x: 125, y: 300 });
    // New bars: again.
    engine.barsChanged();
    expect(engine.shapes(0)[1]).not.toBe(panned[1]);
  });
});

describe('the Arrows (D4c)', () => {
  it('places an Arrow as a trend line, with an arrow at its end, and draws it as a line', () => {
    engine.setSettings({ tool: 'arrow' });
    click(105, 300);
    click(205, 250);
    const [arrow] = lastEdit();
    expect([arrow?.tool, arrow?.style.rightEnd, arrow?.style.leftEnd]).toEqual([
      'arrow',
      'arrow',
      'normal',
    ]);
    const [shape] = engine.shapes(0);
    expect(shape?.segment).toEqual([
      { x: 105, y: 300 },
      { x: 205, y: 250 },
    ]);
    expect(shape?.arrows).toEqual([
      [
        { x: 205, y: 250 },
        { x: 105, y: 300 },
      ],
    ]);
    expect(shape?.bodies).toEqual([]);
    expect(engine.hitTest(0, 155, 275)).toEqual({ id: 'n1', handle: null });
  });

  it('places an Arrow marker from its tail to its tip, Shift holding the tip at 45° steps', () => {
    engine.setSettings({ tool: 'arrow-marker' });
    click(105, 300);
    engine.pointerMove(input(305, 290, { shift: true }), false);
    // Level with its tail: 2° off is held flat.
    expect(engine.debug().placing?.points[1]).toEqual({ time: at(30), price: 200 });
    click(305, 290, { shift: true });
    const [marker] = lastEdit();
    expect(marker?.tool).toBe('arrow-marker');
    expect(marker?.points).toEqual([
      { time: at(10), price: 200 },
      { time: at(30), price: 200 },
    ]);
    const [shape] = engine.shapes(0);
    expect(shape?.bodies).toHaveLength(1);
    expect(shape?.handles.map((h) => [h.x, h.y, h.point])).toEqual([
      [105, 300, 0],
      [305, 300, 1],
    ]);
  });

  it('takes a click inside an Arrow marker’s body, over a line under it', () => {
    const line = given('line', 'trend-line', [
      [10, 200],
      [50, 200],
    ]);
    const marker = given('m', 'arrow-marker', [
      [10, 205],
      [30, 205],
    ]);
    engine.setDrawings([line, marker]);
    // On the line, inside the marker's body: the marker, on top, takes it.
    expect(engine.hitTest(0, 250, 300)).toEqual({ id: 'm', handle: null });
    expect(engine.hitTest(0, 120, 295)).toEqual({ id: 'm', handle: null });
    // On the line past the marker's tip: the line's.
    expect(engine.hitTest(0, 400, 300)).toEqual({ id: 'line', handle: null });
    // Well off both.
    expect(engine.hitTest(0, 250, 340)).toBeNull();
  });

  it('places an Arrow mark with one click at its tip, its handle there', () => {
    engine.setSettings({ tool: 'arrow-mark-down' });
    click(105, 300);
    const [mark] = lastEdit();
    expect([mark?.tool, mark?.points]).toEqual(['arrow-mark-down', [{ time: at(10), price: 200 }]]);
    expect(toolDone).toBe(1);
    const [shape] = engine.shapes(0);
    expect(shape?.handles).toEqual([{ x: 105, y: 300, point: 0, square: false }]);
    // Its body over its tip: a click on its shaft takes it, beside it doesn't.
    expect(engine.hitTest(0, 105, 300 - 17)).toEqual({ id: 'n1', handle: null });
    expect(engine.hitTest(0, 105 + 20, 300 - 17)).toBeNull();
  });

  it('moves an Arrow mark’s one point by its handle, and a marker’s tail by its own', () => {
    const mark = given('up', 'arrow-mark-up', [[10, 200]]);
    const marker = given('m', 'arrow-marker', [
      [40, 300],
      [60, 300],
    ]);
    engine.setDrawings([mark, marker]);
    engine.select(['up']);
    drag([105, 300], [205, 250]);
    expect(lastEdit()[0]?.points).toEqual([{ time: at(20), price: 250 }]);
    engine.select(['m']);
    drag([405, 200], [425, 150]);
    expect(lastEdit()[1]?.points).toEqual([
      { time: at(42), price: 350 },
      { time: at(60), price: 300 },
    ]);
  });

  it('marks a selected marker’s tail and tip, and a mark’s tip, on the axes', () => {
    const mark = given('up', 'arrow-mark-up', [[10, 200]]);
    engine.setDrawings([mark]);
    expect(engine.shapes(0)[0]?.axis).toEqual([{ x: 105, y: 300, price: 200, time: at(10) }]);
  });
});

describe('the Text and typing on the chart (D5a)', () => {
  let typed: [string, Drawing | null][];

  beforeEach(() => {
    typed = [];
    engine = new DrawingEngine(host, {
      onEdit: (drawings) => edits.push(drawings),
      onSelect: (selected) => selections.push([...selected]),
      onToolDone: () => toolDone++,
      onType: (id, added) => typed.push([id, added]),
      newId: () => `n${++ids}`,
    });
  });

  /** A Text at a bar and price, its text 12 px unless given (7.2 px a character here). */
  function textAt(
    id: string,
    bar: number,
    price: number,
    text: Partial<DrawingText> = {},
    options: Partial<Drawing> = {},
  ): Drawing {
    const drawing = given(id, 'text', [[bar, price]], options);
    const { style } = drawing;
    return { ...drawing, style: { ...style, text: { ...style.text, size: 12, ...text } } };
  }

  /** A drawing's shape on the price pane, as the engine has it now. */
  function shapeOn(id: string) {
    const shape = engine.shapes(0).find((item) => item.drawing.id === id);
    if (!shape) throw new Error(`${id} isn't on the price pane`);
    return shape;
  }

  /** A drawing with this text. */
  const withText = (drawing: Drawing, value: string): Drawing => ({
    ...drawing,
    style: { ...drawing.style, text: { ...drawing.style.text, value } },
  });

  it('places a Text with one click and types in it at once, saving nothing until it has text', () => {
    engine.setSettings({ tool: 'text' });
    click(105, 300);
    expect(edits).toHaveLength(0);
    expect(typed.map(([id, added]) => [id, added?.tool, added?.points])).toEqual([
      ['n1', 'text', [{ time: at(10), price: 200 }]],
    ]);
    expect(engine.typingId()).toBe('n1');
    expect(engine.selection()).toEqual(['n1']);
    expect(toolDone).toBe(1);
    // "Add text" in its box, faint, the box's top left where it was clicked.
    const { field } = shapeOn('n1');
    expect(field?.lines).toEqual(['Add text']);
    expect(field?.placeholder).toBe(true);
    expect(field?.box).toMatchObject({ left: 105, top: 300 });
    expect(engine.textField('n1')).toMatchObject({ pane: 0, field: { lines: ['Add text'] } });
  });

  it('lays a Text’s lines out in its box, which takes a press anywhere on it', () => {
    engine.setDrawings([textAt('t', 10, 200, { value: 'Hi\nthere' })]);
    const shape = shapeOn('t');
    // 12 px: padded 2, its lines 12 apart, "there" 36 px wide.
    expect(shape.field).toMatchObject({
      left: 107,
      top: 302,
      width: 36,
      height: 24,
      lines: ['Hi', 'there'],
      placeholder: false,
    });
    expect(shape.field?.box).toEqual({ left: 105, top: 300, right: 145, bottom: 328 });
    expect(shape.handles).toEqual([]);
    expect(shape.axis).toEqual([{ x: 105, y: 300, price: 200, time: at(10) }]);
    expect(engine.hitTest(0, 144, 327)).toEqual({ id: 't', handle: null });
    expect(engine.hitTest(0, 146, 320)).toBeNull();
    expect(engine.hitTest(0, 120, 299)).toBeNull();
  });

  it('types in a Text with a second click on it, and moves it with a drag', () => {
    engine.setDrawings([textAt('t', 10, 200, { value: 'Hi' })]);
    // The first click selects it.
    click(110, 305);
    expect(engine.selection()).toEqual(['t']);
    expect(typed).toEqual([]);
    // The second types in it.
    click(110, 305);
    expect(typed).toEqual([['t', null]]);
    expect(engine.typingId()).toBe('t');
    expect(edits).toHaveLength(0);
    engine.stopTyping();
    expect(engine.typingId()).toBeNull();
    // A drag moves it, 10 bars on and 20 px up, and doesn't type.
    drag([110, 305], [210, 285]);
    expect(lastEdit()[0]?.points).toEqual([{ time: at(20), price: 220 }]);
    expect(typed).toHaveLength(1);
  });

  it('shows an I-beam over the text a click types in, a pointer over one not selected', () => {
    engine.setDrawings([textAt('t', 10, 200, { value: 'Hi' })]);
    engine.pointerMove(input(110, 305), false);
    expect(host.cursor).toBe('pointer');
    engine.select(['t']);
    engine.pointerMove(input(111, 305), false);
    expect(host.cursor).toBe('text');
    engine.pointerMove(input(400, 100), false);
    expect(host.cursor).toBe('crosshair');
  });

  it('shows "+ Add text" on a rectangle selected alone with none, while the pointer is on it', () => {
    const rect = given('r', 'rectangle', [
      [10, 300],
      [30, 200],
    ]);
    engine.setDrawings([
      { ...rect, style: { ...rect.style, fill: { ...rect.style.fill, on: false } } },
    ]);
    // Not selected: nothing in its middle takes a press.
    expect(engine.hitTest(0, 205, 250)).toBeNull();
    engine.select(['r']);
    // Selected, its place takes a press whether it shows or not; 14 px: 84 px wide, centred.
    const place = engine.addTextField(shapeOn('r'));
    expect(place?.lines).toEqual(['+ Add text']);
    expect(place?.placeholder).toBe(true);
    expect(place?.left).toBeCloseTo(205 - 42, 9);
    expect(place?.top).toBeCloseTo(250 - 7, 9);
    expect(engine.hitTest(0, 205, 250)).toEqual({ id: 'r', handle: null });
    // It shows once the pointer is on the rectangle, and goes when it leaves.
    expect(engine.addTextShown(shapeOn('r'))).toBeNull();
    engine.pointerMove(input(205, 250), false);
    expect(engine.addTextShown(shapeOn('r'))?.lines).toEqual(['+ Add text']);
    expect(host.cursor).toBe('text');
    engine.pointerMove(input(500, 50), false);
    expect(engine.addTextShown(shapeOn('r'))).toBeNull();
    // A click on it types; while it's typed in, the app's field holds "Add text", the canvas none.
    click(205, 250);
    expect(typed).toEqual([['r', null]]);
    expect(engine.typingId()).toBe('r');
    expect(engine.addTextField(shapeOn('r'))).toBeNull();
    expect(engine.textField('r')?.field.lines).toEqual(['Add text']);
  });

  it('has no "+ Add text" for two selected, a locked one, one with text, or a tool chosen', () => {
    const a = given('a', 'rectangle', [
      [10, 300],
      [30, 200],
    ]);
    const b = given('b', 'rectangle', [
      [40, 300],
      [60, 200],
    ]);
    engine.setDrawings([a, b]);
    engine.select(['a', 'b']);
    expect(engine.addTextField(shapeOn('a'))).toBeNull();
    expect(engine.addTextField(shapeOn('b'))).toBeNull();
    engine.setDrawings([{ ...a, locked: true }, withText(b, 'Hi')]);
    engine.select(['a']);
    expect(engine.addTextField(shapeOn('a'))).toBeNull();
    engine.select(['b']);
    expect(engine.addTextField(shapeOn('b'))).toBeNull();
    expect(shapeOn('b').field?.lines).toEqual(['Hi']);
    engine.setDrawings([a, b]);
    engine.select(['a']);
    expect(engine.addTextField(shapeOn('a'))).not.toBeNull();
    engine.setSettings({ tool: 'trend-line' });
    expect(engine.addTextField(shapeOn('a'))).toBeNull();
  });

  it('hides a selected circle’s centre handle while its middle holds its text or "+ Add text"', () => {
    const circle = given('c', 'circle', [
      [10, 200],
      [20, 200],
    ]);
    engine.setDrawings([circle]);
    const points = () => engine.handlesOf(shapeOn('c')).map((handle) => handle.point);
    // Hovered on its edge point, not selected: both.
    engine.pointerMove(input(205, 300), false);
    expect(points()).toEqual([0, 1]);
    // Selected with the pointer on it: "+ Add text" in its middle, its edge point's alone.
    engine.select(['c']);
    expect(engine.addTextShown(shapeOn('c'))?.lines).toEqual(['+ Add text']);
    expect(points()).toEqual([1]);
    // The pointer away: both, and no "+ Add text" (TradingView's image of September 2025).
    engine.pointerMove(input(600, 50), false);
    expect(engine.addTextShown(shapeOn('c'))).toBeNull();
    expect(points()).toEqual([0, 1]);
    // A press on its middle types in it, rather than moving it by its centre.
    expect(engine.hitTest(0, 105, 300)).toEqual({ id: 'c', handle: null });
    // With text, its centre's handle stays hidden with the pointer away too.
    engine.setDrawings([withText(circle, 'Look')]);
    expect(points()).toEqual([1]);
  });

  it('gives the press on a selected drawing’s text to it, as its handles, over a line on top', () => {
    const circle = given('c', 'circle', [
      [10, 200],
      [20, 200],
    ]);
    // A trend line over the circle's middle, drawn after it, so on top of it.
    const line = given('l', 'trend-line', [
      [0, 250],
      [20, 150],
    ]);
    engine.setDrawings([circle, line]);
    // Not selected, the line on top takes it.
    expect(engine.hitTest(0, 105, 300)).toEqual({ id: 'l', handle: null });
    engine.select(['c']);
    // Selected alone, its "+ Add text" does: hovered, it shows, its centre's handle hidden.
    expect(engine.hitTest(0, 105, 300)).toEqual({ id: 'c', handle: null });
    engine.pointerMove(input(105, 300), false);
    expect(engine.isHovered('c')).toBe(true);
    expect(engine.addTextShown(shapeOn('c'))?.lines).toEqual(['+ Add text']);
    expect(engine.handlesOf(shapeOn('c')).map((handle) => handle.point)).toEqual([1]);
    expect(host.cursor).toBe('text');
    // A drag from it moves the circle, the line staying where it is.
    drag([105, 300], [125, 290]);
    expect(lastEdit().find((drawing) => drawing.id === 'c')?.points).toEqual([
      { time: at(12), price: 210 },
      { time: at(22), price: 210 },
    ]);
    expect(lastEdit().find((drawing) => drawing.id === 'l')?.points).toEqual(line.points);
    // With text, its text takes the press too, and a click on it types.
    engine.setDrawings([withText(circle, 'Look'), line]);
    engine.select(['c']);
    click(105, 300);
    expect(typed).toEqual([['c', null]]);
  });

  it('sets a wrapped Text’s width by its handle, at its box’s right edge halfway down', () => {
    engine.setDrawings([
      textAt('t', 10, 200, { value: 'Hello world', wrap: true, wrapWidth: 100 }),
    ]);
    // 100 px wide, padded 2: its box from x 105 to 209, y 300 to 316.
    expect(shapeOn('t').handles).toEqual([{ x: 209, y: 308, point: 1, square: true }]);
    engine.select(['t']);
    drag([209, 308], [239, 300]);
    expect(lastEdit()[0]?.style.text.wrapWidth).toBe(130);
    // No narrower than 20 px; its point stays.
    drag([239, 308], [0, 308]);
    expect(lastEdit()[0]?.style.text.wrapWidth).toBe(20);
    expect(lastEdit()[0]?.points).toEqual([{ time: at(10), price: 200 }]);
  });

  it('keeps an anchored Text at its shares of its pane as the chart scrolls, moved by pixels', () => {
    const anchored = textAt('t', 10, 200, { value: 'A' }, { anchored: { x: 0.25, y: 0.5 } });
    engine.setDrawings([anchored]);
    expect(shapeOn('t').field?.box).toMatchObject({ left: 200, top: 250 });
    // Its place isn't a time and price: nothing on the axes.
    expect(shapeOn('t').axis).toEqual([]);
    host.shift = 50;
    expect(shapeOn('t').field?.box).toMatchObject({ left: 200, top: 250 });
    // A drag moves it by the pointer's pixels, across and down.
    drag([202, 252], [242, 302]);
    const moved = lastEdit()[0];
    expect(moved?.anchored?.x).toBeCloseTo(0.3, 12);
    expect(moved?.anchored?.y).toBeCloseTo(0.6, 12);
    expect(moved?.points).toEqual(anchored.points);
    // The arrow keys: a bar's width a press across, a pixel up or down.
    engine.nudge(2, 0);
    expect(lastEdit()[0]?.anchored?.x).toBeCloseTo(0.325, 12);
    engine.nudge(0, -10);
    expect(lastEdit()[0]?.anchored?.y).toBeCloseTo(0.58, 12);
    // Kept on its pane, however far it's dragged.
    drag([262, 292], [2000, -400]);
    expect(lastEdit()[0]?.anchored).toEqual({ x: 1, y: 0 });
  });

  it('anchors a Text where it shows, and lets it go to the time and price there', () => {
    const text = textAt('t', 10, 200, { value: 'A' });
    const on = engine.anchorToggled(text, true);
    expect(on?.anchored).toEqual({ x: 105 / 800, y: 0.6 });
    expect(on?.points).toEqual(text.points);
    if (!on) throw new Error('not anchored');
    // Let go after a scroll: where it shows now, between bars too.
    host.shift = 50;
    expect(engine.anchorToggled(on, false)).toMatchObject({
      anchored: null,
      points: [{ time: at(5), price: 200 }],
    });
    host.shift = 45;
    expect(engine.anchorToggled(on, false)?.points).toEqual([{ time: at(5.5), price: 200 }]);
    // Itself when it's so already, or for a tool that can't be anchored.
    expect(engine.anchorToggled(text, false)).toBe(text);
    const line = given('l', 'trend-line', [
      [10, 200],
      [20, 250],
    ]);
    expect(engine.anchorToggled(line, true)).toBe(line);
  });

  it('stops typing when its drawing goes, or when the app’s field closes', () => {
    engine.setSettings({ tool: 'text' });
    click(105, 300);
    expect(engine.typingId()).toBe('n1');
    // The app keeps an empty Text only while it's typed in: gone, typing stops.
    engine.setDrawings([]);
    expect(engine.typingId()).toBeNull();
    engine.setSettings({ tool: null });
    engine.setDrawings([textAt('t', 10, 200, { value: 'Hi' })]);
    engine.select(['t']);
    click(110, 305);
    expect(engine.typingId()).toBe('t');
    engine.stopTyping();
    expect(engine.typingId()).toBeNull();
  });

  it('lays out a shape typed in exactly as typed, a blank line too', () => {
    const rect = given('r', 'rectangle', [
      [10, 300],
      [30, 200],
    ]);
    engine.setDrawings([rect]);
    engine.select(['r']);
    click(205, 250);
    expect(engine.typingId()).toBe('r');
    // The app's field holds a line break: both lines kept.
    engine.setDrawings([withText(rect, '\n')]);
    expect(engine.textField('r')?.field.lines).toEqual(['', '']);
    // Typing over, a blank text is none: the field would hold "Add text" again.
    engine.stopTyping();
    expect(shapeOn('r').field).toBeNull();
    expect(engine.textField('r')?.field.lines).toEqual(['Add text']);
  });

  it('selects a Text with a Ctrl/⌘ box touching its box', () => {
    engine.setDrawings([textAt('t', 10, 200, { value: 'Hi' })]);
    // "Hi" 14.4 px wide: its box from (105, 300) to (123.4, 316).
    drag([60, 260], [110, 305], { mod: true });
    expect(engine.selection()).toEqual(['t']);
  });

  it('doesn’t type in a locked Text', () => {
    engine.setDrawings([textAt('t', 10, 200, { value: 'Hi' }, { locked: true })]);
    engine.select(['t']);
    click(110, 305);
    expect(typed).toEqual([]);
    expect(engine.typingId()).toBeNull();
    engine.pointerMove(input(111, 305), false);
    expect(host.cursor).toBe('pointer');
  });
});

describe('typing on lines', () => {
  let typed: [string, Drawing | null][];

  beforeEach(() => {
    typed = [];
    engine = new DrawingEngine(host, {
      onEdit: (drawings) => edits.push(drawings),
      onSelect: (selected) => selections.push([...selected]),
      onToolDone: () => toolDone++,
      onType: (id, added) => typed.push([id, added]),
      newId: () => `n${++ids}`,
    });
  });

  /** A drawing's shape on a pane, as the engine has it now. */
  function shapeOn(id: string, pane = 0) {
    const shape = engine.shapes(pane).find((item) => item.drawing.id === id);
    if (!shape) throw new Error(`${id} isn't on pane ${pane}`);
    return shape;
  }

  /** A drawing with its text changed. */
  const withText = (drawing: Drawing, change: Partial<DrawingText>): Drawing => ({
    ...drawing,
    style: { ...drawing.style, text: { ...drawing.style.text, ...change } },
  });

  /** A flat trend line from bar 10 to bar 30 at 200: from (105, 300) to (305, 300). */
  const flat = () =>
    given('l', 'trend-line', [
      [10, 200],
      [30, 200],
    ]);

  it('shows "+ Add text" over a line selected alone with none, while the pointer is on it', () => {
    engine.setDrawings([flat()]);
    // Not selected: nothing over it takes a press.
    expect(engine.hitTest(0, 205, 290)).toBeNull();
    engine.select(['l']);
    // Selected, its place takes a press whether it shows or not: over the line, centred between
    // its points (14 px: 84 px wide, 14/3 px over it).
    const place = engine.addTextField(shapeOn('l'));
    expect(place?.lines).toEqual(['+ Add text']);
    expect(place?.placeholder).toBe(true);
    expect(place?.left).toBeCloseTo(205 - 42, 9);
    expect(place?.top).toBeCloseTo(300 - 14 / 3 - 14, 9);
    expect(place?.angle).toBe(0);
    expect(engine.hitTest(0, 205, 290)).toEqual({ id: 'l', handle: null });
    // It shows once the pointer is on it, with an I-beam, and goes when the pointer leaves.
    expect(engine.addTextShown(shapeOn('l'))).toBeNull();
    engine.pointerMove(input(205, 290), false);
    expect(engine.addTextShown(shapeOn('l'))?.lines).toEqual(['+ Add text']);
    expect(host.cursor).toBe('text');
    engine.pointerMove(input(600, 50), false);
    expect(engine.addTextShown(shapeOn('l'))).toBeNull();
    // A click on it types; while an empty one is typed in, the field and the line hold "Add
    // text", which the canvas leaves to the app's field.
    click(205, 290);
    expect(typed).toEqual([['l', null]]);
    expect(engine.typingId()).toBe('l');
    expect(engine.addTextField(shapeOn('l'))).toBeNull();
    expect(shapeOn('l').field?.lines).toEqual(['Add text']);
    expect(shapeOn('l').field?.placeholder).toBe(true);
    expect(engine.textField('l')?.field.lines).toEqual(['Add text']);
    engine.stopTyping();
    expect(shapeOn('l').field).toBeNull();
  });

  it('puts a ray’s "+ Add text" halfway between its points, turned with it', () => {
    engine.setDrawings([
      given('r', 'ray', [
        [10, 200],
        [20, 250],
      ]),
    ]);
    engine.select(['r']);
    const place = engine.addTextField(shapeOn('r'));
    if (!place) throw new Error('no "+ Add text"');
    // From (105, 300) to (205, 250): its block's middle halfway along, whatever the ray runs on to.
    expect(place.pivot).toEqual({ x: 105, y: 300 });
    expect(place.angle).toBeCloseTo(Math.atan2(-50, 100), 12);
    expect(place.left + place.width / 2 - place.pivot.x).toBeCloseTo(Math.hypot(100, 50) / 2, 9);
  });

  it('selects a line with a first click on its text, and types in it with the next', () => {
    const line = withText(flat(), { value: 'Breakout' });
    // A rectangle over the line's text, drawn after it, so on top of it.
    const rect = given('x', 'rectangle', [
      [18, 216],
      [22, 208],
    ]);
    engine.setDrawings([line, rect]);
    // "Breakout": 67.2 px, centred on 205, from y 281.3 to 295.3. The first click, clear of the
    // rectangle, selects.
    click(176, 288);
    expect(engine.selection()).toEqual(['l']);
    expect(typed).toEqual([]);
    // The next types in it, though the rectangle's top edge, 4 px off, is under the pointer too
    // (item 277).
    click(205, 288);
    expect(typed).toEqual([['l', null]]);
    expect(engine.typingId()).toBe('l');
    expect(edits).toHaveLength(0);
  });

  it('leaves a horizontal line out round its text, its "+ Add text" and its "Add text"', () => {
    const line = given('h', 'horizontal-line', [[10, 200]]);
    // Its text on the line, centred along the pane (12 px: "Hi" 14.4 px, 4 px each way past it).
    engine.setDrawings([withText(line, { value: 'Hi' })]);
    expect(shapeOn('h').field?.gap).toEqual([
      { x: 400 - 7.2 - 4, y: 300 },
      { x: 400 + 7.2 + 4, y: 300 },
    ]);
    engine.setDrawings([line]);
    engine.select(['h']);
    engine.pointerMove(input(400, 300), false);
    // "+ Add text", 72 px.
    expect(engine.addTextShown(shapeOn('h'))?.gap).toEqual([
      { x: 400 - 36 - 4, y: 300 },
      { x: 400 + 36 + 4, y: 300 },
    ]);
    click(400, 300);
    expect(engine.typingId()).toBe('h');
    // "Add text", 57.6 px, while it's typed in empty.
    const gap = shapeOn('h').field?.gap;
    expect(gap?.[0]?.x).toBeCloseTo(400 - 28.8 - 4, 9);
    expect(gap?.[1]?.x).toBeCloseTo(400 + 28.8 + 4, 9);
  });

  it('turns a vertical line’s text to read upwards, or lays it level, on its own pane only', () => {
    const line = withText(given('v', 'vertical-line', [[20, 200]]), { value: 'Halving' });
    engine.setDrawings([line]);
    const along = shapeOn('v').field;
    expect(along?.angle).toBeCloseTo(-Math.PI / 2, 12);
    expect(along?.pivot).toEqual({ x: 205, y: 500 });
    // On the RSI pane the line crosses, no text.
    expect(shapeOn('v', 1).field).toBeNull();
    engine.setDrawings([withText(line, { value: 'Halving', orientation: 'horizontal' })]);
    const level = shapeOn('v').field;
    // "Halving": 58.8 px centred on the line, 14 px tall centred down the pane, the line left
    // out over it and 14/3 px more each way.
    expect(level?.angle).toBe(0);
    expect(level?.left).toBeCloseTo(205 - 29.4, 9);
    expect(level?.top).toBe(243);
    expect(level?.gap?.[0]?.y).toBeCloseTo(243 - 14 / 3, 9);
    expect(level?.gap?.[1]?.y).toBeCloseTo(257 + 14 / 3, 9);
  });

  it('has no "+ Add text" on a locked line, two selected, the trend angle or the crossline', () => {
    const a = flat();
    const b = given('b', 'horizontal-ray', [[40, 100]]);
    engine.setDrawings([a, b]);
    engine.select(['l', 'b']);
    expect(engine.addTextField(shapeOn('l'))).toBeNull();
    engine.setDrawings([{ ...a, locked: true }, b]);
    engine.select(['l']);
    expect(engine.addTextField(shapeOn('l'))).toBeNull();
    engine.select(['b']);
    expect(engine.addTextField(shapeOn('b'))?.lines).toEqual(['+ Add text']);
    const angle = given('t', 'trend-angle', [
      [10, 200],
      [30, 150],
    ]);
    const cross = given('c', 'cross-line', [[50, 250]]);
    engine.setDrawings([angle, cross]);
    for (const id of ['t', 'c']) {
      engine.select([id]);
      expect(engine.addTextField(shapeOn(id))).toBeNull();
      expect(shapeOn(id).field).toBeNull();
    }
  });
});

describe('the notes (D5b)', () => {
  let typed: [string, Drawing | null][];
  /** Each new drawing's style as the app gives it: its tool's last (D3b), its text left out. */
  let styles: Partial<Record<DrawingTool, DrawingStyle>>;

  /** The fake chart, its prices written with two decimals as a price scale writes them. */
  class PriceHost extends FakeHost {
    formatPrice(pane: number, price: number) {
      return pane === 0 ? price.toFixed(2) : `${price}`;
    }
  }

  beforeEach(() => {
    typed = [];
    styles = {};
    host = new PriceHost();
    engine = new DrawingEngine(host, {
      onEdit: (drawings) => edits.push(drawings),
      onSelect: (selected) => selections.push([...selected]),
      onToolDone: () => toolDone++,
      onType: (id, added) => typed.push([id, added]),
      newId: () => `n${++ids}`,
      styleOf: (tool) => styles[tool],
    });
  });

  /** A drawing's shape on the price pane, as the engine has it now. */
  function shapeOn(id: string) {
    const shape = engine.shapes(0).find((item) => item.drawing.id === id);
    if (!shape) throw new Error(`${id} isn't on the price pane`);
    return shape;
  }

  /** A drawing with its text's look changed. */
  const withText = (drawing: Drawing, text: Partial<DrawingText>): Drawing => ({
    ...drawing,
    style: { ...drawing.style, text: { ...drawing.style.text, ...text } },
  });

  it('places a Note with two clicks and types in it at once, saving nothing until it has text', () => {
    engine.setSettings({ tool: 'note' });
    click(105, 300);
    click(205, 250);
    expect(edits).toHaveLength(0);
    expect(typed.map(([id, added]) => [id, added?.tool, added?.points])).toEqual([
      [
        'n1',
        'note',
        [
          { time: at(10), price: 200 },
          { time: at(20), price: 250 },
        ],
      ],
    ]);
    expect(engine.typingId()).toBe('n1');
    expect(engine.selection()).toEqual(['n1']);
    expect(toolDone).toBe(1);
    // Its line from its first point to its second, a dot at the first; "Add text" (67.2 px at
    // 14 px here) in a box right of the second, as its line runs right, padded 8 and 6, its
    // width a whole number of px (83).
    const shape = shapeOn('n1');
    expect(shape.note?.leader).toMatchObject({ from: { x: 105, y: 300 }, to: { x: 205, y: 250 } });
    expect(shape.field?.lines).toEqual(['Add text']);
    expect(shape.field?.placeholder).toBe(true);
    expect(shape.field?.box?.left).toBe(205);
    expect(shape.field?.box?.top).toBe(237);
    expect(shape.field?.box?.right).toBe(288);
    expect(shape.field?.box?.bottom).toBe(263);
    expect(shape.field).toMatchObject({ left: 213, top: 243 });
    expect(shape.handles.map((handle) => [handle.x, handle.y, handle.point])).toEqual([
      [105, 300, 0],
      [205, 250, 1],
    ]);
    expect(engine.textField('n1')?.field.box?.left).toBe(205);
  });

  it('places a Callout with two clicks, its box centred on the second, and types in it at once', () => {
    engine.setSettings({ tool: 'callout' });
    click(105, 300);
    click(305, 200);
    expect(edits).toHaveLength(0);
    expect(typed.map(([id, added]) => [id, added?.tool])).toEqual([['n1', 'callout']]);
    expect(engine.typingId()).toBe('n1');
    // "Add text", 67.2 px, padded 10 all round, its width whole: 87 × 34 on (305, 200).
    const box = shapeOn('n1').field?.box;
    expect(box?.left).toBe(261.5);
    expect(box?.right).toBe(348.5);
    expect(box?.top).toBe(183);
    expect(box?.bottom).toBe(217);
    // A handle at its first point only.
    expect(shapeOn('n1').handles.map((handle) => handle.point)).toEqual([0]);
  });

  it('keeps a Note whose two clicks fall in one place', () => {
    engine.setSettings({ tool: 'note' });
    click(105, 300);
    click(105, 300);
    expect(typed.map(([id, added]) => [id, added?.points])).toEqual([
      [
        'n1',
        [
          { time: at(10), price: 200 },
          { time: at(10), price: 200 },
        ],
      ],
    ]);
    // A Price note isn't typed in: it's saved at once (after the Note the app hasn't taken yet).
    engine.setSettings({ tool: 'price-note' });
    click(105, 300);
    click(105, 300);
    expect(lastEdit().at(-1)?.tool).toBe('price-note');
  });

  it('places a Comment with one click, saved at once with "Text", its last style kept', () => {
    styles.comment = { ...defaultDrawingStyle('comment'), color: '#FF0000' };
    engine.setSettings({ tool: 'comment' });
    click(105, 300);
    expect(typed).toEqual([]);
    expect(engine.typingId()).toBeNull();
    const [comment] = lastEdit();
    expect(comment?.style.text.value).toBe('Text');
    expect(comment?.style.color).toBe('#FF0000');
    expect(engine.selection()).toEqual(['n1']);
    // "Text", 38.4 px at 16 px, padded 12 across and 12 down: 62 × 40, its bottom left at the
    // point.
    expect(shapeOn('n1').field?.box).toEqual({ left: 105, top: 260, right: 167, bottom: 300 });
    expect(shapeOn('n1').field).toMatchObject({ left: 117, top: 272, lines: ['Text'] });
    // Selected alone, a click on its text types in it.
    engine.setSettings({ tool: null });
    click(130, 280);
    expect(typed).toEqual([['n1', null]]);
    expect(engine.typingId()).toBe('n1');
  });

  it('types in a Note with a click on its box once it’s selected alone, and moves it with a drag', () => {
    const note = withText(
      given('n', 'note', [
        [10, 200],
        [20, 250],
      ]),
      { value: 'Hi' },
    );
    engine.setDrawings([note]);
    // "Hi", 16.8 px: a box 32.8 × 26 right of the second point.
    click(230, 255);
    expect(engine.selection()).toEqual(['n']);
    expect(typed).toEqual([]);
    click(230, 255);
    expect(typed).toEqual([['n', null]]);
    engine.stopTyping();
    drag([230, 255], [330, 205]);
    expect(lastEdit()[0]?.points).toEqual([
      { time: at(20), price: 250 },
      { time: at(30), price: 300 },
    ]);
  });

  it('shows a Note’s spaces as typed while it’s typed in, "Add text" once it isn’t', () => {
    const note = withText(
      given('n', 'note', [
        [10, 200],
        [20, 250],
      ]),
      { value: '  ' },
    );
    engine.setDrawings([note]);
    expect(shapeOn('n').field).toMatchObject({ lines: ['Add text'], placeholder: true });
    engine.select(['n']);
    // "Add text", 67.2 px: its box from 205 to 288 across, 237 to 263 down.
    click(250, 250);
    expect(engine.typingId()).toBe('n');
    expect(shapeOn('n').field).toMatchObject({ lines: ['  '], placeholder: false });
    engine.stopTyping();
    expect(shapeOn('n').field).toMatchObject({ lines: ['Add text'], placeholder: true });
  });

  it('takes a press on a Note’s line, its dot and its box, and a box over its line selects it', () => {
    const note = withText(
      given('n', 'note', [
        [10, 200],
        [20, 250],
      ]),
      { value: 'Hi' },
    );
    engine.setDrawings([note]);
    expect(engine.hitTest(0, 155, 275)).toEqual({ id: 'n', handle: null });
    expect(engine.hitTest(0, 103, 302)).toEqual({ id: 'n', handle: null });
    expect(engine.hitTest(0, 236, 240)).toEqual({ id: 'n', handle: null });
    expect(engine.hitTest(0, 155, 260)).toBeNull();
    expect(engine.hitTest(0, 400, 400)).toBeNull();
    // Ctrl/⌘ + drag from beside its line, a box across it.
    drag([150, 260], [160, 290], { mod: true });
    expect(engine.selection()).toEqual(['n']);
  });

  it('gives Shift no 45° rule for a note’s second point', () => {
    engine.setSettings({ tool: 'note' });
    click(105, 300);
    engine.pointerMove(input(205, 240, { shift: true }), false);
    expect(engine.debug().placing?.points[1]).toEqual({ time: at(20), price: 260 });
  });

  it('writes a Price note’s and a Price label’s price as the pane’s scale does', () => {
    engine.setSettings({ tool: 'price-note' });
    click(105, 300);
    click(205, 250);
    // Saved at once: no typing on the chart.
    expect(typed).toEqual([]);
    const note = shapeOn('n1').note;
    expect(note?.price?.lines).toEqual(['200.00']);
    // 43.2 px at 12 px, padded 8: 60 × 24 right of its second point, the price centred.
    expect(note?.price).toMatchObject({ top: 244 });
    expect(note?.price?.left).toBeCloseTo(213.4, 9);
    expect(note?.leader?.dot.ring).toBe(1);
    engine.setSettings({ tool: 'price-label' });
    click(105, 300);
    const label = shapeOn('n2').note;
    expect(label?.price?.lines).toEqual(['200.00']);
    // Bold 14: its label's path 9 right of the point and 15 over it, padded 10 and 5.
    expect(label?.price).toMatchObject({ left: 124, top: 266 });
    expect(label?.dot?.at).toEqual({ x: 105, y: 300 });
    // Its dot takes a press (selected, its handle there does).
    expect(engine.hitTest(0, 106, 301)).toEqual({ id: 'n2', handle: 0 });
    engine.setSettings({ tool: null });
    engine.select([]);
    expect(engine.hitTest(0, 106, 301)).toEqual({ id: 'n2', handle: null });
  });

  it('writes the price as JavaScript does for a chart that gives no format', () => {
    host = new FakeHost();
    engine = new DrawingEngine(host, {});
    engine.setDrawings([given('p', 'price-label', [[10, 200.5]])]);
    expect(shapeOn('p').note?.price?.lines).toEqual(['200.5']);
  });

  it('shows a Pin’s text box while it’s selected or hovered, which then takes a press', () => {
    engine.setSettings({ tool: 'pin' });
    click(105, 300);
    expect(typed).toEqual([]);
    expect(lastEdit().map((drawing) => drawing.tool)).toEqual(['pin']);
    engine.setSettings({ tool: null });
    // Selected: its box 236 wide, 38 tall, 43 over the point, kept 10 px from the pane's side.
    const tip = engine.pinTip(shapeOn('n1'));
    expect(tip?.field.lines).toEqual(['Add text']);
    expect(engine.hitTest(0, 200, 240)).toEqual({ id: 'n1', handle: null });
    engine.select([]);
    engine.pointerMove(input(600, 50), false);
    expect(engine.pinTip(shapeOn('n1'))).toBeNull();
    expect(engine.hitTest(0, 200, 240)).toBeNull();
    // Hovered on its marker, then on its box: it stays hovered.
    engine.pointerMove(input(105, 285), false);
    expect(engine.pinTip(shapeOn('n1'))).not.toBeNull();
    engine.pointerMove(input(200, 240), false);
    expect(engine.isHovered('n1')).toBe(true);
    // Its text isn't typed on the chart: a click on it, selected, doesn't type.
    click(105, 285);
    click(105, 285);
    expect(typed).toEqual([]);
  });

  it('moves an anchored Pin on its pane by its handle, marking nothing on the axes', () => {
    const pin = given('p', 'pin', [[10, 200]], { anchored: { x: 0.5, y: 0.5 } });
    engine.setDrawings([pin]);
    expect(shapeOn('p').handles.map((handle) => [handle.x, handle.y])).toEqual([[400, 250]]);
    expect(shapeOn('p').axis).toEqual([]);
    engine.select(['p']);
    drag([400, 250], [440, 270]);
    const [moved] = lastEdit();
    expect(moved?.anchored?.x).toBeCloseTo(0.55, 12);
    expect(moved?.anchored?.y).toBeCloseTo(0.54, 12);
    expect(moved?.points).toEqual(pin.points);
  });

  describe('a Callout’s box and pointer', () => {
    const callout = withText(
      given('c', 'callout', [
        [10, 200],
        [30, 300],
      ]),
      { value: 'Hi' },
    );

    it('moves its box alone when dragged by it, its pointer staying on its first point', () => {
      engine.setDrawings([callout]);
      drag([305, 200], [405, 150]);
      expect(lastEdit()[0]?.points).toEqual([
        { time: at(10), price: 200 },
        { time: at(40), price: 350 },
      ]);
    });

    it('moves its pointer by its handle, and moves whole with others selected', () => {
      const line = given('l', 'trend-line', [
        [50, 100],
        [60, 120],
      ]);
      engine.setDrawings([callout, line]);
      engine.select(['c']);
      drag([105, 300], [155, 350]);
      expect(lastEdit()[0]?.points).toEqual([
        { time: at(15), price: 150 },
        { time: at(30), price: 300 },
      ]);
      engine.setDrawings([callout, line]);
      engine.select(['c', 'l']);
      drag([305, 200], [405, 150]);
      expect(lastEdit()[0]?.points).toEqual([
        { time: at(20), price: 250 },
        { time: at(40), price: 350 },
      ]);
    });

    it('sets its wrap width by its handle, twice as far as the pointer goes, within bounds', () => {
      const wrapped = withText(callout, { value: 'Hi', wrap: true, wrapWidth: 100 });
      engine.setDrawings([wrapped]);
      engine.select(['c']);
      // 100 + 20 wide on (305, 200): its right edge at 365.
      expect(shapeOn('c').handles).toContainEqual({ x: 365, y: 200, point: 2, square: true });
      drag([365, 200], [385, 200]);
      expect(lastEdit()[0]?.style.text.wrapWidth).toBe(140);
      engine.setDrawings([wrapped]);
      engine.select(['c']);
      drag([365, 200], [200, 200]);
      expect(lastEdit()[0]?.style.text.wrapWidth).toBe(20);
    });
  });
});

describe('the Table and the Signpost (D5c)', () => {
  let typed: [string, Drawing | null][];

  beforeEach(() => {
    typed = [];
    engine = new DrawingEngine(host, {
      onEdit: (drawings) => edits.push(drawings),
      onSelect: (selected) => selections.push([...selected]),
      onToolDone: () => toolDone++,
      onType: (id, added) => typed.push([id, added]),
      newId: () => `n${++ids}`,
    });
  });

  /** A drawing's shape on a pane, as the engine has it now. */
  function shapeOn(id: string, pane = 0) {
    const shape = engine.shapes(pane).find((item) => item.drawing.id === id);
    if (!shape) throw new Error(`${id} isn't on pane ${pane}`);
    return shape;
  }

  /** A drawing with its text's look changed. */
  const withText = (drawing: Drawing, text: Partial<DrawingText>): Drawing => ({
    ...drawing,
    style: { ...drawing.style, text: { ...drawing.style.text, ...text } },
  });

  // A Table at bar 10 and price 200: its top left at (105, 300), its columns 120 px, its rows
  // 31 px (14 px text: a line's size and 17), its lines at 105, 225, 345 and 465 across and 300,
  // 331, 362 and 393 down.
  const table = given('t', 'table', [[10, 200]]);

  describe('the Table', () => {
    it('places a Table with one click, its top left there, saved and selected, not typed in', () => {
      engine.setSettings({ tool: 'table' });
      click(105, 300);
      expect(typed).toEqual([]);
      expect(engine.typingId()).toBeNull();
      const [made] = lastEdit();
      expect(made?.tool).toBe('table');
      expect(made?.points).toEqual([{ time: at(10), price: 200 }]);
      expect(made?.table).toEqual({
        cells: [
          ['', '', ''],
          ['', '', ''],
          ['', '', ''],
        ],
        widths: [120, 120, 120],
        heights: [0, 0, 0],
      });
      expect(engine.selection()).toEqual(['n1']);
      expect(toolDone).toBe(1);
      const shape = shapeOn('n1');
      expect(shape.table?.xs).toEqual([105, 225, 345, 465]);
      expect(shape.table?.ys).toEqual([300, 331, 362, 393]);
      // Its rings on its outer lines' corners, its top left marked on the axes.
      expect(shape.handles.map((handle) => [handle.x, handle.y, handle.point])).toEqual([
        [105.5, 300.5, 0],
        [105.5, 393.5, 1],
        [465.5, 300.5, 2],
        [465.5, 393.5, 3],
      ]);
      expect(shape.axis).toEqual([{ x: 105, y: 300, price: 200, time: at(10) }]);
    });

    it('selects a Table with a first click on a cell, and types in the cell a second click picks', () => {
      engine.setDrawings([table]);
      click(285, 346);
      expect(engine.selection()).toEqual(['t']);
      expect(typed).toEqual([]);
      expect(engine.pickedCell('t')).toBeNull();
      // Selected alone, its cells take an I-beam and a click types in the one clicked.
      engine.pointerMove(input(285, 346), false);
      expect(host.cursor).toBe('text');
      click(285, 346);
      expect(typed).toEqual([['t', null]]);
      expect(engine.typingId()).toBe('t');
      expect(engine.pickedCell('t')).toEqual({ row: 1, column: 1 });
      // The field typed in is that cell's: 9 px in from its lines, its first line's middle 8 +
      // 0.55 × 14 under its top line's inside, an empty line to type on, no placeholder.
      const field = engine.textField('t')?.field;
      expect(field).toMatchObject({ left: 234, width: 102, lines: [''], placeholder: false });
      expect(field?.top).toBeCloseTo(338.6, 10);
      expect(field?.box).toEqual({ left: 226, top: 332, right: 345, bottom: 362 });
      expect(engine.debug().picked).toEqual({ id: 't', cell: { row: 1, column: 1 } });
    });

    it('lays out the cell typed in from its text, and the others as they are', () => {
      const filled = {
        ...table,
        table: withCellText(newTableOf(table), { row: 0, column: 0 }, 'Hi'),
      };
      engine.setDrawings([filled]);
      engine.select(['t']);
      click(150, 315);
      expect(engine.textField('t')?.field.lines).toEqual(['Hi']);
      expect(shapeOn('t').table?.fields[0]?.[0]?.lines).toEqual(['Hi']);
      expect(shapeOn('t').table?.fields[1]?.[1]?.lines).toEqual([]);
    });

    it('picks the cell a right-click is on, without typing, for its menu’s rows and columns', () => {
      engine.setDrawings([table]);
      expect(engine.contextAt(input(405, 377))).toBe('t');
      expect(engine.selection()).toEqual(['t']);
      expect(engine.pickedCell('t')).toEqual({ row: 2, column: 2 });
      expect(engine.typingId()).toBeNull();
      // Its row gone, the nearest cell stays picked; deselected, none.
      engine.setDrawings([
        { ...table, table: removedFrom(newTableOf(table), 'row', { row: 2, column: 2 }) },
      ]);
      expect(engine.pickedCell('t')).toEqual({ row: 1, column: 2 });
      engine.select([]);
      expect(engine.pickedCell('t')).toBeNull();
    });

    it('picks a cell the app asks for, only one in the grid of the Table selected alone', () => {
      engine.setDrawings([table]);
      engine.pickCell('t', { row: 0, column: 2 });
      expect(engine.pickedCell('t')).toBeNull();
      engine.select(['t']);
      engine.pickCell('t', { row: 0, column: 2 });
      expect(engine.pickedCell('t')).toEqual({ row: 0, column: 2 });
      engine.pickCell('t', { row: 3, column: 0 });
      expect(engine.pickedCell('t')).toEqual({ row: 0, column: 2 });
      engine.pickCell('t', null);
      expect(engine.pickedCell('t')).toBeNull();
    });

    it('sizes a column by its right border, a row by its bottom one, while it’s selected', () => {
      engine.setDrawings([table]);
      // Not selected: the border is the Table's body.
      expect(engine.hitTest(0, 225.5, 320)).toEqual({ id: 't', handle: null });
      engine.select(['t']);
      const column = edgeHandle({ row: null, column: 0 });
      expect(engine.hitTest(0, 225.5, 320)).toEqual({ id: 't', handle: column });
      expect(engine.hitTest(0, 229, 320)).toEqual({ id: 't', handle: column });
      engine.pointerMove(input(225, 320), false);
      expect(host.cursor).toBe('col-resize');
      expect(engine.tableEdge('t')).toEqual({ row: null, column: 0 });
      drag([225, 320], [265, 320]);
      expect(lastEdit()[0]?.table?.widths).toEqual([160, 120, 120]);
      expect(lastEdit()[0]?.table?.heights).toEqual([0, 0, 0]);
      expect(lastEdit()[0]?.points).toEqual(table.points);
      // A row's bottom border: 20 px taller than its 31.
      engine.setDrawings([table]);
      engine.select(['t']);
      engine.pointerMove(input(150, 331), false);
      expect(host.cursor).toBe('row-resize');
      drag([150, 331], [150, 351]);
      expect(lastEdit()[0]?.table?.heights).toEqual([51, 0, 0]);
      // Where a row's border crosses a column's: both.
      engine.setDrawings([table]);
      engine.select(['t']);
      engine.pointerMove(input(225, 331), false);
      expect(host.cursor).toBe('move');
      expect(engine.tableEdge('t')).toEqual({ row: 0, column: 0 });
    });

    it('takes no border of a locked Table', () => {
      engine.setDrawings([{ ...table, locked: true }]);
      engine.select(['t']);
      expect(engine.hitTest(0, 225.5, 320)).toEqual({ id: 't', handle: null });
    });

    it('sizes the whole Table by a corner, the corner across from it staying', () => {
      engine.setDrawings([table]);
      engine.select(['t']);
      // The bottom right one to (555, 420): 450 × 120, so 150 a column and 40 a row.
      drag([465.5, 393.5], [555, 420]);
      const [sized] = lastEdit();
      expect(sized?.points).toEqual(table.points);
      for (const width of sized?.table?.widths ?? []) expect(width).toBeCloseTo(150, 10);
      for (const height of sized?.table?.heights ?? []) expect(height).toBeCloseTo(40, 10);
      // The top left one to (30, 270): its point there, half way between bars 2 and 3.
      engine.setDrawings([table]);
      engine.select(['t']);
      drag([105.5, 300.5], [30, 270]);
      const [moved] = lastEdit();
      expect(moved?.points[0]?.time).toBeCloseTo(at(2.5), 10);
      expect(moved?.points[0]?.price).toBe(230);
      for (const width of moved?.table?.widths ?? []) expect(width).toBeCloseTo(145, 10);
      for (const height of moved?.table?.heights ?? []) expect(height).toBeCloseTo(41, 10);
    });

    it('keeps a corner from making a column narrower than a "0" and its padding', () => {
      engine.setDrawings([table]);
      engine.select(['t']);
      drag([465.5, 393.5], [0, 0]);
      // 8.4 px for a "0" at 14 px here, 8 px either side and its lines: 26.4 a column, 31 a row.
      for (const width of lastEdit()[0]?.table?.widths ?? []) expect(width).toBeCloseTo(26.4, 10);
      for (const height of lastEdit()[0]?.table?.heights ?? []) expect(height).toBeCloseTo(31, 10);
    });

    it('sizes an anchored Table by its top left corner, which moves its anchor', () => {
      engine.setDrawings([{ ...table, anchored: { x: 0.5, y: 0.5 } }]);
      engine.select(['t']);
      expect(shapeOn('t').axis).toEqual([]);
      drag([400.5, 250.5], [380, 230]);
      const [sized] = lastEdit();
      expect(sized?.anchored).toEqual({ x: 0.475, y: 0.46 });
      expect(sized?.points).toEqual(table.points);
      for (const width of sized?.table?.widths ?? []) expect(width).toBeCloseTo(380 / 3, 10);
    });

    it('moves a Table dragged by a cell, selected or not, without typing in it', () => {
      engine.setDrawings([table]);
      engine.select(['t']);
      drag([150, 310], [250, 330]);
      expect(lastEdit()[0]?.points).toEqual([{ time: at(20), price: 180 }]);
      expect(typed).toEqual([]);
      expect(engine.pickedCell('t')).toBeNull();
    });

    it('is in a box that touches its grid', () => {
      engine.setDrawings([table]);
      // From off it (a Ctrl/⌘ + drag from on it clones it) over its bottom right corner.
      drag([500, 420], [400, 380], { mod: true });
      expect(engine.selection()).toEqual(['t']);
      expect(edits).toHaveLength(0);
    });
  });

  // A Signpost on bar 10 (its high 120 at y = 380, its low 100 at 400), its label's top at 50%
  // of the 380 px from the high to the pane's top: at 190.
  const signpost = withText(given('s', 'signpost', [[10, 310]], { position: 50 }), {
    value: 'Hi',
  });

  describe('the Signpost', () => {
    it('places a Signpost with two clicks, its label’s height from the second, typed in at once', () => {
      engine.setSettings({ tool: 'signpost' });
      click(105, 300);
      // Only the label's height follows the pointer, not its bar.
      engine.pointerMove(input(205, 240), false);
      const handle = shapeOn('preview').signpost?.handle;
      expect(handle?.x).toBe(105);
      expect(handle?.y).toBeCloseTo(240, 10);
      click(205, 190);
      expect(edits).toHaveLength(0);
      expect(typed.map(([id, added]) => [id, added?.tool, added?.points, added?.position])).toEqual(
        [['n1', 'signpost', [{ time: at(10), price: 310 }], 50]],
      );
      expect(engine.typingId()).toBe('n1');
      expect(engine.selection()).toEqual(['n1']);
      expect(toolDone).toBe(1);
      // Its pole from 3 px over the bar's high up to its label, "Add text" (57.6 px at 12 px
      // here) in a label 76 × 26 outside, its square at the label's top; its bar's time alone on
      // the axes.
      const shape = shapeOn('n1');
      expect(shape.signpost?.pole).toEqual([
        { x: 105, y: 377 },
        { x: 105, y: 216 },
      ]);
      expect(shape.signpost?.label.frame).toEqual({
        left: 67.5,
        top: 190.5,
        right: 142.5,
        bottom: 215.5,
      });
      expect(shape.field?.lines).toEqual(['Add text']);
      expect(shape.field?.placeholder).toBe(true);
      expect(shape.handles).toEqual([{ x: 105, y: 190, point: 0, square: true }]);
      expect(shape.axis).toEqual([{ x: 105, y: null, price: 310, time: at(10) }]);
      expect(engine.textField('n1')?.field.align).toBe('center');
    });

    it('places a Signpost with a drag, its label where the drag is let go', () => {
      engine.setSettings({ tool: 'signpost' });
      drag([105, 300], [300, 95]);
      expect(typed.map(([, added]) => added?.position)).toEqual([75]);
    });

    it('stands on the pane’s middle off the bars: an indicator’s pane', () => {
      engine.setSettings({ tool: 'signpost' });
      click(105, 50, { pane: 1 });
      click(105, 40, { pane: 1 });
      const [, added] = typed[0] ?? [];
      expect(added?.pane).toBe('rsi');
      expect(added?.position).toBe(60);
      // Over the middle of the 200 px pane: its pole from the pane's bottom.
      expect(shapeOn('n1', 1).signpost?.pole[0]).toEqual({ x: 105, y: 200 });
      expect(shapeOn('n1', 1).signpost?.handle.y).toBe(40);
    });

    it('takes a click on its label, not beside it in the field typed in, and types there', () => {
      engine.setDrawings([signpost]);
      engine.select(['s']);
      // "Hi", 14.4 px: its label 32 px wide, 89 to 121; the field typed in 134, 38 to 172.
      expect(engine.hitTest(0, 160, 205)).toBeNull();
      expect(engine.hitTest(0, 119, 205)).toEqual({ id: 's', handle: null });
      // By its pole, within reach.
      expect(engine.hitTest(0, 108, 300)).toEqual({ id: 's', handle: null });
      engine.pointerMove(input(105, 208), false);
      expect(host.cursor).toBe('text');
      click(105, 208);
      expect(typed).toEqual([['s', null]]);
      expect(engine.typingId()).toBe('s');
    });

    it('keeps its label clear of its bar however low its position', () => {
      engine.setDrawings([{ ...signpost, position: 1 }]);
      // 3 px over the high, less the label's 26.
      expect(shapeOn('s').handles[0]?.y).toBe(351);
    });

    it('sets its label’s height by its square, over its bar or under it', () => {
      engine.setDrawings([signpost]);
      engine.select(['s']);
      drag([105, 190], [150, 95]);
      expect(lastEdit()[0]?.position).toBe(75);
      expect(lastEdit()[0]?.points).toEqual([{ time: at(10), price: 405 }]);
      engine.setDrawings([signpost]);
      engine.select(['s']);
      // Past the low: under the bar, half way from its low (400) to the pane's bottom.
      drag([105, 190], [105, 450]);
      expect(lastEdit()[0]?.position).toBe(-50);
      expect(lastEdit()[0]?.points).toEqual([{ time: at(10), price: 50 }]);
    });

    it('moves to the bar it’s dragged to, its label following the pointer up and down', () => {
      engine.setDrawings([signpost]);
      drag([105, 210], [205, 205]);
      // Bar 20's high is at 370: its label's top at 185 is 50% of the way to the pane's top.
      expect(lastEdit()[0]?.points).toEqual([{ time: at(20), price: 315 }]);
      expect(lastEdit()[0]?.position).toBe(50);
    });

    it('moves by a bar or a per cent of its position a press of the arrow keys', () => {
      engine.setDrawings([{ ...signpost, position: 1 }]);
      engine.select(['s']);
      engine.nudge(0, 1);
      expect(lastEdit()[0]?.position).toBe(0);
      engine.setDrawings(lastEdit());
      engine.nudge(0, 1);
      // From over its bar to under it.
      expect(lastEdit()[0]?.position).toBe(-1);
      engine.setDrawings(lastEdit());
      engine.nudge(0, -1);
      expect(lastEdit()[0]?.position).toBe(0);
      engine.setDrawings([signpost]);
      engine.nudge(1, 0);
      expect(lastEdit()[0]?.points[0]?.time).toBe(at(11));
      expect(lastEdit()[0]?.position).toBe(50);
    });

    it('stops at 100 and -100, a press further leaving it as it is', () => {
      engine.setDrawings([{ ...signpost, position: 100 }]);
      engine.select(['s']);
      engine.nudge(0, -1);
      expect(edits).toHaveLength(0);
      engine.setDrawings([{ ...signpost, position: -100 }]);
      engine.nudge(0, 1);
      expect(edits).toHaveLength(0);
      // Moved a bar along and down at once: along, its position kept at its limit.
      engine.nudge(1, 1);
      expect(lastEdit()[0]?.points[0]?.time).toBe(at(11));
      expect(lastEdit()[0]?.position).toBe(-100);
    });

    it('is in a box its pole crosses', () => {
      engine.setDrawings([signpost]);
      drag([95, 300], [115, 320], { mod: true });
      expect(engine.selection()).toEqual(['s']);
    });
  });
});

describe('emojis and icons (D5d1)', () => {
  /** A drawing's shape on a pane, as the engine has it now. */
  function shapeOn(id: string, pane = 0) {
    const shape = engine.shapes(pane).find((item) => item.drawing.id === id);
    if (!shape) throw new Error(`${id} isn't on pane ${pane}`);
    return shape;
  }

  // An emoji on bar 10 at price 200: its centre at (105, 300), its box 40 px across, 85 to 125
  // and 280 to 320, its handle on its top edge at (105, 280).
  const emoji = given('e', 'emoji', [[10, 200]]);

  it('places an emoji with one click, centred there, the one last picked, 40 px and upright', () => {
    engine.setSettings({ tool: 'emoji', emoji: '🚀' });
    click(105, 300);
    const [made] = lastEdit();
    expect(made?.tool).toBe('emoji');
    expect(made?.points).toEqual([{ time: at(10), price: 200 }]);
    expect(made?.glyph).toEqual({ emoji: '🚀', icon: 0xf118, size: 40, angle: Math.PI / 2 });
    expect(engine.selection()).toEqual(['n1']);
    expect(engine.typingId()).toBeNull();
    expect(toolDone).toBe(1);
    const shape = shapeOn('n1');
    expect(shape.glyph?.picture).toBe(30);
    expect(shape.handles).toEqual([{ x: 105, y: 280, point: 0, square: false }]);
    // Its point on the axes while selected, as a drawing of one point's.
    expect(shape.axis).toEqual([{ x: 105, y: 300, price: 200, time: at(10) }]);
  });

  it('places an icon with one click, the icon last picked, in its tool’s blue', () => {
    engine.setSettings({ tool: 'icon', icon: 0xf087 });
    click(105, 300);
    const [made] = lastEdit();
    expect(made?.tool).toBe('icon');
    expect(made?.glyph).toEqual({ emoji: '😀', icon: 0xf087, size: 40, angle: Math.PI / 2 });
    expect(made?.style.color).toBe('#2962FF');
  });

  it('places the default where the one given isn’t in the lists', () => {
    engine.setSettings({ tool: 'emoji', emoji: 'x' });
    click(105, 300);
    expect(lastEdit()[0]?.glyph?.emoji).toBe('😀');
    engine.setSettings({ tool: 'icon', icon: 1 });
    click(205, 300);
    expect(lastEdit()[1]?.glyph?.icon).toBe(0xf118);
  });

  it('stays chosen with Keep drawing, each click another', () => {
    engine.setSettings({ tool: 'emoji', keepDrawing: true });
    click(105, 300);
    click(205, 300);
    expect(lastEdit().map((drawing) => drawing.tool)).toEqual(['emoji', 'emoji']);
    expect(toolDone).toBe(0);
  });

  it('takes the pointer anywhere in its box, its handle first once selected', () => {
    engine.setDrawings([emoji]);
    expect(engine.hitTest(0, 105, 300)).toEqual({ id: 'e', handle: null });
    expect(engine.hitTest(0, 87, 282)).toEqual({ id: 'e', handle: null });
    expect(engine.hitTest(0, 128, 300)).toBeNull();
    expect(engine.hitTest(0, 105, 279)).toBeNull();
    engine.select(['e']);
    expect(engine.hitTest(0, 105, 279)).toEqual({ id: 'e', handle: 0 });
  });

  it('sizes and turns it by its handle, round its centre', () => {
    engine.setDrawings([emoji]);
    engine.select(['e']);
    // Up 30 px: 50 from its centre, so 100 across, still upright.
    drag([105, 280], [105, 250]);
    expect(lastEdit()[0]?.glyph).toMatchObject({ size: 100, angle: Math.PI / 2 });
    expect(lastEdit()[0]?.points).toEqual(emoji.points);
    // Its handle now at (105, 250): to the right of its centre, 30 px from it.
    engine.setDrawings(lastEdit());
    drag([105, 250], [135, 300]);
    expect(lastEdit()[0]?.glyph).toMatchObject({ size: 60, angle: 0 });
    expect(shapeOn('e').handles[0]).toMatchObject({ x: 135, y: 300 });
  });

  it('keeps its handle where the press took it, so it doesn’t jump', () => {
    engine.setDrawings([emoji]);
    engine.select(['e']);
    // Pressed 3 px right and 2 down of the handle, then up 20 px: the handle 40 px from the
    // centre, not the pointer's 40.1.
    drag([108, 282], [108, 262]);
    expect(lastEdit()[0]?.glyph?.size).toBe(80);
    expect(lastEdit()[0]?.glyph?.angle).toBe(Math.PI / 2);
  });

  it('keeps it within its sizes, 10 to 2,000 px', () => {
    engine.setDrawings([emoji]);
    engine.select(['e']);
    drag([105, 280], [105, 298]);
    expect(lastEdit()[0]?.glyph?.size).toBe(10);
  });

  it('moves it by its body, its size and angle kept', () => {
    const turned = { ...emoji, glyph: { ...newGlyph(), size: 60, angle: 1 } };
    engine.setDrawings([turned]);
    drag([105, 300], [125, 290]);
    expect(lastEdit()[0]?.points).toEqual([{ time: at(12), price: 210 }]);
    expect(lastEdit()[0]?.glyph).toEqual(turned.glyph);
  });

  it('takes the pointer in its turned box', () => {
    // At 45° its box is a diamond: its tips 28.3 px from its centre, its upright corners outside.
    engine.setDrawings([{ ...emoji, glyph: { ...newGlyph(), angle: Math.PI / 4 } }]);
    expect(engine.hitTest(0, 105, 273)).toEqual({ id: 'e', handle: null });
    expect(engine.hitTest(0, 123, 282)).toBeNull();
  });

  it('is in a box that touches it', () => {
    engine.setDrawings([emoji]);
    drag([60, 250], [90, 290], { mod: true });
    expect(engine.selection()).toEqual(['e']);
    expect(edits).toHaveLength(0);
  });

  it('is on its own pane only, as an indicator’s drawings are', () => {
    engine.setDrawings([{ ...emoji, pane: 'rsi' }]);
    expect(engine.shapes(0).some((shape) => shape.drawing.id === 'e')).toBe(false);
    expect(shapeOn('e', 1).glyph?.centre).toEqual({ x: 105, y: -200 });
  });

  describe('the Signpost’s Emoji pin', () => {
    // A Signpost on bar 10 (its high 120 at y = 380), its label "Hi" 26 px tall, its far edge at
    // 50% of the way from the high to the pane's top, 190, unless the pin keeps it higher.
    const signpost = given('s', 'signpost', [[10, 310]], { position: 50 });
    const pinned = (drawing: Drawing): Drawing => ({
      ...drawing,
      style: { ...drawing.style, pin: { on: true, emoji: '🚀', plate: '#F23645' } },
    });

    it('shows on its pole under its label when it’s on, its label as far from the bar', () => {
      engine.setDrawings([pinned(signpost)]);
      const pin = shapeOn('s').signpost?.pin;
      // Its label's near edge at 216: the plate's centre 8 + 1 + 35 under it.
      expect(pin).toEqual({
        centre: { x: 105, y: 260 },
        radius: 35,
        ring: 1,
        plate: '#F23645',
        emoji: '🚀',
        size: 32,
      });
      engine.setDrawings([signpost]);
      expect(shapeOn('s').signpost?.pin).toBeNull();
    });

    it('keeps its label 80 px further from the bar while it’s on', () => {
      engine.setDrawings([pinned({ ...signpost, position: 1 })]);
      // 3 px over the high (377), less the label's 26 and the pin's 80.
      expect(shapeOn('s').handles[0]?.y).toBe(377 - 26 - 80);
    });

    it('takes the pointer on its plate', () => {
      engine.setDrawings([pinned(signpost)]);
      expect(engine.hitTest(0, 135, 260)).toEqual({ id: 's', handle: null });
      engine.setDrawings([signpost]);
      expect(engine.hitTest(0, 135, 260)).toBeNull();
    });

    it('is in a box that touches its plate only', () => {
      engine.setDrawings([pinned(signpost)]);
      // From off it (a Ctrl/⌘ + drag from on it clones it) to 30 px right of the plate's centre.
      drag([150, 250], [135, 270], { mod: true });
      expect(engine.selection()).toEqual(['s']);
      expect(edits).toHaveLength(0);
    });
  });
});

describe('the Image (D5d2)', () => {
  /** A drawing's shape on a pane, as the engine has it now. */
  function shapeOn(id: string, pane = 0) {
    const shape = engine.shapes(pane).find((item) => item.drawing.id === id);
    if (!shape) throw new Error(`${id} isn't on pane ${pane}`);
    return shape;
  }

  // A picture 400 × 200 pixels shown 200 × 100 CSS px, centred on bar 30 at price 250: at
  // (305, 250), its box 205 to 405 across and 200 to 300 down.
  const picture = {
    file: `${'c'.repeat(64)}.png`,
    fileWidth: 400,
    fileHeight: 200,
    width: 200,
    height: 100,
  };
  const image = newImageDrawing('i', { time: at(30), price: 250 }, picture);

  it('shows its picture in its box round its point, a round handle at each corner', () => {
    engine.setDrawings([image]);
    const shape = shapeOn('i');
    expect(shape.image?.box).toEqual({ left: 205, top: 200, right: 405, bottom: 300 });
    expect(shape.handles).toEqual([
      { x: 205, y: 200, point: 0, square: false },
      { x: 405, y: 200, point: 1, square: false },
      { x: 405, y: 300, point: 2, square: false },
      { x: 205, y: 300, point: 3, square: false },
    ]);
    // Its point on the axes while selected, as a drawing of one point's.
    expect(shape.axis).toEqual([{ x: 305, y: 250, price: 250, time: at(30) }]);
  });

  it('keeps its size in px whatever the chart’s zoom, its point moving with the bars', () => {
    engine.setDrawings([image]);
    host.shift = 40;
    engine.barsChanged();
    expect(shapeOn('i').image?.box).toEqual({ left: 245, top: 200, right: 445, bottom: 300 });
  });

  it('is never placed by a click: its tool isn’t taken', () => {
    engine.setSettings({ tool: 'image' });
    expect(engine.drawingSettings().tool).toBeNull();
    expect(engine.pointerDown(input(105, 300))).toBe(false);
    engine.pointerUp(input(105, 300));
    expect([edits.length, toolDone]).toEqual([0, 0]);
  });

  it('takes the pointer anywhere in its box, its corners’ handles once selected', () => {
    engine.setDrawings([image]);
    expect(engine.hitTest(0, 305, 250)).toEqual({ id: 'i', handle: null });
    expect(engine.hitTest(0, 206, 201)).toEqual({ id: 'i', handle: null });
    expect(engine.hitTest(0, 204, 250)).toBeNull();
    expect(engine.hitTest(0, 305, 301)).toBeNull();
    engine.select(['i']);
    expect(engine.hitTest(0, 405, 300)).toEqual({ id: 'i', handle: 2 });
    expect(engine.hitTest(0, 203, 198)).toEqual({ id: 'i', handle: 0 });
  });

  it('gives the press to a line over it or under it first, as a shape’s background does', () => {
    const line = given('l', 'trend-line', [
      [20, 250],
      [40, 250],
    ]);
    engine.setDrawings([line, image]);
    expect(engine.hitTest(0, 305, 250)).toEqual({ id: 'l', handle: null });
    expect(engine.hitTest(0, 305, 270)).toEqual({ id: 'i', handle: null });
    engine.setDrawings([image, line]);
    expect(engine.hitTest(0, 305, 250)).toEqual({ id: 'l', handle: null });
  });

  it('sizes it by a corner, its shape kept, the opposite corner still, its point between bars', () => {
    engine.setDrawings([image]);
    engine.select(['i']);
    // The bottom right from (405, 300) to (510, 350): 305 across from the top left, so 305 wide
    // and 152.5 tall, its centre at (357.5, 276.25), a quarter of the way from bar 35 to 36.
    drag([405, 300], [510, 350]);
    const [sized] = lastEdit();
    expect(sized?.image).toEqual({ ...picture, width: 305, height: 152.5 });
    expect(sized?.points).toEqual([{ time: at(35) + 15, price: 223.75 }]);
    engine.setDrawings(lastEdit());
    expect(shapeOn('i').image?.box).toEqual({ left: 205, top: 200, right: 510, bottom: 352.5 });
  });

  it('sizes it from its top left too, the bottom right still', () => {
    engine.setDrawings([image]);
    engine.select(['i']);
    drag([205, 200], [105, 180]);
    const [sized] = lastEdit();
    expect([sized?.image?.width, sized?.image?.height]).toEqual([300, 150]);
    engine.setDrawings(lastEdit());
    expect(shapeOn('i').image?.box).toEqual({ left: 105, top: 150, right: 405, bottom: 300 });
  });

  it('keeps the corner where the press took it, so it doesn’t jump', () => {
    engine.setDrawings([image]);
    engine.select(['i']);
    // Pressed 2 px inside the corner, then 100 right and 50 down: the corner to (505, 350).
    drag([403, 298], [503, 348]);
    expect(lastEdit()[0]?.image).toMatchObject({ width: 300, height: 150 });
  });

  it('moves it by its body, by whole bars, its box kept', () => {
    engine.setDrawings([image]);
    drag([305, 250], [327, 240]);
    expect(lastEdit()[0]?.points).toEqual([{ time: at(32), price: 260 }]);
    expect(lastEdit()[0]?.image).toEqual(picture);
  });

  it('keeps a point between bars as it’s moved, by whole bars', () => {
    const between = { ...image, points: [{ time: at(30) + 15, price: 250 }] };
    engine.setDrawings([between]);
    drag([308, 250], [328, 250]);
    expect(lastEdit()[0]?.points).toEqual([{ time: at(32) + 15, price: 250 }]);
  });

  it('is in a box that touches it, across an edge with none of its corners in it', () => {
    engine.setDrawings([image]);
    drag([300, 150], [320, 220], { mod: true });
    expect(engine.selection()).toEqual(['i']);
    expect(edits).toHaveLength(0);
  });

  it('gives the bar and price a click places, for a new one’s point', () => {
    expect(engine.pointOn(0, 308, 250)).toEqual({ time: at(30), price: 250 });
    expect(engine.pointOn(1, 104, 60)).toEqual({ time: at(10), price: 70 });
    host.series = [];
    engine.barsChanged();
    expect(engine.pointOn(0, 308, 250)).toBeNull();
  });
});

/** A Table's grid, a new one's where it has none. */
function newTableOf(drawing: Drawing) {
  if (!drawing.table) throw new Error(`${drawing.id} isn't a Table`);
  return drawing.table;
}

describe('the measurers (D6a)', () => {
  /** A drawing's shape on a pane, as the engine has it now. */
  function shapeOn(id: string, pane = 0) {
    const shape = engine.shapes(pane).find((item) => item.drawing.id === id);
    if (!shape) throw new Error(`${id} isn't on pane ${pane}`);
    return shape;
  }

  it('places a range by two clicks or a press and drag, from its first point to its second', () => {
    engine.setSettings({ tool: 'price-range' });
    click(105, 300);
    click(305, 200);
    expect(lastEdit().map((drawing) => [drawing.tool, drawing.points])).toEqual([
      [
        'price-range',
        [
          { time: at(10), price: 200 },
          { time: at(30), price: 300 },
        ],
      ],
    ]);
    expect(toolDone).toBe(1);
    engine.setSettings({ tool: 'date-range' });
    drag([105, 300], [405, 250]);
    expect(lastEdit()[1]?.points).toEqual([
      { time: at(10), price: 200 },
      { time: at(40), price: 250 },
    ]);
  });

  it('holds no point to 45° with Shift, as its box takes each point as it is', () => {
    engine.setSettings({ tool: 'date-price-range' });
    click(105, 300);
    click(305, 250, { shift: true });
    expect(lastEdit()[0]?.points[1]).toEqual({ time: at(30), price: 250 });
  });

  it('draws a Price range’s lines at both prices, its middle line and arrow, two handles', () => {
    engine.setDrawings([
      given('p', 'price-range', [
        [10, 200],
        [30, 300],
      ]),
    ]);
    const shape = shapeOn('p');
    expect(shape.lines).toEqual([
      [
        { x: 105, y: 300 },
        { x: 305, y: 300 },
      ],
      [
        { x: 105, y: 200 },
        { x: 305, y: 200 },
      ],
      [
        { x: 205, y: 300 },
        { x: 205, y: 200 },
      ],
    ]);
    expect(shape.arrows).toEqual([
      [
        { x: 205, y: 200 },
        { x: 205, y: 300 },
      ],
    ]);
    expect(shape.range).toEqual({
      measures: 'price',
      box: { left: 105, top: 200, right: 305, bottom: 300 },
    });
    expect(shape.handles.map((handle) => handle.point)).toEqual([0, 1]);
    // Its points on the axes while selected, as a two-point drawing's.
    expect(shape.axis.map((point) => point.price)).toEqual([200, 300]);
  });

  it('cuts its middle lines round its text, in its box’s middle', () => {
    const range = given('d', 'date-price-range', [
      [10, 200],
      [30, 300],
    ]);
    range.style.text.value = 'Halving';
    engine.setDrawings([range]);
    const shape = shapeOn('d');
    const field = shape.field;
    expect(field?.lines).toEqual(['Halving']);
    // Centred on the box's middle, (205, 250).
    expect((field?.left ?? 0) + (field?.width ?? 0) / 2).toBeCloseTo(205);
    expect((field?.top ?? 0) + (field?.height ?? 0) / 2).toBeCloseTo(250);
    // Each middle line in two pieces, none of it through the text.
    expect(shape.lines).toHaveLength(4);
    const top = (field?.top ?? 0) - 4;
    const bottom = (field?.top ?? 0) + (field?.height ?? 0) + 4;
    for (const [a, b] of shape.lines.filter(([a, b]) => a.x === b.x)) {
      expect(Math.max(a.y, b.y) <= top || Math.min(a.y, b.y) >= bottom).toBe(true);
    }
  });

  it('takes the pointer on its lines, and in its box only while it’s filled', () => {
    const range = given('r', 'date-range', [
      [10, 200],
      [30, 300],
    ]);
    engine.setDrawings([range]);
    expect(engine.hitTest(0, 150, 220)).toEqual({ id: 'r', handle: null });
    expect(engine.hitTest(0, 106, 230)).toEqual({ id: 'r', handle: null });
    expect(engine.hitTest(0, 150, 320)).toBeNull();
    range.style.fill.on = false;
    engine.setDrawings([{ ...range }]);
    expect(engine.hitTest(0, 150, 220)).toBeNull();
    expect(engine.hitTest(0, 106, 230)).toEqual({ id: 'r', handle: null });
  });

  it('moves one point by its handle, the other staying', () => {
    engine.setDrawings([
      given('p', 'price-range', [
        [10, 200],
        [30, 300],
      ]),
    ]);
    engine.select(['p']);
    drag([305, 200], [405, 150]);
    expect(lastEdit()[0]?.points).toEqual([
      { time: at(10), price: 200 },
      { time: at(40), price: 350 },
    ]);
  });

  it('adds the volume traded from the earlier point’s bar to the later one’s, none without volume', () => {
    // Both ends counted, as TradingView's Measure GIF of January 2025 shows: bars 10 to 30.
    expect(engine.volumeBetween(at(10), at(30))).toBe(21);
    expect(engine.volumeBetween(at(30), at(10))).toBe(21);
    expect(engine.volumeBetween(at(10), at(10))).toBe(1);
    (host as FakeHost & { hasVolume?: () => boolean }).hasVolume = () => false;
    expect(engine.volumeBetween(at(10), at(30))).toBeNull();
  });

  it('counts the bar a point inside it is in, at either end, as a range seen on another interval has', () => {
    // A range drawn on 1h and seen on 4h has a point at 13:00 inside the 4h bar of 12:00: that
    // bar is the point's, counted whichever end the point is (the real check of 23 December).
    expect(engine.volumeBetween(at(10) + 30, at(30) + 30)).toBe(21);
    expect(engine.volumeBetween(at(30) + 30, at(10) + 30)).toBe(21);
    expect(engine.volumeBetween(at(10) + 15, at(10) + 45)).toBe(1);
    // Inside the last bar, and past it: real bars only.
    expect(engine.volumeBetween(at(99) + 30, at(120))).toBe(1);
    expect(engine.volumeBetween(at(100), at(120))).toBe(0);
  });
});

describe('a click of the mouse wheel (§4.52)', () => {
  const across = (id: string, y: number, options: Partial<Drawing> = {}) =>
    given(
      id,
      'trend-line',
      [
        [10, 500 - y],
        [30, 500 - y],
      ],
      options,
    );

  it('removes the drawing under it, selected or not, in one edit, and no other', () => {
    engine.setDrawings([across('a', 100), across('b', 200), across('c', 300)]);
    engine.select(['a', 'b']);
    selections = [];
    expect(engine.wheelClick(input(205, 200))).toBe(true);
    expect(edits.map((list) => list.map((d) => d.id))).toEqual([['a', 'c']]);
    expect(selections).toEqual([['a']]);
    expect(engine.wheelClick(input(205, 300))).toBe(true);
    expect(lastEdit().map((d) => d.id)).toEqual(['a']);
    expect(selections).toEqual([['a']]);
    // Off every drawing: the chart's own.
    expect(engine.wheelClick(input(600, 400))).toBe(false);
    expect(edits).toHaveLength(2);
  });

  it('leaves a locked one, and every one while all are locked', () => {
    engine.setDrawings([across('a', 100, { locked: true }), across('b', 200)]);
    expect(engine.wheelClick(input(205, 100))).toBe(true);
    engine.setSettings({ lockAll: true });
    expect(engine.wheelClick(input(205, 200))).toBe(true);
    expect(edits).toEqual([]);
  });

  it('does nothing with a tool or the ruler in hand, nor while one is drawn or moved', () => {
    engine.setDrawings([across('a', 100)]);
    engine.setSettings({ tool: 'ray' });
    expect(engine.wheelClick(input(205, 100))).toBe(true);
    engine.pointerDown(input(300, 300));
    expect(engine.wheelClick(input(205, 100))).toBe(true);
    engine.cancel();
    engine.setSettings({ tool: null, mode: 'measure' });
    expect(engine.wheelClick(input(205, 100))).toBe(true);
    engine.setSettings({ mode: null });
    engine.pointerDown(input(205, 100));
    engine.pointerMove(input(255, 150), true);
    expect(engine.wheelClick(input(255, 150))).toBe(true);
    engine.pointerUp(input(255, 150));
    expect(edits.every((list) => list.length === 1)).toBe(true);
  });
});

describe('whose the pointer is, the drawings’ or the chart’s (§4.46)', () => {
  const taken = () => engine.takesPointer();

  it('is the drawings’ on one of them, and while one is moved', () => {
    engine.setDrawings([
      given('a', 'trend-line', [
        [10, 200],
        [30, 200],
      ]),
    ]);
    engine.pointerMove(input(500, 100), false);
    expect(taken()).toBe(false);
    engine.pointerMove(input(205, 300), false);
    expect(taken()).toBe(true);
    engine.pointerMove(input(500, 400), false);
    expect(taken()).toBe(false);
    // Pressed with no move before it, as by touch, and moved.
    engine.pointerDown(input(205, 300));
    engine.pointerMove(input(405, 100), true);
    expect(taken()).toBe(true);
    engine.pointerUp(input(405, 100));
    engine.pointerMove(input(500, 400), false);
    expect(taken()).toBe(false);
  });

  it('is the drawings’ with a tool, the ruler or the magnifier in hand', () => {
    expect(taken()).toBe(false);
    engine.setSettings({ tool: 'ray' });
    expect(taken()).toBe(true);
    engine.setSettings({ tool: null, mode: 'measure' });
    expect(taken()).toBe(true);
    engine.setSettings({ mode: null });
    expect(taken()).toBe(false);
  });

  it('is the drawings’ while several are chosen with a box, and a measurement is made', () => {
    engine.pointerDown(input(100, 100, { mod: true }));
    engine.pointerMove(input(300, 300, { mod: true }), true);
    expect(taken()).toBe(true);
    engine.pointerUp(input(300, 300, { mod: true }));
    expect(taken()).toBe(false);
    engine.pointerDown(input(100, 100, { shift: true }));
    engine.pointerUp(input(100, 100, { shift: true }));
    expect(taken()).toBe(true);
    click(300, 300);
    expect(taken()).toBe(false);
  });
});

describe('Measure and Zoom in (D6a)', () => {
  let told: (MeasureState | null)[];
  let zooms: ZoomArea[];
  let modeDone: number;

  beforeEach(() => {
    told = [];
    zooms = [];
    modeDone = 0;
    engine = new DrawingEngine(host, {
      onEdit: (drawings) => edits.push(drawings),
      onSelect: (selected) => selections.push([...selected]),
      onToolDone: () => toolDone++,
      newId: () => `n${++ids}`,
      onMeasure: (state) => told.push(state),
      onZoom: (area) => zooms.push(area),
      onModeDone: () => modeDone++,
    });
  });

  it('measures from a Shift+click, its end following the pointer to the next click', () => {
    // TradingView's GIF of January 2025: Shift+click, move, click; the measurement stays.
    expect(engine.pointerDown(input(105, 300, { shift: true }))).toBe(true);
    engine.pointerUp(input(105, 300, { shift: true }));
    expect(told).toEqual(['measuring']);
    expect(host.panning.at(-1)).toBe(false);
    engine.pointerMove(input(303, 98), false);
    // On the bar under the pointer, at its price: whole bars, as its "169 bars" counts them.
    const following = engine.measured(0);
    expect(following?.from).toEqual({ time: at(10), price: 200 });
    expect(following?.to).toEqual({ time: at(30), price: 402 });
    expect(following?.bars).toBe(20);
    expect(following?.volume).toBe(21);
    expect(following?.done).toBe(false);
    expect(following?.a).toEqual({ x: 105, y: 300 });
    click(305, 100);
    expect(told).toEqual(['measuring', 'shown']);
    expect(engine.measured(0)?.done).toBe(true);
    expect(engine.measured(0)?.to).toEqual({ time: at(30), price: 400 });
    expect(engine.measured(1)).toBeNull();
    expect(host.panning.at(-1)).toBe(true);
    // A measurement isn't a drawing: nothing is kept or selected.
    expect(edits).toHaveLength(0);
    expect(engine.selection()).toEqual([]);
    // The next press takes it away, and goes on as it would have (the chart's own drag).
    expect(engine.pointerDown(input(500, 250))).toBe(false);
    engine.pointerUp(input(500, 250));
    expect(engine.measured(0)).toBeNull();
    expect(told).toEqual(['measuring', 'shown', null]);
  });

  it('measures in one Shift + drag, set where it’s let go, kept on its pane', () => {
    drag([105, 300], [205, 400], { shift: true });
    expect(told).toEqual(['measuring', 'shown']);
    const set = engine.measured(0);
    expect(set?.to).toEqual({ time: at(20), price: 100 });
    expect(set?.bars).toBe(10);
    expect(set?.done).toBe(true);
    engine.cancel();
    drag([105, 300], [905, 650], { shift: true });
    // Its last pixels' bar and price: bar 79 under x 799, the price at y 499.
    expect(engine.measured(0)?.b).toEqual({ x: 795, y: 499 });
  });

  it('measures from a plain click with the ruler on, which goes off once it’s set', () => {
    engine.setSettings({ cursor: 'arrow' });
    expect(host.cursor).toBe('default');
    engine.setSettings({ mode: 'measure' });
    expect(host.cursor).toBe('crosshair');
    click(105, 300);
    expect(told).toEqual(['measuring']);
    expect(modeDone).toBe(0);
    click(305, 100);
    expect(told).toEqual(['measuring', 'shown']);
    expect(modeDone).toBe(1);
  });

  it('leaves Shift on a drawing to the drawing, with Ctrl/⌘ to the box, with a tool to the tool', () => {
    const line = given('a', 'trend-line', [
      [10, 200],
      [30, 400],
    ]);
    engine.setDrawings([line]);
    engine.pointerDown(input(205, 200, { shift: true }));
    engine.pointerUp(input(205, 200, { shift: true }));
    expect(engine.measured(0)).toBeNull();
    expect(engine.selection()).toEqual(['a']);
    engine.pointerDown(input(600, 450, { shift: true, mod: true }));
    engine.pointerMove(input(650, 480, { shift: true, mod: true }), true);
    expect(engine.measured(0)).toBeNull();
    expect(engine.selectionBox(0)).not.toBeNull();
    engine.pointerUp(input(650, 480, { shift: true, mod: true }));
    engine.setSettings({ tool: 'trend-line' });
    click(605, 300, { shift: true });
    expect(engine.measured(0)).toBeNull();
    expect(engine.debug().placing).not.toBeNull();
    expect(told).toEqual([]);
  });

  it('lets a measurement go on Escape or a right-click, the ruler going off', () => {
    engine.setSettings({ mode: 'measure' });
    click(105, 300);
    expect(engine.cancel()).toBe(true);
    expect(engine.measured(0)).toBeNull();
    expect(told).toEqual(['measuring', null]);
    expect(modeDone).toBe(1);
    expect(host.panning.at(-1)).toBe(true);
    engine.setSettings({ mode: null });
    click(105, 300, { shift: true });
    expect(engine.rightClick()).toBe(true);
    expect(engine.measured(0)).toBeNull();
    // One left on the chart: Escape takes it away too.
    click(105, 300, { shift: true });
    click(305, 100);
    expect(engine.cancel()).toBe(true);
    expect(engine.measured(0)).toBeNull();
    expect(modeDone).toBe(1);
    // The ruler on, nothing measured yet: Escape turns it off.
    engine.setSettings({ mode: 'measure' });
    expect(engine.cancel()).toBe(true);
    expect(modeDone).toBe(2);
  });

  it('lets one being made go when a tool is picked, and one left go with the chart’s new bars', () => {
    click(105, 300, { shift: true });
    engine.setSettings({ tool: 'trend-line' });
    expect(engine.measured(0)).toBeNull();
    expect(host.panning.at(-1)).toBe(true);
    engine.setSettings({ tool: null });
    click(105, 300, { shift: true });
    click(305, 100);
    engine.dropMeasurement();
    expect(engine.measured(0)).toBeNull();
    expect(told.at(-1)).toBeNull();
  });

  it('zooms into the area dragged with the magnifier, between bars, which goes off', () => {
    engine.setSettings({ mode: 'zoom' });
    engine.pointerDown(input(100, 100));
    engine.pointerMove(input(300, 400), true);
    expect(engine.zoomBox(0)).toEqual({ left: 100, top: 100, right: 300, bottom: 400 });
    engine.pointerUp(input(300, 400));
    expect(zooms).toEqual([{ pane: 0, from: 9.5, to: 29.5, low: 100, high: 400 }]);
    expect(engine.zoomBox(0)).toBeNull();
    expect(modeDone).toBe(1);
    expect(told).toEqual([]);
    // On an indicator's pane, at its values; chosen click by click.
    click(300, 150, { pane: 1 });
    engine.pointerMove(input(100, 50, { pane: 1 }), false);
    click(100, 50, { pane: 1 });
    expect(zooms[1]).toEqual({ pane: 1, from: 9.5, to: 29.5, low: 25, high: 75 });
  });

  it('zooms into no area under 3 px across, and keeps the prices of one under 3 px tall', () => {
    engine.setSettings({ mode: 'zoom' });
    drag([100, 100], [102, 300]);
    expect(zooms).toEqual([]);
    expect(modeDone).toBe(1);
    drag([100, 100], [300, 102]);
    expect(zooms).toEqual([{ pane: 0, from: 9.5, to: 29.5, low: null, high: null }]);
  });
});

describe('alert marks (D6b)', () => {
  beforeEach(() => {
    engine = new DrawingEngine(host, {
      onEdit: (drawings) => edits.push(drawings),
      onSelect: (selected) => selections.push([...selected]),
      newId: () => `n${++ids}`,
    });
  });

  const alertOn = (drawing: string, state: AlertMark['state'], level: number | null = null) => ({
    drawing,
    level,
    state,
    title: `Crossing ${drawing}`,
  });

  // A trend line from (105, 300) to (205, 250): its mark 17 px above its middle, (155, 275).
  const line = () =>
    given('a', 'trend-line', [
      [10, 200],
      [20, 250],
    ]);
  const MARK = {
    x: 155 - (17 * 50) / Math.hypot(100, 50),
    y: 275 - (17 * 100) / Math.hypot(100, 50),
  };

  it('marks a drawing with alerts beside it, in its color, grey while they are all stopped', () => {
    const a = line();
    // On the RSI pane, at 50 and 70 (y 100 and 60).
    const rsi = given(
      'c',
      'trend-line',
      [
        [10, 50],
        [20, 70],
      ],
      { pane: 'rsi' },
    );
    engine.setDrawings([a, { ...line(), id: 'b' }, rsi]);
    engine.setAlertMarks([alertOn('a', 'active')]);
    const [mark, ...others] = engine.alertMarksOn(0);
    expect(others).toEqual([]);
    expect(mark?.id).toBe('a');
    expect(mark?.x).toBeCloseTo(MARK.x, 6);
    expect(mark?.y).toBeCloseTo(MARK.y, 6);
    expect(mark?.color).toBe(a.style.color.slice(0, 7));
    expect(mark?.state).toBe('active');
    engine.setAlertMarks([alertOn('a', 'stopped')]);
    expect(engine.alertMarksOn(0)[0]?.color).toBe(STOPPED_MARK_COLOR);
    // An indicator pane's drawing is marked on its own pane alone.
    engine.setAlertMarks([alertOn('c', 'active')]);
    expect(engine.alertMarksOn(0)).toEqual([]);
    expect(engine.alertMarksOn(1).map((m) => m.id)).toEqual(['c']);
  });

  it('shows no mark while its drawing is hidden, or every drawing is', () => {
    engine.setDrawings([{ ...line(), hidden: true }]);
    engine.setAlertMarks([alertOn('a', 'active')]);
    expect(engine.alertMarksOn(0)).toEqual([]);
    engine.setDrawings([line()]);
    expect(engine.alertMarksOn(0)).toHaveLength(1);
    engine.setSettings({ hideAll: true });
    expect(engine.alertMarksOn(0)).toEqual([]);
    expect(engine.alertMarkAt(input(MARK.x, MARK.y))).toBeNull();
  });

  it('repaints when the marks change, not when the same ones come again', () => {
    engine.setDrawings([line()]);
    engine.setAlertMarks([alertOn('a', 'active')]);
    const updates = host.updates;
    engine.setAlertMarks([alertOn('a', 'active')]);
    expect(host.updates).toBe(updates);
    engine.setAlertMarks([alertOn('a', 'stopped')]);
    expect(host.updates).toBe(updates + 1);
    engine.setAlertMarks([{ ...alertOn('a', 'stopped'), title: 'Another' }]);
    expect(host.updates).toBe(updates + 2);
    engine.setAlertMarks([]);
    expect(host.updates).toBe(updates + 3);
  });

  it('takes the pointer within 9 px of its middle, but not where a handle is', () => {
    engine.setDrawings([line()]);
    engine.setAlertMarks([alertOn('a', 'active')]);
    const at = (dx: number, dy: number) => engine.alertMarkAt(input(MARK.x + dx, MARK.y + dy));
    expect(at(0, 0)?.id).toBe('a');
    expect(at(0, 0)?.level).toBeNull();
    expect(at(-8.9, 0)?.id).toBe('a');
    expect(at(-9.1, 0)).toBeNull();
    // A short line's mark is beside its end's handle, which a press there takes once it shows.
    const short = given('a', 'trend-line', [
      [10, 200],
      [12, 200],
    ]);
    engine.setDrawings([short]);
    const place = engine.alertMarksOn(0)[0] as { x: number; y: number };
    const near = input(place.x - 6, place.y + 6);
    expect(engine.alertMarkAt(near)?.id).toBe('a');
    click(place.x, 300);
    expect(engine.selection()).toEqual(['a']);
    expect(engine.hitTest(0, near.x, near.y)?.handle).toBe(0);
    expect(engine.alertMarkAt(near)).toBeNull();
  });

  it('is part of its drawing for a press: it selects and drags it, over the line under it', () => {
    // A horizontal line at 240 runs through the mark's middle (y 260).
    const level = given('h', 'horizontal-line', [[0, 500 - MARK.y]]);
    engine.setDrawings([line(), level]);
    engine.setAlertMarks([alertOn('a', 'active')]);
    click(MARK.x + 3, MARK.y - 3);
    expect(engine.selection()).toEqual(['a']);
    expect(edits).toEqual([]);
    engine.pointerDown(input(MARK.x, MARK.y));
    engine.pointerMove(input(MARK.x + 50, MARK.y), true);
    engine.pointerUp(input(MARK.x + 50, MARK.y));
    expect(edits).toHaveLength(1);
    expect(edits[0]?.find((d) => d.id === 'a')?.points.map((p) => p.time)).toEqual(
      line().points.map((p) => p.time + 5 * 60),
    );
    // Off the mark, the line under it is selected as before.
    click(MARK.x - 40, MARK.y);
    expect(engine.selection()).toEqual(['h']);
  });

  it('leaves a press to a tool held, the eraser, and Measure', () => {
    engine.setDrawings([line()]);
    engine.setAlertMarks([alertOn('a', 'active')]);
    const at = () => engine.alertMarkAt(input(MARK.x, MARK.y));
    engine.setSettings({ cursor: 'eraser' });
    expect(at()).toBeNull();
    engine.setSettings({ cursor: 'arrow', mode: 'measure' });
    expect(at()).toBeNull();
    engine.setSettings({ mode: null, tool: 'ray' });
    expect(at()).toBeNull();
    engine.setSettings({ tool: null });
    expect(at()?.id).toBe('a');
  });

  it('hovered, hovers its drawing and shows its description, until off it or its drawing is dragged', () => {
    // A horizontal line under the mark: hovered off the mark alone.
    engine.setDrawings([line(), given('h', 'horizontal-line', [[0, 500 - MARK.y]])]);
    engine.setAlertMarks([alertOn('a', 'active')]);
    engine.setSettings({ cursor: 'cross' });
    engine.pointerMove(input(MARK.x, MARK.y), false);
    expect(host.cursor).toBe('pointer');
    expect(host.tooltip).toBe('Crossing a');
    expect(engine.debug().hover).toBe('a');
    // Its words change with its alert's.
    engine.setAlertMarks([{ ...alertOn('a', 'active'), title: 'Less Than a' }]);
    expect(host.tooltip).toBe('Less Than a');
    engine.pointerMove(input(MARK.x + 40, MARK.y), false);
    expect(engine.debug().hover).toBe('h');
    expect(host.tooltip).toBeNull();
    engine.pointerMove(input(600, 50), false);
    expect(host.cursor).toBe('crosshair');
    // Its alerts gone, its description goes with it.
    engine.pointerMove(input(MARK.x, MARK.y), false);
    engine.setAlertMarks([]);
    expect(host.tooltip).toBeNull();
    // Dragging the drawing by it: none.
    engine.setAlertMarks([alertOn('a', 'active')]);
    engine.pointerMove(input(MARK.x, MARK.y), false);
    expect(host.tooltip).toBe('Crossing a');
    engine.pointerDown(input(MARK.x, MARK.y));
    engine.pointerMove(input(MARK.x + 10, MARK.y), true);
    expect(host.tooltip).toBeNull();
    engine.pointerUp(input(MARK.x + 10, MARK.y));
  });

  it('takes the topmost of two marks in one place', () => {
    engine.setDrawings([line(), { ...line(), id: 'b' }]);
    engine.setAlertMarks([alertOn('a', 'active'), alertOn('b', 'active')]);
    expect(engine.alertMarkAt(input(MARK.x, MARK.y))?.id).toBe('b');
  });

  it('marks a vertical line on its own pane alone, though it crosses every pane', () => {
    engine.setDrawings([given('v', 'vertical-line', [[30, 200]])]);
    engine.setAlertMarks([alertOn('v', 'active')]);
    // Left of it, halfway down its pane: x 305 − 17.
    expect(engine.alertMarksOn(0).map(({ id, x, y }) => ({ id, x, y }))).toEqual([
      { id: 'v', x: 288, y: 250 },
    ]);
    expect(engine.shapes(1)).toHaveLength(1);
    expect(engine.alertMarksOn(1)).toEqual([]);
  });

  it('follows its drawing while the drawing is dragged', () => {
    engine.setDrawings([line()]);
    engine.setAlertMarks([alertOn('a', 'active')]);
    engine.pointerDown(input(155, 275));
    engine.pointerMove(input(205, 275), true);
    const [mark] = engine.alertMarksOn(0);
    expect(mark?.x).toBeCloseTo(MARK.x + 50, 6);
    expect(mark?.y).toBeCloseTo(MARK.y, 6);
    engine.pointerUp(input(205, 275));
  });
});

describe('the Fib retracement, extension and channel (D7a)', () => {
  let typed: [string, Drawing | null][];

  beforeEach(() => {
    typed = [];
    engine = new DrawingEngine(host, {
      onEdit: (drawings) => edits.push(drawings),
      onSelect: (selected) => selections.push([...selected]),
      onToolDone: () => toolDone++,
      onType: (id, added) => typed.push([id, added]),
      newId: () => `n${++ids}`,
    });
  });

  /** A drawing's shape on a pane, as the engine has it now. */
  function shapeOn(id: string, pane = 0) {
    const shape = engine.shapes(pane).find((item) => item.drawing.id === id);
    if (!shape) throw new Error(`${id} isn't on pane ${pane}`);
    return shape;
  }

  const styled = (drawing: Drawing, change: (style: DrawingStyle) => void): Drawing => {
    const style = structuredClone(drawing.style);
    change(style);
    return { ...drawing, style };
  };
  /** Only these levels on, their labels off unless asked for. */
  const only =
    (...shown: number[]) =>
    (style: DrawingStyle) => {
      for (const level of style.levels) level.visible = shown.includes(level.coeff);
    };
  /**
   * A retracement from bar 10 at 100 to bar 30 at 300, its levels 0, 0.5 and 1 at y 200, 300 and
   * 400, from x 105 to 305, their texts' middle at 205.
   */
  const fib = (change: (style: DrawingStyle) => void = () => {}) =>
    styled(
      given('f', 'fib-retracement', [
        [10, 100],
        [30, 300],
      ]),
      (style) => {
        only(0, 0.5, 1)(style);
        change(style);
      },
    );
  /** The index of a coefficient in the dialog's order. */
  const indexOf = (coeff: number) =>
    defaultDrawingStyle('fib-retracement').levels.findIndex((level) => level.coeff === coeff);
  const HALF = indexOf(0.5);
  const textOf = (id: string, index: number) => {
    const shape = shapeOn(id);
    const level = shape.levels?.find((item) => item.index === index);
    if (!level) throw new Error(`no level ${index}`);
    return engine.levelTexts(shape, level);
  };

  it('are drawn again when the price scale turns logarithmic, based on it only if so set (D7f)', () => {
    const based = fib((style) => {
      style.fib.logScale = true;
    });
    const half = () => {
      const level = shapeOn('f').levels?.find((item) => item.index === HALF);
      if (!level) throw new Error('no level');
      return level.price;
    };
    // This host's ys stay even in price, so what tells the two apart is the price worked out: on a
    // logarithmic scale from the level's place on the pane, on a regular one from the points'.
    host.yToPrice = (_pane, y) => 1000 - y;
    engine.setDrawings([based]);
    expect(half()).toBe(200);
    host.log = true;
    expect(half()).toBe(700);
    host.log = false;
    expect(half()).toBe(200);
    engine.setDrawings([fib()]);
    host.log = true;
    expect(half()).toBe(200);
  });

  describe('their alerts’ marks, one a level (D7b)', () => {
    const alertOn = (coeff: number, state: AlertMark['state'] = 'active'): AlertMark => ({
      drawing: 'f',
      level: indexOf(coeff),
      state,
      title: `Crossing ${coeff}`,
    });

    it('sit past their levels’ right ends, each in its level’s color, grey while stopped', () => {
      const drawing = fib();
      engine.setDrawings([drawing]);
      engine.setAlertMarks([alertOn(0.5), alertOn(1, 'stopped')]);
      expect(engine.alertMarksOn(0)).toEqual([
        {
          id: 'f',
          level: HALF,
          x: 319,
          y: 300,
          color: drawing.style.levels[HALF]?.color,
          state: 'active',
          title: 'Crossing 0.5',
        },
        {
          id: 'f',
          level: indexOf(1),
          x: 319,
          y: 400,
          color: STOPPED_MARK_COLOR,
          state: 'stopped',
          title: 'Crossing 1',
        },
      ]);
      expect(engine.alertMarkAt(input(319, 300))?.level).toBe(HALF);
      expect(engine.alertMarkAt(input(319, 400))?.level).toBe(indexOf(1));
      expect(engine.alertMarkAt(input(319, 350))).toBeNull();
      // The line is left out round each mark alone.
      const shape = shapeOn('f');
      expect(engine.levelMark(shape, HALF)).toEqual({ x: 319, y: 300 });
      expect(engine.levelMark(shape, indexOf(0))).toBeNull();
    });

    it('go with their level: hidden, extended to the pane’s edge, or reversed', () => {
      engine.setDrawings([fib(only(0, 1))]);
      engine.setAlertMarks([alertOn(0.5)]);
      expect(engine.alertMarksOn(0)).toEqual([]);
      // Hidden among shown ones, it takes no other's place.
      engine.setDrawings([fib()]);
      engine.setAlertMarks([alertOn(0.236)]);
      expect(engine.alertMarksOn(0)).toEqual([]);
      engine.setAlertMarks([alertOn(0.5)]);
      engine.setDrawings([
        fib((style) => {
          style.extendRight = true;
        }),
      ]);
      // The pane is 800 px wide: 18 px inside its edge.
      expect(engine.alertMarksOn(0)[0]).toMatchObject({ x: 782, y: 300 });
      engine.setDrawings([
        fib((style) => {
          style.fib.reverse = true;
        }),
      ]);
      engine.setAlertMarks([alertOn(1)]);
      expect(engine.alertMarksOn(0)[0]).toMatchObject({ x: 319, y: 200 });
    });

    it('repaint when one goes to another level, its words the same', () => {
      engine.setDrawings([fib()]);
      engine.setAlertMarks([{ ...alertOn(0.5), title: 'Mine' }]);
      const painted = host.updates;
      engine.setAlertMarks([{ ...alertOn(0.5), title: 'Mine' }]);
      expect(host.updates).toBe(painted);
      engine.setAlertMarks([{ ...alertOn(1), title: 'Mine' }]);
      expect(host.updates).toBe(painted + 1);
    });

    it('type nothing when clicked, though the level under them is typed on', () => {
      engine.setDrawings([fib()]);
      engine.setAlertMarks([alertOn(0.5)]);
      click(205, 300);
      expect(engine.selection()).toEqual(['f']);
      typed = [];
      click(319, 300);
      expect(typed).toEqual([]);
      expect(engine.selection()).toEqual(['f']);
    });
  });

  describe('removing one level (D7b)', () => {
    /** Each level's row that shows, in the last save's drawing. */
    const shownIn = (drawings: readonly Drawing[], id = 'f') =>
      drawings
        .find((drawing) => drawing.id === id)
        ?.style.levels.flatMap((level) => (level.visible ? [level.coeff] : []));

    it('the Eraser with Ctrl or ⌘ on a level hides that level alone, in one change', () => {
      engine.setDrawings([fib()]);
      engine.setSettings({ cursor: 'eraser' });
      engine.pointerDown(input(250, 301, { mod: true }));
      engine.pointerUp(input(250, 301, { mod: true }));
      expect(edits).toHaveLength(1);
      expect(shownIn(lastEdit())).toEqual([0, 1]);
      // Its handles too are on levels: on the first point, level 1.
      engine.pointerDown(input(105, 400, { mod: true }));
      engine.pointerUp(input(105, 400, { mod: true }));
      expect(shownIn(lastEdit())).toEqual([0]);
      // Without the key, the whole drawing goes, as before.
      click(250, 200);
      expect(lastEdit()).toEqual([]);
    });

    it('leaves the drawing whole off its levels: on its trend line, or on another tool', () => {
      const line = given('l', 'horizontal-line', [[0, 50]]);
      engine.setDrawings([fib(), line]);
      engine.setSettings({ cursor: 'eraser' });
      // Its trend line, halfway between two levels.
      engine.pointerDown(input(155, 350, { mod: true }));
      engine.pointerUp(input(155, 350, { mod: true }));
      expect(edits).toEqual([]);
      // Another tool has no levels: the Eraser takes it whole, with the key or not.
      engine.pointerDown(input(600, 450, { mod: true }));
      engine.pointerUp(input(600, 450, { mod: true }));
      expect(lastEdit().map((drawing) => drawing.id)).toEqual(['f']);
    });

    it('works without the Eraser too, on every Fib tool, but not on a locked drawing', () => {
      const at50 = input(250, 300);
      engine.setDrawings([{ ...fib(), locked: true }]);
      expect(engine.removeLevel(at50)).toBe(false);
      engine.setDrawings([fib()]);
      engine.setSettings({ lockAll: true });
      expect(engine.removeLevel(at50)).toBe(false);
      engine.setSettings({ lockAll: false, tool: 'ray' });
      expect(engine.removeLevel(at50)).toBe(false);
      engine.setSettings({ tool: null });
      expect(edits).toEqual([]);
      expect(engine.removeLevel(at50)).toBe(true);
      expect(shownIn(lastEdit())).toEqual([0, 1]);
      expect(engine.removeLevel(input(600, 100))).toBe(false);
      for (const tool of ['trend-based-fib-extension', 'fib-channel'] as const) {
        const three = styled(
          given('t', tool, [
            [10, 100],
            [30, 300],
            [40, 200],
          ]),
          only(0, 1),
        );
        engine.setDrawings([three]);
        const look = shapeOn('t').looks.find((item) => item.level === 0) ?? shapeOn('t').looks[0];
        const { a, b } = look as { a: { x: number; y: number }; b: { x: number; y: number } };
        const middle = input((a.x * 3 + b.x) / 4, (a.y * 3 + b.y) / 4);
        expect(engine.removeLevel(middle)).toBe(true);
        expect(shownIn(lastEdit(), 't')).toHaveLength(1);
      }
    });
  });

  describe('placing', () => {
    it('places a retracement with two clicks or a drag, and doesn’t start typing', () => {
      engine.setSettings({ tool: 'fib-retracement' });
      click(105, 400);
      // Its two points in one place: its handles alone, not seven labels on each other.
      expect(shapeOn('preview')).toMatchObject({ looks: [], lines: [], levels: null });
      expect(shapeOn('preview').handles).toHaveLength(2);
      engine.pointerMove(input(305, 200), false);
      expect(shapeOn('preview').levels).toHaveLength(11);
      click(305, 200);
      expect(lastEdit()[0]?.points).toEqual([
        { time: at(10), price: 100 },
        { time: at(30), price: 300 },
      ]);
      expect([typed, engine.typingId(), engine.selection(), toolDone]).toEqual([
        [],
        null,
        ['n1'],
        1,
      ]);
      engine.setSettings({ tool: 'fib-retracement' });
      drag([105, 400], [305, 200]);
      expect(lastEdit()).toHaveLength(2);
      expect(lastEdit()[1]?.points[1]).toEqual({ time: at(30), price: 300 });
    });

    it('places an extension with three clicks, its trend line alone until the second is down', () => {
      engine.setSettings({ tool: 'trend-based-fib-extension' });
      click(105, 400);
      engine.pointerMove(input(205, 300), false);
      const { drawing, lines, looks, levels } = shapeOn('preview');
      expect(drawing.tool).toBe('trend-based-fib-extension');
      expect(lines).toEqual([
        [
          { x: 105, y: 400 },
          { x: 205, y: 300 },
        ],
      ]);
      expect([looks, levels]).toEqual([[], []]);
      click(205, 300);
      engine.pointerMove(input(305, 350), false);
      expect(shapeOn('preview').levels).toHaveLength(11);
      click(305, 350);
      expect(lastEdit()[0]?.points.map((point) => point.price)).toEqual([100, 200, 150]);
      expect(toolDone).toBe(1);
    });

    it('places a channel with three clicks, its level 0 alone until the second is down', () => {
      engine.setSettings({ tool: 'fib-channel' });
      click(105, 400);
      engine.pointerMove(input(205, 300), false);
      const { looks, lines, levels } = shapeOn('preview');
      expect(lines).toEqual([]);
      expect(looks).toEqual([
        {
          a: { x: 105, y: 400 },
          b: { x: 205, y: 300 },
          color: '#808080',
          width: 2,
          lineStyle: 'solid',
          coeff: 0,
          level: indexOf(0),
        },
      ]);
      expect(levels?.map((level) => level.label)).toEqual(['0 (100)']);
      click(205, 300);
      click(155, 200);
      // Its third point stays where it's clicked, as TradingView's image shows its handle.
      expect(lastEdit()[0]?.points).toEqual([
        { time: at(10), price: 100 },
        { time: at(20), price: 200 },
        { time: at(15), price: 300 },
      ]);
    });

    it('holds no 45° with Shift, which TradingView’s shortcuts give the trend line and channel', () => {
      engine.setSettings({ tool: 'fib-retracement' });
      click(105, 400);
      engine.pointerMove(input(305, 390, { shift: true }), false);
      click(305, 390, { shift: true });
      expect(lastEdit()[0]?.points[1]).toEqual({ time: at(30), price: 110 });
    });
  });

  describe('its levels on the chart', () => {
    it('writes each level and its price as the pane’s scale does, marking its points on the axes', () => {
      (host as DrawingHost).formatPrice = (_pane, price) => price.toFixed(2);
      engine.setDrawings([fib()]);
      const shape = shapeOn('f');
      expect(shape.levels?.map(({ label, price }) => [label, price])).toEqual([
        ['0 (300.00)', 300],
        ['0.5 (200.00)', 200],
        ['1 (100.00)', 100],
      ]);
      expect(shape.axis.map(({ price }) => price)).toEqual([100, 300]);
      expect(shape.axisLabels).toBe(true);
    });

    it('writes percents, or levels or prices alone, as its settings say', () => {
      const labels = (change: (style: DrawingStyle) => void) => {
        engine.setDrawings([fib(change)]);
        return shapeOn('f').levels?.map((level) => level.label);
      };
      const percents = (style: DrawingStyle) => {
        style.fib.percents = true;
      };
      const noPrices = (style: DrawingStyle) => {
        style.fib.showPrices = false;
      };
      const noLevels = (style: DrawingStyle) => {
        style.fib.showLevels = false;
      };
      expect(labels(percents)).toEqual(['0.00% (300)', '50.00% (200)', '100.00% (100)']);
      expect(labels(noPrices)).toEqual(['0', '0.5', '1']);
      expect(labels(noLevels)).toEqual(['(300)', '(200)', '(100)']);
    });

    it('writes a coefficient to 4 decimals, a channel’s to 3', () => {
      const fine = (style: DrawingStyle) => {
        style.fib.showPrices = false;
        for (const level of style.levels) if (level.coeff === 0.5) level.coeff = 0.12345;
      };
      const channel = styled(
        given('c', 'fib-channel', [
          [10, 100],
          [30, 100],
          [10, 300],
        ]),
        only(0, 0.5),
      );
      fine(channel.style);
      engine.setDrawings([fib(fine), channel]);
      const labels = (id: string) => shapeOn(id).levels?.map((level) => level.label);
      expect(labels('f')).toEqual(['0', '0.1235', '1']);
      expect(labels('c')).toEqual(['0', '0.123']);
    });

    it('is drawn on its own pane alone, by that pane’s scale', () => {
      const drawing = styled(
        {
          ...given('r', 'fib-retracement', [
            [10, 30],
            [30, 70],
          ]),
          pane: 'rsi',
        },
        only(0, 0.5, 1),
      );
      engine.setDrawings([drawing]);
      expect(engine.shapes(0)).toEqual([]);
      // A value v at y = 200 − 2v.
      expect(shapeOn('r', 1).levels?.map((level) => level.ends[0].y)).toEqual([60, 100, 140]);
    });

    it('takes a press on a level, its label or its trend line, never on a band between them', () => {
      engine.setDrawings([fib()]);
      const hit = { id: 'f', handle: null };
      expect(engine.hitTest(0, 150, 304)).toEqual(hit);
      // "0.5 (200)" to the left of its start: 9 characters of 7.2 px, 4 + 4 px off it.
      expect(engine.hitTest(0, 60, 296)).toEqual(hit);
      expect(engine.hitTest(0, 60, 280)).toBeNull();
      // The trend line, halfway between levels 0.5 and 0.
      expect(engine.hitTest(0, 255, 250)).toEqual(hit);
      // Its bands go through to the chart, its background on (TradingView's GIFs).
      expect(shapeOn('f').fills).toHaveLength(2);
      expect(engine.hitTest(0, 150, 250)).toBeNull();
      expect(engine.pointerDown(input(150, 250))).toBe(false);
    });

    it('moves a point by its handle, and the whole by a level', () => {
      engine.setDrawings([fib()]);
      engine.select(['f']);
      drag([305, 200], [405, 100]);
      expect(lastEdit()[0]?.points).toEqual([
        { time: at(10), price: 100 },
        { time: at(40), price: 400 },
      ]);
      // 0.5 is now at (100 + 400) / 2, y 250.
      drag([150, 250], [170, 240]);
      expect(lastEdit()[0]?.points).toEqual([
        { time: at(12), price: 110 },
        { time: at(42), price: 410 },
      ]);
    });
  });

  describe('typing on a level', () => {
    it('shows "+ Add text" on the level under the pointer once the tool is selected alone', () => {
      engine.setDrawings([fib()]);
      // Hovered, not selected: nothing but its handles.
      engine.pointerMove(input(150, 300), false);
      expect([engine.debug().hover, engine.debug().hoverLevel, host.cursor]).toEqual([
        'f',
        null,
        'pointer',
      ]);
      expect(textOf('f', HALF)).toMatchObject({ text: null, gaps: [] });
      // One click on a level selects it, and that level has it at once.
      click(150, 300);
      expect(engine.selection()).toEqual(['f']);
      expect(engine.hoveredLevel('f')).toBe(HALF);
      // 10 characters of 7.2 px round x 205, its line left out 4 px each side (12 / 3).
      const { text, gaps } = textOf('f', HALF);
      expect(text).toMatchObject({ lines: ['+ Add text'], left: 169, top: 294, width: 72 });
      expect(text?.placeholder).toBe(true);
      expect(gaps).toEqual([{ left: 165, top: 290, right: 245, bottom: 310 }]);
      expect(textOf('f', indexOf(0))).toMatchObject({ text: null, gaps: [] });
      // On its words, an I-beam; on another level, its own; off them all, none.
      engine.pointerMove(input(205, 298), false);
      expect(host.cursor).toBe('text');
      engine.pointerMove(input(150, 402), false);
      expect([engine.hoveredLevel('f'), host.cursor]).toEqual([indexOf(1), 'pointer']);
      engine.pointerMove(input(600, 50), false);
      expect(engine.hoveredLevel('f')).toBeNull();
      expect(textOf('f', indexOf(1)).text).toBeNull();
    });

    it('types in the level clicked: "Add text" while it’s empty, then its text, centred', () => {
      engine.setDrawings([fib()]);
      engine.select(['f']);
      click(205, 300);
      expect(typed).toEqual([['f', null]]);
      expect([engine.typingId(), engine.typingLevel('f')]).toEqual(['f', HALF]);
      // No "+", its line left out round it (TradingView's GIF of typing on an extension).
      expect(engine.textField('f')).toMatchObject({
        pane: 0,
        field: { lines: ['Add text'], placeholder: true, color: '#4CAF50' },
      });
      expect(engine.textField('f')?.field.width).toBeCloseTo(8 * 7.2, 9);
      expect(textOf('f', HALF).gaps).toHaveLength(1);
      const typedIn = (value: string) =>
        engine.setDrawings([
          fib((style) => {
            for (const level of style.levels) if (level.coeff === 0.5) level.text = value;
          }),
        ]);
      typedIn('Hi');
      const field = engine.textField('f')?.field;
      expect(field).toMatchObject({ lines: ['Hi'], placeholder: false });
      expect(field?.left).toBeCloseTo(205 - 7.2, 9);
      // Only spaces keep their width while it's typed in, and show nothing after.
      typedIn('  ');
      expect(engine.textField('f')?.field.width).toBeCloseTo(14.4, 9);
      engine.stopTyping();
      expect([engine.typingId(), engine.typingLevel('f')]).toEqual([null, null]);
      engine.pointerMove(input(600, 50), false);
      expect(textOf('f', HALF)).toMatchObject({ text: null, gaps: [] });
    });

    it('takes a press on a level’s text to type in it again, and a drag there moves the tool', () => {
      const drawing = fib((style) => {
        for (const level of style.levels) if (level.coeff === 0.5) level.text = 'Support';
      });
      engine.setDrawings([drawing]);
      click(205, 295);
      expect([engine.selection(), typed]).toEqual([['f'], []]);
      // Under the pointer it keeps its text: "+ Add text" is for a level with none.
      engine.pointerMove(input(205, 295), false);
      expect(engine.hoveredLevel('f')).toBe(HALF);
      expect(textOf('f', HALF).text).toMatchObject({ lines: ['Support'], placeholder: false });
      drag([205, 295], [225, 285]);
      expect(typed).toEqual([]);
      expect(lastEdit()[0]?.points[0]).toEqual({ time: at(12), price: 110 });
      engine.setDrawings([drawing]);
      click(205, 295);
      expect(typed).toEqual([['f', null]]);
      expect(engine.textField('f')?.field.lines).toEqual(['Support']);
    });

    it('takes the level whose line or text is nearest where levels crowd each other', () => {
      // 0.5 and 0.618 of a retracement 40 px tall are 4.7 px apart: their texts overlap.
      const drawing = styled(
        given('f', 'fib-retracement', [
          [10, 200],
          [30, 240],
        ]),
        only(0.5, 0.618),
      );
      engine.setDrawings([drawing]);
      engine.select(['f']);
      const [half, golden] = shapeOn('f').levels?.map((level) => level.ends[0].y) ?? [];
      expect((golden as number) - (half as number)).toBeCloseTo(4.72, 9);
      for (const [y, level] of [
        [half, HALF],
        [golden, indexOf(0.618)],
        [(golden as number) + 3, indexOf(0.618)],
      ] as const) {
        engine.pointerMove(input(205, y as number), false);
        expect(engine.hoveredLevel('f')).toBe(level);
      }
    });

    it('writes a label and a text in one place as one, and types after the label', () => {
      const together = (value: string) =>
        fib((style) => {
          style.fib.textH = 'left';
          for (const level of style.levels) if (level.coeff === 0.5) level.text = value;
        });
      engine.setDrawings([together('Hold')]);
      const { label, text } = textOf('f', HALF);
      expect([label?.lines, text?.lines]).toEqual([['0.5 (200) · '], ['Hold']]);
      expect(text?.left).toBeCloseTo((label?.left ?? 0) + 12 * 7.2, 9);
      expect((text?.left ?? 0) + (text?.width ?? 0)).toBeCloseTo(105 - 8, 9);
      engine.select(['f']);
      click(80, 300);
      expect(engine.typingLevel('f')).toBe(HALF);
      expect(engine.textField('f')?.field.lines).toEqual(['Hold']);
    });

    it('doesn’t type on a channel’s levels, a locked tool’s, or with its Text off', () => {
      const cannot = (drawing: Drawing, x: number, y: number) => {
        engine.setDrawings([drawing]);
        engine.select([drawing.id]);
        engine.pointerMove(input(x, y), false);
        expect(engine.debug().hover).toBe(drawing.id);
        expect(engine.hoveredLevel(drawing.id)).toBeNull();
        expect(host.cursor).toBe('pointer');
        click(x, y);
        expect(engine.typingId()).toBeNull();
      };
      cannot({ ...fib(), locked: true }, 205, 300);
      cannot(
        fib((style) => {
          style.fib.showText = false;
        }),
        205,
        300,
      );
      const channel = given('c', 'fib-channel', [
        [10, 200],
        [30, 200],
        [10, 100],
      ]);
      cannot(channel, 205, 300);
      expect(typed).toEqual([]);
    });

    it('hides its texts with Text off, keeping them', () => {
      engine.setDrawings([
        fib((style) => {
          for (const level of style.levels) level.text = 'Kept';
          style.fib.showText = false;
        }),
      ]);
      expect(textOf('f', HALF)).toMatchObject({ text: null, gaps: [] });
      expect(textOf('f', HALF).label?.lines).toEqual(['0.5 (200)']);
    });

    it('stops with its selection, its drawing or another level', () => {
      engine.setDrawings([fib()]);
      engine.select(['f']);
      click(205, 300);
      engine.setDrawings([]);
      expect([engine.typingId(), engine.debug().typingLevel]).toEqual([null, null]);
      engine.setDrawings([fib()]);
      engine.select(['f']);
      click(205, 300);
      engine.stopTyping();
      click(205, 400);
      expect(engine.typingLevel('f')).toBe(indexOf(1));
      expect(engine.textField('f')?.field.top).toBe(394);
    });
  });
});

describe('the Fib time zone, speed resistance fan, Trend-based fib time and Pitchfan (D7c)', () => {
  const shapeOn = (id: string, pane = 0) => {
    const shape = engine.shapes(pane).find((item) => item.drawing.id === id);
    if (!shape) throw new Error(`${id} isn't on pane ${pane}`);
    return shape;
  };
  const styled = (drawing: Drawing, change: (style: DrawingStyle) => void): Drawing => {
    const style = structuredClone(drawing.style);
    change(style);
    return { ...drawing, style };
  };
  /** Where a tool's shown levels stand, by their coefficient: each a line down its pane. */
  const levelsAt = (id: string) =>
    Object.fromEntries(
      (shapeOn(id).levels ?? []).map((level) => [level.coeff, level.ends[0]?.x ?? null]),
    );
  /** The levels still shown in the last save's drawing, from one of its two lists. */
  const shownIn = (list: 'levels' | 'timeLevels') =>
    lastEdit()[0]?.style[list].flatMap((level) => (level.visible ? [level.coeff] : []));

  const zone = given('z', 'fib-time-zone', [
    [10, 100],
    [15, 300],
  ]);
  const time = given('t', 'trend-based-fib-time', [
    [10, 100],
    [20, 300],
    [30, 200],
  ]);
  const fan = given('s', 'fib-speed-resistance-fan', [
    [10, 100],
    [18, 300],
  ]);
  const pitch = given('p', 'pitchfan', [
    [10, 250],
    [30, 350],
    [30, 150],
  ]);

  describe('placing', () => {
    it('places a time zone with two clicks, its levels following the pointer from the first', () => {
      engine.setSettings({ tool: 'fib-time-zone' });
      click(105, 400);
      // Its two points in one place: its handles alone.
      expect(shapeOn('preview')).toMatchObject({ looks: [], lines: [], levels: null });
      expect(shapeOn('preview').handles).toHaveLength(2);
      engine.pointerMove(input(135, 300), false);
      expect(levelsAt('preview')).toMatchObject({ 0: 105, 1: 135, 2: 165, 13: 495 });
      engine.pointerMove(input(145, 300), false);
      expect(levelsAt('preview')).toMatchObject({ 0: 105, 1: 145, 2: 185, 13: 625 });
      click(145, 300);
      expect(lastEdit()[0]).toMatchObject({
        tool: 'fib-time-zone',
        points: [
          { time: at(10), price: 100 },
          { time: at(14), price: 200 },
        ],
      });
      expect([engine.selection(), engine.typingId(), toolDone]).toEqual([['n1'], null, 1]);
    });

    it('places a Trend-based fib time with three, its trend line alone until the second', () => {
      engine.setSettings({ tool: 'trend-based-fib-time' });
      click(105, 400);
      engine.pointerMove(input(205, 300), false);
      expect(shapeOn('preview')).toMatchObject({ looks: [], fills: [], levels: [] });
      expect(shapeOn('preview').lines).toEqual([
        [
          { x: 105, y: 400 },
          { x: 205, y: 300 },
        ],
      ]);
      click(205, 300);
      engine.pointerMove(input(305, 350), false);
      expect(levelsAt('preview')).toMatchObject({ 0: 305, 0.382: 345, 1: 405, 3: 605 });
      expect(shapeOn('preview').fills).toHaveLength(9);
      click(355, 350);
      expect(lastEdit()[0]?.points.map((point) => point.time)).toEqual([at(10), at(20), at(35)]);
      expect(toolDone).toBe(1);
    });

    it('places a fan with two, its rays, bands and labels following the pointer', () => {
      engine.setSettings({ tool: 'fib-speed-resistance-fan' });
      click(105, 400);
      expect(shapeOn('preview')).toMatchObject({ looks: [], steps: null, labels: [] });
      engine.pointerMove(input(185, 200), false);
      expect(shapeOn('preview').labels).toHaveLength(28);
      expect(shapeOn('preview').fills).toHaveLength(12);
      click(185, 200);
      expect(lastEdit()[0]?.points[1]).toEqual({ time: at(18), price: 300 });
    });

    it('places a Pitchfan with three, the line from its first point alone until the second', () => {
      engine.setSettings({ tool: 'pitchfan' });
      click(105, 250);
      engine.pointerMove(input(305, 150), false);
      expect(shapeOn('preview')).toMatchObject({ looks: [], fills: [] });
      expect(shapeOn('preview').lines).toHaveLength(1);
      click(305, 150);
      engine.pointerMove(input(305, 350), false);
      // 0.5 and 1, on each side, with a band each.
      expect(shapeOn('preview').looks.map((look) => look.coeff)).toEqual([0.5, 1, 0.5, 1]);
      expect(shapeOn('preview').fills).toHaveLength(4);
      click(305, 350);
      expect(lastEdit()[0]?.points.map((point) => point.price)).toEqual([250, 350, 150]);
      // Its first two points in one place and the third elsewhere still make one, as a pitchfork's.
      engine.setSettings({ tool: 'pitchfan' });
      for (const [x, y] of [
        [105, 250],
        [105, 250],
        [305, 350],
      ] as const)
        click(x, y);
      expect(edits).toHaveLength(2);
    });

    it('holds a fan to 45° with Shift, as TradingView’s list has it, and none of the others', () => {
      const second = (tool: DrawingTool) => {
        engine.setSettings({ tool });
        click(105, 400);
        engine.pointerMove(input(205, 310, { shift: true }), false);
        const point = engine.debug().placing?.points[1];
        engine.setSettings({ tool: null });
        return point;
      };
      expect(second('fib-speed-resistance-fan')).toEqual({ time: at(20), price: 200 });
      for (const tool of ['fib-time-zone', 'trend-based-fib-time', 'pitchfan'] as const) {
        expect(second(tool)).toEqual({ time: at(20), price: 190 });
      }
    });
  });

  describe('on the chart', () => {
    it('stand on their own pane alone: a time tool’s lines go down no other', () => {
      const rsi = { ...zone, id: 'r', pane: 'rsi' };
      engine.setDrawings([zone, time, fan, pitch, rsi]);
      expect(engine.shapes(0).map((shape) => shape.drawing.id)).toEqual(['z', 't', 's', 'p']);
      expect(engine.shapes(1).map((shape) => shape.drawing.id)).toEqual(['r']);
      const heights = (id: string, pane: number) =>
        shapeOn(id, pane).levels?.[0]?.ends.map((end) => end.y);
      expect([heights('z', 0), heights('r', 1)]).toEqual([
        [-4, 504],
        [-4, 204],
      ]);
    });

    it('label a time tool’s levels by their numbers, each in its line’s color', () => {
      const thick = styled(time, (style) => {
        for (const level of style.levels) level.width = 4;
      });
      engine.setDrawings([time, { ...thick, id: 'w' }]);
      const [, second] = shapeOn('t').levels ?? [];
      expect([second?.label, second?.color]).toEqual(['0.382', '#F23645']);
      // Right of its line at the pane's foot: 4 px and the line's own width.
      expect(second?.texts.label).toMatchObject({ left: 345 + 6, top: 500 - 16 });
      expect(shapeOn('w').levels?.[1]?.texts.label?.left).toBe(345 + 8);
    });

    it('keep a level where the bars will be, past the last one', () => {
      engine.setDrawings([
        given('z', 'fib-time-zone', [
          [95, 100],
          [98, 100],
        ]),
      ]);
      expect(levelsAt('z')).toMatchObject({ 0: 955, 1: 985, 5: 1105 });
    });
  });

  describe('clicks', () => {
    it('take a time tool by its levels, its trend line and its labels, never by its bands', () => {
      engine.setDrawings([time]);
      const hit = (x: number, y: number) => engine.hitTest(0, x, y)?.id ?? null;
      expect(hit(407, 60)).toBe('t');
      expect(hit(155, 300)).toBe('t');
      // 0.382's label, right of its line; and between two levels, a band.
      expect(hit(360, 490)).toBe('t');
      expect([hit(430, 60), hit(430, 490)]).toEqual([null, null]);
    });

    it('take a fan by its rays, grid and labels, never by its bands', () => {
      engine.setDrawings([fan]);
      const hit = (x: number, y: number) => engine.hitTest(0, x, y)?.id ?? null;
      // The diagonal, a grid line (point 2's bar, far from every ray) and a label under the box.
      expect([hit(145, 300), hit(185, 375), hit(105, 415)]).toEqual(['s', 's', 's']);
      expect(hit(400, 250)).toBeNull();
    });

    it('take a Pitchfan by its median, its side and its rays, never by its bands', () => {
      engine.setDrawings([pitch]);
      const hit = (x: number, y: number) => engine.hitTest(0, x, y)?.id ?? null;
      expect([hit(500, 250), hit(305, 280), hit(205, 200)]).toEqual(['p', 'p', 'p']);
      expect(hit(500, 200)).toBeNull();
    });

    it('move the whole drawing, or one of its points by its handle', () => {
      engine.setDrawings([fan]);
      drag([145, 300], [165, 290]);
      expect(lastEdit()[0]?.points).toEqual([
        { time: at(12), price: 110 },
        { time: at(20), price: 310 },
      ]);
      engine.select(['s']);
      drag([205, 190], [225, 150]);
      expect(lastEdit()[0]?.points).toEqual([
        { time: at(12), price: 110 },
        { time: at(22), price: 350 },
      ]);
    });
  });

  describe('removing one level', () => {
    const wipe = (x: number, y: number) => {
      engine.setSettings({ cursor: 'eraser' });
      engine.pointerDown(input(x, y, { mod: true }));
      engine.pointerUp(input(x, y, { mod: true }));
    };

    it('hides a time tool’s level pressed, and leaves the drawing whole off them', () => {
      engine.setDrawings([time]);
      wipe(155, 300);
      expect(edits).toEqual([]);
      wipe(405, 60);
      expect(shownIn('levels')).toEqual([0, 0.382, 0.618, 1.382, 1.618, 2, 2.382, 2.618, 3]);
    });

    it('hides a fan’s price level by its ray, a time level by its own', () => {
      engine.setDrawings([fan]);
      // Its grid isn't a level: the line at point 2's bar, where no ray is near.
      wipe(185, 375);
      expect(edits).toEqual([]);
      // 0.5's price ray, at twice point 2's bar; and 1's time ray, straight up from point 1.
      wipe(265, 200);
      expect([shownIn('levels'), shownIn('timeLevels')]).toEqual([
        [0, 0.25, 0.382, 0.618, 0.75, 1],
        [0, 0.25, 0.382, 0.5, 0.618, 0.75, 1],
      ]);
      wipe(105, 60);
      expect([shownIn('levels')?.length, shownIn('timeLevels')]).toEqual([
        6,
        [0, 0.25, 0.382, 0.5, 0.618, 0.75],
      ]);
      // Near point 1, where several are within reach, the nearest: 1's price ray, level with it.
      wipe(115, 400);
      expect(shownIn('levels')).toEqual([0, 0.25, 0.382, 0.618, 0.75]);
    });

    it('hides a Pitchfan’s level on both sides by either ray, never its median', () => {
      engine.setDrawings([pitch]);
      wipe(500, 250);
      expect(edits).toEqual([]);
      wipe(205, 300);
      expect(shownIn('levels')).toEqual([0.5]);
      expect(shapeOn('p').looks.map((look) => look.coeff)).toEqual([0.5, 0.5]);
    });
  });
});

describe('the Fib circles, spiral, speed resistance arcs and wedge (D7d)', () => {
  const shapeOn = (id: string, pane = 0) => {
    const shape = engine.shapes(pane).find((item) => item.drawing.id === id);
    if (!shape) throw new Error(`${id} isn't on pane ${pane}`);
    return shape;
  };
  const hit = (x: number, y: number) => engine.hitTest(0, x, y)?.id ?? null;
  /** How far out each of a drawing's circles or arcs is, across. */
  const reaches = (id: string) =>
    Object.fromEntries(shapeOn(id).arcs.map((arc) => [arc.coeff, Math.round(arc.rx * 10) / 10]));
  const shownLevels = () =>
    lastEdit()[0]?.style.levels.flatMap((level) => (level.visible ? [level.coeff] : []));

  // Round (255, 250), level 1's 50 px out.
  const circles = given('c', 'fib-circles', [
    [20, 200],
    [30, 300],
  ]);
  // Over (305, 350), level 1's 100 px out.
  const arcs = given('a', 'fib-speed-resistance-arcs', [
    [30, 150],
    [36, 230],
  ]);
  // From (105, 50), 300 px across and as far down.
  const wedge = given('w', 'fib-wedge', [
    [10, 450],
    [40, 450],
    [10, 150],
  ]);
  // From (405, 250), its ray to the right, a fifth of it 10 px.
  const spiral = given('s', 'fib-spiral', [
    [40, 250],
    [45, 250],
  ]);

  describe('placing', () => {
    it('places the circles, the arcs and the spiral with two clicks, following the pointer', () => {
      for (const tool of ['fib-circles', 'fib-speed-resistance-arcs', 'fib-spiral'] as const) {
        engine.setSettings({ tool });
        click(205, 300);
        // Its two points in one place: its handles alone.
        expect(shapeOn('preview')).toMatchObject({ steps: null, arcs: [], paths: [] });
        expect(shapeOn('preview').handles).toHaveLength(2);
        engine.pointerMove(input(265, 220), false);
        const levels = tool === 'fib-spiral' ? 0 : 11;
        expect(shapeOn('preview').arcs).toHaveLength(levels);
        expect(shapeOn('preview').steps?.length).toBeGreaterThan(1);
        click(305, 200);
        expect(lastEdit().at(-1)).toMatchObject({
          tool,
          points: [
            { time: at(20), price: 200 },
            { time: at(30), price: 300 },
          ],
        });
      }
      expect(toolDone).toBe(3);
    });

    it('places a wedge with three, its first side alone until the second', () => {
      engine.setSettings({ tool: 'fib-wedge' });
      click(105, 50);
      engine.pointerMove(input(305, 50), false);
      expect(shapeOn('preview')).toMatchObject({ arcs: [], lines: [[{ x: 105 }, { x: 305 }]] });
      click(405, 50);
      engine.pointerMove(input(105, 90), false);
      // However near the pointer is, its third point is as far out as its second.
      expect(shapeOn('preview').points[2]).toEqual({ x: 105, y: 350 });
      expect(reaches('preview')).toMatchObject({ 0.5: 150, 1: 300 });
      expect(shapeOn('preview').arcs[0]).toMatchObject({ from: 0, to: Math.PI / 2 });
      expect(toolDone).toBe(0);
      click(300, 245);
      const [apex, second, third] = lastEdit()[0]?.points ?? [];
      expect([apex, second]).toEqual([
        { time: at(10), price: 450 },
        { time: at(40), price: 450 },
      ]);
      // 45° down its arc is 212 px across, on the bar nearest there, at the arc's own height.
      expect(third).toEqual({ time: at(31), price: expect.closeTo(450 - 300 * Math.SQRT1_2) });
      expect(toolDone).toBe(1);
    });

    it('keeps the magnet off a wedge’s third point', () => {
      engine.setSettings({ tool: 'fib-wedge', magnetOn: true, magnet: 'strong' });
      click(105, 388);
      click(405, 388);
      engine.pointerMove(input(105, 375), false);
      const [first, second, third] = engine.debug().placing?.points ?? [];
      // The magnet took its first two to their bars' prices; its third is as far over the first
      // as the second is away, its own bar's prices left alone.
      expect(first).toEqual({ time: at(10), price: 110 });
      expect(second).toEqual({ time: at(40), price: 130 });
      expect(third?.time).toBe(at(10));
      expect(third?.price).toBeCloseTo(110 + Math.hypot(300, 20));
    });

    it('keeps none whose first two points are in one place', () => {
      engine.setSettings({ tool: 'fib-wedge' });
      click(105, 50);
      click(105, 50);
      click(305, 250);
      engine.setSettings({ tool: 'fib-circles' });
      click(105, 50);
      click(105, 50);
      expect(edits).toEqual([]);
    });

    it('makes the circles round with Shift, and holds none of the others', () => {
      const second = (tool: DrawingTool, x: number, y: number) => {
        engine.setSettings({ tool });
        click(205, 300);
        engine.pointerMove(input(x, y, { shift: true }), false);
        const point = engine.debug().placing?.points[1];
        const [arc] = shapeOn('preview').arcs;
        engine.setSettings({ tool: null });
        return [point, arc && arc.rx === arc.ry];
      };
      // As far up as across, or as far down, whatever the pointer's own height.
      expect(second('fib-circles', 305, 260)).toEqual([{ time: at(30), price: 300 }, true]);
      expect(second('fib-circles', 305, 330)).toEqual([{ time: at(30), price: 100 }, true]);
      const free = { time: at(30), price: 240 };
      expect(second('fib-speed-resistance-arcs', 305, 260)[0]).toEqual(free);
      expect(second('fib-spiral', 305, 260)[0]).toEqual(free);
      expect(second('fib-wedge', 305, 260)[0]).toEqual(free);
    });
  });

  describe('clicks', () => {
    it('take the circles by their rings, trend line and labels, never by a band', () => {
      engine.setDrawings([circles]);
      expect(reaches('c')).toMatchObject({ 0.5: 25, 1: 50, 1.618: 80.9 });
      expect([hit(255, 304), hit(174, 250), hit(270, 235)]).toEqual(['c', 'c', 'c']);
      // 2.618's label, left of its circle's foot; and between two rings.
      expect([hit(230, 387), hit(190, 250), hit(255, 150)]).toEqual(['c', null, null]);
    });

    it('take the arcs by their half, and the other half with Full circles', () => {
      engine.setDrawings([arcs]);
      // Level 1's top and its right end; under them, nothing.
      expect([hit(305, 252), hit(405, 348), hit(305, 450)]).toEqual(['a', 'a', null]);
      const style = structuredClone(arcs.style);
      style.fib.fullCircles = true;
      engine.setDrawings([{ ...arcs, style }]);
      expect(hit(305, 450)).toBe('a');
    });

    it('take the wedge by its sides and arcs, and not beside them', () => {
      engine.setDrawings([wedge]);
      const along = (r: number, angle: number) =>
        hit(
          105 + r * Math.cos((angle * Math.PI) / 180),
          50 + r * Math.sin((angle * Math.PI) / 180),
        );
      expect([hit(255, 52), hit(103, 200), along(300, 30), along(150, 70)]).toEqual([
        ...['w', 'w', 'w', 'w'],
      ]);
      expect([along(270, 30), along(300, 120), along(300, -20)]).toEqual([null, null, null]);
    });

    it('take the spiral by its curve and its ray, however far on', () => {
      engine.setDrawings([spiral]);
      // Three quarters round it's 3 fifths out, up; the ray runs on to the pane's edge.
      expect([hit(405, 220), hit(780, 252)]).toEqual(['s', 's']);
      expect(hit(405, 300)).toBe(null);
      const style = structuredClone(spiral.style);
      style.fib.counterclockwise = true;
      engine.setDrawings([{ ...spiral, style }]);
      expect([hit(405, 220), hit(405, 280)]).toEqual([null, 's']);
    });

    it('select one whose ring a box touches, not one it lies between the rings of', () => {
      engine.setDrawings([circles]);
      drag([250, 310], [262, 322], { mod: true });
      expect(engine.selection()).toEqual([]);
      drag([250, 322], [262, 340], { mod: true });
      expect(engine.selection()).toEqual(['c']);
      // A box no higher than a line, across one side of a ring.
      engine.select([]);
      drag([160, 250], [185, 250], { mod: true });
      expect(engine.selection()).toEqual(['c']);
    });

    it('stand on their own pane alone', () => {
      engine.setDrawings([circles, { ...spiral, pane: 'rsi' }]);
      expect(engine.shapes(0).map((shape) => shape.drawing.id)).toEqual(['c']);
      expect(engine.shapes(1).map((shape) => shape.drawing.id)).toEqual(['s']);
    });
  });

  describe('drags', () => {
    it('move a point by its handle, the circles kept round with Shift', () => {
      engine.setDrawings([circles]);
      engine.select(['c']);
      drag([305, 200], [345, 220]);
      expect(lastEdit()[0]?.points[1]).toEqual({ time: at(34), price: 280 });
      drag([205, 300], [245, 310], { shift: true });
      // 100 px across from its second point, so 100 under it.
      expect(lastEdit()[0]?.points[0]).toEqual({ time: at(24), price: 180 });
    });

    it('take a wedge’s third point round its arc', () => {
      engine.setDrawings([wedge]);
      engine.select(['w']);
      drag([105, 350], [500, 445]);
      expect(lastEdit()[0]?.points).toEqual([
        ...wedge.points.slice(0, 2),
        { time: at(31), price: expect.closeTo(450 - 300 * Math.SQRT1_2) },
      ]);
    });

    it('keep a wedge’s third point on its arc as its others move, towards where it was', () => {
      engine.setDrawings([wedge]);
      engine.select(['w']);
      drag([405, 50], [305, 50]);
      expect(lastEdit()[0]?.points).toEqual([
        { time: at(10), price: 450 },
        { time: at(30), price: 450 },
        { time: at(10), price: 250 },
      ]);
      engine.setDrawings([wedge]);
      // Its first point 100 px right: its second 200 px away, its third towards (105, 350).
      drag([105, 50], [205, 50]);
      const [first, second, third] = lastEdit()[0]?.points ?? [];
      expect([first?.time, second?.time, third?.time]).toEqual([at(20), at(40), at(14)]);
      expect(third?.price).toBeCloseTo(450 - 200 * Math.sin(Math.atan2(300, -100)));
    });

    it('move the whole of one with every point the same way', () => {
      engine.setDrawings([wedge]);
      drag([255, 50], [285, 70]);
      expect(lastEdit()[0]?.points).toEqual([
        { time: at(13), price: 430 },
        { time: at(43), price: 430 },
        { time: at(13), price: 130 },
      ]);
    });
  });

  it('end a wedge’s second side at its point within half a bar of the arc, else on it', () => {
    const third = (price: number) => {
      const points = [...wedge.points.slice(0, 2), { time: at(10), price }];
      engine.setDrawings([{ ...wedge, points }]);
      return shapeOn('w').lines[1]?.[1].y;
    };
    // A bar is 10 px: 305 px down is where a bar may put it, 315 where only a scale does.
    expect([third(145), third(135)]).toEqual([355, 350]);
  });

  describe('removing one level', () => {
    const wipe = (x: number, y: number) => {
      engine.setSettings({ cursor: 'eraser' });
      engine.pointerDown(input(x, y, { mod: true }));
      engine.pointerUp(input(x, y, { mod: true }));
    };
    const but = (drawing: Drawing, ...gone: number[]) =>
      drawing.style.levels.flatMap(({ coeff, visible }) =>
        visible && !gone.includes(coeff) ? [coeff] : [],
      );

    it('hides the circle or arc pressed, and leaves the drawing whole off them', () => {
      engine.setDrawings([circles]);
      wipe(174, 250);
      expect(shownLevels()).toEqual(but(circles, 1.618));
      engine.setDrawings([arcs]);
      wipe(305, 250);
      expect(shownLevels()).toEqual(but(arcs, 1));
      engine.setDrawings([wedge]);
      // Its own side, away from the arcs' ends; then 0.5's arc.
      wipe(373, 52);
      expect(edits).toHaveLength(2);
      wipe(105 + 150 * Math.SQRT1_2, 50 + 150 * Math.SQRT1_2);
      expect(shownLevels()).toEqual(but(wedge, 0.5));
    });

    it('takes nothing off a spiral, which has none', () => {
      engine.setDrawings([spiral]);
      wipe(405, 220);
      expect(edits).toEqual([]);
      expect(shapeOn('s').drawing).toEqual(spiral);
    });
  });
});

describe('the Gann box, square, square fixed and fan (D7e)', () => {
  const shapeOn = (id: string, pane = 0) => {
    const shape = engine.shapes(pane).find((item) => item.drawing.id === id);
    if (!shape) throw new Error(`${id} isn't on pane ${pane}`);
    return shape;
  };
  const hit = (x: number, y: number) => engine.hitTest(0, x, y)?.id ?? null;
  const styled = (drawing: Drawing, change: (style: DrawingStyle) => void): Drawing => {
    const style = structuredClone(drawing.style);
    change(style);
    return { ...drawing, style };
  };

  // From (105, 400) to (505, 200): its level 0.5 at y 300, and at x 305, bar 30.
  const box = given('b', 'gann-box', [
    [10, 100],
    [50, 300],
  ]);
  // From (105, 400) to (605, 150): a unit is 100 px across and 50 up; 250 over 50 bars, so 5 a bar.
  const square = given('q', 'gann-square', [
    [10, 100],
    [60, 350],
  ]);
  // Its two points 50 px apart, so 250 px a side: from (105, 400) to (355, 150).
  const fixed = given('x', 'gann-square-fixed', [
    [10, 100],
    [14, 130],
  ]);
  // Its 1/1 through (105, 400) and (305, 300).
  const fan = given('f', 'gann-fan', [
    [10, 100],
    [30, 200],
  ]);

  describe('placing', () => {
    it('places each with two clicks, whole from the first as it follows the pointer', () => {
      for (const tool of GANN_TOOLS) {
        engine.setSettings({ tool });
        click(105, 400);
        // Its two points in one place: its handles alone.
        expect(shapeOn('preview')).toMatchObject({ steps: null, looks: [] });
        expect(shapeOn('preview').handles).toHaveLength(2);
        engine.pointerMove(input(285, 310), false);
        expect(shapeOn('preview').looks.length).toBeGreaterThan(5);
        expect(shapeOn('preview').handles).toHaveLength(tool === 'gann-box' ? 4 : 2);
        click(305, 300);
        expect(lastEdit().at(-1)).toMatchObject({
          tool,
          points: [
            { time: at(10), price: 100 },
            { time: at(30), price: 200 },
          ],
        });
      }
      expect(toolDone).toBe(4);
    });

    it('keeps none whose two points are in one place, and holds none with Shift', () => {
      for (const tool of GANN_TOOLS) {
        engine.setSettings({ tool });
        click(105, 400);
        click(105, 400);
        expect(edits).toEqual([]);
        engine.setSettings({ tool });
        click(105, 400);
        engine.pointerMove(input(305, 390, { shift: true }), false);
        expect(engine.debug().placing?.points[1]).toEqual({ time: at(30), price: 110 });
        engine.cancel();
      }
    });

    it('stands on the pane it was drawn in, its prices by that pane’s own scale', () => {
      // The RSI pane's 20 is at y 160, its 80 at y 40, 50 between them.
      const points = [
        { time: at(10), price: 20 },
        { time: at(50), price: 80 },
      ];
      engine.setDrawings([{ ...box, points, pane: 'rsi' }]);
      expect(engine.shapes(0)).toEqual([]);
      const half = shapeOn('b', 1).looks.find(
        (look) => look.list === 'levels' && look.coeff === 0.5,
      );
      expect([half?.a.y, half?.b.y]).toEqual([100, 100]);
    });
  });

  describe('a square’s texts', () => {
    const texts = (id = 'q') => shapeOn(id).labels.map((label) => label.lines[0]);

    it('says its price range, its ratio and its bars, the way it was drawn', () => {
      engine.setDrawings([square]);
      expect(texts()).toEqual(['250', '5.0000000', '50']);
      const [p1, p2] = square.points as [DrawingPoint, DrawingPoint];
      engine.setDrawings([{ ...square, points: [p2, p1] }]);
      // The fake host has no price format of its own, so its minus is a hyphen: the bars' is ours.
      expect(texts()).toEqual(['-250', '5.0000000', '\u221250']);
    });

    it('has none with Ranges and ratio off, and a fixed one never has', () => {
      const off = styled(square, (style) => {
        style.gann.metrics.on = false;
      });
      engine.setDrawings([off, fixed]);
      expect([texts(), texts('x')]).toEqual([[], []]);
    });
  });

  describe('clicks', () => {
    it('take a box by its lines, labels and bands', () => {
      engine.setDrawings([box]);
      expect([hit(200, 302), hit(303, 330)]).toEqual(['b', 'b']);
      // Its 0.5's labels, right of it and over it; then inside a band, off every line.
      expect([hit(522, 300), hit(305, 188), hit(380, 375)]).toEqual(['b', 'b', 'b']);
      expect([hit(700, 300), hit(305, 460), hit(60, 250)]).toEqual([null, null, null]);
      const bare = styled(box, (style) => {
        style.fill.on = false;
        style.gann.timeFill.on = false;
      });
      engine.setDrawings([bare]);
      expect([hit(200, 302), hit(480, 380)]).toEqual(['b', null]);
    });

    it('take a line under a box’s or a square’s bands before them', () => {
      const line = given('l', 'horizontal-line', [[0, 115]]);
      engine.setDrawings([line, box]);
      expect([hit(180, 385), hit(180, 375)]).toEqual(['l', 'b']);
      engine.setDrawings([line, square]);
      expect(hit(455, 385)).toBe('l');
    });

    it('take a square by its lines, fans, arcs and bands, as far as its last arc', () => {
      engine.setDrawings([square]);
      // Its side and its 2 across, its 1x1, its arc through 5x0, and in the band under that.
      expect([hit(605, 190), hit(590, 300), hit(435, 235)]).toEqual(['q', 'q', 'q']);
      expect([hit(322.9, 175), hit(420, 225)]).toEqual(['q', 'q']);
      // Past the last arc, in the corner by its second point; and outside the square.
      expect([hit(575, 225), hit(105, 450)]).toEqual([null, null]);
    });

    it('take a fixed square as far as it goes, five times its two points’ distance', () => {
      engine.setDrawings([fixed]);
      expect(shapeOn('x').handles.map(({ x, y }) => [x, y])).toEqual([
        [105, 400],
        [145, 370],
      ]);
      expect([hit(355, 200), hit(200, 150), hit(370, 200)]).toEqual(['x', 'x', null]);
    });

    it('take a fan by its rays, however far on, and never by a band', () => {
      engine.setDrawings([fan]);
      expect(shapeOn('f').fills.length).toBeGreaterThan(0);
      expect([hit(305, 301), hit(705, 101)]).toEqual(['f', 'f']);
      // Between its 1/1 and its 1/2; and before its first point.
      expect([hit(305, 325), hit(90, 407)]).toEqual([null, null]);
    });
  });

  describe('drags', () => {
    it('size a box from each of its four corners', () => {
      const dragged = (from: [number, number], to: [number, number]) => {
        engine.setDrawings([box]);
        engine.select(['b']);
        drag(from, to);
        return lastEdit()[0]?.points.map(({ time, price }) => [(time - T0) / STEP, price]);
      };
      const by = ([x, y]: [number, number]): [number, number] => [x + 20, y - 30];
      const first: [number, number] = [105, 400];
      const second: [number, number] = [505, 200];
      expect(dragged(first, by(first))).toEqual([
        [12, 130],
        [50, 300],
      ]);
      expect(dragged(second, by(second))).toEqual([
        [10, 100],
        [52, 330],
      ]);
      // Its foot's other corner: the second point's bar, the first one's price; then the last.
      expect(dragged([505, 400], [525, 370])).toEqual([
        [10, 130],
        [52, 300],
      ]);
      expect(dragged([105, 200], [125, 170])).toEqual([
        [12, 100],
        [50, 330],
      ]);
    });

    it('keep the magnet on a box’s corners, and Shift out of them', () => {
      engine.setDrawings([box]);
      engine.select(['b']);
      engine.setSettings({ magnetOn: true, magnet: 'strong' });
      // Bar 52's low, 142, is its price nearest 130.
      drag([505, 400], [525, 370], { shift: true });
      expect(lastEdit()[0]?.points).toEqual([
        { time: at(10), price: 142 },
        { time: at(52), price: 300 },
      ]);
    });

    it('keep a square’s ratio with Shift, on the pointer’s bar and its side', () => {
      const dragged = (from: [number, number], to: [number, number], shift = true) => {
        engine.setDrawings([square]);
        engine.select(['q']);
        drag(from, to, { shift });
        return lastEdit()[0]?.points.map(({ time, price }) => [(time - T0) / STEP, price]);
      };
      engine.setSettings({ magnetOn: true, magnet: 'strong' });
      // 40 bars from its first point: 5 a bar is 200 over it, and 200 under with the pointer there.
      expect(dragged([605, 150], [505, 300])).toEqual([
        [10, 100],
        [50, 300],
      ]);
      expect(dragged([605, 150], [505, 450])).toEqual([
        [10, 100],
        [50, -100],
      ]);
      // Its first point the same way, from its second.
      expect(dragged([105, 400], [205, 380])).toEqual([
        [20, 150],
        [60, 350],
      ]);
      expect(shapeOn('q').labels[1]?.lines[0]).toBe('5.0000000');
      engine.setSettings({ magnetOn: false });
      // Without Shift, and on the other point's own bar, it goes where the pointer is.
      expect(dragged([605, 150], [505, 300], false)).toEqual([
        [10, 100],
        [50, 200],
      ]);
      expect(dragged([605, 150], [105, 200])).toEqual([
        [10, 100],
        [10, 300],
      ]);
    });

    it('hold nothing with Shift on a fixed square or a fan', () => {
      for (const drawing of [fixed, fan]) {
        engine.setDrawings([drawing]);
        engine.select([drawing.id]);
        const { x, y } = shapeOn(drawing.id).handles[1] as { x: number; y: number };
        drag([x, y], [405, 290], { shift: true });
        expect(lastEdit()[0]?.points[1]).toEqual({ time: at(40), price: 210 });
      }
    });

    it('move the whole of one by a band, both points the same way', () => {
      engine.setDrawings([box]);
      drag([380, 375], [410, 355]);
      expect(lastEdit()[0]?.points).toEqual([
        { time: at(13), price: 120 },
        { time: at(53), price: 320 },
      ]);
    });
  });

  describe('removing one level', () => {
    /** What the last save's drawing no longer shows, by its list and its name. */
    const gone = (from: Drawing) => {
      const next = lastEdit()[0];
      if (!next) return ['all'];
      const lists = (drawing: Drawing) => {
        const { style } = drawing;
        const { fans, arcs } = style.gann;
        return [
          ...style.levels.map((level) => [`level ${level.coeff}`, level.visible] as const),
          ...style.timeLevels.map((level) => [`time ${level.coeff}`, level.visible] as const),
          ...fans.map(
            (line, i) => [`fan ${gannName(GANN_FANS[i] as never)}`, line.visible] as const,
          ),
          ...arcs.map(
            (line, i) => [`arc ${gannName(GANN_ARCS[i] as never)}`, line.visible] as const,
          ),
        ];
      };
      const now = lists(next);
      return lists(from).flatMap(([name, shown], i) => (shown && !now[i]?.[1] ? [name] : []));
    };
    const wipe = (drawing: Drawing, x: number, y: number) => {
      edits.length = 0;
      engine.setDrawings([drawing]);
      engine.setSettings({ cursor: 'eraser' });
      engine.pointerDown(input(x, y, { mod: true }));
      engine.pointerUp(input(x, y, { mod: true }));
      return edits.length === 0 ? null : gone(drawing);
    };

    it('hides the line pressed, from the list it is one of', () => {
      expect(wipe(box, 400, 300)).toEqual(['level 0.5']);
      expect(wipe(box, 305, 385)).toEqual(['time 0.5']);
      expect(wipe(square, 590, 300)).toEqual(['level 2']);
      expect(wipe(square, 435, 235)).toEqual(['fan 1x1']);
      expect(wipe(square, 322.9, 175)).toEqual(['arc 5x0']);
      // A fixed square's arc through 1x0 is 50 px round (105, 400).
      expect(wipe(fixed, 105 + 48, 400 - 14)).toEqual(['arc 1x0']);
      expect(wipe(fan, 705, 100)).toEqual(['level 1']);
    });

    it('leaves the drawing whole off its levels: in a band, and on an Angles line', () => {
      expect(wipe(box, 380, 375)).toBeNull();
      expect(wipe(square, 420, 225)).toBeNull();
      const angles = styled(box, (style) => {
        style.gann.angles.on = true;
        for (const level of [...style.levels, ...style.timeLevels]) {
          level.visible = level.coeff === 0 || level.coeff === 1;
        }
      });
      // On its diagonal, from (105, 400) to (505, 200).
      expect(wipe(angles, 345, 280)).toBeNull();
      expect(hit(345, 280)).toBe('b');
    });
  });
});

describe('the chart patterns (D8a)', () => {
  const shapeOn = (id: string, pane = 0) => {
    const shape = engine.shapes(pane).find((item) => item.drawing.id === id);
    if (!shape) throw new Error(`${id} isn't on pane ${pane}`);
    return shape;
  };
  const hit = (x: number, y: number) => engine.hitTest(0, x, y)?.id ?? null;
  const written = (id: string, pane = 0) => shapeOn(id, pane).labels.map((label) => label.lines[0]);
  /** Bars 10, 20 … 70 and their prices, a zigzag: at (105, 400), (205, 200), (305, 350) … */
  const ZIGZAG: [number, number][] = [
    [10, 100],
    [20, 300],
    [30, 150],
    [40, 350],
    [50, 200],
    [60, 300],
    [70, 120],
  ];
  const pixels = ZIGZAG.map(([bar, price]): [number, number] => [bar * 10 + 5, 500 - price]);
  const pattern = (tool: (typeof PATTERN_TOOLS)[number]) =>
    given('p', tool, ZIGZAG.slice(0, defaultCount(tool)));
  const defaultCount = (tool: (typeof PATTERN_TOOLS)[number]) =>
    tool === 'abcd-pattern' || tool === 'triangle-pattern'
      ? 4
      : tool === 'head-and-shoulders' || tool === 'three-drives-pattern'
        ? 7
        : 5;

  describe('placing', () => {
    it('places each with a click for every point', () => {
      for (const tool of PATTERN_TOOLS) {
        const count = defaultCount(tool);
        engine.setSettings({ tool });
        const before = edits.length;
        for (const [x, y] of pixels.slice(0, count - 1)) click(x, y);
        expect(edits).toHaveLength(before);
        click(...(pixels[count - 1] as [number, number]));
        expect(lastEdit().at(-1)).toMatchObject({
          tool,
          points: ZIGZAG.slice(0, count).map(([bar, price]) => ({ time: at(bar), price })),
        });
        expect(engine.debug().placing).toBeNull();
      }
      expect(toolDone).toBe(6);
    });

    it('shows what its points so far and the pointer’s make', () => {
      engine.setSettings({ tool: 'xabcd-pattern' });
      click(105, 400);
      // Its two points in one place: its handles alone.
      expect(shapeOn('preview')).toMatchObject({ steps: null, labels: [] });
      expect(shapeOn('preview').handles).toHaveLength(2);
      engine.pointerMove(input(205, 200), false);
      expect(written('preview')).toEqual(['X', 'A']);
      click(205, 200);
      engine.pointerMove(input(305, 350), false);
      // X–A–B, its ratio on X–B and the triangle filled (a video's still, SPEC §4.54).
      expect(written('preview')).toEqual(['0.75', 'X', 'A', 'B']);
      expect(shapeOn('preview').fills).toHaveLength(1);
      expect(shapeOn('preview').handles).toHaveLength(3);
      expect(shapeOn('preview').paths[0]?.points).toHaveLength(3);
      click(305, 350);
      click(405, 150);
      engine.pointerMove(input(505, 300), false);
      expect(shapeOn('preview').labels).toHaveLength(9);
    });

    it('shows a Triangle’s outline, and a Head and shoulders’ neckline, once it has the points', () => {
      const lines = () => shapeOn('preview').looks.length;
      engine.setSettings({ tool: 'triangle-pattern' });
      for (const [x, y] of pixels.slice(0, 3)) click(x, y);
      expect(lines()).toBe(3);
      engine.cancel();
      engine.setSettings({ tool: 'head-and-shoulders' });
      for (const [x, y] of pixels.slice(0, 3)) click(x, y);
      expect(lines()).toBe(0);
      click(...(pixels[3] as [number, number]));
      expect(lines()).toBe(1);
      expect(written('preview')).toEqual(['Left shoulder', 'Head']);
    });

    it('keeps none whose points are all in one place, and one with some of them there', () => {
      engine.setSettings({ tool: 'abcd-pattern' });
      for (let i = 0; i < 4; i++) click(105, 400);
      expect(edits).toEqual([]);
      expect(engine.debug().placing).toBeNull();
      engine.setSettings({ tool: 'abcd-pattern' });
      for (const [x, y] of [
        [105, 400],
        [105, 400],
        [205, 300],
        [305, 350],
      ] as const) {
        click(x, y);
      }
      expect(edits).toHaveLength(1);
      expect(lastEdit()).toHaveLength(1);
      expect(lastEdit()[0]?.points).toHaveLength(4);
    });

    it('holds none with Shift', () => {
      engine.setSettings({ tool: 'abcd-pattern' });
      click(105, 400);
      engine.pointerMove(input(305, 390, { shift: true }), false);
      expect(engine.debug().placing?.points[1]).toEqual({ time: at(30), price: 110 });
    });

    it('takes the magnet’s prices', () => {
      engine.setSettings({ tool: 'abcd-pattern', magnetOn: true, magnet: 'strong' });
      // Bar 10's high is 120 and bar 20's low 110.
      click(105, 375);
      click(205, 392);
      expect(engine.debug().placing?.points.slice(0, 2)).toEqual([
        { time: at(10), price: 120 },
        { time: at(20), price: 110 },
      ]);
    });
  });

  it('marks each of its points on the axes, with a handle on each', () => {
    for (const tool of PATTERN_TOOLS) {
      engine.setDrawings([pattern(tool)]);
      const { axis, axisLabels, handles } = shapeOn('p');
      const own = pixels.slice(0, defaultCount(tool));
      expect(axisLabels).toBe(true);
      expect(axis.map(({ x, y }) => [x, y])).toEqual(own);
      expect(handles.map(({ x, y, square }) => [x, y, square])).toEqual(
        own.map(([x, y]) => [x, y, false]),
      );
    }
  });

  it('stands on the pane it was drawn in, its ratios from its own prices there', () => {
    const points = [20, 80, 50, 70].map((price, i) => ({ time: at(10 + 10 * i), price }));
    engine.setDrawings([{ ...pattern('abcd-pattern'), points, pane: 'rsi' }]);
    expect(engine.shapes(0)).toEqual([]);
    expect(written('p', 1)).toEqual(['0.5', '0.667', 'A', 'B', 'C', 'D']);
  });

  describe('clicks', () => {
    it('take one by its lines, its dotted lines, its labels and its background', () => {
      engine.setDrawings([pattern('xabcd-pattern')]);
      // On X–A; on the dotted A–C by its end; on A's label, over it; in the triangle X–A–B.
      expect([hit(155, 300), hit(250, 189), hit(205, 185), hit(200, 300)]).toEqual(
        Array(4).fill('p'),
      );
      // On the ratio on X–B's middle, at (205, 375); then past A's label, and outside it all.
      expect([hit(205, 375), hit(205, 170), hit(600, 100)]).toEqual(['p', null, null]);
      const bare = pattern('xabcd-pattern');
      bare.style.fill.on = false;
      engine.setDrawings([bare]);
      expect([hit(155, 300), hit(200, 300)]).toEqual(['p', null]);
    });

    it('take a line under a pattern’s background before it', () => {
      engine.setDrawings([given('l', 'horizontal-line', [[0, 200]]), pattern('xabcd-pattern')]);
      expect(hit(200, 300)).toBe('l');
      expect(hit(200, 280)).toBe('p');
    });

    it('take a Head and shoulders by its neckline, as far as the pane’s edge', () => {
      // Its points 3 and 5 at 150 and 200: 50 px up over 200, so 100 at x 505 + 200.
      const flat = given('p', 'head-and-shoulders', [...ZIGZAG.slice(0, 6), [70, 260]] as [
        number,
        number,
      ][]);
      engine.setDrawings([flat]);
      expect(hit(780, 500 - (200 + (780 - 505) / 4))).toBe('p');
      engine.setDrawings([pattern('head-and-shoulders')]);
      expect(hit(780, 500 - (200 + (780 - 505) / 4))).toBeNull();
    });
  });

  describe('drags', () => {
    it('move the point whose handle is dragged alone, Shift or not', () => {
      for (const shift of [false, true]) {
        engine.setDrawings([pattern('three-drives-pattern')]);
        engine.select(['p']);
        drag([505, 300], [525, 280], { shift });
        const points = lastEdit()[0]?.points.map(({ time, price }) => [(time - T0) / STEP, price]);
        expect(points).toEqual(ZIGZAG.map((point, i) => (i === 4 ? [52, 220] : point)));
      }
    });

    it('move it whole by a line, a label or its background', () => {
      for (const from of [
        [155, 300],
        [205, 185],
        [215, 300],
      ] as [number, number][]) {
        engine.setDrawings([pattern('cypher-pattern')]);
        drag(from, [from[0] + 30, from[1] + 20]);
        const points = lastEdit()[0]?.points.map(({ time, price }) => [(time - T0) / STEP, price]);
        expect(points).toEqual(ZIGZAG.slice(0, 5).map(([bar, price]) => [bar + 3, price - 20]));
      }
    });
  });
});

describe('the Elliott waves (D8b)', () => {
  const shapeOn = (id: string, pane = 0) => {
    const shape = engine.shapes(pane).find((item) => item.drawing.id === id);
    if (!shape) throw new Error(`${id} isn't on pane ${pane}`);
    return shape;
  };
  const hit = (x: number, y: number) => engine.hitTest(0, x, y);
  const written = (id: string, pane = 0) => shapeOn(id, pane).labels.map((label) => label.lines[0]);
  /** Bars 10, 20 … 60 and their prices, a zigzag up: at (105, 400), (205, 200), (305, 300) … */
  const ZIGZAG: [number, number][] = [
    [10, 100],
    [20, 300],
    [30, 200],
    [40, 400],
    [50, 300],
    [60, 450],
  ];
  const pixels = ZIGZAG.map(([bar, price]): [number, number] => [bar * 10 + 5, 500 - price]);
  const count = (tool: (typeof ELLIOTT_TOOLS)[number]) =>
    tool === 'elliott-correction-wave' || tool === 'elliott-double-combo-wave' ? 4 : 6;
  const wave = (tool: (typeof ELLIOTT_TOOLS)[number] = 'elliott-impulse-wave') =>
    given('w', tool, ZIGZAG.slice(0, count(tool)));
  const bare = () => {
    const drawing = wave();
    drawing.style.lineVisible = false;
    return drawing;
  };

  describe('placing', () => {
    it('places each with a click for its start and one for each wave', () => {
      for (const tool of ELLIOTT_TOOLS) {
        engine.setSettings({ tool });
        const before = edits.length;
        for (const [x, y] of pixels.slice(0, count(tool) - 1)) click(x, y);
        expect(edits).toHaveLength(before);
        click(...(pixels[count(tool) - 1] as [number, number]));
        expect(lastEdit().at(-1)).toMatchObject({
          tool,
          points: ZIGZAG.slice(0, count(tool)).map(([bar, price]) => ({ time: at(bar), price })),
        });
        expect(engine.debug().placing).toBeNull();
      }
      expect(toolDone).toBe(5);
    });

    it('shows what its points so far and the pointer’s make, its 0 with them', () => {
      engine.setSettings({ tool: 'elliott-impulse-wave' });
      click(105, 400);
      // Its two points in one place: its handles alone.
      expect(shapeOn('preview')).toMatchObject({ steps: null, labels: [], startLabel: null });
      expect(shapeOn('preview').handles).toHaveLength(2);
      engine.pointerMove(input(205, 200), false);
      expect(written('preview')).toEqual(['(1)']);
      expect(shapeOn('preview').startLabel?.lines).toEqual(['(0)']);
      expect(engine.showsHandles(shapeOn('preview').drawing)).toBe(true);
      click(205, 200);
      engine.pointerMove(input(305, 300), false);
      expect(written('preview')).toEqual(['(1)', '(2)']);
      expect(shapeOn('preview').paths[0]?.points).toHaveLength(3);
      expect(shapeOn('preview').handles).toHaveLength(3);
    });

    it('is in its tool’s last look as it’s placed: its degree, its lines off', () => {
      const last = defaultDrawingStyle('elliott-correction-wave');
      last.degree = 'minuette';
      last.lineVisible = false;
      engine = new DrawingEngine(host, { styleOf: () => last });
      engine.setSettings({ tool: 'elliott-correction-wave' });
      click(105, 400);
      engine.pointerMove(input(205, 200), false);
      expect(written('preview')).toEqual(['(a)']);
      expect(shapeOn('preview').paths).toEqual([]);
    });

    it('keeps none whose points are all in one place', () => {
      engine.setSettings({ tool: 'elliott-double-combo-wave' });
      for (let i = 0; i < 4; i++) click(105, 400);
      expect(edits).toEqual([]);
      expect(engine.debug().placing).toBeNull();
    });

    it('holds none with Shift, and takes the magnet’s prices', () => {
      engine.setSettings({ tool: 'elliott-impulse-wave' });
      click(105, 400);
      engine.pointerMove(input(305, 390, { shift: true }), false);
      expect(engine.debug().placing?.points[1]).toEqual({ time: at(30), price: 110 });
      engine.cancel();
      engine.setSettings({ tool: 'elliott-impulse-wave', magnetOn: true, magnet: 'strong' });
      // Bar 10's high is 120 and bar 20's low 110.
      click(105, 375);
      click(205, 392);
      expect(engine.debug().placing?.points.slice(0, 2)).toEqual([
        { time: at(10), price: 120 },
        { time: at(20), price: 110 },
      ]);
    });
  });

  it('marks each of its points on the axes, with a handle on each', () => {
    for (const tool of ELLIOTT_TOOLS) {
      engine.setDrawings([wave(tool)]);
      const { axis, axisLabels, handles } = shapeOn('w');
      const own = pixels.slice(0, count(tool));
      expect(axisLabels).toBe(true);
      expect(axis.map(({ x, y }) => [x, y])).toEqual(own);
      expect(handles.map(({ x, y, square }) => [x, y, square])).toEqual(
        own.map(([x, y]) => [x, y, false]),
      );
    }
  });

  it('stands on the pane it was drawn in, its labels by its own prices there', () => {
    const points = [20, 80, 50, 70].map((price, i) => ({ time: at(10 + 10 * i), price }));
    engine.setDrawings([{ ...wave('elliott-correction-wave'), points, pane: 'rsi' }]);
    expect(engine.shapes(0)).toEqual([]);
    expect(written('w', 1)).toEqual(['(A)', '(B)', '(C)']);
  });

  describe('clicks', () => {
    it('take one by its lines and its labels, not between them', () => {
      engine.setDrawings([wave()]);
      // On its first line; on (1), over its point; on (2), under its.
      expect([hit(155, 300), hit(205, 179), hit(305, 321)]).toEqual(
        Array(3).fill({ id: 'w', handle: null }),
      );
      // Past (1), and in the bend between two lines.
      expect([hit(205, 165), hit(205, 240)]).toEqual([null, null]);
    });

    it('take one with its lines off by its labels, and by its points once it’s hovered', () => {
      engine.setDrawings([bare()]);
      expect([hit(155, 300), hit(105, 400)]).toEqual([null, null]);
      expect(hit(205, 179)).toEqual({ id: 'w', handle: null });
      engine.pointerMove(input(205, 179), false);
      expect(hit(105, 400)).toEqual({ id: 'w', handle: 0 });
      click(205, 179);
      expect(engine.debug().selection).toEqual(['w']);
    });

    it('take it by its 0 only while that shows: hovered or selected, and not locked', () => {
      engine.setDrawings([wave()]);
      expect(hit(105, 421)).toBeNull();
      engine.pointerMove(input(155, 300), false);
      expect(hit(105, 421)).toEqual({ id: 'w', handle: null });
      engine.pointerMove(input(600, 420), false);
      expect(hit(105, 421)).toBeNull();
      engine.select(['w']);
      expect(hit(105, 421)).toEqual({ id: 'w', handle: null });
      engine.setDrawings([{ ...wave(), locked: true }]);
      engine.select([]);
      engine.pointerMove(input(155, 300), false);
      expect(hit(105, 421)).toBeNull();
    });

    it('take it by the whole of its label’s circle', () => {
      const circled = wave();
      circled.style.degree = 'supermillennium';
      engine.setDrawings([circled]);
      // (1)'s circle: 36 px across, its middle 28 px over the point.
      expect(hit(205 + 15, 172 - 15)).toEqual({ id: 'w', handle: null });
      expect(hit(205 + 20, 172)).toBeNull();
    });

    it('take it in a ⌘ box round one of its labels alone, its lines off', () => {
      engine.setDrawings([bare()]);
      drag([190, 165], [220, 190], { mod: true });
      expect(engine.debug().selection).toEqual(['w']);
      engine.select([]);
      drag([230, 165], [260, 190], { mod: true });
      expect(engine.debug().selection).toEqual([]);
    });
  });

  describe('drags', () => {
    const moved = () => lastEdit()[0]?.points.map(({ time, price }) => [(time - T0) / STEP, price]);

    it('move the point whose handle is dragged alone, Shift or not', () => {
      for (const shift of [false, true]) {
        engine.setDrawings([wave()]);
        engine.select(['w']);
        drag([505, 200], [525, 180], { shift });
        expect(moved()).toEqual(ZIGZAG.map((point, i) => (i === 4 ? [52, 320] : point)));
      }
    });

    it('put a label on its point’s other side once it’s dragged past the one before it', () => {
      engine.setDrawings([wave()]);
      engine.select(['w']);
      drag([205, 200], [205, 450]);
      engine.setDrawings(lastEdit());
      const [one, two] = shapeOn('w').labels;
      expect([one?.top, two?.top]).toEqual([450 + 21 - 9, 300 - 21 - 9]);
      expect(shapeOn('w').startLabel?.top).toBe(400 - 21 - 9);
    });

    it('move it whole by a line or a label, its 0 too', () => {
      for (const from of [
        [155, 300],
        [205, 179],
        [105, 421],
      ] as [number, number][]) {
        engine.setDrawings([wave()]);
        engine.select(['w']);
        drag(from, [from[0] + 30, from[1] + 20]);
        expect(moved()).toEqual(ZIGZAG.map(([bar, price]) => [bar + 3, price - 20]));
      }
    });
  });
});

describe('the cycles (D8c)', () => {
  type Cycle<T extends CycleParts['tool']> = Extract<CycleParts, { tool: T }>;
  const shapeOn = (id: string, pane = 0) => {
    const shape = engine.shapes(pane).find((item) => item.drawing.id === id);
    if (!shape) throw new Error(`${id} isn't on pane ${pane}`);
    return shape;
  };
  const cycleOf = <T extends CycleParts['tool']>(id: string, tool: T): Cycle<T> => {
    const { cycle } = shapeOn(id);
    if (cycle?.tool !== tool) throw new Error(`${id} isn't drawn as ${tool}`);
    return cycle as Cycle<T>;
  };
  const hit = (x: number, y: number) => engine.hitTest(0, x, y);
  const inBars = (drawing?: Drawing) =>
    drawing?.points.map(({ time, price }) => [(time - T0) / STEP, price]);
  /** Bars 10 and 20, at (105, 300) and (205, 100); Time cycles' both at 300. */
  const cycle = (tool: CycleTool) =>
    given('c', tool, [
      [10, 200],
      [20, tool === 'time-cycles' ? 200 : 400],
    ]);

  describe('placing', () => {
    it('places each with two clicks, Time cycles’ second at the first one’s price', () => {
      for (const tool of CYCLE_TOOLS) {
        engine.setSettings({ tool });
        const before = edits.length;
        click(105, 300);
        expect(edits).toHaveLength(before);
        click(205, 100);
        expect(lastEdit().at(-1)).toEqual({ ...cycle(tool), id: `n${ids}`, z: expect.any(Number) });
        expect(engine.debug().placing).toBeNull();
      }
      expect(toolDone).toBe(3);
    });

    it('shows a line at Cyclic lines’ first click, and the rest as the pointer goes', () => {
      engine.setSettings({ tool: 'cyclic-lines' });
      click(105, 300);
      expect(cycleOf('preview', 'cyclic-lines').xs).toEqual([105]);
      engine.pointerMove(input(305, 200), false);
      expect(cycleOf('preview', 'cyclic-lines').xs).toEqual([105, 305, 505, 705]);
      expect(shapeOn('preview').handles).toHaveLength(2);
    });

    it('shows only the other two’s handles at the first click, then the whole of it', () => {
      for (const tool of ['time-cycles', 'sine-line'] as const) {
        engine.setSettings({ tool });
        click(105, 300);
        expect(shapeOn('preview')).toMatchObject({
          cycle: null,
          handles: [{ x: 105 }, { x: 105 }],
        });
        engine.pointerMove(input(305, 200), false);
        expect(shapeOn('preview').cycle).toMatchObject({ tool });
        // Time cycles' second handle stays level with its first: the pointer sets their width.
        expect(shapeOn('preview').handles[1]).toMatchObject({
          x: 305,
          y: tool === 'time-cycles' ? 300 : 200,
        });
        engine.cancel();
      }
    });

    it('is in its tool’s last look as it’s placed', () => {
      const last = defaultDrawingStyle('time-cycles');
      Object.assign(last, { color: '#123456', width: 4 });
      last.fill = { on: false, color: '#ABCDEF' };
      engine = new DrawingEngine(host, { styleOf: () => last });
      engine.setSettings({ tool: 'time-cycles' });
      click(105, 300);
      engine.pointerMove(input(205, 300), false);
      const { look, fill } = cycleOf('preview', 'time-cycles');
      expect(look).toEqual({ color: '#123456', width: 4, lineStyle: 'solid' });
      expect(fill).toBeNull();
    });

    it('keeps no Time cycles or Sine line on one bar, nor Cyclic lines in one place', () => {
      for (const tool of ['time-cycles', 'sine-line'] as const) {
        engine.setSettings({ tool });
        click(105, 300);
        click(105, 100);
      }
      engine.setSettings({ tool: 'cyclic-lines' });
      click(105, 300);
      click(105, 300);
      expect(edits).toEqual([]);
      // Cyclic lines on one bar are a line there.
      engine.setSettings({ tool: 'cyclic-lines' });
      click(105, 300);
      click(105, 100);
      expect(cycleOf('n1', 'cyclic-lines').xs).toEqual([105]);
    });

    it('holds none with Shift, and takes the magnet’s prices', () => {
      for (const tool of CYCLE_TOOLS) {
        engine.setSettings({ tool });
        click(105, 300);
        engine.pointerMove(input(305, 290, { shift: true }), false);
        const price = tool === 'time-cycles' ? 200 : 210;
        expect(engine.debug().placing?.points[1]).toEqual({ time: at(30), price });
        engine.cancel();
      }
      engine.setSettings({ tool: 'sine-line', magnetOn: true, magnet: 'strong' });
      // Bar 10's high is 120 and bar 20's low 110.
      click(105, 375);
      click(205, 392);
      expect(inBars(lastEdit()[0])).toEqual([
        [10, 120],
        [20, 110],
      ]);
    });
  });

  it('marks both its points on the axes, with a round handle on each', () => {
    for (const tool of CYCLE_TOOLS) {
      engine.setDrawings([cycle(tool)]);
      const { axis, axisLabels, handles } = shapeOn('c');
      const places = [
        [105, 300],
        [205, tool === 'time-cycles' ? 300 : 100],
      ];
      expect(axisLabels).toBe(true);
      expect(axis.map(({ x, y }) => [x, y])).toEqual(places);
      expect(handles.map(({ x, y, square }) => [x, y, square])).toEqual(
        places.map(([x, y]) => [x, y, false]),
      );
    }
  });

  it('stands on the pane it was drawn in, and on no other', () => {
    for (const tool of CYCLE_TOOLS) {
      const points = [50, tool === 'time-cycles' ? 50 : 70].map((price, i) => ({
        time: at(10 + 10 * i),
        price,
      }));
      engine.setDrawings([{ ...cycle(tool), points, pane: 'rsi' }]);
      expect(engine.shapes(0)).toEqual([]);
      expect(shapeOn('c', 1).cycle).toMatchObject({ tool });
      expect(shapeOn('c', 1).handles[0]).toMatchObject({ x: 105, y: 100 });
    }
  });

  describe('on a longer interval', () => {
    /** Seven-minute bars from the same start: bar 1 of them holds bars 7 to 13, bar 2 14 to 20. */
    const longer = (bars: number) => {
      host.interval = { unit: 'minute', count: bars };
      host.series = BARS.filter((_, i) => i % bars === 0);
      engine.setDrawings([]);
    };

    it('puts each point on the bar that holds it, so the steps are whole bars', () => {
      longer(7);
      engine.setDrawings([cycle('cyclic-lines')]);
      expect(cycleOf('c', 'cyclic-lines').xs.slice(0, 4)).toEqual([15, 25, 35, 45]);
      expect(shapeOn('c').handles.map(({ x }) => x)).toEqual([15, 25]);
      expect(shapeOn('c').axis.map(({ x }) => x)).toEqual([15, 25]);
      engine.setDrawings([cycle('time-cycles')]);
      expect(cycleOf('c', 'time-cycles').width).toBe(10);
      engine.setDrawings([cycle('sine-line')]);
      expect(cycleOf('c', 'sine-line')).toMatchObject({ from: 15, half: 10 });
    });

    it('is a line, or nothing but its handles, where one bar holds both points', () => {
      longer(30);
      engine.setDrawings([cycle('cyclic-lines')]);
      expect(cycleOf('c', 'cyclic-lines').xs).toEqual([5]);
      for (const tool of ['time-cycles', 'sine-line'] as const) {
        engine.setDrawings([cycle(tool)]);
        expect(shapeOn('c').cycle).toBeNull();
        expect(shapeOn('c').handles).toHaveLength(2);
        expect(hit(5, 250)).toBeNull();
      }
    });
  });

  describe('clicks', () => {
    it('take Cyclic lines by any line and by the one that joins their points', () => {
      engine.setDrawings([cycle('cyclic-lines')]);
      const own = { id: 'c', handle: null };
      expect([hit(108, 480), hit(702, 20), hit(155, 200)]).toEqual([own, own, own]);
      // Between two lines, and where a line before the first would be.
      expect([hit(255, 200), hit(5, 200)]).toEqual([null, null]);
    });

    it('take Time cycles by a half circle’s line, their background going through', () => {
      engine.setDrawings([cycle('time-cycles')]);
      expect(hit(155, 247)).toEqual({ id: 'c', handle: null });
      expect(hit(655, 253)).toEqual({ id: 'c', handle: null });
      expect([hit(155, 280), hit(155, 299), hit(155, 235)]).toEqual([null, null, null]);
    });

    it('take a Sine line anywhere along it', () => {
      engine.setDrawings([cycle('sine-line')]);
      const own = { id: 'c', handle: null };
      expect([hit(155, 200), hit(305, 303), hit(405, 97)]).toEqual([own, own, own]);
      expect([hit(105, 200), hit(205, 200)]).toEqual([null, null]);
    });

    it('reach as far past a thick line’s edge as past a thin one’s', () => {
      const thick = cycle('cyclic-lines');
      thick.style.width = 4;
      engine.setDrawings([thick]);
      expect(hit(311.9, 20)).toEqual({ id: 'c', handle: null });
      expect(hit(312.5, 20)).toBeNull();
    });

    it('take it in a ⌘ box a line passes through', () => {
      for (const [tool, from, to, off] of [
        ['cyclic-lines', [690, 20], [710, 40], [640, 20]],
        ['time-cycles', [650, 240], [670, 260], [650, 270]],
        ['sine-line', [645, 190], [665, 210], [600, 190]],
      ] as [CycleTool, [number, number], [number, number], [number, number]][]) {
        engine.setDrawings([cycle(tool)]);
        engine.select([]);
        drag(from, to, { mod: true });
        expect(engine.debug().selection).toEqual(['c']);
        engine.select([]);
        drag(off, [off[0] + 15, off[1] + 15], { mod: true });
        expect(engine.debug().selection).toEqual([]);
      }
    });
  });

  describe('drags', () => {
    it('move a point alone, but both of Time cycles’ up or down', () => {
      for (const tool of CYCLE_TOOLS) {
        engine.setDrawings([cycle(tool)]);
        engine.select(['c']);
        const [, second] = shapeOn('c').handles;
        drag([second?.x ?? 0, second?.y ?? 0], [255, 150]);
        expect(inBars(lastEdit()[0])).toEqual([
          [10, tool === 'time-cycles' ? 350 : 200],
          [25, 350],
        ]);
        engine.setDrawings([cycle(tool)]);
        drag([105, 300], [55, 250]);
        expect(inBars(lastEdit()[0])).toEqual([
          [5, 250],
          [20, tool === 'time-cycles' ? 250 : 400],
        ]);
      }
    });

    it('move it whole by any of its lines, on every step', () => {
      for (const [tool, from] of [
        ['cyclic-lines', [605, 40]],
        ['time-cycles', [655, 250]],
        ['sine-line', [655, 200]],
      ] as [CycleTool, [number, number]][]) {
        engine.setDrawings([cycle(tool)]);
        engine.select([]);
        drag(from, [from[0] + 30, from[1] + 20]);
        expect(inBars(lastEdit()[0])).toEqual([
          [13, 180],
          [23, tool === 'time-cycles' ? 180 : 380],
        ]);
      }
    });
  });
});

describe('the Long position and the Short position (D9a)', () => {
  /** Minute bars, flat at 200 (199 to 201) but where a test says. */
  const flat = (changes: Record<number, Partial<Bar>> = {}): Bar[] =>
    BARS.map((bar, i) => ({
      ...bar,
      open: 200,
      high: 201,
      low: 199,
      close: 200,
      ...changes[i],
    }));
  const shapeOn = (id: string, pane = 0) => {
    const shape = engine.shapes(pane).find((item) => item.drawing.id === id);
    if (!shape) throw new Error(`${id} isn't on pane ${pane}`);
    return shape;
  };
  const partsOf = (id: string) => {
    const { position } = shapeOn(id);
    if (!position) throw new Error(`${id} isn't drawn as a position`);
    return position;
  };
  const words = (id: string) => partsOf(id).labels.map(({ lines }) => lines.join(' | '));
  const inBars = (drawing?: Drawing) =>
    drawing?.points.map(({ time, price }) => [(time - T0) / STEP, price]);
  /** From bar 20 to bar 40, its entry at 200, 30 to its target and 20 to its stop. */
  const position = (tool: PositionTool = 'long-position', change?: (drawing: Drawing) => void) => {
    const way = tool === 'long-position' ? 1 : -1;
    const drawing = given('p', tool, [
      [20, 200],
      [40, 200],
      [20, 200 + 30 * way],
      [20, 200 - 20 * way],
    ]);
    change?.(drawing);
    return drawing;
  };
  const hit = (x: number, y: number) => engine.hitTest(0, x, y);

  beforeEach(() => {
    host.series = flat();
  });

  describe('placing', () => {
    it('takes one click: 15% of the bars in view wide, each level 20% of their prices away', () => {
      // 80 bars in view, bars 0 to 79; one of them reaches from 150 to 250.
      host.series = flat({ 50: { high: 250, low: 150 } });
      for (const tool of POSITION_TOOLS) {
        engine.setSettings({ tool });
        click(105, 300);
        const placed = lastEdit().at(-1);
        const way = tool === 'long-position' ? 1 : -1;
        expect(placed?.tool).toBe(tool);
        expect(inBars(placed)).toEqual([
          [10, 200],
          [22, 200],
          [10, 200 + 20 * way],
          [10, 200 - 20 * way],
        ]);
        expect(engine.selection()).toEqual([placed?.id]);
        expect(engine.debug().placing).toBeNull();
      }
      expect(toolDone).toBe(2);
    });

    it('shows whole from the press, with its labels, and follows the pointer until let go', () => {
      host.series = flat({ 50: { high: 250, low: 150 } });
      engine.setSettings({ tool: 'long-position' });
      engine.pointerDown(input(105, 300));
      expect(inBars(shapeOn('preview').drawing)?.[0]).toEqual([10, 200]);
      expect(partsOf('preview').box).toEqual({ left: 105, right: 225, top: 280, bottom: 320 });
      expect(engine.showsStats(shapeOn('preview').drawing)).toBe(true);
      engine.pointerMove(input(205, 280), true);
      expect(partsOf('preview').box).toEqual({ left: 205, right: 325, top: 260, bottom: 300 });
      expect(edits).toHaveLength(0);
      engine.pointerUp(input(205, 280));
      expect(inBars(lastEdit().at(-1))?.[0]).toEqual([20, 220]);
    });

    it('goes past the last bar by the bars to come', () => {
      engine.setSettings({ tool: 'long-position' });
      host.shift = -500;
      click(455, 300);
      expect(inBars(lastEdit().at(-1))?.slice(0, 2)).toEqual([
        [95, 200],
        [107, 200],
      ]);
    });

    it('puts every price on the symbol’s ticks, a tick at least between them', () => {
      host.tick = 5;
      engine.setSettings({ tool: 'long-position' });
      // The bars in view are 2 high, so 20% of that is less than a tick.
      click(105, 297.5);
      expect(inBars(lastEdit().at(-1))?.map(([, price]) => price)).toEqual([205, 205, 210, 200]);
    });

    it('goes by the pane’s own prices where no bar shows', () => {
      engine.setSettings({ tool: 'long-position' });
      host.shift = -2000;
      click(105, 300);
      // The pane goes from 0 to 500.
      expect(inBars(lastEdit().at(-1))?.map(([, price]) => price)).toEqual([200, 200, 300, 100]);
    });

    it('never puts a level at 0 or below where the bars aren’t', () => {
      host.series = flat({ 50: { high: 450, low: 0 } });
      engine.setSettings({ tool: 'short-position' });
      click(105, 440);
      expect(inBars(lastEdit().at(-1))?.map(([, price]) => price)).toEqual([60, 60, 30, 90]);
      // Bars below 0, as a spread's: its levels go there too.
      host.series = flat({ 50: { high: 450, low: -50 } });
      engine.setSettings({ tool: 'short-position' });
      click(105, 440);
      expect(inBars(lastEdit().at(-1))?.map(([, price]) => price)).toEqual([60, 60, -40, 160]);
    });

    it('is on the price pane alone', () => {
      engine.setSettings({ tool: 'long-position' });
      click(105, 100, { pane: 1 });
      expect(edits).toHaveLength(0);
      expect(engine.debug().placing).toBeNull();
      engine.setDrawings([{ ...position(), pane: 'rsi' }, position()]);
      expect(engine.shapes(0)).toHaveLength(1);
    });

    it('takes the magnet, and no 45° from Shift', () => {
      host.series = flat({ 10: { high: 207 } });
      engine.setSettings({ tool: 'long-position', magnetOn: true, magnet: 'strong' });
      click(105, 294, { shift: true });
      expect(inBars(lastEdit().at(-1))?.[0]).toEqual([10, 207]);
    });
  });

  describe('its trade', () => {
    it('runs from the first bar that holds its entry to the bar that ends it', () => {
      // The price stays over the entry until bar 23, and reaches the target on bar 30.
      const above = { open: 210, high: 212, low: 205, close: 210 };
      host.series = flat({ 20: above, 21: above, 22: above, 30: { high: 232 } });
      engine.setDrawings([position()]);
      expect(partsOf('p')).toMatchObject({
        ran: { rect: { left: 235, right: 305, top: 270, bottom: 300 }, color: '#08998133' },
        path: [
          { x: 235, y: 300 },
          { x: 305, y: 270 },
        ],
      });
      expect(words('p')).toEqual([
        'Target: 30 (15.000%) 3,000, Amount: 1375',
        'Stop: 20 (10.000%) 2,000, Amount: 750',
        'Closed PnL: 30, Qty: 12.5 | Risk/reward ratio: 1.5',
      ]);
    });

    it('is open to its box’s end at its last bar’s close, a short one the other way', () => {
      host.series = flat({ 40: { close: 190, low: 189 } });
      engine.setDrawings([position()]);
      expect(partsOf('p')).toMatchObject({
        ran: { rect: { left: 205, right: 405, top: 300, bottom: 310 }, color: '#F2364533' },
        path: [
          { x: 205, y: 300 },
          { x: 405, y: 310 },
        ],
      });
      expect(words('p')[2]).toMatch(/^Open PnL: -10, /);
      engine.setDrawings([position('short-position')]);
      expect(partsOf('p').ran?.color).toBe('#08998133');
      expect(words('p')[2]).toMatch(/^Open PnL: 10, /);
    });

    it('has nothing deeper and no line before its entry is reached', () => {
      const above = { open: 210, high: 212, low: 205, close: 211 };
      host.series = flat(Object.fromEntries(BARS.map((_, i) => [i, above])));
      engine.setDrawings([position()]);
      expect(partsOf('p')).toMatchObject({ ran: null, path: null });
      expect(words('p')[2]).toMatch(/^Open PnL: 11, /);
    });

    it('ends its dashed line at the last bar while its box goes on ahead', () => {
      host.series = flat({ 99: { close: 201 } });
      const ahead = position('long-position', (drawing) => {
        drawing.points = drawing.points.map((point, i) => ({
          ...point,
          time: at(i === 1 ? 110 : 90),
        }));
      });
      engine.setDrawings([ahead]);
      expect(partsOf('p')).toMatchObject({
        ran: { rect: { left: 905, right: 1105, top: 299, bottom: 300 } },
        path: [
          { x: 905, y: 300 },
          { x: 995, y: 299 },
        ],
      });
    });

    it('follows a live price', () => {
      host.series = flat({ 99: { close: 201 } });
      const live = position('long-position', (drawing) => {
        drawing.points = drawing.points.map((point, i) => ({
          ...point,
          time: at(i === 1 ? 110 : 90),
        }));
      });
      engine.setDrawings([live]);
      expect(words('p')[2]).toMatch(/^Open PnL: 1, /);
      host.series = flat({ 99: { close: 205, high: 206 } });
      engine.barsChanged();
      expect(words('p')[2]).toMatch(/^Open PnL: 5, /);
    });

    it('isn’t known while its older bars are on their way, and asks for them', () => {
      const older = position('long-position', (drawing) => {
        drawing.points = drawing.points.map((point, i) => ({
          ...point,
          time: at(i === 1 ? 10 : -5),
        }));
      });
      engine.setDrawings([older]);
      expect(host.asked).toEqual([5]);
      expect(partsOf('p')).toMatchObject({ ran: null, path: null });
      expect(partsOf('p').labels[2]?.color).toBe('#585858');
      expect(words('p')[2]).toBe('Open PnL: —, Qty: 12.5 | Risk/reward ratio: 1.5');
      // The exchange has none older: what's there is all there is, though no bar changes.
      host.ended = true;
      expect(words('p')[2]).toMatch(/^Open PnL: 0, /);
      expect(partsOf('p').path?.[0]).toEqual({ x: 5, y: 300 });
    });

    it('counts the bar its entry is in on a longer interval, never left of its box', () => {
      host.series = flat({ 20: { high: 232 } });
      const inside = position('long-position', (drawing) => {
        drawing.points = drawing.points.map((point, i) =>
          i === 1 ? point : { ...point, time: at(20) + STEP / 2 },
        );
      });
      engine.setDrawings([inside]);
      expect(partsOf('p').box.left).toBe(210);
      expect(partsOf('p').path).toEqual([
        { x: 210, y: 300 },
        { x: 210, y: 270 },
      ]);
      expect(words('p')[2]).toMatch(/^Closed PnL: 30, /);
    });
  });

  describe('its account', () => {
    it('counts a stock in whole shares', () => {
      engine.setDrawings([position()]);
      expect(words('p')[2]).toContain('Qty: 12.5');
      host.shares = true;
      engine.ratesChanged();
      expect(words('p')[2]).toContain('Qty: 12 ');
    });

    it('in another currency waits for its rate, never written wrong meanwhile', () => {
      const inEuros = position('long-position', ({ style }) => {
        style.position.currency = 'EUR';
      });
      host.rates = { EUR: null };
      engine.setDrawings([inEuros]);
      expect(words('p')).toEqual([
        'Target: 30 (15.000%) 3,000, Amount: —',
        'Stop: 20 (10.000%) 2,000, Amount: —',
        'Open PnL: 0, Qty: — | Risk/reward ratio: 1.5',
      ]);
      host.rates = { EUR: 1.25 };
      engine.ratesChanged();
      // 250 euros at risk are 312.50 in its currency.
      expect(words('p')).toEqual([
        'Target: 30 (15.000%) 3,000, Amount: 1375',
        'Stop: 20 (10.000%) 2,000, Amount: 750',
        'Open PnL: 0, Qty: 15.625 | Risk/reward ratio: 1.5',
      ]);
    });
  });

  describe('its handles', () => {
    beforeEach(() => {
      engine.setDrawings([position()]);
      click(300, 300);
      expect(engine.selection()).toEqual(['p']);
    });

    it('are its entry’s circle and three squares, on its corners and its right side', () => {
      expect(engine.handlesOf(shapeOn('p'))).toEqual([
        { x: 205, y: 300, point: 0, square: false },
        { x: 405, y: 300, point: 1, square: true },
        { x: 205, y: 270, point: 2, square: true },
        { x: 205, y: 320, point: 3, square: true },
      ]);
    });

    it('move the entry with the left side, the levels’ prices kept', () => {
      drag([205, 300], [255, 290]);
      expect(inBars(lastEdit()[0])).toEqual([
        [25, 210],
        [40, 210],
        [25, 230],
        [25, 180],
      ]);
      // Never past a level, nor within a bar of the right side.
      drag([255, 290], [600, 100]);
      expect(inBars(lastEdit()[0])).toEqual([
        [39, 229.99],
        [40, 229.99],
        [39, 230],
        [39, 180],
      ]);
    });

    it('move the right side across alone, a bar from the entry at least', () => {
      drag([405, 300], [505, 100]);
      expect(inBars(lastEdit()[0])).toEqual([
        [20, 200],
        [50, 200],
        [20, 230],
        [20, 180],
      ]);
      drag([505, 300], [10, 300]);
      expect(inBars(lastEdit()[0])?.[1]).toEqual([21, 200]);
    });

    it('move a level up and down alone, never past the entry', () => {
      drag([205, 270], [505, 240]);
      expect(inBars(lastEdit()[0])).toEqual([
        [20, 200],
        [40, 200],
        [20, 260],
        [20, 180],
      ]);
      drag([205, 320], [205, 100]);
      expect(inBars(lastEdit()[0])?.[3]).toEqual([20, 199.99]);
    });
  });

  describe('its place', () => {
    it('takes a press on its lines first, then anywhere in its box, and a drag moves it all', () => {
      const line = given('l', 'horizontal-line', [[0, 210]]);
      engine.setDrawings([line, position()]);
      expect(hit(300, 280)).toEqual({ id: 'p', handle: null });
      expect(hit(300, 330)).toBeNull();
      // A line under it is still taken where it runs.
      expect(hit(300, 290)).toEqual({ id: 'l', handle: null });
      drag([300, 280], [350, 260]);
      expect(inBars(lastEdit()[1])).toEqual([
        [25, 220],
        [45, 220],
        [25, 250],
        [25, 200],
      ]);
    });

    it('is selected by a Ctrl/⌘ box that touches its own, though it crosses none of its lines', () => {
      engine.setDrawings([position()]);
      // Its box: 205 to 405 across, 270 to 320 down.
      const taken = (from: [number, number], to: [number, number]) => {
        engine.select([]);
        drag(from, to, { mod: true });
        return engine.selection();
      };
      expect(taken([150, 280], [450, 290])).toEqual(['p']);
      expect(taken([150, 200], [450, 260])).toEqual([]);
    });

    it('takes a press on its labels while they show', () => {
      engine.setDrawings([position()]);
      const target = partsOf('p').labels[0]?.box;
      const at = { x: 305, y: (target?.top ?? 0) + 4 };
      expect(at.y).toBeLessThan(270 - 6);
      expect(hit(at.x, at.y)).toBeNull();
      engine.setDrawings([
        position('long-position', ({ style }) => {
          style.alwaysShowStats = true;
        }),
      ]);
      expect(hit(at.x, at.y)).toEqual({ id: 'p', handle: null });
    });

    it('is taken by a box drawn over any of it', () => {
      engine.setDrawings([position()]);
      engine.pointerDown(input(350, 200, { mod: true }));
      engine.pointerMove(input(380, 285, { mod: true }), true);
      engine.pointerUp(input(380, 285, { mod: true }));
      expect(engine.selection()).toEqual(['p']);
    });

    it('stays on the ticks when dragged, and moves a tick at least by the arrow keys', () => {
      host.tick = 5;
      engine.setDrawings([position()]);
      drag([300, 280], [300, 273]);
      expect(inBars(lastEdit()[0])?.map(([, price]) => price)).toEqual([205, 205, 235, 185]);
      engine.nudge(0, -1);
      expect(inBars(lastEdit()[0])?.map(([, price]) => price)).toEqual([210, 210, 240, 190]);
      engine.nudge(0, 1);
      expect(inBars(lastEdit()[0])?.map(([, price]) => price)).toEqual([205, 205, 235, 185]);
      engine.nudge(1, 0);
      expect(inBars(lastEdit()[0])).toEqual([
        [21, 205],
        [41, 205],
        [21, 235],
        [21, 185],
      ]);
      // A px that's more than a tick moves it as any drawing.
      host.tick = 0.25;
      engine.nudge(0, -1);
      expect(inBars(lastEdit()[0])?.map(([, price]) => price)).toEqual([206, 206, 236, 186]);
    });
  });

  it('shows its labels on hover, a locked one’s too, or always with that ticked', () => {
    const shows = () => engine.showsStats(shapeOn('p').drawing);
    engine.setDrawings([{ ...position(), locked: true }]);
    expect(shows()).toBe(false);
    engine.pointerMove(input(300, 280), false);
    expect(shows()).toBe(true);
    expect(engine.showsHandles(shapeOn('p').drawing)).toBe(false);
    engine.pointerMove(input(600, 100), false);
    expect(shows()).toBe(false);
    engine.setDrawings([
      position('long-position', ({ style }) => {
        style.alwaysShowStats = true;
      }),
    ]);
    expect(shows()).toBe(true);
  });

  it('marks its three prices in their own colors, and both its sides in time', () => {
    engine.setDrawings([position()]);
    expect(shapeOn('p').axis).toEqual([
      { x: 205, y: 300, price: 200, time: at(20), color: '#808080' },
      { x: 405, y: null, price: 200, time: at(40) },
      { x: null, y: 270, price: 230, time: at(20), color: '#089981' },
      { x: null, y: 320, price: 180, time: at(20), color: '#F23645' },
    ]);
  });

  it('has its alert’s mark left of its entry, in its stop’s color', () => {
    engine.setDrawings([position()]);
    engine.setAlertMarks([{ drawing: 'p', level: null, state: 'active', title: '' }]);
    expect(engine.alertMarksOn(0)).toMatchObject([{ x: 188, y: 300, color: '#F23645' }]);
  });
});

describe('the Position forecast, the Bars pattern, the Ghost feed and the Sector (D9b)', () => {
  type Parts = {
    'position-forecast': ForecastParts;
    'bars-pattern': PatternParts;
    'ghost-feed': GhostParts;
    sector: SectorParts;
  };
  const shapeOn = (id: string) => {
    const shape = engine.shapes(0).find((item) => item.drawing.id === id);
    if (!shape) throw new Error(`${id} isn’t shown`);
    return shape;
  };
  const partsOf = <T extends keyof Parts>(id: string, tool: T): Parts[T] => {
    const { forecasting } = shapeOn(id);
    if (forecasting?.tool !== tool) throw new Error(`no ${tool}`);
    return forecasting as Parts[T];
  };
  const inBars = (drawing?: Drawing) =>
    drawing?.points.map(({ time, price }) => [(time - T0) / STEP, price]);
  const placed = () => lastEdit().at(-1) as Drawing;
  const choose = (tool: DrawingTool) => engine.setSettings({ tool });
  /** Bars i to j as a pattern copies them. */
  const copied = (from: number, to: number): PatternBar[] =>
    BARS.slice(from, to + 1).map(({ open, high, low, close }) => [open, high, low, close]);
  const FOUR = ['position-forecast', 'bars-pattern', 'ghost-feed', 'sector'] as const;

  it('are on the price pane alone, but for the Sector, which is on any', () => {
    for (const tool of FOUR) {
      choose(tool);
      click(105, 100, { pane: 1 });
      expect(engine.debug().placing?.tool ?? null).toBe(tool === 'sector' ? 'sector' : null);
      engine.cancel();
    }
    expect(edits).toHaveLength(0);
  });

  it('have no 45° from Shift, and take the magnet', () => {
    choose('position-forecast');
    click(105, 300);
    click(405, 340, { shift: true });
    expect(inBars(placed())).toEqual([
      [10, 200],
      [40, 160],
    ]);
    engine.setSettings({ tool: 'position-forecast', magnetOn: true, magnet: 'strong' });
    // Bar 10's high is 120, bar 40's low 130.
    click(105, 381);
    click(405, 372);
    expect(inBars(placed())).toEqual([
      [10, 120],
      [40, 130],
    ]);
  });

  describe('a Position forecast', () => {
    /** From bar 20 at 200 to a bar at a price. */
    const forecast = (bar: number, price: number) =>
      given('f', 'position-forecast', [
        [20, 200],
        [bar, price],
      ]);

    it('takes two clicks, following the pointer after the first, its labels with it', () => {
      choose('position-forecast');
      engine.pointerDown(input(105, 300));
      // Both its points in one place yet: only their handles.
      expect(shapeOn('preview').forecasting).toBeNull();
      expect(shapeOn('preview').handles).toHaveLength(2);
      engine.pointerUp(input(105, 300));
      engine.pointerMove(input(305, 250), false);
      const { target } = partsOf('preview', 'position-forecast');
      expect(target.texts[0]?.text).toBe('50 (25.00%) in 20m');
      expect(edits).toHaveLength(0);
      click(405, 240);
      expect(inBars(placed())).toEqual([
        [10, 200],
        [40, 260],
      ]);
      expect(engine.selection()).toEqual([placed().id]);
      expect(toolDone).toBe(1);
    });

    it('says whether its target date’s own bar closed at the target or past it', () => {
      const result = (bar: number, price: number) => {
        engine.setDrawings([forecast(bar, price)]);
        return partsOf('f', 'position-forecast').verdict?.result ?? null;
      };
      // Bar 60 closes at 165, bar 61 at 166; falling from 200.
      expect(result(60, 165)).toBe('success');
      expect(result(60, 166)).toBe('success');
      expect(result(60, 164.9)).toBe('failure');
      // Bars before it closed lower: only its own counts (as TradingView's, SPEC §4.59).
      expect(result(61, 165)).toBe('failure');
      expect(result(99, 204)).toBe('success');
      expect(result(99, 205)).toBe('failure');
      expect(result(100, 204)).toBeNull();
    });

    it('goes by the bar that holds its target’s time on another interval, live bars with it', () => {
      const between = forecast(60, 165);
      between.points = [between.points[0] as DrawingPoint, { time: at(60) + 30, price: 165 }];
      engine.setDrawings([between]);
      expect(partsOf('f', 'position-forecast').verdict?.result).toBe('success');
      engine.setDrawings([forecast(99, 204)]);
      expect(partsOf('f', 'position-forecast').verdict?.result).toBe('success');
      host.series = [...BARS.slice(0, 99), { ...(BARS[99] as Bar), close: 203 }];
      engine.barsChanged();
      expect(partsOf('f', 'position-forecast').verdict?.result).toBe('failure');
    });

    it('takes the first bar after a time in closed hours, never one before its date', () => {
      // A day's gap after bar 59, as a stock's night: bar 60 closes at 165, bar 59 at 164.
      const night = BARS.map((bar, i) => (i < 60 ? bar : { ...bar, time: bar.time + 86_400 }));
      const result = () => {
        engine.barsChanged();
        return partsOf('f', 'position-forecast').verdict?.result ?? null;
      };
      const target = forecast(60, 164.5);
      target.points = [target.points[0] as DrawingPoint, { time: at(60) + 40_000, price: 164.5 }];
      engine.setDrawings([target]);
      host.series = night;
      expect(result()).toBe('failure');
      // Before that morning's first bar there's nothing to say yet.
      host.series = night.slice(0, 60);
      expect(result()).toBeNull();
      // Inside a bar's own minute it's that bar's.
      target.points = [target.points[0] as DrawingPoint, { time: at(59) + 59, price: 164.5 }];
      engine.setDrawings([{ ...target }]);
      expect(result()).toBe('success');
    });

    it('has no result before the first bar there is', () => {
      const early = given('f', 'position-forecast', [
        [-30, 200],
        [-10, 150],
      ]);
      engine.setDrawings([early]);
      expect(partsOf('f', 'position-forecast').verdict).toBeNull();
    });

    it('writes a stock’s change of under a dollar with four decimals', () => {
      const change = (price: number) => {
        engine.setDrawings([forecast(60, price)]);
        return partsOf('f', 'position-forecast').target.texts[0]?.text;
      };
      host.shares = true;
      expect(change(200.0694)).toBe('0.0694 (0.03%) in 40m');
      expect(change(199.5)).toBe('−0.5000 (−0.25%) in 40m');
      expect(change(198.5)).toBe('-1.5 (−0.75%) in 40m');
      host.shares = false;
      expect(change(199.5)).toBe('-0.5 (−0.25%) in 40m');
    });

    it('is taken by its curve and its labels, and marks both its points on the axes', () => {
      engine.setDrawings([forecast(60, 165)]);
      const { source } = partsOf('f', 'position-forecast');
      const { left, top } = source.box;
      expect(engine.hitTest(0, left + 5, top + 5)).toEqual({ id: 'f', handle: null });
      expect(engine.hitTest(0, 250, 300)).toEqual({ id: 'f', handle: null });
      expect(engine.hitTest(0, 300, 330)).toBeNull();
      const shape = shapeOn('f');
      expect(shape.axisLabels).toBe(true);
      expect(shape.axis.map(({ x, y }) => [x, y])).toEqual([
        [205, 300],
        [605, 335],
      ]);
    });

    it('has either point dragged, and all of it moved', () => {
      engine.setDrawings([forecast(60, 165)]);
      click(250, 300);
      drag([605, 335], [655, 320]);
      expect(inBars(placed())?.[1]).toEqual([65, 180]);
      drag([250, 300], [270, 290]);
      expect(inBars(placed())).toEqual([
        [22, 210],
        [67, 190],
      ]);
    });
  });

  describe('a Bars pattern', () => {
    it('copies the bars from its first click’s to its second’s, its first high where it was clicked', () => {
      choose('bars-pattern');
      engine.pointerDown(input(105, 300));
      engine.pointerUp(input(105, 300));
      engine.pointerMove(input(145, 200), false);
      // While it's placed: a line down the pane at each bar, and one between the clicks.
      expect(partsOf('preview', 'bars-pattern').guides).toEqual({
        xs: [105, 145],
        join: [
          { x: 105, y: 300 },
          { x: 145, y: 200 },
        ],
        height: 500,
      });
      click(145, 200);
      const drawing = placed();
      expect(drawing.bars).toEqual(copied(10, 14));
      // Bar 10's high 120 at 200, bar 14's low 104: 16 under it.
      expect(inBars(drawing)).toEqual([
        [10, 200],
        [14, 184],
      ]);
      const { bars } = partsOf(drawing.id, 'bars-pattern');
      expect(bars.map(({ x }) => x)).toEqual([105, 115, 125, 135, 145]);
      // Each 80 over its own bar.
      expect(bars[0]).toEqual({ x: 105, top: 300, bottom: 320 });
      expect(toolDone).toBe(1);
    });

    it('placed from right to left keeps its order, and the bar clicked first its place (ours)', () => {
      choose('bars-pattern');
      click(145, 200);
      click(105, 480);
      const drawing = placed();
      expect(drawing.bars).toEqual(copied(10, 14));
      expect(inBars(drawing)).toEqual([
        [10, 316],
        [14, 300],
      ]);
    });

    it('stays on bars there are, and is nothing of one bar alone', () => {
      choose('bars-pattern');
      host.shift = -500;
      click(405, 300);
      engine.pointerMove(input(705, 300), false);
      // Bar 99, the last, at 495 now; the pointer is at bar 120.
      expect(partsOf('preview', 'bars-pattern').guides?.xs).toEqual([405, 495]);
      click(705, 300);
      expect(placed().bars).toEqual(copied(90, 99));
      choose('bars-pattern');
      click(205, 300);
      click(205, 250);
      expect(edits).toHaveLength(1);
    });

    it('starts in its last one’s look and Mode, on its own scale on a logarithmic one', () => {
      const look = defaultDrawingStyle('bars-pattern');
      look.color = '#FF0000';
      look.pattern.mode = 'close';
      const make = (log: boolean) => {
        host.log = log;
        engine = new DrawingEngine(host, {
          onEdit: (drawings) => edits.push(drawings),
          newId: () => 'b',
          styleOf: () => look,
        });
        choose('bars-pattern');
        click(105, 300);
        click(145, 200);
        return placed();
      };
      const plain = make(false);
      expect(plain.style.color).toBe('#FF0000');
      // Closes 115 and 119.
      expect(inBars(plain)?.[1]).toEqual([14, 204]);
      expect(partsOf('b', 'bars-pattern').line).toHaveLength(5);
      expect(make(true).points[1]?.price).toBeCloseTo((200 * 119) / 115, 9);
    });

    it('keeps its bars as it’s moved, stretched, cloned and the chart’s change', () => {
      const drawing = newPatternDrawing('b', copied(10, 14), [
        { time: at(10), price: 200 },
        { time: at(14), price: 0 },
      ]);
      engine.setDrawings([drawing]);
      click(105, 310);
      drag([145, 316], [225, 336]);
      expect(inBars(placed())).toEqual([
        [10, 200],
        [22, 164],
      ]);
      expect(placed().bars).toBe(drawing.bars);
      const { bars } = partsOf('b', 'bars-pattern');
      expect(bars.map(({ x }) => x)).toEqual([105, 135, 165, 195, 225]);
      drag([105, 330], [205, 270], { mod: true });
      const clone = placed();
      expect(clone.id).not.toBe('b');
      expect(clone.bars).toEqual(drawing.bars);
      // Other bars on the chart, the first five gone: the pattern's stay, 50 px further left.
      host.series = BARS.slice(5).map((bar) => ({ ...bar, high: bar.high + 50 }));
      engine.barsChanged();
      const after = partsOf('b', 'bars-pattern').bars;
      expect(after).toEqual(bars.map((bar) => ({ ...bar, x: bar.x - 50 })));
    });

    it('is taken by its bars alone, and marks both its points on the axes', () => {
      const wide = newPatternDrawing('b', copied(10, 11), [
        { time: at(10), price: 200 },
        { time: at(30), price: 0 },
      ]);
      engine.setDrawings([wide]);
      expect(engine.hitTest(0, 105, 310)).toEqual({ id: 'b', handle: null });
      expect(engine.hitTest(0, 200, 310)).toBeNull();
      expect(shapeOn('b').axis.map(({ x }) => x)).toEqual([105, 305]);
    });
  });

  describe('a Ghost feed', () => {
    const feed = (points: [number, number][]) => given('g', 'ghost-feed', points);
    const barsOf = (id: string) =>
      partsOf(id, 'ghost-feed').candles.map(({ x }) => (x - 5 - host.shift) / 10);

    it('takes a click a point, its candles as they’ll be, and ends at a double-click', () => {
      choose('ghost-feed');
      click(105, 300);
      engine.pointerMove(input(155, 280), false);
      expect(barsOf('preview')).toEqual([10, 11, 12, 13, 14]);
      const before = partsOf('preview', 'ghost-feed').candles;
      click(155, 280);
      engine.pointerMove(input(185, 320), false);
      // The leg placed keeps its candles while the next is drawn.
      expect(partsOf('preview', 'ghost-feed').candles.slice(0, 5)).toEqual(before);
      click(185, 320);
      const all = partsOf('preview', 'ghost-feed').candles;
      click(185, 320);
      expect(inBars(placed())).toEqual([
        [10, 200],
        [15, 220],
        [18, 180],
      ]);
      expect(partsOf(placed().id, 'ghost-feed').candles).toEqual(all.slice(0, 8));
      expect(toolDone).toBe(1);
    });

    it('ends at Escape or a right-click too, as a Path (ours), and is nothing of one point', () => {
      for (const end of [() => engine.cancel(), () => engine.rightClick()]) {
        choose('ghost-feed');
        click(105, 300);
        click(155, 280);
        engine.pointerMove(input(300, 100), false);
        end();
        expect(inBars(placed())).toHaveLength(2);
      }
      const count = edits.length;
      choose('ghost-feed');
      click(105, 300);
      engine.cancel();
      expect(edits).toHaveLength(count);
    });

    it('takes the chart’s own average range, whatever the last one’s was, its look the last one’s', () => {
      const look = defaultDrawingStyle('ghost-feed');
      look.ghost.averageHL = 7;
      look.ghost.variance = 10;
      look.ghost.up = '#111111';
      engine = new DrawingEngine(host, {
        onEdit: (drawings) => edits.push(drawings),
        newId: () => 'g',
        styleOf: () => look,
      });
      host.tick = 0.5;
      choose('ghost-feed');
      click(105, 300);
      click(155, 280);
      engine.cancel();
      // Every bar here is 20 high, a tick a half.
      expect(ghostAverage(BARS, 0.5)).toBe(40);
      expect(placed().style.ghost).toMatchObject({ averageHL: 40, variance: 10, up: '#111111' });
      const heights = partsOf('g', 'ghost-feed').candles.map(({ low, high }) => low - high);
      for (const height of heights) expect(Math.abs(height - 20)).toBeLessThanOrEqual(1);
    });

    it('keeps its candles as a point is dragged, all of it moved, cloned, and bars come', () => {
      const drawing = feed([
        [10, 200],
        [20, 200],
      ]);
      engine.setDrawings([drawing]);
      const shapes = (id = 'g') =>
        partsOf(id, 'ghost-feed').candles.map((candle) => {
          const { low, high, open, close } = candle;
          return [low - high, low - open, low - close].map((v) => Math.round(v * 1e6) / 1e6);
        });
      const were = shapes();
      expect(were).toHaveLength(10);
      click(150, 300);
      drag([205, 300], [255, 300]);
      expect(shapes().slice(0, 10)).toEqual(were);
      expect(shapes()).toHaveLength(15);
      drag([150, 300], [170, 260]);
      expect(shapes().slice(0, 10)).toEqual(were);
      drag([170, 260], [270, 200], { mod: true });
      expect(placed().id).not.toBe('g');
      expect(shapes(placed().id).slice(0, 10)).toEqual(were);
      host.series = BARS.slice(0, 50);
      engine.barsChanged();
      expect(shapes().slice(0, 10)).toEqual(were);
    });

    it('shows only the band its points span on the axes, and is taken by its line and candles', () => {
      const drawing = feed([
        [10, 200],
        [30, 100],
      ]);
      drawing.style.ghost.averageHL = 4000;
      engine.setDrawings([drawing]);
      expect(shapeOn('g').axisLabels).toBe(false);
      expect(engine.hitTest(0, 205, 351)).toEqual({ id: 'g', handle: null });
      const [candle] = partsOf('g', 'ghost-feed').candles;
      const { x = 0, high = 0 } = candle ?? {};
      expect(engine.hitTest(0, x, high + 1)).toEqual({ id: 'g', handle: null });
      expect(engine.hitTest(0, 205, 450)).toBeNull();
    });
  });

  describe('a Sector', () => {
    const sector = () =>
      given('s', 'sector', [
        [20, 300],
        [40, 300],
        [20, 100],
      ]);

    it('takes three clicks: its centre, its radius, then how far round, its third on the arc', () => {
      choose('sector');
      click(205, 200);
      engine.pointerMove(input(405, 200), false);
      // Its first side alone, in its own look, until its second point is down.
      const line = shapeOn('preview');
      expect(line.forecasting).toBeNull();
      expect(line.lines).toHaveLength(1);
      expect(line.drawing.style.color).toBe('#9C9C9C');
      click(405, 200);
      engine.pointerMove(input(205, 480), false);
      const { arc, points } = partsOf('preview', 'sector');
      expect([arc.rx, arc.ry]).toEqual([200, 200]);
      expect(points[2]).toEqual({ x: 205, y: 400 });
      click(205, 480);
      expect(inBars(placed())).toEqual([
        [20, 300],
        [40, 300],
        [20, 100],
      ]);
      expect(engine.debug().placing).toBeNull();
    });

    it('keeps its third point on the arc as any of its points is dragged', () => {
      engine.setDrawings([sector()]);
      click(300, 200);
      drag([405, 200], [305, 200]);
      expect(inBars(placed())).toEqual([
        [20, 300],
        [30, 300],
        [20, 200],
      ]);
      // Its third round the arc: as far out, whatever the pointer's distance.
      drag([205, 300], [5, 200]);
      const [, , third] = placed().points;
      expect((third?.price ?? 0) - 300).toBeCloseTo(0, 9);
      expect(((third?.time ?? 0) - T0) / STEP).toBe(10);
    });

    it('is taken by its border before what’s behind, and by its background after every line', () => {
      const line = given('l', 'trend-line', [
        [25, 280],
        [45, 260],
      ]);
      engine.setDrawings([line, sector()]);
      expect(engine.hitTest(0, 300, 203)).toEqual({ id: 's', handle: null });
      // The line's behind it, but a background comes after every line.
      expect(engine.hitTest(0, 275, 222)).toEqual({ id: 'l', handle: null });
      expect(engine.hitTest(0, 250, 300)).toEqual({ id: 's', handle: null });
      expect(engine.hitTest(0, 380, 380)).toBeNull();
    });
  });

  it('are chosen by a box drawn over them, and by none of it beside them', () => {
    const pattern = newPatternDrawing('b', copied(10, 14), [
      { time: at(10), price: 200 },
      { time: at(14), price: 0 },
    ]);
    const drawings = [
      given('f', 'position-forecast', [
        [40, 400],
        [60, 350],
      ]),
      pattern,
      given('g', 'ghost-feed', [
        [20, 60],
        [30, 60],
      ]),
      given('s', 'sector', [
        [60, 200],
        [70, 200],
        [60, 100],
      ]),
    ];
    engine.setDrawings(drawings);
    const boxed = (from: [number, number], to: [number, number]) => {
      engine.pointerDown(input(790, 490));
      engine.pointerUp(input(790, 490));
      drag(from, to, { mod: true });
      return engine.selection();
    };
    expect(boxed([470, 60], [500, 110])).toEqual(['f']);
    expect(boxed([100, 290], [120, 330])).toEqual(['b']);
    expect(boxed([240, 430], [260, 450])).toEqual(['g']);
    expect(boxed([590, 325], [640, 335])).toEqual(['s']);
    expect(boxed([330, 200], [390, 280])).toEqual([]);
  });

  it('keep their settings and candles when a style is given back whole', () => {
    const drawing = given('g', 'ghost-feed', [
      [10, 200],
      [20, 200],
    ]);
    engine.setDrawings([drawing]);
    const were = partsOf('g', 'ghost-feed').candles;
    engine.setDrawings([{ ...drawing, style: copyStyle(drawing.style) }]);
    expect(partsOf('g', 'ghost-feed').candles).toEqual(were);
  });
});

describe('the Anchored VWAP and the volume profiles (D9c)', () => {
  type Parts = { waiting: WaitingParts; 'anchored-vwap': VwapParts; profile: ProfileParts };
  const shapeOn = (id: string) => {
    const shape = engine.shapes(0).find((item) => item.drawing.id === id);
    if (!shape) throw new Error(`${id} isn’t shown`);
    return shape;
  };
  const partsOf = <T extends keyof Parts>(id: string, tool: T): Parts[T] => {
    const { volume } = shapeOn(id);
    if (volume?.tool !== tool) throw new Error(`${volume?.tool}, not ${tool}`);
    return volume as Parts[T];
  };
  const inBars = (drawing?: Drawing) =>
    drawing?.points.map(({ time, price }) => [(time - T0) / STEP, price]);
  const placed = () => lastEdit().at(-1) as Drawing;
  const choose = (tool: DrawingTool) => engine.setSettings({ tool });
  type Change<T> = (settings: T) => void;
  const vwap = (bar: number, change: Change<VwapSettings> = () => {}) => {
    const drawing = given('v', 'anchored-vwap', [[bar, 200]]);
    change(drawing.style.vwap as VwapSettings);
    return drawing;
  };
  const fixed = (from: number, to: number, change: Change<ProfileSettings> = () => {}) => {
    const drawing = given('p', 'fixed-range-profile', [
      [from, 200],
      [to, 180],
    ]);
    change(drawing.style.profile as ProfileSettings);
    return drawing;
  };
  const anchored = (bar: number, change: Change<ProfileSettings> = () => {}) => {
    const drawing = given('a', 'anchored-profile', [[bar, 200]]);
    change(drawing.style.profile as ProfileSettings);
    return drawing;
  };
  /** The chart's own bars are in for these drawings. */
  const ready = (...ids: string[]) => {
    for (const id of ids) host.feed?.ready.set(id, { bars: null, version: 1, history: 1 });
    engine.profilesChanged();
  };
  const asked = () =>
    host.feed?.asks.at(-1)?.map(({ id, from, last, live, own }) => ({
      id,
      bars: [(from - T0) / STEP, (last - T0) / STEP],
      live,
      own: own().length,
    }));

  beforeEach(() => {
    host.feed = new FakeFeed();
    // The bars of this chart that can move: each test has its own.
    host.series = [...BARS];
    engine.barsChanged();
  });

  it('are on the price pane alone, as they’re the symbol’s volume', () => {
    for (const tool of VOLUME_TOOLS) {
      choose(tool);
      click(105, 100, { pane: 1 });
      expect(engine.debug().placing).toBeNull();
    }
    expect(edits).toHaveLength(0);
  });

  it('take one click, or two: a line down the pane at each, and one between them', () => {
    for (const tool of ['anchored-vwap', 'anchored-profile'] as const) {
      choose(tool);
      engine.pointerDown(input(105, 300));
      expect(partsOf('preview', 'waiting').points).toEqual([{ x: 105, y: 300 }]);
      expect(edits).toHaveLength(tool === 'anchored-vwap' ? 0 : 1);
      engine.pointerUp(input(105, 300));
      expect(inBars(placed())).toEqual([[10, 200]]);
    }
    choose('fixed-range-profile');
    click(405, 250);
    engine.pointerMove(input(203, 320), false);
    // On whole bars, in the order clicked: the second may be to the left.
    expect(partsOf('preview', 'waiting').points).toEqual([
      { x: 405, y: 250 },
      { x: 205, y: 320 },
    ]);
    click(203, 320);
    expect(inBars(placed())).toEqual([
      [40, 250],
      [20, 180],
    ]);
    // One bar makes a profile too, its two clicks in one place.
    choose('fixed-range-profile');
    click(405, 250);
    click(405, 250);
    expect(inBars(placed())).toEqual([
      [40, 250],
      [40, 250],
    ]);
  });

  describe('an Anchored VWAP', () => {
    it('runs from its anchor’s bar to the last, its one handle on it there', () => {
      engine.setDrawings([vwap(20)]);
      const { anchor, lines, last } = partsOf('v', 'anchored-vwap');
      // Bar 20's high, low and close are 130, 110 and 125.
      const first = (130 + 110 + 125) / 3;
      expect(anchor.x).toBe(205);
      expect(anchor.y).toBeCloseTo(500 - first, 9);
      // On past the pane's right edge, not to the last bar, at 995.
      expect(lines.at(-1)?.chains[0]?.at(-1)?.x).toBe(815);
      // Each bar a price higher than the one before, of 80 bars.
      expect(last?.price).toBeCloseTo(first + 79 / 2, 9);
      expect(shapeOn('v').handles).toMatchObject([{ x: 205, point: 0 }]);
      expect(shapeOn('v').axis).toMatchObject([{ x: 205, price: first, time: at(20) }]);
    });

    it('has its value on the price scale in its color, unless its Price label is off', () => {
      engine.setDrawings([vwap(20)]);
      const { last } = partsOf('v', 'anchored-vwap');
      expect(shapeOn('v').ownPrices).toEqual([{ ...last, color: '#1E88E5' }]);
      engine.setDrawings([
        vwap(20, (set) => {
          set.priceLabel = false;
        }),
      ]);
      expect(shapeOn('v').ownPrices).toEqual([]);
    });

    it('moves with each trade of the last bar, and on to the next one', () => {
      engine.setDrawings([vwap(97)]);
      const now = () => partsOf('v', 'anchored-vwap').last?.price;
      const before = now() as number;
      host.series[99] = { ...(BARS[99] as Bar), high: 300, low: 300, close: 300 };
      expect(now()).toBeGreaterThan(before);
      const mean = (bars: Bar[]) =>
        bars.reduce((sum, { high, low, close }) => sum + (high + low + close) / 3, 0) / bars.length;
      expect(now()).toBeCloseTo(mean(host.series.slice(97)), 9);
      host.series.push({ ...(BARS[99] as Bar), time: at(100) });
      engine.barsChanged();
      expect(now()).toBeCloseTo(mean(host.series.slice(97)), 9);
    });

    it('is worked out again from its anchor when a bar before the last is corrected', () => {
      engine.setDrawings([vwap(50)]);
      const before = partsOf('v', 'anchored-vwap').last?.price as number;
      host.series[60] = { ...(BARS[60] as Bar), high: 660, low: 640, close: 665 };
      engine.barCorrected();
      const after = partsOf('v', 'anchored-vwap').last?.price as number;
      // (660 + 640 + 665) / 3 for (170 + 150 + 165) / 3, one bar of fifty.
      expect(after - before).toBeCloseTo((655 - 485 / 3) / 50, 9);
    });

    it('waits for the whole of its history: never from the first bar there is', () => {
      engine.setDrawings([vwap(-5)]);
      expect(partsOf('v', 'waiting').points).toMatchObject([{ x: -45 }]);
      expect(host.asked.at(-1)).toBe(5);
      // No older bar will come: it starts at the first.
      host.ended = true;
      engine.barsChanged();
      expect(partsOf('v', 'anchored-vwap').anchor.x).toBe(5);
    });

    it('starts on the bar that holds its point, on a longer interval too', () => {
      engine.setDrawings([given('v', 'anchored-vwap', [[20.5, 200]])]);
      expect(partsOf('v', 'anchored-vwap').anchor.x).toBe(205);
    });

    it('waits at its place with its anchor past the last bar, and on a symbol with no volume', () => {
      engine.setDrawings([vwap(103)]);
      expect(partsOf('v', 'waiting').points).toEqual([{ x: 1035, y: 300 }]);
      host.volume = false;
      engine.setDrawings([vwap(20)]);
      expect(partsOf('v', 'waiting').points).toEqual([{ x: 205, y: 300 }]);
      expect(shapeOn('v').handles).toHaveLength(1);
    });

    it('is taken by any of its lines, never by its background', () => {
      engine.setDrawings([vwap(20)]);
      const { lines } = partsOf('v', 'anchored-vwap');
      // Bar 75, where its bands are 16 px away.
      const on = (i: number) => lines[i]?.chains[0]?.[55] as { x: number; y: number };
      for (const i of [0, 1, 2]) {
        const { x, y } = on(i);
        engine.select([]);
        click(x, y + 3);
        expect(engine.selection(), `line ${i}`).toEqual(['v']);
      }
      engine.select([]);
      const middle = (on(1).y + on(2).y) / 2;
      click(on(1).x, middle);
      expect(engine.selection()).toEqual([]);
    });

    it('moves its anchor by whole bars, by its handle or its line', () => {
      engine.setDrawings([vwap(20)]);
      const { anchor } = partsOf('v', 'anchored-vwap');
      engine.select(['v']);
      drag([anchor.x, anchor.y], [307, 200]);
      expect(inBars(placed())?.[0]?.[0]).toBe(30);
    });
  });

  describe('a volume profile', () => {
    it('asks for its stretch’s bars once, as it’s placed, moved and let go', () => {
      engine.setDrawings([fixed(40, 20), anchored(60)]);
      expect(asked()).toEqual([
        { id: 'p', bars: [20, 40], live: false, own: 21 },
        { id: 'a', bars: [60, 99], live: true, own: 40 },
      ]);
      const asks = host.feed?.asks.length;
      // A color, a scroll, a trade: the same bars.
      engine.setDrawings([
        fixed(40, 20, (set) => {
          set.up = '#FFFFFF';
        }),
        anchored(60),
      ]);
      host.series[99] = { ...(BARS[99] as Bar), close: 200 };
      engine.shapes(0);
      expect(host.feed?.asks).toHaveLength(asks as number);
      // A new bar: the Anchored one's stretch goes on to it.
      host.series.push({ ...(BARS[99] as Bar), time: at(100) });
      engine.barsChanged();
      expect(asked()?.[1]).toMatchObject({ bars: [60, 100], live: true });
      engine.setDrawings([]);
      expect(asked()).toEqual([]);
    });

    it('asks for none with no volume, hidden, or off on this interval', () => {
      host.volume = false;
      engine.setDrawings([anchored(60)]);
      expect(asked() ?? []).toEqual([]);
      host.volume = true;
      engine.setDrawings([{ ...anchored(60), hidden: true }]);
      expect(asked() ?? []).toEqual([]);
      engine.setDrawings([anchored(60)]);
      expect(asked()).toHaveLength(1);
      engine.setSettings({ hideAll: true });
      expect(asked()).toEqual([]);
    });

    it('asks another symbol’s or interval’s feed afresh', () => {
      engine.setDrawings([anchored(60)]);
      host.feed = new FakeFeed();
      engine.profileFeedChanged();
      expect(asked()).toHaveLength(1);
    });

    it('waits until its bars are in, then shows them', () => {
      engine.setDrawings([fixed(20, 40)]);
      expect(partsOf('p', 'waiting').points).toEqual([
        { x: 205, y: 300 },
        { x: 405, y: 320 },
      ]);
      ready('p');
      const { box, rows } = partsOf('p', 'profile');
      // Bars 20 to 40: their lowest low 110, their highest high 150.
      expect(box).toEqual({ left: 200, right: 410, top: 350, bottom: 390 });
      expect(rows.length).toBeGreaterThan(20);
      expect(shapeOn('p').handles).toMatchObject([
        { x: 205, point: 0 },
        { x: 405, y: 390, point: 1 },
      ]);
      expect(shapeOn('p').axis).toMatchObject([
        { x: 205, time: at(20) },
        { x: 405, price: 110, time: at(40) },
      ]);
      expect(shapeOn('p').ownPrices).toEqual([]);
    });

    it('is worked out from the bars it’s given, not the chart’s', () => {
      engine.setDrawings([fixed(20, 40)]);
      const minute = (price: number, volume: number): Bar => ({
        time: at(20),
        open: price,
        high: price,
        low: price,
        close: price,
        volume,
      });
      const bars = [minute(120, 5), minute(140, 50)];
      host.feed?.ready.set('p', { bars, version: 1, history: 1 });
      engine.profilesChanged();
      const poc = () => partsOf('p', 'profile').lines[0]?.price as number;
      expect(partsOf('p', 'profile').box).toMatchObject({ top: 360, bottom: 380 });
      expect(poc()).toBeGreaterThan(139);
      // The live one of them changed.
      const now = [minute(120, 500), minute(140, 50)];
      host.feed?.ready.set('p', { bars: now, version: 2, history: 1 });
      engine.profilesChanged();
      expect(poc()).toBeLessThan(121);
    });

    it('goes on past the last bar to its point, with the bars there are', () => {
      engine.setDrawings([fixed(90, 101)]);
      expect(asked()).toEqual([{ id: 'p', bars: [90, 99], live: true, own: 10 }]);
      ready('p');
      expect(partsOf('p', 'profile').box).toMatchObject({ left: 900, right: 1020 });
      expect(shapeOn('p').handles[1]).toMatchObject({ x: 1015 });
      // Both of them ahead: nothing to work it out from.
      engine.setDrawings([fixed(101, 103)]);
      ready('p');
      expect(partsOf('p', 'waiting').points).toHaveLength(2);
    });

    it('goes on to the last bar with Extend right, its second point staying', () => {
      const extended = fixed(20, 40, (set) => {
        set.extendRight = true;
      });
      engine.setDrawings([extended]);
      expect(asked()).toEqual([{ id: 'p', bars: [20, 99], live: true, own: 80 }]);
      ready('p');
      expect(partsOf('p', 'profile').box).toMatchObject({ left: 200, right: 1000 });
      expect(shapeOn('p').handles[1]).toMatchObject({ x: 405, point: 1 });
    });

    it('has an Anchored one’s lines on the price scale, each in its color, and its bar alone marked', () => {
      const shown = (set: ProfileSettings) => {
        set.vah.visible = true;
        set.developingPoc.visible = true;
        set.developingPoc.color = '#ABCDEF';
      };
      engine.setDrawings([anchored(60, shown)]);
      ready('a');
      const { lines } = partsOf('a', 'profile');
      expect(shapeOn('a').ownPrices.map(({ price, color }) => [price, color])).toEqual([
        [lines[0]?.price, '#DBDBDB'],
        [lines[1]?.price, '#DBDBDB'],
        [lines[1]?.price, '#ABCDEF'],
      ]);
      expect(shapeOn('a').axis).toMatchObject([{ x: 605, y: null, time: at(60) }]);
      engine.setDrawings([
        anchored(60, (set) => {
          set.priceLabels = false;
        }),
      ]);
      ready('a');
      expect(shapeOn('a').ownPrices).toEqual([]);
    });

    it('is taken by its rows and its lines, never by its box', () => {
      engine.setDrawings([fixed(20, 40)]);
      ready('p');
      const { box, rows, lines } = partsOf('p', 'profile');
      const row = rows[3] as (typeof rows)[number];
      click((row.left + row.right) / 2, (row.top + row.bottom) / 2);
      expect(engine.selection()).toEqual(['p']);
      engine.select([]);
      const poc = lines[0]?.y as number;
      click(box.right - 30, poc + 2);
      expect(engine.selection()).toEqual(['p']);
      engine.select([]);
      click(box.right - 30, box.top + 2);
      expect(engine.selection()).toEqual([]);
    });

    it('asks for its stretch as an end of it is dragged, waiting till its bars are in', () => {
      engine.setDrawings([fixed(20, 40)]);
      ready('p');
      engine.select(['p']);
      const [, second] = shapeOn('p').handles;
      engine.pointerDown(input(second?.x ?? 0, second?.y ?? 0));
      engine.pointerMove(input(455, 380), true);
      engine.pointerMove(input(505, 380), true);
      expect(asked()).toEqual([{ id: 'p', bars: [20, 50], live: false, own: 31 }]);
      engine.pointerUp(input(505, 380));
      expect(inBars(placed())?.[1]?.[0]).toBe(50);
    });

    it('works nothing out again as the chart is scrolled or a color changes', () => {
      let read = 0;
      const bars = new Proxy(BARS.slice(20, 41), {
        get: (target, key, receiver) => {
          if (key !== 'length' && typeof key === 'string') read++;
          return Reflect.get(target, key, receiver);
        },
      });
      engine.setDrawings([fixed(20, 40)]);
      host.feed?.ready.set('p', { bars, version: 1, history: 1 });
      engine.profilesChanged();
      partsOf('p', 'profile');
      const first = read;
      expect(first).toBeGreaterThan(0);
      host.shift = -50;
      expect(partsOf('p', 'profile').box.left).toBe(150);
      engine.setDrawings([
        fixed(20, 40, (set) => {
          set.up = '#FFFFFF';
        }),
      ]);
      partsOf('p', 'profile');
      expect(read).toBe(first);
      // More rows are worked out.
      engine.setDrawings([
        fixed(20, 40, (set) => {
          set.rowSize = 10;
        }),
      ]);
      partsOf('p', 'profile');
      expect(read).toBeGreaterThan(first);
    });
  });
});
