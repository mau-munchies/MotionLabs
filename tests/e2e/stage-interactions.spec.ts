// B3b: professional stage interactions — magnet, marquee, arrow keys, context menu, free-scale handles, text editing on the stage.
import { expect, test, type Page } from '@playwright/test';

type L = { id: string; type: string; x: number; y: number; scale: number; scaleX: number; scaleY: number; locked: boolean; props: Record<string, unknown> };
type Ed = {
  getState: () => {
    project: { scenes: { layers: L[] }[] };
    past: unknown[];
    time: number;
    selectedLayerIds: string[];
    commit: (fn: (p: { scenes: { layers: L[] }[] }) => void) => void;
    selectLayers: (ids: string[]) => void;
  };
};
const layers = (page: Page) => page.evaluate(() => (window as unknown as { __editor: Ed }).__editor.getState().project.scenes[0].layers as L[]);
const st = (page: Page) =>
  page.evaluate(() => {
    const s = (window as unknown as { __editor: Ed }).__editor.getState();
    return { past: s.past.length, time: s.time, sel: s.selectedLayerIds };
  });
const overlay = async (page: Page) => (await page.getByTestId('preview-overlay').boundingBox())!;
const blur = (page: Page) => page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur());

/** puts the i-th layer at (x, y) with a w x h box */
async function place(page: Page, specs: { x: number; y: number; w?: number; h?: number }[]) {
  await page.evaluate((sp) => {
    const ed = (window as unknown as { __editor: Ed }).__editor.getState();
    ed.commit((p) => {
      sp.forEach((q, i) => {
        const l = p.scenes[0].layers[i];
        l.x = q.x;
        l.y = q.y;
        if (q.w) l.props.width = q.w;
        if (q.h) l.props.height = q.h;
      });
    });
  }, specs);
}
async function addRects(page: Page, n: number) {
  for (let i = 0; i < n; i++) await page.getByRole('button', { name: '+ Retângulo' }).click();
  await blur(page);
}
/** project px -> page coordinates */
async function toPage(page: Page, wx: number, wy: number) {
  const b = await overlay(page);
  const s = b.width / 1920;
  return { x: b.x + wx * s, y: b.y + wy * s, s };
}

test('magnet: snaps to the frame center with lines, Alt and the Vista switch turn it off', async ({ page }) => {
  await page.goto('/');
  await addRects(page, 1);
  await place(page, [{ x: 900, y: 300, w: 200, h: 100 }]);
  const from = await toPage(page, 900, 300);
  const move = async (alt: boolean) => {
    if (alt) await page.keyboard.down('Alt');
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move(from.x + 55 * from.s, from.y, { steps: 6 });
    const lines = alt ? 0 : await page.getByTestId('snap-lines').locator('line').count();
    await page.mouse.up();
    if (alt) await page.keyboard.up('Alt');
    return lines;
  };
  expect(await move(false)).toBeGreaterThan(0);
  let l = (await layers(page))[0];
  expect(l.x).toBe(960);
  await expect(page.getByTestId('snap-lines')).toHaveCount(0); // gone after release

  await page.keyboard.press('Control+z');
  expect((await layers(page))[0].x).toBe(900);
  await move(true); // Alt: free
  l = (await layers(page))[0];
  expect(Math.abs(l.x - 955)).toBeLessThan(4);
  expect(l.x).not.toBe(960);

  // the Vista menu switch is remembered and turns the magnet off
  await page.keyboard.press('Control+z');
  await page.getByTestId('view-menu').click();
  await page.getByTestId('view-snap').click();
  await blur(page);
  await move(false);
  expect((await layers(page))[0].x).not.toBe(960);
  await page.reload();
  await page.getByTestId('view-menu').click();
  await expect(page.getByTestId('view-snap')).toHaveAttribute('aria-checked', 'false');
  await page.getByTestId('view-snap').click(); // leave it on for the next tests (same browser profile is not shared, but be tidy)
});

test('marquee: selects the layers the rectangle touches; Shift adds, Alt subtracts', async ({ page }) => {
  await page.goto('/');
  await addRects(page, 3);
  await place(page, [{ x: 300, y: 300, w: 200, h: 100 }, { x: 700, y: 300, w: 200, h: 100 }, { x: 1500, y: 800, w: 200, h: 100 }]);
  const ids = (await layers(page)).map((x) => x.id);
  const drag = async (a: [number, number], b: [number, number], mod?: string) => {
    const p0 = await toPage(page, ...a), p1 = await toPage(page, ...b);
    if (mod) await page.keyboard.down(mod);
    await page.mouse.move(p0.x, p0.y);
    await page.mouse.down();
    await page.mouse.move(p1.x, p1.y, { steps: 8 });
    if (!mod) await expect(page.getByTestId('marquee')).toBeVisible();
    await page.mouse.up();
    if (mod) await page.keyboard.up(mod);
  };
  await drag([100, 120], [820, 480]); // touches the first two, not the third
  expect((await st(page)).sel.sort()).toEqual([ids[0], ids[1]].sort());
  await expect(page.getByTestId('marquee')).toHaveCount(0);
  await drag([1300, 700], [1650, 950], 'Shift');
  expect((await st(page)).sel.sort()).toEqual([...ids].sort());
  await drag([830, 400], [650, 300], 'Alt'); // subtracts the second
  expect((await st(page)).sel.sort()).toEqual([ids[0], ids[2]].sort());
  await drag([100, 900], [200, 1000]); // empty area: clears
  expect((await st(page)).sel).toEqual([]);
});

test('arrow keys nudge 1 / 10 px as one undo step; without a selection they still step frames; , and . always do', async ({ page }) => {
  await page.goto('/');
  await addRects(page, 1);
  await place(page, [{ x: 500, y: 400 }]);
  await blur(page);
  const s0 = await st(page);
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Shift+ArrowDown');
  await page.keyboard.press('ArrowLeft');
  let l = (await layers(page))[0];
  expect([l.x, l.y]).toEqual([502, 410]);
  expect((await st(page)).time).toBe(0); // arrows did not step frames
  await page.keyboard.press('Control+z');
  l = (await layers(page))[0];
  expect([l.x, l.y]).toEqual([500, 400]); // the whole burst in one step
  expect((await st(page)).past).toBe(s0.past);

  // , and . step frames even with the layer selected
  await page.keyboard.press('.');
  expect((await st(page)).time).toBeGreaterThan(0);
  await page.keyboard.press(',');
  expect((await st(page)).time).toBe(0);

  // no selection: the arrows are frame steps again
  await page.evaluate(() => (window as unknown as { __editor: Ed }).__editor.getState().selectLayers([]));
  await page.keyboard.press('ArrowRight');
  expect((await st(page)).time).toBeGreaterThan(0);

  // a locked layer does not move
  await page.evaluate(() => {
    const ed = (window as unknown as { __editor: Ed }).__editor.getState();
    ed.commit((p) => { p.scenes[0].layers[0].locked = true; });
    ed.selectLayers([ed.project.scenes[0].layers[0].id]);
  });
  await page.keyboard.press('ArrowRight');
  expect((await layers(page))[0].x).toBe(500);
});

test('context menu: duplicate and lock from the stage menu, Esc closes, no native menu', async ({ page }) => {
  await page.goto('/');
  await addRects(page, 1);
  await place(page, [{ x: 600, y: 400, w: 300, h: 200 }]);
  const c = await toPage(page, 600, 400);
  await page.mouse.click(c.x, c.y, { button: 'right' });
  const menu = page.getByTestId('context-menu');
  await expect(menu).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);

  await page.mouse.click(c.x, c.y, { button: 'right' });
  await page.getByTestId('ctx-duplicate').click();
  await expect(menu).toHaveCount(0);
  expect((await layers(page)).length).toBe(2);

  // the duplicate is on top (30 px away) and selected: lock it
  await page.mouse.click(c.x + 30 * c.s, c.y + 30 * c.s, { button: 'right' });
  await page.getByTestId('ctx-lock').click();
  const ls = await layers(page);
  expect(ls.map((x) => x.locked)).toEqual([false, true]);

  // the background menu has the view switches
  const empty = await toPage(page, 100, 1000);
  await page.mouse.click(empty.x, empty.y, { button: 'right' });
  await expect(page.getByTestId('ctx-select-all')).toBeVisible();
  await page.getByTestId('ctx-select-all').click();
  expect((await st(page)).sel).toEqual([ls[0].id]); // the locked one is skipped
});

test('the context menu also opens on a row of Camadas', async ({ page }) => {
  await page.goto('/');
  await addRects(page, 2);
  await page.getByTestId('layers').locator('li').first().click({ button: 'right' });
  await page.getByTestId('ctx-hide').click();
  expect((await page.evaluate(() => (window as unknown as { __editor: { getState: () => { project: { scenes: { layers: { visible: boolean }[] }[] } } } }).__editor.getState().project.scenes[0].layers.map((l) => l.visible)))).toEqual([true, false]);
});

test('free scale: the middle handle of an edge changes only the width; the corner is free; Shift keeps the proportion', async ({ page }) => {
  await page.goto('/');
  await addRects(page, 1);
  await place(page, [{ x: 960, y: 540, w: 400, h: 200 }]);
  const drag = async (handle: number, dx: number, dy: number, shift = false) => {
    const b = (await page.getByTestId(`handle-${handle}`).boundingBox())!;
    const x = b.x + b.width / 2, y = b.y + b.height / 2;
    if (shift) await page.keyboard.down('Shift');
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 6 });
    await page.mouse.up();
    if (shift) await page.keyboard.up('Shift');
  };
  const s = (await overlay(page)).width / 1920;
  await drag(5, 100 * s + 0.5, 0); // right-middle, +100 project px to the right
  let l = (await layers(page))[0];
  expect(l.scaleX).toBeGreaterThan(1.2);
  expect(l.scaleY).toBe(1);
  expect(l.scale).toBe(1);
  expect(l.x).toBeGreaterThan(960); // the left edge stayed (position moved right by half the growth)

  await drag(2, 80 * s, 60 * s); // bottom-right corner: free
  l = (await layers(page))[0];
  expect(l.scaleY).toBeGreaterThan(1);
  await page.keyboard.press('Control+z');
  const before = (await layers(page))[0];
  await drag(2, 80 * s, 10 * s, true); // Shift: proportional, through `scale`
  l = (await layers(page))[0];
  expect(l.scale).toBeGreaterThan(1);
  expect(l.scaleX).toBe(before.scaleX);
});

test('text on the stage: double click edits in place, Esc cancels, Ctrl+Enter confirms, one undo step', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '+ Texto' }).click();
  await blur(page);
  const original = (await layers(page))[0].props.content as string;
  const box = (await page.locator('.sel-box').boundingBox())!;
  const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
  const pastBefore = (await st(page)).past;

  await page.mouse.dblclick(cx, cy);
  const ed = page.getByTestId('stage-text-edit');
  await expect(ed).toBeVisible();
  // the editor sits exactly over the layer (same center, within a pixel or two)
  const eb = (await ed.boundingBox())!;
  expect(Math.abs(eb.x + eb.width / 2 - cx)).toBeLessThan(3);
  expect(Math.abs(eb.y + eb.height / 2 - cy)).toBeLessThan(3);
  await ed.press('Control+a');
  await page.keyboard.type('Olá mundo');
  expect((await layers(page))[0].props.content).toBe('Olá mundo'); // live
  await page.keyboard.press('Escape');
  await expect(ed).toHaveCount(0);
  expect((await layers(page))[0].props.content).toBe(original);
  expect((await st(page)).past).toBe(pastBefore);

  await page.mouse.dblclick(cx, cy);
  await expect(ed).toBeVisible();
  await ed.press('Control+a');
  await page.keyboard.type('Primeira');
  await page.keyboard.press('Enter');
  await page.keyboard.type('Segunda');
  await page.keyboard.press('Control+Enter');
  await expect(ed).toHaveCount(0);
  expect((await layers(page))[0].props.content).toBe('Primeira\nSegunda');
  expect((await st(page)).past).toBe(pastBefore + 1);
  await page.keyboard.press('Control+z');
  expect((await layers(page))[0].props.content).toBe(original);
});

test('text that is only a variable is not edited on the stage', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '+ Texto' }).click();
  await blur(page);
  await page.evaluate(() => (window as unknown as { __editor: Ed }).__editor.getState().commit((p) => { p.scenes[0].layers[0].props.content = '{{var.nome}}'; }));
  const box = (await page.locator('.sel-box').boundingBox())!;
  await page.mouse.dblclick(box.x + box.width / 2, box.y + box.height / 2);
  await expect(page.getByTestId('stage-text-edit')).toHaveCount(0);
  await expect(page.getByTestId('text-content')).toBeFocused();
});
