import { type Drawing, newDrawing, type PositionTool } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import { inputText, withEntry, withLevel, withSetting, withTicks } from './positionInput';

/** Entry 100, target 110, stop 95; a short one's the other way round (target 95, stop 110). */
const make = (tool: PositionTool = 'long-position'): Drawing => {
  const [target, stop] = tool === 'long-position' ? [110, 95] : [95, 110];
  return newDrawing('p', tool, [
    { time: 60, price: 100 },
    { time: 600, price: 100 },
    { time: 60, price: target },
    { time: 60, price: stop },
  ]);
};
const prices = { tick: 0.01, decimals: 2 };
const priced = (drawing: Drawing | null) => drawing?.points.map((point) => point.price) ?? null;

describe('a position’s numbers as its Inputs write them', () => {
  it('have their own decimals, two at least for the risk and one for the leverage', () => {
    expect([inputText(1000), inputText(0.001), inputText(1e15)]).toEqual([
      '1000',
      '0.001',
      '1000000000000000',
    ]);
    expect([inputText(25, 2), inputText(0.125, 2), inputText(10_000, 1)]).toEqual([
      '25.00',
      '0.125',
      '10000.0',
    ]);
  });
});

describe('a number typed in a position’s Inputs', () => {
  it('is the account’s when it can be one', () => {
    const drawing = make();
    expect(withSetting(drawing, 'accountSize', 5000)?.style.position.accountSize).toBe(5000);
    expect(withSetting(drawing, 'risk', 0)?.style.position.risk).toBe(0);
    for (const key of ['accountSize', 'lotSize', 'leverage'] as const) {
      expect(withSetting(drawing, key, 0), key).toBeNull();
      expect(withSetting(drawing, key, -1), key).toBeNull();
      expect(withSetting(drawing, key, 1e16), key).toBeNull();
    }
    expect(withSetting(drawing, 'risk', -1)).toBeNull();
    expect(withSetting(drawing, 'risk', Number.NaN)).toBeNull();
  });

  it('is the entry’s, its levels with it, any price above 0', () => {
    expect(priced(withEntry(make(), 200, prices))).toEqual([200, 200, 210, 195]);
    expect(priced(withEntry(make('short-position'), 200, prices))).toEqual([200, 200, 195, 210]);
    expect(priced(withEntry(make(), 2, prices))).toEqual([2, 2, 12, 0.01]);
    expect(withEntry(make(), 0, prices)).toBeNull();
    expect(withEntry(make(), Number.NaN, prices)).toBeNull();
  });

  it('is a level’s price only on its own side of the entry', () => {
    expect(priced(withLevel(make(), 'target', 120.004, prices))).toEqual([100, 100, 120, 95]);
    expect(priced(withLevel(make(), 'stop', 99.99, prices))).toEqual([100, 100, 110, 99.99]);
    expect(withLevel(make(), 'target', 100, prices)).toBeNull();
    // Nearer the entry than half a tick.
    expect(withLevel(make(), 'target', 100.004, prices)).toBeNull();
    expect(withLevel(make(), 'stop', 100.5, prices)).toBeNull();
    expect(withLevel(make(), 'stop', 0, prices)).toBeNull();
    const short = make('short-position');
    expect(priced(withLevel(short, 'target', 80, prices))).toEqual([100, 100, 80, 110]);
    expect(withLevel(short, 'target', 120, prices)).toBeNull();
    expect(priced(withLevel(short, 'stop', 120, prices))).toEqual([100, 100, 95, 120]);
  });

  it('is a level’s ticks from the entry, whole ones and 1 or more', () => {
    expect(priced(withTicks(make(), 'target', 1500, prices))).toEqual([100, 100, 115, 95]);
    expect(priced(withTicks(make(), 'stop', 1, prices))).toEqual([100, 100, 110, 99.99]);
    expect(priced(withTicks(make('short-position'), 'stop', 100, prices))).toEqual([
      100, 100, 95, 101,
    ]);
    for (const ticks of [0, -5, 1.5, Number.NaN]) {
      expect(withTicks(make(), 'target', ticks, prices), String(ticks)).toBeNull();
    }
    // A stop that far would be at 0.
    expect(withTicks(make(), 'stop', 10_000, prices)).toBeNull();
    expect(withTicks(make(), 'target', 10, { tick: 0, decimals: 2 })).toBeNull();
  });
});
