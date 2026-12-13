import { describe, expect, it } from 'vitest';
import { drawNoteBody, drawNoteDot, noteShift, traceOutline } from './notePaint';
import { circleOutline, type NoteBody, pinOutline, roundedRect } from './notes';

/**
 * A canvas context that writes down what's drawn on it: each call with its arguments, and the
 * shadow and colors set at each fill and stroke. Its transform scales by `scale` (device px a CSS
 * px).
 */
class Recorder {
  calls: string[] = [];
  shadowColor = 'none';
  shadowBlur = 0;
  shadowOffsetY = 0;
  fillStyle = '';
  strokeStyle = '';
  lineWidth = 1;
  private readonly scale: number;
  private readonly scaleY: number;
  constructor(scale = 2, scaleY = scale) {
    this.scale = scale;
    this.scaleY = scaleY;
  }
  getTransform() {
    return { a: this.scale, d: this.scaleY };
  }
  save() {
    this.calls.push('save');
  }
  restore() {
    this.calls.push('restore');
  }
  beginPath() {
    this.calls.push('beginPath');
  }
  closePath() {
    this.calls.push('closePath');
  }
  moveTo(x: number, y: number) {
    this.calls.push(`moveTo ${round(x)} ${round(y)}`);
  }
  lineTo(x: number, y: number) {
    this.calls.push(`lineTo ${round(x)} ${round(y)}`);
  }
  arc(x: number, y: number, r: number, from: number, to: number, back?: boolean) {
    this.calls.push(`arc ${x} ${y} ${r} ${round(from)} ${round(to)}${back ? ' back' : ''}`);
  }
  fill(rule?: string) {
    const shadow = `${this.shadowColor} ${this.shadowBlur} ${this.shadowOffsetY}`;
    this.calls.push(`fill ${rule ?? 'nonzero'} ${this.fillStyle} shadow ${shadow}`);
  }
  stroke() {
    const shadow = `${this.shadowColor} ${this.shadowBlur} ${this.shadowOffsetY}`;
    this.calls.push(`stroke ${this.strokeStyle} ${this.lineWidth} shadow ${shadow}`);
  }
}

const round = (value: number) => Math.round(value * 1000) / 1000;
const asContext = (recorder: Recorder) => recorder as unknown as CanvasRenderingContext2D;
const RECT = { left: 100, top: 50, right: 140, bottom: 76 };

/** A body with a box's outline, filled white, none of the rest unless given. */
function bodyOf(over: Partial<NoteBody> = {}): NoteBody {
  return {
    outline: roundedRect(RECT, 4),
    holes: [],
    fill: '#FFFFFF',
    border: null,
    shadow: false,
    frame: RECT,
    ...over,
  };
}

describe('traceOutline (D5b)', () => {
  it('starts at its first arc’s start and draws each arc as the canvas does, closed', () => {
    const recorder = new Recorder();
    traceOutline(asContext(recorder), roundedRect(RECT, 4));
    const half = round(Math.PI / 2);
    expect(recorder.calls).toEqual([
      'moveTo 100 54',
      `arc 104 54 4 ${round(Math.PI)} ${round(1.5 * Math.PI)}`,
      `arc 136 54 4 ${-half} 0`,
      `arc 136 72 4 0 ${half}`,
      `arc 104 72 4 ${half} ${round(Math.PI)}`,
      'closePath',
    ]);
  });

  it('draws an arc that runs anticlockwise as one, as the Pin’s head does', () => {
    const recorder = new Recorder();
    traceOutline(asContext(recorder), pinOutline({ x: 50, y: 100 }));
    const side = Math.acos(12 / 18);
    expect(recorder.calls).toEqual([
      'moveTo 50 100',
      'lineTo 50 100',
      `arc 50 82 12 ${round(Math.PI / 2 - side)} ${round(Math.PI / 2 + side)} back`,
      'closePath',
    ]);
  });

  it('starts at its first point, and draws nothing for no steps', () => {
    const recorder = new Recorder();
    traceOutline(asContext(recorder), [
      { x: 1, y: 2 },
      { x: 5, y: 2 },
      { x: 5, y: 9 },
    ]);
    expect(recorder.calls).toEqual([
      'moveTo 1 2',
      'lineTo 1 2',
      'lineTo 5 2',
      'lineTo 5 9',
      'closePath',
    ]);
    const empty = new Recorder();
    traceOutline(asContext(empty), []);
    expect(empty.calls).toEqual([]);
  });
});

describe('drawNoteBody (D5b)', () => {
  it('fills its outline with its holes left out (even-odd)', () => {
    const recorder = new Recorder();
    drawNoteBody(
      asContext(recorder),
      bodyOf({ holes: [circleOutline({ x: 120, y: 63 }, 5)], fill: '#2962FF' }),
    );
    const fills = recorder.calls.filter((call) => call.startsWith('fill'));
    expect(fills).toEqual(['fill evenodd rgba(41, 98, 255, 1) shadow none 0 0']);
    // The hole: its own piece, from its start, all the way round.
    expect(recorder.calls).toContain('moveTo 125 63');
    expect(recorder.calls).toContain(`arc 120 63 5 0 ${round(2 * Math.PI)}`);
  });

  it('shadows its fill, blurred 4 px and 2 px down at the canvas’ scale, its border not', () => {
    const recorder = new Recorder(2);
    drawNoteBody(
      asContext(recorder),
      bodyOf({ shadow: true, border: { color: '#707070', width: 1 } }),
    );
    const marks = recorder.calls.filter((call) => /^(fill|stroke)/.test(call));
    expect(marks).toEqual([
      'fill evenodd rgba(255, 255, 255, 1) shadow rgba(0, 0, 0, 0.4) 8 4',
      'stroke rgba(112, 112, 112, 1) 1 shadow transparent 8 4',
    ]);
    // Its own state put back after.
    expect(recorder.calls[0]).toBe('save');
    expect(recorder.calls.at(-1)).toBe('restore');
  });

  it('shadows its border when it has no fill, and draws nothing with neither', () => {
    const recorder = new Recorder(1);
    drawNoteBody(
      asContext(recorder),
      bodyOf({ fill: null, shadow: true, border: { color: '#707070', width: 2 } }),
    );
    expect(recorder.calls.filter((call) => /^(fill|stroke)/.test(call))).toEqual([
      'stroke rgba(112, 112, 112, 1) 2 shadow rgba(0, 0, 0, 0.4) 4 2',
    ]);
    const none = new Recorder();
    drawNoteBody(asContext(none), bodyOf({ fill: null, border: null }));
    expect(none.calls).toEqual([]);
  });
});

describe('drawNoteDot (D5b)', () => {
  it('rings it in the chart’s background first, as wide as its ring, then fills it', () => {
    const recorder = new Recorder();
    drawNoteDot(
      asContext(recorder),
      { at: { x: 10, y: 20 }, radius: 2, ring: 1, color: '#2962FF' },
      '#131722',
    );
    expect(recorder.calls.filter((call) => /^(arc|fill)/.test(call))).toEqual([
      `arc 10 20 3 0 ${round(2 * Math.PI)}`,
      'fill nonzero #131722 shadow none 0 0',
      `arc 10 20 2 0 ${round(2 * Math.PI)}`,
      'fill nonzero rgba(41, 98, 255, 1) shadow none 0 0',
    ]);
  });

  it('has no ring when its ring is 0', () => {
    const recorder = new Recorder();
    drawNoteDot(
      asContext(recorder),
      { at: { x: 10, y: 20 }, radius: 2, ring: 0, color: '#DBDBDB' },
      '#131722',
    );
    expect(recorder.calls.filter((call) => call.startsWith('fill'))).toEqual([
      'fill nonzero rgba(219, 219, 219, 1) shadow none 0 0',
    ]);
  });
});

describe('noteShift (D5b)', () => {
  it('moves a box onto whole device px, at most half of one each way', () => {
    const frame = { left: 100.3, top: 50.8, right: 140.3, bottom: 76.8 };
    const shift = noteShift(asContext(new Recorder(2)), [bodyOf({ frame })]);
    // 200.6 and 101.6 device px: 201 and 102.
    expect(shift.x).toBeCloseTo(0.2, 9);
    expect(shift.y).toBeCloseTo(0.2, 9);
  });

  it('centres a border an odd number of device px wide on one', () => {
    const body = bodyOf({ border: { color: '#707070', width: 1 } });
    // At 1 device px a CSS px, a 1 px border's middle on a pixel's: 100 goes to 100.5.
    expect(noteShift(asContext(new Recorder(1)), [body])).toEqual({ x: 0.5, y: 0.5 });
    // At 2, it's 2 device px wide: its middle on a pixel's edge, where the box already is.
    expect(noteShift(asContext(new Recorder(2)), [body])).toEqual({ x: 0, y: 0 });
  });

  it('snaps across at the canvas’ width scale and down at its height scale', () => {
    const frame = { left: 10.3, top: 10.3, right: 30.3, bottom: 30.3 };
    // 20.6 device px across goes to 21; 10.3 down at 1 goes to 10.
    const shift = noteShift(asContext(new Recorder(2, 1)), [bodyOf({ frame })]);
    expect(shift.x).toBeCloseTo(0.2, 9);
    expect(shift.y).toBeCloseTo(-0.3, 9);
  });

  it('takes the first body with a box, and none without one', () => {
    const marker = bodyOf({ frame: null });
    const box = bodyOf({ frame: { left: 10.25, top: 20.25, right: 30.25, bottom: 40.25 } });
    expect(noteShift(asContext(new Recorder(2)), [marker, box])).toEqual({ x: 0.25, y: 0.25 });
    expect(noteShift(asContext(new Recorder(2)), [marker])).toEqual({ x: 0, y: 0 });
    expect(noteShift(asContext(new Recorder(2)), [])).toEqual({ x: 0, y: 0 });
  });
});
