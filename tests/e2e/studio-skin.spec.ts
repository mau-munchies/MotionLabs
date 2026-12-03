// v1.5 D2: the shell of the skin — 44 px header, the surface grid, the left column folding into its rail (Ctrl+\).
// v1.5 D3: the stage — always dark, tools / crumb / zoom floating on top, the player bar over the foot of the frame.
import { expect, test, type Page } from '@playwright/test';
import { answerDialogs } from './answerDialogs';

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
  // 1600 px (stage 808): still the mock's single row — the crumb (its size and rate already dropped) and the zoom chip take what the centred dock leaves
  const crumb = await box(page, '[data-testid="stage-crumb"]');
  expect(crumb.x - card.x).toBeLessThanOrEqual(30);
  expect(crumb.y - card.y).toBeGreaterThanOrEqual(14);
  expect(crumb.y - card.y).toBeLessThanOrEqual(24);
  expect(crumb.x + crumb.w).toBeLessThanOrEqual(dock.x);
  const zoom = await box(page, '[data-testid="zoom-menu"]');
  expect(zoom.x).toBeGreaterThanOrEqual(dock.x + dock.w);
  expect(zoom.x + zoom.w).toBeLessThanOrEqual(card.x + card.w - 14);
  expect(await page.getByTestId('stage-card').getAttribute('data-crowded')).toBe('false');
  const play = await box(page, '[data-testid="play"]');
  expect(bottom(play)).toBeLessThanOrEqual(bottom(card) - 14);
  expect(bottom(play)).toBeGreaterThan(bottom(card) - 14 - 76);
  const overlay = await box(page, '[data-testid="preview-overlay"]');
  const pbar = await box(page, '.pbar');
  expect(overlay.y).toBeGreaterThanOrEqual(bottom(dock));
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
  expect(crumb.x + crumb.w).toBeLessThanOrEqual(dock.x);
  expect(zoom.x).toBeGreaterThanOrEqual(dock.x + dock.w);
  expect(zoom.x + zoom.w).toBeLessThanOrEqual(card.x + card.w - 14);
  expect(await page.getByTestId('stage-card').getAttribute('data-crowded')).toBe('false');
  await expect(page.locator('.crumb-meta')).toBeVisible(); // wide enough for "1080 × 1920 · 30 fps" too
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

test('migalha: a meta do quadro some primeiro, quando o palco não a comporta (< 960 px de conteúdo)', async ({ page }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  const meta = page.locator('.crumb-meta');
  await expect(meta).toBeVisible();
  await expect(meta).toHaveText(/^\d+ × \d+ · \d+ fps$/);
  await page.setViewportSize({ width: 1600, height: 950 }); // stage 808
  await expect(meta).toBeHidden();
  await expect(page.getByTestId('stage-crumb')).toBeVisible(); // the scene name stays
});

const LONG = 'Uma cena com um nome bem comprido que não cabe ao lado da doca de ferramentas';
const setSceneName = (page: Page, name: string) => page.evaluate((n) => (window as any).__editor.getState().commit((p: any) => { p.scenes[0].name = n; }), name);
const noOverlap = (a: { x: number; y: number; w: number; h: number }, b: { x: number; y: number; w: number; h: number }) =>
  a.x + a.w <= b.x + 0.5 || b.x + b.w <= a.x + 0.5 || a.y + a.h <= b.y + 0.5 || b.y + b.h <= a.y + 0.5;

for (const [width, crowded] of [[1600, false], [1100, true]] as const) {
  test(`nome de cena comprido a ${width} px: a migalha ganha reticências e não passa sob a doca nem o zoom`, async ({ page }) => {
    await withoutRulers(page);
    await page.setViewportSize({ width, height: 900 });
    await page.goto('/');
    await page.getByTestId('project-menu').waitFor();
    await setSceneName(page, LONG);
    await expect(page.locator('.crumb-scene')).toHaveText(LONG);
    expect(await page.getByTestId('stage-card').getAttribute('data-crowded')).toBe(String(crowded));
    const card = await box(page, '[data-testid="stage-card"]');
    const crumb = await box(page, '[data-testid="stage-crumb"]');
    const dock = await box(page, '[role="toolbar"][aria-label="Adicionar camadas"]');
    const zoom = await box(page, '[data-testid="zoom-menu"]');
    expect(noOverlap(crumb, dock)).toBe(true);
    expect(noOverlap(crumb, zoom)).toBe(true);
    expect(crumb.x + crumb.w).toBeLessThanOrEqual(card.x + card.w - 14);
    if (crowded) expect(crumb.y).toBeGreaterThanOrEqual(bottom(dock));
    // cut with an ellipsis: the text is wider than its box
    expect(await page.locator('.crumb-scene').evaluate((el) => el.scrollWidth > el.clientWidth)).toBe(true);
  });
}

test('composição aberta com nome longo: a migalha (voltar + nomes) não passa sob a doca', async ({ page }) => {
  await withoutRulers(page);
  await page.setViewportSize({ width: 1100, height: 900 });
  await answerDialogs(page, { prompt: LONG });
  await page.goto('/');
  await page.getByRole('button', { name: '+ Retângulo', exact: true }).click();
  await page.getByRole('button', { name: '+ Elipse', exact: true }).click();
  await page.evaluate(() => { const s = (window as any).__editor.getState(); s.selectLayers(s.project.scenes[0].layers.map((l: any) => l.id)); });
  await page.getByTestId('precompose').click();
  await page.getByTestId('layers').locator('li').first().dblclick();
  await expect(page.getByTestId('comp-breadcrumb')).toBeVisible();
  const crumb = await box(page, '[data-testid="stage-crumb"]');
  const dock = await box(page, '[role="toolbar"][aria-label="Adicionar camadas"]');
  const zoom = await box(page, '[data-testid="zoom-menu"]');
  expect(noOverlap(crumb, dock)).toBe(true);
  expect(noOverlap(crumb, zoom)).toBe(true);
  await expect(page.getByTestId('exit-comp')).toBeVisible(); // the way back is never the part that gets cut
});

test('palco apertado (1100 px): a migalha e o zoom descem para uma 2ª linha e o quadro não passa sob ela', async ({ page }) => {
  await withoutRulers(page);
  await page.setViewportSize({ width: 1100, height: 800 });
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  await expect(page.getByTestId('stage-card')).toHaveAttribute('data-crowded', 'true');
  const dock = await box(page, '[role="toolbar"][aria-label="Adicionar camadas"]');
  const crumb = await box(page, '[data-testid="stage-crumb"]');
  const zoom = await box(page, '[data-testid="zoom-menu"]');
  expect(dock.h).toBeLessThanOrEqual(40); // one line of tools, not wrapped: the reserved 38 px are for the crumb row only
  expect(crumb.y).toBeGreaterThanOrEqual(bottom(dock));
  expect(zoom.y).toBeGreaterThanOrEqual(bottom(dock));
  const overlay = await box(page, '[data-testid="preview-overlay"]');
  expect(overlay.y).toBeGreaterThanOrEqual(bottom(crumb));
});

test('celular (390): ferramentas, migalha e player são linhas em volta do palco, nada flutua sobre o quadro', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  await expect(page.getByTestId('stage-card')).toHaveAttribute('data-phone', 'true');
  const dock = await box(page, '[role="toolbar"][aria-label="Adicionar camadas"]');
  const crumb = await box(page, '[data-testid="stage-crumb"]');
  const area = await box(page, '[data-testid="preview-area"]');
  const pbar = await box(page, '.pbar');
  expect(await css(page, '.pbar', 'position')).toBe('static');
  expect(await css(page, '.stage-top', 'position')).toBe('static');
  expect(bottom(dock)).toBeLessThanOrEqual(crumb.y + 0.5);
  expect(bottom(crumb)).toBeLessThanOrEqual(area.y + 0.5);
  expect(bottom(area)).toBeLessThanOrEqual(pbar.y + 0.5);
  await expect(page.getByTestId('play')).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);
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

// v1.5 D4: the segmented rail (an inverted pill that slides to the active tab) and the Inspector with its animated sections.
const pillUnder = async (page: Page, rail: string, tab: string) => {
  const t = await box(page, `[data-testid="${tab}"]`);
  const p = await box(page, `${rail} .seg-pill`);
  return Math.max(Math.abs(p.x - t.x), Math.abs(p.w - t.w));
};

test('abas da esquerda: pílula invertida desliza até a aba ativa', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  await expect.poll(() => pillUnder(page, '.left', 'left-tab-structure')).toBeLessThanOrEqual(1);
  await expect(page.locator('.left .seg-pill')).toHaveCSS('background-color', 'rgb(28, 27, 34)');
  await expect(page.getByTestId('left-tab-structure')).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(page.locator('.left .seg-pill')).toHaveCSS('transition-duration', /0\.16s/);
  await page.getByTestId('left-tab-review').click();
  await expect.poll(() => pillUnder(page, '.left', 'left-tab-review')).toBeLessThanOrEqual(1);
  await expect(page.getByTestId('left-tab-review')).toHaveCSS('color', 'rgb(255, 255, 255)');
  await expect(page.getByTestId('left-tab-structure')).not.toHaveCSS('color', 'rgb(255, 255, 255)');
});

test('pílula certa depois de recolher, trocar pelo trilho e abrir', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  await page.keyboard.press('Control+Backslash');
  await expect.poll(() => leftWidth(page)).toBe(44);
  await page.getByTestId('left-tab-agent-rail').click();
  await expect.poll(() => leftWidth(page)).toBe(400);
  await expect.poll(() => pillUnder(page, '.left', 'left-tab-agent')).toBeLessThanOrEqual(1);
});

test('Inspector: Design/Animação no cabeçalho de 44 px; seção fecha com resumo', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '+ Retângulo', exact: true }).click();
  await expect(page.getByTestId('layer-identity')).toBeVisible();
  expect((await box(page, '.right .panel-head')).h).toBe(44);
  await expect(page.locator('.right .panel-head').getByRole('tab', { name: 'Design', exact: true })).toBeVisible();
  await expect.poll(() => pillUnder(page, '.right', 'inspector-tab-design')).toBeLessThanOrEqual(1);
  await expect(page.getByTestId('inspector-ask')).toBeVisible();
  const transform = page.getByRole('button', { name: 'Transformação', exact: true });
  await expect(page.getByTestId('prop-x')).toBeVisible();
  await expect(page.locator('.section-summary')).toHaveCount(0);
  await transform.click();
  await expect(page.getByTestId('prop-x')).toBeHidden();
  await expect(page.locator('.section-summary')).toHaveText(/^-?\d+, -?\d+ · -?\d+°$/);
  await expect(page.locator('.section', { has: transform }).locator('.section-body')).toHaveAttribute('inert', '');
  await transform.click();
  await expect(page.locator('.section-summary')).toHaveCount(0);
  await expect(page.getByTestId('prop-x')).toBeVisible();
});

test('Inspector: sem seleção o cabeçalho de 44 px diz "Inspector"', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  expect((await box(page, '.right .panel-head')).h).toBe(44);
  await expect(page.locator('.right .panel-head')).toContainText('Inspector');
});
