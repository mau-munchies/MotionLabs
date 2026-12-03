import fs from 'node:fs';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { E2E_PROJECTS_DIR } from '../../playwright.config';
import { createProject, writeProject } from '../../src/node';
import { appendActivity } from '../../src/node/activity';
import { addRequests, markRequestsDone, replyRequests } from '../../src/node/requests';
import type { ActivityEvent, ActivityKind, ActivityTarget } from '../../src/model/agentActivity';
import { exportFixture } from './fixtures';
import { projectMenu } from './studioNavigation';

// A6: o cursor do agente desliza até a camada que ele edita; os pinos dos pedidos mudam de estilo com o estado.
let dir = '';

function ev(kind: ActivityKind, phase: 'start' | 'end', agoMs: number, call: string, target?: ActivityTarget): ActivityEvent {
  return { at: new Date(Date.now() - agoMs).toISOString(), call, tool: `${kind}_tool`, kind, phase, ...(target ? { target } : {}) };
}

test.beforeEach(async ({ page }) => {
  dir = path.join(E2E_PROJECTS_DIR, `a6-presence-${Date.now()}.motion`);
  fs.mkdirSync(E2E_PROJECTS_DIR, { recursive: true });
  createProject(dir, { name: 'Original' });
  writeProject(dir, exportFixture());
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  await projectMenu(page, 'Abrir');
  await page.getByRole('button', { name: new RegExp(path.basename(dir, '.motion')) }).first().click();
  await expect.poll(() => page.evaluate(() => (window as any).__editor.getState().savedDir)).toBe(path.resolve(dir));
  await page.waitForTimeout(600); // o WebSocket de vigia conecta
});

test('cursor desliza até a camada que o agente edita e some 1,5 s depois do end', async ({ page }) => {
  await page.evaluate(() => (window as any).__editor.getState().selectLayers(['t1']));
  const box = (await page.locator('.sel-box').boundingBox())!;
  appendActivity(dir, ev('write', 'start', 0, 'c1', { layerId: 't1' }));
  const cur = page.getByTestId('agent-cursor');
  await expect(cur).toContainText('Agente · Título');
  await page.waitForTimeout(1_000); // 900 ms de deslize
  const c = (await cur.locator('svg').boundingBox())!; // ponta da seta
  expect(Math.abs(c.x - (box.x + box.width / 2))).toBeLessThan(12);
  expect(Math.abs(c.y - (box.y + box.height / 2))).toBeLessThan(12);
  // a duração da saída (getComputedStyle) é lida uma vez na transição, não a cada quadro da reprodução durante os 700 ms
  await page.evaluate(() => {
    const w = window as unknown as { __leaveReads: number };
    w.__leaveReads = 0;
    const orig = CSSStyleDeclaration.prototype.getPropertyValue;
    CSSStyleDeclaration.prototype.getPropertyValue = function (this: CSSStyleDeclaration, name: string) { if (name === '--dur-leave') w.__leaveReads++; return orig.call(this, name); };
    (window as any).__editor.getState().setPlaying(true);
  });
  appendActivity(dir, ev('write', 'end', 0, 'c1', { layerId: 't1' }));
  // o cursor não some de uma vez: fica onde estava e se apaga por 700 ms (classe leaving) antes de sair do DOM
  await page.waitForFunction(() => !!document.querySelector('[data-testid="agent-cursor"].leaving'), null, { timeout: 4_000, polling: 'raf' });
  expect(await cur.evaluate((el) => getComputedStyle(el).transitionDuration)).toContain('0.7s');
  await page.waitForTimeout(400);
  expect(await page.evaluate(() => (window as unknown as { __leaveReads: number }).__leaveReads)).toBe(1);
  await expect(cur).toHaveCount(0, { timeout: 4_000 });
});

test('sem alvo não há cursor; reduced motion salta', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  appendActivity(dir, ev('write', 'start', 0, 'c1'));
  await page.waitForTimeout(800);
  await expect(page.getByTestId('agent-cursor')).toHaveCount(0);
  appendActivity(dir, ev('write', 'start', 0, 'c2', { layerId: 'r1' }));
  await expect(page.getByTestId('agent-cursor')).toHaveCSS('transition-duration', '0s');
});

test('pinos por estado: pendente → em_andamento → feito some em 3 s', async ({ page }) => {
  const [r] = addRequests(dir, [{ kind: 'point', text: 'aqui', time: 0, points: [[0.5, 0.5]] }]);
  const pin = page.locator('g[data-testid="annotation"][data-kind="point"]');
  await expect(pin).toHaveAttribute('data-status', 'pendente', { timeout: 5_000 });
  replyRequests(dir, [r.id], 'vou fazer');
  await expect(pin).toHaveAttribute('data-status', 'em_andamento', { timeout: 5_000 });
  markRequestsDone(dir, [r.id]);
  await expect(pin).toHaveAttribute('data-status', 'feito', { timeout: 5_000 });
  await expect(pin).toHaveCount(0, { timeout: 5_000 });
});

test('.motionlabs apagada e recriada com o Studio aberto: a atividade volta a chegar', async ({ page }) => {
  appendActivity(dir, ev('write', 'start', 0, 'c1', { layerId: 't1' }));
  const cur = page.getByTestId('agent-cursor');
  await expect(cur).toContainText('Agente · Título');
  appendActivity(dir, ev('write', 'end', 0, 'c1', { layerId: 't1' }));
  await expect(cur).toHaveCount(0, { timeout: 4_000 });
  fs.rmSync(path.join(dir, '.motionlabs'), { recursive: true, force: true });
  await page.waitForTimeout(800); // o vigia vê a pasta sumir
  appendActivity(dir, ev('write', 'start', 0, 'c2', { layerId: 'r1' })); // recria .motionlabs/activity.jsonl
  await expect(cur).toHaveCount(1, { timeout: 5_000 });
});
