import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { E2E_PROJECTS_DIR } from '../../playwright.config';
import { createProject, readProject, writeProject } from '../../src/node';
import { snapshotBeforeWrite } from '../../src/node/history';
import { projectMenu } from './studioNavigation';

// B1: o Studio recarrega quando um agente grava o project.json e deixa voltar a rodada.
// B1_SHOTS=<pasta> também grava as capturas (claro e escuro) usadas na revisão visual.
const SHOTS = process.env.B1_SHOTS;

function makeProject(slug: string) {
  const dir = path.join(E2E_PROJECTS_DIR, `${slug}-${Date.now()}.motion`);
  fs.mkdirSync(E2E_PROJECTS_DIR, { recursive: true });
  createProject(dir, { name: 'Original' });
  return dir;
}
/** o que um agente faz: ponto de restauração (porta de entrada da ferramenta) + gravação */
function agentWrites(dir: string, name: string, tool = 'project_write') {
  snapshotBeforeWrite(dir, tool);
  writeProject(dir, { ...readProject(dir), name });
}
async function openSaved(page: Page, dir: string) {
  await page.goto('/');
  await page.getByTestId('project-menu').waitFor();
  await projectMenu(page, 'Abrir');
  await page.getByRole('button', { name: new RegExp(path.basename(dir, '.motion')) }).first().click();
  await expect.poll(() => page.evaluate(() => (window as any).__editor.getState().savedDir)).toBe(path.resolve(dir));
  // dá tempo do WebSocket de vigia conectar
  await page.waitForTimeout(600);
}
const state = (page: Page) => page.evaluate(() => { const s = (window as any).__editor.getState(); return { name: s.project.name as string, dirty: s.dirty as boolean, past: s.past.length as number }; });
const shot = async (page: Page, name: string) => { if (SHOTS) await page.screenshot({ path: path.join(SHOTS, name) }); };

for (const scheme of ['light', 'dark'] as const) {
  test(`recarrega sozinho, avisa o conflito e volta a rodada (${scheme})`, async ({ page }) => {
    await page.addInitScript((s) => localStorage.setItem('motionlabs-theme', s), scheme);
    const dir = makeProject('b1-agent');
    await openSaved(page, dir);
    await expect(page.getByTestId('toast')).toHaveCount(0);

    // 1) limpo + agente grava → recarrega, toast com "Desfazer rodada", um passo no desfazer do editor
    agentWrites(dir, 'Do agente 1');
    await expect.poll(async () => (await state(page)).name).toBe('Do agente 1');
    await expect(page.getByTestId('toast')).toContainText('Projeto atualizado pelo agente');
    const afterReload = await state(page);
    expect(afterReload.dirty).toBe(false);
    expect(afterReload.past).toBe(1);
    await shot(page, `toast-${scheme}.png`);
    await page.getByTestId('toast').getByRole('button', { name: 'Desfazer rodada' }).click();
    await expect.poll(async () => (await state(page)).name).toBe('Original');
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')).name).toBe('Original');

    // 2) a gravação do próprio Studio NÃO é "mudança do agente"
    await page.evaluate(() => (window as any).__editor.getState().commit((p: any) => { p.name = 'Minha edição'; }));
    await page.getByTestId('save').click();
    await expect.poll(async () => (await state(page)).dirty).toBe(false);
    await page.waitForTimeout(900);
    await expect(page.getByTestId('agent-conflict')).toHaveCount(0);
    expect((await state(page)).name).toBe('Minha edição');

    // 3) sujo + agente grava → aviso persistente, nada é trocado
    await page.evaluate(() => (window as any).__editor.getState().commit((p: any) => { p.name = 'Não salvei'; }));
    agentWrites(dir, 'Do agente 2', 'timeline_edit');
    await expect(page.getByTestId('agent-conflict')).toBeVisible();
    expect((await state(page)).name).toBe('Não salvei');
    await shot(page, `conflito-${scheme}.png`);
    // "Manter as minhas": o aviso some; salvar sobrescreve o arquivo do agente
    await page.getByTestId('agent-keep').click();
    await expect(page.getByTestId('agent-conflict')).toHaveCount(0);
    await page.getByTestId('save').click();
    await expect.poll(() => JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')).name).toBe('Não salvei');
    await expect.poll(async () => (await state(page)).dirty).toBe(false);

    // 4) outro conflito → "Carregar a versão do agente" descarta as minhas (continuam no desfazer)
    await page.evaluate(() => (window as any).__editor.getState().commit((p: any) => { p.name = 'Rascunho'; }));
    agentWrites(dir, 'Do agente 3');
    await expect(page.getByTestId('agent-conflict')).toBeVisible();
    await page.getByTestId('agent-take').click();
    await expect.poll(async () => (await state(page)).name).toBe('Do agente 3');
    await expect(page.getByTestId('agent-conflict')).toHaveCount(0);
    expect((await state(page)).dirty).toBe(false);

    // 5) lista "Rodadas do agente" → "Voltar para antes desta rodada"
    await projectMenu(page, 'Rodadas do agente');
    await expect(page.getByTestId('agent-round').first()).toBeVisible();
    expect(await page.getByTestId('agent-round').count()).toBeGreaterThanOrEqual(3);
    await page.waitForTimeout(400); // animação de entrada do modal
    await shot(page, `rodadas-${scheme}.png`);
    await page.getByTestId('agent-round-restore').first().click();
    await expect.poll(async () => (await state(page)).name).toBe('Não salvei');
    expect(JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')).name).toBe('Não salvei');
  });
}
