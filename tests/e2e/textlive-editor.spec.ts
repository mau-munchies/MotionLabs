import { answerDialogs } from './answerDialogs';
// v1.1 R-3 (dev2): the Inspector's "Texto vivo" — pick the text effect (typing with a caret, scramble, word swap
// through a list), highlight a word as rich-text runs, and see it in the preview right away.
import { expect, test, type Page } from '@playwright/test';

type L = { id: string; type: string; props: Record<string, any> }; // eslint-disable-line @typescript-eslint/no-explicit-any
const st = (page: Page) =>
  page.evaluate(() => JSON.parse(JSON.stringify((window as unknown as { __editor: { getState: () => unknown } }).__editor.getState()))) as Promise<{ project: { scenes: { layers: L[] }[] } }>;
const text = async (page: Page) => (await st(page)).project.scenes[0].layers.find((l) => l.type === 'text')!;
const hash = (page: Page) =>
  page.getByTestId('preview-canvas').evaluate((c: HTMLCanvasElement) => {
    const d = c.getContext('2d')!.getImageData(0, 0, c.width, c.height).data;
    let h = 0;
    for (let i = 0; i < d.length; i += 53) h = (h * 31 + d[i]) | 0;
    return h;
  });
const at = async (page: Page, t: number) => {
  await page.evaluate((t) => (window as unknown as { __editor: { getState: () => { setTime: (t: number) => void } } }).__editor.getState().setTime(t), t);
  await page.waitForTimeout(150);
};

test('texto vivo no editor: digitação com cursor, palavra destacada e troca por uma lista de palavras', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await answerDialogs(page);
  await page.goto('/');
  await page.getByRole('button', { name: '+ Texto', exact: true }).click();
  await page.getByTestId('text-content').fill('Made for the way you think');

  // typing with a caret: the effect lands in the animator and the preview changes while it types
  await page.getByTestId('live-effect').selectOption('typing');
  let layer = await text(page);
  expect(layer.props.animator.typing).toMatchObject({ cps: 14, caret: { blink: 1 } });
  await page.getByTestId('live-typing-cps').fill('8');
  await page.getByTestId('live-typing-cps').press('Enter');
  expect((await text(page)).props.animator.typing.cps).toBe(8);
  await at(page, 0.5);
  const early = await hash(page);
  await at(page, 2.5);
  expect(await hash(page)).not.toBe(early);
  await page.getByTestId('live-typing-caret').uncheck();
  expect((await text(page)).props.animator.typing.caret).toBeNull();

  // highlight one word: three runs (well, two here), content stays the same text
  await page.getByTestId('live-highlight-word').fill('think');
  await page.getByTestId('live-highlight-apply').click();
  layer = await text(page);
  expect(layer.props.spans).toEqual([{ text: 'Made for the way you ' }, { text: 'think', color: '#FBC751', weight: 800 }]);
  expect(layer.props.content).toBe('Made for the way you think');
  await page.getByTestId('live-span-weight-0').selectOption('300');
  expect((await text(page)).props.spans[0].weight).toBe(300);
  // editing the text itself drops runs that no longer match it
  await page.getByTestId('text-content').fill('Made for you');
  expect((await text(page)).props.spans ?? null).toBeNull();

  // swap through a list of words, every 0.8 s from 0.5 s
  await page.getByTestId('live-effect').selectOption('swap');
  await page.getByTestId('live-swap-words').fill('rápido\nsimples');
  await page.getByTestId('live-swap-at').fill('0.5');
  await page.getByTestId('live-swap-at').press('Enter');
  await page.getByTestId('live-swap-every').fill('0.8');
  await page.getByTestId('live-swap-every').press('Enter');
  layer = await text(page);
  expect(layer.props.animator.typing).toBeNull();
  expect(layer.props.animator.swap).toMatchObject({ to: ['rápido', 'simples'], at: 0.5, every: 0.8 });
  await at(page, 0.2);
  const before = await hash(page);
  await at(page, 1.1);
  const first = await hash(page);
  await at(page, 2.4);
  const second = await hash(page);
  expect(new Set([before, first, second]).size).toBe(3);

  await page.getByTestId('live-effect').selectOption('none');
  expect((await text(page)).props.animator ?? null).toBeNull();
  expect(errors).toEqual([]);
});
