/**
 * A short project that shows a style as an agent would get it: four scenes (hook, metric, testimonial, CTA, ~15 s)
 * made with the catalog recipes and the style helpers, the style's transitions between them and its finish on top.
 * Used by `motionlabs styles <id> --stills`, the MCP and the docs.
 */
import { applyRecipe } from '../catalog';
import type { Project } from '../model/schema';
import { ease, kf, layer, project, scene, style as kitOf } from '../sdk';
import { getStyle, STYLE_IDS, type StyleId } from './index';

export function styleDemo(id: StyleId | string, aspect: '9:16' | '1:1' | '16:9' = '9:16'): Project {
  const s = getStyle(id);
  if (!s) throw new Error(`estilo inexistente: ${id} (existem: ${STYLE_IDS.join(', ')})`);
  const kit = kitOf(s.id);
  const p = project({
    name: `Estilo · ${s.name}`, aspect, style: s.id,
    scenes: [scene('Gancho', 3.4, []), scene('Resultado', 4, []), scene('Depoimento', 4.2, []), scene('Chamada', 3.6, [])],
  });
  const { width: W, height: H } = p.settings;
  const u = Math.min(W, H);
  const tall = H > W;

  // 1 · hook (a whole scene in the signature color when the style says so)
  applyRecipe(p, 'hook-kinetic', { line1: 'Chegou o', line2: 'jeito novo', line3: 'de criar vídeos' }, { scene: 0 });
  applyRecipe(p, kit.transition(0), {}, { scene: 0 });

  // 2 · metric: a label, a title and the chart with a reference, in the style's chart params
  const chartW = W * (tall ? 0.86 : 0.7);
  const chartH = H * (tall ? 0.42 : 0.5);
  p.scenes[1].layers.push(
    ...scene('·', 4, [
      layer.rect({ name: 'Fundo', x: W / 2, y: H / 2, width: W, height: H, color: s.palette.background }),
      kit.label('Resultado médio · beta', { name: 'Rótulo', x: W / 2, y: H * (tall ? 0.2 : 0.12), size: Math.round(u * 0.056) }),
      kit.title('Horas livres', { name: 'Título', x: W / 2, y: H * (tall ? 0.27 : 0.22), size: Math.round(u * (tall ? 0.1 : 0.09)) }),
      layer.procedural('chart.bars', {
        name: 'Gráfico', x: W / 2, y: H * (tall ? 0.6 : 0.6), width: chartW, height: chartH,
        params: { values: [2, 3, 5, 8], labels: 'Jan|Fev|Mar|Abr', showValues: true, suffix: 'h', highlight: 3, baseline: 4, baselineLabel: 'antes', endLabel: '+6h livres', delay: 0.4, ...s.chart },
        // a slow push keeps the chart alive once it has drawn
        keys: { scale: [kf(1.6, 1, ease.inOut), kf(4, 1.04)] },
      }),
    ]).layers,
  );
  applyRecipe(p, kit.transition(1), {}, { scene: 1 });

  // 3 · testimonial
  applyRecipe(p, 'testimonial-rich', { quote: 'Ganhei horas livres toda semana.', highlight: 'horas livres', counter: '+5.111 na lista de espera' }, { scene: 2 });
  applyRecipe(p, kit.transition(2), {}, { scene: 2 });

  // 4 · call to action
  applyRecipe(p, 'cta-final', { brand: 'Sua Marca', tagline: 'feito para o seu dia', cta: String(s.cta.label ?? 'Comece agora'), url: 'suamarca.com' }, { scene: 3 });
  // one of the style's recurring details on the closing scene: a marquee band or a sticker
  const P = s.palette;
  const onCta = s.fullScene.includes('cta');
  if (s.details.some((d) => d.includes('marquee')))
    applyRecipe(p, 'ticker-band', { text: 'SUA MARCA · NOVO', band: onCta ? P.onSignature : P.signature, text2: onCta ? P.signature : P.onSignature, accent: P.accent }, { scene: 3 });
  else if (s.details.some((d) => d.includes('sticker')))
    applyRecipe(p, 'sticker-badge-spin', { text: 'novo!', subtext: '', color: onCta ? P.accent : P.signature, text2: P.ink, length: 2.4 }, { scene: 3 });

  // finish on top of every scene
  for (const sc of p.scenes) sc.layers.push(...scene('·', sc.duration, kit.finish({ width: W, height: H })).layers);
  return p;
}
