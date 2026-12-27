import type { IChartApi, IPaneApi, ISeriesApi, SeriesType, Time } from 'lightweight-charts';
import { beforeEach, describe, expect, it } from 'vitest';
import { type GapPainter, PaneStack, type StackPane, type StackUnit } from './PaneStack';

type Series = ISeriesApi<SeriesType>;

/** The library's part: a pane's series in order, put at an index as its setSeriesOrder does. */
class FakePane {
  readonly list: FakeSeries[] = [];
  readonly index: number;
  moves = 0;
  constructor(index = 0) {
    this.index = index;
  }
  paneIndex() {
    return this.index;
  }
  getSeries() {
    return this.list;
  }
  addSeries() {
    const series = new FakeSeries('clear', this);
    this.list.push(series);
    return series;
  }
}

class FakeSeries {
  readonly name: string;
  readonly pane: FakePane;
  readonly primitives: {
    paneViews(): readonly { zOrder(): string; renderer(): { draw(target: unknown): void } }[];
    hitTest(x: number, y: number): { externalId: string; zOrder: string } | null;
  }[] = [];
  constructor(name: string, pane: FakePane) {
    this.name = name;
    this.pane = pane;
  }
  getPane() {
    return this.pane;
  }
  attachPrimitive(primitive: never) {
    this.primitives.push(primitive);
  }
  setSeriesOrder(order: number) {
    this.pane.moves++;
    this.pane.list.splice(this.pane.list.indexOf(this), 1);
    this.pane.list.splice(order, 0, this);
  }
}

/** What each gap was asked to paint, and with what places. */
class Painter implements GapPainter {
  places: readonly number[] = [];
  painted: string[] = [];
  pointer = false;
  setPlaces(places: readonly number[]) {
    this.places = places;
  }
  drawGap(_target: never, gap: number) {
    this.painted.push(`${gap}`);
  }
  drawLifted() {
    this.painted.push('lifted');
  }
  takesPointer() {
    return this.pointer;
  }
}

describe('the paint order of a pane’s series', () => {
  let price: FakePane;
  let stack: PaneStack;
  let painter: Painter;
  let made: Record<string, FakeSeries>;
  /** What's near the pointer: how far off each indicator's line is, and whether on a candle. */
  let lines: Map<string, number>;
  let candle: boolean;

  /** A series on a pane, the last as the library adds one. */
  const add = (name: string, pane = price): FakeSeries => {
    const series = new FakeSeries(name, pane);
    pane.list.push(series);
    made[name] = series;
    return series;
  };
  const unit = (id: string, z: number, ...names: string[]): StackUnit => ({
    id,
    z,
    series: names.map((name) => made[name] as unknown as Series),
  });
  const pane = (
    key: string | null,
    of: FakePane,
    units: StackUnit[],
    by: GapPainter | null = painter,
  ): StackPane => ({ key, pane: of as unknown as IPaneApi<Time>, units, painter: by });
  const names = (of = price) => of.list.map((series) => series.name);

  beforeEach(() => {
    price = new FakePane();
    painter = new Painter();
    made = {};
    lines = new Map();
    candle = false;
    stack = new PaneStack(
      {
        removeSeries: (series: FakeSeries) => {
          series.pane.list.splice(series.pane.list.indexOf(series), 1);
        },
      } as unknown as IChartApi,
      { lines: () => lines, candle: () => (candle ? 'bars' : null) },
    );
    for (const name of ['candles', 'anchor', 'ema', 'band-1', 'band-2']) add(name);
  });

  const order = () => [
    unit('bands', -30, 'band-1', 'band-2'),
    unit('ema', -20, 'ema'),
    unit('bars', 0, 'candles'),
  ];

  it('puts the series in their places, clear ones at the back and over each, the rest under all', () => {
    stack.sync([pane(null, price, order())]);
    expect(names()).toEqual([
      'anchor',
      'clear',
      'clear',
      'band-1',
      'band-2',
      'clear',
      'ema',
      'clear',
      'candles',
      'clear',
      'clear',
    ]);
    expect(painter.places).toEqual([-30, -20, 0]);
    // Each clear series asks for the drawings of its own gap, the front one for those lifted, the
    // first, the pointer's, for none.
    for (const series of price.list) {
      for (const primitive of series.primitives) {
        const [view, ...others] = primitive.paneViews();
        expect(others).toEqual([]);
        expect(view?.zOrder()).toBe('normal');
        view?.renderer().draw({});
      }
    }
    expect(painter.painted).toEqual(['0', '1', '2', '3', 'lifted']);
  });

  it('moves nothing that is in its place, and follows a new order', () => {
    stack.sync([pane(null, price, order())]);
    price.moves = 0;
    stack.sync([pane(null, price, order())]);
    expect(price.moves).toBe(0);
    stack.sync([
      pane(null, price, [
        unit('ema', -40, 'ema'),
        unit('bars', 0, 'candles'),
        unit('bands', 5, 'band-1', 'band-2'),
      ]),
    ]);
    expect(names().filter((name) => name !== 'clear')).toEqual([
      'anchor',
      'ema',
      'candles',
      'band-1',
      'band-2',
    ]);
    expect(names().filter((name) => name === 'clear')).toHaveLength(6);
  });

  it('drops the clear series an indicator leaves, and all of a pane that goes', () => {
    const own = new FakePane(1);
    add('rsi', own);
    stack.sync([pane(null, price, order()), pane('rsi', own, [unit('rsi', -50, 'rsi')])]);
    expect(names(own)).toEqual(['clear', 'clear', 'rsi', 'clear', 'clear']);
    // The two go: their plots first, as the indicator layer takes them away.
    own.list.splice(own.list.indexOf(made.rsi as FakeSeries), 1);
    price.list.splice(price.list.indexOf(made.ema as FakeSeries), 1);
    stack.sync([
      pane(
        null,
        price,
        order().filter(({ id }) => id !== 'ema'),
      ),
    ]);
    expect(names(own)).toEqual([]);
    expect(names()).toEqual([
      'anchor',
      'clear',
      'clear',
      'band-1',
      'band-2',
      'clear',
      'candles',
      'clear',
      'clear',
    ]);
  });

  it('follows an indicator to another pane', () => {
    const [first, second] = [new FakePane(1), new FakePane(2)];
    add('rsi', first);
    stack.sync([pane('rsi', first, [unit('rsi', -50, 'rsi')])]);
    expect(names(first)).toEqual(['clear', 'clear', 'rsi', 'clear', 'clear']);
    first.list.splice(first.list.indexOf(made.rsi as FakeSeries), 1);
    add('rsi', second);
    stack.sync([pane('rsi', second, [unit('rsi', -50, 'rsi')])]);
    expect(names(first)).toEqual([]);
    expect(names(second)).toEqual(['clear', 'clear', 'rsi', 'clear', 'clear']);
  });

  it('lifts the whole of an indicator of several lines under the pointer, and puts it back', () => {
    stack.sync([pane(null, price, order())]);
    const at = names();
    stack.hover(made['band-1'] as unknown as Series);
    expect(names().slice(-3)).toEqual(['clear', 'band-1', 'band-2']);
    expect(stack.debug()[0]?.lifted).toBe('bands');
    // On its other line, or again on the first: it stays there.
    price.moves = 0;
    stack.hover(made['band-2'] as unknown as Series);
    expect(price.moves).toBe(0);
    // The candles, and one of a single line, are the library's own to lift.
    stack.hover(made.candles as unknown as Series);
    expect(names()).toEqual(at);
    stack.hover(made.ema as unknown as Series);
    expect(names()).toEqual(at);
    stack.hover(made['band-1'] as unknown as Series);
    stack.hover(null);
    expect(names()).toEqual(at);
  });

  it('forgets a lifted indicator that goes', () => {
    stack.sync([pane(null, price, order())]);
    stack.hover(made['band-1'] as unknown as Series);
    for (const name of ['band-1', 'band-2']) {
      price.list.splice(price.list.indexOf(made[name] as FakeSeries), 1);
    }
    stack.sync([
      pane(
        null,
        price,
        order().filter(({ id }) => id !== 'bands'),
      ),
    ]);
    expect(stack.debug()[0]?.lifted).toBeNull();
    expect(names()).toEqual([
      'anchor',
      'clear',
      'clear',
      'ema',
      'clear',
      'candles',
      'clear',
      'clear',
    ]);
  });

  it('lifts the one selected over the stack, under the front and what the pointer is on', () => {
    stack.sync([pane(null, price, order())]);
    const at = names();
    stack.select('ema');
    expect(names()).toEqual([
      'anchor',
      'clear',
      'clear',
      'band-1',
      'band-2',
      'clear',
      'clear',
      'candles',
      'clear',
      'ema',
      'clear',
    ]);
    expect(stack.debug()[0]).toMatchObject({ selected: 'ema', lifted: null });
    // The pointer on another of several lines: over the front, and the selected one stays.
    stack.hover(made['band-1'] as unknown as Series);
    expect(names().slice(-4)).toEqual(['ema', 'clear', 'band-1', 'band-2']);
    stack.hover(null);
    // Several lines selected and under the pointer: lifted once, over the front.
    stack.select('bands');
    expect(names().slice(-3)).toEqual(['band-1', 'band-2', 'clear']);
    stack.hover(made['band-2'] as unknown as Series);
    expect(names().slice(-3)).toEqual(['clear', 'band-1', 'band-2']);
    stack.hover(null);
    // The candles too; then nothing, and all is as it was.
    stack.select('bars');
    expect(names().slice(-2)).toEqual(['candles', 'clear']);
    stack.select(null);
    expect(names()).toEqual(at);
  });

  it('keeps the one selected lifted as the chart’s units change, and nothing for one gone', () => {
    stack.sync([pane(null, price, order())]);
    stack.select('ema');
    price.moves = 0;
    stack.sync([pane(null, price, order())]);
    expect(price.moves).toBe(0);
    price.list.splice(price.list.indexOf(made.ema as FakeSeries), 1);
    stack.sync([
      pane(
        null,
        price,
        order().filter(({ id }) => id !== 'ema'),
      ),
    ]);
    expect(stack.debug()[0]?.selected).toBeNull();
    expect(names().slice(-3)).toEqual(['candles', 'clear', 'clear']);
  });

  it('puts one that comes back in its place, not lifted as it was when it went', () => {
    stack.sync([pane(null, price, order())]);
    const resting = names();
    stack.hover(made['band-1'] as unknown as Series);
    expect(names()).not.toEqual(resting);
    const without = order().filter(({ id }) => id !== 'bands');
    stack.sync([pane(null, price, without)]);
    stack.sync([pane(null, price, order())]);
    expect(names()).toEqual(resting);
  });

  it('says what the pointer is on: the candles or an indicator, by any of its lines', () => {
    stack.sync([pane(null, price, order())]);
    expect(stack.hovered()).toBeNull();
    for (const [name, id] of [
      ['candles', 'bars'],
      ['ema', 'ema'],
      ['band-2', 'bands'],
      ['band-1', 'bands'],
    ] as const) {
      stack.hover(made[name] as unknown as Series);
      expect(stack.hovered()).toBe(id);
    }
    // A clear series, as the front one is hovered while the pointer is a drawing's: none of them.
    stack.hover(price.list.at(-3) as unknown as Series);
    expect(stack.hovered()).toBeNull();
    // An indicator that goes while the pointer is on it.
    stack.hover(made.ema as unknown as Series);
    price.list.splice(price.list.indexOf(made.ema as FakeSeries), 1);
    stack.sync([
      pane(
        null,
        price,
        order().filter(({ id }) => id !== 'ema'),
      ),
    ]);
    expect(stack.hovered()).toBeNull();
  });

  it('takes the pointer for the front of the pane while it is on a drawing, and only there', () => {
    stack.sync([pane(null, price, order())]);
    const hits = () =>
      price.list.flatMap(({ primitives }) => primitives.map((item) => item.hitTest(5, 5)));
    const none = [null, null, null, null, null];
    const drawing = [...none, { externalId: 'drawing', zOrder: 'top' }];
    expect(hits()).toEqual([...none, null]);
    painter.pointer = true;
    expect(hits()).toEqual(drawing);
    // Over an indicator's line too.
    lines.set('ema', 0);
    expect(hits()).toEqual(drawing);
  });

  /** The indicator whose line the pointer's clear series names, which paints nothing. */
  const named = () => {
    const [hit, ...others] = price.list.flatMap(({ primitives }) =>
      primitives.map((item) => item.hitTest(5, 5)),
    );
    expect(others.every((other) => other === null)).toBe(true);
    return hit?.externalId ?? null;
  };

  it('names the nearest line, the one in front of two as near, unless a candle covers it (§4.52)', () => {
    add('front');
    const units = [...order(), unit('front', 9, 'front')];
    stack.sync([pane(null, price, units)]);
    expect(named()).toBeNull();
    lines = new Map([['bands', 1]]);
    expect(named()).toBe('bands');
    lines.set('ema', 1);
    expect(named()).toBe('ema');
    lines.set('bands', 0.5);
    expect(named()).toBe('bands');
    // A candle painted there covers those behind it, and none of those in front.
    candle = true;
    expect(named()).toBeNull();
    lines.set('front', 2);
    expect(named()).toBe('front');
    // The selected one is in front of the candles, and of the one in front of them.
    stack.select('ema');
    expect(named()).toBe('ema');
    lines.set('front', 1);
    expect(named()).toBe('ema');
    // The candles selected cover them all.
    stack.select('bars');
    expect(named()).toBeNull();
    candle = false;
    expect(named()).toBe('bands');
  });

  it('lifts the indicator whose line the pointer is on, of a single line too, until it’s left', () => {
    stack.sync([pane(null, price, order())]);
    const at = names();
    const clear = price.list[1] as unknown as Series;
    stack.hover(clear, 'ema');
    expect(stack.hovered()).toBe('ema');
    expect(names().slice(-2)).toEqual(['clear', 'ema']);
    // The same units again, as the chart gives them on each change: it stays.
    price.moves = 0;
    stack.sync([pane(null, price, order())]);
    expect([price.moves, stack.hovered()]).toEqual([0, 'ema']);
    // A drawing's name is none of theirs.
    stack.hover(clear, 'drawing');
    expect(stack.hovered()).toBeNull();
    expect(names()).toEqual(at);
  });
});
