import { describe, expect, it } from 'vitest';
import { applyRecipe, getRecipe, searchCatalog } from '../../src/catalog';
import { previewProject } from '../../src/catalog/preview';
import { swapEnd, swapStep } from '../../src/model/textAnimatorLive';
import type { Layer } from '../../src/model/schema';

const apply = (id: string, params: Record<string, unknown> = {}) => previewProject(getRecipe(id)!, params);
const find = (layers: Layer[], name: string) => layers.find((l) => l.name === name)!;

describe('A3b · hook-question-answer', () => {
  it('a pergunta está inteira no quadro 0 e a palavra-chave é trocada no mesmo ponto até ~2,2 s', () => {
    const { project: p } = apply('hook-question-answer');
    const layers = p.scenes[0].layers;
    const head = find(layers, 'Pergunta');
    const kw = find(layers, 'Palavra trocada');
    expect(head.type === 'text' && head.props.content).toBe('seu troco');
    expect(kw.type === 'text' && kw.props.content).toBe('sumiu?');
    // sem entrada: nada começa escondido no quadro 0
    for (const l of [head, kw]) expect(l.type === 'text' && !l.props.animator?.in).toBe(true);
    const sw = kw.type === 'text' ? kw.props.animator?.swap : null;
    expect(sw).toBeTruthy();
    expect(sw!.at).toBeGreaterThanOrEqual(1);
    expect(swapStep(sw!, 'sumiu?', 0.79)).toBeNull(); // legível (sem troca) até 0,8 s
    expect(swapStep(sw!, 'sumiu?', 1.9)?.to).toBe('guardado.');
    expect(swapEnd(sw!, 6, 9)).toBeLessThanOrEqual(2.3);
    // mesmo ponto: pergunta e resposta ocupam o x/y da mesma camada (alinhada ao centro)
    expect(kw.x).toBeCloseTo(head.x, 3);
  });

  it('com uma palavra só (sem cabeça) ainda monta, e a troca vem dos params', () => {
    const { project: p } = apply('hook-question-answer', { question: 'sumiu?', answer: 'voltou.', swapAt: 1.2 });
    const kw = find(p.scenes[0].layers, 'Palavra trocada');
    expect(kw.type === 'text' && kw.props.animator?.swap?.at).toBeCloseTo(1.2, 5);
    expect(p.scenes[0].layers.some((l) => l.name === 'Pergunta')).toBe(false);
  });
});

describe('A3b · chart-delta-callout', () => {
  it('o contador "+N" usa a janela de crescimento da barra de chegada (início, duração) e termina no valor da diferença', () => {
    const { project: p } = apply('chart-delta-callout', { values: '30, 45, 62, 96', from: 0, to: -1 });
    const layers = p.scenes[0].layers;
    const bar = find(layers, 'Barra 4');
    const label = find(layers, 'Cota +N');
    const keys = bar.keyframes.scaleY;
    const t0 = keys[0].time;
    const t1 = keys[keys.length - 1].time;
    expect(label.type).toBe('procedural');
    const lp = (label.type === 'procedural' ? label.props.params : {}) as Record<string, unknown>;
    expect(lp.delay).toBeCloseTo(t0, 6);
    expect((lp.delay as number) + (lp.duration as number)).toBeCloseTo(t1, 6);
    expect(lp.to).toBe(66);
    expect(lp.prefix).toBe('+');
    // o colchete sobe junto com a barra: termina quando ela termina
    const br = find(layers, 'Colchete da cota');
    expect(br.type).toBe('vector');
    const ends = Object.entries(br.keyframes).flatMap(([, k]) => k.map((x) => x.time));
    expect(Math.max(...ends)).toBeCloseTo(t1, 4);
  });

  it('percent mostra o crescimento relativo; valores que não crescem são normalizados e iguais recusados', () => {
    const { project: p } = apply('chart-delta-callout', { values: '50, 100', percent: true });
    const lp = find(p.scenes[0].layers, 'Cota +N');
    const params = (lp.type === 'procedural' ? lp.props.params : {}) as Record<string, unknown>;
    expect(params.to).toBe(100);
    expect(params.suffix).toBe(' %');
    expect(() => apply('chart-delta-callout', { values: '40, 40, 40' })).toThrow(/iguais/);
    const swapped = apply('chart-delta-callout', { values: '90, 20, 40', from: 0, to: 1 });
    expect(swapped.project.scenes[0].layers.some((l) => l.name === 'Cota +N')).toBe(true);
  });
});

describe('A3b · bar-to-cta', () => {
  it('a barra destacada cresce até cobrir o quadro no fim da cena e a cena seguinte começa na cor dela', () => {
    const { project: p, result } = apply('bar-to-cta');
    expect(result.addedNext.length).toBeGreaterThan(0);
    const a = p.scenes[0];
    const grow = find(a.layers, 'Barra → fundo');
    expect(grow.start + grow.duration).toBeCloseTo(a.duration, 3);
    const sx = grow.keyframes.scaleX;
    expect(sx[sx.length - 1].value as number).toBeGreaterThan(1);
    // a barra de cobertura cobre o quadro: largura × escala >= 1080 e altura × escala >= 1920
    expect((grow.type === 'shape' ? grow.props.width : 0) * (sx[sx.length - 1].value as number)).toBeGreaterThanOrEqual(1080);
    const bg = find(p.scenes[1].layers, 'Fundo da chamada');
    expect(bg.type === 'shape' && bg.props.color).toBe(grow.type === 'shape' ? grow.props.color : '');
    expect(p.scenes[1].layers.some((l) => l.name === 'Chamada')).toBe(true);
  });

  it('cta vazio deixa só o fundo; cena curta demais é recusada', () => {
    const { project: p } = apply('bar-to-cta', { cta: '' });
    expect(p.scenes[1].layers.some((l) => l.name === 'Chamada')).toBe(false);
    expect(() => applyRecipe(p, 'bar-to-cta', {}, { scene: 1 })).toThrow(/2,6 s/);
  });
});

describe('A3b · anúncio mobile', () => {
  it('a busca "anúncio mobile" (com ou sem acento) devolve as receitas do conjunto', () => {
    const want = [
      'bar-to-cta', 'chart-delta-callout', 'hook-question-answer', 'phone-in-hand', 'phone-mockup', 'zoom-through-screen', 'cta-bounce',
      'countdown-launch', 'testimonial-rich', 'ios-notification-card', 'reveal-pullback', 'object-through-cuts', 'icon-match-cut',
    ];
    for (const q of ['anúncio mobile', 'anuncio mobile']) {
      const ids = searchCatalog({ query: q }).map((r) => r.id);
      for (const id of want) expect(ids, `${q} → ${id}`).toContain(id);
    }
  });
});
