// v1.5 D2: the shell of the skin — 44 px header, the surface grid, the left column folding into its rail (Ctrl+\).
// v1.5 D3: the stage — always dark, tools / crumb / zoom floating on top, the player bar over the foot of the frame.
import { expect, test, type Page } from '@playwright/test';
import { answerDialogs } from './answerDialogs';
import { kf, layer, project, scene } from '../../src/sdk';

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

test('migalha: a meta sai antes de o nome da cena ganhar reticências (doca larga, réguas ligadas, 1440 recolhido)', async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  await page.evaluate((n) => (window as any).__editor.getState().commit((p: any) => { p.scenes[0].name = n; }), 'Abertura do app');
  await page.locator('body').click({ position: { x: 5, y: 300 } });
  await page.keyboard.press('Control+Backslash');
  await expect.poll(() => leftWidth(page)).toBe(44);
  const scene = page.locator('.crumb-scene');
  await expect(scene).toHaveText('Abertura do app');
  await expect.poll(() => scene.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
  await expect(page.locator('.crumb-meta')).toBeHidden();
  // with room again (1920), the meta comes back
  await page.setViewportSize({ width: 1920, height: 1080 });
  await expect(page.locator('.crumb-meta')).toBeVisible();
  expect(await scene.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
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

test('Inspector: o anel de foco do 1º campo de uma seção aberta não é cortado', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: '+ Texto', exact: true }).click();
  await expect(page.getByTestId('layer-identity')).toBeVisible();
  // every focusable thing in an open section: its ring (outline width + offset: 3 px for fields, 5 px for buttons) fits in
  // what the section shows (its box plus overflow-clip-margin)
  const cut = await page.evaluate(() => {
    const out: string[] = [];
    for (const inner of document.querySelectorAll<HTMLElement>('.right .section[data-open="true"] > .section-body > .section-inner')) {
      const c = getComputedStyle(inner);
      const margin = c.overflowY === 'clip' ? parseFloat(c.getPropertyValue('overflow-clip-margin')) || 0 : 0;
      const b = inner.getBoundingClientRect();
      for (const el of inner.querySelectorAll<HTMLElement>('input:not([type=hidden]), select, textarea, button:not(:disabled)')) {
        const r = el.getBoundingClientRect();
        if (!r.width) continue;
        const ring = el.matches('input, select, textarea') ? 3 : 5;
        if (r.top - ring < b.top - margin - 0.5 || r.left - ring < b.left - margin - 0.5 || r.right + ring > b.right + margin + 0.5) out.push(`${el.tagName} ${el.innerText || el.getAttribute('aria-label') || ''}`.trim());
      }
    }
    return out;
  });
  expect(cut).toEqual([]);
  // closed, the section still clips at its edge (nothing of it shows under the header)
  const title = (await page.locator('.right .section[data-open="true"] .section-toggle').first().innerText()).trim();
  const section = page.locator('.right .section', { has: page.getByRole('button', { name: title, exact: true }) });
  await section.locator('.section-toggle').click();
  await expect(section).toHaveAttribute('data-open', 'false');
  expect(await section.locator('.section-inner').evaluate((el) => getComputedStyle(el).overflowY)).toBe('hidden');
});

test('Inspector: sem seleção o cabeçalho de 44 px diz "Inspector"', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  expect((await box(page, '.right .panel-head')).h).toBe(44);
  await expect(page.locator('.right .panel-head')).toContainText('Inspector');
});

// ---------- v1.5 D5: the timeline ----------
type EditorWin = { __editor: { getState: () => { loadProject: (p: unknown, a: null, b: null) => void; selectLayers: (ids: string[]) => void; setTime: (t: number) => void; project: { scenes: { layers: { id: string; start: number }[] }[] } } } };

/** one scene of 4 s: a text with its x animated (two keyframes), a rectangle, and a 1 s text at the end */
async function openTimeline(page: Page) {
  const p = project({
    name: 'tl', width: 640, height: 360,
    scenes: [scene('s', 4, [
      layer.rect({ id: 'r', name: 'Caixa', duration: 4, x: 320, y: 180, width: 120, height: 80 }),
      layer.text('Lance seu app hoje', { id: 't', name: 'Título', duration: 3, x: 320, y: 100, keys: { x: [kf(0, 100), kf(1, 300)] } }),
      layer.text('fim', { id: 'f', name: 'Fim', start: 3, duration: 1, x: 320, y: 300 }),
    ])],
  });
  await page.goto('/');
  await page.getByTestId('preview-canvas').waitFor();
  await page.evaluate((proj) => (window as unknown as EditorWin).__editor.getState().loadProject(proj, null, null), JSON.parse(JSON.stringify(p)));
  await expect(page.getByTestId('layer-bar-t')).toBeVisible();
}
const select = (page: Page, id: string) => page.evaluate((i) => (window as unknown as EditorWin).__editor.getState().selectLayers([i]), id);
const barWidth = async (page: Page, id: string) => (await box(page, `[data-testid="layer-bar-${id}"]`)).w;

test('linha do tempo: barra 40, régua 24, nomes 232, linhas 48/28, clipe com faixa de 16', async ({ page }) => {
  await openTimeline(page);
  expect((await box(page, '.tl-toolbar')).h).toBe(40);
  expect((await box(page, '.tl-row.ruler')).h).toBe(24);
  expect((await box(page, '.tl-row.layer .tl-name')).w).toBe(232);
  expect((await box(page, '.tl-row.layer')).h).toBe(48);
  expect((await box(page, '.timeline')).h).toBe(305);
  await expect(page.locator('.tl-row.prop')).toHaveCount(0);
  await select(page, 't'); // one selected layer opens its animated properties
  await expect(page.locator('.tl-row.prop')).toHaveCount(1);
  expect((await box(page, '.tl-row.prop')).h).toBe(28);
  expect((await box(page, '[data-testid="layer-bar-t"]')).h).toBe(42);
  expect((await box(page, '[data-testid="layer-bar-t"] .clip-band')).h).toBe(16);
  expect(await css(page, '[data-testid="layer-bar-t"]', 'border-top-width')).toBe('0px');
  expect(await css(page, '[data-testid="layer-bar-t"]', 'border-top-left-radius')).toBe('8px');
  // selected: the ring (2 px selection + 1 px surface, inside) rides over the band and the body
  const ring = await page.getByTestId('layer-bar-t').evaluate((el) => getComputedStyle(el, '::after').boxShadow);
  expect(ring).toMatch(/0px 0px 0px 2px inset/);
  expect(ring).toMatch(/0px 0px 0px 3px inset/);
  // the keyframe diamond sits at the foot of the body, 2–4 px above the clip edge
  const bar = await box(page, '[data-testid="layer-bar-t"]');
  const dot = await box(page, '[data-testid="layer-bar-t"] .kf-dot');
  expect(bar.y + bar.h - (dot.y + dot.h)).toBeGreaterThanOrEqual(2);
  expect(bar.y + bar.h - (dot.y + dot.h)).toBeLessThanOrEqual(4);
  // a text clip's body shows its words
  await expect(page.locator('[data-testid="layer-bar-t"] .clip-body')).toContainText('Lance seu app hoje');
  await expect(page.locator('[data-testid="layer-bar-t"] .clip-band')).toHaveText('Título');
});

test('linha do tempo: o fim da rolagem esmaece e a agulha tem 1,5 px com brilho', async ({ page }) => {
  await openTimeline(page);
  // a pseudo-element over the foot, not a mask on the scroller: the mask made every playback frame re-composite the whole list
  expect(await css(page, '.tl-scroll', 'mask-image')).toBe('none');
  expect(await css(page, '.tl-scroll', 'isolation')).toBe('auto'); // a stacking context there cost the same as the mask
  const fade = await page.locator('.timeline').evaluate((el) => { const c = getComputedStyle(el, '::after'); return { bg: c.backgroundImage, h: c.height, pe: c.pointerEvents, bottom: c.bottom }; });
  expect(fade).toMatchObject({ h: '18px', pe: 'none', bottom: '1px' }); // inside the panel's 1 px ring
  expect(fade.bg).toMatch(/linear-gradient/);
  expect(await css(page, '.playhead', 'width')).toBe('1.5px');
  expect(await css(page, '.playhead', 'box-shadow')).toMatch(/0px 0px 0px 3px/);
});

test('rótulo: nome e tipo em duas linhas; olho e cadeado só no hover (opacity, nunca display none)', async ({ page }) => {
  await openTimeline(page);
  const name = page.locator('.tl-row.layer .tl-name').nth(1); // the top layer is the last: "Fim" first, then "Título"
  await expect(name.locator('.tl-label-name')).toHaveText('Título');
  await expect(name.locator('.tl-label-kind')).toContainText('Texto');
  const toggles = name.locator('.tl-toggles');
  await expect(toggles).toHaveCSS('opacity', '0');
  expect(await toggles.evaluate((el) => getComputedStyle(el).display)).not.toBe('none');
  await name.hover();
  await expect(toggles).toHaveCSS('opacity', '1');
  // the eye hides the layer in the project
  await name.getByRole('button', { name: 'Ocultar camada' }).click();
  expect(await page.evaluate(() => JSON.stringify((window as unknown as { __editor: { getState: () => { project: { scenes: { layers: { id: string; visible: boolean }[] }[] } } } }).__editor.getState().project.scenes[0].layers.find((l) => l.id === 't')!.visible))).toBe('false');
});

test('barra: título, duração, ferramentas em trilho, zoom (−, trilho, +) e Seleção com a tecla; sem a dica antiga', async ({ page }) => {
  await openTimeline(page);
  await expect(page.locator('.tl-toolbar')).toContainText('4.0s');
  await expect(page.locator('.tl-toolbar')).not.toContainText('Arraste para explorar');
  expect(await css(page, '.tl-tools', 'border-top-left-radius')).toBe('12px');
  await expect(page.getByTestId('tool-select')).toHaveCSS('background-color', 'rgb(28, 27, 34)'); // the active tool is inverted
  await expect(page.getByTestId('tl-zoom-out')).toBeVisible();
  await expect(page.getByTestId('tl-zoom-in')).toBeVisible();
  await expect(page.getByTestId('zoom-selection')).toHaveCount(1); // the stage's menu item has its own testid
  await expect(page.getByRole('slider', { name: /Zoom da linha do tempo/ })).toBeVisible();
  await expect(page.getByTestId('zoom-selection').locator('kbd')).toHaveText('Z');
  // "Seleção" is a pill
  expect(await css(page, '[data-testid="zoom-selection"]', 'border-top-left-radius')).toMatch(/^(999|\d{3,})/);
});

test('arrastar um clipe: a sombra de arrasto vale só durante o gesto', async ({ page }) => {
  await openTimeline(page);
  const bar = await box(page, '[data-testid="layer-bar-f"]');
  await page.mouse.move(bar.x + bar.w / 2, bar.y + bar.h / 2);
  await page.mouse.down();
  await page.mouse.move(bar.x + bar.w / 2 - 20, bar.y + bar.h / 2, { steps: 3 });
  await expect(page.getByTestId('layer-bar-f')).toHaveClass(/dragging/);
  expect(await css(page, '[data-testid="layer-bar-f"]', 'box-shadow')).not.toBe('none');
  await page.mouse.up();
  await expect(page.getByTestId('layer-bar-f')).not.toHaveClass(/dragging/);
});

test('Ctrl + roda: a trilha estica na hora e o zoom só vale ~150 ms depois do último giro', async ({ page }) => {
  await openTimeline(page);
  const w0 = await barWidth(page, 'r');
  const at = await box(page, '[data-testid="timeline"]');
  await page.mouse.move(at.x + 500, at.y + 120);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -100);
  await page.mouse.wheel(0, -100);
  await page.keyboard.up('Control');
  // right after the turns the track is scaled visually (the bar is wider) ...
  expect(await barWidth(page, 'r')).toBeGreaterThan(w0 * 1.2);
  // ... and ~150 ms later the zoom is real: the transform is gone and the width stays
  await expect.poll(() => page.locator('.tl-content').evaluate((el) => el.hasAttribute('data-zooming'))).toBe(false);
  expect(await barWidth(page, 'r')).toBeGreaterThan(w0 * 1.2);
});

test('zoom animado: "Seleção" chega ao mesmo lugar que o salto e nunca passa do alvo', async ({ page }) => {
  await openTimeline(page);
  await select(page, 'f');
  const w0 = await barWidth(page, 'f');
  await page.getByTestId('zoom-selection').click();
  await expect.poll(() => barWidth(page, 'f'), { timeout: 3000 }).toBeGreaterThan(w0 * 2);
  await page.waitForTimeout(400);
  const settled = await barWidth(page, 'f');
  await page.waitForTimeout(200);
  expect(Math.abs((await barWidth(page, 'f')) - settled)).toBeLessThan(1);
});

test('zoom na seleção com reduced motion é imediato', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await openTimeline(page);
  await select(page, 'f');
  const w0 = await barWidth(page, 'f');
  await page.locator('body').click({ position: { x: 5, y: 300 } });
  await page.keyboard.press('z');
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
  expect(await barWidth(page, 'f')).toBeGreaterThan(w0 * 2);
});

// v1.5 D6: popovers, menus, diálogos, toasts e a paleta entram e saem (spec §4)
const ghosts = (page: Page) => page.locator('#overlay-root > .ui-ghost');
// the copy lives ~100 ms: a Playwright round trip can miss it, so a MutationObserver takes its snapshot the moment it is added
type GhostSnap = { count: number; state: string | null; inert: boolean; ariaHidden: string | null; reachable: number; pointerEvents: string; menus: number };
const watchGhost = (page: Page) => page.evaluate(() => {
  const w = window as unknown as { __ghost?: GhostSnap | null };
  w.__ghost = null;
  new MutationObserver(() => {
    const g = document.querySelector<HTMLElement>('#overlay-root > .ui-ghost');
    if (!g || w.__ghost) return;
    w.__ghost = {
      count: document.querySelectorAll('#overlay-root > .ui-ghost').length, state: g.getAttribute('data-state'), inert: g.hasAttribute('inert'), ariaHidden: g.getAttribute('aria-hidden'),
      reachable: g.querySelectorAll('[data-testid], [role], [id], [tabindex], [aria-label]').length + ['data-testid', 'role', 'id', 'tabindex'].filter((a) => g.hasAttribute(a)).length,
      pointerEvents: getComputedStyle(g).pointerEvents, menus: document.querySelectorAll('[role="menu"], [role="dialog"], [role="alertdialog"]').length,
    };
  }).observe(document.getElementById('overlay-root')!, { childList: true });
});
const ghostSnap = (page: Page) => page.waitForFunction(() => (window as unknown as { __ghost?: unknown }).__ghost).then((h) => h.jsonValue() as Promise<GhostSnap>);

test('menu: abre em 140 ms e fecha em 90 ms sem deixar nada clicável', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('project-menu').click();
  const menu = page.getByRole('menu');
  await expect(menu).toHaveAttribute('data-state', 'open');
  expect(await menu.evaluate((el) => getComputedStyle(el).animationDuration)).toBe('0.14s');
  await watchGhost(page);
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  const snap = await ghostSnap(page);
  expect(snap).toEqual({ count: 1, state: 'closing', inert: true, ariaHidden: 'true', reachable: 0, pointerEvents: 'none', menus: 0 });
  await expect.poll(() => ghosts(page).count(), { timeout: 400 }).toBe(0);
});

test('reduced motion: nada se move', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  const durs = await page.evaluate(() => {
    const names = ['tip', 'press', 'hover', 'open', 'close', 'expand', 'pop', 'dialog', 'dialog-out', 'toast', 'grid', 'fold', 'zoom', 'clip', 'bar', 'rise', 'glide', 'leave'].map((n) => `--dur-${n}`).concat('--stagger');
    const c = getComputedStyle(document.documentElement);
    return Object.fromEntries(names.map((n) => [n, c.getPropertyValue(n).trim()]));
  });
  for (const [name, value] of Object.entries(durs)) expect(value, name).toBe('0ms');
  expect(await css(page, '.main', 'transition-duration')).toBe('0s');
  expect(await css(page, '.ui-tabs .seg-pill', 'transition-duration')).toBe('0s');
  expect(await css(page, '.pbar', 'transition-duration')).toBe('0s');
  // the column folds at once: 44 px already on the next frame
  await expect.poll(() => leftWidth(page)).toBe(400);
  await page.locator('body').click({ position: { x: 5, y: 300 } });
  const next = await page.evaluate(() => new Promise<number>((resolve) => {
    window.dispatchEvent(new KeyboardEvent('keydown', { key: '\\', code: 'Backslash', ctrlKey: true, bubbles: true }));
    requestAnimationFrame(() => resolve(Math.round(document.querySelector('.left')!.getBoundingClientRect().width)));
  }));
  expect(next).toBe(44);
  // a menu closes without a leaving copy
  await page.getByTestId('project-menu').click();
  await expect(page.getByRole('menu')).toHaveAttribute('data-state', 'open');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(ghosts(page)).toHaveCount(0);
});

test('reduced motion: fechar não cria fantasma', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByTestId('project-menu').click();
  await expect(page.getByRole('menu')).toHaveAttribute('data-state', 'open');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('menu')).toHaveCount(0);
  await expect(ghosts(page)).toHaveCount(0);
});

test('toast centrado embaixo, acima da linha do tempo', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  await page.locator('body').click({ position: { x: 5, y: 300 } });
  await page.keyboard.press('a');
  const toast = page.getByTestId('toast');
  await expect(toast).toBeVisible();
  const t = await box(page, '[data-testid="toast"]');
  const tl = await box(page, '.timeline');
  expect(Math.abs(t.x + t.w / 2 - 800)).toBeLessThanOrEqual(1);
  expect(t.y + t.h).toBeLessThanOrEqual(tl.y - 8);
  expect(await toast.evaluate((el) => getComputedStyle(el).animationDuration)).toBe('0.16s');
});

test('diálogo: raio 20, padding 16, fundo sem blur', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('shortcuts-button').click();
  await expect(page.locator('.modal')).toBeVisible();
  expect(await css(page, '.modal', 'border-radius')).toBe('20px');
  expect(await css(page, '.modal', 'padding')).toBe('16px');
  expect(await css(page, '.modal-backdrop', 'backdrop-filter')).toBe('none');
  expect(await css(page, '.modal-backdrop', 'animation-duration')).toBe('0.15s');
  expect(await css(page, '.modal', 'animation-duration')).toBe('0.2s');
  expect(await css(page, '.modal h2', 'font-size')).toBe('15px'); // the mock's dialog title
  expect((await box(page, '.keys .key')).h).toBe(42);
  await watchGhost(page);
  await page.keyboard.press('Escape');
  await expect(page.locator('.modal')).toHaveCount(0);
  const snap = await ghostSnap(page);
  expect(snap).toMatchObject({ count: 1, state: 'closing', inert: true, reachable: 0, pointerEvents: 'none', menus: 0 });
  await expect.poll(() => ghosts(page).count(), { timeout: 400 }).toBe(0);
});

/**
 * The style of the 2nd palette item the moment it is inserted: a MutationObserver reads it in the microtask after the insertion, before
 * the 600 ms timer that ends the opening cascade can fire (a loaded machine can be late to any polling read). Call before opening.
 */
const watchOpening = (page: Page) => page.evaluate(() => {
  const w = window as unknown as { __opening?: { delay: string; name: string } | null };
  w.__opening = null;
  const observer = new MutationObserver(() => {
    const el = document.querySelectorAll('[data-testid="palette-item"]')[1];
    if (!el || w.__opening) return;
    const c = getComputedStyle(el);
    w.__opening = { delay: c.animationDelay, name: c.animationName };
    observer.disconnect();
  });
  observer.observe(document.body, { childList: true, subtree: true });
});
const openingStyle = (page: Page) => page.waitForFunction(() => (window as unknown as { __opening?: unknown }).__opening).then((h) => h.jsonValue() as Promise<{ delay: string; name: string }>);

test('Ctrl+K a 12 vh do topo, itens em cascata de 40 ms', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  await watchOpening(page);
  await page.keyboard.press('Control+k');
  await expect(page.getByTestId('command-palette')).toBeVisible();
  await expect(page.getByTestId('palette-item').nth(1)).toBeVisible();
  expect(Math.abs((await box(page, '[data-testid="command-palette"]')).y - 114)).toBeLessThanOrEqual(1);
  expect(await openingStyle(page)).toEqual({ delay: '0.04s', name: 'rise-in' });
  // the mock's box: 580 wide, a 52 px query row, 36 px items, the highlighted one on the neutral hover wash
  expect((await box(page, '[data-testid="command-palette"]')).w).toBe(580);
  expect((await box(page, '.palette-q')).h).toBe(52);
  expect((await box(page, '[data-testid="palette-item"]')).h).toBe(36);
  const hover = await page.evaluate(() => { const d = document.createElement('div'); d.style.background = 'var(--hover)'; document.body.append(d); const c = getComputedStyle(d).backgroundColor; d.remove(); return c; });
  expect(await css(page, '[data-testid="palette-item"][aria-selected="true"]', 'background-color')).toBe(hover);
});

test('menu fechado e reaberto de imediato: um só menu no DOM (a cópia da saída não conta)', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('project-menu').click();
  await expect(page.getByRole('menu')).toHaveCount(1);
  await page.keyboard.press('Escape');
  await page.getByTestId('project-menu').click();
  await expect(page.getByRole('menu')).toHaveCount(1);
  await expect(page.getByRole('menu')).toHaveAttribute('data-state', 'open');
});

test('Ctrl+K: a cascata é só da abertura; resultado novo ao digitar aparece sem animar', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  await watchOpening(page);
  await page.keyboard.press('Control+k');
  expect((await openingStyle(page)).name).toBe('rise-in');
  await page.getByTestId('palette-input').fill('e');
  await expect(page.getByTestId('command-palette')).toHaveAttribute('data-opening', 'false');
  expect(await page.getByTestId('palette-item').first().evaluate((el) => getComputedStyle(el).animationName)).toBe('none');
});

test('celular: o diálogo mantém raio 16 e padding 20; os avisos seguem embaixo à direita', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  await page.getByTestId('shortcuts-button').click({ force: true });
  await expect(page.locator('.modal')).toBeVisible();
  expect(await css(page, '.modal', 'border-radius')).toBe('16px');
  expect(await css(page, '.modal', 'padding')).toBe('20px');
  await page.keyboard.press('Escape');
  await expect(page.locator('.modal')).toHaveCount(0);
  const t = await page.evaluate(() => { const d = document.createElement('div'); d.className = 'ui-toasts'; document.body.append(d); const r = getComputedStyle(d); const o = { right: r.right, left: r.left, bottom: r.bottom, transform: r.transform }; d.remove(); return o; });
  expect(t).toMatchObject({ right: '20px', bottom: '20px', transform: 'none' });
});

test('os avisos longos não são espremidos em metade da janela', async ({ page }) => {
  await page.setViewportSize({ width: 900, height: 800 });
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  const w = await page.evaluate(() => { const d = document.createElement('div'); d.className = 'ui-toasts'; d.innerHTML = `<div class="ui-toast">${'palavra '.repeat(60)}</div>`; document.body.append(d); const width = d.getBoundingClientRect().width; d.remove(); return width; });
  expect(w).toBeGreaterThan(480);
});

// ---------- v1.5 D7: micro-movimento ----------

test('apertar um botão encolhe para .96', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  const button = page.getByTestId('theme-toggle');
  expect(await button.evaluate((el) => getComputedStyle(el).transform)).toBe('none');
  await button.hover();
  await page.mouse.down();
  await expect.poll(() => button.evaluate((el) => getComputedStyle(el).transform)).toBe('matrix(0.96, 0, 0, 0.96, 0, 0)');
  await page.mouse.move(2, 2); // solta fora do botão: nada é clicado
  await page.mouse.up();
  await expect.poll(() => button.evaluate((el) => getComputedStyle(el).transform)).toBe('none');
});

test('a caixa de seleção entra com opacity', async ({ page }) => {
  await openTimeline(page);
  await select(page, 't');
  const sel = page.locator('.sel-box').first();
  await expect(sel).toBeVisible();
  expect(await sel.evaluate((el) => getComputedStyle(el).transitionProperty)).toBe('opacity');
  expect(await sel.evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0.12s');
  // desenhada pela primeira vez ela parte de opacity 0 (@starting-style) e chega a 1
  const first = await page.evaluate(() => {
    const svg = (document.querySelector('.sel-box') as SVGElement).ownerSVGElement!;
    const poly = document.createElementNS('http://www.w3.org/2000/svg', 'polygon');
    poly.setAttribute('class', 'sel-box');
    poly.setAttribute('points', '0,0 10,0 10,10');
    svg.append(poly);
    const out = getComputedStyle(poly).opacity;
    poly.remove();
    return out;
  });
  expect(first).toBe('0');
});

test('faixa flutuante sobe em cascata', async ({ page }) => {
  await openTimeline(page);
  await select(page, 't');
  const strip = page.getByTestId('floating-strip');
  await expect(strip).toBeVisible();
  const anim = (sel: string) => strip.locator(sel).evaluate((el) => { const c = getComputedStyle(el); return { name: c.animationName, duration: c.animationDuration, delay: c.animationDelay }; });
  expect(await strip.evaluate((el) => { const c = getComputedStyle(el); return { name: c.animationName, duration: c.animationDuration, fn: c.animationTimingFunction }; })).toEqual({ name: 'rise-in', duration: '0.2s', fn: 'cubic-bezier(0.23, 1, 0.32, 1)' });
  expect(await anim('.sg:nth-child(1)')).toEqual({ name: 'rise-in', duration: '0.2s', delay: '0s' });
  expect(await anim('.sg:nth-child(2)')).toEqual({ name: 'rise-in', duration: '0.2s', delay: '0.04s' });
  expect(await anim('.sg:nth-child(3)')).toMatchObject({ delay: '0.08s' });
});

test('faixa flutuante: 44 px de altura, raio 14, 6 px de cada lado (spec §3)', async ({ page }) => {
  await openTimeline(page);
  await select(page, 't');
  const strip = page.getByTestId('floating-strip');
  await expect(strip).toBeVisible();
  expect((await box(page, '[data-testid="floating-strip"]')).h).toBe(44);
  expect(await css(page, '[data-testid="floating-strip"]', 'border-radius')).toBe('14px');
  expect(await css(page, '[data-testid="floating-strip"]', 'padding-left')).toBe('6px');
  expect(await css(page, '[data-testid="floating-strip"]', 'padding-right')).toBe('6px');
  expect(await css(page, '[data-testid="floating-strip"]', 'column-gap')).toBe('2px');
});

test('a faixa sai por uma cópia de 90 ms, sem testid, e nada clicável sobra', async ({ page }) => {
  await openTimeline(page);
  await select(page, 't');
  await expect(page.getByTestId('floating-strip')).toBeVisible();
  await page.evaluate(() => {
    const w = window as unknown as { __ghost?: { state: string | null; testids: number; inert: boolean; name: string; rect: number } | null };
    w.__ghost = null;
    new MutationObserver(() => {
      const g = document.querySelector<HTMLElement>('#overlay-root > .strip.ui-ghost');
      if (!g || w.__ghost) return;
      w.__ghost = { state: g.getAttribute('data-state'), testids: g.querySelectorAll('[data-testid]').length + (g.hasAttribute('data-testid') ? 1 : 0), inert: g.hasAttribute('inert'), name: getComputedStyle(g).animationName, rect: g.getBoundingClientRect().width };
    }).observe(document.getElementById('overlay-root')!, { childList: true });
  });
  await page.evaluate(() => (window as unknown as EditorWin).__editor.getState().selectLayers([]));
  await expect(page.getByTestId('floating-strip')).toHaveCount(0);
  const snap = await page.waitForFunction(() => (window as unknown as { __ghost?: unknown }).__ghost).then((h) => h.jsonValue() as Promise<{ state: string; testids: number; inert: boolean; name: string; rect: number }>);
  expect(snap).toMatchObject({ state: 'closing', testids: 0, inert: true, name: 'rise-out' });
  expect(snap.rect).toBeGreaterThan(100);
  await expect.poll(() => page.locator('#overlay-root > .ui-ghost').count(), { timeout: 400 }).toBe(0);
});

test('barra do clipe aparece no hover em 200 ms e sai em 90 ms', async ({ page }) => {
  await openTimeline(page);
  const bar = page.getByTestId('layer-bar-r').getByTestId('clip-hoverbar');
  expect(await bar.evaluate((el) => getComputedStyle(el).opacity)).toBe('0');
  expect(await bar.evaluate((el) => getComputedStyle(el).transitionDuration)).toContain('0.09s');
  await page.getByTestId('layer-bar-r').hover();
  await expect.poll(() => bar.evaluate((el) => getComputedStyle(el).opacity)).toBe('1');
  expect(await bar.evaluate((el) => getComputedStyle(el).transitionDuration)).toContain('0.2s');
  expect(await bar.evaluate((el) => getComputedStyle(el).transitionTimingFunction)).toContain('cubic-bezier(0.23, 1, 0.32, 1)');
  await page.mouse.move(2, 2);
  await expect.poll(() => bar.evaluate((el) => getComputedStyle(el).opacity)).toBe('0');
});

test('o clipe clareia em 60 ms no hover e as alças aparecem em 120 ms', async ({ page }) => {
  await openTimeline(page);
  const clip = page.getByTestId('layer-bar-r');
  expect(await clip.evaluate((el) => getComputedStyle(el, '::after').transitionDuration)).toBe('0.06s');
  expect(await clip.locator('.edge.left').evaluate((el) => getComputedStyle(el, '::before').transitionDuration)).toBe('0.12s');
  await clip.hover();
  await expect.poll(() => clip.evaluate((el) => getComputedStyle(el, '::after').opacity)).toBe('0.06');
  await expect.poll(() => clip.locator('.edge.left').evaluate((el) => getComputedStyle(el, '::before').opacity)).toBe('0.7');
});

test('trilho do player cresce 1,5× no hover', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  const track = page.locator('[data-testid="player-scrub"] .track');
  expect(await track.evaluate((el) => getComputedStyle(el).transform)).toBe('none');
  await page.getByTestId('player-scrub').hover();
  await expect.poll(() => track.evaluate((el) => getComputedStyle(el).transform)).toBe('matrix(1, 0, 0, 1.5, 0, 0)');
  expect(await page.locator('[data-testid="player-scrub"] .knob').evaluate((el) => getComputedStyle(el).transitionDuration)).toBe('0.15s');
});

test('migalha entra em 180 ms com a curva do gaveteiro', async ({ page }) => {
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  const css = await page.evaluate(() => {
    const crumb = document.createElement('span');
    crumb.className = 'crumb';
    crumb.innerHTML = '<span class="comp-crumb">x</span>';
    document.body.append(crumb);
    const c = getComputedStyle(crumb.firstElementChild!);
    const out = { name: c.animationName, duration: c.animationDuration, fn: c.animationTimingFunction };
    crumb.remove();
    return out;
  });
  expect(css).toEqual({ name: 'crumb-in', duration: '0.18s', fn: 'cubic-bezier(0.32, 0.72, 0, 1)' });
});

test('reduced motion: o pino, o brilho da fase e as listras do clipe ficam parados', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light', reducedMotion: 'reduce' });
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  const probe = await page.evaluate(() => {
    const host = document.createElement('div');
    host.innerHTML = '<span class="ar-live"></span><div class="ar-phase" data-open="true"><span class="ar-phase-label">x</span></div><div class="layer-bar arriving"></div>';
    document.body.append(host);
    const read = (el: Element | null, pseudo?: string) => getComputedStyle(el!, pseudo).animationName;
    const out = { ping: read(host.querySelector('.ar-live'), '::after'), shine: read(host.querySelector('.ar-phase-label')), march: read(host.querySelector('.layer-bar'), '::before') };
    host.remove();
    return out;
  });
  expect(probe).toEqual({ ping: 'none', shine: 'none', march: 'none' });
});
