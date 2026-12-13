/**
 * Toolbar and menu icons, traced from the reference screenshots at 2× (docs/reference/02 and
 * 03): 1 px strokes in currentColor, drawn on whole and half pixels so they stay crisp.
 */

/** Two hollow candles, as inside the symbol pill. Sized to the pill's 24 px inner capsule. */
export function CandlesIcon() {
  return (
    <svg width="12" height="24" viewBox="0 0 12 24" fill="none" stroke="currentColor" aria-hidden>
      <rect x="0.5" y="8.5" width="4" height="8" rx="0.5" />
      <path d="M2.5 6v2M2.5 17v2" />
      <rect x="7.5" y="9.5" width="4" height="6" rx="0.5" />
      <path d="M9.5 7v2M9.5 16v2" />
    </svg>
  );
}

/** The interval menu's ⌄. */
export function ChevronDownIcon() {
  return (
    <svg
      width="8"
      height="5"
      viewBox="0 0 8 5"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M0.5 0.5 4 4l3.5-3.5" />
    </svg>
  );
}

/**
 * A section header's caret, up while the section is open: TradingView's, fitted at 2× in the
 * user's screenshot of its interval menu (docs/reference/03): its apex 4.53 px into a 9.5 × 6 px
 * box, its arms 3.69 px out and 3.19 px down, 1.03 px wide with round ends. While the section is
 * shut it turns over about its own middle (ours, provisional §11: no screenshot of a shut one).
 */
export function CaretIcon({ open }: { open: boolean }) {
  return (
    <svg
      width="9.5"
      height="6"
      viewBox="0 0 9.5 6"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.03125"
      strokeLinecap="round"
      strokeLinejoin="round"
      style={
        open ? undefined : { transform: 'rotate(180deg)', transformOrigin: '4.53125px 3.15625px' }
      }
      aria-hidden
    >
      <path d="M0.84375 4.75 4.53125 1.5625 8.21875 4.75" />
    </svg>
  );
}

/**
 * A plus, 17 px across. The interval menu's "Add custom interval…" draws it 1.25 px wide
 * (TradingView's, measured at 2× in docs/reference/03: 78, 219, 219, 78 across each bar);
 * Symbol Search's and the alerts panel's keep 1 px (not measured yet).
 */
export function PlusIcon({ weight = 1 }: { weight?: number }) {
  return (
    <svg
      width="17"
      height="17"
      viewBox="0 0 17 17"
      fill="none"
      stroke="currentColor"
      strokeWidth={weight}
      aria-hidden
    >
      <path d="M8.5 0v17M0 8.5h17" />
    </svg>
  );
}

/** The favorite star's center in its 16.5 × 16 px box. */
const STAR_X = 8.53125;
const STAR_Y = 8.03125;

/** A five-point star, one point up, its inner corners half as far from the center as its points. */
function starPath(radius: number): string {
  const corners = Array.from({ length: 10 }, (_, i) => {
    const angle = ((36 * i - 90) * Math.PI) / 180;
    const r = i % 2 === 0 ? radius : radius / 2;
    const x = Math.round((STAR_X + r * Math.cos(angle)) * 1e4) / 1e4;
    const y = Math.round((STAR_Y + r * Math.sin(angle)) * 1e4) / 1e4;
    return `${x} ${y}`;
  });
  return `M${corners.join(' ')}z`;
}

/** A favorite's star: points 8 px out (TradingView's, fitted). */
const FILLED_STAR = starPath(8);
/** The same star 7.25 px out, so a 1 px outline keeps about its size (ours, provisional §11). */
const OUTLINED_STAR = starPath(7.25);

/**
 * The favorite star, filled on a favorite, outlined otherwise: TradingView's, fitted at 2× in the
 * user's screenshot of its interval menu (docs/reference/03), fuller than a regular star, its
 * center 8.53 px in and 8.03 px down a 16.5 × 16 px box (docs/SPEC.md §7.8).
 */
export function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      width="16.5"
      height="16"
      viewBox="0 0 16.5 16"
      fill={filled ? 'currentColor' : 'none'}
      stroke={filled ? 'none' : 'currentColor'}
      strokeLinejoin="round"
      aria-hidden
    >
      <path d={filled ? FILLED_STAR : OUTLINED_STAR} />
    </svg>
  );
}

export function CloseIcon() {
  return (
    <svg
      width="10"
      height="10"
      viewBox="0 0 10 10"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      aria-hidden
    >
      <path d="m1.5 1.5 7 7m0-7-7 7" />
    </svg>
  );
}

/** "Gestures": two fingers swiping sideways. */
export function GesturesIcon() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M6.5 10.5V4a1.25 1.25 0 0 1 2.5 0v5.5M9 9.5V5.25a1.25 1.25 0 0 1 2.5 0V10.5" />
      <path d="M3 14.5h12M5 12.5l-2 2 2 2M13 12.5l2 2-2 2" />
    </svg>
  );
}

/**
 * "Settings": TradingView's hexagon with a circle in it (its top bar, from a screenshot), 28 px
 * like its other toolbar icons.
 */
export function SettingsIcon() {
  return (
    <svg
      width="28"
      height="28"
      viewBox="0 0 28 28"
      fill="none"
      stroke="currentColor"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M9.5 5.5h9l4.5 8.5-4.5 8.5h-9L5 14z" />
      <circle cx="14" cy="14" r="3.5" />
    </svg>
  );
}
