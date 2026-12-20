import { EMOJI_CATEGORIES, ICON_CATEGORIES } from '@tradingnerd/core';
import { describe, expect, it } from 'vitest';
import {
  OVERSCAN,
  PER_ROW,
  type PlacedSection,
  placeSections,
  ROW_HEIGHT,
  rowsShown,
  sectionHeight,
  TITLE_HEIGHT,
} from './IconsPanel';

/** A section of `count` items. */
const items = (count: number) => ({ items: Array.from({ length: count }, (_, i) => i) });

describe('the Icons panel list', () => {
  it('lays out each section with items under the one before, an empty one left out', () => {
    const { placed, height } = placeSections([items(0), items(10), items(9), items(1)]);
    expect(placed).toEqual([
      { count: 10, start: 0, top: 0, rows: 2 },
      { count: 9, start: 10, top: TITLE_HEIGHT + 2 * ROW_HEIGHT, rows: 1 },
      { count: 1, start: 19, top: 2 * TITLE_HEIGHT + 3 * ROW_HEIGHT, rows: 1 },
    ]);
    expect(height).toBe(3 * TITLE_HEIGHT + 4 * ROW_HEIGHT);
  });

  it("is as tall as its sections, the emojis' and the icons'", () => {
    const emojis = EMOJI_CATEGORIES.map(({ emojis }) => ({ items: emojis }));
    const icons = ICON_CATEGORIES.map(({ icons }) => ({ items: icons }));
    for (const sections of [emojis, icons]) {
      const { placed, height } = placeSections(sections);
      expect(height).toBe(
        sections.reduce((sum, { items }) => sum + sectionHeight(items.length), 0),
      );
      const last = placed[placed.length - 1] as PlacedSection;
      expect(last.start + last.count).toBe(
        sections.reduce((sum, { items }) => sum + items.length, 0),
      );
    }
  });

  it("draws the rows within the view and its overscan, a row's edge on the view's counting", () => {
    const section: PlacedSection = { count: 100, start: 0, top: 0, rows: 12 };
    const grid = TITLE_HEIGHT;
    // The view from the list's top: rows 0 to 4 within 0 to 190, the bottom edge's row not.
    expect(rowsShown(section, 0, grid + 5 * ROW_HEIGHT, -1)).toEqual([0, 1, 2, 3, 4]);
    expect(rowsShown(section, 0, grid + 5 * ROW_HEIGHT + 1, -1)).toEqual([0, 1, 2, 3, 4, 5]);
    // Further down: from row 3's bottom edge, row 3 not drawn.
    expect(rowsShown(section, grid + 4 * ROW_HEIGHT, grid + 6 * ROW_HEIGHT, -1)).toEqual([4, 5]);
    expect(rowsShown(section, grid + 4 * ROW_HEIGHT - 1, grid + 6 * ROW_HEIGHT, -1)).toEqual([
      3, 4, 5,
    ]);
    // Past its end and before its start: none.
    expect(rowsShown(section, grid + 12 * ROW_HEIGHT, grid + 20 * ROW_HEIGHT, -1)).toEqual([]);
    expect(rowsShown({ ...section, top: 5000 }, 0, 4000, -1)).toEqual([]);
  });

  it('keeps the row with the keys, wherever it is, in order', () => {
    const section: PlacedSection = { count: 100, start: 50, top: 1000, rows: 12 };
    const grid = 1000 + TITLE_HEIGHT;
    const view = [grid + 2 * ROW_HEIGHT, grid + 4 * ROW_HEIGHT] as const;
    expect(rowsShown(section, ...view, 50)).toEqual([0, 2, 3]);
    expect(rowsShown(section, ...view, 50 + 99)).toEqual([2, 3, 11]);
    expect(rowsShown(section, ...view, 50 + 2 * PER_ROW)).toEqual([2, 3]);
    // Another section's item: not this one's.
    expect(rowsShown(section, ...view, 49)).toEqual([2, 3]);
    expect(rowsShown(section, ...view, 150)).toEqual([2, 3]);
    expect(rowsShown(section, 0, 10, 60)).toEqual([1]);
  });

  it("draws a few rows of the emojis' 1,738 at once, not all", () => {
    const sections = EMOJI_CATEGORIES.map(({ emojis }) => ({ items: emojis }));
    const { placed, height } = placeSections(sections);
    // The panel's list at its most, 680 - 47 - 48: its view and the rows past it.
    const view = 585;
    let most = 0;
    for (let top = 0; top <= height - view; top += 7) {
      const drawn = placed.reduce(
        (sum, section) => sum + rowsShown(section, top - OVERSCAN, top + view + OVERSCAN, 0).length,
        0,
      );
      most = Math.max(most, drawn);
    }
    expect(most).toBeLessThanOrEqual(Math.ceil((view + 2 * OVERSCAN) / ROW_HEIGHT) + 2);
    expect(most * PER_ROW).toBeLessThan(260);
  });
});
