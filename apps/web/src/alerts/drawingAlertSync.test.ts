import {
  type Drawing,
  type DrawingLevel,
  type DrawingPoint,
  type DrawingsRemoved,
  type ExchangeRates,
  newDrawing,
  reversedPosition,
  type SymbolDrawings,
} from '@tradingnerd/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DrawingStore } from '../drawings/drawingStore';
import {
  type AlertDef,
  type AlertTool,
  type DrawingCondition,
  drawingConditionOf,
  drawingMessage,
} from './alertModel';
import { AlertStore, type NewAlert } from './alertStore';
import { DrawingAlertSync } from './drawingAlertSync';

/**
 * The alerts on drawings kept in step with their drawings (D6b): "Adjust the box, and the alert
 * follows" (TradingView's blog, 21 August 2026); "Alerts set on the drawings will be removed too"
 * (Help Center, How can I remove all drawings & indicators from the chart?).
 */

let stored: Map<string, string>;
beforeEach(() => {
  stored = new Map();
  vi.stubGlobal('window', {
    localStorage: {
      getItem: (key: string) => stored.get(key) ?? null,
      setItem: (key: string, value: string) => stored.set(key, value),
      removeItem: (key: string) => stored.delete(key),
    },
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

const T = 1_700_000_000;
const pts = (a: number, b: number): DrawingPoint[] => [
  { time: T, price: a },
  { time: T + 3_600, price: b },
];

/** The gateway's drawings, by hand. */
class FakeGateway {
  held = new Map<string, Drawing[]>();
  load = async (symbol: string): Promise<SymbolDrawings> => ({
    symbol,
    drawings: this.held.get(symbol) ?? [],
  });
  save = async (value: SymbolDrawings): Promise<SymbolDrawings> => {
    this.held.set(value.symbol, value.drawings.slice());
    return value;
  };
  removeOn = async (symbol: string, ids: readonly string[] | null): Promise<DrawingsRemoved> => {
    const held = this.held.get(symbol) ?? [];
    const kept = ids ? held.filter((d) => !ids.includes(d.id)) : [];
    this.held.set(symbol, kept);
    return { symbol, removed: held.length - kept.length };
  };
}

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

const on = (symbol: string, drawing: Drawing, created: number): NewAlert & { created: number } => ({
  name: '',
  symbol,
  interval: '1D',
  script: null,
  condition: {
    kind: 'drawing',
    drawing: drawing.id,
    tool: drawing.tool as AlertTool,
    operator: 'crossing',
    points: drawing.points.map((p) => ({ ...p })),
  },
  trigger: 'once',
  message: '',
  popup: true,
  sound: false,
  created,
});

/** A drawing store and an alert store kept in step, on BINANCE:BTCUSDT with two lines. */
async function setup() {
  const gateway = new FakeGateway();
  const line = newDrawing('line-1', 'trend-line', pts(100, 110), null);
  const other = newDrawing('line-2', 'horizontal-line', [{ time: T, price: 90 }], null);
  gateway.held.set('BINANCE:BTCUSDT', [line, other]);
  gateway.held.set('BINANCE:ETHUSDT', [newDrawing('eth-1', 'rectangle', pts(1, 2), null)]);
  const drawings = new DrawingStore(gateway);
  const alerts = new AlertStore(false);
  const make = (symbol: string, drawing: Drawing, created: number) => {
    const { created: at, ...alert } = on(symbol, drawing, created);
    return alerts.create(alert, at);
  };
  const first = make('BINANCE:BTCUSDT', line, 1);
  const second = make('BINANCE:BTCUSDT', other, 2);
  const third = make('BINANCE:BTCUSDT', line, 3);
  const eth = make('BINANCE:ETHUSDT', gateway.held.get('BINANCE:ETHUSDT')?.[0] as Drawing, 4);
  const sync = new DrawingAlertSync(alerts);
  drawings.onKept(sync.kept);
  drawings.onRemovedOn(sync.removedOn);
  drawings.setSymbol('BINANCE:BTCUSDT');
  await settle();
  const list = () => alerts.get().alerts;
  const ids = () => list().map((a) => a.id);
  const points = (alert: AlertDef) =>
    (list().find((a) => a.id === alert.id)?.condition as DrawingCondition | undefined)?.points;
  return { gateway, drawings, alerts, first, second, third, eth, list, ids, points };
}

describe('the alerts on drawings, kept in step with them', () => {
  it('follow their drawing when it’s moved, and stay as they are when it’s renamed', async () => {
    const { drawings, first, second, third, list, points } = await setup();
    drawings.update('line-1', (d) => ({ ...d, points: pts(120, 130) }));
    expect(points(first)).toEqual(pts(120, 130));
    expect(points(third)).toEqual(pts(120, 130));
    expect(points(second)).toEqual([{ time: T, price: 90 }]);
    // Their words name its tool, whatever it's called itself.
    const before = list();
    drawings.rename('line-1', 'Neckline');
    expect(list()).toBe(before);
    // Only what they run on changes: their status, names and messages stay.
    expect(list().map((a) => a.status)).toEqual(['active', 'active', 'active', 'active']);
  });

  it('go with their drawing, and come back with it on undo, in their place; redo takes them again', async () => {
    const { drawings, ids, first, second, third, eth } = await setup();
    drawings.remove(['line-1']);
    expect(ids()).toEqual([second.id, eth.id]);
    drawings.undo();
    expect(ids()).toEqual([first.id, second.id, third.id, eth.id]);
    drawings.redo();
    expect(ids()).toEqual([second.id, eth.id]);
  });

  it('come back on undo on the shape their drawing has then', async () => {
    const { drawings, first, points } = await setup();
    drawings.update('line-1', (d) => ({ ...d, points: pts(120, 130) }));
    drawings.remove(['line-1']);
    drawings.undo();
    expect(points(first)).toEqual(pts(120, 130));
    drawings.undo();
    expect(points(first)).toEqual(pts(100, 110));
  });

  it('are gone for good once the chart shows another symbol', async () => {
    const { drawings, ids, second, eth } = await setup();
    drawings.remove(['line-1']);
    drawings.setSymbol('BINANCE:ETHUSDT');
    await settle();
    drawings.setSymbol('BINANCE:BTCUSDT');
    await settle();
    expect(ids()).toEqual([second.id, eth.id]);
  });

  it('stay when their drawing isn’t there as its symbol loads: a load never removes them', async () => {
    const gateway = new FakeGateway();
    const alerts = new AlertStore(false);
    const line = newDrawing('line-1', 'trend-line', pts(100, 110), null);
    const { created, ...alert } = on('BINANCE:BTCUSDT', line, 1);
    alerts.create(alert, created);
    const drawings = new DrawingStore(gateway);
    const sync = new DrawingAlertSync(alerts);
    drawings.onKept(sync.kept);
    drawings.setSymbol('BINANCE:BTCUSDT');
    await settle();
    expect(alerts.get().alerts).toHaveLength(1);
    // Nor does an edit of the others: its drawing wasn't there the last time they were kept.
    drawings.addDrawing(newDrawing('line-9', 'ray', pts(1, 2), null));
    expect(alerts.get().alerts).toHaveLength(1);
  });

  it('stay when their drawing is gone from a load of the same symbol again (another tab’s edit)', async () => {
    const { gateway, drawings, ids, first, second, third, eth } = await setup();
    gateway.held.set('BINANCE:BTCUSDT', gateway.held.get('BINANCE:BTCUSDT')?.slice(1) ?? []);
    await drawings.load();
    expect(drawings.get().drawings.map((d) => d.id)).toEqual(['line-2']);
    expect(ids()).toEqual([first.id, second.id, third.id, eth.id]);
  });

  it('go for good with drawings removed from another symbol, named or every one', async () => {
    const { drawings, ids, first, second, third } = await setup();
    await drawings.removeOn('BINANCE:ETHUSDT', ['eth-1']);
    expect(ids()).toEqual([first.id, second.id, third.id]);
    await drawings.removeOn('BINANCE:BTCUSDT', null);
    // The chart's own symbol: an edit, which undo can bring back.
    expect(ids()).toEqual([]);
    drawings.undo();
    expect(ids()).toEqual([first.id, second.id, third.id]);
  });

  it('leave another symbol’s alerts be, even on a drawing of the same id', async () => {
    const { drawings, alerts, list } = await setup();
    const twin = newDrawing('line-1', 'trend-line', pts(5, 6), null);
    const { created, ...alert } = on('BINANCE:ETHUSDT', twin, 5);
    const made = alerts.create(alert, created);
    drawings.update('line-1', (d) => ({ ...d, points: pts(120, 130) }));
    drawings.remove(['line-1']);
    const kept = list().find((a) => a.id === made.id);
    expect(kept?.condition).toMatchObject({ points: pts(5, 6) });
  });

  it('keep the alerts of a symbol’s other drawings when named ones are removed from it', async () => {
    const { gateway, drawings, alerts, ids, first, second, third, eth } = await setup();
    const box = newDrawing('eth-2', 'rectangle', pts(3, 4), null);
    gateway.held.set('BINANCE:ETHUSDT', [...(gateway.held.get('BINANCE:ETHUSDT') ?? []), box]);
    const { created, ...alert } = on('BINANCE:ETHUSDT', box, 5);
    const other = alerts.create(alert, created);
    await drawings.removeOn('BINANCE:ETHUSDT', ['eth-1']);
    expect(ids()).toEqual([first.id, second.id, third.id, other.id]);
    expect(ids()).not.toContain(eth.id);
    // Every one of its drawings: its alerts go, the chart's own stay.
    await drawings.removeOn('BINANCE:ETHUSDT', null);
    expect(ids()).toEqual([first.id, second.id, third.id]);
  });

  describe('on a Fib retracement (D7b)', () => {
    const HALF = 3;
    /** Its alert on 0.5, its message its own, and what the drawing's edits make of it. */
    async function fib(message?: string) {
      const { drawings, alerts, list } = await setup();
      const drawing = newDrawing('fib-1', 'fib-retracement', pts(100, 200), null);
      drawings.addDrawing(drawing);
      const condition = drawingConditionOf(drawing, 'crossing') as DrawingCondition;
      expect(condition.fib?.levels).toEqual([{ row: HALF, coeff: 0.5, text: '' }]);
      const { created, ...alert } = on('BINANCE:BTCUSDT', drawing, 9);
      const own = drawingMessage('BINANCE:BTCUSDT', '1D', condition);
      const made = alerts.create({ ...alert, condition, message: message ?? own }, created);
      const now = () => list().find((a) => a.id === made.id) as AlertDef;
      const change = (edit: (level: DrawingLevel) => DrawingLevel) =>
        drawings.update('fib-1', (d) => ({
          ...d,
          style: {
            ...d.style,
            levels: d.style.levels.map((level, row) => (row === HALF ? edit(level) : level)),
          },
        }));
      return { drawings, now, change };
    }

    it('follow their level’s coefficient, text and Reverse, their own message with them', async () => {
      const { drawings, now, change } = await fib();
      change((level) => ({ ...level, coeff: 0.55 }));
      expect(now().condition).toMatchObject({
        fib: { levels: [{ row: HALF, coeff: 0.55, text: '' }], reverse: false },
      });
      expect(now().message).toBe('BTCUSDT, 1D Crossing Fib retracement level 0.55');
      change((level) => ({ ...level, text: 'Strong resistance' }));
      expect(now().message).toBe('Strong resistance');
      drawings.update('fib-1', (d) => ({
        ...d,
        style: { ...d.style, fib: { ...d.style.fib, reverse: true } },
      }));
      expect(now().condition).toMatchObject({ fib: { reverse: true } });
      drawings.update('fib-1', (d) => ({ ...d, points: pts(100, 300) }));
      expect(now().condition).toMatchObject({ points: pts(100, 300) });
      expect(now().message).toBe('Strong resistance');
    });

    it('keep a message typed, and go on when their level is hidden, or every one is', async () => {
      const { drawings, now, change } = await fib('Look at {{ticker}}');
      const before = now();
      change((level) => ({ ...level, visible: false }));
      expect(now()).toBe(before);
      drawings.update('fib-1', (d) => ({
        ...d,
        style: { ...d.style, levels: d.style.levels.map((l) => ({ ...l, visible: false })) },
      }));
      expect(now()).toBe(before);
      change((level) => ({ ...level, coeff: 0.4 }));
      expect(now().message).toBe('Look at {{ticker}}');
      expect(now().condition).toMatchObject({ fib: { levels: [{ coeff: 0.4 }] } });
    });
  });

  describe('on a Long or Short position (D9a)', () => {
    const symbol = { tick: 0.01, currency: 'USD', shares: false };
    const box = (entry: number, target: number, stop: number) => [
      { time: T, price: entry },
      { time: T + 9 * 86_400, price: entry },
      { time: T, price: target },
      { time: T, price: stop },
    ];
    /** Its alert, its message its own, with currencies' rates that can come in. */
    async function position(currency: string | null = null) {
      const { drawings, alerts, list } = await setup();
      let rates: ExchangeRates | null = null;
      const sync = new DrawingAlertSync(
        alerts,
        () => false,
        () => rates,
      );
      drawings.onKept(sync.kept);
      const drawing = newDrawing('pos-1', 'long-position', box(100, 110, 95), null);
      drawing.style.position = { ...drawing.style.position, currency };
      drawings.addDrawing(drawing);
      const condition = drawingConditionOf(drawing, 'hits', undefined, false, {
        symbol,
        rates,
      }) as DrawingCondition;
      const { created, ...alert } = on('BINANCE:BTCUSDT', drawing, 9);
      const message = drawingMessage('BINANCE:BTCUSDT', '1D', condition);
      const made = alerts.create({ ...alert, condition, message }, created);
      const now = () => list().find((a) => a.id === made.id) as AlertDef;
      const kept = () => (now().condition as DrawingCondition).position;
      const rate = (next: ExchangeRates) => {
        rates = next;
        sync.ratesChanged();
      };
      return { drawings, alerts, now, kept, rate };
    }
    const own = (word: string, qty: string) =>
      `BTCUSDT, 1D ${word} position, price hits {{position.level}} at {{order.price}}. Qty: ${qty}. PnL: {{PnL}}.`;

    it('follow its levels and its account, their own message with them', async () => {
      const { drawings, alerts, now, kept } = await position();
      expect(now().message).toBe(own('long', '50'));
      alerts.fire(now(), 'En', 1, true);
      expect(kept()?.entered).toBe(true);
      // Its colors and its box's text size aren't the alert's.
      const before = now();
      drawings.update('pos-1', (d) => ({
        ...d,
        style: { ...d.style, position: { ...d.style.position, compact: true } },
      }));
      expect(now()).toBe(before);
      // Its account: another Qty, the same trade.
      drawings.update('pos-1', (d) => ({
        ...d,
        style: { ...d.style, position: { ...d.style.position, accountSize: 2000 } },
      }));
      expect(kept()).toMatchObject({ qty: '100', entered: true, account: { accountSize: 2000 } });
      expect(now().message).toBe(own('long', '100'));
      // Its stop: it starts again, its entry looked for again.
      drawings.update('pos-1', (d) => ({ ...d, points: box(100, 110, 90) }));
      expect(now().condition).toMatchObject({ points: box(100, 110, 90) });
      expect(kept()?.qty).toBe('50');
      expect(kept()?.entered).toBeUndefined();
    });

    it('goes on as the other tool’s when the drawing is reversed', async () => {
      const { drawings, alerts, now, kept } = await position();
      alerts.fire(now(), 'En', 1, true);
      drawings.update('pos-1', reversedPosition);
      expect(now().status).toBe('active');
      expect(now().condition).toMatchObject({ tool: 'short-position', operator: 'hits' });
      expect(kept()?.entered).toBeUndefined();
      expect(now().message).toBe(own('short', kept()?.qty ?? ''));
    });

    it('has its Qty once its currency’s rate comes in, in its message too', async () => {
      const { now, kept, rate } = await position('EUR');
      expect(now().message).toBe(own('long', '—'));
      rate({ time: 0, perDollar: { USD: 1, JPY: 150 } });
      expect(kept()?.qty).toBe('—');
      rate({ time: 1, perDollar: { USD: 1, EUR: 0.8 } });
      expect(kept()?.qty).toBe('62.5');
      expect(now().message).toBe(own('long', '62.5'));
      // A later rate leaves it as it was made.
      const before = now();
      rate({ time: 2, perDollar: { USD: 1, EUR: 0.9 } });
      expect(now()).toBe(before);
    });
  });

  it('follow a Fib tool’s levels as the price scale turns logarithmic and back (D7f)', async () => {
    const { drawings, alerts, list } = await setup();
    let log = false;
    const sync = new DrawingAlertSync(alerts, () => log);
    const stop = drawings.onKept(sync.kept);
    const add = (id: string, logScale: boolean) => {
      const drawing = newDrawing(id, 'fib-retracement', pts(100, 200), null);
      drawing.style.fib.logScale = logScale;
      drawings.addDrawing(drawing);
      const { created, ...alert } = on('BINANCE:BTCUSDT', drawing, 9);
      const condition = drawingConditionOf(drawing, 'crossing') as DrawingCondition;
      return alerts.create({ ...alert, condition }, created).id;
    };
    const based = add('fib-log', true);
    const plain = add('fib-even', false);
    const find = (id: string) => list().find((alert) => alert.id === id) as AlertDef;
    const basis = (id: string) => (find(id).condition as DrawingCondition).fib?.log;
    const before = find(plain);
    log = true;
    sync.scaleChanged();
    expect([basis(based), basis(plain)]).toEqual([true, undefined]);
    // One whose levels stay even in price isn't touched, so it runs on.
    expect(find(plain)).toBe(before);
    // The option itself, turned off and on again on the logarithmic scale.
    const option = (logScale: boolean) =>
      drawings.update('fib-log', (d) => ({
        ...d,
        style: { ...d.style, fib: { ...d.style.fib, logScale } },
      }));
    option(false);
    expect(basis(based)).toBeUndefined();
    option(true);
    expect(basis(based)).toBe(true);
    log = false;
    sync.scaleChanged();
    expect(basis(based)).toBeUndefined();
    expect(list()).toHaveLength(6);
    stop();
  });

  it('follow an Anchored VWAP’s anchor and its Source, and nothing else of it (D9c)', async () => {
    const { gateway, drawings, alerts, list } = await setup();
    const vwap = newDrawing('vwap-1', 'anchored-vwap', [{ time: T, price: 90 }], null);
    gateway.held.set('BINANCE:SOLUSDT', [vwap]);
    drawings.setSymbol('BINANCE:SOLUSDT');
    await settle();
    const condition = drawingConditionOf(vwap, 'crossing_up') as DrawingCondition;
    const { created: _, ...alert } = on('BINANCE:SOLUSDT', vwap, 9);
    const { id } = alerts.create({ ...alert, condition }, 9);
    const now = () => list().find((item) => item.id === id)?.condition as DrawingCondition;
    const edit = (change: (next: Drawing) => void) =>
      drawings.update('vwap-1', (drawing) => {
        const next = structuredClone(drawing);
        change(next);
        return next;
      });
    const before = now();
    edit(({ style }) => {
      style.color = '#FFFFFF';
      if (style.vwap) style.vwap.mode = 'percent';
    });
    expect(now()).toBe(before);
    edit(({ style }) => {
      if (style.vwap) style.vwap.source = 'close';
    });
    expect(now()).toEqual({ ...condition, source: 'close' });
    edit((next) => {
      next.points = [{ time: T + 7_200, price: 91 }];
    });
    expect(now().points).toEqual([{ time: T + 7_200, price: 91 }]);
    expect(now().source).toBe('close');
  });

  it('let go of an alert whose drawing can no longer take it', async () => {
    const { drawings, ids, second, eth } = await setup();
    drawings.update('line-1', (d) => ({ ...d, points: [{ time: T, price: 1 }] }));
    expect(ids()).toEqual([second.id, eth.id]);
  });
});
