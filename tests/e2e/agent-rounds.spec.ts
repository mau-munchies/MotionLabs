import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { E2E_PROJECTS_DIR } from '../../playwright.config';
import { createProject, readProject, writeProject } from '../../src/node';
import { appendActivity } from '../../src/node/activity';
import { annotateEntry, listHistory, snapshotBeforeWrite } from '../../src/node/history';
import type { ActivityEvent, ActivityKind } from '../../src/model/agentActivity';
import { exportFixture } from './fixtures';
import { projectMenu } from './studioNavigation';

// A10: as rodadas na aba Agente: fases, mudanças numeradas, Mostrar, desfazer uma mudança, desfazer a rodada, prévia.
// AGENT_SHOTS=<pasta> também grava a aba (claro e escuro) com uma rodada e a prévia aberta, para a revisão visual.
const SHOTS = process.env.AGENT_SHOTS;
let dir = '';

const ev = (kind: ActivityKind, phase: 'start' | 'end', agoMs: number, call: string): ActivityEvent => ({
  at: new Date(Date.now() - agoMs).toISOString(), call, tool: `${kind}_tool`, kind, phase,
});

test.beforeEach(() => {
  dir = path.join(E2E_PROJECTS_DIR, `a10-rounds-${Date.now()}.motion`);
  fs.mkdirSync(E2E_PROJECTS_DIR, { recursive: true });
  createProject(dir, { name: 'Original' });
  writeProject(dir, exportFixture());
});

/** Uma rodada do agente de ~10 s, 30 s atrás: olhou, escreveu (r1.x → 700, texto de t1 → 'Novo') e deixou o ponto antes. */
function seedRound() {
  appendActivity(dir, ev('read', 'start', 30_000, 'c1'));
  appendActivity(dir, ev('read', 'end', 29_500, 'c1'));
  appendActivity(dir, ev('write', 'start', 26_000, 'c2'));
  const id = snapshotBeforeWrite(dir, 'project_write', Date.now() - 25_000, 'agente')!;
  const p = structuredClone(readProject(dir));
  const layers = p.scenes[0].layers;
  layers.find((l) => l.id === 'r1')!.x = 700;
  (layers.find((l) => l.id === 't1') as { props: { content: string } }).props.content = 'Novo';
  writeProject(dir, p);
  annotateEntry(dir, id);
  appendActivity(dir, ev('write', 'end', 20_000, 'c2'));
  return id;
}

async function openAgentTab(page: Page, dir: string) {
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  await projectMenu(page, 'Abrir');
  await page.getByRole('button', { name: new RegExp(path.basename(dir, '.motion')) }).first().click();
  await expect.poll(() => page.evaluate(() => (window as any).__editor.getState().savedDir)).toBe(path.resolve(dir));
  await page.waitForTimeout(600); // o WebSocket de vigia conecta
  await page.getByTestId('left-tab-agent').click();
  await expect(page.getByTestId('agent-rounds-list')).toBeVisible();
}

const selected = (page: Page) => page.evaluate(() => (window as any).__editor.getState().selectedLayerIds as string[]);
const time = (page: Page) => page.evaluate(() => (window as any).__editor.getState().time as number);
const pastLen = (page: Page) => page.evaluate(() => (window as any).__editor.getState().past.length as number);
const dirty = (page: Page) => page.evaluate(() => (window as any).__editor.getState().dirty as boolean);
const layerOnDisk = (dir: string, id: string) => readProject(dir).scenes[0].layers.find((l) => l.id === id)! as any;

async function shots(page: Page, name: string) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; document.documentElement.style.colorScheme = t; }, theme);
    await page.waitForTimeout(250);
    await page.screenshot({ path: path.join(SHOTS, `${name}-${theme}.png`) });
  }
}

test('rodada com fases e mudanças; Mostrar; prévia ao passar o mouse', async ({ page }) => {
  seedRound();
  await openAgentTab(page, dir);
  const s = page.getByTestId('agent-session');
  await expect(s).toHaveCount(1);
  await expect(s).toContainText('Rodada 1');
  await expect(s.getByTestId('agent-phase')).toHaveText([/Olhou o projeto · 1 passo/, /Escreveu na timeline · 1 passo/]);
  await expect(s.getByTestId('agent-change')).toHaveCount(2);
  await s.locator('[data-layer="r1"]').getByTestId('agent-change-show').click();
  expect(await selected(page)).toEqual(['r1']);
  expect(await time(page)).toBe(0);
  await s.locator('[data-layer="t1"]').hover();
  await expect(page.getByTestId('agent-change-preview')).toBeVisible({ timeout: 2_000 });
  // largura em CSS (o atributo width do canvas vale 160 × devicePixelRatio)
  expect((await page.getByTestId('agent-change-preview').boundingBox())?.width).toBeCloseTo(160, 0);
  await expect(page.locator('.ar-preview')).toContainText(/Como estava depois da mudança \d · \d,\d s/);
  await shots(page, 'agent-rounds');
  await page.mouse.move(600, 600);
  await expect(page.getByTestId('agent-change-preview')).toHaveCount(0);
});

test('linha nova no feed sobe com cascata; as que já estavam ali não animam', async ({ page }) => {
  seedRound();
  await openAgentTab(page, dir);
  const rows = page.getByTestId('agent-change');
  await expect(rows).toHaveCount(2);
  expect(await rows.evaluateAll((els) => els.map((el) => el.classList.contains('enter')))).toEqual([false, false]);
  // o agente grava de novo, agora numa camada que a rodada ainda não tinha tocado: chega uma linha
  appendActivity(dir, ev('write', 'start', 3_000, 'c3'));
  const id = snapshotBeforeWrite(dir, 'project_write', Date.now() - 2_000, 'agente')!;
  const p = structuredClone(readProject(dir));
  const layers = p.scenes[0].layers;
  const other = layers.find((l) => l.id !== 'r1' && l.id !== 't1')!;
  other.opacity = 0.5;
  writeProject(dir, p);
  annotateEntry(dir, id);
  appendActivity(dir, ev('write', 'end', 1_000, 'c3'));
  await expect(rows).toHaveCount(3, { timeout: 6_000 });
  const names = await rows.evaluateAll((els) => els.map((el) => ({ enter: el.classList.contains('enter'), delay: getComputedStyle(el).animationDelay, name: getComputedStyle(el).animationName })));
  expect(names.filter((n) => n.enter)).toEqual([{ enter: true, delay: '0s', name: 'rise-in' }]);
  expect(names.filter((n) => !n.enter).every((n) => n.name === 'none')).toBe(true);
});

test('linhas que chegaram com a aba Agente fechada não animam ao reabrir a aba', async ({ page }) => {
  seedRound();
  await openAgentTab(page, dir);
  const rows = page.getByTestId('agent-change');
  await expect(rows).toHaveCount(2);
  await page.getByTestId('left-tab-structure').click();
  await expect(page.getByTestId('agent-rounds-list')).toHaveCount(0);
  appendActivity(dir, ev('write', 'start', 3_000, 'c3'));
  const id = snapshotBeforeWrite(dir, 'project_write', Date.now() - 2_000, 'agente')!;
  const p = structuredClone(readProject(dir));
  p.scenes[0].layers.find((l) => l.id !== 'r1' && l.id !== 't1')!.opacity = 0.5;
  writeProject(dir, p);
  annotateEntry(dir, id);
  appendActivity(dir, ev('write', 'end', 1_000, 'c3'));
  await page.waitForTimeout(1_500); // the watch has seen the change while the tab was closed
  await page.getByTestId('left-tab-agent').click();
  await expect(rows).toHaveCount(3, { timeout: 6_000 });
  expect(await rows.evaluateAll((els) => els.map((el) => el.classList.contains('enter')))).toEqual([false, false, false]);
});

test('desfazer uma mudança: só aquela camada volta; vira um passo do Ctrl+Z; ponto humano', async ({ page }) => {
  seedRound();
  await openAgentTab(page, dir);
  const past = await pastLen(page);
  await page.locator('[data-testid="agent-change"][data-layer="r1"]').getByTestId('agent-change-undo').click();
  await expect.poll(() => layerOnDisk(dir, 'r1').x).toBe(960);
  expect(layerOnDisk(dir, 't1').props.content).toBe('Novo');
  await expect(page.locator('[data-testid="agent-change"][data-layer="r1"]')).toHaveAttribute('data-undone', 'true');
  expect(await pastLen(page)).toBe(past + 1);
  expect(listHistory(dir)[0].author).toBe('humano');
  // desfeita: só "Refazer" (volta o ponto de antes de desfazer)
  const row = page.locator('[data-testid="agent-change"][data-layer="r1"]');
  await expect(row.getByTestId('agent-change-undo')).toHaveCount(0);
  await row.getByTestId('agent-change-redo').click();
  await expect.poll(() => layerOnDisk(dir, 'r1').x).toBe(700);
});

test('Voltar até aqui devolve o projeto ao estado logo depois da mudança (só quando há um ponto depois dela)', async ({ page }) => {
  seedRound();
  await openAgentTab(page, dir);
  const t1 = page.locator('[data-testid="agent-change"][data-layer="t1"]');
  await expect(t1.getByTestId('agent-change-restore')).toHaveCount(0); // a mudança é o estado de agora
  await page.locator('[data-testid="agent-change"][data-layer="r1"]').getByTestId('agent-change-undo').click();
  await expect.poll(() => layerOnDisk(dir, 'r1').x).toBe(960);
  await t1.getByTestId('agent-change-restore').click(); // volta a como estava antes de desfazer o r1
  await expect.poll(() => layerOnDisk(dir, 'r1').x).toBe(700);
  expect(layerOnDisk(dir, 't1').props.content).toBe('Novo');
});

test('Studio sujo: cancelar não toca no disco; descartar segue em frente', async ({ page }) => {
  seedRound();
  await openAgentTab(page, dir);
  await page.evaluate(() => (window as any).__editor.getState().commit((p: any) => { p.name = 'minha'; }));
  const before = fs.readFileSync(path.join(dir, 'project.json'), 'utf8');
  const undo = page.locator('[data-testid="agent-change"][data-layer="r1"]').getByTestId('agent-change-undo');
  await undo.click();
  await expect(page.getByText('Há alterações não salvas', { exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('app-dialog')).toHaveCount(0);
  expect(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')).toBe(before);
  expect(await dirty(page)).toBe(true);
  await undo.click();
  await page.getByRole('button', { name: 'Descartar' }).click();
  await expect.poll(() => layerOnDisk(dir, 'r1').x).toBe(960);
  await expect.poll(() => dirty(page)).toBe(false); // o editor adota a resposta logo depois do disco
});

test('desfazer a rodada volta tudo e marca a volta', async ({ page }) => {
  seedRound();
  await openAgentTab(page, dir);
  await page.getByTestId('agent-session-undo').click();
  await expect.poll(() => layerOnDisk(dir, 't1').props.content).toBe('One clear view.');
  await expect(page.getByTestId('agent-wentback')).toContainText('Você voltou para antes da rodada 1');
  await expect(page.getByTestId('agent-session-undo')).toHaveCount(0); // a mais nova agora é a volta
});

test('desfazer a rodada depois de desfazer uma mudança: mira a rodada do agente (confirma) e não o desfazer do humano', async ({ page }) => {
  seedRound();
  await openAgentTab(page, dir);
  await page.locator('[data-testid="agent-change"][data-layer="r1"]').getByTestId('agent-change-undo').click();
  await expect.poll(() => layerOnDisk(dir, 'r1').x).toBe(960);
  await page.getByTestId('agent-session-undo').click();
  await expect(page.getByText('Desfazer a rodada mesmo assim?', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Desfazer mesmo assim' }).click();
  await expect.poll(() => layerOnDisk(dir, 't1').props.content).toBe('One clear view.');
  expect(layerOnDisk(dir, 'r1').x).toBe(960);
});

test('agente trabalhando: os botões de desfazer esperam (não correm com a gravação dele)', async ({ page }) => {
  seedRound();
  appendActivity(dir, ev('write', 'start', 0, 'c3')); // o agente está gravando agora
  await openAgentTab(page, dir);
  await expect(page.getByTestId('agent-session-undo')).toBeDisabled();
  await expect(page.locator('[data-testid="agent-change"][data-layer="r1"]').getByTestId('agent-change-undo')).toBeDisabled();
  appendActivity(dir, ev('write', 'end', 0, 'c3'));
  // parado de novo (8 s depois do último evento): voltam a valer
  await expect(page.getByTestId('agent-session-undo')).toBeEnabled({ timeout: 15_000 });
});

test('sessão só de leitura; começo de escrita órfão não deixa a fase com spinner', async ({ page }) => {
  appendActivity(dir, ev('read', 'start', 70_000, 'a'));
  appendActivity(dir, ev('read', 'end', 69_000, 'a'));
  appendActivity(dir, ev('render', 'start', 68_000, 'b'));
  appendActivity(dir, ev('render', 'end', 66_000, 'b'));
  appendActivity(dir, ev('write', 'start', 65_000, 'orphan')); // o agente morreu: nunca terminou
  await openAgentTab(page, dir);
  const s = page.getByTestId('agent-session');
  await expect(s).toHaveCount(1);
  await expect(s.getByTestId('agent-session-readonly')).toHaveText('Só olhou e renderizou');
  await expect(s.getByTestId('agent-change')).toHaveCount(0);
  await expect(s.getByTestId('agent-session-undo')).toHaveCount(0);
  await expect(s.getByTestId('agent-phase')).toHaveCount(3);
  for (const phase of await s.getByTestId('agent-phase').all()) await expect(phase).toHaveAttribute('data-open', 'false');
  await expect(s.getByTestId('agent-phase').last()).toHaveText(/Escreveu na timeline · 1 passo/);
});

test('o diálogo antigo "Rodadas do agente" continua no menu do projeto', async ({ page }) => {
  seedRound();
  await openAgentTab(page, dir);
  await projectMenu(page, 'Rodadas do agente');
  await expect(page.getByTestId('agent-round').first()).toBeVisible();
  await expect(page.getByTestId('agent-round-restore').first()).toBeVisible();
});
