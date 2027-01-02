import type { Pt } from './geometry';
import { type LineLook, snapToDevice, strokePath, strokeSegments } from './paint';
import type { ProfileParts } from './profileRows';
import { type VolumeParts, waitingLines } from './volume';
import type { VwapParts } from './vwapLines';

/**
 * Painting TradingView's Anchored VWAP and volume profiles (docs/SPEC.md §6.38, §7.8, D9c), from what
 * vwapLines.ts and profileRows.ts lay out.
 */

/** The lines of one that's waiting: grey, 1 px, as a Bars pattern's while it's placed. */
const WAITING: LineLook = { color: '#808080', width: 1, lineStyle: 'solid' };
/** Between two rows, CSS px: a row ends this far over the next one down. */
const ROW_GAP = 1;

export function drawVolume(
  ctx: CanvasRenderingContext2D,
  parts: VolumeParts,
  family: string,
): void {
  switch (parts.tool) {
    case 'waiting':
      strokeSegments(ctx, waitingLines(parts), WAITING);
      break;
    case 'anchored-vwap':
      drawVwap(ctx, parts);
      break;
    case 'profile':
      drawProfile(ctx, parts, family);
      break;
  }
}

function drawVwap(ctx: CanvasRenderingContext2D, { background, lines }: VwapParts): void {
  if (background) {
    ctx.save();
    ctx.fillStyle = background.color;
    for (const area of background.areas) {
      ctx.beginPath();
      for (const [i, { x, y }] of area.entries()) {
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.closePath();
      ctx.fill();
    }
    ctx.restore();
  }
  for (const { chains, look } of lines) for (const chain of chains) drawChain(ctx, chain, look);
}

/** A line of one point, a VWAP's on its anchor's bar alone, is a dot as wide as it. */
function drawChain(ctx: CanvasRenderingContext2D, chain: readonly Pt[], look: LineLook): void {
  const [only, ...rest] = chain;
  if (!only) return;
  if (rest.length > 0) {
    strokePath(ctx, chain, false, look);
    return;
  }
  ctx.save();
  ctx.fillStyle = look.color;
  ctx.beginPath();
  ctx.arc(only.x, only.y, Math.max(1, look.width), 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

/** Its box, its level lines, its rows over them, its developing lines, then its words. */
function drawProfile(ctx: CanvasRenderingContext2D, parts: ProfileParts, family: string): void {
  const { box, boxColor, lines, pieces, developing, texts, font } = parts;
  const { a: sx, d: sy } = ctx.getTransform();
  const across = (x: number) => Math.round(x * sx);
  const along = (y: number) => Math.round(y * sy);
  const fill = (left: number, top: number, right: number, bottom: number, color: string) => {
    ctx.fillStyle = color;
    ctx.fillRect(left / sx, top / sy, (right - left) / sx, (bottom - top) / sy);
  };
  ctx.save();
  ctx.setLineDash([]);
  const [left, right] = [across(box.left), across(box.right)];
  fill(left, along(box.top), right, along(box.bottom), boxColor);
  ctx.restore();
  for (const line of lines) {
    const y = snapToDevice(line.y, sy, line.look.width);
    strokeSegments(
      ctx,
      [
        [
          { x: line.left, y },
          { x: line.right, y },
        ],
      ],
      line.look,
    );
  }
  ctx.save();
  const gap = Math.round(ROW_GAP * sy);
  for (const { left: from, right: to, top, bottom, color } of pieces) {
    const head = along(top);
    // A row thinner than its gap is a line one device pixel high.
    const foot = Math.max(head + 1, along(bottom) - gap);
    fill(across(from), head, across(to), foot, color);
  }
  ctx.restore();
  for (const { chains, look } of developing) {
    for (const chain of chains) {
      const sharp = chain.map(({ x, y }) => ({
        x: snapToDevice(x, sx, look.width),
        y: snapToDevice(y, sy, look.width),
      }));
      strokePath(ctx, sharp, false, look);
    }
  }
  if (!font) return;
  ctx.save();
  ctx.font = `${font.size}px ${family}`;
  ctx.fillStyle = font.color;
  ctx.textAlign = font.align;
  ctx.textBaseline = 'alphabetic';
  for (const { x, y, text } of texts) ctx.fillText(text, x, Math.round(y * sy) / sy);
  ctx.restore();
}
