import type { ChartController } from '@tradingnerd/chart';
import { newDrawing, newDrawingId, styleWithoutText } from '@tradingnerd/core';
import { isEditable } from '../lib/dom';
import { DRAWINGS_TYPE, heldText, whatToPaste } from './clipboard';
import { selectAdded } from './DrawingMenu';
import { drawingStore } from './drawingStore';
import {
  dragsFiles,
  firstFile,
  type ImagePlace,
  imageStyle,
  keptPicture,
  NO_PLACE,
  NO_ROOM,
  placePicture,
} from './imagePicture';
import { toolStyles } from './toolStyles';

/**
 * ⌘C, ⌘V and pictures dropped on the chart (docs/SPEC.md §5.27, D5d2), through the browser's own
 * copy, paste and drop events (clipboard.ts): Copy puts the selected drawings on the computer's
 * clipboard; a paste places a picture as an Image, drawings as they were copied, and text as a
 * Text, each selected; a picture dropped on the chart is placed where it's let go. A field or a
 * dialog keeps its own copy and paste, and a file let go anywhere else on the page isn't opened
 * in the tab.
 */

/** A paste or a drop that couldn't be placed, as the chart's notice says it. */
export interface ChartProblem {
  what: string;
  why: string;
}

export const IMAGE_FAILED = "The image couldn't be added.";
export const TEXT_FAILED = "The text couldn't be added.";
/** No bars or prices on the chart yet to put pasted text on (ours; provisional §11). */
export const NO_PLACE_TEXT = 'The chart has no bars to place the text on yet';

/**
 * Pasted text placed as a new Text in the Text tool's last style (D3b), its point at the price
 * pane's middle (ours, as a pasted picture's; provisional §11), selected. Null once placed, else
 * why it couldn't be.
 */
export function placeText(chart: ChartController, text: string): string | null {
  const place = chart.imagePlace();
  if (!place) return NO_PLACE_TEXT;
  const made = newDrawing(newDrawingId(), 'text', [place.centre]);
  const given = toolStyles.styleOf('text');
  const style = given ? styleWithoutText(given) : made.style;
  style.text.value = text;
  const id = drawingStore.addDrawing({ ...made, style });
  if (!id) return NO_ROOM;
  selectAdded(chart, [id]);
  return null;
}

/** A field's or a dialog's own copy and paste, not the chart's. */
const theirs = (event: Event): boolean =>
  isEditable(event.target) || document.querySelector('[role="dialog"]') !== null;

/** Text selected on the page: the browser's to copy. */
const textSelected = (): boolean => window.getSelection()?.isCollapsed === false;

/**
 * Listens for copy, paste and drops for the chart until the function it returns is called. Each
 * paste or drop that can't be placed is told to `onProblem`.
 */
export function installChartClipboard(
  chart: ChartController,
  element: HTMLElement,
  onProblem: (problem: ChartProblem) => void,
): () => void {
  let installed = true;

  /** A picture pasted or dropped: read, kept by the gateway, then placed where it was given. */
  const takePicture = (file: File, place: ImagePlace | null) => {
    // Nowhere to put it: neither read nor kept.
    if (!place) {
      onProblem({ what: IMAGE_FAILED, why: NO_PLACE });
      return;
    }
    const symbol = drawingStore.get().symbol;
    void keptPicture(file).then((kept) => {
      // The chart is gone (the page's layout changed): nothing to place it on.
      if (!installed) return;
      if (typeof kept === 'string') {
        onProblem({ what: IMAGE_FAILED, why: kept });
        return;
      }
      // Another symbol meanwhile: the middle of its pane, not a time and price of the last.
      const where = drawingStore.get().symbol === symbol ? place : chart.imagePlace();
      const why = placePicture(chart, kept.stored, kept.chosen, imageStyle(), where);
      if (why) onProblem({ what: IMAGE_FAILED, why });
    });
  };

  const onCopy = (event: ClipboardEvent) => {
    if (event.defaultPrevented) return;
    if (theirs(event) || textSelected()) {
      // Something else is copied: what's on the clipboard now is pasted first.
      drawingStore.clipboardChanged();
      return;
    }
    const drawings = drawingStore.copy(chart.selectedDrawings());
    if (drawings.length === 0 || !event.clipboardData) return;
    // Only tradingNerd's type: the clipboard's last picture or text is replaced, as a copy does.
    event.clipboardData.setData(DRAWINGS_TYPE, heldText(drawings));
    event.preventDefault();
    drawingStore.clipboardChanged();
  };

  const onCut = (event: ClipboardEvent) => {
    if (theirs(event) || textSelected()) drawingStore.clipboardChanged();
  };

  const onPaste = (event: ClipboardEvent) => {
    if (event.defaultPrevented || theirs(event)) return;
    const pasted = whatToPaste(
      event.clipboardData,
      drawingStore.copiedFirst(),
      () => drawingStore.copied().length > 0,
    );
    switch (pasted.kind) {
      case 'none':
        return;
      case 'copied':
      case 'drawings': {
        const ids = drawingStore.paste(pasted.kind === 'drawings' ? pasted.drawings : undefined);
        if (ids.length === 0) return;
        event.preventDefault();
        selectAdded(chart, ids);
        return;
      }
      case 'picture':
        event.preventDefault();
        takePicture(pasted.file, chart.imagePlace());
        return;
      case 'text': {
        event.preventDefault();
        const why = placeText(chart, pasted.text);
        if (why) onProblem({ what: TEXT_FAILED, why });
        return;
      }
    }
  };

  // On Linux the browser pastes the text last selected with a click of the mouse wheel. Here that
  // click removes what it's on (§4.52), and would leave a Text too; a field keeps its own.
  const onWheelClick = (event: MouseEvent) => {
    if (event.button === 1 && !theirs(event)) event.preventDefault();
  };

  // The window lost focus: something may be copied elsewhere, to be pasted first.
  const onBlur = (event: FocusEvent) => {
    if (event.target === window) drawingStore.clipboardChanged();
  };

  /** A picture from the computer dragged over the chart, with no dialog open: it may drop. */
  const onDragOver = (event: DragEvent) => {
    if (!dragsFiles(event) || document.querySelector('[role="dialog"]')) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'copy';
  };

  const onDrop = (event: DragEvent) => {
    if (!dragsFiles(event) || document.querySelector('[role="dialog"]')) return;
    event.preventDefault();
    // Several files: the first is taken (ours; provisional §11).
    const file = firstFile(event.dataTransfer);
    if (file) takePicture(file, chart.imagePlace({ x: event.clientX, y: event.clientY }));
  };

  // A file dragged anywhere the page doesn't take it: let go, it isn't opened in the tab.
  const onPageDrag = (event: DragEvent) => {
    if (event.defaultPrevented || !dragsFiles(event)) return;
    event.preventDefault();
    if (event.dataTransfer) event.dataTransfer.dropEffect = 'none';
  };

  document.addEventListener('copy', onCopy);
  document.addEventListener('cut', onCut);
  document.addEventListener('paste', onPaste);
  document.addEventListener('mouseup', onWheelClick);
  window.addEventListener('blur', onBlur);
  element.addEventListener('dragenter', onDragOver);
  element.addEventListener('dragover', onDragOver);
  element.addEventListener('drop', onDrop);
  window.addEventListener('dragover', onPageDrag);
  window.addEventListener('drop', onPageDrag);
  return () => {
    installed = false;
    document.removeEventListener('copy', onCopy);
    document.removeEventListener('cut', onCut);
    document.removeEventListener('paste', onPaste);
    document.removeEventListener('mouseup', onWheelClick);
    window.removeEventListener('blur', onBlur);
    element.removeEventListener('dragenter', onDragOver);
    element.removeEventListener('dragover', onDragOver);
    element.removeEventListener('drop', onDrop);
    window.removeEventListener('dragover', onPageDrag);
    window.removeEventListener('drop', onPageDrag);
  };
}
