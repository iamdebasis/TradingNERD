import { type ISeriesApi, PriceScaleMode, type SeriesType } from 'lightweight-charts';
import { describe, expect, it } from 'vitest';
import { fromLogUnits, logDigits, toLogUnits } from './logPrice';
import { readPriceAxis, setLogScale } from './priceAxis';
import { priceRangeShowing, scalePriceRange } from './priceZoom';

const HEIGHT = 600;

/**
 * A series on a price scale as Lightweight Charts 5.2.1 keeps one: the range in the scale's own
 * units, given back as prices rounded to the tick; the logarithms' offset worked out while it
 * auto-scales, else kept; and a mode merged before the old range is converted, so it isn't.
 */
class FakeScale {
  mode = PriceScaleMode.Normal;
  auto = true;
  digits = 4;
  private kept = { from: 0, to: 1 };
  private readonly low: number;
  private readonly high: number;
  private readonly tick: number;

  constructor(low: number, high: number, tick: number) {
    this.low = low;
    this.high = high;
    this.tick = tick;
  }

  private get log() {
    return this.mode === PriceScaleMode.Logarithmic;
  }

  /** The range in the scale's units, worked out from the bars while it auto-scales. */
  get range() {
    if (this.auto) {
      if (this.log) this.digits = logDigits(this.high - this.low);
      const units = (price: number) => (this.log ? toLogUnits(price, this.digits) : price);
      this.kept = { from: units(this.low), to: units(this.high) };
    }
    return this.kept;
  }

  private place(y: number) {
    const { from, to } = this.range;
    const bottom = 0.08 * HEIGHT;
    const inner = HEIGHT - bottom - 0.1 * HEIGHT - 1;
    return { from, to, bottom, inner, up: HEIGHT - 1 - y };
  }

  priceToCoordinate = (price: number) => {
    const { from, to, bottom, inner } = this.place(0);
    const units = this.log ? toLogUnits(price, this.digits) : price;
    return HEIGHT - 1 - (bottom + (inner * (units - from)) / (to - from));
  };

  coordinateToPrice = (y: number) => {
    const { from, to, bottom, inner, up } = this.place(y);
    const units = from + ((up - bottom) / inner) * (to - from);
    return this.log ? fromLogUnits(units, this.digits) : units;
  };

  priceScale = () => ({
    options: () => ({ mode: this.mode, autoScale: this.auto }),
    applyOptions: (options: { mode?: PriceScaleMode; autoScale?: boolean }) => {
      if (options.autoScale !== undefined) this.auto = options.autoScale;
      if (options.mode !== undefined) this.mode = options.mode;
    },
    setAutoScale: (on: boolean) => {
      this.auto = on;
    },
    getVisibleRange: () => {
      const { from, to } = this.range;
      if (!this.log) return { from, to };
      const shown = (units: number) =>
        Math.round(fromLogUnits(units, this.digits) / this.tick) * this.tick;
      return { from: shown(from), to: shown(to) };
    },
    setVisibleRange: (range: { from: number; to: number }) => {
      this.auto = false;
      this.kept = { ...range };
    },
  });

  series() {
    return this as unknown as ISeriesApi<SeriesType>;
  }
}

/** Bitcoin's months, ETHBTC's (a span below 1), and a coin priced far below 1. */
const MARKETS: [string, number, number, number][] = [
  ['BTC', 3_200, 126_000, 0.01],
  ['ETHBTC', 0.016, 0.148, 0.00001],
  ['PEPE', 0.0000009, 0.0000283, 0.0000000001],
];

const market = (low: number, high: number, tick: number, log: boolean) => {
  const scale = new FakeScale(low, high, tick);
  scale.mode = log ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal;
  return scale;
};

describe.each(MARKETS)('a price scale over %s', (_, low, high, tick) => {
  const middle = Math.sqrt(low * high);

  it.each([true, false])('is read without a change, logarithmic %s', (log) => {
    for (const auto of [true, false]) {
      const scale = market(low, high, tick, log);
      const before = { ...scale.range };
      scale.auto = auto;
      const axis = readPriceAxis(scale.series(), HEIGHT);
      expect(scale.auto).toBe(auto);
      expect(scale.range.from).toBeCloseTo(before.from, 9);
      expect(scale.range.to).toBeCloseTo(before.to, 9);
      expect(axis?.range.from).toBeCloseTo(before.from, 9);
      expect(axis?.range.to).toBeCloseTo(before.to, 9);
      expect(axis?.toUnits(middle)).toBeCloseTo(log ? toLogUnits(middle, scale.digits) : middle);
      expect((axis?.toPrice(axis.toUnits(middle)) ?? 0) / middle).toBeCloseTo(1, 9);
    }
  });

  it.each([true, false])('keeps the price under the pointer, logarithmic %s', (log) => {
    const scale = market(low, high, tick, log);
    const y = 143.5;
    const price = scale.coordinateToPrice(y);
    for (let i = 0; i < 200; i++) {
      const axis = readPriceAxis(scale.series(), HEIGHT);
      if (!axis) throw new Error('no axis');
      axis.setRange(scalePriceRange(axis.range, i % 3 ? 1.05 : 0.93, axis.toUnits(price)));
    }
    expect(scale.auto).toBe(false);
    expect(scale.priceToCoordinate(price)).toBeCloseTo(y, 6);
  });

  it.each([true, false])('fills the pane with an area’s prices, logarithmic %s', (log) => {
    const scale = market(low, high, tick, log);
    const axis = readPriceAxis(scale.series(), HEIGHT);
    if (!axis) throw new Error('no axis');
    const [from, to] = [scale.coordinateToPrice(400), scale.coordinateToPrice(250)];
    const top = scale.priceToCoordinate(axis.toPrice(axis.range.to));
    const bottom = scale.priceToCoordinate(axis.toPrice(axis.range.from));
    const units = [axis.toUnits(from), axis.toUnits(to)] as const;
    axis.setRange(priceRangeShowing(units[0], units[1], HEIGHT, top, bottom));
    expect(scale.priceToCoordinate(to)).toBeCloseTo(0, 6);
    expect(scale.priceToCoordinate(from)).toBeCloseTo(HEIGHT - 1, 6);
  });

  it('keeps the prices at its ends when it is switched with auto-scale off', () => {
    const scale = market(low, high, tick, false);
    const [from, to] = [low * 1.1, high * 0.7];
    scale.priceScale().setVisibleRange({ from, to });
    for (const log of [true, false, true]) {
      setLogScale(scale.series(), HEIGHT, log);
      expect(scale.mode).toBe(log ? PriceScaleMode.Logarithmic : PriceScaleMode.Normal);
      expect(scale.auto).toBe(false);
      const price = (units: number) => (log ? fromLogUnits(units, scale.digits) : units);
      expect(price(scale.range.from) / from).toBeCloseTo(1, 8);
      expect(price(scale.range.to) / to).toBeCloseTo(1, 8);
    }
  });

  it('goes on fitting the bars when it is switched with auto-scale on', () => {
    const scale = market(low, high, tick, false);
    setLogScale(scale.series(), HEIGHT, true);
    expect(scale.auto).toBe(true);
    expect(scale.priceToCoordinate(high)).toBeCloseTo(0.1 * HEIGHT, 6);
    expect(scale.priceToCoordinate(low)).toBeCloseTo(HEIGHT - 1 - 0.08 * HEIGHT, 6);
  });
});

it('has nothing to read on a scale that shows nothing', () => {
  const scale = market(1, 2, 0.01, true);
  const empty = { ...scale.priceScale(), getVisibleRange: () => null };
  const series = { ...scale, priceScale: () => empty } as unknown as ISeriesApi<SeriesType>;
  expect(readPriceAxis(series, HEIGHT)).toBeNull();
});
