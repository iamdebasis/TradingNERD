/**
 * A sideways swipe stays in the app (docs/SPEC.md §4.51): two fingers swept across the trackpad
 * where nothing scrolls sideways make a browser go back a page, losing what's open. Chrome and
 * Firefox keep to `overscroll-behavior-x: none` (styles/global.css). Safari goes back all the
 * same, and only a wheel event whose default is prevented stops it (WebKit bug 240183), so it
 * gets this guard, which Safari alone needs: a wheel listener that isn't passive has the browser
 * wait for it before it scrolls. Provisional: to be checked by hand in Safari (§11, item 495).
 */

/** Safari, and every browser on an iPad, which is Safari underneath. */
export const isSafari = (browser: Pick<Navigator, 'vendor'> = navigator): boolean =>
  browser.vendor.startsWith('Apple');

/** Whether something under the pointer still scrolls sideways that way: the swipe is its own. */
function scrollsAcross(from: EventTarget | null, across: number): boolean {
  for (let el = from instanceof Element ? from : null; el; el = el.parentElement) {
    const room = el.scrollWidth - el.clientWidth;
    if (room <= 0 || !/auto|scroll/.test(getComputedStyle(el).overflowX)) continue;
    // A pixel's part is no room: zoomed pages stop between two.
    if (across < 0 ? el.scrollLeft > 0 : el.scrollLeft < room - 1) return true;
  }
  return false;
}

export function installSwipeGuard(page: Window): void {
  page.addEventListener(
    'wheel',
    (event) => {
      // The chart and the code editor take their own; a pinch is a wheel with Ctrl.
      if (event.defaultPrevented || event.ctrlKey) return;
      if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
      if (!scrollsAcross(event.target, event.deltaX)) event.preventDefault();
    },
    { passive: false },
  );
}
