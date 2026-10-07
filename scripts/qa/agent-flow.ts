// QA: o fluxo do AGENT_GUIDE como um agente novo, pelo SDK: lê o projeto criado com `init` + `assets`, monta 3 cenas
// 9:16 (gancho, produto com a imagem importada, CTA) e grava com writeProject. O resto (catálogo, lint, review, render)
// é feito pela CLI no roteiro. Uso: node bin/motionlabs.mjs run scripts/qa/agent-flow.ts projects/qa-agente.motion
import { project, scene, layer, kf, ease } from '../../src/sdk';
import { readProject, writeProject } from '../../src/node';

const dir = process.argv[2] ?? 'projects/qa-agente.motion';
const base = readProject(dir);
const img = base.assets.find((a) => a.type === 'image');
if (!img) throw new Error('importe uma imagem antes (motionlabs assets)');
const expoOut = ease.expoOut;
const ink = '#14213D', paper = '#F3EBD5', accent = '#E8643A';
const p = project({
  name: 'Agente novo · teste',
  aspect: '9:16',
  background: paper,
  assets: base.assets,
  scenes: [
    scene('Gancho', 2.2, [
      layer.rect({ name: 'Fundo', x: 540, y: 960, width: 1080, height: 1920, color: paper }),
      layer.text('Seu dia\nem ordem.', { id: 'titulo', name: 'Título', x: 540, y: 900, size: 150, weight: 800, color: ink, font: 'Inter' }),
    ]),
    scene('Produto', 2.4, [
      layer.rect({ name: 'Fundo', x: 540, y: 960, width: 1080, height: 1920, color: ink }),
      layer.image(img, { name: 'Produto', x: 540, y: 900, width: 640, height: 400, keys: { scale: [kf(0, 0.85, expoOut), kf(0.6, 1)] } }),
      layer.text('Tudo num lugar só', { name: 'Apoio', x: 540, y: 1300, size: 72, weight: 700, color: paper, start: 0.3 }),
    ]),
    scene('CTA', 2.4, [
      layer.rect({ name: 'Fundo', x: 540, y: 960, width: 1080, height: 1920, color: paper }),
      layer.rect({ name: 'Botão', x: 540, y: 1100, width: 640, height: 150, radius: 75, color: accent, keys: { scaleX: [kf(0.2, 0, expoOut), kf(0.7, 1)] } }),
      layer.text('Baixe grátis', { name: 'CTA', x: 540, y: 1100, size: 64, weight: 800, color: '#ffffff', start: 0.5 }),
      layer.text('Seu App', { name: 'Marca', x: 540, y: 800, size: 120, weight: 800, color: ink }),
    ]),
  ],
});
writeProject(dir, p);
console.log(`gravado: ${p.scenes.length} cenas, ${p.settings.durationSec}s, ${p.scenes.reduce((n, s) => n + s.layers.length, 0)} camadas`);
