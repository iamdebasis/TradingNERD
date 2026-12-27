import type { Drawing, DrawingsChange } from '@tradingnerd/core';

/**
 * What the gateway has of each symbol's drawings, as far as this page can tell, so the last save
 * as the page closes carries only what changed (docs/SPEC.md §4.51). Drawings are never changed
 * in place, so one is the same as long as it's the same object. A save that was sent and hasn't
 * been answered may have been made or not: what it changed counts as unknown until one is.
 */
export class GatewayCopy {
  /** Per symbol, by id: the drawing the gateway surely has, or null when that isn't known. */
  private readonly symbols = new Map<string, Map<string, Drawing | null>>();

  /** The gateway gave these, or answered that it saved them. */
  has(symbol: string, drawings: readonly Drawing[]): void {
    this.symbols.set(symbol, new Map(drawings.map((drawing) => [drawing.id, drawing])));
  }

  /** A save of these is on its way. */
  sending(symbol: string, drawings: readonly Drawing[]): void {
    const known = this.symbols.get(symbol);
    const next = new Map<string, Drawing | null>();
    for (const id of known?.keys() ?? []) next.set(id, null);
    for (const drawing of drawings) {
      next.set(drawing.id, known?.get(drawing.id) === drawing ? drawing : null);
    }
    this.symbols.set(symbol, next);
  }

  /** What makes the gateway's drawings of the symbol these, or null when they surely are. */
  change(symbol: string, drawings: readonly Drawing[]): DrawingsChange | null {
    const known = this.symbols.get(symbol);
    const changed = drawings.filter((drawing) => known?.get(drawing.id) !== drawing);
    const left = new Set(drawings.map((drawing) => drawing.id));
    const removed = [...(known?.keys() ?? [])].filter((id) => !left.has(id));
    if (changed.length === 0 && removed.length === 0) return null;
    return { symbol, drawings: changed, removed };
  }
}
