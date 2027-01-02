import { describe, expect, it } from 'vitest';
import type { Pt } from './geometry';
import type { LineLook } from './paint';
import type { ProfileParts } from './profileRows';
import { onVolume, volumeTouches, waitingLines, waitingParts } from './volume';
import type { VwapParts } from './vwapLines';

/** What of an Anchored VWAP and a volume profile the pointer and a box take (D9c). */

const look = (width: number): LineLook => ({ color: '#DBDBDB', width, lineStyle: 'solid' });
const p = (x: number, y: number): Pt => ({ x, y });
const size = { width: 800, height: 500 };
const box = (left: number, top: number, right: number, bottom: number) => ({
  left,
  top,
  right,
  bottom,
});

const vwap: VwapParts = {
  tool: 'anchored-vwap',
  lines: [
    { chains: [[p(100, 60), p(200, 60), p(300, 80)]], look: look(1) },
    {
      chains: [
        [p(100, 100), p(200, 100)],
        [p(250, 120), p(300, 120)],
      ],
      look: look(4),
    },
  ],
  background: { areas: [[p(100, 60), p(300, 60), p(300, 120), p(100, 120)]], color: '#4CAF500D' },
  anchor: p(100, 100),
  last: null,
  rings: [],
};

const profile: ProfileParts = {
  tool: 'profile',
  box: box(100, 100, 400, 300),
  boxColor: '#26C6DA0D',
  lines: [{ price: 1, y: 150, left: 100, right: 400, look: look(2) }],
  pieces: [],
  rows: [box(100, 140, 180, 160), box(100, 160, 130, 180)],
  developing: [{ chains: [[p(200, 250), p(300, 250), p(300, 280)]], look: look(1) }],
  texts: [],
  font: null,
  handles: [],
  rings: [],
};

describe('one that waits for its bars', () => {
  it('is a line down the pane at each point, and one between two', () => {
    expect(waitingLines(waitingParts([p(100, 50)], size))).toEqual([[p(100, 0), p(100, 500)]]);
    expect(waitingLines(waitingParts([p(100, 50), p(200, 80)], size))).toEqual([
      [p(100, 0), p(100, 500)],
      [p(200, 0), p(200, 500)],
      [p(100, 50), p(200, 80)],
    ]);
    // Both clicks in one place yet: no line between them.
    expect(waitingLines(waitingParts([p(100, 50), p(100, 50)], size))).toHaveLength(2);
  });

  it('is taken by any of its lines', () => {
    const parts = waitingParts([p(100, 50), p(200, 80)], size);
    expect([p(103, 450), p(197, 10), p(150, 67)].map((at) => onVolume(parts, at))).toEqual([
      true,
      true,
      true,
    ]);
    expect(onVolume(parts, p(150, 200))).toBe(false);
    expect(volumeTouches(parts, box(90, 400, 110, 420))).toBe(true);
    expect(volumeTouches(parts, box(120, 400, 180, 420))).toBe(false);
  });
});

describe('what of an Anchored VWAP the pointer takes', () => {
  it('is each of its lines, further off a thicker one, and never its background', () => {
    expect(onVolume(vwap, p(150, 64))).toBe(true);
    expect(onVolume(vwap, p(250, 70))).toBe(true);
    // Its own line's 4 px thick.
    expect([p(150, 106), p(150, 109)].map((at) => onVolume(vwap, at))).toEqual([true, false]);
    expect(onVolume(vwap, p(150, 82))).toBe(false);
  });

  it('isn’t between two stretches, nor past its ends', () => {
    expect(onVolume(vwap, p(226, 110))).toBe(false);
    expect(onVolume(vwap, p(85, 100))).toBe(false);
    expect(onVolume(vwap, p(312, 120))).toBe(false);
  });

  it('is its lines for a box too', () => {
    expect(volumeTouches(vwap, box(140, 90, 150, 130))).toBe(true);
    expect(volumeTouches(vwap, box(140, 70, 150, 90))).toBe(false);
    expect(volumeTouches(vwap, box(210, 90, 240, 130))).toBe(false);
  });
});

describe('what of a volume profile the pointer takes', () => {
  it('is its rows, its lines and its developing lines, and never its box', () => {
    expect(onVolume(profile, p(179, 141))).toBe(true);
    expect(onVolume(profile, p(140, 170))).toBe(false);
    expect(onVolume(profile, p(350, 155))).toBe(true);
    expect(onVolume(profile, p(403, 150))).toBe(false);
    expect(onVolume(profile, p(302, 265))).toBe(true);
    expect(onVolume(profile, p(350, 200))).toBe(false);
  });

  it('is the same for a box', () => {
    expect(volumeTouches(profile, box(170, 110, 190, 145))).toBe(true);
    expect(volumeTouches(profile, box(350, 140, 360, 160))).toBe(true);
    expect(volumeTouches(profile, box(290, 260, 310, 270))).toBe(true);
    expect(volumeTouches(profile, box(330, 180, 390, 290))).toBe(false);
  });
});
