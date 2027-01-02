import { type Bar, DEFAULT_PROFILE, type ProfileSettings } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import type { ProfileBars } from './profileFeed';
import { ProfileRuns, type ProfileStretch } from './profileRuns';

/** The profiles as last worked out: each again only when its rows could be others (D9c). */

const bar = (time: number, price: number, volume: number): Bar => ({
  time,
  open: price,
  high: price + 1,
  low: price - 1,
  close: price + 0.5,
  volume,
});
/** Three of the chart's bars, 60 s each, and six shorter ones, 30 s each. */
const OWN = [bar(0, 100, 20), bar(60, 110, 20), bar(120, 120, 60)];
const SHORT = [0, 30, 60, 90, 120, 150].map((time, i) =>
  bar(time, [99, 101, 109, 111, 119, 121][i] as number, i < 4 ? 10 : 30),
);

const feedOf = (bars: readonly Bar[] | null, version = 1, history = 1): ProfileBars => ({
  bars,
  version,
  history,
});
const settings = (change: Partial<ProfileSettings> = {}): ProfileSettings => ({
  ...structuredClone(DEFAULT_PROFILE),
  ...change,
});
const stretch = (change: Partial<ProfileStretch> = {}): ProfileStretch => ({
  id: 'p',
  own: OWN,
  feed: feedOf(SHORT),
  chart: 1,
  settings: settings(),
  tick: 0.01,
  ...change,
});

describe('a profile as last worked out', () => {
  it('is kept while only its look changes, and worked out again for other rows or bars', () => {
    const runs = new ProfileRuns();
    const first = runs.profile(stretch());
    const look = settings({ up: '#FFFFFF', width: 50, values: true, volume: 'delta' });
    expect(runs.profile(stretch({ settings: look }))).toBe(first);
    const others = [
      { settings: settings({ rowSize: 10 }) },
      { settings: settings({ layout: 'ticks', rowSize: 100 }) },
      { settings: settings({ valueArea: 50 }) },
      { tick: 0.1 },
      { feed: feedOf(SHORT, 2) },
      { chart: 2 },
      { own: OWN.slice(1) },
    ];
    for (const change of others) {
      const before = runs.profile(stretch());
      expect(runs.profile(stretch(change)), JSON.stringify(change).slice(0, 60)).not.toBe(before);
    }
  });

  it('is worked out from the chart’s own bars again as the last of them trades', () => {
    const runs = new ProfileRuns();
    const own = feedOf(null);
    const first = runs.profile(stretch({ feed: own }));
    expect(runs.profile(stretch({ feed: own }))).toBe(first);
    const traded = [...OWN.slice(0, 2), { ...(OWN[2] as Bar), volume: 90 }];
    const next = runs.profile(stretch({ own: traded, feed: own }));
    const whole = (profile: typeof next) =>
      [...(profile?.up ?? []), ...(profile?.down ?? [])].reduce((sum, value) => sum + value, 0);
    expect(whole(first)).toBeCloseTo(100, 9);
    expect(whole(next)).toBeCloseTo(130, 9);
    // With shorter bars its feed says so: the chart's last bar isn't looked at.
    const short = runs.profile(stretch());
    expect(runs.profile(stretch({ own: traded }))).toBe(short);
  });

  it('is each drawing’s own, and goes with it', () => {
    const runs = new ProfileRuns();
    const a = runs.profile(stretch({ id: 'a' }));
    const b = runs.profile(stretch({ id: 'b' }));
    runs.keep(new Set(['b']));
    expect(runs.profile(stretch({ id: 'b' }))).toBe(b);
    expect(runs.profile(stretch({ id: 'a' }))).not.toBe(a);
  });
});

describe('a profile’s developing lines', () => {
  it('have a value for each of the chart’s bars, the last one’s the whole profile’s', () => {
    const runs = new ProfileRuns();
    const lines = runs.developing(stretch());
    expect(lines?.poc).toHaveLength(3);
    // Up to the first bar: its two shorter ones, at 99 and 101. Then those at 109 and 111 too.
    expect(lines?.poc[0]).toBeGreaterThan(97.9);
    expect(lines?.poc[0]).toBeLessThan(102.1);
    expect(lines?.poc[1]).toBeLessThan(112.1);
    expect(lines?.poc[2]).toBeGreaterThan(117.9);
    for (const i of [0, 1, 2]) {
      expect(lines?.high[i]).toBeGreaterThanOrEqual(lines?.poc[i] as number);
      expect(lines?.low[i]).toBeLessThanOrEqual(lines?.poc[i] as number);
    }
  });

  it('work out their last value alone as the last bar trades', () => {
    const runs = new ProfileRuns();
    let read = 0;
    const watched = SHORT.map((item, i) =>
      i > 0
        ? item
        : new Proxy(item, {
            get: (target, key, receiver) => {
              if (key === 'high') read++;
              return Reflect.get(target, key, receiver);
            },
          }),
    );
    runs.developing(stretch({ feed: feedOf(watched) }));
    const before = read;
    runs.profile(stretch({ feed: feedOf(watched, 2) }));
    const once = read - before;
    runs.developing(stretch({ feed: feedOf(watched, 3) }));
    // The whole profile again, and no other bar's.
    expect(read - before - once).toBe(once);
    // An older bar corrected: every one.
    runs.developing(stretch({ feed: feedOf(watched, 4, 2) }));
    expect(read - before - 2 * once).toBeGreaterThan(once);
  });

  it('are none without a profile', () => {
    const quiet = OWN.map((item) => ({ ...item, volume: 0 }));
    const runs = new ProfileRuns();
    expect(runs.developing(stretch({ own: quiet, feed: feedOf(null) }))).toBeNull();
  });
});
