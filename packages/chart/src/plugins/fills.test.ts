import { describe, expect, it, vi } from 'vitest';
import { FillPrimitive } from './FillPrimitive';

/**
 * An indicator's fills hang on a clear series of its own under its plots, so they're painted at
 * the indicator's place in the paint order (docs/SPEC.md §6.26): over the grid and what it stands
 * over, under its own lines. The clear series has no values, so their prices are the plot's.
 */
describe('an indicator’s fills among the chart’s layers', () => {
  const plot = { priceToCoordinate: (price: number) => 500 - price };

  it('paints its fills in turn with the series, not behind every one of them', () => {
    const fills = new FillPrimitive(plot as never);
    const paint = vi
      .spyOn(fills as unknown as { draw(target: unknown): void }, 'draw')
      .mockImplementation(() => {});
    const [view, ...others] = fills.paneViews();
    const target = {} as never;
    expect(others).toEqual([]);
    expect(view?.zOrder?.()).toBe('normal');
    expect(view?.renderer()?.drawBackground).toBeUndefined();
    view?.renderer()?.draw(target);
    expect(paint).toHaveBeenCalledWith(target);
  });

  it('places a fill by the plot’s prices, not by the clear series it hangs on', () => {
    const fills = new FillPrimitive(plot as never);
    const clear = { priceToCoordinate: () => null };
    fills.attached({ chart: {}, series: clear, requestUpdate: () => {} } as never);
    fills.update([{ id: 'zone', kind: 'levels', from: 30, to: 70, color: 'purple' }]);
    const rects: number[][] = [];
    const context = { fillStyle: '', fillRect: (...rect: number[]) => rects.push(rect) };
    fills
      .paneViews()[0]
      ?.renderer()
      ?.draw({
        useMediaCoordinateSpace: (paint: (scope: unknown) => void) =>
          paint({ context, mediaSize: { width: 800, height: 500 } }),
      } as never);
    expect(rects).toEqual([[0, 430, 800, 40]]);
  });
});
