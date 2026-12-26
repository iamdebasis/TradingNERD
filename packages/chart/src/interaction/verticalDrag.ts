import type { IChartApi, ISeriesApi, SeriesType } from 'lightweight-charts';
import { type PriceAxis, readPriceAxis } from '../priceAxis';

/** Vertical travel (px) before a drag counts as moving the price scale. */
const THRESHOLD_PX = 8;
/** …and it must be at least this steep (|dy| ≥ |dx| × ratio), so horizontal pans stay auto. */
const MIN_STEEPNESS = 0.5;

/** The pane at a chart y: its scale's series, the y inside it, and its height. */
export type PaneLookup = (
  y: number,
) => { series: ISeriesApi<SeriesType>; y: number; height: number } | null;

/**
 * TradingView switches auto-scale off when you drag the chart up or down, and the prices follow
 * the pointer. Lightweight Charts ignores vertical drags while auto-scale is on, so the first
 * such drag is handled here, in whichever pane it starts. Once auto-scale is off, the library's
 * own drag takes over. Double-clicking the price axis (or Alt+R) turns auto-scale back on.
 */
export function installVerticalDrag(
  chart: IChartApi,
  paneAt: PaneLookup,
  /** A press something else took (a drawing being drawn or dragged): left alone. */
  isTaken: (event: PointerEvent) => boolean = () => false,
): () => void {
  const element = chart.chartElement();

  const onPointerDown = (down: PointerEvent) => {
    if (down.button !== 0 || !down.isPrimary || isTaken(down)) return;
    // A pane separator's handle (the library's, with its resize cursor) resizes panes instead.
    if (down.target instanceof HTMLElement && down.target.style.cursor === 'row-resize') return;
    const box = element.getBoundingClientRect();
    const x = down.clientX - box.left;
    const target = paneAt(down.clientY - box.top);
    // The axes scale, not pan.
    if (!target || x < 0 || x > chart.paneSize(0).width) return;
    const { series } = target;
    const pane = { height: target.height };
    const scale = series.priceScale();
    if (!scale.options().autoScale) return;

    let start: { axis: PriceAxis; perPixel: number } | null = null;
    let libraryDragStarted = false;
    const onMove = (move: PointerEvent) => {
      // Lightweight Charts starts its own drag on the first move (pointer events fire before
      // the mouse events it listens to). Engaging only after that keeps it from also scrolling
      // the price scale, which would move prices twice as fast.
      if (!libraryDragStarted) {
        libraryDragStarted = true;
        return;
      }
      const dy = move.clientY - down.clientY;
      if (!start) {
        const dx = move.clientX - down.clientX;
        if (Math.abs(dy) < THRESHOLD_PX || Math.abs(dy) < Math.abs(dx) * MIN_STEEPNESS) return;
        // The scale's units per pixel (prices, or their logarithms on a logarithmic one), from
        // the chart's own mapping, which leaves room for the scale margins.
        const axis = readPriceAxis(series, pane.height);
        const top = series.coordinateToPrice(0);
        const bottom = series.coordinateToPrice(pane.height);
        if (!axis || top === null || bottom === null) return;
        start = { axis, perPixel: (axis.toUnits(top) - axis.toUnits(bottom)) / pane.height };
        scale.setAutoScale(false);
      }
      // The price that was under the pointer stays under it.
      const shift = dy * start.perPixel;
      const { range, setRange } = start.axis;
      setRange({ from: range.from + shift, to: range.to + shift });
    };
    const onEnd = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onEnd);
      window.removeEventListener('pointercancel', onEnd);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onEnd);
    window.addEventListener('pointercancel', onEnd);
  };

  element.addEventListener('pointerdown', onPointerDown, { capture: true });
  return () => element.removeEventListener('pointerdown', onPointerDown, { capture: true });
}
