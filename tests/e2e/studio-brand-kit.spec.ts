// Brand Kit: rotas /api/brands do servidor e a tela do Studio (diálogo grande, amostras, aplicar ao projeto).
import fs from 'node:fs';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { layer, project, scene } from '../../src/sdk';
import { E2E_PROJECTS_DIR } from '../../playwright.config';

const IMAGE = fs.readFileSync(path.resolve('tests/fixtures/test-image.png'));
const KIT = path.join(E2E_PROJECTS_DIR, '_brands', 'kit-api');

const KIT_UI = path.join(E2E_PROJECTS_DIR, '_brands', 'kit-e2e');
const KIT_BAD = path.join(E2E_PROJECTS_DIR, '_brands', 'kit-e2e-b');
type Win = { __editor: { getState: () => any } };

test.afterAll(() => {
  for (const d of [KIT, KIT_UI, KIT_BAD]) fs.rmSync(d, { recursive: true, force: true });
});

test('API do Brand Kit: criar, ler, salvar inteiro, enviar arquivo, aplicar e recusas', async ({ request }) => {
  fs.rmSync(KIT, { recursive: true, force: true });

  // criar; repetido e id inválido são recusados com a frase do módulo
  const created = await request.post('/api/brands', { data: { brand: { id: 'kit-api', name: 'Kit API' } } });
  expect(created.status(), await created.text()).toBe(200);
  expect((await created.json()).brand.id).toBe('kit-api');
  const again = await request.post('/api/brands', { data: { brand: { id: 'kit-api', name: 'Kit API' } } });
  expect(again.status()).toBe(400);
  expect((await again.json()).error).toContain('já existe');
  const badId = await request.post('/api/brands', { data: { brand: { id: 'Kit API', name: 'x' } } });
  expect(badId.status()).toBe(400);
  expect((await badId.json()).error).toContain('id de marca inválido');
  // um arquivo de fora do kit não entra por referência
  const sneaky = await request.post('/api/brands', { data: { brand: { id: 'kit-api-2', name: 'x', files: { logo: '../../../package.json' } } } });
  expect(sneaky.status()).toBe(400);
  expect(fs.existsSync(path.join(E2E_PROJECTS_DIR, '_brands', 'kit-api-2'))).toBe(false);
  // referências que não são arquivo de imagem/fonte (brand.json) ou listas que não são lista
  const toJson = await request.post('/api/brands', { data: { brand: { id: 'kit-api-2', name: 'x', files: { logo: 'brand.json' } } } });
  expect(toJson.status()).toBe(400);
  const notList = await request.post('/api/brands', { data: { brand: { id: 'kit-api-2', name: 'x', files: { product: 'a.png', fonts: 3 } } } });
  expect(notList.status()).toBe(400);
  expect(fs.existsSync(path.join(E2E_PROJECTS_DIR, '_brands', 'kit-api-2'))).toBe(false);

  // listar e ler
  const list = await (await request.get('/api/brands')).json();
  expect(list.root).toBe(path.join(E2E_PROJECTS_DIR, '_brands'));
  expect(list.brands.map((b: { id: string }) => b.id)).toContain('kit-api');
  expect((await (await request.get('/api/brands/kit-api')).json()).brand.name).toBe('Kit API');
  expect((await request.get('/api/brands/nao-existe')).status()).toBe(400);
  expect((await request.get('/api/brands/..%2F..')).status()).toBe(400);

  // arquivos: enviar, recusar extensão, servir, e nada de sair do kit
  const up = await request.post('/api/brands/kit-api/files?name=logo.png', { data: IMAGE, headers: { 'content-type': 'application/octet-stream' } });
  expect(up.status(), await up.text()).toBe(200);
  expect(await up.json()).toEqual({ name: 'logo.png' });
  const exe = await request.post('/api/brands/kit-api/files?name=x.exe', { data: IMAGE, headers: { 'content-type': 'application/octet-stream' } });
  expect(exe.status()).toBe(400);
  expect((await exe.json()).error).toContain('Formato não suportado');
  const got = await request.get('/api/brands/kit-api/files/logo.png');
  expect(got.status()).toBe(200);
  expect(got.headers()['content-type']).toContain('image/png');
  expect((await request.get('/api/brands/kit-api/files/..%2Fbrand.json')).status()).toBe(400);
  expect((await request.get('/api/brands/Kit%20API/files/logo.png')).status()).toBe(400);
  expect((await request.get('/api/brands/..%2F..%2Fx/files/logo.png')).status()).toBe(400);
  expect((await request.post('/api/brands/Kit%20API/files?name=logo.png', { data: IMAGE, headers: { 'content-type': 'application/octet-stream' } })).status()).toBe(400);
  // um SVG aberto sozinho não roda script na origem do Studio
  const svg = await request.post('/api/brands/kit-api/files?name=marca.svg', { data: '<svg xmlns="http://www.w3.org/2000/svg" width="4" height="4"><script>1</script></svg>', headers: { 'content-type': 'application/octet-stream' } });
  expect(svg.status(), await svg.text()).toBe(200);
  const svgGot = await request.get('/api/brands/kit-api/files/marca.svg');
  expect(svgGot.status()).toBe(200);
  expect(svgGot.headers()['content-security-policy']).toBe('sandbox');
  expect(svgGot.headers()['x-content-type-options']).toBe('nosniff');
  expect((await request.get('/api/brands/kit-api/files/nada.png')).status()).toBe(404);

  // salvar o kit inteiro: o que não vem some
  const put = await request.put('/api/brands/kit-api', {
    data: { brand: { id: 'kit-api', name: 'Kit API', palette: { signature: '#FF3366' }, files: { logo: 'logo.png' } } },
  });
  expect(put.status(), await put.text()).toBe(200);
  const disk = JSON.parse(fs.readFileSync(path.join(KIT, 'brand.json'), 'utf8'));
  expect(disk.palette.signature).toBe('#FF3366');
  expect(disk.files.logo).toBe('logo.png');
  const put2 = await request.put('/api/brands/kit-api', { data: { brand: { id: 'kit-api', name: 'Kit API', files: { logo: 'logo.png' } } } });
  expect(put2.status()).toBe(200);
  expect(JSON.parse(fs.readFileSync(path.join(KIT, 'brand.json'), 'utf8')).palette).toBeUndefined();
  const rename = await request.put('/api/brands/kit-api', { data: { brand: { id: 'outro', name: 'x' } } });
  expect(rename.status()).toBe(400);

  // aplicar a um projeto salvo
  const p = project({ name: 'marca-api', width: 640, height: 360, scenes: [scene('s', 2, [layer.rect({ id: 'r', x: 100, y: 100, width: 50, height: 50, color: '#3366ff' })])] });
  const saved = await request.post('/api/project/save-as', { data: { name: 'marca-api', fromDir: null, project: p, overwrite: true } });
  expect(saved.ok(), await saved.text()).toBe(true);
  const { dir } = await saved.json() as { dir: string };
  const applied = await request.post('/api/brands/kit-api/apply', { data: { dir } });
  expect(applied.status(), await applied.text()).toBe(200);
  const { project: out } = await applied.json();
  expect(out.brand.id).toBe('kit-api');
  expect(out.settings.brand).toBe('kit-api');
  const logo = out.assets.find((a: { id: string }) => a.id === out.brand.assets.logo);
  expect(logo.relativePath).toMatch(/^assets\//);
  expect(fs.existsSync(path.join(dir, logo.relativePath))).toBe(true);

  // pasta sem project.json
  const empty = fs.mkdtempSync(path.join(E2E_PROJECTS_DIR, 'sem-projeto-'));
  const none = await request.post('/api/brands/kit-api/apply', { data: { dir: empty } });
  expect(none.status()).toBe(400);
  expect((await none.json()).error).toContain('Salve o projeto');
  fs.rmSync(empty, { recursive: true, force: true });
});

/** Saves a 640x360 project and opens it as the Studio would after "Abrir" (saved, clean). */
async function openSaved(page: Page, request: import('@playwright/test').APIRequestContext): Promise<string> {
  const p = project({ name: 'marca-e2e', width: 640, height: 360, scenes: [scene('s', 2, [layer.rect({ id: 'r', x: 100, y: 100, width: 50, height: 50, color: '#3366ff' })])] });
  const saved = await request.post('/api/project/save-as', { data: { name: 'marca-e2e', fromDir: null, project: p, overwrite: true } });
  expect(saved.ok(), await saved.text()).toBe(true);
  const { dir } = await saved.json() as { dir: string };
  await page.goto('/');
  await page.getByTestId('preview-canvas').waitFor();
  await page.evaluate(({ dir, project }) => (window as unknown as Win).__editor.getState().loadProject(project, dir, dir), { dir, project: JSON.parse(JSON.stringify(p)) });
  return dir;
}

test('Brand Kit: criar, editar cores/fonte/logo, ver amostras, salvar e aplicar (um Ctrl+Z desfaz)', async ({ page, request }) => {
  fs.rmSync(KIT_UI, { recursive: true, force: true });
  const dir = await openSaved(page, request);

  // abrir pelo botão do topo; criar o kit pelo nome (id por slug)
  await page.getByTestId('brand-kit-button').click();
  await expect(page.getByTestId('brand-kit')).toBeVisible();
  await page.getByTestId('brand-kit-new').click();
  await page.getByTestId('dialog-input').fill('Kit E2E');
  await page.getByTestId('dialog-ok').click();
  await expect(page.locator('[data-testid="brand-kit-item"][data-id="kit-e2e"]')).toBeVisible();
  await expect(page.getByTestId('brand-sample')).toHaveCount(4);

  // a cor da assinatura aparece na amostra do lower-third: ponto (300,310) do projeto, (150,155) do canvas 320x180
  await page.getByTestId('brand-color-signature').fill('#ff3366');
  const px = () => page.locator('[data-sample="lower-third"]').evaluate((c: HTMLCanvasElement) => [...c.getContext('2d')!.getImageData(150, 155, 1, 1).data]);
  await expect.poll(async () => { const [r, g, b] = await px(); return Math.abs(r - 255) <= 8 && Math.abs(g - 51) <= 8 && Math.abs(b - 102) <= 8; }).toBe(true);

  // logo: o envio vira miniatura
  await page.getByTestId('brand-logo-input').setInputFiles(path.resolve('tests/fixtures/test-image.png'));
  await expect(page.getByTestId('brand-logo-thumb')).toBeVisible();

  // salvar: o servidor tem o kit
  await page.getByTestId('brand-save').click();
  await expect.poll(async () => (await (await request.get('/api/brands/kit-e2e')).json()).brand.palette?.signature).toBe('#ff3366');
  const kit = (await (await request.get('/api/brands/kit-e2e')).json()).brand;
  expect(kit.files.logo).toBe('test-image.png');

  // aplicar ao projeto: projeto aberto e disco
  await page.getByTestId('brand-apply').click();
  await expect.poll(() => page.evaluate(() => (window as unknown as Win).__editor.getState().project.brand?.id)).toBe('kit-e2e');
  expect(await page.evaluate(() => (window as unknown as Win).__editor.getState().project.settings.brand)).toBe('kit-e2e');
  const disk = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
  expect(disk.brand.id).toBe('kit-e2e');
  expect(disk.settings.brand).toBe('kit-e2e');

  // fechar e desfazer: uma vez volta ao projeto sem marca
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('brand-kit')).toBeHidden();
  await page.keyboard.press('Control+z');
  await expect.poll(() => page.evaluate(() => (window as unknown as Win).__editor.getState().project.brand)).toBeUndefined();
});

test('Brand Kit: regra never inválida não salva', async ({ page, request }) => {
  fs.rmSync(KIT_BAD, { recursive: true, force: true });
  const made = await request.post('/api/brands', { data: { brand: { id: 'kit-e2e-b', name: 'Kit B' } } });
  expect(made.ok(), await made.text()).toBe(true);
  await page.goto('/');
  await page.getByTestId('preview-canvas').waitFor();
  await page.getByTestId('brand-kit-button').click();
  await page.locator('[data-testid="brand-kit-item"][data-id="kit-e2e-b"]').click();
  await page.getByTestId('brand-never-rules').fill('[{');
  await expect(page.getByTestId('brand-never-error')).toBeVisible();
  await expect(page.getByTestId('brand-save')).toBeDisabled();
  await page.getByTestId('brand-never-rules').fill('[]');
  await expect(page.getByTestId('brand-never-error')).toBeHidden();
});
