import { trace, withAlpha } from './paint';
import type { SectorParts } from './sector';

/**
 * Painting TradingView's Sector (docs/SPEC.md §6.37, §7.8, D9b), from what `sector.ts` lays out: its
 * border, one stroke, so a see-through color is as deep where its sides meet; then its background
 * over the border's inner half, as its image has it, from one color at its centre to the other at
 * its arc in a straight line (measured, §4.59).
 */
export function drawSector(ctx: CanvasRenderingContext2D, parts: SectorParts): void {
  const { sides, runs, area, arc, colors, look } = parts;
  ctx.save();
  ctx.setLineDash([]);
  ctx.strokeStyle = look.color;
  ctx.lineWidth = look.width;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (const [a, b] of sides) {
    ctx.moveTo(a.x, a.y);
    ctx.lineTo(b.x, b.y);
  }
  for (const run of runs) trace(ctx, run);
  ctx.stroke();
  if (area) {
    const { centre, rx } = arc;
    const shade = ctx.createRadialGradient(centre.x, centre.y, 0, centre.x, centre.y, rx);
    shade.addColorStop(0, withAlpha(colors.from, 1));
    shade.addColorStop(1, withAlpha(colors.to, 1));
    ctx.fillStyle = shade;
    ctx.beginPath();
    trace(ctx, area);
    ctx.fill();
  }
  ctx.restore();
}
