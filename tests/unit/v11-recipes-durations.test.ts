// The 7 v1.1 recipes in 9:16 with their default params, in scenes shorter and longer than their preview: the full lint
// (static-ending, small-product, text-effect-long, final-hold, reading-time…) gives no warning. `pacing` is judged on
// the whole video (a 6 s scene of one card asks for something else in it), as in catalog.test.
import { describe, expect, it } from 'vitest';
import { applyRecipe, getRecipe } from '../../src/catalog';
import { lintProject } from '../../src/node/lint';
import { valueAt } from '../../src/model/interpolate';
import { project, scene } from '../../src/sdk';

const IDS = ['ui-panel-3d', 'card-flip-3d', 'depth-stack', 'title-sheen', 'cta-bounce', 'word-swap', 'prompt-typing'];
const make = (id: string, d: number) => {
  const p = project({ name: id, aspect: '9:16', scenes: [scene('Cena', d, [])] });
  const r = applyRecipe(p, id, {}, { scene: 0 });
  return { p, r };
};

describe('v1.1 recipes · 9:16 · default params at other scene lengths', () => {
  for (const id of IDS)
    for (const d of [getRecipe(id)!.preview?.duration ?? 2.6, 3, 4, 6]) {
      if (id === 'prompt-typing' && d === 3) continue; // refused (below)
      it(`${id} · ${d} s: no warning`, () => {
        const { p } = make(id, d);
        expect(lintProject(p, { rules: { 'film-silent': false } }).filter((i) => i.severity === 'warn' && i.rule !== 'pacing').map((i) => `${i.rule}: ${i.message}`)).toEqual([]);
      });
    }

  it('a scene too short says what fits: word-swap and depth-stack drop items (with a note), prompt-typing types faster or refuses', () => {
    expect(make('word-swap', 3).r.notes.join(' ')).toMatch(/em 3\.0 s cabem 2 palavras \(publica ficou de fora\)/);
    expect(make('depth-stack', 3).r.notes.join(' ')).toMatch(/em 3\.0 s cabem 3 cards \(Grátis ficou de fora\)/);
    expect(make('prompt-typing', 4).r.notes.join(' ')).toMatch(/digitação acelerada para \d+ letras\/s/);
    expect(() => make('prompt-typing', 3)).toThrow(/prompt longo demais para 3\.0 s: .* pede ~4 s/);
    // the previews keep their content
    for (const id of ['word-swap', 'depth-stack', 'prompt-typing']) expect(make(id, getRecipe(id)!.preview?.duration ?? 2.6).r.notes).toEqual([]);
  });
});

describe('cta-bounce keeps alive (cf P3: it ended still)', () => {
  it('after the press it pulses until the end (keepAlive, default); tap adds a fingertip on the center; lint clean', () => {
    for (const aspect of ['9:16', '16:9'] as const) {
      const p = project({ name: 'c', aspect, scenes: [scene('CTA', 4, [])] });
      applyRecipe(p, 'cta-bounce', { tap: true }, { scene: 0 });
      const button = p.scenes[0].layers.find((l) => l.name === 'Botão')!;
      const scale = button.keyframes.scale.map((k) => k.time);
      expect(scale.filter((t) => t > 2).length).toBeGreaterThanOrEqual(3); // pulses after the press (click 1.55)
      expect(Math.max(...scale)).toBeGreaterThan(3.4);
      const finger = p.scenes[0].layers.find((l) => l.type === 'cursor')!;
      expect(finger.type === 'cursor' && finger.props.style).toBe(aspect === '9:16' ? 'touch' : 'arrow');
      // it stays on the button's center while the ripple plays (the ripple follows it), then leaves (click 1.55)
      expect(finger.start + finger.duration).toBeLessThan(1.55 + 1);
      if (finger.type === 'cursor') {
        const at = (t: number) => { const ps = finger.props.points; const lt = t - finger.start; const i = ps.findIndex((q) => q.time > lt); return i <= 0 ? ps[Math.max(0, i < 0 ? ps.length - 1 : 0)] : ps[i - 1]; };
        for (const t of [1.55, 1.8, 2.0]) expect([at(t).x, at(t).y]).toEqual([button.x, button.y]);
      }
      expect(lintProject(p, { rules: { 'film-silent': false } }).filter((i) => i.severity === 'warn').map((i) => `${i.rule}: ${i.message}`)).toEqual([]);
    }
    const still = project({ name: 'c', aspect: '9:16', scenes: [scene('CTA', 4, [])] });
    applyRecipe(still, 'cta-bounce', { keepAlive: false }, { scene: 0 });
    expect(still.scenes[0].layers.find((l) => l.name === 'Botão')!.keyframes.scale.at(-1)!.value).toBe(1.04); // the old slow push
    expect(still.scenes[0].layers.some((l) => l.type === 'cursor')).toBe(false);
  });
});

describe('cta-bounce overshoot inside the frame (QA round 3: a wide button burst past the sides on landing)', () => {
  it('the landing peak keeps the button within 90% of the width, in every format; a narrow button keeps the full back', () => {
    for (const aspect of ['9:16', '1:1', '16:9'] as const)
      for (const label of ['Comece agora', 'Baixe grátis e organize a semana']) {
        const p = project({ name: 'c', aspect, scenes: [scene('CTA', 4, [])] });
        applyRecipe(p, 'cta-bounce', { label }, { scene: 0 });
        const b = p.scenes[0].layers.find((l) => l.name === 'Botão')!;
        const w = b.type === 'shape' ? b.props.width : 0;
        let peak = 0;
        for (let t = 0; t <= 0.55; t += 1 / 60) peak = Math.max(peak, Number(valueAt(b, 'scale', t)));
        expect(w * peak, `${aspect} "${label}"`).toBeLessThanOrEqual(p.settings.width * 0.9 + 1);
      }
  });
});

describe('cta-bounce posX/posY (QA blind round 2: agents moved its layers by hand to sit it under a countdown)', () => {
  it('places the button (and the tap on it) where posX/posY say; the default stays at 62% of the height, centered', () => {
    const at = (params: Record<string, unknown>) => {
      const p = project({ name: 'c', aspect: '9:16', scenes: [scene('CTA', 4, [])] });
      applyRecipe(p, 'cta-bounce', { tap: true, ...params }, { scene: 0 });
      const b = p.scenes[0].layers.find((l) => l.name === 'Botão')!;
      const f = p.scenes[0].layers.find((l) => l.type === 'cursor')!;
      const tap = f.type === 'cursor' ? f.props.points.find((q) => q.time > 0)! : { x: 0, y: 0 };
      return { x: b.x, y: b.y, tap: [tap.x, tap.y] };
    };
    expect(at({})).toMatchObject({ x: 540, y: 1920 * 0.62 });
    const moved = at({ posX: 0.4, posY: 0.75 });
    expect(moved.x).toBeCloseTo(432, 6);
    expect(moved.y).toBeCloseTo(1440, 6);
    // the finger still taps near the button's middle
    expect(Math.abs(moved.tap[0] - moved.x)).toBeLessThan(80);
    expect(Math.abs(moved.tap[1] - moved.y)).toBeLessThan(60);
  });
});
