import { drawPattern } from './barsPatternPaint';
import type { ForecastingParts } from './forecasting';
import { drawForecast } from './forecastPaint';
import { drawGhost } from './ghostFeedPaint';
import { drawSector } from './sectorPaint';

/** Painting D9b's four tools (docs/SPEC.md §6.37), each by its own module. */
export function drawForecasting(
  ctx: CanvasRenderingContext2D,
  parts: ForecastingParts,
  background: string,
): void {
  switch (parts.tool) {
    case 'position-forecast':
      drawForecast(ctx, parts, background);
      break;
    case 'bars-pattern':
      drawPattern(ctx, parts);
      break;
    case 'ghost-feed':
      drawGhost(ctx, parts);
      break;
    case 'sector':
      drawSector(ctx, parts);
      break;
  }
}
