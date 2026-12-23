import { describe, expect, it, vi } from 'vitest';
import { FillPrimitive } from './FillPrimitive';

/**
 * An indicator's fills among the library's layers: in its 'normal' layer's background pass, over
 * the grid and under every plot, as the drawings under the bars are, and so in the order the two
 * have always had (docs/SPEC.md §6.24, D5d2).
 */
describe('an indicator’s fills among the chart’s layers', () => {
  it('paints its fills over the grid and under every plot', () => {
    const fills = new FillPrimitive();
    const paint = vi
      .spyOn(fills as unknown as { draw(target: unknown): void }, 'draw')
      .mockImplementation(() => {});
    const [view] = fills.paneViews();
    const target = {} as never;
    expect(view?.zOrder?.()).toBe('normal');
    view?.renderer()?.draw(target);
    expect(paint).not.toHaveBeenCalled();
    view?.renderer()?.drawBackground?.(target);
    expect(paint).toHaveBeenCalledWith(target);
    expect(paint).toHaveBeenCalledTimes(1);
  });
});
