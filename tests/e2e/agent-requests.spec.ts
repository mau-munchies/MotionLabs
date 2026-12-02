import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { kf, layer, project, scene } from '../../src/sdk';
import { askUser, waitForAnswer } from '../../src/node/questions';
import { addRequests, declineRequests, markRequestsDone, readRequests, replyRequests } from '../../src/node/requests';
import type { EditorState } from '../../src/state/store';

type Win = { __editor: { getState: () => EditorState } };

async function ask(page: Page, text: string) {
  await page.getByTestId('dialog-input').fill(text);
  await page.getByTestId('dialog-ok').click();
}

async function drag(page: Page, from: [number, number], to: [number, number], via?: [number, number]) {
  const box = (await page.getByTestId('preview-canvas').boundingBox())!;
  const at = ([x, y]: [number, number]) => [box.x + box.width * x, box.y + box.height * y] as const;
  await page.mouse.move(...at(from));
  await page.mouse.down();
  if (via) await page.mouse.move(...at(via), { steps: 4 });
  await page.mouse.move(...at(to), { steps: 6 });
  await page.mouse.up();
}

/** Salva um projeto com a camada "Caixa" (uma pasta por nome) e o abre no Studio em t = 1 s com a camada selecionada. */
async function openSaved(page: Page, request: APIRequestContext, name: string): Promise<string> {
  const p = project({ name, width: 640, height: 360, scenes: [scene('s', 4, [
    layer.rect({ id: 'box', name: 'Caixa', x: 320, y: 180, width: 120, height: 80, color: '#3366ff' }),
  ])] });
  p.scenes[0].layers[0].keyframes.x = [kf(0, 200), kf(3, 400)];
  const saved = await request.post('/api/project/save-as', { data: { name, fromDir: null, project: p, overwrite: true } });
  expect(saved.ok(), await saved.text()).toBe(true);
  const { dir } = await saved.json() as { dir: string };
  fs.rmSync(path.join(dir, '.motionlabs'), { recursive: true, force: true }); // the folder is reused between runs

  await page.goto('/');
  await page.getByTestId('preview-canvas').waitFor();
  await page.evaluate(({ dir, project }) => {
    const s = (window as unknown as Win).__editor.getState();
    s.loadProject(project, dir, dir);
    s.setTime(1);
    s.selectLayers(['box']);
  }, { dir, project: JSON.parse(JSON.stringify(p)) });
  return dir;
}

test('apontar o que mudar: camada, traço, retângulo e pino viram pedidos que o agente lê e marca como feitos', async ({ page, request }) => {
  const dir = await openSaved(page, request, 'pedidos-e2e');

  // the studio publishes the selection for the agent (debounced)
  const selectionFile = path.join(dir, '.motionlabs', 'selection.json');
  await expect.poll(() => fs.existsSync(selectionFile)).toBe(true);
  await expect.poll(() => JSON.parse(fs.readFileSync(selectionFile, 'utf8')).layerNames).toEqual(['Caixa']);

  // 1. a layer
  await page.getByTestId('layer-menu').click();
  await page.getByRole('menuitem', { name: 'Pedir ao agente sobre esta camada' }).click();
  await ask(page, 'Deixe a caixa maior');
  // 2. a free stroke
  await page.getByTestId('annotate-stroke').click();
  await drag(page, [0.1, 0.1], [0.4, 0.3], [0.25, 0.2]);
  await ask(page, 'Este canto está vazio');
  // 3. a pin at a point and a second
  await page.getByTestId('annotate-pin').click();
  await drag(page, [0.7, 0.2], [0.7, 0.2]);
  await ask(page, 'Trocar a cor aqui');

  // annotations show near their time and disappear away from it (and are not in the project)
  await expect(page.getByTestId('annotation')).toHaveCount(2); // stroke + pin (the layer request has no mark)
  await page.evaluate(() => (window as unknown as Win).__editor.getState().setTime(3));
  await expect(page.getByTestId('annotation')).toHaveCount(0);
  await page.evaluate(() => (window as unknown as Win).__editor.getState().setTime(1.4));
  await expect(page.getByTestId('annotation')).toHaveCount(2);
  expect(await page.evaluate(() => JSON.stringify((window as unknown as Win).__editor.getState().project))).not.toContain('Trocar a cor');

  // the panel lists them (editable), then sends them all together
  await page.getByTestId('requests-button').click();
  await expect(page.getByTestId('request-draft')).toHaveCount(3);
  await page.getByLabel('Texto do pedido 1').fill('Deixe a caixa bem maior');
  await page.getByTestId('requests-send').click();
  await expect(page.getByTestId('request-sent')).toHaveCount(3, { timeout: 30_000 }); // 3 capturas do quadro no servidor: >5 s em máquina lenta
  // the Studio has no AI inside: while requests are pending, the panel says who must act and offers the instruction
  await expect(page.getByTestId('requests-waiting')).toContainText('Aguardando o agente');

  const file = path.join(dir, '.motionlabs', 'requests.json');
  const { requests } = JSON.parse(fs.readFileSync(file, 'utf8')) as { requests: Array<Record<string, any>> };
  expect(requests).toHaveLength(3);
  expect(requests.map((r) => r.status)).toEqual(['pendente', 'pendente', 'pendente']);
  expect(requests.map((r) => r.kind)).toEqual(['layer', 'region', 'point']);
  expect(requests[0]).toMatchObject({ text: 'Deixe a caixa bem maior', layerId: 'box', layerName: 'Caixa', time: 1 });
  expect(requests[1]).toMatchObject({ shape: 'stroke', region: { x: expect.any(Number), y: expect.any(Number), w: expect.any(Number), h: expect.any(Number) } });
  expect(requests[1].points.length).toBeGreaterThan(2);
  expect(requests[2].points).toHaveLength(1);
  expect(requests[2].points[0][0]).toBeCloseTo(0.7, 1);
  for (const r of requests) {
    const png = path.join(dir, r.image);
    expect(fs.existsSync(png), png).toBe(true);
    expect(fs.readFileSync(png).subarray(1, 4).toString()).toBe('PNG');
  }
  expect(fs.readdirSync(path.join(dir, '.motionlabs', 'requests')).filter((f) => f.endsWith('.png'))).toHaveLength(3);

  // the agent marks one as done: the panel picks it up without a reload
  markRequestsDone(dir, [requests[0].id], 'Caixa em 180 x 120');
  await expect(page.locator('[data-testid="request-sent"][data-status="feito"]')).toHaveCount(1, { timeout: 15_000 });
  await expect(page.getByTestId('request-note')).toContainText('Caixa em 180 x 120');

  // a rectangle is the third way of drawing; it joins the next batch
  await page.getByTestId('requests-button').click(); // closes the panel
  await page.getByTestId('annotate-rect').click();
  await drag(page, [0.55, 0.5], [0.85, 0.85]);
  await ask(page, 'Alinhar com o título');
  await expect(page.locator('[data-testid="annotation"][data-kind="region"]')).toHaveCount(2); // the sent stroke (dashed) + the new rectangle
  await page.getByTestId('requests-button').click();
  await expect(page.getByTestId('request-draft')).toHaveCount(1);

  // the saved project is untouched by annotations; the zip leaves .motionlabs out
  expect(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')).not.toContain('Alinhar com o título');
  const zip = await request.get(`/api/project/zip?dir=${encodeURIComponent(dir)}`);
  expect((await zip.body()).includes(Buffer.from('.motionlabs'))).toBe(false);

  // a ready-made template is read-only: requests (and the selection) never land inside it
  const tpl = path.resolve('examples/projects/app-saas.motion');
  const refused = await request.post('/api/requests/send', { data: { dir: tpl, project: {}, items: [{ kind: 'point', text: 'x', time: 0, points: [[0.5, 0.5]] }] } });
  expect(refused.status()).toBe(400);
  expect(await refused.text()).toContain('somente leitura');
  expect(fs.existsSync(path.join(tpl, '.motionlabs', 'requests.json'))).toBe(false);
});

test('pergunta do agente em cartão e pedido como conversa', async ({ page, request }) => {
  const dir = await openSaved(page, request, 'conversa-e2e');
  const card = askUser(dir, [{ text: 'Qual final?', options: [{ label: 'CTA com contagem', recommended: true }, { label: 'Logo parado' }], about: { time: 1 } }]);
  const answered = waitForAnswer(dir, card.id, 30, 200);
  await expect(page.getByTestId('question-badge')).toBeVisible({ timeout: 15_000 });
  await expect(page.getByTestId('toast').filter({ hasText: 'O agente tem uma pergunta' })).toBeVisible();
  await page.getByTestId('requests-button').click();
  await expect(page.getByTestId('question-card')).toContainText('recomendada');
  await expect(page.getByTestId('question-send')).toBeDisabled(); // todas respondidas para enviar
  await page.getByTestId('question-option').filter({ hasText: 'CTA com contagem' }).click();
  await expect(page.getByTestId('question-option').filter({ hasText: 'CTA com contagem' })).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('question-send').click();
  expect((await answered).answers).toEqual({ q1: { option: 0, label: 'CTA com contagem' } });
  await expect(page.getByTestId('question-card')).toHaveCount(0, { timeout: 15_000 });
  await expect(page.getByTestId('question-badge')).toHaveCount(0);

  // a free answer typed in the field; the text is data (never HTML)
  const c1 = askUser(dir, [{ text: 'Cor do botão?', options: [{ label: 'azul' }, { label: 'verde' }] }]), typed = waitForAnswer(dir, c1.id, 30, 200);
  await page.getByLabel('Outra resposta para a pergunta 1').fill('<b>laranja</b>', { timeout: 15_000 });
  await page.getByTestId('question-send').click();
  expect((await typed).answers).toEqual({ q1: { label: '<b>laranja</b>', typed: true } });
  await expect(page.getByTestId('question-card')).toHaveCount(0, { timeout: 15_000 });

  const c2 = askUser(dir, [{ text: 'Trilha?', options: [{ label: 'tech' }, { label: 'lofi' }] }]), dismissed = waitForAnswer(dir, c2.id, 30, 200); // 2. dispensado
  await page.getByTestId('question-dismiss').click({ timeout: 15_000 });
  expect((await dismissed).status).toBe('dispensada');

  const [a, b] = addRequests(dir, [{ kind: 'layer', text: 'Maior', time: 1, layerId: 'box', layerName: 'Caixa' }, { kind: 'point', text: 'Trocar a fonte', time: 2, points: [[0.5, 0.5]] }]);
  replyRequests(dir, [a.id], 'Vou aumentar 20 %');
  declineRequests(dir, [b.id], 'A fonte é do kit da marca');
  await expect(page.locator('[data-testid="request-sent"][data-status="em_andamento"]')).toContainText('Vou aumentar 20 %', { timeout: 15_000 });
  await expect(page.locator('[data-testid="request-sent"][data-status="em_andamento"]')).toContainText('em andamento');
  const declined = page.locator('[data-testid="request-sent"][data-status="recusado"]');
  await expect(declined.getByTestId('request-declined')).toContainText('A fonte é do kit da marca');
  await declined.getByLabel('Responder ao agente sobre o pedido').fill('Pode trocar, eu autorizo');
  await declined.getByTestId('request-reply-send').click();
  await expect.poll(() => readRequests(dir).find((r) => r.id === b.id)?.status).toBe('pendente');
  expect(readRequests(dir).find((r) => r.id === b.id)?.thread?.at(-1)).toMatchObject({ author: 'humano', text: 'Pode trocar, eu autorizo' });
  // reopened: the thread shows both sides and the reply field is gone while it is pendente
  const reopened = page.locator('[data-testid="request-sent"]').filter({ hasText: 'Trocar a fonte' });
  await expect(reopened).toHaveAttribute('data-status', 'pendente');
  await expect(reopened.getByTestId('request-thread')).toContainText('Pode trocar, eu autorizo');
  await expect(reopened.getByLabel('Responder ao agente sobre o pedido')).toHaveCount(0);

  const c3 = askUser(dir, [{ text: 'x?', options: [{ label: 'a' }, { label: 'b' }] }]);
  await waitForAnswer(dir, c3.id, 0.2, 50);
  const late = await request.post('/api/questions/answer', { data: { dir, card: c3.id, answers: { q1: { option: 0 } } } });
  expect(late.status()).toBe(400);
});
