import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { E2E_PROJECTS_DIR } from '../../playwright.config';
import { createProject, writeProject } from '../../src/node';
import { appendActivity } from '../../src/node/activity';
import { askUser } from '../../src/node/questions';
import { addRequests, declineRequests, markRequestsDone, replyRequests, type NewRequest } from '../../src/node/requests';
import type { ActivityEvent, ActivityKind, ActivityTarget } from '../../src/model/agentActivity';
import { exportFixture } from './fixtures';
import { projectMenu } from './studioNavigation';

// A7: a 4ª aba do painel esquerdo, "Agente": status ao vivo, perguntas abertas e pedidos por estado.
// AGENT_SHOTS=<pasta> também grava a aba (claro e escuro) usada na revisão visual.
const SHOTS = process.env.AGENT_SHOTS;
let dir = '';

function ev(kind: ActivityKind, phase: 'start' | 'end', agoMs: number, call: string, extra: { target?: ActivityTarget; requestIds?: string[] } = {}): ActivityEvent {
  return { at: new Date(Date.now() - agoMs).toISOString(), call, tool: `${kind}_tool`, kind, phase, ...extra };
}
const pointReq = (text: string): NewRequest => ({ kind: 'point', text, time: 1, points: [[0.5, 0.5]] });

test.beforeEach(() => {
  dir = path.join(E2E_PROJECTS_DIR, `a7-tab-${Date.now()}.motion`);
  fs.mkdirSync(E2E_PROJECTS_DIR, { recursive: true });
  createProject(dir, { name: 'Original' });
  writeProject(dir, exportFixture());
});

async function openSaved(page: Page, dir: string) {
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  await projectMenu(page, 'Abrir');
  await page.getByRole('button', { name: new RegExp(path.basename(dir, '.motion')) }).first().click();
  await expect.poll(() => page.evaluate(() => (window as any).__editor.getState().savedDir)).toBe(path.resolve(dir));
  await page.waitForTimeout(600); // o WebSocket de vigia conecta
}

async function shots(page: Page, name: string) {
  if (!SHOTS) return;
  fs.mkdirSync(SHOTS, { recursive: true });
  for (const theme of ['light', 'dark']) {
    await page.evaluate((t) => { document.documentElement.dataset.theme = t; document.documentElement.style.colorScheme = t; }, theme);
    await page.waitForTimeout(150);
    await page.locator('aside.left').screenshot({ path: path.join(SHOTS, `${name}-${theme}.png`) });
  }
}

test('Estrutura continua padrão; badge = pedidos abertos + perguntas abertas', async ({ page }) => {
  addRequests(dir, [pointReq('um'), pointReq('dois')]);
  askUser(dir, [{ text: 'Qual cor?', options: [{ label: 'azul' }, { label: 'verde' }] }]);
  await openSaved(page, dir);
  await expect(page.getByTestId('layers')).toBeVisible();
  await expect(page.getByTestId('left-tab-agent-badge')).toHaveText('3', { timeout: 5_000 });
  // a contagem é só visual: o nome acessível da aba continua "Agente"
  await expect(page.getByRole('tab', { name: 'Agente', exact: true })).toBeVisible();
});

test('status ao vivo e pedidos por estado', async ({ page }) => {
  const [a, b, c, d] = addRequests(dir, [pointReq('Legenda entra antes do celular'), pointReq('b'), pointReq('c'), pointReq('d')]);
  replyRequests(dir, [a.id], 'fazendo'); markRequestsDone(dir, [c.id]); declineRequests(dir, [d.id], 'fora do escopo');
  void b;
  await openSaved(page, dir);
  await page.getByTestId('left-tab-agent').click();
  const tab = page.getByTestId('agent-tab');
  await expect(tab.getByTestId('agent-status')).toHaveAttribute('data-state', 'idle');
  await expect(tab.getByTestId('agent-requests-group')).toHaveCount(4, { timeout: 5_000 });
  expect(await tab.getByTestId('agent-requests-group').evaluateAll((els) => els.map((e) => e.getAttribute('data-group')))).toEqual(['fazendo', 'na-fila', 'feitos', 'recusados']);
  await expect(tab.locator('[data-group="recusados"]').getByTestId('request-declined')).toHaveText('Recusado: fora do escopo');
  appendActivity(dir, ev('write', 'start', 0, 'c1', { target: { layerId: 't1' }, requestIds: [a.id] }));
  await expect(tab.getByTestId('agent-status')).toHaveAttribute('data-state', 'writing');
  await expect(tab.getByTestId('agent-status')).toContainText('Agente editando · Título');
  await expect(tab.getByTestId('agent-status')).toContainText('Legenda entra antes do celular');
  await shots(page, 'agent-tab');
});

test('responder a pergunta pela aba; o popover de pedidos continua', async ({ page }) => {
  askUser(dir, [{ text: 'Qual cor?', options: [{ label: 'azul' }, { label: 'verde' }] }]);
  await openSaved(page, dir);
  await page.getByTestId('left-tab-agent').click();
  const tab = page.getByTestId('agent-tab');
  await tab.getByTestId('question-option').first().click();
  await tab.getByTestId('question-send').click();
  await expect(tab.getByTestId('question-card')).toHaveCount(0);
  await page.getByTestId('requests-button').click();
  await expect(page.getByTestId('requests-panel')).toBeVisible();
});
