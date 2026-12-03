import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { E2E_PROJECTS_DIR } from '../../playwright.config';
import { createProject, readProject, writeProject } from '../../src/node';
import { appendActivity } from '../../src/node/activity';
import type { ActivityEvent, ActivityKind, ActivityTarget } from '../../src/model/agentActivity';
import { exportFixture } from './fixtures';
import { projectMenu } from './studioNavigation';

// A5: enquanto o agente grava, a edição do projeto fica travada (seleção e reprodução seguem livres) e o clipe tocado aparece "chegando".
let dir = '';

function ev(kind: ActivityKind, phase: 'start' | 'end', agoMs: number, call: string, target?: ActivityTarget): ActivityEvent {
  return { at: new Date(Date.now() - agoMs).toISOString(), call, tool: `${kind}_tool`, kind, phase, ...(target ? { target } : {}) };
}
const name = (page: Page) => page.evaluate(() => (window as any).__editor.getState().project.name as string);
const selected = (page: Page) => page.evaluate(() => (window as any).__editor.getState().selectedLayerIds as string[]);

test.beforeEach(async ({ page }) => {
  dir = path.join(E2E_PROJECTS_DIR, `a5-lock-${Date.now()}.motion`);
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

test('escrita trava a edição; seleção e reprodução continuam; Destravar libera', async ({ page }) => {
  appendActivity(dir, ev('write', 'start', 0, 'c1', { layerId: 'r1' }));
  await expect(page.getByTestId('timeline-lock')).toBeVisible();
  await page.evaluate(() => (window as any).__editor.getState().commit((p: any) => { p.name = 'tentei'; }));
  await expect(page.getByTestId('toast')).toContainText('Travado enquanto o agente edita');
  expect(await name(page)).toBe('export-test');
  await page.getByTestId('layer-bar-e1').click(); // seleção livre
  expect(await selected(page)).toEqual(['e1']);
  await page.evaluate(() => (window as any).__editor.getState().setPlaying(true));
  expect(await page.evaluate(() => (window as any).__editor.getState().playing)).toBe(true);
  await page.evaluate(() => (window as any).__editor.getState().setPlaying(false));
  await page.getByTestId('timeline-unlock').click();
  await expect(page.getByTestId('timeline-lock')).toHaveCount(0);
  await page.evaluate(() => (window as any).__editor.getState().commit((p: any) => { p.name = 'agora vai'; }));
  expect(await name(page)).toBe('agora vai');
});

test('leitura não trava; start órfão de 31 s atrás não trava', async ({ page }) => {
  appendActivity(dir, ev('read', 'start', 0, 'c1'));
  appendActivity(dir, ev('write', 'start', 31_000, 'c2'));
  await page.waitForTimeout(800);
  await expect(page.getByTestId('timeline-lock')).toHaveCount(0);
});

test('a trava sai sozinha 8 s depois do end', async ({ page }) => {
  appendActivity(dir, ev('write', 'start', 0, 'c1'));
  appendActivity(dir, ev('write', 'end', 0, 'c1'));
  await expect(page.getByTestId('timeline-lock')).toBeVisible();
  await expect(page.getByTestId('timeline-lock')).toHaveCount(0, { timeout: 12_000 });
});

test('o clipe tocado aparece "chegando" por 1,5 s quando o projeto muda', async ({ page }) => {
  appendActivity(dir, ev('write', 'start', 0, 'c1', { layerId: 'r1' }));
  writeProject(dir, { ...readProject(dir), name: 'do agente' });
  appendActivity(dir, ev('write', 'end', 0, 'c1', { layerId: 'r1' }));
  await expect(page.getByTestId('layer-bar-r1')).toHaveClass(/arriving/);
  await expect(page.getByTestId('layer-bar-r1')).not.toHaveClass(/arriving/, { timeout: 4_000 });
  expect(await name(page)).toBe('do agente');
});
