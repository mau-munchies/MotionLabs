// v1.1 item 7 (dev2): lint for what cost points in the blind revalidation — the hook the briefing asks for, numbers that
// contradict each other, a mouse pointer in a phone video, a last frame still fading.
import { describe, expect, it } from 'vitest';
import { applyRecipe } from '../../src/catalog';
import { critique } from '../../src/node/critic';
import { lintProject, quantitiesIn } from '../../src/node/lint';
import { ease, kf, layer, motion, project, scene, textAnim, type LayerSpec } from '../../src/sdk';

const rule = (p: Parameters<typeof lintProject>[0], r: string) => lintProject(p).filter((i) => i.rule === r);

describe('hook-missing', () => {
  const reel = (phone: LayerSpec, hook?: { mustShow: string[]; by?: number }) =>
    project({ name: 'h', aspect: '9:16', hook, scenes: [scene('Gancho', 4, [layer.text('Seu dinheiro', { x: 540, y: 500, size: 110 }), phone])] });
  const phone = (o: Partial<Parameters<typeof layer.rect>[0]>) => layer.rect({ name: 'Celular na mão', x: 540, y: 1200, width: 500, height: 800, color: '#333333', ...o });

  it('a layer the briefing wants in the hook that only shows at 2.2 s is flagged; at 0.3 s it is not', () => {
    const late = rule(reel(phone({ start: 2.2 }), { mustShow: ['Celular na mão'] }), 'hook-missing');
    expect(late).toHaveLength(1);
    expect(late[0].message).toMatch(/só aparece inteiro em 2\.2\ds — o briefing quer até 1\.5 s/);
    expect(rule(reel(phone({ keys: motion.fadeIn(0, 0.3) }), { mustShow: ['Celular na mão'] }), 'hook-missing')).toHaveLength(0);
    // `by` and ids work too
    const p = reel(phone({ start: 2.2 }), { mustShow: ['Celular na mão'], by: 3 });
    expect(rule(p, 'hook-missing')).toHaveLength(0);
    const id = p.scenes[0].layers[1].id;
    p.settings.hook = { mustShow: [id], by: 1 };
    expect(rule(p, 'hook-missing')).toHaveLength(1);
  });

  it('outside the frame, faint or still typing does not count; an unknown name is flagged; no hook = no rule', () => {
    expect(rule(reel(phone({ x: 2000 }), { mustShow: ['Celular na mão'] }), 'hook-missing')[0].message).toMatch(/nunca fica visível/);
    expect(rule(reel(phone({ opacity: 0.4 }), { mustShow: ['Celular na mão'] }), 'hook-missing')).toHaveLength(1);
    const typed = project({
      name: 't', aspect: '9:16', hook: { mustShow: ['Título'] },
      scenes: [scene('A', 4, [layer.text('uma frase bem comprida demais', { name: 'Título', x: 540, y: 900, size: 60, animate: textAnim.typewriter({ cps: 8 }) })])],
    });
    expect(rule(typed, 'hook-missing')).toHaveLength(1);
    expect(rule(reel(phone({}), { mustShow: ['Mão'] }), 'hook-missing')[0].message).toMatch(/nenhuma camada tem esse nome/);
    expect(rule(reel(phone({ start: 3 })), 'hook-missing')).toHaveLength(0);
  });
});

describe('number-mismatch', () => {
  const two = (a: string, b: string, aspect: '9:16' | '16:9' = '9:16') =>
    project({ name: 'n', aspect, scenes: [scene('A', 3, [layer.text(a, { x: 540, y: 900, size: 90 })]), scene('B', 3, [layer.text(b, { x: 540, y: 900, size: 90 })])] });

  it('reads money and percent amounts with their label', () => {
    expect(quantitiesIn('Saldo R$ 2.480')).toMatchObject([{ unit: 'R$', value: 2480, keyword: 'saldo' }]);
    expect(quantitiesIn('de R$ 1.280,50 por mês')[0].value).toBeCloseTo(1280.5);
    expect(quantitiesIn('US$ 2,5 mi em vendas')[0]).toMatchObject({ unit: '$', value: 2.5e6, keyword: 'vendas' });
    expect(quantitiesIn('economia de 35%')).toMatchObject([{ unit: '%', value: 35, keyword: 'economia' }]);
    expect(quantitiesIn('3 passos em 2026')).toEqual([]); // plain numbers are not amounts
  });

  it('the revalidation case: R$ 2.480 in the balance × R$ 4.820 in the chart (same digits swapped), and the same label', () => {
    expect(rule(two('Saldo R$ 2.480', '+R$ 4.820 em 30 dias'), 'number-mismatch')[0].message).toMatch(/os mesmos dígitos em outra ordem/);
    expect(rule(two('Saldo: R$ 2.480', 'Seu saldo R$ 3.100'), 'number-mismatch')[0].message).toMatch(/rotulados "saldo"/);
    expect(rule(two('Economia de 30%', 'economia de 45%'), 'number-mismatch')).toHaveLength(1);
  });

  it('conservative: different labels, the same value, the same scene or different units are fine', () => {
    expect(rule(two('Básico R$ 49', 'Pro R$ 99'), 'number-mismatch')).toHaveLength(0);
    expect(rule(two('Saldo R$ 2.480', 'Saldo R$ 2.480,00'), 'number-mismatch')).toHaveLength(0);
    expect(rule(two('30% mais rápido', 'economize 40%'), 'number-mismatch')).toHaveLength(0);
    expect(rule(two('Saldo R$ 2.480', 'Saldo US$ 4.820'), 'number-mismatch')).toHaveLength(0);
    const same = project({ name: 's', scenes: [scene('A', 3, [layer.text('de R$ 49', { y: 300 }), layer.text('por R$ 94', { y: 700 })])] });
    expect(rule(same, 'number-mismatch')).toHaveLength(0);
  });

  it('counters count: prefix + final value + suffix', () => {
    const p = project({
      name: 'c', aspect: '9:16',
      scenes: [
        scene('Saldo', 3, [layer.text('Saldo R$ 2.480', { x: 540, y: 900, size: 90 })]),
        scene('Gráfico', 3, [layer.procedural('chart.counter', { x: 540, y: 900, width: 900, height: 300, params: { to: 4820, prefix: 'R$ ' } })]),
      ],
    });
    const hit = rule(p, 'number-mismatch');
    expect(hit).toHaveLength(1);
    expect(hit[0].message).toMatch(/"R\$ 4\.820" \(cena 2/); // drawn as the counter draws it
  });
});

describe('cursor-on-phone', () => {
  const cur = (style: 'arrow' | 'touch') => layer.cursor({ points: [{ time: 0, x: 300, y: 900 }, { time: 1, x: 540, y: 1000 }], clicks: [1], style });
  it('a mouse arrow in 9:16 is flagged; a touch or a 16:9 frame is not', () => {
    const p = (aspect: '9:16' | '16:9' | '4:5', style: 'arrow' | 'touch') => project({ name: 'c', aspect, scenes: [scene('A', 3, [cur(style)])] });
    expect(rule(p('9:16', 'arrow'), 'cursor-on-phone')[0].fix).toMatch(/"touch"/);
    expect(rule(p('4:5', 'arrow'), 'cursor-on-phone')).toHaveLength(1);
    expect(rule(p('9:16', 'touch'), 'cursor-on-phone')).toHaveLength(0);
    expect(rule(p('16:9', 'arrow'), 'cursor-on-phone')).toHaveLength(0);
  });

  it('inside a component: the cta button clicked with an arrow pointer', () => {
    const reel = () => project({ name: 'r', aspect: '9:16', scenes: [scene('A', 4, [] as LayerSpec[])] });
    const arrow = reel();
    applyRecipe(arrow, 'cta-button-click', { pointer: 'arrow' });
    expect(rule(arrow, 'cursor-on-phone')[0].fix).toMatch(/params\.pointer = "touch"/);
    const auto = reel();
    applyRecipe(auto, 'cta-button-click', {}); // auto → touch in tall frames
    expect(rule(auto, 'cursor-on-phone')).toHaveLength(0);
  });
});

describe('final-frame-fade', () => {
  const end = (l: LayerSpec) => project({ name: 'f', aspect: '9:16', scenes: [scene('Fim', 3, [layer.text('Baixe agora', { x: 540, y: 600, size: 110 }), l])] });
  it('a title or logo still fading on the last frame is flagged; one that left before the end is not', () => {
    const fading = rule(end(layer.text('Sua Marca', { x: 540, y: 1000, size: 120, keys: motion.fadeOut(2.5, 0.8, ease.linear) })), 'final-frame-fade');
    expect(fading).toHaveLength(1);
    expect(fading[0].message).toMatch(/"Sua Marca" está com opacidade 0\.\d\d \(esmaecendo\)/);
    expect(rule(end(layer.text('Sua Marca', { x: 540, y: 1000, size: 120, keys: motion.fadeOut(1.5, 0.4) })), 'final-frame-fade')).toHaveLength(0);
    expect(rule(end(layer.text('Sua Marca', { x: 540, y: 1000, size: 120 })), 'final-frame-fade')).toHaveLength(0);
    // a backdrop or a tiny caption fading is not the main piece
    expect(rule(end(layer.text('© 2026', { x: 540, y: 1800, size: 24, keys: motion.fadeOut(2.5, 0.8, ease.linear) })), 'final-frame-fade')).toHaveLength(0);
    expect(rule(end(layer.rect({ x: 540, y: 960, width: 1080, height: 1920, color: '#222222', keys: { opacity: [kf(2.5, 1), kf(3.2, 0)] } })), 'final-frame-fade')).toHaveLength(0);
  });

  it('review: a line dimmed on purpose and holding is not a fade; neither is a piece under the cover that closes the clip', () => {
    // kinetic type: the first line dims to 0.4 when the next one lands, and stays there
    const dim = layer.text('Primeira linha', { x: 540, y: 1000, size: 110, keys: { opacity: [kf(0, 1), kf(1.2, 1, ease.expoOut), kf(1.6, 0.4)] } });
    expect(rule(end(dim), 'final-frame-fade')).toHaveLength(0);
    // the cofrinho clip: the card exits under a circle cover growing over the whole frame (the next clip comes after)
    const fading = layer.text('Sua Marca', { x: 540, y: 1000, size: 120, keys: motion.fadeOut(2.5, 0.8, ease.linear) });
    const cover = layer.ellipse({ name: 'Transição · círculo', x: 540, y: 960, width: 2400, height: 2400, color: '#FF5C8A', start: 2.55, duration: 0.45, keys: { scale: [kf(0, 0, ease.expoIn), kf(0.4, 1)] } });
    const p = project({ name: 'f', aspect: '9:16', scenes: [scene('Fim', 3, [layer.text('Baixe agora', { x: 540, y: 600, size: 110 }), fading, cover])] });
    expect(rule(p, 'final-frame-fade')).toHaveLength(0);
  });

  it('letters leaving on the last frame (animator.out) are flagged', () => {
    const out = rule(end(layer.text('Sua Marca', { x: 540, y: 1000, size: 120, animate: textAnim.rise({ out: textAnim.exitUp({ delay: 0 }) }) })), 'final-frame-fade');
    expect(out[0].message).toMatch(/letras saindo/);
  });

  it('a component exiting on its own at the end; exit: false keeps it whole', () => {
    const reel = (params: Record<string, unknown>) => {
      const p = project({ name: 'r', aspect: '9:16', scenes: [scene('Chamada', 4.4, [] as LayerSpec[])] });
      applyRecipe(p, 'cta-button-click', { length: 4.4, ...params });
      return p;
    };
    const leaving = rule(reel({}), 'final-frame-fade');
    expect(leaving).toHaveLength(1);
    expect(leaving[0].fix).toMatch(/params\.exit = false/);
    expect(rule(reel({ exit: false }), 'final-frame-fade')).toHaveLength(0);
  });

  it('the critic counts it against the CTA (strong)', () => {
    const p = end(layer.text('Sua Marca', { x: 540, y: 1000, size: 120, keys: motion.fadeOut(2.5, 0.8, ease.linear) }));
    const cta = critique(p, lintProject(p)).criteria.find((c) => c.id === 'cta')!;
    expect(cta.signals.some((s) => s.strong && /último quadro/.test(s.message))).toBe(true);
  });
});
