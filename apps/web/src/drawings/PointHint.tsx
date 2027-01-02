import { useState } from 'react';
import { readJson, writeJson } from '../lib/storage';
import { CloseIcon } from '../toolbar/icons';
import styles from './PointHint.module.css';

/** Kept once it's closed: it isn't shown again in this browser (ours, provisional §11). */
export const POINT_HINT_KEY = 'tn.drawings.pointHintClosed';

/**
 * TradingView's hint while an Anchored VWAP or a volume profile is placed, over the time scale
 * (videos' stills of 2025 and 2026: docs/SPEC.md §4.60; D9c).
 */
export function PointHint({
  bottom,
}: {
  /** The time scale's height, px: it stands over that. */
  bottom: number;
}) {
  const [closed, setClosed] = useState(() => readJson(POINT_HINT_KEY) === true);
  if (closed) return null;
  return (
    <div className={styles.hint} style={{ bottom: bottom + 4 }} role="status">
      Click to set a point
      <button
        type="button"
        className={styles.close}
        aria-label="Close hint"
        onClick={() => {
          writeJson(POINT_HINT_KEY, true);
          setClosed(true);
        }}
      >
        <CloseIcon />
      </button>
    </div>
  );
}
