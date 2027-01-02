import type { PriceFormat, Resolution } from '@tradingnerd/core';

/** TradingView prints negative numbers with a true minus sign, not a hyphen. */
const MINUS = '−';

/** The places in a whole number's digits where a comma goes, every three from the right. */
const THOUSANDS = /\B(?=(\d{3})+(?!\d))/g;

/**
 * A number's text with a comma between its thousands, as TradingView writes every price since
 * early 2024 in English ("O79,658", "0.5 (76,319.67)"; docs/SPEC.md §4.53): "−3040.00" →
 * "−3,040.00". The digits after the point, a unit and an exponent stay as they are ("2.65T",
 * "389708.705132938" → "389,708.705132938", "1e+21"), and so does a text grouped already.
 */
export function groupThousands(text: string): string {
  return text.replace(/^(\D*)(\d+)/, (_, sign: string, digits: string) => {
    return `${sign}${digits.replace(THOUSANDS, ',')}`;
  });
}

/** Thousands, millions, billions and trillions. */
const UNITS = [
  { size: 1e3, suffix: 'K' },
  { size: 1e6, suffix: 'M' },
  { size: 1e9, suffix: 'B' },
  { size: 1e12, suffix: 'T' },
] as const;

/** "1.80" → "1.8", "142.00" → "142". */
const trimZeros = (text: string) => (text.includes('.') ? text.replace(/\.?0+$/, '') : text);

/** Whether a formatted value shows nothing but zeros: such a one has no sign. */
const showsZero = (text: string) => !/[1-9]/.test(text);

/**
 * A value in thousands, millions, billions or trillions with at most two decimals, trailing
 * zeros dropped: "2.65T", "758.92B", "213.6B", "142M" (TradingView's market caps, measured from
 * the user's screenshots). The unit is the largest the value shows at least 1 of once rounded,
 * so 999.999M reads "1B"; past 999T it has commas, "1,333T" (provisional, §11). An indicator's
 * Precision may ask for other than two decimals.
 */
export function formatVolume(value: number, decimals = 2): string {
  const size = Math.abs(value);
  let text = trimZeros(size.toFixed(decimals));
  for (const unit of UNITS) {
    const scaled = (size / unit.size).toFixed(decimals);
    if (Number(scaled) >= 1) text = `${groupThousands(trimZeros(scaled))}${unit.suffix}`;
  }
  return value < 0 && !showsZero(text) ? `${MINUS}${text}` : text;
}

/**
 * A volume as a volume profile's rows write it (D9c; docs/SPEC.md §4.60): "5.46 K", "56.2 M", at most
 * two decimals, a thin space before its unit; a whole number under a thousand, "613".
 */
export function formatRowVolume(value: number): string {
  const whole = Math.round(value);
  if (whole < 1_000) return String(whole);
  const text = formatVolume(value < 1_000 ? whole : value);
  return `${text.slice(0, -1)}\u2009${text.slice(-1)}`;
}

/** A price in the symbol's format: its decimals, or thousands to trillions for market caps. */
export function formatValue(value: number, precision: number, format?: PriceFormat): string {
  return format === 'volume' ? formatVolume(value) : formatPrice(value, precision);
}

/** A signed change in the symbol's format: "+0.0106", "−18.03B". */
export function formatSignedValue(value: number, precision: number, format?: PriceFormat): string {
  if (format !== 'volume') return formatSignedPrice(value, precision);
  const text = formatVolume(Math.abs(value));
  if (showsZero(text)) return text;
  return `${value < 0 ? MINUS : '+'}${text}`;
}

const WEEKDAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const pad2 = (n: number) => String(n).padStart(2, '0');

/** A price with the symbol's fixed number of decimals, its thousands grouped: 1.2955, 79,658.10. */
export function formatPrice(value: number, precision: number): string {
  const text = groupThousands(Math.abs(value).toFixed(precision));
  return value < 0 && !showsZero(text) ? `${MINUS}${text}` : text;
}

/** A signed change: "+0.0106", "−1,021.60", "0.0000". */
export function formatSignedPrice(value: number, precision: number): string {
  const text = formatPrice(value, precision);
  return value > 0 && !showsZero(text) ? `+${text}` : text;
}

/** A signed percentage with two decimals: "+2.76%", "−1.24%", "0.00%", "+2,082.19%". */
export function formatSignedPercent(value: number): string {
  return `${formatSignedPrice(value, 2)}%`;
}

/**
 * Crosshair time label on the time axis, all in UTC like TradingView's crypto charts:
 * "Thu 08 Dec '22" for daily and weekly bars, "Thu 08 Dec '22  14:35" intraday (with seconds
 * for second bars), and "Dec '22" for monthly bars.
 */
export function formatCrosshairTime(epochSeconds: number, resolution: Resolution): string {
  const date = new Date(epochSeconds * 1000);
  const year = `'${pad2(date.getUTCFullYear() % 100)}`;
  const month = MONTHS[date.getUTCMonth()] ?? '';
  if (resolution.unit === 'month') return `${month} ${year}`;
  const day = `${WEEKDAYS[date.getUTCDay()]} ${pad2(date.getUTCDate())} ${month} ${year}`;
  if (resolution.unit === 'day' || resolution.unit === 'week') return day;
  const clock = `${pad2(date.getUTCHours())}:${pad2(date.getUTCMinutes())}`;
  return resolution.unit === 'second' || resolution.unit === 'tick'
    ? `${day}  ${clock}:${pad2(date.getUTCSeconds())}`
    : `${day}  ${clock}`;
}

/**
 * A date as a Position forecast's labels write it (D9b; docs/SPEC.md §4.59): "2024-01-12" on daily
 * bars and longer, and intraday with its time, `spaces` between them, "2026-05-10  21:55" (with
 * seconds for second and tick bars: ours).
 */
export function formatIsoTime(
  epochSeconds: number,
  resolution: Resolution,
  spaces: number,
): string {
  const iso = new Date(epochSeconds * 1000).toISOString();
  const [day = '', rest = ''] = iso.split('T');
  const { unit } = resolution;
  if (unit === 'day' || unit === 'week' || unit === 'month') return day;
  const clock = rest.slice(0, unit === 'second' || unit === 'tick' ? 8 : 5);
  return `${day}${' '.repeat(spaces)}${clock}`;
}

/** A tick bar's time on the time axis: its first trade's clock time, "16:09:54" (UTC). */
export function formatTickMark(epochMs: number): string {
  const date = new Date(epochMs);
  return `${pad2(date.getUTCHours())}:${pad2(date.getUTCMinutes())}:${pad2(date.getUTCSeconds())}`;
}

/**
 * Time left until the bar closes, as on TradingView's price label: "00:45" under an hour,
 * "07:50:06" under a day, "3d 07:50:06" beyond.
 */
export function formatCountdown(remainingMs: number): string {
  const total = Math.max(0, Math.floor(remainingMs / 1000));
  const days = Math.floor(total / 86_400);
  const hours = Math.floor((total % 86_400) / 3_600);
  const minutes = Math.floor((total % 3_600) / 60);
  const seconds = total % 60;
  if (days > 0) return `${days}d ${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
  if (hours > 0) return `${pad2(hours)}:${pad2(minutes)}:${pad2(seconds)}`;
  return `${pad2(minutes)}:${pad2(seconds)}`;
}
