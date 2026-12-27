import type { Locator, Page } from '@playwright/test';
import { chartState, expect, openChart, paneOrigin, settle, test } from './fixtures';

/**
 * A sideways swipe never goes back a page (docs/SPEC.md §4.51): over the bars it scrolls them, and
 * anywhere else it does nothing. Chromium leaves the app without the rule in styles/global.css
 * (SPEC §11, item 495). Safari doesn't keep to that rule, so it has a guard of its own
 * (src/lib/swipeGuard.ts), tried here with the rule taken away.
 */

const boxOf = async (locator: Locator) => {
  const box = await locator.boundingBox();
  if (!box) throw new Error('not on the page');
  return box;
};

/** Where the pointer swipes, each over another part of the app. */
const PLACES: Record<string, (page: Page) => Promise<{ x: number; y: number }>> = {
  'the top bar': async (page) => {
    const box = await boxOf(page.getByRole('banner'));
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  },
  'the left toolbar': async () => ({ x: 25, y: 300 }),
  'the right toolbar': async (page) => ({ x: (page.viewportSize()?.width ?? 0) - 20, y: 300 }),
  'the watchlist': async (page) => {
    const box = await boxOf(page.locator('button[data-symbol="BINANCE:LINKUSDT"]'));
    return { x: box.x + 30, y: box.y + 10 };
  },
  'a dialog': async (page) => {
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    const box = await boxOf(page.getByRole('dialog'));
    return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  },
  'a dialog’s backdrop': async (page) => {
    await page.getByRole('button', { name: 'Settings', exact: true }).click();
    await expect(page.getByRole('dialog')).toBeVisible();
    return { x: 150, y: 600 };
  },
  'Symbol Search': async (page) => {
    await page.keyboard.press('b');
    const box = await boxOf(page.getByRole('dialog', { name: 'Symbol Search' }));
    return { x: box.x + 60, y: box.y + box.height / 2 };
  },
};

/** Swept back six times, as the fingers do. */
async function swipeBack(page: Page, at: { x: number; y: number }): Promise<void> {
  await page.mouse.move(at.x, at.y);
  for (let i = 0; i < 6; i++) await page.mouse.wheel(-400, 0);
  await page.waitForTimeout(300);
}

/** Chromium goes back a page only at the click after the swipe (SPEC §11, item 495). */
async function expectStays(page: Page): Promise<void> {
  // The logo's place, where a click does nothing; on a page being left it may never end.
  await page.mouse.click(5, 5).catch(() => {});
  await page.waitForTimeout(600);
  await expect(page).toHaveURL('http://127.0.0.1:5173/');
}

/** The app, with an empty page before it to go back to. */
async function openAfterAPage(page: Page): Promise<void> {
  await page.goto('about:blank');
  await openChart(page);
  await settle(page);
}

for (const [name, at] of Object.entries(PLACES)) {
  test(`a swipe back over ${name} stays in the app`, async ({ page }) => {
    await openAfterAPage(page);
    await swipeBack(page, await at(page));
    await expectStays(page);
  });

  test(`in Safari, the guard stops a swipe back over ${name}`, async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(Navigator.prototype, 'vendor', { get: () => 'Apple Computer, Inc.' });
    });
    await openAfterAPage(page);
    await page.addStyleTag({ content: 'html, body { overscroll-behavior-x: auto !important; }' });
    await swipeBack(page, await at(page));
    await expectStays(page);
  });
}

test('over the bars a swipe back scrolls them, and stays in the app', async ({ page }) => {
  await openAfterAPage(page);
  const before = (await chartState(page)).scrollPosition;
  const origin = await paneOrigin(page);
  await swipeBack(page, { x: origin.x + 500, y: origin.y + 300 });
  expect((await chartState(page)).scrollPosition).toBeLessThan(before);
  await expectStays(page);
});

test('in Safari, the guard leaves alone a list with room, a scroll up or down and a pinch', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(Navigator.prototype, 'vendor', { get: () => 'Apple Computer, Inc.' });
  });
  await openChart(page);
  await page.evaluate(() => {
    const wide = document.createElement('div');
    wide.id = 'wide';
    wide.style.cssText =
      'position:fixed;left:300px;top:300px;width:200px;height:100px;overflow-x:auto;z-index:99;background:#222';
    wide.innerHTML = '<div style="width:600px;height:80px"></div>';
    document.body.append(wide);
    addEventListener('wheel', (event) => {
      wide.dataset.stopped = String(event.defaultPrevented);
    });
  });
  const wide = page.locator('#wide');
  await page.mouse.move(400, 350);
  // To the right it has room, so it scrolls; at its start, a swipe back would leave the page.
  await page.mouse.wheel(100, 0);
  await expect.poll(() => wide.evaluate((element) => element.scrollLeft)).toBeGreaterThan(0);
  await expect(wide).toHaveAttribute('data-stopped', 'false');
  await wide.evaluate((element) => {
    element.scrollLeft = 0;
  });
  await page.mouse.wheel(-100, 0);
  await expect(wide).toHaveAttribute('data-stopped', 'true');
  // Mostly up or down is never the guard's, nor a pinch, which comes as a wheel with Ctrl.
  await page.mouse.wheel(-20, 100);
  await expect(wide).toHaveAttribute('data-stopped', 'false');
  await page.mouse.wheel(-100, 0);
  await expect(wide).toHaveAttribute('data-stopped', 'true');
  await wide.evaluate((element) => {
    const pinch = { deltaX: -100, ctrlKey: true, bubbles: true, cancelable: true };
    element.dispatchEvent(new WheelEvent('wheel', pinch));
  });
  await expect(wide).toHaveAttribute('data-stopped', 'false');
});
