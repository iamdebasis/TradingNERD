import { iconOf, newGlyph } from '@tradingnerd/core';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { glyphParts } from './glyph';
import { drawIcon, ICON_EM } from './glyphPaint';

/** Node has no Path2D: one that keeps its outline, and counts how many were made. */
let made = 0;
class FakePath {
  readonly outline: string;
  constructor(outline: string) {
    this.outline = outline;
    made++;
  }
}

beforeAll(() => {
  vi.stubGlobal('Path2D', FakePath);
});

afterAll(() => {
  vi.unstubAllGlobals();
});

/** A canvas that writes down what's drawn on it. */
function recorder() {
  const calls: string[] = [];
  const ctx = {
    fillStyle: '',
    save: () => calls.push('save'),
    restore: () => calls.push('restore'),
    translate: (x: number, y: number) => calls.push(`translate ${x} ${y}`),
    rotate: (turn: number) => calls.push(`rotate ${Math.round(turn * 1000) / 1000}`),
    scale: (x: number, y: number) => calls.push(`scale ${x} ${y}`),
    fill: (path: FakePath) => calls.push(`fill ${ctx.fillStyle} ${path.outline.slice(0, 12)}`),
  };
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls };
}

describe('painting an icon (D5d1)', () => {
  it('fills its outline in its color, its em as big as its picture, its box on its centre', () => {
    const { ctx, calls } = recorder();
    const smile = iconOf(0xf118);
    drawIcon(ctx, 0xf118, glyphParts({ x: 100, y: 50 }, newGlyph()), '#2962FF');
    // 40 px across: its picture 30 px, so 30 / 512 of a unit; its box 496 wide, 512 high.
    expect(calls).toEqual([
      'save',
      'translate 100 50',
      `scale ${30 / ICON_EM} ${30 / ICON_EM}`,
      'translate -248 -256',
      `fill rgba(41, 98, 255, 1) ${smile?.[4].slice(0, 12)}`,
      'restore',
    ]);
  });

  it('turns it with its angle, and keeps its color’s own opacity', () => {
    const { ctx, calls } = recorder();
    const parts = glyphParts({ x: 0, y: 0 }, { ...newGlyph(), angle: 0 });
    drawIcon(ctx, 0xf087, parts, '#F2364580');
    expect(calls[2]).toBe(`rotate ${Math.round((Math.PI / 2) * 1000) / 1000}`);
    expect(calls[5]).toMatch(/^fill rgba\(242, 54, 69, 0\.502\) /);
  });

  it('makes each outline once', () => {
    const { ctx } = recorder();
    const parts = glyphParts({ x: 0, y: 0 }, newGlyph());
    const before = made;
    drawIcon(ctx, 0xf004, parts, '#2962FF');
    drawIcon(ctx, 0xf004, parts, '#2962FF');
    expect(made - before).toBe(1);
  });

  it('draws nothing for a code that isn’t an icon’s', () => {
    const { ctx, calls } = recorder();
    drawIcon(ctx, 1, glyphParts({ x: 0, y: 0 }, newGlyph()), '#2962FF');
    expect(calls).toEqual([]);
  });
});
