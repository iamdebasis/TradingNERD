/**
 * What was typed or pasted in a price alert's Value, or NaN when it isn't a number (docs/SPEC.md
 * §4.53). The field writes prices as the rest of the app does, "77,000.50", a formula's below
 * zero with a true minus, so both read back. What a comma means:
 *
 * - Before a point, or one of several: between thousands wherever it is, so a digit added in the
 *   middle of "77,000.50" still reads as the number it makes, and so does "1,00,000".
 * - Alone, after one to three digits and with three behind it: between thousands, "77,000".
 * - Alone anywhere else: a decimal comma, "1,5" and "0,001", unless more digits follow it than
 *   the symbol has decimals: "79,5531" where prices have none is 795,531.
 *
 * TradingView doesn't say how its own field reads one (provisional, §11).
 */
export function readValue(typed: string, precision: number): number {
  const text = typed.trim().replace('−', '-');
  if (text === '') return Number.NaN;
  const point = text.indexOf('.');
  if (point >= 0 && text.lastIndexOf(',') > point) return Number.NaN;
  const [whole = '', behind, ...more] = text.split(',');
  if (point < 0 && behind !== undefined && more.length === 0) {
    const small = /^-?0*$/.test(whole);
    const thousands = /^-?\d{1,3}$/.test(whole) && behind.length === 3;
    if (small || (!thousands && behind.length <= precision)) return Number(`${whole}.${behind}`);
  }
  return Number(text.replaceAll(',', ''));
}
