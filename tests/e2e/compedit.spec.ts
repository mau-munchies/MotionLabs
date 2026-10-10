import { answerDialogs } from './answerDialogs';
import { expect, test, type Page } from '@playwright/test';

type L = { id: string; type: string; name: string; x: number; props: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
type P = { name: string; settings: { width: number }; scenes: { layers: L[] }[]; comps: { id: string; width: number; layers: L[] }[] };
const st = (page: Page) =>
  page.evaluate(() => JSON.parse(JSON.stringify((window as unknown as { __editor: { getState: () => unknown } }).__editor.getState()))) as Promise<{ project: P; dirty: boolean; compStack: unknown[]; past: unknown[] }>;
const ed = (page: Page, fn: string, ...args: unknown[]) =>
  page.evaluate(([fn, args]) => (window as unknown as { __editor: { getState: () => Record<string, (...a: unknown[]) => unknown> } }).__editor.getState()[fn as string](...(args as unknown[])), [fn, args] as const);

test('open a precomp, edit inside, save from inside, go back as one undo step', async ({ page }) => {
  const NAME = `ce-${Date.now()}`;
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await answerDialogs(page, { prompt: NAME });
  await page.goto('/');
  await page.getByRole('button', { name: '+ Retângulo', exact: true }).click();
  await page.getByRole('button', { name: '+ Elipse', exact: true }).click();
  const ids = (await st(page)).project.scenes[0].layers.map((l) => l.id);
  await ed(page, 'selectLayers', ids);
  await page.getByTestId('precompose').click();
  // save once outside: "save as" (naming) closes open compositions by design; plain save works from inside
  await page.getByTestId('save').click();
  await expect.poll(async () => (await st(page)).dirty).toBe(false);
  let s = await st(page);
  const compId = s.project.comps[0].id;
  expect(s.project.scenes[0].layers[0].type).toBe('comp');

  // open it: the editor now shows the composition's two layers
  await page.getByTestId('layers').locator('li').first().dblclick();
  await expect(page.getByTestId('comp-breadcrumb')).toBeVisible();
  s = await st(page);
  expect(s.compStack).toHaveLength(1);
  expect(s.project.scenes[0].layers).toHaveLength(2);
  const pastAtEntry = s.past.length;
  expect(pastAtEntry).toBe(0);

  // edit inside: move one layer and add a text
  const inner = s.project.scenes[0].layers[0];
  await page.evaluate((id) => {
    const st = (window as unknown as { __editor: { getState: () => { commit: (fn: (p: P) => void) => void } } }).__editor.getState();
    st.commit((p) => void (p.scenes[0].layers.find((l) => l.id === id)!.x = 123));
  }, inner.id);
  await page.getByRole('button', { name: '+ Texto', exact: true }).click();

  // saving from inside writes the whole project (comp included), not the inner view
  await page.getByTestId('save').click();
  await expect.poll(async () => (await st(page)).dirty).toBe(false);
  const disk = await page.evaluate(async (name) => {
    const list = await (await fetch('/api/projects')).json();
    const hit = (list.projects ?? list).find((x: { name: string }) => x.name === name);
    const r = await fetch('/api/project/open', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ dir: hit.dir }) });
    return (await r.json()).project;
  }, NAME);
  expect(disk.scenes[0].layers[0].type).toBe('comp');
  expect(disk.comps[0].layers).toHaveLength(3);
  expect(disk.comps[0].layers.find((l: L) => l.id === inner.id).x).toBe(123);

  // the export dialog works from inside (QA P1-8: it used to loop forever and blank the app)
  await page.getByTestId('export').click();
  await expect(page.getByRole('dialog')).toBeVisible();
  await page.keyboard.press('Escape');

  // back out: the parent shows the comp with the edits; one undo reverts the whole visit
  await page.getByTestId('exit-comp').click();
  s = await st(page);
  expect(s.compStack).toHaveLength(0);
  expect(s.project.comps.find((c) => c.id === compId)!.layers).toHaveLength(3);
  await page.keyboard.press('Control+z');
  s = await st(page);
  expect(s.project.comps.find((c) => c.id === compId)!.layers).toHaveLength(2);
  expect(errors).toEqual([]);
});
