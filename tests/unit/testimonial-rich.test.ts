// testimonial-rich ("Depoimento rico"): layout pieces and a clean lint in every format and length.
import { describe, expect, it } from 'vitest';
import { applyRecipe } from '../../src/catalog';
import type { Layer } from '../../src/model/schema';
import { lintProject } from '../../src/node/lint';
import { validateProject } from '../../src/node/io';
import { project, scene } from '../../src/sdk';
import { textSize } from '../../src/catalog/helpers';

const make = (params: Record<string, unknown> = {}, aspect: '9:16' | '1:1' | '16:9' = '9:16', d = 6) => {
  const p = project({ name: 't', aspect, scenes: [scene('Depoimento', d, [])] });
  applyRecipe(p, 'testimonial-rich', params, { scene: 0 });
  return p;
};
const named = (p: ReturnType<typeof make>, prefix: string) => p.scenes[0].layers.filter((l) => l.name.startsWith(prefix));
const content = (l: Layer) => (l.type === 'text' ? l.props.content : '');

describe('testimonial-rich', () => {
  for (const aspect of ['9:16', '1:1', '16:9'] as const)
    for (const d of [4, 6, 9])
      it(`${aspect} · ${d} s: valid, lint without warnings (pacing and empty frames included)`, () => {
        const v = validateProject(JSON.parse(JSON.stringify(make({}, aspect, d))));
        expect(v.ok ? [] : v.issues).toEqual([]);
        if (v.ok) expect(lintProject(v.project, { rules: { 'film-silent': false } }).filter((i) => i.severity === 'warn').map((i) => `${i.rule}: ${i.message}`)).toEqual([]);
      });

  it('marker bands sit behind the phrase, one per line it spans, each after its words and after the previous band', () => {
    const p = make({ quote: 'Economizei tempo e ainda guardei dinheiro todo mês', highlight: 'guardei dinheiro todo mês' });
    const layers = p.scenes[0].layers;
    const bands = named(p, 'Marca-texto');
    expect(bands.length).toBeGreaterThan(0);
    let last = 0;
    for (const band of bands) {
      const li = Number(band.name.split(' ').pop());
      const line = layers.find((l) => l.name === `Frase ${li}`)!;
      expect(layers.indexOf(band)).toBeLessThan(layers.indexOf(line)); // behind its line
      expect(content(line)).toMatch(/guardei|dinheiro|todo|mês/);
      const t = band.keyframes.scaleX[0].time;
      expect(t).toBeGreaterThanOrEqual(last - 1e-9); // one stroke, line after line
      last = band.keyframes.scaleX[1].time;
    }
    expect(named(p, 'Frase').map(content).join(' ')).toBe('Economizei tempo e ainda guardei dinheiro todo mês');
  });

  it('9:16: big type (quote ≥ 96 px) and a card filling a good part of the frame, centered', () => {
    const p = make();
    const q = named(p, 'Frase')[0] as Extract<Layer, { type: 'text' }>;
    expect(q.props.fontSize).toBeGreaterThanOrEqual(96);
    const card = named(p, 'Card')[0] as Extract<Layer, { type: 'shape' }>;
    expect(card.props.height / 1920).toBeGreaterThan(0.5);
    expect(card.props.width / 1080).toBeCloseTo(0.88, 2);
    expect(card.y).toBe(960);
  });

  it('a currency or a number stays with the next word ("R$ 4 mil" never breaks)', () => {
    const lines = named(make(), 'Frase').map(content);
    expect(lines.some((l) => /R\$\u00a04\u00a0mil/.test(l))).toBe(true);
  });

  it('the smallest run of words: a phrase at the end does not swallow the quote', () => {
    const p = make({ quote: 'Guardei R$ 4 mil pra viagem sem nem perceber.', highlight: 'sem nem' });
    // only the lines with "sem"/"nem" get a band; the start of the quote does not
    const bands = named(p, 'Marca-texto');
    expect(bands.length).toBeGreaterThan(0);
    for (const band of bands) {
      const line = p.scenes[0].layers.find((l) => l.name === 'Frase ' + band.name.split(' ').pop())!;
      expect(content(line)).toMatch(/sem|nem/);
    }
    expect(named(p, 'Frase').length).toBeGreaterThan(1);
  });

  it('a phrase right after money glued to it marks its own words, not "R$ 2.480 sem / nem" (agent report v1.1)', () => {
    for (const aspect of ['9:16', '1:1', '16:9'] as const) {
      const p = make({ quote: 'Economizei R$ 2.480 sem nem perceber.', highlight: 'sem nem perceber' }, aspect);
      const layers = p.scenes[0].layers;
      const bands = named(p, 'Marca-texto') as Extract<Layer, { type: 'shape' }>[];
      expect(bands.length).toBeGreaterThan(0);
      const covered: string[] = [];
      for (const band of bands) {
        const line = layers.find((l) => l.name === 'Frase ' + band.name.split(' ').pop()) as Extract<Layer, { type: 'text' }>;
        const text = line.props.content;
        const size = line.props.fontSize;
        const w = (s: string) => textSize(s.replace(/ /g, ' '), size, 1, undefined, { family: line.props.fontFamily, weight: line.props.fontWeight }).width;
        // the word boundaries of the line (spaces and no-break spaces) and where they fall in px
        const cuts = [0, ...[...text.matchAll(/[  ]/g)].flatMap((m) => [m.index!, m.index! + 1]), text.length];
        const near = (px: number) => cuts.reduce((b, c) => (Math.abs(w(text.slice(0, c)) - px) < Math.abs(w(text.slice(0, b)) - px) ? c : b));
        const from = near(band.x - line.x + size * 0.12);
        const to = near(band.x - line.x + band.props.width - size * 0.12);
        covered.push(text.slice(from, to).trim());
      }
      expect(covered.join(' ').replace(/ /g, ' '), aspect).toBe('sem nem perceber.');
    }
  });

  it('rating sets the stars; no highlight → no band; no counter → no counter; no avatar → the initial', () => {
    const p = make({ rating: 3, highlight: '', counter: '', author: 'ana Souza' });
    expect(named(p, 'Estrela')).toHaveLength(3);
    expect(named(p, 'Marca-texto')).toHaveLength(0);
    expect(named(p, 'Contador')).toHaveLength(0);
    expect(content(named(p, 'Avatar · inicial')[0])).toBe('A');
  });

  it('the counter counts the number in the text (pt-BR digits) and keeps the words around it', () => {
    const c = named(make({ counter: '+5.111 na lista de espera' }), 'Contador')[0] as Extract<Layer, { type: 'procedural' }>;
    expect(c.props.fn).toBe('chart.counter');
    expect(c.props.params).toMatchObject({ to: 5111, prefix: '+', suffix: ' na lista de espera', separator: '.' });
    // R-31: it fades in before it counts — it must start from a plausible number, never "+0 na lista de espera"
    const from = (c.props.params as { from: number }).from;
    expect(from).toBe(3578);
    expect(Number.isInteger(from)).toBe(true);
    const dec = named(make({ counter: '4,8 de nota média' }), 'Contador')[0] as Extract<Layer, { type: 'procedural' }>;
    expect(dec.props.params).toMatchObject({ from: 3.4, to: 4.8, decimals: 1 });
    const one = named(make({ counter: '+1 inscrito' }), 'Contador')[0] as Extract<Layer, { type: 'procedural' }>;
    expect(one.props.params).toMatchObject({ from: 1, to: 1 });
    const plain = named(make({ counter: 'lista de espera aberta' }), 'Contador')[0];
    expect(content(plain)).toBe('lista de espera aberta');
  });

  const LONG = 'Comecei a usar o app no beta sem muita expectativa e em três meses guardei dinheiro para a viagem que eu adiava há anos, sem cortar nada do meu dia a dia e sem planilha nenhuma.';

  it('P2-30: a long quote is refused in a short scene with the time it needs; in a long scene it fits, read before the end', () => {
    expect(() => make({ quote: LONG, highlight: 'sem planilha nenhuma' }, '9:16', 6)).toThrow(/frase longa demais para um depoimento de 6\.0 s.*pede ~\d+ s/);
    const p = make({ quote: LONG, highlight: 'sem planilha nenhuma' }, '9:16', 16);
    const v = validateProject(JSON.parse(JSON.stringify(p)));
    expect(v.ok ? lintProject(v.project, { rules: { 'film-silent': false } }).filter((i) => i.severity === 'warn') : ['inválido']).toEqual([]);
    // the whole block fits the frame: author, role and counter are inside the card
    const card = named(p, 'Card')[0] as Extract<Layer, { type: 'shape' }>;
    expect(card.y + card.props.height / 2).toBeLessThanOrEqual(1920);
    for (const name of ['Cargo', 'Contador']) expect(named(p, name)[0].y).toBeLessThan(card.props.height / 2);
    // the last line is in with the reading time (0.4 s + 0.05 s per character) left before the end
    const lines = named(p, 'Frase') as Extract<Layer, { type: 'text' }>[];
    const lastStart = lines[lines.length - 1].keyframes.opacity[1].time;
    expect(16 - lastStart).toBeGreaterThanOrEqual(0.4 + 0.05 * LONG.replace(/\s+/g, '').length);
    expect(() => make({ quote: LONG + ' ' + LONG, highlight: '' })).toThrow(/220 caracteres/);
  });

  it('P3-66/67/68: readable refusals in Portuguese; no counter → the stars keep a margin from the card edge', () => {
    expect(() => make({ highlight: 'não existe' })).toThrow(/não está na frase/);
    expect(() => make({ avatar: 'as_nada' })).toThrow(/avatar: não há asset "as_nada"/);
    expect(() => make({ rating: 0 })).toThrow(/estrelas: no mínimo 1/);
    expect(() => make({ rating: 6 })).toThrow(/estrelas: no máximo 5/);
    expect(() => make({ rating: 2.5 })).toThrow(/número inteiro/);
    const p = make({ counter: '' });
    const card = named(p, 'Card')[0] as Extract<Layer, { type: 'shape' }>;
    const last = named(p, 'Estrela').pop()!;
    const star = (last as Extract<Layer, { type: 'vector' }>).props.items[0] as { outerRadius: number };
    expect(last.x + star.outerRadius).toBeLessThan(card.props.width / 2 - 20);
  });

  it('16:9: two columns — stars and quote on the left, author and counter on the right, a vertical divider', () => {
    const p = make({}, '16:9');
    expect(named(p, 'Divisória')).toHaveLength(1);
    const divider = named(p, 'Divisória')[0];
    for (const name of ['Frase 1', 'Estrela 1']) expect(named(p, name)[0].x).toBeLessThan(divider.x);
    for (const name of ['Avatar', 'Autor', 'Contador']) expect(named(p, name)[0].x).toBeGreaterThan(divider.x);
  });

  // P2-31: a short quote grew the author line with it — the avatar left the frame on the left, the role was cut on the right
  it('P2-31: quotes of 1, 5, 12, 32 and 200 characters (and a long author/role): every piece inside the card, the card inside the frame', () => {
    const quotes = ['A', 'Amei.', 'Muito bom!!!', 'Mudou a forma como eu trabalho!!',
      'Eu tinha dúvida no começo, mas em duas semanas o app já organizava todas as minhas contas, me avisava antes de cada vencimento e ainda me ajudou a guardar dinheiro para a viagem do fim do ano todinho.'];
    expect(quotes.map((q) => q.length)).toEqual([1, 5, 12, 32, 200]);
    for (const aspect of ['9:16', '1:1', '16:9'] as const)
      for (const quote of quotes)
        for (const who of [{}, { author: 'Maria Aparecida dos Santos Albuquerque', role: 'gerente de operações logísticas da região sul · Porto Alegre' }]) {
          const label = `${aspect} · ${quote.length} chars · ${'author' in who ? 'long author' : 'default author'}`;
          const p = make({ quote, highlight: '', ...who }, aspect, 14);
          const { width: W, height: H } = p.settings;
          const layers = p.scenes[0].layers;
          const card = layers.find((l) => l.name === 'Card')!;
          const cw = (card as Extract<Layer, { type: 'shape' }>).props.width;
          const ch = (card as Extract<Layer, { type: 'shape' }>).props.height;
          // the card's slow push ends at 1.03: still inside the frame
          expect(card.x - (cw * 1.03) / 2, label).toBeGreaterThanOrEqual(0);
          expect(card.x + (cw * 1.03) / 2, label).toBeLessThanOrEqual(W);
          expect(card.y - (ch * 1.03) / 2, label).toBeGreaterThanOrEqual(0);
          expect(card.y + (ch * 1.03) / 2, label).toBeLessThanOrEqual(H);
          for (const l of layers) {
            if (l.parent !== card.id) continue;
            let w = 0;
            let h = 0;
            if (l.type === 'text') {
              if (l.name === 'Aspas') continue; // the big quote mark is a glyph with side bearings, placed at the padding
              const m = textSize(l.props.content, l.props.fontSize, l.props.lineHeight, undefined, { family: l.props.fontFamily, weight: l.props.fontWeight });
              w = m.width + Math.abs(l.props.letterSpacing ?? 0) * l.props.content.length;
              h = m.height;
            } else if (l.type === 'shape') {
              w = l.props.width;
              h = l.props.height;
            } else continue;
            const ax = l.anchorX ?? 0.5;
            const left = l.x - w * ax;
            const right = l.x + w * (1 - ax);
            expect(left, `${label} · ${l.name} left`).toBeGreaterThanOrEqual(-cw / 2 - 0.5);
            expect(right, `${label} · ${l.name} right`).toBeLessThanOrEqual(cw / 2 + 0.5);
            expect(l.y - h / 2, `${label} · ${l.name} top`).toBeGreaterThanOrEqual(-ch / 2 - 0.5);
            expect(l.y + h / 2, `${label} · ${l.name} bottom`).toBeLessThanOrEqual(ch / 2 + 0.5);
          }
          // a short quote grows the quote, not the author
          const avatar = layers.find((l) => l.name === 'Avatar') as Extract<Layer, { type: 'shape' }>;
          expect(avatar.props.width, label).toBeLessThanOrEqual(Math.min(W, H) * 0.085 * 1.5 + 1);
        }
  });
});

describe('testimonial-rich assembled (QA blind round 2 / round 3: the card opened empty right after a cover)', () => {
  const W = 1080;
  const H = 1920;
  // what is visible on the first frame: opacity at 0 (keys or rest) and a text with no entrance animator
  const shownAt0 = (l: Layer) => {
    const op = l.keyframes.opacity?.[0];
    const opaque = op ? !(op.time <= 1e-6 && Number(op.value) < 0.5) && op.time <= 1e-6 : true;
    const sc = l.keyframes.scale?.[0];
    const sized = sc ? Number(sc.value) > 0.5 : true;
    const anim = l.type === 'text' && !!l.props.animator;
    return opaque && sized && !anim;
  };
  const withCover = async (assembled?: boolean, at = 0) => {
    const { transitions, layer } = await import('../../src/sdk');
    const p = project({ name: 't', aspect: '9:16', scenes: [
      scene('A', 3, [layer.rect({ x: W / 2, y: H / 2, width: W, height: H, color: '#222222' }), transitions.circle({ color: '#FFF4EA', width: W, height: H })]),
      scene('Depoimento', 6, [transitions.circleOpen({ color: '#FFF4EA', width: W, height: H })]),
    ] });
    applyRecipe(p, 'testimonial-rich', assembled === undefined ? {} : { assembled }, { scene: 1, at });
    return p.scenes[1].layers;
  };

  it('after a cover (auto): card, stars, quote and author are on screen on the first frame; the marker and counter still play', async () => {
    const ls = await withCover();
    for (const name of ['Card', 'Aspas', 'Estrela 1', 'Estrela 5', 'Frase 1', 'Avatar', 'Autor', 'Cargo', 'Contador'])
      expect(shownAt0(ls.find((l) => l.name === name)!), name).toBe(true);
    const band = ls.find((l) => l.name.startsWith('Marca-texto'))!;
    expect(band.keyframes.scaleX[0].time).toBeGreaterThan(0.1);
    const counter = ls.find((l) => l.name === 'Contador')!;
    expect(counter.type === 'procedural' && (counter.props.params as { delay: number }).delay).toBeCloseTo(0.2, 6);
    // and the cover stays on top
    expect(ls.at(-1)!.name).toBe('Transição · círculo abre');
  });

  it('no cover, or placed later in the scene: built as before (words in one by one); assembled overrides both ways', async () => {
    const quote = (ls: Layer[]) => ls.find((l) => l.name === 'Frase 1')!;
    expect(quote(make().scenes[0].layers).type === 'text' && !!(quote(make().scenes[0].layers) as Extract<Layer, { type: 'text' }>).props.animator).toBe(true);
    expect(shownAt0(quote(await withCover(undefined, 0.5)))).toBe(false);
    expect(shownAt0(quote(await withCover(false)))).toBe(false);
    expect(shownAt0(quote(make({ assembled: true }).scenes[0].layers))).toBe(true);
  });

  it('assembled lints clean in every format and keeps the reading-time refusal', () => {
    for (const aspect of ['9:16', '1:1', '16:9'] as const) {
      const v = validateProject(JSON.parse(JSON.stringify(make({ assembled: true }, aspect, 5))));
      expect(v.ok ? [] : v.issues).toEqual([]);
      if (v.ok) expect(lintProject(v.project, { rules: { 'film-silent': false } }).filter((i) => i.severity === 'warn').map((i) => `${i.rule}: ${i.message}`)).toEqual([]);
    }
    expect(() => make({ assembled: true, highlight: '', quote: 'Uma frase bem longa que precisa de muito tempo para ser lida inteira por quem assiste ao vídeo no celular' }, '9:16', 2)).toThrow(/frase longa demais/);
  });
});
