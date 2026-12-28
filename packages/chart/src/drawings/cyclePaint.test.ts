import { type CycleTool, type DrawingStyle, defaultDrawingStyle } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import { cycleDash, drawCycle, mergeSpans } from './cyclePaint';
import { cycleParts } from './cycles';
import type { Pt } from './geometry';

/**
 * A canvas context that writes down what's drawn on it, with the look set at each stroke and fill.
 * Its transform scales by `scale` (device px a CSS px).
 */
class Recorder {
  calls: string[] = [];
  fillStyle = '';
  strokeStyle = '';
  lineWidth = 1;
  lineCap = 'butt';
  lineJoin = 'miter';
  lineDashOffset = 0;
  private dash: number[] = [];
  private path: string[] = [];
  private readonly scale: number;
  constructor(scale = 2) {
    this.scale = scale;
  }
  getTransform() {
    return { a: this.scale, d: this.scale };
  }
  save() {}
  restore() {
    this.dash = [];
  }
  setLineDash(dash: number[]) {
    this.dash = dash;
  }
  beginPath() {
    this.path = [];
  }
  rect(x: number, y: number, width: number, height: number) {
    this.path.push(`${round(x)},${round(y)} ${round(width)}x${round(height)}`);
  }
  moveTo(x: number, y: number) {
    this.path.push(`M${round(x)},${round(y)}`);
  }
  lineTo(x: number, y: number) {
    this.path.push(`L${round(x)},${round(y)}`);
  }
  bezierCurveTo(...at: number[]) {
    this.path.push(`C${round(at[4] as number)},${round(at[5] as number)}`);
  }
  closePath() {
    this.path.push('Z');
  }
  fillRect(x: number, y: number, width: number, height: number) {
    const box = `${round(x)},${round(y)} ${round(width)}x${round(height)}`;
    this.calls.push(`box ${this.fillStyle} ${box}`);
  }
  fill() {
    this.calls.push(`fill ${this.fillStyle} ${this.path.join(' ')}`);
  }
  stroke() {
    const look = [this.strokeStyle, this.lineWidth, this.lineCap, `[${this.dash}]`].join(' ');
    this.calls.push(`stroke ${look} ${this.path.join(' ')}`);
  }
}

const round = (value: number) => Math.round(value * 1000) / 1000 + 0;
const p = (x: number, y: number): Pt => ({ x, y });

/** What's painted of a cycle on a pane 200 by 40 px, at 2 device px a CSS px unless said. */
function painted(
  tool: CycleTool,
  points: Pt[],
  change: (style: DrawingStyle) => void = () => {},
  scale = 2,
): string[] {
  const style = defaultDrawingStyle(tool);
  change(style);
  const parts = cycleParts(tool, points, style, { width: 200, height: 40 });
  if (!parts) throw new Error('nothing drawn');
  const recorder = new Recorder(scale);
  drawCycle(recorder as unknown as CanvasRenderingContext2D, parts);
  return recorder.calls;
}

describe('a cycle’s dashes', () => {
  it('are 5 of its widths with gaps of 6, and dots of one with gaps of 2', () => {
    const look = { color: '#000000', width: 3 };
    expect(cycleDash({ ...look, lineStyle: 'solid' })).toBeNull();
    expect(cycleDash({ ...look, lineStyle: 'dashed' })).toEqual([15, 18]);
    expect(cycleDash({ ...look, lineStyle: 'dotted' })).toEqual([3, 6]);
  });
});

describe('Cyclic lines, painted', () => {
  it('are on whole device pixels, down the pane, then the grey line that joins their points', () => {
    expect(painted('cyclic-lines', [p(100.3, 10), p(150.3, 30)])).toEqual([
      'fill #80CCDB 100,0 1x40 150,0 1x40 200,0 1x40',
      'stroke #808080 1 butt [5,6] M100.3,10 L150.3,30',
    ]);
    // An odd number of device pixels: a line's middle on one's middle.
    expect(painted('cyclic-lines', [p(100, 10)], undefined, 1)).toEqual([
      'fill #80CCDB 100,0 1x40',
    ]);
  });

  it('have their dashes from the pane’s top, the last cut at its bottom', () => {
    const dashed = painted('cyclic-lines', [p(100, 10)], (style) => {
      style.lineStyle = 'dashed';
      style.width = 2;
    });
    expect(dashed).toEqual(['fill #80CCDB 99,0 2x10', 'fill #80CCDB 99,22 2x10']);
    const dotted = painted('cyclic-lines', [p(100, 10)], (style) => {
      style.lineStyle = 'dotted';
      style.width = 3;
    });
    expect(dotted.length).toBe(5);
    expect(dotted.slice(-1)).toEqual(['fill #80CCDB 98.5,36 3x3']);
  });

  it('are one box where they run into each other, so no color is laid twice', () => {
    expect(
      mergeSpans([
        [0, 2],
        [1, 3],
        [3, 5],
        [7, 9],
      ]),
    ).toEqual([
      [0, 5],
      [7, 9],
    ]);
    const [lines] = painted('cyclic-lines', [p(0, 10), p(2, 10)], (style) => {
      style.width = 4;
    });
    // From 2 px before the first to 2 px past the last, 20 px over the pane's edge.
    expect(lines).toBe('fill #80CCDB -2,0 224x40');
  });
});

describe('Time cycles, painted', () => {
  it('are each a line then its background, left to right, on a whole device pixel', () => {
    const calls = painted('time-cycles', [p(20, 30.2), p(80, 30.2)]);
    expect(calls.length).toBe(10);
    // Between two bars, one half circle after another: the line, then the background.
    expect(calls.slice(2, 6).map((call) => call.split(' ')[0])).toEqual([
      'stroke',
      'fill',
      'stroke',
      'fill',
    ]);
    // At 2 device px, a base line at 30.2 px is on 30.
    expect(calls[2]).toBe(
      'stroke #159980 2 butt [] M20,30 C28.787,8.787 C50,0 C71.213,8.787 C80,30',
    );
    expect(calls[3]).toMatch(/^fill rgba\(106, 168, 79, 0.502\) .*Z$/);
    expect(calls[4]).toMatch(/^stroke .* M80,30 .* C140,30$/);
  });

  it('are lines alone with their background off', () => {
    const calls = painted('time-cycles', [p(20, 30), p(80, 30)], (style) => {
      style.fill.on = false;
      style.lineStyle = 'dashed';
    });
    expect(calls.length).toBe(5);
    expect(calls[1]).toMatch(/^stroke #159980 2 butt \[10,12\] /);
  });
});

describe('the Sine line, painted', () => {
  it('is one curve in its look', () => {
    const calls = painted('sine-line', [p(100, 35), p(150, 5)], (style) => {
      style.lineStyle = 'dotted';
    });
    expect(calls.length).toBe(1);
    expect(calls[0]).toMatch(/^stroke #159980 2 butt \[2,4\] M/);
    expect(calls[0]).toContain(' C100,35 ');
    expect(calls[0]).toContain(' C150,5 ');
  });

  it('is a box where its lines have no gap between them', () => {
    expect(painted('sine-line', [p(100, 35), p(101, 5)])).toEqual(['box #159980 0,4 200x32']);
  });
});
