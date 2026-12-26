/**
 * A logarithmic price scale's own units (docs/SPEC.md §6.28, D7f): Lightweight Charts' formula,
 * and TradingView's, whose published charts give the same numbers to their last decimal (an
 * ETHBTC retracement's four levels to 8 decimals, SPEC §4.50). A price goes in as the common
 * logarithm of the price plus a tiny offset, so a price of 0 has a place; a price below 0 mirrors
 * the one above it.
 */

/** The offset's decimals on a scale that shows a span of 1 or more: 0.0001. */
const LOG_DIGITS = 4;
/** What the library takes for 0. */
const ZERO = 1e-15;

/**
 * The offset's decimals for the span of prices a scale shows: four, and below a span of 1 as many
 * more as the span has before its first digit (ETHBTC's 0.13 gives five). The library works it
 * out while the scale auto-scales, and keeps it while it doesn't.
 */
export function logDigits(span: number): number {
  const width = Math.abs(span);
  if (!(width >= ZERO) || width >= 1) return LOG_DIGITS;
  return LOG_DIGITS + Math.ceil(Math.abs(Math.log10(width)));
}

/** A price in a logarithmic scale's units, whose offset has `digits` decimals. */
export function toLogUnits(price: number, digits: number): number {
  const size = Math.abs(price);
  if (size < ZERO) return 0;
  return Math.sign(price) * (Math.log10(size + 10 ** -digits) + digits);
}

/** The price at a place in a logarithmic scale's units: toLogUnits' other way. */
export function fromLogUnits(units: number, digits: number): number {
  const size = Math.abs(units);
  if (size < ZERO) return 0;
  return Math.sign(units) * (10 ** (size - digits) - 10 ** -digits);
}
