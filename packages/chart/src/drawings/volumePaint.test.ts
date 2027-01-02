import { describe, expect, it } from 'vitest';
import type { Pt } from './geometry';
import type { LineLook } from './paint';
import type { ProfileParts } from './profileRows';
import { waitingParts } from './volume';
import { drawVolume } from './volumePaint';
import type { VwapParts } from './vwapLines';

/** What an Anchored VWAP and a volume profile paint, in which order, and by the pixel (D9c). */

/** Writes down what's drawn, in CSS px, with the look set at each fill, stroke and text. */
class Recorder {
  calls: string[] = [];
  fillStyle = '';
  strokeStyle = '';
  lineWidth = 1;
  lineCap = 'butt';
  lineJoin = 'miter';
  lineDashOffset = 0;
  font = '';
  textAlign = '';
  textBaseline = '';
  private path: string[] = [];
  private readonly scale: number;
  constructor(scale: number) {
    this.scale = scale;
  }
  getTransform() {
    return { a: this.scale, d: this.scale };
  }
  save() {}
  restore() {}
  setLineDash() {}
  beginPath() {
    this.path = [];
  }
  closePath() {
    this.path.push('Z');
  }
  moveTo(x: number, y: number) {
    this.path.push(`M${round(x)},${round(y)}`);
  }
  lineTo(x: number, y: number) {
    this.path.push(`L${round(x)},${round(y)}`);
  }
  arc(x: number, y: number, r: number) {
    this.path.push(`O${round(x)},${round(y)} r${round(r)}`);
  }
  fillRect(x: number, y: number, width: number, height: number) {
    this.calls.push(
      `box ${this.fillStyle} ${round(x)},${round(y)} ${round(width)}x${round(height)}`,
    );
  }
  fill() {
    this.calls.push(`fill ${this.fillStyle} ${this.path.join(' ')}`);
  }
  stroke() {
    this.calls.push(`stroke ${this.strokeStyle} ${this.lineWidth} ${this.path.join(' ')}`);
  }
  fillText(text: string, x: number, y: number) {
    this.calls.push(
      `text ${this.fillStyle} ${this.font} ${this.textAlign} "${text}" ${round(x)},${round(y)}`,
    );
  }
}

const round = (value: number) => Math.round(value * 1000) / 1000 + 0;
const p = (x: number, y: number): Pt => ({ x, y });
const look = (color: string, width = 1): LineLook => ({ color, width, lineStyle: 'solid' });

function painted(parts: Parameters<typeof drawVolume>[1], scale = 2): string[] {
  const recorder = new Recorder(scale);
  drawVolume(recorder as unknown as CanvasRenderingContext2D, parts, 'Inter');
  return recorder.calls;
}

const profile = (change: Partial<ProfileParts> = {}): ProfileParts => ({
  tool: 'profile',
  box: { left: 100.2, right: 300.4, top: 100.1, bottom: 200.3 },
  boxColor: '#26C6DA0D',
  lines: [{ price: 1, y: 150.3, left: 100, right: 300, look: look('#DBDBDB', 2) }],
  pieces: [
    { left: 100, right: 140, top: 140.3, bottom: 160.2, color: '#26C6DABF' },
    { left: 140, right: 160, top: 140.3, bottom: 160.2, color: '#EC407ABF' },
  ],
  rows: [],
  developing: [],
  texts: [],
  font: null,
  handles: [],
  rings: [],
  ...change,
});

describe('one that waits, painted', () => {
  it('is its grey lines, 1 px', () => {
    const calls = painted(waitingParts([p(100, 50), p(200, 80)], { width: 800, height: 500 }));
    expect(calls.every((call) => call.startsWith('stroke #808080 1'))).toBe(true);
    expect(calls.join(' ')).toContain('M100,50 L200,80');
  });
});

describe('an Anchored VWAP, painted', () => {
  const parts: VwapParts = {
    tool: 'anchored-vwap',
    lines: [
      { chains: [[p(0, 60), p(10, 61)]], look: look('#4CAF50') },
      { chains: [[p(0, 50), p(10, 51)], [p(30, 52)]], look: look('#1E88E5', 2) },
    ],
    background: { areas: [[p(0, 40), p(10, 41), p(10, 61), p(0, 60)]], color: '#4CAF500D' },
    anchor: p(0, 50),
    last: null,
    rings: [],
  };

  it('is its background, its bands, then its own line, a bar on its own a dot', () => {
    expect(painted(parts)).toEqual([
      'fill #4CAF500D M0,40 L10,41 L10,61 L0,60 Z',
      'stroke #4CAF50 1 M0,60 L10,61',
      'stroke #1E88E5 2 M0,50 L10,51',
      'fill #1E88E5 O30,52 r2',
    ]);
  });
});

describe('a volume profile, painted', () => {
  it('is its box, its lines, then its rows over them, on whole device pixels', () => {
    expect(painted(profile())).toEqual([
      'box #26C6DA0D 100,100 200.5x100.5',
      // A line 2 px wide, its edges on whole pixels.
      'stroke #DBDBDB 2 M100,150.5 L300,150.5',
      // 1 px short of the next row down.
      'box #26C6DABF 100,140.5 40x18.5',
      'box #EC407ABF 140,140.5 20x18.5',
    ]);
  });

  it('leaves no gaps of half a pixel between two rows, and never a row out', () => {
    const piece = (top: number, bottom: number) => ({
      left: 0,
      right: 10,
      top,
      bottom,
      color: '#FFFFFF',
    });
    const thin = [piece(10, 10.8), piece(10.8, 11.6), piece(20.3, 23.3)];
    const rows = painted(profile({ pieces: thin }), 1).slice(-3);
    expect(rows).toEqual([
      'box #FFFFFF 0,10 10x1',
      'box #FFFFFF 0,11 10x1',
      'box #FFFFFF 0,20 10x2',
    ]);
  });

  it('has its developing lines over its rows and its words over them all', () => {
    const calls = painted(
      profile({
        developing: [{ chains: [[p(100, 120), p(150, 120), p(150, 130)]], look: look('#00BCD4') }],
        texts: [{ x: 103, y: 153.1, text: '5.46\u2009Kx0' }],
        font: { size: 12, align: 'left', color: '#DBDBDB' },
      }),
    );
    expect(calls.slice(-2)).toEqual([
      'stroke #00BCD4 1 M100,120 L150,120 L150,130',
      'text #DBDBDB 12px Inter left "5.46\u2009Kx0" 103,153',
    ]);
  });
});
