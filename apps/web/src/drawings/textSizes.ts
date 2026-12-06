/**
 * The text sizes offered, in the settings dialog's Text tab and a Text's floating toolbar (D5a)
 * (provisional, docs/SPEC.md §11).
 */
export const TEXT_SIZES: readonly number[] = [10, 11, 12, 14, 16, 20, 24, 28, 32, 40];

/** The sizes to choose from, smallest first, with a drawing's own when it isn't one of them. */
export function textSizeChoices(size: number): number[] {
  return [...new Set([...TEXT_SIZES, size])].sort((a, b) => a - b);
}
