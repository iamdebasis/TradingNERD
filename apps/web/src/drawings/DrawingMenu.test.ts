import { type Drawing, newDrawing } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import type { PopupMenuEntry, PopupMenuItem } from '../watchlist/PopupMenu';
import { drawingEntries } from './DrawingMenu';
import type { TemplatesState } from './templateStore';

const templates: TemplatesState = { status: 'ready', tools: {}, loadError: null, saveError: null };
const text = newDrawing('t', 'text', [{ time: 600, price: 10 }]);
const line = newDrawing('a', 'trend-line', [
  { time: 600, price: 10 },
  { time: 660, price: 11 },
]);
const chart = {
  drawingAnchored: (drawing: Drawing, on: boolean): Drawing | null => ({
    ...drawing,
    anchored: on ? { x: 0.5, y: 0.5 } : null,
  }),
};

/** The labels of a menu's rows, "—" for each dividing line. */
const labels = (entries: readonly PopupMenuEntry[]) =>
  entries.map((entry) =>
    entry === 'separator' ? '—' : 'label' in entry ? (entry as PopupMenuItem).label : 'custom',
  );

const entriesOf = (chosen: Drawing[], withChart = true) =>
  drawingEntries({
    chosen,
    prefs: { lockAll: false },
    templates,
    resolution: null,
    chart: withChart ? chart : undefined,
    onSelect: () => {},
    onSettings: () => {},
  });

describe('the drawings’ menu for a Text (D5a)', () => {
  it('has Anchor in its own section before Lock, as TradingView’s table menu has it', () => {
    const rows = labels(entriesOf([text]));
    const at = rows.indexOf('Anchor');
    expect(rows.slice(at - 1, at + 3)).toEqual(['—', 'Anchor', '—', 'Lock']);
  });

  it('checks Anchor while the Text is anchored', () => {
    const anchor = (drawing: Drawing) =>
      entriesOf([drawing]).find(
        (entry): entry is PopupMenuItem =>
          entry !== 'separator' && 'label' in entry && entry.label === 'Anchor',
      );
    expect(anchor(text)?.icon).toBeUndefined();
    expect(anchor({ ...text, anchored: { x: 0.2, y: 0.4 } })?.icon).toBeDefined();
  });

  it('has no Anchor for a tool that can’t be anchored, or without the chart', () => {
    expect(labels(entriesOf([line]))).not.toContain('Anchor');
    expect(labels(entriesOf([text], false))).not.toContain('Anchor');
    expect(labels(entriesOf([text, line]))).not.toContain('Anchor');
  });
});
