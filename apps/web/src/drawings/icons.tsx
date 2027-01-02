import type { CursorMode } from '@tradingnerd/chart';
import { type Drawing, type DrawingTool, iconOf, twemojiName } from '@tradingnerd/core';
import { type JSX, type ReactNode, useId } from 'react';

/**
 * The drawing tools' icons: ours, traced to the size and 1 px stroke of TradingView's in the
 * user's screenshot of 25 November (its own icons are its art). 28 px squares on whole and half
 * pixels, in currentColor; provisional until compared side by side (docs/SPEC.md §11).
 */

const line = {
  fill: 'none',
  stroke: 'currentColor',
  strokeLinecap: 'round',
  strokeLinejoin: 'round',
} as const;

function Icon({ children, size = 28 }: { children: ReactNode; size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 28 28" {...line} aria-hidden>
      {children}
    </svg>
  );
}

/** A line tool's point: a 2 px ring. */
const Point = ({ x, y }: { x: number; y: number }) => <circle cx={x} cy={y} r="2" />;

export function CrossIcon() {
  return (
    <Icon>
      <path d="M14.5 3v7.5M14.5 18.5V26M3 14.5h7.5M18.5 14.5H26" strokeLinecap="butt" />
    </Icon>
  );
}

export function DotIcon() {
  return (
    <Icon>
      <circle cx="14.5" cy="14.5" r="2.5" fill="currentColor" stroke="none" />
    </Icon>
  );
}

export function ArrowCursorIcon() {
  return (
    <Icon>
      <path d="M9.5 5.5v15.5l4.2-4.1 3.1 6.6 2.6-1.2-3.1-6.6h5.7z" />
    </Icon>
  );
}

export function EraserIcon() {
  return (
    <Icon>
      <path d="M5.5 18.5 15 9l7 7-7.5 7.5H10.5z" />
      <path d="M10 14l7 7M14.5 23.5h9" />
    </Icon>
  );
}

export const CURSOR_ICONS: Record<CursorMode, () => JSX.Element> = {
  cross: CrossIcon,
  dot: DotIcon,
  arrow: ArrowCursorIcon,
  eraser: EraserIcon,
};

export function TrendLineIcon() {
  return (
    <Icon>
      <path d="M6.9 21.1 21.1 6.9" />
      <Point x={5.5} y={22.5} />
      <Point x={22.5} y={5.5} />
    </Icon>
  );
}

export function RayIcon() {
  return (
    <Icon>
      <path d="M7.9 20.1l5.2-5.2M15.9 12.1l8.6-8.6" />
      <Point x={6.5} y={21.5} />
      <Point x={14.5} y={13.5} />
    </Icon>
  );
}

export function InfoLineIcon() {
  return (
    <Icon>
      <path d="M6.9 21.1 21.1 6.9" />
      <Point x={5.5} y={22.5} />
      <Point x={22.5} y={5.5} />
      <rect x="16.5" y="17.5" width="9" height="7" rx="2.5" />
    </Icon>
  );
}

export function ExtendedLineIcon() {
  return (
    <Icon>
      <path d="M4 25l5.6-5.6M12.4 16.6l5.2-5.2M20.4 8.6 25 4" />
      <Point x={11} y={18} />
      <Point x={19} y={10} />
    </Icon>
  );
}

export function TrendAngleIcon() {
  return (
    <Icon>
      <path d="M6.9 21.1 21.1 6.9M7.5 22.5h17" />
      <path d="M15.5 22.5a10 10 0 0 0-2.9-7.1" />
      <Point x={5.5} y={22.5} />
      <Point x={22.5} y={5.5} />
    </Icon>
  );
}

export function HorizontalLineIcon() {
  return (
    <Icon>
      <path d="M4 14.5h8.5M16.5 14.5H25" strokeLinecap="butt" />
      <Point x={14.5} y={14.5} />
    </Icon>
  );
}

export function HorizontalRayIcon() {
  return (
    <Icon>
      <path d="M9 14.5h16.5" strokeLinecap="butt" />
      <Point x={7} y={14.5} />
    </Icon>
  );
}

export function VerticalLineIcon() {
  return (
    <Icon>
      <path d="M14.5 4v8.5M14.5 16.5V25" strokeLinecap="butt" />
      <Point x={14.5} y={14.5} />
    </Icon>
  );
}

export function CrossLineIcon() {
  return (
    <Icon>
      <path d="M14.5 3.5v9M14.5 16.5v9M3.5 14.5h9M16.5 14.5h9" strokeLinecap="butt" />
      <Point x={14.5} y={14.5} />
    </Icon>
  );
}

// The Fibonacci section's icons (D7a), traced from the user's screenshot of TradingView's Fib and
// Gann menu (24 December 2026, at 2x): each ring and line measured on its 28-unit grid
// (docs/SPEC.md §7.8).

export function FibRetracementIcon() {
  return (
    <Icon>
      <path d="M3 4.5h22M3 10.5h19.5M3 16.5h22M5.5 22.5H25" strokeLinecap="butt" />
      <Point x={24.5} y={10.5} />
      <Point x={3.5} y={22.5} />
    </Icon>
  );
}

export function FibExtensionIcon() {
  return (
    <Icon>
      <path d="M6.4 8.8 16.6 5.2M4.5 11.5v3" />
      <path d="M6.5 16.5H26M4 20.5h22M4 24.5h22" strokeLinecap="butt" />
      <Point x={18.5} y={4.5} />
      <Point x={4.5} y={9.5} />
      <Point x={4.5} y={16.5} />
    </Icon>
  );
}

export function FibChannelIcon() {
  return (
    <Icon>
      <path d="M7.3 11.6 20.7 4.4M7.3 18.6 22.5 10.5M5.5 26.5l17-9" />
      <Point x={22.5} y={3.5} />
      <Point x={5.5} y={12.5} />
      <Point x={5.5} y={19.5} />
    </Icon>
  );
}

// D7c's four, fitted to the same screenshot's pixels (docs/SPEC.md §7.8).

export function FibTimeZoneIcon() {
  return (
    <Icon>
      <path
        d="M5.5 3.5V8M5.5 12v12.5M14.5 3.5V17M14.5 21v3.5M19.5 3.5v21M24.5 3.5v21"
        strokeLinecap="butt"
      />
      <path d="m7.1 11.2.9 1.1M9.7 13.9l.8.9M12.2 16.4l.6.6" />
      <Point x={5.5} y={10} />
      <Point x={14.5} y={19} />
    </Icon>
  );
}

export function FibFanIcon() {
  return (
    <Icon>
      <path d="M4.5 1.5V21M6.5 23H26M4.5 10h11M17.5 12v11" strokeLinecap="butt" />
      <path d="m5.2 20.8 5.6-18.2M6 21.5l10-10M19 8.5l6-6M6.5 22.4l18.6-5.8" />
      <Point x={4.5} y={23} />
      <Point x={17.5} y={10} />
    </Icon>
  );
}

export function TrendFibTimeIcon() {
  return (
    <Icon>
      <path d="M11.5 23h3M16.5 1.5V21M20.5 1.5v22M24.5 1.5v22" strokeLinecap="butt" />
      <path d="m5.2 10.9 3.6 10.2" />
      <Point x={4.5} y={9} />
      <Point x={9.5} y={23} />
      <Point x={16.5} y={23} />
    </Icon>
  );
}

export function PitchfanIcon() {
  return (
    <Icon>
      <path d="M5.8 19.8 7.3 11M7.9 7l.6-3.8M6.3 20.4l8.2-15.3M7 20.4 23.8 3.7" />
      <path d="M7.3 21.1l15.2-8.2M7.7 21.6l8.2-1.2M21 19.5l3.5-.5M8.9 10.3l8.2 8.4" />
      <Point x={5.5} y={22} />
      <Point x={7.5} y={9} />
      <Point x={18.5} y={20} />
    </Icon>
  );
}

// D7d's four, fitted to TradingView's own images of its toolbar and menu (its Help Center's pages on
// each tool, 2025 and 2026; docs/SPEC.md §7.8).

export function FibCirclesIcon() {
  return (
    <Icon>
      <circle cx="14.5" cy="14.5" r="5" />
      <circle cx="14.5" cy="14.5" r="8" />
      <path
        d="M23.53 8.21A11 11 0 0 1 8.21 23.53M5.47 20.79A11 11 0 0 1 20.79 5.47"
        strokeLinecap="butt"
      />
      <Point x={22.5} y={6.5} />
      <Point x={6.5} y={22.5} />
    </Icon>
  );
}

export function FibSpiralIcon() {
  return (
    <Icon>
      <path d="M4.2 9.6C5.7 7.9 8.4 6 11.8 6c2.8 0 5 1.2 6.5 2.9" />
      <path d="M20.4 12.3c.3.9.4 1.8.4 2.6 0 4.2-3.8 7.7-7.7 7.7-3.7 0-6.2-2.6-6.2-5.8 0-2.4 1.7-5.2 4.8-5.2 1.4 0 4.2 1.2 4 4.5" />
      <path d="m15 15 3.1-3.1M20.9 9.1l2.6-2.6" />
      <Point x={13.5} y={16.5} />
      <Point x={19.5} y={10.5} />
    </Icon>
  );
}

export function FibArcsIcon() {
  return (
    <Icon>
      <path
        d="M18.47 9A5 5 0 1 1 8.53 9M22.49 9A9 9 0 0 1 15.49 18.28M11.51 18.28A9 9 0 0 1 4.51 9M26.49 9A13 13 0 1 1 .51 9"
        strokeLinecap="butt"
      />
      <Point x={13.5} y={9.5} />
      <Point x={13.5} y={18.5} />
    </Icon>
  );
}

export function FibWedgeIcon() {
  return (
    <Icon>
      <path
        d="M5.5 7.5v14M7.5 23.5h14M6 17.5a5.5 5.5 0 0 1 5.5 5.5M6 13.5a9.5 9.5 0 0 1 9.5 9.5M6 9.5A13.5 13.5 0 0 1 19.5 23"
        strokeLinecap="butt"
      />
      <Point x={5.5} y={5.5} />
      <Point x={5.5} y={23.5} />
      <Point x={23.5} y={23.5} />
    </Icon>
  );
}

// The Gann section's four (D7e), fitted to TradingView's own images of its toolbar the same way
// (its Help Center's pages on each tool, 2025 and 2026; docs/SPEC.md §7.8).

export function GannBoxIcon() {
  return (
    <Icon>
      <path
        d="M3.5 22.5v-19h19M24.5 5.5v19h-19M10.5 3.5v21M17.5 3.5v21M3.5 10.5h21M3.5 17.5h21"
        strokeLinecap="butt"
        strokeLinejoin="miter"
      />
      <Point x={3.5} y={24.5} />
      <Point x={24.5} y={3.5} />
    </Icon>
  );
}

export function GannSquareFixedIcon() {
  return (
    <Icon>
      <path
        d="M3.5 22.5v-19h21v21h-19M10.5 3.5v12M10.5 19.5v5M17.5 3.5v21M3.5 10.5h21M3.5 17.5h5M12.5 17.5h12"
        strokeLinecap="butt"
        strokeLinejoin="miter"
      />
      <path d="M4.9 23.1l4.2-4.2M11.9 16.1 24.3 3.7M4.1 22.6 9.8 4.2M5.4 23.9l18.3-5.7" />
      <path d="M3.5 3.5a21 21 0 0 1 21 21" strokeLinecap="butt" />
      <Point x={3.5} y={24.5} />
      <Point x={10.5} y={17.5} />
    </Icon>
  );
}

export function GannSquareIcon() {
  return (
    <Icon>
      <path
        d="M3.5 22.5v-19h19M24.5 5.5v19h-19M10.5 3.5v21M17.5 3.5v21M3.5 10.5h21M3.5 17.5h21"
        strokeLinecap="butt"
        strokeLinejoin="miter"
      />
      <path d="M4.9 23.1 23.1 4.9M4.1 22.6 9.8 4.2M5.4 23.9l18.3-5.7" />
      <path d="M3.5 3.5a21 21 0 0 1 21 21" strokeLinecap="butt" />
      <Point x={3.5} y={24.5} />
      <Point x={24.5} y={3.5} />
    </Icon>
  );
}

export function GannFanIcon() {
  return (
    <Icon>
      <path d="M5.8 20.5 8.5 3.6M6.4 20.7l7.5-15.4M7.3 21.6l15.3-7.4M7.5 22.2l16.9-2.7" />
      <path d="M6.9 21.1l7.2-7.2M16.9 11.1l6.9-6.9" />
      <Point x={5.5} y={22.5} />
      <Point x={15.5} y={12.5} />
    </Icon>
  );
}

// The chart patterns' six (D8a), traced from the user's screenshot of TradingView's Patterns menu
// (27 December 2026, 2×) and fitted to it pixel by pixel (docs/SPEC.md §7.8).

/** An XABCD pattern's points and the lines between them: its icon, and the Cypher's under its C. */
const FivePoints = () => (
  <>
    <path d="M5.8 20.5 8.2 7.5M9.5 7.2l2 3.6M14.1 11.3l4.8-3.6M20.9 8.4l2.2 9.2M6.6 20.9l4.8-6.8M14.2 13.6l7.6 4.8" />
    <Point x={5.5} y={22.5} />
    <Point x={8.5} y={5.5} />
    <Point x={12.5} y={12.5} />
    <Point x={20.5} y={6.5} />
    <Point x={23.5} y={19.5} />
  </>
);

export function XabcdPatternIcon() {
  return (
    <Icon>
      <FivePoints />
    </Icon>
  );
}

export function CypherPatternIcon() {
  return (
    <Icon>
      <FivePoints />
      <path
        d="M16 20.2v-.5a1 1 0 0 0-1-1h-1a2 2 0 0 0-2 2v1a2 2 0 0 0 2 2h1a1 1 0 0 0 1-1v-.5"
        strokeLinecap="butt"
      />
    </Icon>
  );
}

export function HeadAndShouldersIcon() {
  return (
    <Icon>
      <path d="M3.9 21.6l2.2-9.2M7.4 12.3l2.2 4.4M11 16.6l3-10.2M15 6.4l3 10.2M19.4 16.7l2.2-4.4M22.9 12.4l2.2 9.2" />
      <path d="M1 18.5h7.5M12.5 18.5h4M20.5 18.5H27" strokeLinecap="butt" />
      <Point x={3.5} y={23.5} />
      <Point x={6.5} y={10.5} />
      <Point x={10.5} y={18.5} />
      <Point x={14.5} y={4.5} />
      <Point x={18.5} y={18.5} />
      <Point x={22.5} y={10.5} />
      <Point x={25.5} y={23.5} />
    </Icon>
  );
}

export function AbcdPatternIcon() {
  return (
    <Icon>
      <path d="M4.9 20.5l2.2-11M8.9 8.9l10.2 10.2M20.9 18.5l2.2-11M9.5 7.3l12-1.6M6.5 22.3l12-1.6" />
      <Point x={4.5} y={22.5} />
      <Point x={7.5} y={7.5} />
      <Point x={20.5} y={20.5} />
      <Point x={23.5} y={5.5} />
    </Icon>
  );
}

export function TrianglePatternIcon() {
  return (
    <Icon>
      <path d="M3.2 20.6 8.8 6.4M9.8 6.5l1.4 10M12.6 16.9l4.8-6.8M11.3 5.3l5.4 2.4M4.3 21.7l5.4-2.4" />
      <path
        d="M2.5 20.5V1.4l5.2 2.3M20.3 9.3l6 2.6-13 5.8"
        strokeLinecap="butt"
        strokeLinejoin="miter"
      />
      <Point x={2.5} y={22.5} />
      <Point x={9.5} y={4.5} />
      <Point x={11.5} y={18.5} />
      <Point x={18.5} y={8.5} />
    </Icon>
  );
}

export function ThreeDrivesPatternIcon() {
  return (
    <Icon>
      <path d="M3.5 7.5v9M4.6 16.9l4.8-6.8M10.5 10.5v9M11.6 19.9l4.8-6.8M17.5 13.5v9M18.2 22.6l6.6-17.2" />
      <path d="M5.3 6.3l3.4 1.4M12.3 9.3l3.4 1.4M19.3 12.3l5.7 2.4M1 17.4l.7.3M5.3 19.3l3.4 1.4M12.3 22.3l3.4 1.4M19.3 25.3l1.5.6" />
      <Point x={3.5} y={5.5} />
      <Point x={3.5} y={18.5} />
      <Point x={10.5} y={8.5} />
      <Point x={10.5} y={21.5} />
      <Point x={17.5} y={11.5} />
      <Point x={17.5} y={24.5} />
      <Point x={25.5} y={3.5} />
    </Icon>
  );
}

// The Elliott waves' five (D8b), traced from the same menu and fitted to it the same way: one
// zigzag of four points, the first and last of each wave's own labels over its high ones.

/** An Elliott wave's points and lines, and what's written over its second point and its fourth. */
const Wave = ({ children }: { children: ReactNode }) => (
  <Icon>
    <path d="M5.2 16.8l3.6-3.6M12.2 13.2l3.6 3.6M19.2 16.8l3.6-3.6" />
    <Point x={3.5} y={18.5} />
    <Point x={10.5} y={11.5} />
    <Point x={17.5} y={18.5} />
    <Point x={24.5} y={11.5} />
    <g fill="currentColor" stroke="none">
      {children}
    </g>
  </Icon>
);

const LetterA = () => (
  <path
    d="M8 6 10.2.3h1.3L13.7 6h-1.2l-.5-1.25H9.7L9.2 6zM10.85 1.7l-.8 2.05h1.6z"
    fillRule="evenodd"
  />
);
const LetterW = () => (
  <path d="M7 .25h1.15l.95 3.7L10.2.25h1.2l1.1 3.7.95-3.7h1.15L13.15 6H12l-1.2-4-1.2 4H8.45z" />
);

export function ElliottImpulseIcon() {
  return (
    <Wave>
      <path d="M10.05.35h1.1V6h-1.1V1.6L8.8 2.95V1.7z" />
      <path
        d="M27.05.88h-2.6l-.4 2.6M24.3 2.9a1.43 1.5 0 1 1-.4 1.6"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.05"
        strokeLinecap="butt"
        strokeLinejoin="miter"
      />
    </Wave>
  );
}

export function ElliottCorrectionIcon() {
  return (
    <Wave>
      <LetterA />
      <path
        d="M26.8 1.95a2.05 2.45 0 1 0 .1 2.1"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.1"
        strokeLinecap="butt"
      />
    </Wave>
  );
}

export function ElliottTriangleIcon() {
  return (
    <Wave>
      <LetterA />
      <path d="M22.65.25h4.2v1h-3.1V2.5h2.9v1h-2.9V5h3.1v1h-4.2z" />
    </Wave>
  );
}

export function ElliottDoubleComboIcon() {
  return (
    <Wave>
      <LetterW />
      <path d="M22.05.25h1.3l1.35 2.2 1.4-2.2h1.3l-2.15 3.4V6h-1.1V3.65z" />
    </Wave>
  );
}

export function ElliottTripleComboIcon() {
  return (
    <Wave>
      <LetterW />
      <path d="M22.4.25h4.2v.9L23.65 5h3.15v1h-4.65v-.95l2.9-3.8H22.4z" />
    </Wave>
  );
}

// The Cycles' three (D8c), traced from the same menu and fitted to it the same way.

export function CyclicLinesIcon() {
  return (
    <Icon>
      <path
        d="M5.5 3v8.5M5.5 15.5V24M11.5 3v8.5M11.5 15.5V24M17.5 3v21M23.5 3v21"
        strokeLinecap="butt"
      />
      <Point x={5.5} y={13.5} />
      <Point x={11.5} y={13.5} />
    </Icon>
  );
}

export function TimeCyclesIcon() {
  return (
    <Icon>
      <path
        d="M.8 8.96A5.5 5.5 0 0 1 8.5 14v.5V14a5.5 5.5 0 0 1 11 0v.5V14a5.5 5.5 0 0 1 7.7-5.04"
        strokeLinecap="butt"
      />
      <Point x={8.5} y={16.5} />
      <Point x={19.5} y={16.5} />
    </Icon>
  );
}

export function SineLineIcon() {
  return (
    <Icon>
      <path
        d="M4.8 13.2c-.3-3.5 1.2-6.1 2.9-6M11.7 7.3c2 1.5 3.6 10.9 5.8 12.5M21.1 20.1c2.9-.9 3.7-3.8 3.9-7"
        strokeLinecap="butt"
      />
      <Point x={9.5} y={6.5} />
      <Point x={19.5} y={20.5} />
    </Icon>
  );
}

// The Channels and Pitchforks sections' icons (D2), traced from the same screenshot: each ring
// and line measured on its 28-unit grid (docs/SPEC.md §7.8).

export function ParallelChannelIcon() {
  return (
    <Icon>
      <path d="M7.9 18.1 18.1 7.9M12.5 24.5l4.6-4.6M19.9 17.1 25 12" />
      <Point x={6.5} y={19.5} />
      <Point x={19.5} y={6.5} />
      <Point x={18.5} y={18.5} />
    </Icon>
  );
}

export function RegressionTrendIcon() {
  return (
    <Icon>
      <path d="M5.5 16.5v-5l17-9v5M22.5 11.5v5l-17 9v-5M7.3 17.6l13.4-7.2" />
      <Point x={5.5} y={18.5} />
      <Point x={22.5} y={9.5} />
    </Icon>
  );
}

export function FlatTopBottomIcon() {
  return (
    <Icon>
      <path d="M7.3 12.65l13.4-6.3M7.5 22.5h13" />
      <Point x={5.5} y={13.5} />
      <Point x={22.5} y={5.5} />
      <Point x={5.5} y={22.5} />
      <Point x={22.5} y={22.5} />
    </Icon>
  );
}

export function DisjointChannelIcon() {
  return (
    <Icon>
      <path d="M7.4 9.8l13.2-4.6M7.4 18.2l13.2 4.6" />
      <Point x={5.5} y={10.5} />
      <Point x={22.5} y={4.5} />
      <Point x={5.5} y={17.5} />
      <Point x={22.5} y={23.5} />
    </Icon>
  );
}

export function PitchforkIcon() {
  return (
    <Icon>
      <path d="M6.9 10.1 13 4M6.9 12.9l8.2 8.2M6.9 21.1 19.5 8.5M17.9 21.1l6.6-6.6" />
      <Point x={5.5} y={11.5} />
      <Point x={5.5} y={22.5} />
      <Point x={16.5} y={22.5} />
    </Icon>
  );
}

export function SchiffPitchforkIcon() {
  return (
    <Icon>
      <path d="M6.5 22.5h10M8.9 10.1 15 4M8.9 12.9l8.2 8.2M9.5 20.5 21 9M19.9 21.1l6.6-6.6" />
      <Point x={7.5} y={11.5} />
      <Point x={4.5} y={22.5} />
      <Point x={18.5} y={22.5} />
    </Icon>
  );
}

export function ModifiedSchiffPitchforkIcon() {
  return (
    <Icon>
      <path d="M5.5 22.5h11M8.9 10.1 15 4M8.9 12.9l8.2 8.2M7.5 22.5 21 9M19.9 21.1l6.6-6.6" />
      <Point x={7.5} y={11.5} />
      <Point x={3.5} y={22.5} />
      <Point x={18.5} y={22.5} />
    </Icon>
  );
}

export function InsidePitchforkIcon() {
  return (
    <Icon>
      <path d="M6.5 22.5h12M12.1 15.8l6.8 5.4M8.5 21l1.4-4.6M11.1 12.6 13.9 3.5M15.5 18.5 19 7.3M21.1 20.6 24 11.3" />
      <Point x={10.5} y={14.5} />
      <Point x={4.5} y={22.5} />
      <Point x={20.5} y={22.5} />
    </Icon>
  );
}

/*
 * The Long and Short position's icons (D9a), traced from the user's screenshot of TradingView's
 * menu (28 December 2026): the target and the stop, each ending in a ring at its left, the entry
 * between them without one, nearer the stop, and the way's letter between the entry and the target,
 * 4 px wide and 6 high.
 */
export function LongPositionIcon() {
  return (
    <Icon>
      <path
        d="M8 6.5h17M5 17.5h20M8 22.5h17M13.5 9v5.5H17"
        strokeLinecap="butt"
        strokeLinejoin="miter"
      />
      <Point x={5.5} y={6.5} />
      <Point x={5.5} y={22.5} />
    </Icon>
  );
}

export function ShortPositionIcon() {
  return (
    <Icon>
      <path d="M8 6.5h17M5 11.5h20M8 22.5h17" strokeLinecap="butt" />
      <path
        d="M16.5 15.9c-.1-.9-.7-1.4-1.6-1.4-.8 0-1.4.5-1.4 1.2 0 1.8 3.1.8 3.1 2.6 0 .8-.7 1.2-1.6 1.2-1 0-1.6-.5-1.7-1.4"
        strokeLinecap="butt"
      />
      <Point x={5.5} y={6.5} />
      <Point x={5.5} y={22.5} />
    </Icon>
  );
}

/*
 * The Position forecast's, Bars pattern's, Ghost feed's and Sector's icons (D9b), traced from the
 * same screenshot to a fifth of a px: candles as thin as their wicks; an arrow down to a dot beside
 * two of them; a line through three between its two rings; a quarter of a circle between three.
 */
export function PositionForecastIcon() {
  return (
    <Icon>
      <path
        d="M7.5 6v6.5M6.5 12.5h2v7h-2zM7.5 19.5V22M14.5 5v5.5M13.5 10.5h2v8h-2zM14.5 18.5V21M21.5 5v6.5"
        strokeLinecap="butt"
        strokeLinejoin="miter"
      />
      <path d="M21.5 14l-2.3-3h4.6z" fill="currentColor" stroke="none" />
      <circle cx="21.5" cy="16.5" r="1.5" fill="currentColor" stroke="none" />
    </Icon>
  );
}

export function BarsPatternIcon() {
  return (
    <Icon>
      <path
        d="M6.5 6v6.5M5.5 12.5h2v7h-2zM6.5 19.5V22M11.5 11v2.5M10.5 13.5h2v3h-2zM11.5 16.5V24M16.5 5v5.5M15.5 10.5h2v8h-2zM16.5 18.5V21M21.5 7v4.5M20.5 11.5h2v5h-2zM21.5 16.5V19"
        strokeLinecap="butt"
        strokeLinejoin="miter"
      />
    </Icon>
  );
}

export function GhostFeedIcon() {
  return (
    <Icon>
      <path
        d="M8.5 9v4.5M7.5 13.5h2v5h-2zM8.5 18.5V21M13.5 6v4.5M12.5 10.5h2v5h-2zM13.5 15.5V20M18.5 3v5.5M17.5 8.5h2v8h-2zM18.5 16.5V19"
        strokeLinecap="butt"
        strokeLinejoin="miter"
      />
      <path d="M4.4 17.7l3.1-1.2M9.5 15.6l3-1.2M14.5 13.6l3-1.2M19.5 11.5l3.1-1.2" />
      <Point x={2.5} y={18.5} />
      <Point x={24.5} y={9.5} />
    </Icon>
  );
}

export function SectorIcon() {
  return (
    <Icon>
      <path d="M5.5 7.5v14M7.5 23.5h14M7.5 5.6A18 18 0 0 1 23.4 21.5" strokeLinecap="butt" />
      <Point x={5.5} y={5.5} />
      <Point x={5.5} y={23.5} />
      <Point x={23.5} y={23.5} />
    </Icon>
  );
}

/*
 * The Volume-based tools' icons (D9c), traced from the same screenshot to a tenth of a px: a line
 * from a small ring over two candles; rows from a line down to a ring, beside a line down from
 * one; rows to the left of a line, one of them out to a ring.
 */
export function AnchoredVwapIcon() {
  return (
    <Icon>
      <path
        d="M10.5 5v4.5M8.5 9.5h4v12h-4zM10.5 21.5V25M17.5 2v5.5M15.5 7.5h4v10h-4zM17.5 17.5V23"
        strokeLinecap="butt"
        strokeLinejoin="miter"
      />
      <path d="M5.2 15.9 7 14.5l5 1 2 .5 10.7-6.8" />
      <circle cx="4" cy="17" r="1.5" />
    </Icon>
  );
}

export function FixedRangeProfileIcon() {
  return (
    <Icon>
      <path
        d="M3.5 3v16.5M3.5 6.5h6v3M3.5 9.5h9v3h-9M7.5 12.5v3h-4M23.5 7.5V24"
        strokeLinecap="butt"
        strokeLinejoin="miter"
      />
      <Point x={3.5} y={21.5} />
      <Point x={23.5} y={5.5} />
    </Icon>
  );
}

export function AnchoredProfileIcon() {
  return (
    <Icon>
      <path
        d="M23.5 3v21M23.5 7.5h-6v3M23.5 10.5h-11v3M8.5 13.5h15M15.5 13.5v3h8M20.5 16.5v3h3"
        strokeLinecap="butt"
        strokeLinejoin="miter"
      />
      <Point x={6.5} y={13.5} />
    </Icon>
  );
}

/*
 * The measurers' icons (D6a). The Price range's is traced from TradingView's own image of its
 * left toolbar at 2× (Help Center, Drawing tools available on TradingView, image 4, June 2025):
 * two lines a range apart, each ending in a ring at opposite sides, a filled arrow up between
 * them. The Date range's is it turned to the right, and the Date and price range's its two
 * arrows crossed between rings at opposite corners, as the drawing itself shows: TradingView's
 * own aren't seen (ours, provisional: docs/SPEC.md §11).
 */
export function PriceRangeIcon() {
  return (
    <Icon>
      <path d="M4.5 4.5h16M8.5 24.5h16M14.5 9v13" />
      <path d="M14.5 6 12 9h5z" fill="currentColor" stroke="none" />
      <Point x={22.5} y={4.5} />
      <Point x={6.5} y={24.5} />
    </Icon>
  );
}

export function DateRangeIcon() {
  return (
    <Icon>
      <path d="M24.5 4.5v16M4.5 8.5v16M20 14.5H7" />
      <path d="M23 14.5 20 12v5z" fill="currentColor" stroke="none" />
      <Point x={24.5} y={22.5} />
      <Point x={4.5} y={6.5} />
    </Icon>
  );
}

export function DatePriceRangeIcon() {
  return (
    <Icon>
      <path d="M14.5 9v14.5M5.5 14.5H20" />
      <path d="M14.5 6 12 9h5zM23 14.5 20 12v5z" fill="currentColor" stroke="none" />
      <Point x={4.5} y={24.5} />
      <Point x={24.5} y={4.5} />
    </Icon>
  );
}

/**
 * Measure's ruler and Zoom in's magnifier, traced from the same image of TradingView's toolbar
 * at 2×: a ruler 25.5 px long and 7 px wide turned 45°, five ticks along its upper side; a ring
 * 8 px round with a + inside and its handle to the lower right. Zoom out's has a − (ours: its
 * button isn't seen in TradingView's own images, provisional §11).
 */
export function MeasureIcon() {
  return (
    <Icon>
      <path d="M2.5 20.5 7.5 25.5 25.5 7.5 20.5 2.5z" />
      <path d="m5 18 2 2M8 15l2 2M11 12l2 2M14 9l2 2M17 6l2 2" />
    </Icon>
  );
}

export function ZoomIcon({ out = false }: { out?: boolean }) {
  return (
    <Icon>
      <circle cx="12.5" cy="12.5" r="8" />
      <path
        d={out ? 'M9.5 12.5h6M18.2 18.2l3.3 3.3' : 'M9.5 12.5h6M12.5 9.5v6M18.2 18.2l3.3 3.3'}
      />
    </Icon>
  );
}

/*
 * The geometric shapes' icons (D4a), traced from TradingView's own image of its Geometric shapes
 * menu (Help Center, Rectangle drawing tool, image 1, September 2025, at 2.5×): their handles as
 * rings, their lines stopping at them. Ours; provisional until compared with the user's
 * screenshot of the menu (docs/SPEC.md §11).
 */

export function RectangleIcon() {
  return (
    <Icon>
      <path d="M7.5 5.5h13M22.5 7.5v13M20.5 22.5h-13M5.5 20.5v-13" />
      <Point x={5.5} y={5.5} />
      <Point x={22.5} y={5.5} />
      <Point x={22.5} y={22.5} />
      <Point x={5.5} y={22.5} />
    </Icon>
  );
}

/** Its four corners and the middles of its two long edges, as TradingView's six handles. */
export function RotatedRectangleIcon() {
  return (
    <Icon>
      <path d="M4.4 15.1 8.3 11.2M11.2 8.3 15.1 4.4M17.9 4.4l5.7 5.7M23.6 12.9l-3.9 3.9M16.8 19.7l-3.9 3.9M10.1 23.6 4.4 17.9" />
      <Point x={16.5} y={3} />
      <Point x={25} y={11.5} />
      <Point x={11.5} y={25} />
      <Point x={3} y={16.5} />
      <Point x={9.75} y={9.75} />
      <Point x={18.25} y={18.25} />
    </Icon>
  );
}

/** A circle round its centre, its edge point at its right. */
export function CircleIcon() {
  return (
    <Icon>
      <path d="M23.8 16A10 10 0 1 1 23.8 12" />
      <Point x={14} y={14} />
      <Point x={24} y={14} />
    </Icon>
  );
}

/** An ellipse with its four axes' ends. */
export function EllipseIcon() {
  return (
    <Icon>
      <path d="M3.3 12A11 8.5 0 0 1 12 5.6M16 5.6A11 8.5 0 0 1 24.7 12M24.7 16A11 8.5 0 0 1 16 22.4M12 22.4A11 8.5 0 0 1 3.3 16" />
      <Point x={3} y={14} />
      <Point x={14} y={5.5} />
      <Point x={25} y={14} />
      <Point x={14} y={22.5} />
    </Icon>
  );
}

export function TriangleIcon() {
  return (
    <Icon>
      <path d="M6.5 8v12.5M8.5 22.5H20M7.9 7.5l12.7 13.5" />
      <Point x={6.5} y={6} />
      <Point x={6.5} y={22.5} />
      <Point x={22} y={22.5} />
    </Icon>
  );
}

/** An arc's chord and its bulge to the lower right, a handle at its ends and its middle. */
export function ArcIcon() {
  return (
    <Icon>
      <path d="M6.9 21 20.1 7M7.1 23.7Q13.5 26.5 20.1 23M22.9 20Q24.5 13 21.1 7.5" />
      <Point x={5.5} y={22.5} />
      <Point x={21.5} y={5.5} />
      <Point x={21.5} y={21.5} />
    </Icon>
  );
}

export function CurveIcon() {
  return (
    <Icon>
      <path d="M6.3 21.1Q7.6 15.5 9.4 12.7M12.4 10.3Q16.5 7.3 20.5 6.4" />
      <Point x={5.5} y={23} />
      <Point x={10.5} y={11} />
      <Point x={22.5} y={6} />
    </Icon>
  );
}

export function DoubleCurveIcon() {
  return (
    <Icon>
      <path d="M6.5 24.1Q11.5 25.3 14.6 23.1M17.2 20.2C18.5 15 11 13 10.6 8.5M12.7 5.5Q16.5 3.3 21.5 4.6" />
      <Point x={4.5} y={23.5} />
      <Point x={16.5} y={22} />
      <Point x={11} y={6.5} />
      <Point x={23.5} y={5} />
    </Icon>
  );
}

/*
 * D4b's icons, traced the same way from the same image (its Brushes and Shapes sections): ours,
 * provisional until compared with the user's screenshot of the menu (docs/SPEC.md §11).
 */

/** A brush's head and the hook of its handle. */
export function BrushIcon() {
  return (
    <Icon>
      <path d="M2.5 21.5 8.5 12.4C10.5 10.4 14.6 10.5 16.4 13.1 18.4 16 16.6 21.5 12.5 21.5Z" />
      <path d="M18 5.7C16.2 7.4 15.8 9.7 17.6 11 19.2 12.2 21.2 12.6 22.4 11.1L26.6 5.9" />
    </Icon>
  );
}

/** A marker pen, its nib down to the left, and the stroke it leaves. */
export function HighlighterIcon() {
  return (
    <Icon>
      <path d="M13.5 1.8 7.4 8.6 6.1 15.6M7.6 9.3 17.8 19.6" />
      <path d="M6.1 15.6.5 20.3 7.4 23.5 10.4 20.6Z" />
      <path d="M10.4 20.6 15.6 20.3C16.6 20.2 17.4 19.8 18.1 19.1L24 12.8" />
    </Icon>
  );
}

/** Two points of a path and its arrow at the end. */
export function PathIcon() {
  return (
    <Icon>
      <path d="M1.5 18 8 11.9M10.9 11.9 15.1 16.1M17.9 16.1 26.5 7.5M21.5 7.5h5v5" />
      <Point x={9.5} y={10.5} />
      <Point x={16.5} y={17.5} />
    </Icon>
  );
}

/** A polyline closed on its first point: seven corners. */
export function PolylineIcon() {
  return (
    <Icon>
      <path d="M16.5 5.5h4M22.5 7.5v5M20.5 14.5h-4M14.5 16.5v4M12.5 22.5h-4M6.5 20.5V14M8.1 10.7 13 6.8" />
      <Point x={14.5} y={5.5} />
      <Point x={22.5} y={5.5} />
      <Point x={22.5} y={14.5} />
      <Point x={14.5} y={14.5} />
      <Point x={14.5} y={22.5} />
      <Point x={6.5} y={22.5} />
      <Point x={6.5} y={12} />
    </Icon>
  );
}

/*
 * The Arrows section's icons (D4c), traced on the 28-unit grid from TradingView's 2025 menu image
 * at 2.5x, as the other menu icons are (docs/SPEC.md §11).
 */

/** An Arrow marker: its outline, from a point at its tail to its tip, the barbs swept back. */
export function ArrowMarkerIcon() {
  return (
    <Icon>
      <path d="M4.8 22.2 14.9 9.3 13.6 7.3 23.3 4.5 20.8 14.6 18.5 13 5.5 23.3z" />
    </Icon>
  );
}

/** An Arrow: the trend line's two points, a filled arrowhead near its end. */
export function ArrowIcon() {
  return (
    <Icon>
      <path d="M6.9 21.1 21.1 6.9" />
      <path d="M20.2 7.8 13.3 10.1 17.9 14.7z" fill="currentColor" />
      <Point x={5.5} y={22.5} />
      <Point x={22.5} y={5.5} />
    </Icon>
  );
}

/** An Arrow mark up: a block arrow's outline, pointing up. */
export function ArrowMarkUpIcon() {
  return (
    <Icon>
      <path d="M14 6 5 16.5h5.5v6h7v-6H23z" />
    </Icon>
  );
}

/** An Arrow mark down: the same, pointing down. */
export function ArrowMarkDownIcon() {
  return (
    <Icon>
      <path d="M14 22.5 5 12h5.5V6h7v6H23z" />
    </Icon>
  );
}

/**
 * The Text: a T, its bar's ends turned down and its stem on a foot, 14 units wide on a 17-unit
 * stem with flat ends, as TradingView's Annotation menu of spring 2026 draws it at 2×: a mean
 * difference of 0.19% at 2× (D5a's smaller T was 10.2% off; docs/SPEC.md §11 item 331).
 */
export function TextIcon() {
  return (
    <Icon>
      <path d="M8.5 9v-3.5h14V9M15.5 5.5v17M13 22.5h5" strokeLinecap="butt" />
    </Icon>
  );
}

/*
 * The Text and notes section's other icons (D5b), traced on the 28-unit grid from TradingView's
 * Annotation menu of spring 2026 at 2× (where its icons sit 2 px further right than in its
 * September 2025 image at 2.5×, which shows the same shapes): each drawn at 2× and compared
 * pixel by pixel, the mean difference at most 1.2% (the Pin's curves) (docs/SPEC.md §7.8).
 */

/** A Note: a T in a box, on a stem to its point's ring. */
export function NoteIcon() {
  return (
    <Icon>
      <rect x="5.5" y="2.5" width="18" height="14" rx="0.75" />
      <path d="M10.5 7.5v-2h8v2M14.5 5.5v8M12.5 13.5h4M14.5 16.5v5" />
      <circle cx="14.5" cy="23.5" r="2" />
    </Icon>
  );
}

/** A Price note: the Note's box and stem with a dollar sign in the box. */
export function PriceNoteIcon() {
  return (
    <Icon>
      <rect x="5.5" y="2.5" width="18" height="14" rx="0.75" />
      <path d="M14.5 16.5v5" />
      <circle cx="14.5" cy="23.5" r="2" />
      <path
        d="M17.5 8V7.38C17.5 6.17 16.16 5.2 14.5 5.2S11.5 6.17 11.5 7.38C11.5 8.58 12 9.8 14.5 9.55S17.5 10.5 17.5 11.68S16.16 13.8 14.5 13.8S11.5 12.85 11.5 11.68V11M14.5 3.95v11"
        strokeLinecap="butt"
      />
    </Icon>
  );
}

/** A Pin: a map pin's outline, a ring in its head. */
export function PinIcon() {
  return (
    <Icon>
      <path d="M15 24.2C13 21.5 7.5 16.5 7.5 11a7.5 7.5 0 0 1 15 0c0 5.5-5.5 10.5-7.5 13.2z" />
      <circle cx="15" cy="11" r="3.5" />
    </Icon>
  );
}

/** A Callout: a square balloon, its tail down from its bottom left corner. */
export function CalloutIcon() {
  return (
    <Icon>
      <path d="M6.5 22.5V5.5h18v13h-14z" strokeLinejoin="miter" />
    </Icon>
  );
}

/** A Comment: a balloon round but at its bottom left corner, where its point is. */
export function CommentIcon() {
  return (
    <Icon>
      <path d="M6.5 20.5v-6.5a6.5 6.5 0 0 1 6.5-6.5h6a6.5 6.5 0 0 1 0 13z" />
    </Icon>
  );
}

/** A Price label: a box whose left side and slanted tail run down to its point's ring. */
export function PriceLabelIcon() {
  return (
    <Icon>
      <path d="M7.5 20.5V4.5h18v13h-14l-3.2 3.2" strokeLinejoin="miter" />
      <circle cx="7.5" cy="22.5" r="2" />
    </Icon>
  );
}

/**
 * A Table (D5c): a grid of three rows, its first column narrow, traced from the same menu image
 * of spring 2026 at 2× (0.03% mean difference).
 */
export function TableIcon() {
  return (
    <Icon>
      <rect x="4.5" y="5.5" width="21" height="18" rx="0.75" />
      <path d="M4.5 11.5h21M4.5 17.5h21M10.5 5.5v18" />
    </Icon>
  );
}

/**
 * A Signpost (D5c): a star in a ring on a short pole, its pole on whole pixels half a pixel right
 * of the ring's middle, as TradingView's is (the same image at 2×: 1.4% mean difference).
 */
export function SignpostIcon() {
  return (
    <Icon>
      <circle cx="15" cy="11" r="9.5" />
      <path d="M15.5 20.5V27" strokeLinecap="butt" />
      <path d="M15 5.75L16.23 9.3L19.99 9.38L17 11.65L18.09 15.25L15 13.1L11.91 15.25L13 11.65L10.01 9.38L13.77 9.3z" />
    </Icon>
  );
}

/** A Flag mark: a pennant notched at its fly, its hoist running down to a point. */
export function FlagMarkIcon() {
  return (
    <Icon>
      <path
        d="M6.5 20.4V5.5H24l-4.5 5.5 4.5 5.5H8.45z"
        strokeLinejoin="miter"
        strokeMiterlimit={10}
      />
    </Icon>
  );
}

/**
 * The Image (D5d2): a picture's frame, rounded, with a sun and two mountains, the far one behind,
 * traced from TradingView's Annotation menu of spring 2026 at 2× (its Content section's Image
 * row): a mean difference of 0.87% at 2× (docs/SPEC.md §7.8).
 */
export function ImageIcon() {
  return (
    <Icon>
      <rect x="4.5" y="4.5" width="21" height="19" rx="3.5" />
      <circle cx="11" cy="10" r="1.5" />
      <path d="M5.5 21.9 11 15l7 8.5M13.96 18.59 19 12l6.5 8.5" />
    </Icon>
  );
}

/**
 * The Icons group's button (D5d1): a smiley, traced from TradingView's Help Center image of its
 * toolbar (How to chart with emojis, September 2025, at 2.5×): a ring 23 px across, two eyes and
 * a smile, centred as the other tools' icons. Its image of August 2026 has a heart there instead.
 */
export function IconsGroupIcon() {
  return (
    <Icon>
      <circle cx="14.5" cy="14.5" r="11" />
      <circle cx="12" cy="12.5" r="1" fill="currentColor" stroke="none" />
      <circle cx="17" cy="12.5" r="1" fill="currentColor" stroke="none" />
      <path d="M11 16.5a4 4 0 0 0 7 0" />
    </Icon>
  );
}

/** An emoji's picture (D5d1): its Twemoji file, which the app serves itself. */
export function emojiSrc(emoji: string): string {
  return `/twemoji/${twemojiName(emoji)}.svg`;
}

/**
 * An emoji drawn as its picture, `size` px square; its own character shows while the picture
 * loads or if it can't (`alt`). Off screen in a long list, it loads only once scrolled near.
 */
export function EmojiPicture({ emoji, size }: { emoji: string; size: number }) {
  return (
    <img
      src={emojiSrc(emoji)}
      alt={emoji}
      width={size}
      height={size}
      draggable={false}
      loading="lazy"
      decoding="async"
    />
  );
}

/**
 * An icon of the Icons panel drawn as its Font Awesome outline, `size` px tall and as wide as
 * its own box (its em is 512 units), in currentColor; nothing for a code not in the panel.
 */
export function IconGlyph({ code, size }: { code: number; size: number }) {
  const entry = iconOf(code);
  if (!entry) return null;
  const [, , , width, path] = entry;
  return (
    <svg width={(size * width) / 512} height={size} viewBox={`0 0 ${width} 512`} aria-hidden>
      <path d={path} fill="currentColor" />
    </svg>
  );
}

/**
 * A drawing's own icon where it's listed (the Object tree): an emoji's picture or an icon's
 * glyph, as TradingView's Object tree shows an emoji (its blog's image, 2022), in a 28 px box as
 * the other tools' icons; any other tool's icon.
 */
export function DrawingIcon({ drawing }: { drawing: Pick<Drawing, 'tool' | 'glyph'> }) {
  const { tool, glyph } = drawing;
  if (tool === 'emoji' && glyph) {
    return (
      <span style={GLYPH_BOX}>
        <EmojiPicture emoji={glyph.emoji} size={18} />
      </span>
    );
  }
  if (tool === 'icon' && glyph) {
    return (
      <span style={GLYPH_BOX}>
        <IconGlyph code={glyph.icon} size={16} />
      </span>
    );
  }
  const Tool = TOOL_ICONS[tool];
  return <Tool />;
}

/** The 28 px box an emoji or icon is centred in, as the tools' icons fill theirs. */
const GLYPH_BOX = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  width: 28,
  height: 28,
} as const;

/**
 * The Icons panel's category tabs' icons (D5d1): 20 px, 1 px lines, after TradingView's (its
 * Help Center image, September 2025: a clock, a smiley, a unicorn, a burger and a drink, a ball,
 * a rocket, a light bulb, a heart and a flag; theirs measured about 19 px across). Provisional
 * until compared side by side (docs/SPEC.md §11).
 */
function TabIcon({ children }: { children: ReactNode }) {
  return (
    <svg width={20} height={20} viewBox="0 0 20 20" {...line} aria-hidden>
      {children}
    </svg>
  );
}

const Dot = ({ x, y }: { x: number; y: number }) => (
  <circle cx={x} cy={y} r="0.9" fill="currentColor" stroke="none" />
);

export const EMOJI_TAB_ICONS: Record<string, () => JSX.Element> = {
  recent: () => (
    <TabIcon>
      <circle cx="10" cy="10" r="8.5" />
      <path d="M10 5v5h3.5" />
    </TabIcon>
  ),
  people: () => (
    <TabIcon>
      <circle cx="10" cy="10" r="8.5" />
      <Dot x={7.5} y={8} />
      <Dot x={12.5} y={8} />
      <path d="M6.75 11.75a3.75 3.75 0 0 0 6.5 0" />
    </TabIcon>
  ),
  nature: () => (
    <TabIcon>
      <path d="M8.5 6 4 1.5l1.2 5.6" />
      <path d="M5.2 7.1 2.6 12.4c-.4.9.2 1.8 1.1 1.8h1.6l1.3-1.6 1.2.4-.6 2.6 1.3 2.9h7.4l-1-4.2c1.9-1.4 2.4-4.1 1.4-6.6l1.2-1.4-2.4-.5-1.3-2.6-1.1 1.7c-2-.4-4 .4-5.3 1.9" />
      <path d="M14.5 6.5c1.3 1.6 1.3 4-.2 5.6M12.6 8.2c.8 1.2.7 2.8-.4 3.9" />
      <Dot x={7} y={9} />
    </TabIcon>
  ),
  food: () => (
    <TabIcon>
      <path d="M12.5 8.5h5.5l-1 10h-3.5z" />
      <path d="M15.5 8.5 16.5 3.5h2" />
      <path d="M12.5 11.5h-9.5a4.25 3.5 0 0 1 8 0" />
      <path d="M2.5 14h9M3 16.5h8.5v2h-8.5z" />
    </TabIcon>
  ),
  activity: () => (
    <TabIcon>
      <circle cx="10" cy="10" r="8.5" />
      <path d="M4 4c2.9 3.3 3.4 8.2 1.3 12.3M16 4c-2.9 3.3-3.4 8.2-1.3 12.3M1.5 10h17M10 1.5v17" />
    </TabIcon>
  ),
  travel: () => (
    <TabIcon>
      <path d="M8 14.5 5.5 12c2-5.5 6.5-9.5 13-10.5-1 6.5-5 11-10.5 13z" />
      <circle cx="12.75" cy="7.25" r="1.75" />
      <path d="M6.6 9.4 3.5 9.5 2 11.5l3.5.5M10.6 13.4l-.1 3.1-2 1.5-.5-3.5" />
      <path d="M4.5 15.5l-3 3M6 17l-1.5 1.5M3 14l-1.5 1.5" />
    </TabIcon>
  ),
  objects: () => (
    <TabIcon>
      <path d="M7.5 14c0-2-3-3.2-3-6.5a5.5 5.5 0 0 1 11 0c0 3.3-3 4.5-3 6.5z" />
      <path d="M7.5 16h5M8.5 18.5h3M8.75 14v-4.25l1.25 1 1.25-1V14" />
    </TabIcon>
  ),
  symbols: () => (
    <TabIcon>
      <path d="M10 17.5S1.5 12.4 1.5 6.9A4.4 4.4 0 0 1 10 5.2a4.4 4.4 0 0 1 8.5 1.7c0 5.5-8.5 10.6-8.5 10.6z" />
    </TabIcon>
  ),
  flags: () => (
    <TabIcon>
      <path d="M4.5 18.5v-16" />
      <path d="M4.5 3c2.5-1.3 4.7-.4 6.6.5 1.8.9 3.6 1.4 5.4.4v8.4c-1.8 1-3.6.5-5.4-.4-1.9-.9-4.1-1.8-6.6-.5" />
    </TabIcon>
  ),
};

export const TOOL_ICONS: Record<DrawingTool, () => JSX.Element> = {
  'trend-line': TrendLineIcon,
  ray: RayIcon,
  'info-line': InfoLineIcon,
  'extended-line': ExtendedLineIcon,
  'trend-angle': TrendAngleIcon,
  'horizontal-line': HorizontalLineIcon,
  'horizontal-ray': HorizontalRayIcon,
  'vertical-line': VerticalLineIcon,
  'cross-line': CrossLineIcon,
  'fib-retracement': FibRetracementIcon,
  'trend-based-fib-extension': FibExtensionIcon,
  'fib-channel': FibChannelIcon,
  'fib-time-zone': FibTimeZoneIcon,
  'fib-speed-resistance-fan': FibFanIcon,
  'trend-based-fib-time': TrendFibTimeIcon,
  'fib-circles': FibCirclesIcon,
  'fib-spiral': FibSpiralIcon,
  'fib-speed-resistance-arcs': FibArcsIcon,
  'fib-wedge': FibWedgeIcon,
  pitchfan: PitchfanIcon,
  'gann-box': GannBoxIcon,
  'gann-square-fixed': GannSquareFixedIcon,
  'gann-square': GannSquareIcon,
  'gann-fan': GannFanIcon,
  'xabcd-pattern': XabcdPatternIcon,
  'cypher-pattern': CypherPatternIcon,
  'head-and-shoulders': HeadAndShouldersIcon,
  'abcd-pattern': AbcdPatternIcon,
  'triangle-pattern': TrianglePatternIcon,
  'three-drives-pattern': ThreeDrivesPatternIcon,
  'elliott-impulse-wave': ElliottImpulseIcon,
  'elliott-correction-wave': ElliottCorrectionIcon,
  'elliott-triangle-wave': ElliottTriangleIcon,
  'elliott-double-combo-wave': ElliottDoubleComboIcon,
  'elliott-triple-combo-wave': ElliottTripleComboIcon,
  'cyclic-lines': CyclicLinesIcon,
  'time-cycles': TimeCyclesIcon,
  'sine-line': SineLineIcon,
  'parallel-channel': ParallelChannelIcon,
  'regression-trend': RegressionTrendIcon,
  'flat-top-bottom': FlatTopBottomIcon,
  'disjoint-channel': DisjointChannelIcon,
  pitchfork: PitchforkIcon,
  'schiff-pitchfork': SchiffPitchforkIcon,
  'modified-schiff-pitchfork': ModifiedSchiffPitchforkIcon,
  'inside-pitchfork': InsidePitchforkIcon,
  'long-position': LongPositionIcon,
  'short-position': ShortPositionIcon,
  'position-forecast': PositionForecastIcon,
  'bars-pattern': BarsPatternIcon,
  'ghost-feed': GhostFeedIcon,
  sector: SectorIcon,
  'anchored-vwap': AnchoredVwapIcon,
  'fixed-range-profile': FixedRangeProfileIcon,
  'anchored-profile': AnchoredProfileIcon,
  'price-range': PriceRangeIcon,
  'date-range': DateRangeIcon,
  'date-price-range': DatePriceRangeIcon,
  brush: BrushIcon,
  highlighter: HighlighterIcon,
  'arrow-marker': ArrowMarkerIcon,
  arrow: ArrowIcon,
  'arrow-mark-up': ArrowMarkUpIcon,
  'arrow-mark-down': ArrowMarkDownIcon,
  rectangle: RectangleIcon,
  'rotated-rectangle': RotatedRectangleIcon,
  path: PathIcon,
  circle: CircleIcon,
  ellipse: EllipseIcon,
  polyline: PolylineIcon,
  triangle: TriangleIcon,
  arc: ArcIcon,
  curve: CurveIcon,
  'double-curve': DoubleCurveIcon,
  text: TextIcon,
  note: NoteIcon,
  'price-note': PriceNoteIcon,
  pin: PinIcon,
  callout: CalloutIcon,
  comment: CommentIcon,
  'price-label': PriceLabelIcon,
  'flag-mark': FlagMarkIcon,
  table: TableIcon,
  signpost: SignpostIcon,
  image: ImageIcon,
  emoji: IconsGroupIcon,
  icon: IconsGroupIcon,
};

/** The magnet: a horseshoe, its poles banded; the strong one's poles filled. */
export function MagnetIcon({ strong = false }: { strong?: boolean }) {
  return (
    <Icon>
      <path d="M6.5 23.5V13a7.5 7.5 0 0 1 15 0v10.5h-4V13a3.5 3.5 0 0 0-7 0v10.5z" />
      <path d="M6.5 19.5h4M17.5 19.5h4" />
      {strong && <path d="M6.5 19.5h4v4h-4zM17.5 19.5h4v4h-4z" fill="currentColor" stroke="none" />}
    </Icon>
  );
}

/** Keep drawing: a pencil and a small padlock, shut while it's on. */
export function KeepDrawingIcon({ on = false }: { on?: boolean }) {
  return (
    <Icon>
      <path d="M5.5 20.5 17 9l3 3L8.5 23.5h-3zM14.5 11.5l3 3" />
      <rect x="17.5" y="19.5" width="7" height="5.5" rx="1" />
      <path d={on ? 'M19 19.5v-1.5a2 2 0 0 1 4 0v1.5' : 'M19 19.5v-1.5a2 2 0 0 1 4 0'} />
    </Icon>
  );
}

/**
 * An anchor: the floating toolbar's Anchor button (D5a), fitted to TradingView's in its image of a
 * table's toolbar (Help Center 43000744162, Table drawing tool, 22 September 2025, at 2.5×): a
 * ring on a shank to the foot, a stock across it, the arms' curve below (docs/SPEC.md §7.8).
 */
export function AnchorIcon() {
  return (
    <Icon>
      <circle cx="14.5" cy="7" r="2.5" />
      <path d="M14.5 9.5V24M9 14.5H20" strokeLinecap="butt" />
      <path d="M7.9 18.45A6.8 6.8 0 0 0 21.1 18.45" />
    </Icon>
  );
}

/**
 * The Hide button: an eye whose badge names what it hides, as TradingView's (its Help Center
 * GIFs, 2024 and 2025; the user's screenshot of 26 October): a small brush stroke for drawings,
 * "fx" for indicators, none for all (the plain eye, seen before any choice; provisional §11).
 * Crossed out while they're hidden.
 */
export function HideButtonIcon({
  mode,
  hidden = false,
}: {
  mode: 'drawings' | 'indicators' | 'all';
  hidden?: boolean;
}) {
  return (
    <Icon>
      <path d="M5 13s3.5-5.5 9-5.5 9 5.5 9 5.5-3.5 5.5-9 5.5S5 13 5 13z" />
      <circle cx="14" cy="13" r="2.75" />
      {mode === 'drawings' && <path d="M17.5 24.5c.8-1.4 2-2.1 3.3-2.3M21.5 21.7l1.6-1.6" />}
      {mode === 'indicators' && (
        <path d="M18.6 25.4c.7 0 1-.4 1.1-1.1l.8-3.9c.1-.7.5-1.1 1.2-1.1M19 21.4h2.6M22.4 22.9l2.6 2.7M25 22.9l-2.6 2.7" />
      )}
      {hidden && <path d="M6 22 22 5" />}
    </Icon>
  );
}

/** A tool group's tab: open its menu (›), or close it (‹). */
export function GroupArrowIcon({ open }: { open: boolean }) {
  return (
    <svg width="6" height="10" viewBox="0 0 6 10" {...line} aria-hidden>
      <path d={open ? 'M4.5 1.5 1.5 5l3 3.5' : 'M1.5 1.5 4.5 5l-3 3.5'} />
    </svg>
  );
}

export function UndoIcon() {
  return (
    <Icon>
      <path d="M8 11.5h9.5a5.5 5.5 0 0 1 0 11H12M11.5 8 8 11.5l3.5 3.5" />
    </Icon>
  );
}

export function RedoIcon() {
  return (
    <Icon>
      <path d="M20 11.5h-9.5a5.5 5.5 0 0 0 0 11H16M16.5 8l3.5 3.5-3.5 3.5" />
    </Icon>
  );
}

/*
 * The floating toolbar's icons, fitted to TradingView's at 2× in the user's screenshots of its
 * curve's and double curve's toolbars (30 November 2026: docs/reference/09 and 10), and the
 * background and text colors' to its image of a table's toolbar (Help Center 43000744162, Table
 * drawing tool, 22 September 2025, at 2.5×), each scored by how much of its ink differs from
 * TradingView's (docs/SPEC.md §7.8, §9).
 */

/**
 * The floating toolbar's grip: two columns of three 2 px dots, 6 px apart across and 5 px down
 * (TradingView's, its color set by the grip: docs/SPEC.md §7.8).
 */
export function GripIcon() {
  return (
    <svg width="8" height="12" viewBox="0 0 8 12" aria-hidden fill="currentColor">
      {[1, 6, 11].flatMap((y) => [
        <circle key={`l${y}`} cx="1" cy={y} r="1" />,
        <circle key={`r${y}`} cx="7" cy={y} r="1" />,
      ])}
    </svg>
  );
}

/** Where the rainbow's bands start, each to the pill's right end, painted in order. */
const BAND_STARTS = [7.4, 11.8, 16.2, 20.6];
const BANDS = ['#F23645', '#FF9800', '#FFEB3B', '#089981', '#2962FF'];

/**
 * A color button's pill under its icon: 22 × 4 px, rounded, 3 px in from each side, in the color;
 * a rainbow for several drawings' colors that differ (D3c2; the bands ours, provisional §11).
 */
function ColorPill({ color, mixed }: { color: string; mixed: boolean }) {
  if (!mixed) return <rect x="3" y="22" width="22" height="4" rx="2" fill={color} stroke="none" />;
  return (
    <>
      <rect x="3" y="22" width="22" height="4" rx="2" fill={BANDS[0]} stroke="none" />
      {BAND_STARTS.map((x, i) => (
        <path key={x} d={`M${x} 22H23a2 2 0 0 1 0 4H${x}z`} fill={BANDS[i + 1]} stroke="none" />
      ))}
    </>
  );
}

/** The line's color: a pencil over a pill of the color. */
export function LineColorIcon({ color, mixed = false }: { color: string; mixed?: boolean }) {
  return (
    <Icon>
      <path
        d="M6.5 17.5V13.5625L16.9036 3.1589A2.125 2.125 0 0 1 19.9089 3.1589L20.9036 4.1536A2.125 2.125 0 0 1 20.9036 7.1589L10.5625 17.5zM16.4062 3.6562L20.4062 7.6562M7.4688 12.5938L11.4688 16.5938"
        strokeWidth="0.9375"
        strokeLinecap="butt"
        strokeLinejoin="miter"
      />
      <ColorPill color={color} mixed={mixed} />
    </Icon>
  );
}

/** The background's color: a paint bucket on its handle, a drop beside it, over a pill. */
export function FillColorIcon({ color, mixed = false }: { color: string; mixed?: boolean }) {
  return (
    <Icon>
      <g strokeWidth="0.775">
        <path
          d="M10.05 7.35H18.875A1.375 1.375 0 0 1 20.25 8.725V13.775A1.375 1.375 0 0 1 18.875 15.15H11.425A1.375 1.375 0 0 1 10.05 13.775V7.35z"
          transform="rotate(45 15.15 11.25)"
        />
        <path d="M13.6 9.6V4A1.575 1.575 0 0 1 16.75 4V6.55" />
      </g>
      <circle cx="13.6" cy="9.6" r="1.175" fill="currentColor" stroke="none" />
      <path
        d="M8 11.45 6.3082 14.1333A2 2 0 1 0 9.6918 14.1333z"
        fill="currentColor"
        stroke="none"
      />
      <ColorPill color={color} mixed={mixed} />
    </Icon>
  );
}

/** The text's color: a T, its bar's ends turned down and its stem on a foot, over a pill. */
export function TextColorIcon({ color, mixed = false }: { color: string; mixed?: boolean }) {
  return (
    <Icon>
      <path
        d="M8.125 6.375V3.875A1 1 0 0 1 9.125 2.875H19.125A1 1 0 0 1 20.125 3.875V6.375M14.125 2.875V16.875M11.625 16.875H16.625"
        strokeLinecap="butt"
      />
      <ColorPill color={color} mixed={mixed} />
    </Icon>
  );
}

/**
 * A line style's sample: a 20 px line, 1 px thick (TradingView's solid one, measured); dashed or
 * dotted (ours, provisional §11).
 */
export function LineStyleIcon({ style }: { style: 'solid' | 'dashed' | 'dotted' }) {
  const dash = style === 'dashed' ? '4 3' : style === 'dotted' ? '1 2.5' : undefined;
  return (
    <Icon>
      <path d="M4 13.5H24" strokeLinecap="butt" strokeDasharray={dash} />
    </Icon>
  );
}

/**
 * Settings: a hexagon round a ring, the floating toolbar's and the menus' (TradingView's, the same
 * in both; its gear is gone from them since 2025).
 */
export function SettingsIcon() {
  return (
    <Icon>
      <path d="M8.875 5.5H19.125L24 14 19.125 22.5H8.875L4 14z" strokeLinejoin="miter" />
      <path d="M14 10.5C15.82 10.5 17.5 12.18 17.5 14S15.82 17.5 14 17.5 10.5 15.82 10.5 14 12.18 10.5 14 10.5z" />
    </Icon>
  );
}

/**
 * Add alert (D6b): an alarm clock with a plus, on the floating toolbar between Settings and Lock
 * and first in a drawing's menu. Fitted to TradingView's rectangle toolbar in its Help Center
 * image of 7 November 2025 (1.5×; measured 2026-12-23, docs/SPEC.md §7.8): a ring of radius 8
 * round (13.5, 14.5), cut 1 px clear of the plus's box, so open from 3 to 6 o'clock; hands to 12
 * and 9; two straight bells, mirrored, a little steeper than 45°; the plus's arms 9 px long; every
 * stroke 1 px with flat ends (round ones fit its image four times worse). Drawn by Chromium at
 * 1.5×, it differs from that image by 0.94 gray levels per device px, our earlier one by 25.9.
 */
export function AddAlertIcon() {
  return (
    <Icon>
      <g strokeLinecap="butt" strokeLinejoin="miter">
        <path d="M14 22.48A8 8 0 1 1 21.48 15" />
        <path d="M13.5 9v5.5H10" />
        <path d="M3.87 9.18 7.83 4.84M23.13 9.18 19.17 4.84" />
        <path d="M19.5 16v9M15 20.5h9" />
      </g>
    </Icon>
  );
}

/**
 * The same button while the drawing has an alert (D7b): the clock whole, without the plus. Fitted
 * to TradingView's video of a Fib alert (27 May 2026, 1.78×; measured 2026-12-25): a ring of radius
 * 8.5 round (14, 15.5), its hands' corner half a px right of and below that, two straight bells;
 * within 11 gray levels of its frame.
 */
export function AlertSetIcon() {
  return (
    <Icon>
      <g strokeLinecap="butt" strokeLinejoin="miter">
        <circle cx="14" cy="15.5" r="8.5" />
        <path d="M14.5 10.5V16H11" />
        <path d="M3.25 10.1 8.15 4.7M24.75 10.1 19.85 4.7" />
      </g>
    </Icon>
  );
}

/** Templates (D3b): three rounded squares and a plus, TradingView's (fitted, §7.8). */
export function TemplatesIcon() {
  return (
    <Icon>
      <rect x="6.5" y="6.5" width="6" height="6" rx="1.5" />
      <rect x="15.5" y="6.5" width="6" height="6" rx="1.5" />
      <rect x="6.5" y="15.5" width="6" height="6" rx="1.5" />
      <path d="M18.5 15.25V21.75M15.25 18.5H21.75" strokeLinecap="butt" />
    </Icon>
  );
}

/**
 * A Table's "Add column to right" (D5c): a bar at the left and a plus right of it, on the
 * floating toolbar and the menu (TradingView's, fitted to its image of a table's toolbar, Help
 * Center 43000744162, September 2025, at 2.5×: the bar 18 px tall, the plus 11 px across).
 */
export function AddColumnIcon() {
  return (
    <Icon>
      <path d="M6.5 5V23M11 14.5H22M16.5 9V20" strokeLinecap="butt" />
    </Icon>
  );
}

/** A Table's "Add row below" (D5c): AddColumnIcon turned, a bar at the top and a plus below. */
export function AddRowIcon() {
  return (
    <Icon>
      <path d="M5 6.5H23M14.5 11V22M9 16.5H20" strokeLinecap="butt" />
    </Icon>
  );
}

/** The floating toolbar's More (⋯): three rings across, opening the drawing's menu (D3a). */
export function MoreIcon() {
  return (
    <Icon>
      {[7.5, 14.5, 21.5].map((x) => (
        <circle key={x} cx={x} cy="14.5" r="2" />
      ))}
    </Icon>
  );
}

/** A shut padlock's shackle, down into the body on both sides (ours, provisional §11). */
const SHUT_SHACKLE = 'M10.5 12.5V9a3.5 3.5 0 0 1 7 0V12.5';

/** The toolbars' padlock's body and keyhole (TradingView's, fitted). */
function PadlockBody() {
  return (
    <>
      <rect x="6.5" y="12.5" width="15" height="11" rx="2" />
      <rect x="13" y="16" width="2" height="4" rx="1" fill="currentColor" stroke="none" />
    </>
  );
}

/**
 * The floating toolbar's Lock: open, its shackle's right leg gone (TradingView's, fitted), or shut
 * on a locked drawing. The menus' is a little taller (MenuPadlockIcon).
 */
export function PadlockIcon({ locked = false }: { locked?: boolean }) {
  return (
    <Icon>
      <PadlockBody />
      <path d={locked ? SHUT_SHACKLE : 'M10.5 12.5V9a3.5 3.5 0 0 1 7 0'} strokeLinecap="butt" />
    </Icon>
  );
}

/**
 * The left toolbar's Lock all drawings: the same padlock, its shackle swung open to the right
 * while off (TradingView's in the user's screenshot 08, fitted; its Help Center GIF of November
 * 2024 still had the floating toolbar's), shut while on.
 */
export function LockAllIcon({ locked = false }: { locked?: boolean }) {
  return (
    <Icon>
      <PadlockBody />
      <path
        d={locked ? SHUT_SHACKLE : 'M10.7 11.58A3.725 3.725 0 1 1 15.29 6.01'}
        strokeLinecap="butt"
      />
    </Icon>
  );
}

/**
 * Remove: a trash can, its lid's handle rounded, its body narrowing to a rounded foot; the left
 * toolbar's, the floating toolbar's and the menus' (TradingView's, the same in all three).
 */
export function TrashIcon() {
  return (
    <Icon>
      <path d="M5 7.5H23" strokeLinecap="butt" />
      <path d="M10.5 7.5V6a1.5 1.5 0 0 1 1.5-1.5H16a1.5 1.5 0 0 1 1.5 1.5V7.5" />
      <path d="M7.5 8 8.75 22a1.5 1.5 0 0 0 1.5 1.5H17.75a1.5 1.5 0 0 0 1.5-1.5L20.5 8" />
    </Icon>
  );
}

/**
 * The Object tree's button on the right toolbar (D3c): two stacked rhombi, as TradingView's
 * "Object tree and data window" (its Help Center images; ours, traced by eye, provisional §11).
 */
export function ObjectTreeIcon() {
  return (
    <Icon>
      <path d="M14 6.5 23.5 12 14 17.5 4.5 12z" />
      <path d="m4.5 16 9.5 5.5 9.5-5.5" />
    </Icon>
  );
}

/*
 * The menus' icons, fitted to TradingView's in its Help Center image of a drawing's menu
 * (43000629998, My drawings do not get synchronized, 7 October 2025, image 4, at 2.5×) and checked
 * on its GIF of an indicator's menu (43000474299, October 2025, at 2×) (docs/SPEC.md §7.8, §9).
 */

/**
 * Visual order: a rhombus over a chevron, its layers (TradingView's menu icon). The right
 * toolbar's Object tree button has a taller one of its own (ObjectTreeIcon).
 */
export function VisualOrderIcon() {
  return (
    <Icon>
      <path d="M14.03 5.41 24.97 11.81 13.97 17.91 3.28 11.72z" />
      <path d="M3.41 17.03 14.03 23.47 24.47 17" />
    </Icon>
  );
}

/**
 * Clone: two rounded squares, the front one at the top right, the back one's corner showing at
 * the bottom left: the menus' and the Object tree toolbar's (TradingView's, the same in both).
 */
export function CloneIcon() {
  return (
    <Icon>
      <rect x="9.5" y="5.5" width="13" height="13" rx="1.5" />
      <path
        d="M8 9.5H7a1.5 1.5 0 0 0-1.5 1.5V21a1.5 1.5 0 0 0 1.5 1.5H17a1.5 1.5 0 0 0 1.5-1.5V20"
        strokeLinecap="butt"
      />
    </Icon>
  );
}

/**
 * The menus' padlock, a little taller than the toolbar's: open (TradingView's, fitted), or shut
 * on locked drawings (ours, provisional §11).
 */
export function MenuPadlockIcon({ locked = false }: { locked?: boolean }) {
  return (
    <Icon>
      <rect x="6.5" y="11.5" width="15" height="12" rx="2" />
      <path
        d={locked ? 'M10.5 11.5V7a3.5 3.5 0 0 1 7 0V11.5' : 'M10.5 11.5V7a3.5 3.5 0 0 1 7 0'}
        strokeLinecap="butt"
      />
      <rect x="13" y="17" width="2" height="4" rx="1" fill="currentColor" stroke="none" />
    </Icon>
  );
}

/** A group of drawings in the Object tree: a folder (TradingView's row icon, D3c2). */
export function FolderIcon() {
  return (
    <Icon>
      <path d="M5.5 9V7.5a1 1 0 0 1 1-1h5l2 2.5h8a1 1 0 0 1 1 1v10.5a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z" />
      <path d="M5.5 11.5h17" />
    </Icon>
  );
}

/** "Create a group of drawings": a folder with a plus at its bottom right (TradingView's button). */
export function FolderPlusIcon() {
  return (
    <Icon>
      <path d="M15.5 21.5h-9a1 1 0 0 1-1-1V7.5a1 1 0 0 1 1-1h5l2 2.5h8a1 1 0 0 1 1 1v5" />
      <path d="M5.5 11.5h17M20 17.5v6M17 20.5h6" />
    </Icon>
  );
}

/** A group's row in the Object tree: ⌄ while open, › while folded (TradingView's, 12 px). */
export function FoldIcon({ open }: { open: boolean }) {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" {...line} aria-hidden>
      <path d={open ? 'm3 4.5 3 3 3-3' : 'm4.5 3 3 3-3 3'} />
    </svg>
  );
}

/** The kind a menu's item has now: a check mark in the icon column (TradingView's ✓, fitted). */
export function MenuCheckIcon() {
  return (
    <Icon>
      <path d="M7 14.5 11 19 21.25 8.75" strokeWidth="1.5" />
    </Icon>
  );
}

/**
 * Reset price scale (D7f): an arrow back round a circle. Fitted to TradingView's in its Help Center
 * image of the scale's menu (43000748166, March 2025, at 1.25×; docs/SPEC.md §7.8).
 */
export function ResetScaleIcon() {
  return (
    <Icon>
      <path d="M5.5 15a8.5 8.5 0 1 0 8.5-8.5H7.5M11 3 7.5 6.5l3.5 3.5" />
    </Icon>
  );
}

/** Rename: a pencil (TradingView's Object tree menu and settings title). */
export function RenameIcon() {
  return (
    <Icon>
      <path d="M7.5 20.5 8.5 16 18 6.5l3.5 3.5-9.5 9.5zM16 8.5l3.5 3.5" />
    </Icon>
  );
}

/** The menus' eye: its almond outline and its pupil (TradingView's, fitted). */
const EYE =
  'M4.15 14.125C8.95 4.075 19.075 4.075 23.875 14.125C19.075 23.925 8.95 23.925 4.15 14.125z';
/** Hide's stroke across the eye, which is cut 2 px each side of it (TradingView's). */
const SLASH = 'M21.94 6.12 6.94 21.16';

/** Hide: the eye struck through, the menus' item (TradingView's, fitted). */
export function HideIcon() {
  const mask = `hide-${useId()}`;
  return (
    <Icon>
      <mask id={mask} maskUnits="userSpaceOnUse" x="0" y="0" width="28" height="28">
        <rect width="28" height="28" fill="#fff" stroke="none" />
        <path d={SLASH} stroke="#000" strokeWidth="4" />
      </mask>
      <g mask={`url(#${mask})`}>
        <path d={EYE} />
        <circle cx="14" cy="14.05" r="3.47" />
      </g>
      <path d={SLASH} />
    </Icon>
  );
}

/** Show: the same eye open, the menus' item for hidden drawings (ours, provisional §11). */
export function ShowIcon() {
  return (
    <Icon>
      <path d={EYE} />
      <circle cx="14" cy="14.05" r="3.47" />
    </Icon>
  );
}

/** The Object tree's symbol row: two candles, their wicks through them (TradingView's). */
export function SeriesIcon() {
  return (
    <Icon>
      <rect x="7.5" y="9.5" width="4" height="9" rx="0.5" />
      <path d="M9.5 6v3.5M9.5 18.5V22" />
      <rect x="16.5" y="11.5" width="4" height="6" rx="0.5" />
      <path d="M18.5 8.5v3M18.5 17.5V20" />
    </Icon>
  );
}

/** The Object tree's indicator row: a wave (TradingView's). */
export function IndicatorRowIcon() {
  return (
    <Icon>
      <path d="M5.5 17c2-3.5 3.5-5 5-5 2.5 0 4 4 6.5 4 1.5 0 3-1.5 5.5-5" />
    </Icon>
  );
}

/** A padlock in an Object tree row, 18 px: open, or shut on a locked drawing. */
export function RowPadlockIcon({ locked = false }: { locked?: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 18 18" {...line} aria-hidden>
      <rect x="4.5" y="8.5" width="9" height="7" rx="1.5" />
      <path d={locked ? 'M6.5 8.5v-2a2.5 2.5 0 0 1 5 0v2' : 'M6.5 8.5v-2.5a2.5 2.5 0 0 1 5 0'} />
      <path d="M9 11.5v1" />
    </svg>
  );
}

/**
 * "Manage layout drawings", the Object tree toolbar's right button: a folder whose lower right is
 * a pitchfork's three points and lines (traced from TradingView's Help Center image, 43000473337,
 * November 2026, at 2×).
 */
export function ManageDrawingsIcon() {
  return (
    <Icon>
      <path d="M9 21.5H5.5a1 1 0 0 1-1-1V6.5a1 1 0 0 1 1-1h4.2l1.8 2h9.5a1 1 0 0 1 1 1v1.8M4.5 10.5h17.8" />
      <circle cx="13.3" cy="17.3" r="1.3" />
      <circle cx="13.3" cy="23.2" r="1.3" />
      <circle cx="19.2" cy="23.2" r="1.3" />
      <path d="M14.2 16.4l3.4-3.4M14.2 18.2l4.1 4.1M14.2 22.3l6.6-6.6M20.1 22.3l3.6-3.6" />
    </Icon>
  );
}

/** A list's › while closed, ⌄ while open ("Manage layout drawings": 4.5 × 9.5 px, measured). */
export function ListChevronIcon({ open }: { open: boolean }) {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" {...line} aria-hidden>
      <path d={open ? 'm1.5 3.75 4.5 4.5 4.5-4.5' : 'm3.75 1.25 4.5 4.75-4.5 4.75'} />
    </svg>
  );
}

/**
 * The sort menu's arrows (TradingView's ↑≡ and ↓≡, its blog's image, May 2025): an arrow beside
 * three lines, each shorter.
 */
export function SortIcon({ descending, menu = false }: { descending: boolean; menu?: boolean }) {
  // In a menu, centred in its 28 px icon column; on a row's button, 18 px.
  const size = menu ? 28 : 18;
  const box = menu ? '-5 -5 28 28' : '0 0 18 18';
  return (
    <svg width={size} height={size} viewBox={box} {...line} aria-hidden>
      <path
        d={
          descending
            ? 'M4.5 3v11.5M2 12l2.5 2.5L7 12M9.5 4.5h7M9.5 9h5M9.5 13.5h3'
            : 'M4.5 14.5V3M2 5.5 4.5 3 7 5.5M9.5 4.5h7M9.5 9h5M9.5 13.5h3'
        }
      />
    </svg>
  );
}

/** A dialog's close button: a 14.5 px cross (TradingView's, "Manage layout drawings"). */
export function DialogCloseIcon() {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" {...line} aria-hidden>
      <path d="M1 1l14 14M15 1 1 15" />
    </svg>
  );
}
