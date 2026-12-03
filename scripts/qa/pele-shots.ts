// QA visual da pele v1.5 (plano D, Task 8): o mock aprovado e o Studio real, lado a lado, nos mesmos tamanhos.
//   npx motionlabs run scripts/qa/pele-shots.ts <saída> [porta] [tamanhos]
// Com o Studio já rodando em http://127.0.0.1:<porta> (padrão 5194). Grava pares pele-<estado>-<tema>-mock.png /
// -studio.png para estado ∈ editor|recolhido|palette|keys e tema ∈ claro|escuro. `tamanhos` (ex.: 1600x1000,1440x900) troca o
// padrão 1600x950 e acrescenta "-<L>x<A>" ao nome. No Studio: um projeto vertical 1080×1920 feito com o SDK (texto animado,
// imagem de tests/fixtures, trilha de áudio sintetizada) com a camada de texto selecionada.
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium, type Page } from 'playwright';
import { createProject, encodeWav, importAssets, synthBeat } from '../../src/node';
import { audioTrack, kf, layer, project, scene } from '../../src/sdk';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const [outArg = 'exports/pele-shots', portArg = '5194', sizesArg] = process.argv.slice(2);
const out = path.resolve(outArg);
const port = Number(portArg);
const sizes = (sizesArg ?? '1600x950').split(',').map((s) => s.split('x').map(Number) as [number, number]);
const MOCK = pathToFileURL(path.join(ROOT, 'docs', 'mocks', 'studio-v15-pele.html')).href;
const STATES = ['editor', 'recolhido', 'palette', 'keys'] as const;
const THEMES = [['claro', 'light'], ['escuro', 'dark']] as const;
fs.mkdirSync(out, { recursive: true });

/** the sample project, saved in <saída>/projeto.motion so the Studio can read its media */
function sampleProject() {
  const dir = path.join(out, 'projeto.motion');
  fs.rmSync(dir, { recursive: true, force: true });
  createProject(dir, { name: 'Lançamento' });
  const wav = path.join(out, 'trilha.wav');
  const { samples, sampleRate } = synthBeat({ bpm: 120, seconds: 8, offset: 0 });
  fs.writeFileSync(wav, encodeWav(samples, sampleRate));
  const [img, snd] = importAssets(dir, [path.join(ROOT, 'tests', 'fixtures', 'test-image.png'), wav]);
  const p = project({
    name: 'Lançamento',
    width: 1080,
    height: 1920,
    assets: [img, snd],
    scenes: [scene('Abertura', 8, [
      layer.image(img, { id: 'foto', name: 'Foto do produto', duration: 8, x: 540, y: 820, width: 900, height: 900 }),
      layer.text('Lance seu app hoje', { id: 'titulo', name: 'Título', start: 0.5, duration: 6, x: 540, y: 1510, size: 84, keys: { opacity: [kf(0.5, 0), kf(1.2, 1)], y: [kf(0.5, 1580), kf(1.2, 1510)] } }),
      layer.rect({ id: 'faixa', name: 'Faixa', start: 2, duration: 5, x: 540, y: 1700, width: 640, height: 12 }),
    ])],
    audio: [audioTrack(snd)],
  });
  fs.writeFileSync(path.join(dir, 'project.json'), JSON.stringify(p, null, 2));
  return { dir, p };
}

async function studioState(page: Page, state: (typeof STATES)[number]) {
  if (state === 'recolhido') await page.keyboard.press('Control+Backslash');
  if (state === 'palette') {
    await page.keyboard.press('Control+k');
    await page.getByTestId('command-palette').waitFor();
  }
  if (state === 'keys') {
    await page.getByTestId('shortcuts-button').click();
    await page.getByTestId('shortcuts').waitFor();
  }
  await page.waitForTimeout(700); // the motion of the state settles (columns 160 ms, dialog 200 ms, cascade)
}

const { dir, p } = sampleProject();
const browser = await chromium.launch({ channel: 'chrome' });
try {
  for (const [w, h] of sizes) {
    const suffix = sizesArg ? `-${w}x${h}` : '';
    for (const [tema, scheme] of THEMES) {
      for (const state of STATES) {
        const name = `pele-${state}-${tema}${suffix}`;
        // the mock
        const mock = await browser.newPage({ viewport: { width: w, height: h } });
        const q = new URLSearchParams();
        if (tema === 'escuro') q.set('tema', 'escuro');
        if (state !== 'editor') q.set('estado', state);
        await mock.goto(`${MOCK}${q.size ? `?${q}` : ''}`);
        await mock.waitForTimeout(900);
        await mock.screenshot({ path: path.join(out, `${name}-mock.png`) });
        await mock.close();
        // the Studio
        const page = await browser.newPage({ viewport: { width: w, height: h } });
        const errors: string[] = [];
        page.on('pageerror', (e) => errors.push(e.message));
        await page.emulateMedia({ colorScheme: scheme });
        await page.addInitScript(() => { try { localStorage.removeItem('motionlabs-theme'); localStorage.removeItem('ml.leftFolded'); } catch { /* sem storage */ } });
        await page.goto(`http://127.0.0.1:${port}/`, { timeout: 180_000 });
        await page.getByTestId('preview-canvas').waitFor({ timeout: 180_000 });
        await page.evaluate(([proj, d]) => {
          const ed = (window as unknown as { __editor: { getState: () => { loadProject: (p: unknown, a: string, b: string) => void; setTime: (t: number) => void; selectLayers: (ids: string[]) => void } } }).__editor;
          ed.getState().loadProject(proj, d, d);
          ed.getState().setTime(2.4);
          ed.getState().selectLayers(['titulo']);
        }, [JSON.parse(JSON.stringify(p)), dir] as const);
        await page.getByTestId('layer-bar-titulo').waitFor();
        await page.waitForTimeout(1500); // media, waveform and thumbnails
        await page.locator('body').click({ position: { x: 2, y: 2 } }).catch(() => {});
        await page.evaluate(() => (window as unknown as { __editor: { getState: () => { selectLayers: (ids: string[]) => void } } }).__editor.getState().selectLayers(['titulo']));
        await studioState(page, state);
        await page.screenshot({ path: path.join(out, `${name}-studio.png`) });
        await page.close();
        console.log(`${name}: ${errors.length ? errors.join(' | ') : 'ok'}`);
      }
    }
  }
} finally {
  await browser.close();
}
