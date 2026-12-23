import { describe, expect, it, vi } from 'vitest';
import { DrawingLayer, type DrawingLayerHost } from './DrawingLayer';

/**
 * Where a pane's drawings are painted among the library's layers (docs/SPEC.md §6.24): its
 * 'bottom' layer goes under the grid, its 'normal' layer after it, every source's background
 * before every source's own drawing, and its 'top' layer over everything (lightweight-charts
 * 5.2.1, PaneWidget's paint).
 */
describe('the drawing layer among the chart’s layers', () => {
  it('paints the drawings under the bars over the grid and under every series, the rest over them', () => {
    const layer = new DrawingLayer({} as DrawingLayerHost);
    const paint = vi
      .spyOn(layer as unknown as { drawPane(target: unknown, under: boolean): void }, 'drawPane')
      .mockImplementation(() => {});
    const [under, over] = layer.paneViews();
    const target = {} as never;
    // Under the bars: the 'normal' layer's background pass, as TradingView's picture hides the
    // grid with the candles over it (its blog, June 2022; D5d2).
    expect(under?.zOrder?.()).toBe('normal');
    under?.renderer()?.draw(target);
    expect(paint).not.toHaveBeenCalled();
    under?.renderer()?.drawBackground?.(target);
    expect(paint).toHaveBeenCalledWith(target, true);
    // Over the bars, with every handle and the selecting box.
    expect(over?.zOrder?.()).toBe('top');
    expect(over?.renderer()?.drawBackground).toBeUndefined();
    over?.renderer()?.draw(target);
    expect(paint).toHaveBeenLastCalledWith(target, false);
    expect(paint).toHaveBeenCalledTimes(2);
  });
});
