import type { IChartApi } from 'lightweight-charts';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LogicalRange } from '../zoom';
import { TimeViewport } from './viewport';

/** A chart whose time scale shows `visible` and records every range asked of it. */
function fakeChart(visible: LogicalRange) {
  const asked: LogicalRange[] = [];
  const timeScale = {
    getVisibleLogicalRange: () => visible,
    setVisibleLogicalRange: (range: LogicalRange) => asked.push(range),
    width: () => 1_200,
  };
  return { chart: { timeScale: () => timeScale } as unknown as IChartApi, asked };
}

describe('TimeViewport', () => {
  let frames: (FrameRequestCallback | null)[] = [];
  const nextFrame = () => {
    const due = frames;
    frames = [];
    for (const callback of due) callback?.(0);
  };

  beforeEach(() => {
    frames = [];
    vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
      frames.push(callback);
      return frames.length;
    });
    vi.stubGlobal('cancelAnimationFrame', (id: number) => {
      if (id > 0) frames[id - 1] = null;
    });
  });
  afterEach(() => vi.unstubAllGlobals());

  it('counts each scroll within a frame from the range asked for last', () => {
    const { chart, asked } = fakeChart({ from: 800, to: 1_000 });
    const viewport = new TimeViewport(chart);
    viewport.set({ from: 790, to: 990 });
    expect(viewport.range()).toEqual({ from: 790, to: 990 });
    nextFrame();
    // Applied by the library by then: its own range is the current one again.
    expect(viewport.range()).toEqual({ from: 800, to: 1_000 });
    expect(asked).toEqual([{ from: 790, to: 990 }]);
  });

  it('moves a range asked for in this frame by the bars added on the left, and asks for it again', () => {
    const { chart, asked } = fakeChart({ from: 800, to: 1_000 });
    const viewport = new TimeViewport(chart);
    viewport.set({ from: 790, to: 990 });
    viewport.shift(1_000);
    expect(asked).toEqual([
      { from: 790, to: 990 },
      { from: 1_790, to: 1_990 },
    ]);
    expect(viewport.range()).toEqual({ from: 1_790, to: 1_990 });
  });

  it('counts a scroll after the bars were added from the moved range', () => {
    const { chart, asked } = fakeChart({ from: 800, to: 1_000 });
    const viewport = new TimeViewport(chart);
    viewport.set({ from: 790, to: 990 });
    viewport.shift(1_000);
    const range = viewport.range();
    if (!range) throw new Error('no range');
    viewport.set({ from: range.from - 10, to: range.to - 10 });
    expect(asked.at(-1)).toEqual({ from: 1_780, to: 1_980 });
  });

  it('asks for nothing when no range waits: the library keeps the view on its bars itself', () => {
    const { chart, asked } = fakeChart({ from: 800, to: 1_000 });
    const viewport = new TimeViewport(chart);
    viewport.shift(1_000);
    expect(asked).toEqual([]);
    viewport.set({ from: 790, to: 990 });
    nextFrame();
    viewport.shift(1_000);
    viewport.set({ from: 1_790, to: 1_990 });
    viewport.clear();
    viewport.shift(1_000);
    expect(asked).toEqual([
      { from: 790, to: 990 },
      { from: 1_790, to: 1_990 },
    ]);
  });

  it('asks for nothing when no bars were added', () => {
    const { chart, asked } = fakeChart({ from: 800, to: 1_000 });
    const viewport = new TimeViewport(chart);
    viewport.set({ from: 790, to: 990 });
    viewport.shift(0);
    expect(asked).toEqual([{ from: 790, to: 990 }]);
  });
});
