import type { ChartController } from '@tradingnerd/chart';
import type { Drawing, DrawingStyle, StoredPicture } from '@tradingnerd/core';
import { type DragEvent, useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { imageSrc } from '../data/api';
import frame from '../indicators/IndicatorSettingsDialog.module.css';
import { CloseIcon } from '../toolbar/icons';
import { drawingStore } from './drawingStore';
import styles from './ImageDialog.module.css';
import {
  type ChosenPicture,
  dragsFiles,
  firstFile,
  imageStyle,
  keptPicture,
  placePicture,
  problemOf,
  readChosen,
  replacedImage,
  sendPicture,
} from './imagePicture';
import { toolStyles } from './toolStyles';

/** The kinds the chooser offers: TradingView's dialog says "JPG, PNG or WEBP" (2025). */
export const PICTURE_ACCEPT = 'image/png,image/jpeg,image/webp';

/**
 * The zone a picture is chosen in (TradingView's: "Choose image", "JPG, PNG or WEBP", "Max size
 * 2MB"): a click opens the computer's chooser, a picture dragged from the computer drops in it.
 * Once there's one, it shows the picture whole, and a click chooses another. A picture that can't
 * be shown (its file gone from the gateway) leaves the zone's words, to choose another.
 */
export function PictureZone({
  picture,
  label,
  onFile,
}: {
  /** The picture to show, or null for the zone's words. */
  picture: string | null;
  label: string;
  onFile(file: File): void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  /** The picture that couldn't be shown, if it's still the one given. */
  const [broken, setBroken] = useState<string | null>(null);
  const shown = picture !== broken ? picture : null;
  const onDrag = (event: DragEvent) => {
    if (!dragsFiles(event)) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = 'copy';
    setOver(true);
  };
  return (
    <>
      <button
        type="button"
        className={styles.zone}
        aria-label={label}
        data-over={over || undefined}
        onClick={() => input.current?.click()}
        onDragEnter={onDrag}
        onDragOver={onDrag}
        onDragLeave={(event) => {
          // Leaving for one of its own parts isn't leaving it.
          if (!event.currentTarget.contains(event.relatedTarget as Node | null)) setOver(false);
        }}
        onDrop={(event) => {
          if (!dragsFiles(event)) return;
          event.preventDefault();
          setOver(false);
          const file = firstFile(event.dataTransfer);
          if (file) onFile(file);
        }}
      >
        {shown ? (
          <img
            className={styles.preview}
            src={shown}
            alt=""
            draggable={false}
            onError={() => setBroken(shown)}
          />
        ) : (
          <>
            <span className={styles.choose}>Choose image</span>
            <span className={styles.hint}>JPG, PNG or WEBP</span>
            <span className={styles.hint}>Max size 2MB</span>
          </>
        )}
      </button>
      <input
        ref={input}
        type="file"
        accept={PICTURE_ACCEPT}
        hidden
        onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          // The same file chosen again is a choice too.
          event.currentTarget.value = '';
          if (file) onFile(file);
        }}
      />
    </>
  );
}

/**
 * Transparency, 0 to 100%: TradingView's slider shows the picture's opacity, solid blue at the
 * right where the transparency is 0 (its images of 2022 and 2025), so it runs right to left and
 * its value is the transparency. No number shows, as on TradingView's.
 */
export function TransparencySlider({
  value,
  narrow = false,
  onChange,
}: {
  value: number;
  /** The settings' Style tab's, narrower than the Image dialog's (TradingView's two images). */
  narrow?: boolean;
  onChange(value: number): void;
}) {
  return (
    <input
      type="range"
      dir="rtl"
      className={narrow ? `${styles.slider} ${styles.narrow}` : styles.slider}
      min={0}
      max={100}
      step={1}
      value={value}
      aria-label="Transparency"
      aria-valuetext={`${value}%`}
      onChange={(event) => onChange(Number(event.currentTarget.value))}
    />
  );
}

/** A picture chosen in the dialog: read, shown, and on its way to the gateway since. */
interface Picked {
  chosen: ChosenPicture;
  /** Its preview, an object URL let go once another is chosen or the dialog closes. */
  url: string;
  upload: Promise<StoredPicture>;
}

/**
 * The Image dialog (TradingView's Image tool: "click on Select image or drag your chosen pic into
 * the image selection field and click Ok", its Help Center, How to insert images on the chart). A
 * picture chosen is read and sent to the gateway at once; Ok waits for it, then places it in the
 * middle of the price pane, selected, with the transparency set here, which the next Image starts
 * with. Ok with no picture, Cancel, ✕ and Escape close it, placing nothing. A picture pasted
 * while it's open is chosen too.
 */
export function ImageDialog({ chart }: { chart: ChartController | null }) {
  const titleId = useId();
  const dialog = useRef<HTMLDivElement>(null);
  const [picked, setPicked] = useState<Picked | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [transparency, setTransparency] = useState(() => imageStyle().transparency);
  const [waiting, setWaiting] = useState(false);
  /** The picture shown now, its preview's URL let go when it's replaced or the dialog closes. */
  const current = useRef<Picked | null>(null);
  /** The latest file being read: one read before it that finishes later is dropped. */
  const reading = useRef(0);
  const alive = useRef(true);

  const close = () => drawingStore.closeImageDialog();

  const choose = async (file: File) => {
    if (waiting) return;
    const turn = ++reading.current;
    setProblem(null);
    const chosen = await readChosen(file);
    if (!alive.current || turn !== reading.current) return;
    if (typeof chosen === 'string') {
      setProblem(chosen);
      return;
    }
    if (current.current) URL.revokeObjectURL(current.current.url);
    const next = { chosen, url: URL.createObjectURL(file), upload: sendPicture(file) };
    current.current = next;
    setPicked(next);
  };
  const chooseRef = useRef(choose);
  chooseRef.current = choose;

  const ok = async () => {
    const shown = current.current;
    if (!shown) {
      close();
      return;
    }
    setWaiting(true);
    setProblem(null);
    try {
      // Not kept (the gateway away when it was chosen): sent again.
      const stored = await shown.upload.catch(() => {
        shown.upload = sendPicture(shown.chosen.file);
        return shown.upload;
      });
      if (!alive.current) return;
      const style = { ...imageStyle(), transparency };
      const failed = placePicture(chart, stored, shown.chosen, style);
      if (failed) {
        setProblem(failed);
        setWaiting(false);
        return;
      }
      toolStyles.set('image', style);
      close();
    } catch (error) {
      if (!alive.current) return;
      setProblem(problemOf(error));
      setWaiting(false);
    }
  };

  useEffect(() => {
    alive.current = true;
    dialog.current?.querySelector<HTMLElement>(`.${styles.zone}`)?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return;
      event.preventDefault();
      drawingStore.closeImageDialog();
    };
    // A picture pasted while the dialog is open is the one chosen (ours: as a drop is).
    const onPaste = (event: ClipboardEvent) => {
      const file = firstFile(event.clipboardData);
      if (!file) return;
      event.preventDefault();
      void chooseRef.current(file);
    };
    document.addEventListener('keydown', onKeyDown);
    document.addEventListener('paste', onPaste);
    return () => {
      alive.current = false;
      document.removeEventListener('keydown', onKeyDown);
      document.removeEventListener('paste', onPaste);
      if (current.current) URL.revokeObjectURL(current.current.url);
      current.current = null;
    };
  }, []);

  return createPortal(
    <div className={frame.backdrop}>
      <div
        ref={dialog}
        className={styles.dialog}
        role="dialog"
        aria-modal="true"
        aria-labelledby={titleId}
      >
        <header className={frame.header}>
          <h2 id={titleId} className={frame.title}>
            Image
          </h2>
          <button type="button" className={frame.close} aria-label="Close" onClick={close}>
            <CloseIcon />
          </button>
        </header>
        <div className={styles.body}>
          <PictureZone
            picture={picked?.url ?? null}
            label="Choose image"
            onFile={(file) => void choose(file)}
          />
          {problem && (
            <p className={styles.problem} role="alert">
              {problem}
            </p>
          )}
          <div className={styles.row}>
            <span>Transparency</span>
            <TransparencySlider value={transparency} onChange={setTransparency} />
          </div>
        </div>
        <footer className={frame.footer}>
          <button type="button" className={`${frame.secondary} ${styles.end}`} onClick={close}>
            Cancel
          </button>
          <button
            type="button"
            className={`${frame.primary} ${styles.ok}`}
            aria-busy={waiting}
            disabled={waiting}
            onClick={() => void ok()}
          >
            Ok
          </button>
        </footer>
      </div>
    </div>,
    document.body,
  );
}

/**
 * The Style tab of an Image's settings (TradingView's blog, Adding images to the chart, June 2022,
 * its image of the dialog; its Help Center, How to insert images on the chart: "replace it with
 * another one by clicking on the preview area"): the picture, which a click or a drop replaces,
 * fitted in its box at the same centre once the gateway keeps it; then its Transparency. Each
 * change shows on the chart at once, kept by Ok and undone by Cancel, as the dialog's others are.
 */
export function ImageStyle({
  drawing,
  onStyle,
  onDrawing,
}: {
  drawing: Drawing;
  onStyle(change: Partial<DrawingStyle>): void;
  onDrawing(drawing: Drawing): void;
}) {
  const [problem, setProblem] = useState<string | null>(null);
  /** The drawing as it is now and its setter, for a picture kept after a change meanwhile. */
  const latest = useRef({ drawing, onDrawing });
  latest.current = { drawing, onDrawing };
  /** The latest picture being read: one before it that finishes later is dropped. */
  const reading = useRef(0);
  const alive = useRef(true);
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  const replace = async (file: File) => {
    const turn = ++reading.current;
    setProblem(null);
    const kept = await keptPicture(file);
    // The dialog closed meanwhile (Cancel undid what it showed), or another was chosen.
    if (!alive.current || turn !== reading.current) return;
    if (typeof kept === 'string') {
      setProblem(kept);
      return;
    }
    latest.current.onDrawing(replacedImage(latest.current.drawing, kept));
  };

  return (
    <>
      <div className={styles.styleTab}>
        <PictureZone
          picture={drawing.image ? imageSrc(drawing.image.file) : null}
          label="Replace image"
          onFile={(file) => void replace(file)}
        />
        {problem && (
          <p className={styles.problem} role="alert">
            {problem}
          </p>
        )}
      </div>
      <div className={frame.row}>
        <span className={frame.label}>Transparency</span>
        <TransparencySlider
          value={drawing.style.transparency}
          narrow
          onChange={(transparency) => onStyle({ transparency })}
        />
      </div>
    </>
  );
}
