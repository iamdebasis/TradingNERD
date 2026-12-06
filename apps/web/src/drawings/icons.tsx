import type { CursorMode } from '@tradingnerd/chart';
import type { DrawingTool } from '@tradingnerd/core';
import type { JSX, ReactNode } from 'react';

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
 * The Text (D5a): a T, its bar's ends turned down and its stem on a foot, as TradingView's menu
 * image of 2025 draws it at 2.5x (ours, traced; docs/SPEC.md §11).
 */
export function TextIcon() {
  return (
    <Icon>
      <path d="M8.5 9.5v-3h12v3M14.5 6.5v15M12.5 21.5h4" />
    </Icon>
  );
}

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
  'parallel-channel': ParallelChannelIcon,
  'regression-trend': RegressionTrendIcon,
  'flat-top-bottom': FlatTopBottomIcon,
  'disjoint-channel': DisjointChannelIcon,
  pitchfork: PitchforkIcon,
  'schiff-pitchfork': SchiffPitchforkIcon,
  'modified-schiff-pitchfork': ModifiedSchiffPitchforkIcon,
  'inside-pitchfork': InsidePitchforkIcon,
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

/** A padlock: open, or shut while everything is locked. */
export function PadlockIcon({ locked = false }: { locked?: boolean }) {
  return (
    <Icon>
      <rect x="6.5" y="13.5" width="15" height="11" rx="2.5" />
      <path d={locked ? 'M10 13.5v-3a4 4 0 0 1 8 0v3' : 'M10 13.5v-4a4 4 0 0 1 8 0'} />
      <path d="M14 18v2.5" />
    </Icon>
  );
}

/**
 * An anchor: the floating toolbar's Anchor button (D5a), traced from TradingView's image of a
 * table's toolbar (Help Center, Table, 2025): a ring on a shank, a stock across it, the arms'
 * curve below.
 */
export function AnchorIcon() {
  return (
    <Icon>
      <circle cx="14.5" cy="7" r="2.5" />
      <path d="M14.5 9.5V23M9 14.5h11M8.18 18a6.5 6.5 0 0 0 12.64 0" />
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

export function TrashIcon() {
  return (
    <Icon>
      <path d="M5 7.5h18M11.5 7.5V5.5h5v2M7.5 7.5l1.5 16.5h10L20.5 7.5" />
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

/** The floating toolbar's grip: two columns of dots. */
export function GripIcon() {
  return (
    <svg width="6" height="18" viewBox="0 0 6 18" aria-hidden fill="currentColor">
      {[3, 9, 15].flatMap((y) => [
        <circle key={`l${y}`} cx="1" cy={y} r="1" />,
        <circle key={`r${y}`} cx="5" cy={y} r="1" />,
      ])}
    </svg>
  );
}

/** A color button's bar: the color, or a rainbow for several drawings' that differ (D3c2). */
function ColorBar({ color, mixed }: { color: string; mixed: boolean }) {
  if (!mixed) return <rect x="5" y="22" width="18" height="3" rx="1" fill={color} stroke="none" />;
  const bands = ['#F23645', '#FF9800', '#FFEB3B', '#089981', '#2962FF'];
  return (
    <>
      {bands.map((band, i) => (
        <rect key={band} x={5 + i * 3.6} y="22" width="3.6" height="3" fill={band} stroke="none" />
      ))}
    </>
  );
}

/** The line's color: a pencil over a bar of the color. */
export function LineColorIcon({ color, mixed = false }: { color: string; mixed?: boolean }) {
  return (
    <Icon>
      <path d="M8.5 17.5 18 8l2.5 2.5L11 20H8.5zM16 10l2.5 2.5" />
      <ColorBar color={color} mixed={mixed} />
    </Icon>
  );
}

/** The background's color: a paint bucket over a bar of the color (TradingView's, 2021 GIF). */
export function FillColorIcon({ color, mixed = false }: { color: string; mixed?: boolean }) {
  return (
    <Icon>
      <path d="m7 12.5 6-6 6.5 6.5-6 6zM13 6.5 11 4.5M21.5 15.5s1.5 2 1.5 3a1.5 1.5 0 0 1-3 0c0-1 1.5-3 1.5-3z" />
      <ColorBar color={color} mixed={mixed} />
    </Icon>
  );
}

/** The text's color: a T over a bar of the color (TradingView's, 2021 GIF). */
export function TextColorIcon({ color, mixed = false }: { color: string; mixed?: boolean }) {
  return (
    <Icon>
      <path d="M8 6.5h12M14 6.5v13" />
      <ColorBar color={color} mixed={mixed} />
    </Icon>
  );
}

/** A line style's sample: solid, dashed or dotted. */
export function LineStyleIcon({ style }: { style: 'solid' | 'dashed' | 'dotted' }) {
  const dash = style === 'dashed' ? '4 3' : style === 'dotted' ? '1 2.5' : undefined;
  return (
    <Icon>
      <path d="M5 14.5h18" strokeLinecap="butt" strokeWidth="2" strokeDasharray={dash} />
    </Icon>
  );
}

export function GearIcon() {
  return (
    <Icon>
      <path d="M12.6 4.5h2.8l.6 2.6 1.8.8 2.3-1.4 2 2-1.4 2.3.8 1.8 2.6.6v2.8l-2.6.6-.8 1.8 1.4 2.3-2 2-2.3-1.4-1.8.8-.6 2.6h-2.8l-.6-2.6-1.8-.8-2.3 1.4-2-2 1.4-2.3-.8-1.8-2.6-.6v-2.8l2.6-.6.8-1.8-1.4-2.3 2-2 2.3 1.4 1.8-.8z" />
      <circle cx="14" cy="14" r="3.5" />
    </Icon>
  );
}

/**
 * Templates (D3b): three line samples in a frame, a thick one under two thin ones (ours:
 * TradingView's icon isn't traced yet, provisional §11).
 */
export function TemplatesIcon() {
  return (
    <Icon>
      <rect x="5.5" y="5.5" width="17" height="17" rx="2" />
      <path d="M9 10.5h10M9 14.5h10" />
      <path d="M9 18.5h10" strokeWidth="2" strokeLinecap="butt" />
    </Icon>
  );
}

/** The floating toolbar's More (⋯): three dots across, opening the drawing's menu (D3a). */
export function MoreIcon() {
  return (
    <Icon>
      {[8.5, 14, 19.5].map((x) => (
        <circle key={x} cx={x} cy="14" r="1.5" fill="currentColor" stroke="none" />
      ))}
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

/** Clone: two squares, the back one showing at the top right (TradingView's menu icon). */
export function CloneIcon() {
  return (
    <Icon>
      <path d="M10.5 9.5v-3a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1h-3" />
      <rect x="5.5" y="9.5" width="13" height="13" rx="1" />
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

/** The kind a menu's item has now: a check mark in the icon column (TradingView's ✓). */
export function MenuCheckIcon() {
  return (
    <Icon>
      <path d="m8 14.5 4 4 8-9" />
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

/** Hide: an eye crossed out, the menus' item (TradingView's). */
export function HideIcon() {
  return (
    <Icon>
      <path d="M5 14s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z" />
      <circle cx="14" cy="14" r="3" />
      <path d="M6 21.5 22 6.5" />
    </Icon>
  );
}

/** Show: an open eye, the menus' item for hidden drawings. */
export function ShowIcon() {
  return (
    <Icon>
      <path d="M5 14s3.5-6 9-6 9 6 9 6-3.5 6-9 6-9-6-9-6z" />
      <circle cx="14" cy="14" r="3" />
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
