/**
 * The text sizes offered, in the settings dialog's Text tab and a Text's floating toolbar (D5a)
 * (provisional, docs/SPEC.md §11).
 */
export const TEXT_SIZES: readonly number[] = [10, 11, 12, 14, 16, 20, 24, 28, 32, 40];

/**
 * A Fib tool's Font size (D7a), for its labels and text: 8 to 24 as TradingView's list shows them
 * in its Help Center's GIF of typing on a retracement (May 2024), which ends there, to scroll;
 * the ones after 24 are the text sizes' above (provisional, docs/SPEC.md §11).
 */
export const FIB_SIZES: readonly number[] = [8, 10, 11, 12, 14, 16, 18, 20, 22, 24, 28, 32, 40];

/**
 * The sizes to choose from of `sizes`, smallest first, with a drawing's own when it isn't one of
 * them.
 */
export function textSizeChoices(size: number, sizes: readonly number[] = TEXT_SIZES): number[] {
  return [...new Set([...sizes, size])].sort((a, b) => a - b);
}
