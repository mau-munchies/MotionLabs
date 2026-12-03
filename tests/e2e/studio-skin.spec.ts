// v1.5 D2: the shell of the skin — 44 px header, the surface grid, the left column folding into its rail (Ctrl+\).
// v1.5 D3: the stage — always dark, tools / crumb / zoom floating on top, the player bar over the foot of the frame.
import { expect, test, type Page } from '@playwright/test';

const box = (page: Page, sel: string) => page.locator(sel).first().evaluate((el) => {
  const r = el.getBoundingClientRect();
  return { x: Math.round(r.x * 10) / 10, y: Math.round(r.y * 10) / 10, w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 };
});
const css = (page: Page, sel: string, prop: string) => page.locator(sel).first().evaluate((el, p) => getComputedStyle(el).getPropertyValue(p), prop);
const leftWidth = async (page: Page) => (await box(page, '.left')).w;

test.beforeEach(async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
});

test('casca: cabeçalho 44, colunas 400 / 1fr / 320, vãos 14, margens 22 e 14', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  expect((await box(page, '.topbar-main')).h).toBe(44);
  const left = await box(page, '.left');
  expect(left).toMatchObject({ x: 22, y: 58, w: 400 });
  expect((await box(page, '.center')).x).toBe(436);
  const right = await box(page, '.right');
  expect(right.w).toBe(320);
  expect(right.x + right.w).toBe(1578);
  const tl = await box(page, '.timeline');
  expect(tl.x).toBe(22);
  expect(tl.w).toBe(1556);
  expect(tl.y + tl.h).toBe(936);
  expect(await css(page, '.left', 'border-radius')).toBe('20px');
  expect(await css(page, '.left', 'border-top-width')).toBe('0px');
  expect(await css(page, '.left', 'box-shadow')).toContain('inset');
});

test('Ctrl+\\ recolhe a esquerda para o trilho de 44 e lembra', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  await expect.poll(() => leftWidth(page)).toBe(400);
  await page.keyboard.press('Control+Backslash');
  await expect.poll(() => leftWidth(page)).toBe(44);
  await expect(page.getByTestId('left-tab-structure-rail')).toBeVisible();
  await expect(page.getByTestId('layers')).toBeHidden();
  expect(await page.evaluate(() => localStorage.getItem('ml.leftFolded'))).toBe('1');
  await page.reload();
  await page.getByTestId('project-menu').waitFor();
  await expect.poll(() => leftWidth(page)).toBe(44);
  await page.getByTestId('left-tab-library-rail').click();
  await expect.poll(() => leftWidth(page)).toBe(400);
  await expect(page.getByTestId('left-tab-library')).toHaveAttribute('aria-selected', 'true');
  expect(await page.evaluate(() => localStorage.getItem('ml.leftFolded'))).toBe('0');
});

test('o botão "Recolher painel" e "Abrir painel" fazem o mesmo que o atalho', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('fold-left').click();
  await expect.poll(() => leftWidth(page)).toBe(44);
  await page.getByTestId('unfold-left').click();
  await expect.poll(() => leftWidth(page)).toBe(400);
});

test('janela de 800 px: a esquerda recolhe sozinha sem gravar; sem rolagem lateral', async ({ page }) => {
  await page.setViewportSize({ width: 800, height: 700 });
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  await expect.poll(() => leftWidth(page)).toBe(44);
  expect(await page.evaluate(() => localStorage.getItem('ml.leftFolded'))).toBeNull();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(800);
  await page.setViewportSize({ width: 1600, height: 950 });
  await expect.poll(() => leftWidth(page)).toBe(400);
});

test('clicar no trilho com a esquerda recolhida sozinha não reescreve a escolha guardada', async ({ page }) => {
  await page.addInitScript(() => { if (!localStorage.getItem('ml.leftFolded')) localStorage.setItem('ml.leftFolded', '1'); });
  await page.setViewportSize({ width: 800, height: 700 });
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  await page.getByTestId('left-tab-library-rail').click();
  await expect(page.getByTestId('left-tab-library-rail')).toHaveAttribute('aria-pressed', 'true');
  expect(await page.evaluate(() => localStorage.getItem('ml.leftFolded'))).toBe('1');
  await page.getByTestId('unfold-left').click();
  expect(await page.evaluate(() => localStorage.getItem('ml.leftFolded'))).toBe('1');
});

test('celular: os painéis mantêm o anel de 1 px que os separa', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  expect(await css(page, '.timeline', 'box-shadow')).toContain('inset');
  expect(await css(page, '.center', 'box-shadow')).toContain('inset');
});

test('celular (390): layout de hoje, linha do tempo visível', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  await expect(page.locator('.mobile-panels')).toBeVisible();
  await expect(page.locator('.timeline')).toBeVisible();
  expect((await box(page, '.topbar-main')).h).toBe(48);
});

test('celular: a coluna esquerda aparece inteira mesmo se o desktop a deixou recolhida', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('ml.leftFolded', '1'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByRole('button', { name: 'Camadas', exact: true }).click();
  await expect(page.getByTestId('left-tab-structure')).toBeVisible();
  await expect(page.locator('.left-body')).toBeVisible();
});

test('colunas animam 160 ms ease-in-out; html.resizing desliga', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  expect(await css(page, '.main', 'transition-duration')).toContain('0.16s');
  expect(await css(page, '.main', 'transition-timing-function')).toContain('cubic-bezier(0.4, 0, 0.2, 1)');
  await page.evaluate(() => window.dispatchEvent(new Event('resize')));
  await expect(page.locator('html')).toHaveClass(/resizing/);
  await expect(page.locator('html')).not.toHaveClass(/resizing/, { timeout: 400 });
});

test('a dica do botão de recolher mostra a tecla do atalho', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('fold-left').hover();
  await expect(page.getByRole('tooltip')).toContainText('Ctrl + \\');
});

// ---- D3: o palco ----

const withoutRulers = (page: Page) => page.addInitScript(() => localStorage.setItem('motionlabs.stage.prefs', JSON.stringify({ rulers: false })));
const bottom = (b: { y: number; h: number }) => b.y + b.h;

test('palco sempre escuro no tema claro', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  expect(await css(page, '[data-testid="stage-card"]', 'color-scheme')).toBe('dark');
  expect(await css(page, '[data-testid="preview-area"]', 'background-color')).toBe('rgb(12, 12, 15)');
  expect(await css(page, '.left', 'background-color')).toBe('rgb(255, 255, 255)');
  expect(await css(page, '[data-testid="stage-card"]', 'border-radius')).toBe('20px');
  expect(await css(page, '[data-testid="stage-card"]', 'padding')).toBe('14px');
});

test('ferramentas, migalha e zoom flutuam; o quadro cabe entre a doca e o player', async ({ page }) => {
  await withoutRulers(page);
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  await expect(page.getByTestId('play')).toBeVisible();
  const card = await box(page, '[data-testid="stage-card"]');
  const dock = await box(page, '[role="toolbar"][aria-label="Adicionar camadas"]');
  expect(Math.abs(dock.x + dock.w / 2 - (card.x + card.w / 2))).toBeLessThanOrEqual(1);
  expect(dock.y - card.y).toBeGreaterThanOrEqual(14);
  expect(dock.y - card.y).toBeLessThanOrEqual(24);
  // 1600 px: the stage (808) is too narrow for the dock, the crumb and the zoom side by side, so the crumb and the zoom drop under the dock
  const crumb = await box(page, '[data-testid="stage-crumb"]');
  expect(crumb.x - card.x).toBeLessThanOrEqual(30);
  expect(crumb.y).toBeGreaterThanOrEqual(bottom(dock));
  const zoom = await box(page, '[data-testid="zoom-menu"]');
  expect(zoom.x + zoom.w).toBeLessThanOrEqual(card.x + card.w - 14);
  expect(zoom.y).toBeGreaterThanOrEqual(bottom(dock));
  const play = await box(page, '[data-testid="play"]');
  expect(bottom(play)).toBeLessThanOrEqual(bottom(card) - 14);
  expect(bottom(play)).toBeGreaterThan(bottom(card) - 14 - 76);
  const overlay = await box(page, '[data-testid="preview-overlay"]');
  const pbar = await box(page, '.pbar');
  expect(overlay.y).toBeGreaterThanOrEqual(bottom(dock));
  expect(overlay.y).toBeGreaterThanOrEqual(bottom(crumb)); // nor under the second row
  expect(bottom(overlay)).toBeLessThanOrEqual(pbar.y);
  // the player floats over the foot of the stage: it is not a row of its own
  const area = await box(page, '[data-testid="preview-area"]');
  expect(bottom(area)).toBeGreaterThan(pbar.y);
});

test('palco largo: ferramentas, migalha e zoom ficam numa linha só, sem se sobrepor', async ({ page }) => {
  await withoutRulers(page);
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  await expect(page.getByTestId('play')).toBeVisible();
  const card = await box(page, '[data-testid="stage-card"]');
  const dock = await box(page, '[role="toolbar"][aria-label="Adicionar camadas"]');
  const crumb = await box(page, '[data-testid="stage-crumb"]');
  const zoom = await box(page, '[data-testid="zoom-menu"]');
  expect(Math.abs(dock.x + dock.w / 2 - (card.x + card.w / 2))).toBeLessThanOrEqual(1);
  expect(crumb.y - card.y).toBeGreaterThanOrEqual(14);
  expect(crumb.y - card.y).toBeLessThanOrEqual(24);
  expect(crumb.x + crumb.w).toBeLessThan(dock.x);
  expect(zoom.x).toBeGreaterThan(dock.x + dock.w);
  expect(zoom.x + zoom.w).toBeLessThanOrEqual(card.x + card.w - 14);
  expect(await page.getByTestId('stage-card').getAttribute('data-crowded')).toBe('false');
  const overlay = await box(page, '[data-testid="preview-overlay"]');
  expect(overlay.y).toBeGreaterThanOrEqual(bottom(dock));
});

test('réguas ligadas: a doca fica abaixo da régua', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('motionlabs.stage.prefs', JSON.stringify({ rulers: true })));
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  const ruler = await box(page, '[data-testid="ruler-top"]');
  const dock = await box(page, '[role="toolbar"][aria-label="Adicionar camadas"]');
  expect(bottom(ruler)).toBeLessThanOrEqual(dock.y);
  const overlay = await box(page, '[data-testid="preview-overlay"]');
  expect(overlay.y).toBeGreaterThanOrEqual(bottom(dock));
  const crumb = await box(page, '[data-testid="stage-crumb"]');
  const rulerLeft = await box(page, '[data-testid="ruler-left"]');
  expect(crumb.x).toBeGreaterThanOrEqual(rulerLeft.x + rulerLeft.w);
});

test('trilho de busca: clique no meio leva a agulha à metade; → anda um quadro', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  const info = await page.evaluate(() => {
    const s = (window as any).__editor.getState();
    return { total: s.project.scenes.reduce((n: number, sc: any) => n + sc.duration, 0), fps: s.project.settings.fps };
  });
  const time = () => page.evaluate(() => (window as any).__editor.getState().time as number);
  const scrub = page.getByTestId('player-scrub');
  await expect(scrub).toHaveAttribute('role', 'slider');
  const b = (await scrub.boundingBox())!;
  await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
  await expect.poll(async () => Math.abs((await time()) - info.total / 2)).toBeLessThanOrEqual(1 / info.fps + 1e-6);
  const mid = await time();
  await scrub.focus();
  await page.keyboard.press('ArrowRight');
  await expect.poll(async () => (await time()) - mid).toBeCloseTo(1 / info.fps, 4);
  await page.keyboard.press('ArrowLeft');
  await expect.poll(async () => Math.abs((await time()) - mid)).toBeLessThan(1e-6);
});

test('palco estreito: ferramentas de apontar vão para Mais ferramentas, sem testid repetido', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  for (const id of ['annotate-stroke', 'annotate-rect', 'annotate-pin']) await expect(page.getByTestId(id)).toHaveCount(1);
  await page.setViewportSize({ width: 1100, height: 800 });
  for (const id of ['annotate-stroke', 'annotate-rect', 'annotate-pin']) await expect(page.getByTestId(id)).toHaveCount(0);
  await expect(page.getByTestId('requests-button')).toBeVisible();
  // the dock still holds its last button inside its own box (no scrolling needed to reach "Pedidos")
  const dock = await box(page, '[role="toolbar"][aria-label="Adicionar camadas"]');
  const req = await box(page, '[data-testid="requests-button"]');
  expect(req.x + req.w).toBeLessThanOrEqual(dock.x + dock.w);
  await page.getByRole('button', { name: 'Mais ferramentas' }).click();
  for (const id of ['annotate-stroke', 'annotate-rect', 'annotate-pin']) await expect(page.getByTestId(id)).toHaveCount(1);
  await page.getByTestId('annotate-pin').click();
  await expect(page.getByTestId('annotation-layer')).toHaveAttribute('data-mode', 'pin');
});

test('migalha: a meta do quadro some abaixo de 760 px de palco', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  const meta = page.locator('.crumb-meta');
  await expect(meta).toBeVisible();
  await expect(meta).toHaveText(/^\d+ × \d+ · \d+ fps$/);
  await page.setViewportSize({ width: 1300, height: 900 });
  await expect(meta).toBeHidden();
});

test('tela cheia: a barra do player some sem movimento e volta ao mexer; fora dela nunca some', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  const pbar = page.locator('.pbar');
  await page.waitForTimeout(2300);
  await expect(pbar).not.toHaveAttribute('data-idle', /.*/);
  await page.getByTestId('fullscreen').click();
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.getAttribute('data-testid') ?? null)).toBe('stage-card');
  await expect(pbar).toHaveAttribute('data-idle', 'true', { timeout: 4_000 });
  await expect(pbar).toHaveCSS('opacity', '0');
  await page.mouse.move(300, 300);
  await page.mouse.move(340, 320);
  await expect(pbar).not.toHaveAttribute('data-idle', /.*/);
  await page.keyboard.press('Escape');
});
