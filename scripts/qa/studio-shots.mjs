// QA visual do Studio (fase 1): capturas do editor em claro e escuro, a 1440 e 1100 px — vazio, com um projeto
// carregado e uma camada selecionada, e com o modal de exportar aberto. Rode antes e depois de cada etapa e compare.
//   node scripts/qa/studio-shots.mjs <pasta-de-saída> <rótulo> [projeto.motion] [url]
// Precisa do Studio rodando (motionlabs studio; padrão http://localhost:5194).
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';

const [out = 'exports/studio-shots', tag = 'agora', dir = 'projects/model-demo.motion', url = 'http://localhost:5194/'] = process.argv.slice(2);
fs.mkdirSync(out, { recursive: true });
const projectDir = path.resolve(dir);
const project = JSON.parse(fs.readFileSync(path.join(projectDir, 'project.json'), 'utf8'));
const b = await chromium.launch({ channel: 'chrome' });
try {
  for (const w of [1440, 1100])
    for (const theme of ['light', 'dark']) {
      const p = await b.newPage({ viewport: { width: w, height: 900 } });
      const errs = [];
      p.on('pageerror', (e) => errs.push(e.message));
      await p.addInitScript((t) => localStorage.setItem('motionlabs-theme', t), theme);
      await p.goto(url, { waitUntil: 'domcontentloaded', timeout: 120_000 });
      await p.getByTestId('preview-canvas').waitFor({ timeout: 120_000 });
      await p.waitForTimeout(1500);
      if (w === 1440) {
        await p.screenshot({ path: `${out}/${tag}-vazio-${theme}.png` });
        await p.getByTestId('export').click();
        await p.waitForTimeout(600);
        await p.screenshot({ path: `${out}/${tag}-modal-${theme}.png` });
        await p.keyboard.press('Escape');
      }
      await p.evaluate(({ project, dir }) => {
        const ed = window.__editor;
        ed.getState().loadProject(project, dir, dir);
        const s = ed.getState();
        s.setTime(Math.min(2.6, s.project.scenes[0].duration / 2));
        // the first model layer, else the first layer
        const layers = s.project.scenes[0].layers;
        const pick = layers.find((l) => l.type === 'model') ?? layers[0];
        if (pick) s.selectLayers([pick.id]);
      }, { project, dir: projectDir });
      await p.waitForTimeout(3000);
      await p.screenshot({ path: `${out}/${tag}-projeto-${theme}-${w}.png` });
      console.log(`${w} ${theme}: ${errs.length ? errs.join(' | ') : 'sem erros'}`);
      await p.close();
    }
} finally {
  await b.close();
}
