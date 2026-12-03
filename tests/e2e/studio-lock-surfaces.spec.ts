// v1.5 final: o que não passa por commit também respeita a trava do agente — Ctrl+S pergunta, Brand Kit e Gravar movimento barram.
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { E2E_PROJECTS_DIR } from '../../playwright.config';
import { createProject, writeProject } from '../../src/node';
import { appendActivity } from '../../src/node/activity';
import type { ActivityEvent } from '../../src/model/agentActivity';
import { exportFixture } from './fixtures';
import { inspectorSection, projectMenu } from './studioNavigation';

let dir = '';
// the kit this spec makes lives in the e2e folder shared by every run: one left by an earlier (crashed or cancelled) run would answer 409 and skew the toasts
const KIT_DIR = path.join(E2E_PROJECTS_DIR, '_brands', 'kit-e2e-lock');
const removeKit = () => fs.rmSync(KIT_DIR, { recursive: true, force: true });
const write = (call: string): ActivityEvent => ({ at: new Date().toISOString(), call, tool: 'write_tool', kind: 'write', phase: 'start' });
const state = <T,>(page: Page, pick: string) => page.evaluate(`(${pick})(window.__editor.getState())`) as Promise<T>;

test.afterEach(removeKit);

test.beforeEach(async ({ page }) => {
  removeKit();
  dir = path.join(E2E_PROJECTS_DIR, `lock-surfaces-${Date.now()}.motion`);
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

test('com o agente gravando: Ctrl+S pergunta antes de sobrescrever; "Cancelar" não grava', async ({ page }) => {
  const file = path.join(dir, 'project.json');
  const before = fs.readFileSync(file, 'utf8');
  appendActivity(dir, write('c1'));
  await expect(page.getByTestId('timeline-lock')).toBeVisible();
  await page.keyboard.press('Control+s');
  const ask = page.getByRole('alertdialog', { name: 'O agente está gravando agora' });
  await expect(ask).toBeVisible();
  await page.getByTestId('dialog-cancel').click();
  await expect(ask).toBeHidden();
  expect(fs.readFileSync(file, 'utf8')).toBe(before);
});

test('com o agente gravando: Brand Kit "Aplicar" e "Gravar movimento" barram com o aviso da trava', async ({ page, request }) => {
  const made = await request.post('/api/brands', { data: { brand: { id: 'kit-e2e-lock', name: 'Kit trava' } } });
  expect(made.ok(), await made.text()).toBe(true);
  await page.evaluate(() => { const s = (window as any).__editor.getState(); s.setTime(1); s.selectLayers(['r1']); });
  appendActivity(dir, write('c2'));
  await expect(page.getByTestId('timeline-lock')).toBeVisible();

  // Gravar movimento: nem começa a contagem
  await inspectorSection(page, 'Transformação');
  await page.getByTestId('record-gesture').click();
  await expect(page.getByTestId('toast').filter({ hasText: 'Travado enquanto o agente edita' })).toBeVisible();
  await expect(page.getByTestId('gesture-countdown')).toHaveCount(0);

  // Brand Kit: aplicar não grava nem recarrega o projeto
  await page.getByTestId('brand-kit-button').click();
  await page.locator('[data-testid="brand-kit-item"][data-id="kit-e2e-lock"]').click();
  await page.waitForTimeout(2_100); // o aviso da trava aparece no máximo a cada 2 s
  const lockToasts = page.getByTestId('toast').filter({ hasText: 'Travado enquanto o agente edita' });
  const shown = await lockToasts.count();
  await page.getByTestId('brand-apply').click();
  await expect(lockToasts).toHaveCount(shown + 1);
  await page.waitForTimeout(500);
  expect(await state(page, '(s) => s.project.brand?.id ?? null')).toBeNull();
  expect(JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')).settings.brand).toBeUndefined();
});
