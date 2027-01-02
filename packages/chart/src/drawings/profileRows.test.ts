import { DEFAULT_PROFILE, type Profile, type ProfileSettings } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import { type ProfileLayout, profileParts } from './profileRows';

/** Five rows of 20 from 100 up, their value area the middle three, its box up to 190. */
const PROFILE: Profile = {
  low: 100,
  high: 190,
  start: 100,
  size: 20,
  count: 5,
  up: Float64Array.of(10, 30, 60, 0, 5),
  down: Float64Array.of(10, 20, 40, 50, 0),
  poc: 2,
  area: [1, 3],
};

const settings = (change: Partial<ProfileSettings> = {}): ProfileSettings => ({
  ...structuredClone(DEFAULT_PROFILE),
  ...change,
});

/** Bars 10 px apart at 5, 15 …, a price a px up from 400; the box from bar 10 to bar 29. */
const parts = (change: Partial<ProfileLayout> = {}, set: Partial<ProfileSettings> = {}) => {
  const made = profileParts({
    profile: PROFILE,
    developing: null,
    settings: settings(set),
    anchored: false,
    ends: [105, 295],
    points: [105, 295],
    spacing: 10,
    size: { width: 800, height: 500 },
    view: [0, 80],
    xOf: (bar) => bar * 10 + 5,
    yOf: (price) => 400 - price,
    ringBars: () => [],
    ...change,
  });
  if (!made) throw new Error('not laid out');
  return made;
};

describe('a Fixed range profile on its pane', () => {
  it('has a box half a bar past its first and last bars, from its lowest price to its highest', () => {
    const { box, boxColor } = parts();
    expect(box).toEqual({ left: 100, right: 300, top: 210, bottom: 300 });
    expect(boxColor).toBe('#26C6DA0D');
  });

  it('has rows from its left, the longest 30% of its box, each its up part then its down', () => {
    const { pieces, rows } = parts();
    // The fullest row, 100: 60 px. Up 60 of it, then down.
    expect(pieces.filter(({ top }) => top === 240)).toEqual([
      { left: 100, right: 136, top: 240, bottom: 260, color: '#26C6DABF' },
      { left: 136, right: 160, top: 240, bottom: 260, color: '#EC407ABF' },
    ]);
    // The lowest row's outside the value area; the fourth has no up part, the highest no down.
    expect(pieces.slice(0, 2).map(({ color, right }) => [color, right])).toEqual([
      ['#26C6DA80', 106],
      ['#EC407A80', 112],
    ]);
    expect(pieces).toHaveLength(8);
    // Its highest row goes past its box: rows are whole ticks high.
    expect(rows.at(-1)).toEqual({ left: 100, right: 103, top: 200, bottom: 220 });
  });

  it('goes from its right edge to the left when it’s placed there', () => {
    const { pieces } = parts({}, { placement: 'right', width: 50 });
    expect(pieces.filter(({ top }) => top === 240)).toEqual([
      { left: 240, right: 300, top: 240, bottom: 260, color: '#26C6DABF' },
      { left: 200, right: 240, top: 240, bottom: 260, color: '#EC407ABF' },
    ]);
  });

  it('shows its whole volume in its up color, or its difference over what it matched', () => {
    const total = parts({}, { volume: 'total' }).pieces;
    expect(total).toHaveLength(5);
    expect(total[3]).toEqual({ left: 100, right: 130, top: 220, bottom: 240, color: '#26C6DABF' });
    const delta = parts({}, { volume: 'delta' }).pieces;
    // 60 up and 40 down: 20, then 40 half as strong, then 40 a quarter.
    expect(delta.filter(({ top }) => top === 240)).toEqual([
      { left: 100, right: 112, top: 240, bottom: 260, color: '#26C6DABF' },
      { left: 112, right: 136, top: 240, bottom: 260, color: '#26C6DA60' },
      { left: 136, right: 160, top: 240, bottom: 260, color: '#26C6DA30' },
    ]);
    // 0 up and 50 down: its down color alone. 10 and 10: up's, with nothing of a difference.
    expect(delta.filter(({ top }) => top === 220)).toEqual([
      { left: 100, right: 130, top: 220, bottom: 240, color: '#EC407ABF' },
    ]);
    expect(delta.filter(({ top }) => top === 280).map(({ color }) => color)).toEqual([
      '#26C6DA40',
      '#26C6DA20',
    ]);
  });

  it('has its point of control at its row’s middle, and its value area’s ends when shown', () => {
    expect(parts().lines).toEqual([
      {
        price: 150,
        y: 250,
        left: 100,
        right: 300,
        look: { color: '#DBDBDB', width: 2, lineStyle: 'solid' },
      },
    ]);
    const { lines } = parts(
      {},
      {
        vah: { visible: true, color: '#111111', width: 1, lineStyle: 'dashed' },
        val: { visible: true, color: '#222222', width: 1, lineStyle: 'solid' },
        poc: { ...DEFAULT_PROFILE.poc, visible: false },
      },
    );
    expect(lines.map(({ price, look }) => [price, look.color])).toEqual([
      [180, '#111111'],
      [120, '#222222'],
    ]);
  });

  it('has its first click’s handle at its rows’ head and its second’s at their foot', () => {
    // Whichever of the two is further right (653 published profiles: SPEC §4.60).
    expect(parts().handles).toEqual([
      { x: 105, y: 200 },
      { x: 295, y: 300 },
    ]);
    expect(parts({ points: [295, 105] }).handles).toEqual([
      { x: 295, y: 200 },
      { x: 105, y: 300 },
    ]);
  });

  it('has no rows with its histogram off, its lines still there', () => {
    const made = parts({}, { histogram: false, values: true });
    expect([made.pieces, made.rows, made.texts]).toEqual([[], [], []]);
    expect(made.lines).toHaveLength(1);
  });
});

describe('an Anchored profile on its pane', () => {
  const anchored = (set: Partial<ProfileSettings> = {}) =>
    parts({ anchored: true, points: [105] }, { placement: 'right', ...set });

  it('has its rows from the pane’s right edge, 30% of it, and its lines across the whole pane', () => {
    const { pieces, lines, box } = anchored();
    expect(pieces.filter(({ top }) => top === 240)).toEqual([
      { left: 656, right: 800, top: 240, bottom: 260, color: '#26C6DABF' },
      { left: 560, right: 656, top: 240, bottom: 260, color: '#EC407ABF' },
    ]);
    expect(lines).toMatchObject([{ left: -4, right: 804, y: 250 }]);
    expect(box).toEqual({ left: 100, right: 300, top: 210, bottom: 300 });
  });

  it('starts at the pane’s left edge when it’s placed there', () => {
    expect(anchored({ placement: 'left' }).rows[2]).toEqual({
      left: 0,
      right: 240,
      top: 240,
      bottom: 260,
    });
  });

  it('has one handle, on its point of control at its anchor’s bar', () => {
    expect(anchored().handles).toEqual([{ x: 105, y: 250 }]);
  });
});

describe('a profile’s values', () => {
  const words = (set: Partial<ProfileSettings>, change: Partial<ProfileLayout> = {}) => {
    const { texts, font } = parts(change, { values: true, ...set });
    return { texts: texts.map(({ text }) => text), font, at: texts.map(({ x, y }) => [x, y]) };
  };

  it('are each row’s two volumes in the order its parts stand, and the whole one under them', () => {
    const left = words({});
    expect(left.texts).toEqual(['10x10', '30x20', '60x40', '0x50', '5x0', '105x120']);
    expect(left.font).toEqual({ size: 12, align: 'left', color: '#DBDBDB' });
    // 3 px from where the rows start, 0.3 of a row up from each one's foot.
    expect(left.at[0]).toEqual([103, 294]);
    expect(left.at[2]).toEqual([103, 254]);
    // The whole volume's as far under the lowest row as a row's is from its head.
    expect(left.at[5]).toEqual([103, 314]);
    const right = words({ placement: 'right' });
    expect(right.texts.slice(1, 4)).toEqual(['20x30', '40x60', '50x0']);
    expect(right.texts.at(-1)).toBe('120x105');
    expect(right.font?.align).toBe('right');
    expect(right.at[0]?.[0]).toBe(297);
  });

  it('are one number for Total, and for Delta one without its sign and no whole one', () => {
    expect(words({ volume: 'total' }).texts).toEqual(['20', '50', '100', '50', '5', '225']);
    expect(words({ volume: 'delta' }).texts).toEqual(['0', '10', '20', '50', '5']);
  });

  it('are 0.6 of the thinnest row high, and none under 8 px', () => {
    const size = (px: number) => words({}, { yOf: (price) => 400 - (price * px) / 20 }).font?.size;
    // Row heights and the sizes of charts published on TradingView (SPEC §4.60).
    expect([15.5, 16.5, 18, 12.5].map(size)).toEqual([9, 10, 11, 8]);
    expect([11.9, 11.43, 10, 7].map(size)).toEqual([undefined, undefined, undefined, undefined]);
  });

  it('are one size on a logarithmic scale, of its highest row, however high the lower ones are', () => {
    const yOf = (price: number) => 2_000 - 300 * Math.log(price);
    const { font, at } = words({}, { yOf, size: { width: 800, height: 700 } });
    const highest = yOf(180) - yOf(200);
    expect(font?.size).toBe(Math.round(0.6 * highest));
    const [foot, head] = [yOf(100), yOf(120)];
    expect(at[0]?.[1]).toBeCloseTo(foot - 0.3 * (foot - head), 10);
    // Under the lowest: 0.7 of a row's average height.
    expect(at.at(-1)?.[1]).toBeCloseTo(foot + 0.7 * ((foot - yOf(200)) / 5), 10);
    // Its thinnest row too thin: none anywhere, not even on a row ten times as high.
    expect(words({}, { yOf: (price) => 800 - 100 * Math.log(price) }).texts).toEqual([]);
  });

  it('leave out the rows nothing traded in, as they aren’t drawn', () => {
    const empty = { ...PROFILE, down: Float64Array.of(10, 20, 40, 0, 0) };
    const { texts } = words({}, { profile: empty });
    expect(texts).toEqual(['10x10', '30x20', '60x40', '5x0', '105x70']);
  });
});

describe('a profile’s rows out of view, or thinner than the screen shows', () => {
  it('lays out only the rows in view', () => {
    // Zoomed in: the pane shows 130 to 155.
    const yOf = (price: number) => (155 - price) * 20;
    const made = parts({ yOf }, { values: true });
    expect(made.rows.map(({ top, bottom }) => [top, bottom])).toEqual([
      [300, 700],
      [-100, 300],
    ]);
  });

  it('paints rows too thin to tell apart together, as long as the longest of them', () => {
    const count = 10_000;
    const up = Float64Array.from({ length: count }, (_, i) => (i % 100 === 50 ? 9 : 1));
    const thin: Profile = {
      ...PROFILE,
      start: 100,
      size: 0.01,
      count,
      high: 200,
      up,
      down: new Float64Array(count),
      poc: 50,
      area: [0, count - 1],
    };
    const made = parts({ profile: thin });
    // A hundred px: two hundred rows of half a px, not ten thousand.
    expect(made.rows.length).toBeLessThanOrEqual(201);
    expect(made.rows.length).toBeGreaterThan(190);
    const longest = made.rows.filter(({ right }) => right === 160);
    expect(longest).toHaveLength(100);
  });
});

describe('a profile’s developing lines on its pane', () => {
  const lines = {
    poc: [Number.NaN, 110, 110, 150],
    high: [Number.NaN, 120, 140, 180],
    low: [Number.NaN, 100, 100, 120],
  };
  const look = (visible: boolean, color: string) => ({
    visible,
    color,
    width: 1,
    lineStyle: 'solid' as const,
  });

  it('go in steps, level to the next bar, the last on to the box’s edge', () => {
    const made = parts(
      { developing: { lines, from: 26 } },
      { developingPoc: look(true, '#ABCDEF') },
    );
    expect(made.developing).toEqual([
      {
        look: { color: '#ABCDEF', width: 1, lineStyle: 'solid' },
        chains: [
          [
            { x: 275, y: 290 },
            { x: 285, y: 290 },
            { x: 285, y: 290 },
            { x: 295, y: 290 },
            { x: 295, y: 250 },
            { x: 300, y: 250 },
          ],
        ],
      },
    ]);
  });

  it('are the value area’s two under the point of control’s, with rings on each', () => {
    const made = parts(
      { developing: { lines, from: 26 }, ringBars: () => [28] },
      { developingPoc: look(true, '#ABCDEF'), developingArea: look(true, '#00BCD4') },
    );
    expect(made.developing.map((line) => line.look.color)).toEqual([
      '#00BCD4',
      '#00BCD4',
      '#ABCDEF',
    ]);
    expect(made.rings).toEqual([
      { x: 285, y: 260 },
      { x: 285, y: 300 },
      { x: 285, y: 290 },
    ]);
  });
});
