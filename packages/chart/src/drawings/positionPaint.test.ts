import { describe, expect, it } from 'vitest';
import { drawPosition, drawPositionLabels } from './positionPaint';
import type { PositionParts } from './positions';

/** Writes down what's drawn, with the look set at each stroke, fill and text. */
class Recorder {
  calls: string[] = [];
  fillStyle = '';
  strokeStyle = '';
  lineWidth = 1;
  lineCap = 'butt';
  lineJoin = 'miter';
  font = '';
  textAlign = '';
  textBaseline = '';
  private dash: number[] = [];
  private path: string[] = [];
  private readonly scale: number;
  constructor(scale: number) {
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
  moveTo(x: number, y: number) {
    this.path.push(`M${round(x)},${round(y)}`);
  }
  lineTo(x: number, y: number) {
    this.path.push(`L${round(x)},${round(y)}`);
  }
  roundRect(x: number, y: number, width: number, height: number, radius: number) {
    this.path.push(`${round(x)},${round(y)} ${round(width)}x${round(height)} r${radius}`);
  }
  fillRect(x: number, y: number, width: number, height: number) {
    this.calls.push(
      `box ${inked[this.fillStyle]} ${round(x)},${round(y)} ${round(width)}x${round(height)}`,
    );
  }
  fill() {
    this.calls.push(`fill ${this.fillStyle} ${this.path.join(' ')}`);
  }
  stroke() {
    this.calls.push(
      `stroke ${inked[this.strokeStyle] ?? this.strokeStyle} ${this.lineWidth} [${this.dash}] ${this.path.join(' ')}`,
    );
  }
  fillText(text: string, x: number, y: number) {
    this.calls.push(`text ${this.fillStyle} "${text}" ${round(x)},${round(y)}`);
  }
}

const round = (value: number) => Math.round(value * 1000) / 1000 + 0;

const GREEN = '#089981';
const RED = '#F23645';
const GREY = '#808080';
/** A color as `fillBox` sets it. */
const inked: Record<string, string> = {
  'rgba(8, 153, 129, 1)': 'green',
  'rgba(242, 54, 69, 1)': 'red',
  'rgba(128, 128, 128, 1)': 'grey',
  [GREY]: 'grey',
};

const PARTS: PositionParts = {
  box: { left: 100, right: 160, top: 100, bottom: 200 },
  entry: 150,
  target: { rect: { left: 100, right: 160, top: 100, bottom: 150 }, y: 100, color: GREEN },
  stop: { rect: { left: 100, right: 160, top: 150, bottom: 200 }, y: 200, color: RED },
  ran: { rect: { left: 110, right: 140, top: 100, bottom: 150 }, color: GREEN },
  path: [
    { x: 110, y: 150 },
    { x: 140, y: 100 },
  ],
  line: { color: GREY, width: 1 },
  labels: [
    {
      kind: 'target',
      lines: ['Target'],
      box: { left: 110.2, right: 150.2, top: 80, bottom: 100 },
      color: 'GREEN',
    },
    {
      kind: 'entry',
      lines: ['PnL', 'Ratio'],
      box: { left: 105, right: 155, top: 134, bottom: 166 },
      color: 'RED',
    },
  ],
  text: { font: '12px Inter', size: 12, color: 'white' },
};

const painted = (
  draw: (ctx: CanvasRenderingContext2D, parts: PositionParts) => void,
  changes: Partial<PositionParts> = {},
  scale = 2,
) => {
  const recorder = new Recorder(scale);
  draw(recorder as unknown as CanvasRenderingContext2D, { ...PARTS, ...changes });
  return recorder.calls;
};

describe('painting a position', () => {
  it('fills its zones, then the run once more, then each level’s line and the entry’s', () => {
    expect(painted(drawPosition, { path: null })).toEqual([
      'box green 100,100 60x50',
      'box red 100,150 60x50',
      'box green 110,100 30x50',
      // Half over its zone's edge, half outside it, in the zone's own see-through color.
      'box green 100,99.5 60x1',
      'box red 100,199.5 60x1',
      'box grey 100,149.5 60x1',
    ]);
  });

  it('puts the lines on whole device pixels at 1×', () => {
    expect(painted(drawPosition, { path: null, ran: null }, 1).slice(2)).toEqual([
      'box green 100,100 60x1',
      'box red 100,200 60x1',
      'box grey 100,150 60x1',
    ]);
  });

  it('dashes the line to the exit 5 on and 6 off, and its arrow’s arms from their far ends', () => {
    const level = painted(drawPosition, {
      path: [
        { x: 110, y: 150 },
        { x: 140, y: 150 },
      ],
    }).slice(6);
    expect(level).toEqual([
      'stroke grey 1 [5,6] M110,150 L140,150',
      'stroke grey 1 [5,6] M135,155 L140,150',
      'stroke grey 1 [5,6] M135,145 L140,150',
    ]);
    // The dashes grow with the line's thickness.
    expect(painted(drawPosition, { line: { color: GREY, width: 2 } })[6]).toContain('2 [10,12]');
  });

  it('has no arrow on a line of no length', () => {
    const at = { x: 110, y: 150 };
    expect(painted(drawPosition, { path: [at, at] }).slice(7)).toEqual([]);
  });

  it('paints each label with 4 px corners, only the entry’s with a line round it', () => {
    expect(painted(drawPositionLabels)).toEqual([
      'fill GREEN 110,80 40x20 r4',
      'text white "Target" 130,94.32',
      'fill RED 105,134 50x32 r4',
      'stroke white 1 [] 105,134 50x32 r4',
      'text white "PnL" 130,148.32',
      'text white "Ratio" 130,160.32',
    ]);
  });
});
