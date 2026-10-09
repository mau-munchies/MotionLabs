// QA release v1.1 — entrega f1: chart.bars (rótulos que não se cobrem), testimonial-rich com "R$", countdown-launch
// segurando o fim, applyFinish no SDK, phone-frame com screenComp como o guia descreve. (createProject atômico: v11-f1-create.ts)
// Uso: node bin/motionlabs.mjs run scripts/qa/v11-f1.ts → projects/qa-f1-*.motion
import { project, scene, layer, comp, kf, ease, applyFinish } from '../../src/sdk';
import { writeProject, applyRecipe } from '../../src/node';

const W = 1080, H = 1920;
const out: string[] = [];
const check = (label: string, ok: boolean, detail = '') => out.push(`${ok ? '✓' : '✗'} ${label}${detail ? ` — ${detail}` : ''}`);
const bg = (c = '#0E1116') => layer.rect({ x: W / 2, y: H / 2, width: W, height: H, color: c });

// 1. chart.bars: rótulos embaixo, valores, referência baixa com rótulo, tendência e selo — nada pode se cobrir
{
  const bars = (id: string, y: number, params: Record<string, unknown>) =>
    layer.procedural('chart.bars', { id, x: W / 2, y, width: 900, height: 700, params });
  const p = project({ name: 'qa f1 bars', aspect: '9:16', scenes: [scene('Barras', 4, [bg(),
    bars('a', 520, { values: [40, 72, 55, 90, 64], labels: 'Jan|Fev|Mar|Abr|Mai', showValues: true, baseline: 14, baselineLabel: 'antes da Pauta', trend: true, endLabel: '+6h livres' }),
    bars('b', 1380, { values: [8, 12, 30, 6, 10], labels: 'Seg|Ter|Qua|Qui|Sex', showValues: true, baseline: 9, baselineLabel: 'média do mercado', endLabel: 'recorde', highlight: 2 }),
  ])] });
  writeProject('projects/qa-f1-bars.motion', p);
  check('chart.bars: projeto gravado', true);
}

// 2. testimonial-rich: dinheiro colado ("R$ 2.480") logo antes do trecho marcado
{
  const p = project({ name: 'qa f1 depo', aspect: '9:16', scenes: [scene('Depoimento', 6, [])] });
  applyRecipe(p, 'testimonial-rich', { quote: 'Juntei R$ 2.480 sem nem perceber em três meses.', highlight: 'sem nem perceber' }, { scene: 0 });
  writeProject('projects/qa-f1-depo.motion', p);
  check('testimonial-rich com R$ antes do destaque: aplicada', true);
}

// 3. countdown-launch: from 3 numa cena de 7 s — sem `length`, a instância cobre a cena e a palavra final fica até o fim
{
  const p = project({ name: 'qa f1 countdown', aspect: '9:16', scenes: [scene('Contagem', 7, [bg()])] });
  applyRecipe(p, 'countdown-launch', { from: 3 }, { scene: 0 });
  const inst = p.scenes[0].layers.find((l) => l.type === 'component');
  check('countdown-launch: instância cobre a cena (7 s)', !!inst && Math.abs(inst.duration - 7) < 1e-6, `duração ${inst?.duration}`);
  check('countdown-launch: hold ligado', !!inst && (inst.props as { params: Record<string, unknown> }).params.hold === true);
  writeProject('projects/qa-f1-countdown.motion', p);
}

// 4. applyFinish no SDK (exemplo do SDK.md) — com e sem índice de cena
{
  const mk = () => project({ name: 'qa f1 finish', aspect: '9:16', style: 'tech-ousado', scenes: [scene('Abertura', 3, [layer.text('Abertura', { x: 540, y: 960, size: 120 })]), scene('Oferta', 4, [layer.text('Oferta', { x: 540, y: 960, size: 120 })])] });
  const p = mk();
  const r = applyFinish(p);
  check('applyFinish(p): camadas em todas as cenas', r.length === 2 && r.every((s) => s.layers.length > 0), JSON.stringify(r).slice(0, 160));
  const isTop = p.scenes.every((sc, i) => sc.layers[sc.layers.length - 1]?.name === r[i].layers[0]);
  check('applyFinish: acabamento é a última camada (por cima)', isTop, p.scenes.map((sc) => sc.layers.map((l) => l.name).join(' | ')).join(' / '));
  const q = mk();
  const r2 = applyFinish(q, [1]);
  check('applyFinish(p, [1]): só a 2ª cena', r2.length === 1 && r2[0].scene === 1 && q.scenes[0].layers.length === 1, JSON.stringify(r2).slice(0, 120));
  const before = p.scenes.map((sc) => sc.layers.length);
  applyFinish(p);
  check('applyFinish 2×: não duplica', p.scenes.every((sc, i) => sc.layers.length === before[i]), `camadas por cena: ${before.join(',')} → ${p.scenes.map((sc) => sc.layers.length).join(',')}`);
  writeProject('projects/qa-f1-finish.motion', p);
}

// 5. phone-frame + screenComp, como o guia (procedurais.md): tela 564×1204, comp no tempo da camada
{
  const tela = comp('Tela', { width: 564, height: 1204, duration: 5 }, [
    layer.rect({ x: 282, y: 602, width: 564, height: 1204, color: '#151A26' }),
    layer.text('Hoje', { x: 282, y: 140, size: 72, weight: 800, color: '#FFFFFF' }),
    layer.rect({ x: 282, y: 600, width: 460, height: 120, radius: 24, color: '#3EC5FF', keys: { y: [kf(0, 1300, ease.expoOut), kf(1, 600)] } }),
    layer.rect({ x: 10, y: 10, width: 20, height: 20, color: '#FF2D55' }), // marcador do canto superior esquerdo da tela
  ]);
  const p = project({ name: 'qa f1 phone', aspect: '9:16', comps: [tela], scenes: [scene('Celular', 5, [bg('#2B2F3A'),
    layer.component('phone-frame', { x: W / 2, y: H / 2, params: { screenComp: tela.id } }),
  ])] });
  writeProject('projects/qa-f1-phone.motion', p);
  check('phone-frame + screenComp: gravado', true);
}
console.log(out.join('\n'));
