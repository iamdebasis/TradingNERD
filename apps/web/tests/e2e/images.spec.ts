import { createHash } from 'node:crypto';
import type { Locator, Page } from '@playwright/test';
import {
  type Bar,
  type Drawing,
  type DrawingImage,
  MAX_IMAGE_BYTES,
  newDrawing,
  newImageDrawing,
  PICTURE_PROBLEMS,
} from '@tradingnerd/core';
import { PNG } from 'pngjs';
import {
  chartBars,
  chartCall,
  chartState,
  expect,
  type MockMarket,
  openChart,
  paneOrigin,
  settle,
  test,
} from './fixtures';

/**
 * The Image, milestone D5d2 (docs/SPEC.md §5.27): the Annotation menu's Content section; the Image
 * dialog (a picture chosen, dropped or pasted in it, checked, sent to the gateway, placed with Ok
 * in the price pane's middle with its Transparency); a picture pasted on the chart (⌘V) or
 * dropped on it, and pasted text made a Text; Copy putting drawings first; an Image's corners and
 * body dragged; its settings' Style tab replacing its picture; its picture drawn under the
 * candles, its edges on device pixels, with its Transparency; what's said when one can't be added;
 * and ten big pictures among a hundred drawings.
 *
 * TradingView's own: its Help Center, How to insert images on the chart (September 2025, with its
 * images of the menu and the dialog), its blog, Adding images to the chart (June 2022), and its
 * idea How to add images to your charts? (July 2022). Rules they don't show are ours, provisional
 * (SPEC §11).
 */

const SYMBOL = 'BINANCE:XRPUSDT';

interface Pt {
  x: number;
  y: number;
}

interface Box {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

interface ShapeDebug {
  id: string;
  pane: number;
  shownHandles: Pt[];
  image: { centre: Pt; box: Box; picture: 'loading' | 'in' | 'none' | null } | null;
}

interface DrawingsDebug {
  drawings: Drawing[];
  selection: string[];
  shapes: ShapeDebug[];
  settings: { tool: string | null };
}

type DebugChart = {
  debugDrawings(): DrawingsDebug;
  selectDrawings(ids: string[]): void;
  setDrawingSettings(settings: { hideAll: boolean }): void;
};

type DebugWindow = { __tradingNerd?: { chart: DebugChart | null } };

async function drawingsState(page: Page): Promise<DrawingsDebug> {
  const state = await page.evaluate(
    () => (window as unknown as DebugWindow).__tradingNerd?.chart?.debugDrawings() ?? null,
  );
  if (!state) throw new Error('The chart is not mounted');
  return state;
}

const drawingsOf = async (page: Page) => (await drawingsState(page)).drawings;
const imagesOf = async (page: Page) =>
  (await drawingsOf(page)).filter((drawing) => drawing.tool === 'image');

/** An Image as the chart paints it on the price pane, in page px. */
async function imageShape(page: Page, id: string) {
  const origin = await paneOrigin(page);
  const shape = (await drawingsState(page)).shapes.find((s) => s.id === id && s.pane === 0);
  if (!shape?.image) throw new Error(`Image ${id} isn't shown`);
  const { centre, box, picture } = shape.image;
  return {
    centre: { x: origin.x + centre.x, y: origin.y + centre.y },
    box: {
      left: origin.x + box.left,
      top: origin.y + box.top,
      right: origin.x + box.right,
      bottom: origin.y + box.bottom,
    },
    picture,
    handles: shape.shownHandles.map((p) => ({ x: origin.x + p.x, y: origin.y + p.y })),
  };
}

/** A picture of `width` × `height` px in one color, as a PNG file's bytes. */
function pngOf(width: number, height: number, [r, g, b, a] = [0, 0, 255, 255]): Buffer {
  const png = new PNG({ width, height });
  for (let i = 0; i < width * height; i++) png.data.set([r, g, b, a], i * 4);
  return PNG.sync.write(png);
}

/** A picture of blue and green squares of `block` px, as a PNG file's bytes. */
function checkerOf(width: number, height: number, block: number): Buffer {
  const png = new PNG({ width, height });
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const green = (Math.floor(x / block) + Math.floor(y / block)) % 2 === 1;
      png.data.set(green ? [0, 255, 0, 255] : [0, 0, 255, 255], (y * width + x) * 4);
    }
  }
  return PNG.sync.write(png);
}

/** How far past a whole device px a place in CSS px falls, at 2×: 0 to 1. */
const phaseOf = (css: number) => css * 2 - Math.floor(css * 2);

/** The picture's name as the gateway keeps it: its SHA-256 and its kind. */
const fileOf = (market: MockMarket, bytes: Buffer) =>
  [...market.images].find(([, kept]) => kept.equals(bytes))?.[0] ?? null;

const toolbarOf = (page: Page) => page.getByRole('navigation', { name: 'Drawing tools' });
const floating = (page: Page) => page.getByRole('toolbar', { name: 'Drawing toolbar' });
const imageDialog = (page: Page) => page.getByRole('dialog', { name: 'Image', exact: true });
const favoritesOf = (page: Page) => page.getByRole('toolbar', { name: 'Favorite drawing tools' });

async function openAnnotation(page: Page): Promise<Locator> {
  const tab = toolbarOf(page).getByRole('button', {
    name: 'Annotation tools',
    exact: true,
    includeHidden: true,
  });
  await tab.locator('..').hover();
  await tab.click();
  const menu = page.getByRole('menu', { name: 'Annotation tools' });
  await expect(menu).toBeVisible();
  return menu;
}

/** The Image tool chosen from its menu: its dialog, open. */
async function openImageDialog(page: Page): Promise<Locator> {
  const menu = await openAnnotation(page);
  await menu.getByRole('menuitemradio', { name: 'Image', exact: true }).click();
  const dialog = imageDialog(page);
  await expect(dialog).toBeVisible();
  return dialog;
}

/** Files given to a picture zone's chooser, as if picked in the computer's own. */
const chooseFiles = (
  scope: Locator,
  files:
    | { name: string; mimeType: string; buffer: Buffer }
    | { name: string; mimeType: string; buffer: Buffer }[],
) => scope.locator('input[type="file"]').setInputFiles(files);

const png = (name: string, buffer: Buffer) => ({ name, mimeType: 'image/png', buffer });

/**
 * Files dragged from the computer and let go at a page point, as the browser fires it: dragenter,
 * dragover and drop on what's there. Whether each was taken (its default prevented), and the
 * drop effect the page asked for.
 */
async function dropFiles(
  page: Page,
  at: Pt,
  files: { name: string; type: string; buffer: Buffer }[],
) {
  return page.evaluate(
    ({ at, files }) => {
      const target = document.elementFromPoint(at.x, at.y);
      if (!target) throw new Error('Nothing at the drop point');
      const data = new DataTransfer();
      for (const file of files) {
        const bytes = Uint8Array.from(atob(file.base64), (c) => c.charCodeAt(0));
        data.items.add(new File([bytes], file.name, { type: file.type }));
      }
      // The drop effect each handler asks for. Chromium sets it only on a real drag's
      // DataTransfer, so this one keeps what's asked.
      let effect = 'unset';
      Object.defineProperty(data, 'dropEffect', {
        configurable: true,
        get: () => effect,
        set: (value: string) => {
          effect = value;
        },
      });
      const fire = (type: string) => {
        const event = new DragEvent(type, {
          dataTransfer: data,
          clientX: at.x,
          clientY: at.y,
          bubbles: true,
          cancelable: true,
        });
        target.dispatchEvent(event);
        return event.defaultPrevented;
      };
      const enter = fire('dragenter');
      const over = fire('dragover');
      const asked = effect;
      const drop = fire('drop');
      return { enter, over, drop, effect: asked };
    },
    {
      at,
      files: files.map((f) => ({
        name: f.name,
        type: f.type,
        base64: f.buffer.toString('base64'),
      })),
    },
  );
}

/** A picture put on the computer's clipboard, as a screenshot copied is. */
async function copyPicture(page: Page, bytes: Buffer): Promise<void> {
  await page.evaluate(async (base64) => {
    const data = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
    const picture = new Blob([data], { type: 'image/png' });
    await navigator.clipboard.write([new ClipboardItem({ 'image/png': picture })]);
  }, bytes.toString('base64'));
}

const copyText = (page: Page, text: string) =>
  page.evaluate((text) => navigator.clipboard.writeText(text), text);

/** Nothing on the clipboard from a test before (the browser keeps one for all its pages). */
const emptyClipboard = (page: Page) => copyText(page, '');

/** The middle of the price pane, in page px. */
async function paneMiddle(page: Page): Promise<Pt> {
  const origin = await paneOrigin(page);
  const state = await chartState(page);
  return { x: origin.x + state.paneWidth / 2, y: origin.y + state.paneHeight / 2 };
}

/** The spacing of the bars, CSS px. */
async function barSpacing(page: Page): Promise<number> {
  const a = await chartCall<number | null>(page, 'barX', 100);
  const b = await chartCall<number | null>(page, 'barX', 101);
  if (a === null || b === null) throw new Error('Bars 100 and 101 aren’t shown');
  return b - a;
}

/** A place on the chart with nothing on it: the pointer there, a click and the keys there. */
async function focusChart(page: Page): Promise<void> {
  const origin = await paneOrigin(page);
  await page.mouse.click(origin.x + 40, origin.y + 40);
}

async function clickAt(page: Page, point: Pt): Promise<void> {
  await page.mouse.move(point.x, point.y, { steps: 4 });
  await page.mouse.click(point.x, point.y);
}

/** A press at one place, a move to another and a let go, in steps. */
async function dragFrom(page: Page, from: Pt, to: Pt): Promise<void> {
  await page.mouse.move(from.x, from.y, { steps: 4 });
  await page.mouse.down();
  await page.mouse.move(to.x, to.y, { steps: 10 });
  await page.mouse.up();
}

const select = (page: Page, id: string) =>
  page.evaluate(
    (id) => (window as unknown as DebugWindow).__tradingNerd?.chart?.selectDrawings([id]),
    id,
  );

/** The drawings hidden or shown for a moment, for a picture with and without. */
async function hideDrawings(page: Page, hideAll: boolean): Promise<void> {
  await page.evaluate((hideAll) => {
    const chart = (window as unknown as DebugWindow).__tradingNerd?.chart;
    if (!chart) throw new Error('The chart is not mounted');
    chart.setDrawingSettings({ hideAll });
  }, hideAll);
  await settle(page);
}

/** A bar's time, x and the middle of its body, and a price's y, in page px. */
async function barAt(page: Page, index: number) {
  const origin = await paneOrigin(page);
  const bar = (await chartBars(page))[index] as Bar;
  const x = await chartCall<number | null>(page, 'barX', index);
  const middle = (bar.open + bar.close) / 2;
  const y = await chartCall<number | null>(page, 'priceToY', middle);
  if (x === null || y === null) throw new Error(`Bar ${index} isn't shown`);
  return { bar, middle, x: origin.x + x, y: origin.y + y };
}

/** A bar well inside the view: its index. */
async function barInView(page: Page, share = 0.5): Promise<number> {
  const range = (await chartState(page)).logicalRange;
  if (!range) throw new Error('The chart has no range yet');
  return Math.round(range.from + (range.to - range.from) * share);
}

/**
 * The chart with these drawings on the symbol and these pictures kept by the gateway, as it would
 * serve them after a reload.
 */
async function withImages(
  page: Page,
  market: MockMarket,
  make: () => Promise<Drawing[]> | Drawing[],
  pictures: Buffer[],
) {
  for (const bytes of pictures) market.images.set(nameOf(bytes), bytes);
  market.drawings.set(SYMBOL, await make());
  await page.reload();
  await openChart(page);
  await expect.poll(async () => (await drawingsOf(page)).length).toBeGreaterThan(0);
}

/** A PNG's name as the gateway keeps it: its SHA-256 in hex. */
const nameOf = (bytes: Buffer) => `${createHash('sha256').update(bytes).digest('hex')}.png`;

/** An Image as the gateway would hold it: its centre on a bar, its picture of the size given. */
function storedImage(
  id: string,
  point: { time: number; price: number },
  bytes: Buffer,
  size: { width: number; height: number },
  box: { width: number; height: number } = size,
): Drawing {
  const image: DrawingImage = {
    file: nameOf(bytes),
    fileWidth: size.width,
    fileHeight: size.height,
    width: box.width,
    height: box.height,
  };
  return newImageDrawing(id, point, image);
}

/** A device px's color. */
function colorAt(image: PNG, x: number, y: number) {
  const i = (Math.round(y) * image.width + Math.round(x)) * 4;
  return { r: image.data[i] ?? 0, g: image.data[i + 1] ?? 0, b: image.data[i + 2] ?? 0 };
}

const isBlue = (c: { r: number; g: number; b: number }) => c.b > 230 && c.r < 30 && c.g < 30;

test.beforeEach(async ({ context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
});

test('lists the Image in the Annotation menu’s Content section, its row opening the Image dialog', async ({
  page,
}) => {
  await openChart(page);
  const menu = await openAnnotation(page);
  await expect(menu.getByRole('heading')).toHaveText(['Text and notes', 'Content']);
  const row = menu.getByRole('menuitemradio', { name: 'Image', exact: true });
  await expect(menu.getByRole('menuitemradio').last()).toHaveText('Image');
  // Its icon: a frame with a mountain and a sun, as TradingView's (its image of September 2025).
  await expect(row.locator('svg')).toHaveCount(1);
  await row.click();
  const dialog = imageDialog(page);
  await expect(dialog).toBeVisible();
  // No tool is held while it's open: the chart's cursor stays as it was.
  expect((await drawingsState(page)).settings.tool).toBeNull();
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);
  // The group's button takes it up: a click opens the dialog again.
  const button = toolbarOf(page).getByRole('button', { name: 'Image', exact: true });
  await expect(button).toBeVisible();
  await button.click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Close' }).click();
  await expect(dialog).toHaveCount(0);
  // Starred, on the favorites toolbar, whose button opens it too (D3b).
  const again = await openAnnotation(page);
  await again.getByRole('menuitemradio', { name: 'Image', exact: true }).hover();
  await again.getByRole('button', { name: 'Add Image to favorites' }).click();
  await page.keyboard.press('Escape');
  await favoritesOf(page).getByRole('button', { name: 'Image', exact: true }).click();
  await expect(dialog).toBeVisible();
});

test('lays the dialog out as TradingView’s: its zone’s words, Transparency, Cancel and Ok', async ({
  page,
}) => {
  await openChart(page);
  const dialog = await openImageDialog(page);
  const zone = dialog.getByRole('button', { name: 'Choose image' });
  await expect(zone).toHaveText(/Choose image\s*JPG, PNG or WEBP\s*Max size 2MB/);
  // 380 wide, its zone 339 × 189 (TradingView's Help Center image of September 2025, at 2.2×).
  expect((await dialog.boundingBox())?.width).toBe(380);
  const box = await zone.boundingBox();
  expect([box?.width, box?.height]).toEqual([340, 189]);
  await expect(zone).toBeFocused();
  const slider = dialog.getByRole('slider', { name: 'Transparency' });
  await expect(slider).toHaveValue('0');
  expect((await slider.boundingBox())?.width).toBe(180);
  // Its buttons: ✕, the zone, then Cancel and Ok in its footer.
  expect(
    await dialog
      .getByRole('button')
      .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label') ?? b.textContent)),
  ).toEqual(['Close', 'Choose image', 'Cancel', 'Ok']);
});

test('chooses a picture, sends it at once, and places it with Ok in the pane’s middle, selected, behind the candles', async ({
  page,
  market,
}) => {
  await openChart(page);
  const dialog = await openImageDialog(page);
  const bytes = pngOf(120, 80);
  // The zone opens the computer's chooser.
  const chooser = page.waitForEvent('filechooser');
  await dialog.getByRole('button', { name: 'Choose image' }).click();
  await (await chooser).setFiles(png('chart.png', bytes));
  // Shown whole in the zone, and on its way to the gateway before Ok.
  await expect(dialog.getByRole('button', { name: 'Choose image' }).locator('img')).toBeVisible();
  await expect.poll(() => market.imageUploads.length).toBe(1);
  expect(market.imageUploads[0]?.equals(bytes)).toBe(true);
  const file = fileOf(market, bytes);
  expect(file).toMatch(/^[0-9a-f]{64}\.png$/);
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => (await imagesOf(page)).length).toBe(1);
  const [image] = await imagesOf(page);
  if (!image) throw new Error('No image placed');
  expect(image.image).toEqual({ file, fileWidth: 120, fileHeight: 80, width: 120, height: 80 });
  expect(image.z).toBeLessThan(0);
  expect(image.style.transparency).toBe(0);
  expect((await drawingsState(page)).selection).toEqual([image.id]);
  // In the middle of the price pane: its height exactly, the bar nearest across.
  const middle = await paneMiddle(page);
  await expect.poll(async () => (await imageShape(page, image.id)).picture).toBe('in');
  const shape = await imageShape(page, image.id);
  expect(Math.abs(shape.centre.y - middle.y)).toBeLessThan(0.5);
  expect(Math.abs(shape.centre.x - middle.x)).toBeLessThanOrEqual((await barSpacing(page)) / 2);
  expect(shape.box.right - shape.box.left).toBeCloseTo(120, 5);
  expect(shape.box.bottom - shape.box.top).toBeCloseTo(80, 5);
  // Its four corners' handles, and the floating toolbar of an X post (provisional §11).
  expect(shape.handles).toHaveLength(4);
  await expect(floating(page)).toBeVisible();
  expect(
    await floating(page)
      .getByRole('button')
      .evaluateAll((buttons) => buttons.map((b) => b.getAttribute('aria-label'))),
  ).toEqual(['Templates', 'Settings', 'Lock', 'Remove', 'More']);
  // Kept by the gateway, with the drawing that shows it.
  await expect.poll(() => market.drawings.get(SYMBOL)?.length).toBe(1);
  expect(market.drawings.get(SYMBOL)?.[0]?.image?.file).toBe(file);
  // Its row in the Object tree, named Image.
  await page
    .getByRole('navigation', { name: 'Panels' })
    .getByRole('button', { name: 'Object tree and data window' })
    .click();
  const tree = page.getByRole('complementary', { name: 'Object tree panel' });
  await expect(tree.locator(`[data-row="d:${image.id}"]`)).toContainText('Image');
});

test('places nothing on Ok with no picture, or on Cancel; says why a picture can’t be taken, sending none', async ({
  page,
  market,
}) => {
  await openChart(page);
  let dialog = await openImageDialog(page);
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect(dialog).toHaveCount(0);
  dialog = await openImageDialog(page);
  const alert = dialog.getByRole('alert');
  await chooseFiles(dialog, {
    name: 'chart.gif',
    mimeType: 'image/gif',
    buffer: Buffer.from('GIF89a'),
  });
  await expect(alert).toHaveText(PICTURE_PROBLEMS.type);
  const big = Buffer.concat([pngOf(10, 10), Buffer.alloc(MAX_IMAGE_BYTES)]);
  await chooseFiles(dialog, png('big.png', big));
  await expect(alert).toHaveText(PICTURE_PROBLEMS.bytes);
  await chooseFiles(dialog, png('wide.png', pngOf(2001, 10)));
  await expect(alert).toHaveText(PICTURE_PROBLEMS.pixels);
  // A good one takes their place, and is sent.
  await chooseFiles(dialog, png('chart.png', pngOf(30, 20)));
  await expect(alert).toHaveCount(0);
  await expect.poll(() => market.imageUploads.length).toBe(1);
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect(dialog).toHaveCount(0);
  await settle(page);
  expect(await imagesOf(page)).toEqual([]);
  expect(market.drawingSaves).toEqual([]);
});

test('sends a picture again at Ok when the gateway wasn’t there, and says why when it won’t keep it', async ({
  page,
  market,
  consoleGuard,
}) => {
  consoleGuard.allow(/ERR_CONNECTION_REFUSED|status of 507/);
  await openChart(page);
  const dialog = await openImageDialog(page);
  market.failImages('unreachable');
  await chooseFiles(dialog, png('chart.png', pngOf(30, 20)));
  await expect.poll(() => market.imageUploads.length).toBe(1);
  market.failImages({ status: 507, message: 'No room left on the disk' });
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect(dialog.getByRole('alert')).toHaveText('No room left on the disk');
  expect(market.imageUploads).toHaveLength(2);
  await expect(dialog.getByRole('button', { name: 'Ok' })).toBeEnabled();
  market.failImages(null);
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect(dialog).toHaveCount(0);
  await expect.poll(async () => (await imagesOf(page)).length).toBe(1);
  expect(market.imageUploads).toHaveLength(3);
});

test('takes a picture dropped on its zone or pasted while the dialog is open, the last one placed', async ({
  page,
  market,
}) => {
  await openChart(page);
  await emptyClipboard(page);
  const dialog = await openImageDialog(page);
  const zone = dialog.getByRole('button', { name: 'Choose image' });
  const box = await zone.boundingBox();
  if (!box) throw new Error('No zone');
  const dropped = await dropFiles(page, { x: box.x + box.width / 2, y: box.y + box.height / 2 }, [
    { name: 'drop.png', type: 'image/png', buffer: pngOf(40, 30) },
  ]);
  expect(dropped).toMatchObject({ over: true, drop: true, effect: 'copy' });
  await expect(zone.locator('img')).toBeVisible();
  const first = await zone.locator('img').getAttribute('src');
  // Pasted while it's open: chosen in its place, not placed on the chart.
  await copyPicture(page, pngOf(60, 20, [255, 0, 0, 255]));
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(() => market.imageUploads.length).toBe(2);
  await expect(zone.locator('img')).not.toHaveAttribute('src', first ?? '');
  expect(await imagesOf(page)).toEqual([]);
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect.poll(async () => (await imagesOf(page)).length).toBe(1);
  expect((await imagesOf(page))[0]?.image).toMatchObject({ fileWidth: 60, fileHeight: 20 });
});

test('places the picture with the dialog’s Transparency, which the next Image starts with', async ({
  page,
}) => {
  await openChart(page);
  let dialog = await openImageDialog(page);
  await chooseFiles(dialog, png('chart.png', pngOf(30, 20)));
  const slider = dialog.getByRole('slider', { name: 'Transparency' });
  await slider.fill('40');
  await expect(slider).toHaveAttribute('aria-valuetext', '40%');
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect.poll(async () => (await imagesOf(page))[0]?.style.transparency).toBe(40);
  dialog = await openImageDialog(page);
  await expect(dialog.getByRole('slider', { name: 'Transparency' })).toHaveValue('40');
});

test('places a picture pasted on the chart in the pane’s middle, and one dropped where it’s let go', async ({
  page,
  market,
}) => {
  await openChart(page);
  await emptyClipboard(page);
  await focusChart(page);
  await copyPicture(page, pngOf(50, 40));
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(async () => (await imagesOf(page)).length).toBe(1);
  const [pasted] = await imagesOf(page);
  if (!pasted) throw new Error('Nothing pasted');
  expect(pasted.image).toMatchObject({ fileWidth: 50, fileHeight: 40, width: 50, height: 40 });
  expect((await drawingsState(page)).selection).toEqual([pasted.id]);
  const middle = await paneMiddle(page);
  const shape = await imageShape(page, pasted.id);
  expect(Math.abs(shape.centre.y - middle.y)).toBeLessThan(0.5);
  expect(Math.abs(shape.centre.x - middle.x)).toBeLessThanOrEqual((await barSpacing(page)) / 2);
  // Dropped: where it's let go, the nearest bar across.
  const origin = await paneOrigin(page);
  const at = { x: origin.x + 300, y: origin.y + 150 };
  const dropped = await dropFiles(page, at, [
    { name: 'a.png', type: 'image/png', buffer: pngOf(20, 20) },
    { name: 'b.png', type: 'image/png', buffer: pngOf(70, 70) },
  ]);
  expect(dropped).toMatchObject({ over: true, drop: true, effect: 'copy' });
  await expect.poll(async () => (await imagesOf(page)).length).toBe(2);
  const second = (await imagesOf(page)).find((d) => d.id !== pasted.id);
  if (!second) throw new Error('Nothing dropped');
  // The first of several files (ours; provisional §11).
  expect(second.image).toMatchObject({ fileWidth: 20, fileHeight: 20 });
  const placed = await imageShape(page, second.id);
  expect(Math.abs(placed.centre.y - at.y)).toBeLessThan(0.5);
  expect(Math.abs(placed.centre.x - at.x)).toBeLessThanOrEqual((await barSpacing(page)) / 2);
  expect(market.imageUploads).toHaveLength(2);
  // A file let go anywhere else on the page isn't opened in the tab.
  const watchlist = await page.getByRole('complementary', { name: 'Watchlist' }).boundingBox();
  if (!watchlist) throw new Error('No watchlist');
  const elsewhere = await dropFiles(page, { x: watchlist.x + 40, y: watchlist.y + 200 }, [
    { name: 'c.png', type: 'image/png', buffer: pngOf(10, 10) },
  ]);
  expect(elsewhere).toMatchObject({ over: true, drop: true, effect: 'none' });
  await settle(page);
  expect(await imagesOf(page)).toHaveLength(2);
  expect(market.imageUploads).toHaveLength(2);
});

test('pastes text as a Text in the pane’s middle, selected, its line endings made one', async ({
  page,
}) => {
  await openChart(page);
  await focusChart(page);
  await copyText(page, '  Buy the dip\r\nat support  ');
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  const [text] = await drawingsOf(page);
  expect(text?.tool).toBe('text');
  expect(text?.style.text.value).toBe('Buy the dip\nat support');
  expect((await drawingsState(page)).selection).toEqual([text?.id]);
  // Blank text pastes nothing.
  await copyText(page, '   ');
  await page.keyboard.press('ControlOrMeta+v');
  await settle(page);
  expect(await drawingsOf(page)).toHaveLength(1);
});

test('pastes drawings copied with the menu’s Copy before a picture already on the clipboard', async ({
  page,
  market,
}) => {
  await openChart(page);
  const index = await barInView(page);
  const a = await barAt(page, index);
  const b = await barAt(page, index + 10);
  market.drawings.set(SYMBOL, [
    newDrawing('a', 'trend-line', [
      { time: a.bar.time, price: a.middle },
      { time: b.bar.time, price: b.middle },
    ]),
  ]);
  await page.reload();
  await openChart(page);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(1);
  await copyPicture(page, pngOf(30, 30));
  // The menu's Copy can't reach the computer's clipboard: what it copied is pasted first.
  const line = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  await page.mouse.click(line.x, line.y, { button: 'right' });
  await page.getByRole('menu').getByRole('menuitem', { name: /^Copy/ }).click();
  await focusChart(page);
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(2);
  expect((await drawingsOf(page)).map((d) => d.tool)).toEqual(['trend-line', 'trend-line']);
  expect(market.imageUploads).toEqual([]);
  // ⌘C puts them on the computer's clipboard, in place of the picture: pasted again.
  await select(page, 'a');
  await page.keyboard.press('ControlOrMeta+c');
  await page.keyboard.press('ControlOrMeta+v');
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(3);
  expect(market.imageUploads).toEqual([]);
});

test('sizes an Image by a corner with its shape kept and the opposite corner still, and moves it by its picture', async ({
  page,
  market,
}) => {
  await openChart(page);
  const index = await barInView(page, 0.4);
  const at = await barAt(page, index);
  const bytes = pngOf(80, 40);
  await withImages(
    page,
    market,
    () => [
      storedImage('i', { time: at.bar.time, price: at.middle }, bytes, { width: 80, height: 40 }),
    ],
    [bytes],
  );
  await expect.poll(async () => (await imageShape(page, 'i')).picture).toBe('in');
  const before = await imageShape(page, 'i');
  await clickAt(page, before.centre);
  await expect.poll(async () => (await imageShape(page, 'i')).handles.length).toBe(4);
  const [topLeft, , bottomRight] = (await imageShape(page, 'i')).handles as Pt[];
  if (!topLeft || !bottomRight) throw new Error('No handles');
  // The bottom right corner 60 px right: 140 wide, 70 tall, its top left where it was.
  await dragFrom(page, bottomRight, { x: bottomRight.x + 60, y: bottomRight.y + 5 });
  await expect.poll(async () => (await drawingsOf(page))[0]?.image?.width).toBeCloseTo(140, 0);
  const sized = await imageShape(page, 'i');
  expect(sized.box.right - sized.box.left).toBeCloseTo(140, 0);
  expect(sized.box.bottom - sized.box.top).toBeCloseTo(70, 0);
  expect(Math.abs(sized.box.left - before.box.left)).toBeLessThan(1);
  expect(Math.abs(sized.box.top - before.box.top)).toBeLessThan(1);
  await expect.poll(() => market.drawings.get(SYMBOL)?.[0]?.image?.width).toBeCloseTo(140, 0);
  // Its picture dragged: moved, its size kept.
  const spacing = await barSpacing(page);
  await dragFrom(page, sized.centre, { x: sized.centre.x + 5 * spacing, y: sized.centre.y + 30 });
  await expect
    .poll(async () => (await imageShape(page, 'i')).centre.x - sized.centre.x)
    .toBeCloseTo(5 * spacing, 0);
  const moved = await imageShape(page, 'i');
  expect(moved.centre.y - sized.centre.y).toBeCloseTo(30, 0);
  expect(moved.box.right - moved.box.left).toBeCloseTo(140, 0);
});

test('draws its picture under the candles, its edges on device pixels, at its Transparency', async ({
  page,
  market,
}) => {
  await openChart(page);
  const index = await barInView(page, 0.5);
  const at = await barAt(page, index);
  // An odd size, so its edges fall between CSS px: on device px at 2×.
  const bytes = pngOf(101, 61);
  await withImages(
    page,
    market,
    () => [
      storedImage('i', { time: at.bar.time, price: at.middle }, bytes, { width: 101, height: 61 }),
    ],
    [bytes],
  );
  await expect.poll(async () => (await imageShape(page, 'i')).picture).toBe('in');
  await page.mouse.move(1, 1);
  await settle(page);
  const shape = await imageShape(page, 'i');
  const clip = {
    x: Math.floor(shape.box.left) - 10,
    y: Math.floor(shape.box.top) - 10,
    width: 101 + 20,
    height: 61 + 20,
  };
  const shown = PNG.sync.read(await page.screenshot({ clip }));
  // The blue's box, in device px of the shot: its edges where the box's fall at 2×.
  let left = Number.POSITIVE_INFINITY;
  let top = Number.POSITIVE_INFINITY;
  let right = Number.NEGATIVE_INFINITY;
  let bottom = Number.NEGATIVE_INFINITY;
  for (let y = 0; y < shown.height; y++) {
    for (let x = 0; x < shown.width; x++) {
      if (!isBlue(colorAt(shown, x, y))) continue;
      left = Math.min(left, x);
      top = Math.min(top, y);
      right = Math.max(right, x + 1);
      bottom = Math.max(bottom, y + 1);
    }
  }
  const device = (value: number, from: number) => Math.round((value - from) * 2);
  expect([left, top, right, bottom]).toEqual([
    device(shape.box.left, clip.x),
    device(shape.box.top, clip.y),
    device(shape.box.right, clip.x),
    device(shape.box.bottom, clip.y),
  ]);
  // Under the candles: its centre is on the bar's body, which shows over it.
  const centre = colorAt(shown, device(at.x, clip.x), device(at.y, clip.y));
  expect(isBlue(centre)).toBe(false);
  const candle = at.bar.close >= at.bar.open ? { r: 8, g: 153, b: 129 } : { r: 242, g: 54, b: 69 };
  expect(
    Math.max(
      Math.abs(centre.r - candle.r),
      Math.abs(centre.g - candle.g),
      Math.abs(centre.b - candle.b),
    ),
  ).toBeLessThanOrEqual(3);
  // At 50%: half the blue over what's under it, wherever no candle covers it.
  await select(page, 'i');
  await floating(page).getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Image' });
  await dialog.getByRole('slider', { name: 'Transparency' }).fill('50');
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect.poll(async () => (await drawingsOf(page))[0]?.style.transparency).toBe(50);
  await page.keyboard.press('Escape');
  await page.mouse.move(1, 1);
  await settle(page);
  const half = PNG.sync.read(await page.screenshot({ clip }));
  await hideDrawings(page, true);
  const without = PNG.sync.read(await page.screenshot({ clip }));
  await hideDrawings(page, false);
  // Each pixel's finding gathered, then checked once: an expect per device px, over 20,000 of
  // them, took a minute on the Mac (docs/SPEC.md §9; §11, item 430).
  let checked = 0;
  const notHalf: string[] = [];
  for (let y = top + 4; y < bottom - 4; y += 7) {
    for (let x = left + 4; x < right - 4; x += 9) {
      const under = colorAt(without, x, y);
      const mixed = colorAt(half, x, y);
      const solid = colorAt(shown, x, y);
      // A candle's pixel: over the picture either way.
      if (!isBlue(solid)) continue;
      const expected = { r: under.r / 2, g: under.g / 2, b: (under.b + 255) / 2 };
      const off = Math.max(
        Math.abs(mixed.r - expected.r),
        Math.abs(mixed.g - expected.g),
        Math.abs(mixed.b - expected.b),
      );
      if (off > 3) notHalf.push(`${x},${y} off by ${off}`);
      checked++;
    }
  }
  expect(checked).toBeGreaterThan(40);
  expect(
    notHalf.slice(0, 10),
    `${notHalf.length} of ${checked} device px not half blue, the first ten`,
  ).toEqual([]);
  // Nothing over the picture but the candles: the grid lines crossing it are under it, as
  // TradingView's picture hides them (its blog, Adding images to the chart, June 2022).
  const near = (c: { r: number; g: number; b: number }, to: { r: number; g: number; b: number }) =>
    Math.max(Math.abs(c.r - to.r), Math.abs(c.g - to.g), Math.abs(c.b - to.b)) <= 10;
  const grid = { r: 28, g: 28, b: 28 };
  let gridUnder = 0;
  let covered = 0;
  const notBlue: string[] = [];
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      const under = colorAt(without, x, y);
      if (near(under, candle) || near(under, { r: 8, g: 153, b: 129 })) continue;
      if (near(under, { r: 242, g: 54, b: 69 })) continue;
      if (Math.max(Math.abs(under.r - grid.r), Math.abs(under.g - grid.g)) <= 2) gridUnder++;
      if (!isBlue(colorAt(shown, x, y))) notBlue.push(`${x},${y}`);
      covered++;
    }
  }
  expect(gridUnder).toBeGreaterThan(100);
  expect(covered).toBeGreaterThan(20_000);
  expect(
    notBlue.slice(0, 10),
    `${notBlue.length} of ${covered} device px not blue, the first ten`,
  ).toEqual([]);
});

test('draws a picture whose box falls between device pixels as one whose box doesn’t, put on whole ones', async ({
  page,
  market,
}) => {
  await openChart(page);
  const origin = await paneOrigin(page);
  // The pane on whole device px, so the chart canvas's px are the page's.
  expect([phaseOf(origin.x), phaseOf(origin.y)]).toEqual([0, 0]);
  const bars = await chartBars(page);
  const range = (await chartState(page)).logicalRange;
  if (!range) throw new Error('The chart has no range yet');
  // Above every candle in view, where only the grid is under the pictures.
  let high = Number.NEGATIVE_INFINITY;
  for (let i = Math.ceil(range.from); i <= Math.floor(range.to); i++) {
    high = Math.max(high, bars[i]?.high ?? high);
  }
  const highY = await chartCall<number | null>(page, 'priceToY', high);
  if (highY === null) throw new Error('The highest bar isn’t shown');
  const middleY = highY - 30;
  /** A time near bar `index` whose x (a 30 px picture's left too) is `phase` past a device px. */
  const timeAt = async (index: number, phase: number) => {
    const x = await chartCall<number | null>(page, 'barX', index);
    const next = await chartCall<number | null>(page, 'barX', index + 1);
    const [bar, after] = [bars[index], bars[index + 1]];
    if (x === null || next === null || !bar || !after) throw new Error(`Bar ${index} isn’t shown`);
    const shift = (phase - phaseOf(origin.x + x) + 1) % 1;
    return bar.time + (shift / 2 / (next - x)) * (after.time - bar.time);
  };
  /** A price whose y (a 20 px picture's top too) is `phase` past a device px. */
  const priceAt = async (phase: number) => {
    const device = Math.round((origin.y + middleY) * 2) + phase;
    const price = await chartCall<number | null>(page, 'yToPrice', device / 2 - origin.y);
    if (price === null) throw new Error('No price there');
    return price;
  };
  const bytes = checkerOf(30, 20, 3);
  const size = { width: 30, height: 20 };
  const on = { time: await timeAt(await barInView(page, 0.6), 0), price: await priceAt(0) };
  const off = { time: await timeAt(await barInView(page, 0.8), 0.4), price: await priceAt(0.4) };
  await withImages(
    page,
    market,
    () => [storedImage('on', on, bytes, size), storedImage('off', off, bytes, size)],
    [bytes],
  );
  for (const id of ['on', 'off']) {
    await expect.poll(async () => (await imageShape(page, id)).picture).toBe('in');
  }
  await page.mouse.move(1, 1);
  await settle(page);
  const onBox = (await imageShape(page, 'on')).box;
  const offBox = (await imageShape(page, 'off')).box;
  // As placed: one box on whole device px, the other 0.4 of one across and down.
  const fromWhole = (css: number) => Math.abs(css * 2 - Math.round(css * 2));
  for (const edge of [onBox.left, onBox.top]) expect(fromWhole(edge)).toBeLessThan(0.02);
  for (const edge of [offBox.left, offBox.top]) expect(phaseOf(edge)).toBeCloseTo(0.4, 1);
  expect(offBox.top + 10).toBeLessThan(origin.y + highY);
  /** The device px of a picture's box, from the px where its box is put. */
  const shot = async (box: { left: number; top: number }) => {
    const clip = { x: Math.floor(box.left) - 2, y: Math.floor(box.top) - 2, width: 34, height: 24 };
    const png = PNG.sync.read(await page.screenshot({ clip }));
    const at = { x: Math.round((box.left - clip.x) * 2), y: Math.round((box.top - clip.y) * 2) };
    return (x: number, y: number) => colorAt(png, at.x + x, at.y + y);
  };
  const onPx = await shot(onBox);
  const offPx = await shot(offBox);
  const isGreen = (c: { r: number; g: number; b: number }) => c.g > 230 && c.r < 30 && c.b < 30;
  const inPicture = (c: { r: number; g: number; b: number }) => c.b > 150 || c.g > 150;
  let worst = 0;
  let blue = 0;
  let green = 0;
  for (let y = 0; y < 40; y++) {
    for (let x = 0; x < 60; x++) {
      const a = onPx(x, y);
      const b = offPx(x, y);
      worst = Math.max(worst, Math.abs(a.r - b.r), Math.abs(a.g - b.g), Math.abs(a.b - b.b));
      if (isBlue(a)) blue++;
      if (isGreen(a)) green++;
    }
  }
  // The squares, in both: the same px, the second's not shifted by its 0.4. Of the 2,400 px,
  // about 590 of each color are pure: a square's 6 device px a side are blended at its edges.
  expect(blue).toBeGreaterThan(400);
  expect(green).toBeGreaterThan(400);
  expect(worst).toBeLessThanOrEqual(2);
  // Its edges where its box is put: the px outside it are the chart's.
  for (const px of [onPx, offPx]) {
    for (let x = 0; x < 60; x++) {
      expect(inPicture(px(x, -1)), `above at ${x}`).toBe(false);
      expect(inPicture(px(x, 40)), `below at ${x}`).toBe(false);
    }
    for (let y = 0; y < 40; y++) {
      expect(inPicture(px(-1, y)), `left of ${y}`).toBe(false);
      expect(inPicture(px(60, y)), `right of ${y}`).toBe(false);
    }
  }
});

test('replaces its picture from its settings’ Style tab, fitted at the same centre, undone by Cancel', async ({
  page,
  market,
}) => {
  await openChart(page);
  const index = await barInView(page, 0.5);
  const at = await barAt(page, index);
  const bytes = pngOf(200, 100);
  await withImages(
    page,
    market,
    () => [
      storedImage('i', { time: at.bar.time, price: at.middle }, bytes, { width: 200, height: 100 }),
    ],
    [bytes],
  );
  await expect.poll(async () => (await imageShape(page, 'i')).picture).toBe('in');
  const before = await imageShape(page, 'i');
  await select(page, 'i');
  await floating(page).getByRole('button', { name: 'Settings' }).click();
  const dialog = page.getByRole('dialog', { name: 'Image' });
  await expect(dialog.getByRole('tab')).toHaveText(['Style', 'Visibility']);
  const zone = dialog.getByRole('button', { name: 'Replace image' });
  // The picture shown in its zone, as the gateway serves it.
  await expect(zone.locator('img')).toHaveAttribute('src', `/api/images/${nameOf(bytes)}`);
  await expect
    .poll(() => zone.locator('img').evaluate((img) => (img as HTMLImageElement).naturalWidth))
    .toBe(200);
  expect((await dialog.getByRole('slider', { name: 'Transparency' }).boundingBox())?.width).toBe(
    148,
  );
  // A square in its place: as big as fits in the old box, at its centre, shown at once.
  const square = pngOf(50, 50, [255, 0, 0, 255]);
  await chooseFiles(dialog, png('square.png', square));
  await expect.poll(async () => (await drawingsOf(page))[0]?.image?.fileWidth).toBe(50);
  expect((await drawingsOf(page))[0]?.image).toEqual({
    file: nameOf(square),
    fileWidth: 50,
    fileHeight: 50,
    width: 100,
    height: 100,
  });
  const replaced = await imageShape(page, 'i');
  expect(replaced.centre).toEqual(before.centre);
  // Cancel puts the first picture back; nothing was saved.
  await dialog.getByRole('button', { name: 'Cancel' }).click();
  await expect.poll(async () => (await drawingsOf(page))[0]?.image?.fileWidth).toBe(200);
  expect(market.drawingSaves).toEqual([]);
  // Again, kept by Ok.
  await floating(page).getByRole('button', { name: 'Settings' }).click();
  await chooseFiles(dialog, png('square.png', square));
  await expect.poll(async () => (await drawingsOf(page))[0]?.image?.fileWidth).toBe(50);
  await dialog.getByRole('button', { name: 'Ok' }).click();
  await expect.poll(() => market.drawings.get(SYMBOL)?.[0]?.image?.fileWidth).toBe(50);
});

test('shows a grey box for a picture the gateway no longer has, and lets go of pictures no drawing shows', async ({
  page,
  market,
  consoleGuard,
}) => {
  consoleGuard.allow(/status of 404/);
  await openChart(page);
  const origin = await paneOrigin(page);
  const atKept = await barAt(page, await barInView(page, 0.35));
  const atGone = await barAt(page, await barInView(page, 0.65));
  // The gone one's box between device px: its top and bottom 0.4 of one down, its left 0.4 of
  // one across, so its edge shows the box put on whole ones (a line between two spreads over
  // both). A price for its middle there, and a width for its left.
  const goneTop = Math.round((atGone.y - 15) * 2) + 0.4;
  const gonePrice = await chartCall<number | null>(page, 'yToPrice', goneTop / 2 + 15 - origin.y);
  if (gonePrice === null) throw new Error('No price at the gone picture’s middle');
  const goneWidth = 30 + phaseOf(atGone.x - 0.2);
  const kept = pngOf(40, 40);
  const gone = pngOf(30, 30, [0, 255, 0, 255]);
  await withImages(
    page,
    market,
    () => [
      storedImage('k', { time: atKept.bar.time, price: atKept.middle }, kept, {
        width: 40,
        height: 40,
      }),
      storedImage(
        'g',
        { time: atGone.bar.time, price: gonePrice },
        gone,
        { width: 30, height: 30 },
        { width: goneWidth, height: 30 },
      ),
    ],
    [kept],
  );
  await expect.poll(async () => (await imageShape(page, 'k')).picture).toBe('in');
  await expect.poll(async () => (await imageShape(page, 'g')).picture).toBe('none');
  expect((await chartState(page)).imagePictures).toBe(2);
  // Drawn in TradingView's grey, #787B86: at 20% inside, its edge one device px at 60% over that
  // (68% in all), nothing outside it, and the candle over it.
  await page.mouse.move(1, 1);
  await settle(page);
  const { box } = await imageShape(page, 'g');
  for (const edge of [box.left, box.top, box.bottom]) expect(phaseOf(edge)).toBeCloseTo(0.4, 1);
  const clip = { x: Math.floor(box.left) - 4, y: Math.floor(box.top) - 4, width: 38, height: 38 };
  const shown = PNG.sync.read(await page.screenshot({ clip }));
  await hideDrawings(page, true);
  const without = PNG.sync.read(await page.screenshot({ clip }));
  await hideDrawings(page, false);
  const device = (value: number, from: number) => Math.round((value - from) * 2);
  const left = device(box.left, clip.x);
  const top = device(box.top, clip.y);
  const right = device(box.right, clip.x);
  const bottom = device(box.bottom, clip.y);
  const grey = { r: 120, g: 123, b: 134 };
  /** How far a device px is from the grey at `alpha` over what's under it, at its worst. */
  const offBy = (x: number, y: number, alpha: number) => {
    const under = colorAt(without, x, y);
    const seen = colorAt(shown, x, y);
    return Math.max(
      Math.abs(seen.r - (under.r + alpha * (grey.r - under.r))),
      Math.abs(seen.g - (under.g + alpha * (grey.g - under.g))),
      Math.abs(seen.b - (under.b + alpha * (grey.b - under.b))),
    );
  };
  const near = (c: { r: number; g: number; b: number }, to: { r: number; g: number; b: number }) =>
    Math.max(Math.abs(c.r - to.r), Math.abs(c.g - to.g), Math.abs(c.b - to.b)) <= 10;
  const isCandle = (x: number, y: number) =>
    near(colorAt(without, x, y), { r: 8, g: 153, b: 129 }) ||
    near(colorAt(without, x, y), { r: 242, g: 54, b: 69 });
  const middle = { x: (left + right) / 2, y: (top + bottom) / 2 };
  // Each pixel's finding gathered, then checked once for each part, its message counting those off
  // and naming the first ten: an expect per device px, 3,491 in this test, had it take 4.6 s in
  // the cloud, 3.7 s gathered (docs/SPEC.md §9; §11, item 430).
  const parts = new Map<string, { checked: number; off: string[] }>();
  /** A device px of a part, off when it's further than `limit` from the grey at `alpha`. */
  const check = (part: string, x: number, y: number, alpha: number, limit = 3) => {
    const found = parts.get(part) ?? { checked: 0, off: [] };
    parts.set(part, found);
    found.checked++;
    const by = offBy(x, y, alpha);
    if (by > limit) found.off.push(`${x},${y} off by ${Math.round(by)}`);
  };
  let fills = 0;
  let edges = 0;
  for (let y = top; y < bottom; y++) {
    for (let x = left; x < right; x++) {
      if (isCandle(x, y)) {
        // Over the picture: as it is without it.
        check('of a candle over it, as without it', x, y, 0);
        continue;
      }
      const edge = x === left || x === right - 1 || y === top || y === bottom - 1;
      // The icon's ink is within 16 device px of the middle.
      const clear =
        x >= left + 2 &&
        x < right - 2 &&
        y >= top + 2 &&
        y < bottom - 2 &&
        Math.max(Math.abs(x + 0.5 - middle.x), Math.abs(y + 0.5 - middle.y)) >= 18;
      if (edge) {
        check('on its edge, at 68%', x, y, 0.68);
        edges++;
      } else if (clear) {
        check('inside it, at 20%', x, y, 0.2);
        fills++;
      }
    }
  }
  for (let x = left - 2; x < right + 2; x++) {
    check('above it, as without it', x, top - 1, 0, 2);
    check('below it, as without it', x, bottom, 0, 2);
  }
  expect(edges).toBeGreaterThan(150);
  expect(fills).toBeGreaterThan(400);
  for (const [part, { checked, off }] of parts) {
    expect(
      off.slice(0, 10),
      `${off.length} of ${checked} device px ${part} off, the first ten`,
    ).toEqual([]);
  }
  // Removed, its picture is let go.
  await select(page, 'k');
  await floating(page).getByRole('button', { name: 'Remove' }).click();
  await expect.poll(async () => (await chartState(page)).imagePictures).toBe(1);
});

test('says at the chart’s foot why a pasted picture couldn’t be added, for a while', async ({
  page,
  market,
  consoleGuard,
}) => {
  consoleGuard.allow(/status of 507/);
  await openChart(page);
  await focusChart(page);
  market.failImages({ status: 507, message: 'No room left on the disk' });
  await copyPicture(page, pngOf(20, 20));
  await page.keyboard.press('ControlOrMeta+v');
  const notice = page.getByRole('alert').filter({ hasText: "The image couldn't be added." });
  await expect(notice).toHaveText("The image couldn't be added. No room left on the disk.");
  expect(await imagesOf(page)).toEqual([]);
  // Gone again after 6 s.
  await expect(notice).toHaveCount(0, { timeout: 9_000 });
});

test('pasting a picture of 2000 × 2000, then moving and sizing one among ten and ninety lines, and panning, keeps every task short', {
  tag: '@speed',
}, async ({ page, market }) => {
  await openChart(page);
  const range = (await chartState(page)).logicalRange;
  const prices = (await chartState(page)).priceRange;
  if (!range || !prices) throw new Error('No range');
  const bars = await chartBars(page);
  const bar = (share: number) =>
    (bars[Math.round(range.from + (range.to - range.from) * share)] as Bar).time;
  const price = (share: number) => prices.from + (prices.to - prices.from) * share;
  const pictures = Array.from({ length: 10 }, (_, i) =>
    pngOf(2000, 2000, [20 * i, 0, 255 - 20 * i, 255]),
  );
  const drawings: Drawing[] = [];
  // The pictures overlap, each over the one before; i4, the one dragged, comes last, on top.
  for (const i of [0, 1, 2, 3, 5, 6, 7, 8, 9, 4]) {
    drawings.push(
      storedImage(
        `i${i}`,
        // Between the rows of lines (they end at 0.5 and start at 0.7), so a click at a
        // picture's centre is the picture's.
        { time: bar(0.1 + i * 0.08), price: price(0.6) },
        pictures[i] as Buffer,
        { width: 2000, height: 2000 },
        { width: 300, height: 300 },
      ),
    );
  }
  for (let i = 0; i < 90; i++) {
    drawings.push(
      newDrawing(`l${i}`, 'trend-line', [
        { time: bar(0.05 + (i % 30) / 35), price: price(0.1 + Math.floor(i / 30) * 0.3) },
        { time: bar(0.08 + (i % 30) / 35), price: price(0.2 + Math.floor(i / 30) * 0.3) },
      ]),
    );
  }
  await withImages(page, market, () => drawings, pictures);
  await expect.poll(async () => (await drawingsOf(page)).length).toBe(100);
  for (let i = 0; i < 10; i++) {
    await expect.poll(async () => (await imageShape(page, `i${i}`)).picture).toBe('in');
  }
  // A picture of every color there is, as a screenshot is, rather than one that packs to nothing.
  const big = new PNG({ width: 2000, height: 2000 });
  for (let y = 0; y < 2000; y++) {
    for (let x = 0; x < 2000; x++) {
      big.data.set([x & 255, y & 255, (x ^ y) & 255, 255], (y * 2000 + x) * 4);
    }
  }
  await copyPicture(page, PNG.sync.write(big));
  await focusChart(page);
  await settle(page);
  await page.evaluate(() => {
    const tasks: number[] = [];
    (window as unknown as { tasks: number[] }).tasks = tasks;
    new PerformanceObserver((entries) => {
      for (const entry of entries.getEntries()) tasks.push(entry.duration);
    }).observe({ type: 'longtask' });
  });
  /** The long tasks since the last call, in ms. */
  const longTasks = () =>
    page.evaluate(() => (window as unknown as { tasks: number[] }).tasks.splice(0));
  // Pasted: read, checked, sent, placed and drawn, its picture fitted to the pane over the others.
  await page.keyboard.press('ControlOrMeta+v');
  await expect
    .poll(async () => {
      const pasted = (await imagesOf(page)).find((d) => !/^i\d$/.test(d.id));
      return pasted ? (await imageShape(page, pasted.id)).picture : null;
    })
    .toBe('in');
  await settle(page);
  expect(market.imageUploads).toHaveLength(1);
  const pasting = await longTasks();
  test.info().annotations.push({ type: 'paste tasks', description: pasting.join(', ') || 'none' });
  // Removed again (it's selected), so the ten are seen.
  await page.keyboard.press('Delete');
  await expect.poll(async () => (await imagesOf(page)).length).toBe(10);
  // One of the ten picked, moved by its picture and sized by a corner, its picture drawn at
  // every step with the others'.
  const shape = await imageShape(page, 'i4');
  await clickAt(page, shape.centre);
  expect((await drawingsState(page)).selection).toEqual(['i4']);
  await dragFrom(page, shape.centre, { x: shape.centre.x + 120, y: shape.centre.y + 40 });
  expect((await drawingsState(page)).selection).toEqual(['i4']);
  const corner = (await imageShape(page, 'i4')).handles[2] as Pt;
  await dragFrom(page, corner, { x: corner.x + 80, y: corner.y + 80 });
  // The chart panned with them all on it, from above them.
  const origin = await paneOrigin(page);
  const from = { x: origin.x + 200, y: origin.y + 40 };
  await dragFrom(page, from, { x: from.x + 300, y: from.y });
  await settle(page);
  const tasks = await longTasks();
  test.info().annotations.push({ type: 'long tasks', description: tasks.join(', ') || 'none' });
  expect(Math.max(0, ...pasting), `paste tasks: ${pasting.join(', ')}`).toBeLessThan(100);
  expect(Math.max(0, ...tasks), `long tasks: ${tasks.join(', ')}`).toBeLessThan(100);
});
