import { describe, expect, it } from 'vitest';
// the catalog first: it pulls the component library in its normal order (captions alone would be a half-loaded cycle)
import { applyRecipe } from '../../src/catalog';
import { clockProblem, clockSeconds, countdown } from '../../src/components/library/captions';
import { validateProject } from '../../src/node/io';
import { layer } from '../../src/sdk';
import { componentTime } from '../../src/components/runtime';
import { project, scene } from '../../src/sdk';

type L = { name?: string; type?: string; start?: number; duration?: number; color?: string; props?: { content?: string; color?: string } };
const build = (params: Record<string, unknown>) => {
  const p = Object.fromEntries(Object.entries(countdown.params).map(([k, s]) => [k, (s as { default: unknown }).default]));
  return countdown.build({ ...p, ...params }) as L[];
};
const texts = (ls: L[]) => ls.filter((l) => l.type === 'text');

describe('countdown (wave-4 notes)', () => {
  it('defaults keep the old shape: ring + track, 5 numbers, go in the ring color', () => {
    const ls = build({});
    expect(ls.filter((l) => l.type === 'vector').map((l) => l.name)).toEqual(['trilho', 'anel']);
    expect(texts(ls).filter((l) => /^n\d/.test(l.name!)).map((l) => l.name)).toEqual(['n5', 'n4', 'n3', 'n2', 'n1']);
    expect(ls.find((l) => l.name === 'já')!.props!.color).toBe('#FF7A45');
  });

  it('ring: false drops the ring; goColor colors the final word', () => {
    const ls = build({ ring: false, goColor: '#FFFFFF' });
    expect(ls.some((l) => l.type === 'vector')).toBe(false);
    expect(ls.find((l) => l.name === 'já')!.props!.color).toBe('#FFFFFF');
    expect(build({ goColor: 'nada' }).find((l) => l.name === 'já')!.props!.color).toBe('#FF7A45'); // invalid → ring color
  });

  it('clock: parses DD:HH:MM:SS; seconds tick every slot, the other cards only change when their value does', () => {
    expect(clockSeconds('02:14:30:05')).toBe(2 * 86400 + 14 * 3600 + 30 * 60 + 5);
    expect(clockSeconds('1:00')).toBe(60);
    expect(clockSeconds('x')).toBe(0);
    // 00:00:01:02 ticking 4 s: 62, 61, 60, 59 → minutes 01, 01, 01, 00
    const ls = build({ mode: 'clock', clock: '00:00:01:02', from: 4 });
    const t = texts(ls).map((l) => l.name!);
    expect(t.filter((x) => x.startsWith('seg ')).map((x) => x.slice(4))).toEqual(['2', '1', '0', '59']);
    expect(t.filter((x) => x.startsWith('min '))).toEqual(['min 1', 'min 0']);
    expect(t.filter((x) => x.startsWith('dias '))).toEqual(['dias 0']);
    expect(t).toContain('já');
    expect(t.filter((x) => x.startsWith('unidade')).length).toBe(4); // DIAS HORAS MIN SEG
    expect(texts(build({ mode: 'clock', units: '' })).some((l) => l.name!.startsWith('unidade'))).toBe(false);
  });

  it('an instance of from + 1 s: one real second per number (componentTime maps the stretched middle)', () => {
    const p = project({ name: 'c', aspect: '9:16', scenes: [scene('s', 5, [])] });
    applyRecipe(p, 'countdown-launch', { from: 4 }, { scene: 0 });
    const inst = p.scenes[0].layers.find((l) => l.type === 'component')!;
    expect(inst.duration).toBe(5);
    const ct = (t: number) => componentTime(countdown, inst.duration, t);
    const slot = 5 / 4;
    for (let k = 0; k < 4; k++) expect(ct(0.3 + k)).toBeCloseTo(0.3 + k * slot, 6);
  });

  // what the instance shows at real time t: the layers active then, with their opacity keys (component time)
  const at = (ls: L[], L: number, t: number) => {
    const c = componentTime(countdown, L, t);
    return ls.filter((l) => (l.start ?? 0) <= c + 1e-9 && c < (l.start ?? 0) + (l.duration ?? 6) - 1e-9).map((l) => {
      const keys = ((l as { keyframes?: Record<string, { time: number; value: number }[]> }).keyframes?.opacity ?? []).map((k) => ({ ...k, time: k.time + (l.start ?? 0) }));
      // the opacity at c, linear between keys (enough to tell shown / hidden)
      const after = keys.findIndex((k) => k.time > c);
      const op = !keys.length ? 1 : after < 0 ? keys[keys.length - 1].value : after === 0 ? keys[0].value
        : keys[after - 1].value + ((keys[after].value - keys[after - 1].value) * (c - keys[after - 1].time)) / (keys[after].time - keys[after - 1].time);
      return { name: l.name!, op };
    });
  };
  const noIds = (x: unknown) => JSON.stringify(x).replace(/"id":"[^"]*"/g, '');
  const shown = (ls: L[], L: number, t: number) => at(ls, L, t).filter((x) => x.op > 0.99).map((x) => x.name);

  it('the recipe without length spans the scene and holds the end (agent report v1.1: it vanished after from + 1 s)', () => {
    const p = project({ name: 'c', aspect: '9:16', scenes: [scene('s', 10, [])] });
    applyRecipe(p, 'countdown-launch', { from: 4 }, { scene: 0 });
    const inst = p.scenes[0].layers.find((l) => l.type === 'component')!;
    expect(inst.duration).toBe(10);
    expect(inst.type === 'component' && inst.props.params.hold).toBe(true);
    const ls = countdown.build({ ...Object.fromEntries(Object.entries(countdown.params).map(([k, s]) => [k, s.default])), from: 4, hold: true }, { duration: 10 }) as L[];
    // still one real second per number…
    for (let k = 0; k < 4; k++) expect(shown(ls, 10, 0.3 + k + 0.5)).toContain(`n${4 - k}`);
    // …then the final word (and the ring's track) stays on screen until the layer's last frame
    for (const t of [4.8, 6, 8, 9.7, 9.99]) expect(shown(ls, 10, t)).toEqual(expect.arrayContaining(['já', 'trilho']));
    // the clock too: the go word holds
    const clock = countdown.build({ ...Object.fromEntries(Object.entries(countdown.params).map(([k, s]) => [k, s.default])), mode: 'clock', from: 4, hold: true }, { duration: 10 }) as L[];
    expect(shown(clock, 10, 8)).toContain('já');
  });

  it('hold changes nothing in an instance of from + 1 s or shorter; `length` keeps stretching (hold off)', () => {
    const d = Object.fromEntries(Object.entries(countdown.params).map(([k, s]) => [k, s.default]));
    for (const mode of ['numbers', 'clock'])
      for (const L of [6, 4]) expect(noIds(countdown.build({ ...d, mode, hold: true }, { duration: L }))).toBe(noIds(countdown.build({ ...d, mode }, { duration: L })));
    const p = project({ name: 'c', aspect: '9:16', scenes: [scene('s', 10, [])] });
    applyRecipe(p, 'countdown-launch', { from: 3, length: 5 }, { scene: 0 });
    const inst = p.scenes[0].layers.find((l) => l.type === 'component')!;
    expect(inst.duration).toBe(5);
    expect(inst.type === 'component' && inst.props.params.hold).toBe(false);
  });

  it('a clock with no go word keeps its seconds running to the last frame, held or stretched (QA blind round 2: frozen on 01)', () => {
    const d = Object.fromEntries(Object.entries(countdown.params).map(([k, s]) => [k, s.default]));
    const secs = (ls: L[]) => texts(ls).filter((l) => l.name!.startsWith('seg '));
    for (const [hold, L] of [[true, 10], [true, 4.739], [false, 6], [true, 12.5]] as const) {
      const ls = countdown.build({ ...d, mode: 'clock', clock: '07:23:59:04', from: 4, go: '', exit: false, hold }, { duration: L }) as L[];
      // in real seconds: no seconds value stays on screen much longer than one tick (a short last run is fine)
      const real = (c: number) => {
        // invert componentTime by bisection (it is monotonic)
        let a = 0, b: number = L;
        for (let i = 0; i < 60; i++) { const m = (a + b) / 2; if (componentTime(countdown, L, m) < c) a = m; else b = m; }
        return a;
      };
      const runs = secs(ls).map((l) => real((l.start ?? 0) + (l.duration ?? 0)) - real(l.start ?? 0));
      expect(Math.max(...runs.slice(1)), `hold ${hold}, ${L} s: ${runs.map((r) => r.toFixed(2))}`).toBeLessThan(1.3);
      // the seconds go past "01" (no word after them: the clock runs on)
      expect(secs(ls).length).toBeGreaterThan(4);
    }
    // with a go word the clock still stops at its last number and the word takes over
    expect(secs(countdown.build({ ...d, mode: 'clock', clock: '00:00:00:04', from: 4 }, { duration: 10 }) as L[]).length).toBe(4);
  });

  it("the clock's unit names and label take the cards' color when the cards are opaque (QA blind round 2: white 70% on pink)", () => {
    const d = Object.fromEntries(Object.entries(countdown.params).map(([k, s]) => [k, s.default]));
    const ls = countdown.build({ ...d, mode: 'clock', text: '#FFFFFF', track: '#1D1B4C' }) as L[];
    for (const l of texts(ls).filter((l) => l.name!.startsWith('unidade') || l.name === 'rótulo')) expect(l.props!.color).toBe('#1D1B4C');
    // a translucent track (the default): the text color, as before
    for (const l of texts(build({ mode: 'clock' })).filter((l) => l.name!.startsWith('unidade'))) expect(l.props!.color).toBe(d.text);
  });

  it('clock format is validated with a readable message; days stay on two digits (P3-60)', () => {
    expect(clockProblem('02:14:30:05')).toBe('');
    expect(clockProblem('90:00')).toBe(''); // 90 min: the first part may overflow its unit
    expect(clockProblem('99:99:99:99')).toMatch(/horas vai até 23/);
    expect(clockProblem('abc')).toMatch(/DD:HH:MM:SS/);
    expect(clockProblem('100:00:00:00')).toMatch(/2 dígitos/);
    const mk = (clock: string) => project({ name: 'c', aspect: '9:16', scenes: [scene('s', 5, [layer.component('countdown', { params: { mode: 'clock', clock } })])] });
    const bad = validateProject(JSON.parse(JSON.stringify(mk('abc'))));
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.issues.map((i) => i.path).join()).toMatch(/params\.clock/);
    expect(validateProject(JSON.parse(JSON.stringify(mk('01:00:00:00')))).ok).toBe(true);
    // the numbers mode ignores the clock text
    const numbers = project({ name: 'c', aspect: '9:16', scenes: [scene('s', 5, [layer.component('countdown', { params: { clock: 'abc' } })])] });
    expect(validateProject(JSON.parse(JSON.stringify(numbers))).ok).toBe(true);
  });

  it('P3-75: goColor/digitColor take a hex or empty — "verde" is refused like any other color (recipe, project validation)', () => {
    expect(countdown.check!({ goColor: 'verde' })).toEqual([{ name: 'goColor', message: 'esperada cor hex (#RRGGBB) ou vazio, veio "verde"' }]);
    expect(countdown.check!({ goColor: '', digitColor: '#22c55e' })).toEqual([]);
    const p = project({ name: 'c', aspect: '9:16', scenes: [scene('s', 7, [])] });
    expect(() => applyRecipe(p, 'countdown-launch', { digitColor: 'vermelho' }, { scene: 0 })).toThrow(/digitColor: esperada cor hex/);
    expect(() => applyRecipe(p, 'countdown-launch', { goColor: '#22C55E' }, { scene: 0 })).not.toThrow();
    const bad = project({ name: 'c', aspect: '9:16', scenes: [scene('s', 7, [layer.component('countdown', { params: { goColor: 'verde' } })])] });
    const v = validateProject(JSON.parse(JSON.stringify(bad)));
    expect(v.ok ? '' : JSON.stringify(v.issues)).toMatch(/goColor.*esperada cor hex/);
  });
});


describe('countdown-launch in 9:16 (QA round 3: label on the ring, empty ring before the first number and between numbers, a 3 that barely shows)', () => {
  const d = Object.fromEntries(Object.entries(countdown.params).map(([k, s]) => [k, (s as { default: unknown }).default]));
  type K = { time: number; value: number };
  const opAt = (l: L & { keyframes?: Record<string, K[]> }, c: number) => {
    const ks = (l.keyframes?.opacity ?? []).map((k) => ({ ...k, time: k.time + (l.start ?? 0) }));
    if (c < (l.start ?? 0) - 1e-9 || c >= (l.start ?? 0) + (l.duration ?? 6) - 1e-9) return 0;
    if (!ks.length) return 1;
    const after = ks.findIndex((k) => k.time > c);
    if (after < 0) return ks[ks.length - 1].value;
    if (after === 0) return ks[0].value;
    const a = ks[after - 1], b = ks[after];
    return a.value + ((b.value - a.value) * (c - a.time)) / (b.time - a.time);
  };

  it('the first number is on screen from the first frame, and some number is always visible until the go word', () => {
    for (const L of [6, 2.3, 10]) {
      const ls = countdown.build({ ...d, from: 3, hold: L > 4 }, { duration: L }) as (L & { keyframes?: Record<string, K[]> })[];
      const nums = ls.filter((l) => /^n\d$/.test(l.name!));
      expect(opAt(nums[0], 0)).toBe(1);
      const go = ls.find((l) => l.name === 'já')!;
      // (the last number gives way to the go word, which grows from 0: checked up to just before it)
      for (let c = 0; c < (go.start ?? 6) - 0.07; c += 0.01) expect(Math.max(...nums.map((l) => opAt(l, c))), `${L} s at comp ${c.toFixed(2)}`).toBeGreaterThan(0.4);
    }
  });

  it('the recipe puts the label above the ring in 9:16 (inside elsewhere); above, the label clears the ring stroke', () => {
    const lay = (aspect: '9:16' | '16:9') => {
      const p = project({ name: 'c', aspect, scenes: [scene('s', 5, [])] });
      applyRecipe(p, 'countdown-launch', { from: 3 }, { scene: 0 });
      const inst = p.scenes[0].layers.find((l) => l.type === 'component')!;
      return inst.type === 'component' ? inst.props.params : {};
    };
    expect(lay('9:16').labelPos).toBe('above');
    expect(lay('16:9').labelPos).toBe('inside');
    const ls = countdown.build({ ...d, labelPos: 'above' }) as (L & { y?: number; props?: { size?: number } })[];
    const label = ls.find((l) => l.name === 'rótulo')!;
    const ring = ls.find((l) => l.name === 'anel')!;
    // the ring's top edge (radius 300 + half the 26 px stroke) sits below the label's bottom (44 px text)
    expect((ring.y ?? 0) - 300 - 13).toBeGreaterThan((label.y ?? 0) + 22);
    // and the instance has no fade: the first number shows on the scene's first frame
    const p = project({ name: 'c', aspect: '9:16', scenes: [scene('s', 5, [])] });
    applyRecipe(p, 'countdown-launch', { from: 3 }, { scene: 0 });
    expect(p.scenes[0].layers.find((l) => l.type === 'component')!.keyframes.opacity).toBeUndefined();
  });

  it('a length too short to read grows to ~0.6 s per number + 0.5 s for the go word, with a note', () => {
    const p = project({ name: 'c', aspect: '9:16', scenes: [scene('s', 4, [])] });
    const r = applyRecipe(p, 'countdown-launch', { from: 3, length: 2.2 }, { scene: 0 });
    expect(p.scenes[0].layers.find((l) => l.type === 'component')!.duration).toBeCloseTo(2.3, 6);
    expect(r.notes.join(' ')).toMatch(/usei 2\.3 s/);
    const ok = project({ name: 'c', aspect: '9:16', scenes: [scene('s', 4, [])] });
    expect(applyRecipe(ok, 'countdown-launch', { from: 3, length: 3 }, { scene: 0 }).notes.join(' ')).not.toMatch(/curto demais/);
  });
});

describe('countdown-launch picks the launch clock for a launch (QA round 3: a generic 3-2-1 with no date)', () => {
  const mode = (params: Record<string, unknown>) => {
    const p = project({ name: 'c', aspect: '9:16', scenes: [scene('s', 5, [])] });
    applyRecipe(p, 'countdown-launch', params, { scene: 0 });
    const inst = p.scenes[0].layers.find((l) => l.type === 'component')!;
    return inst.type === 'component' ? inst.props.params : {};
  };
  it('a date or a launch label → clock; otherwise numbers; an explicit mode wins', () => {
    expect(mode({}).mode).toBe('numbers');
    expect(mode({ date: '15 DE NOVEMBRO' }).mode).toBe('clock');
    expect(mode({ label: 'LANÇA EM' }).mode).toBe('clock');
    expect(mode({ label: 'LANÇAMENTO EM' }).mode).toBe('clock');
    expect(mode({ label: 'AO VIVO EM' }).mode).toBe('numbers');
    expect(mode({ label: 'LANÇA EM', mode: 'numbers' }).mode).toBe('numbers');
  });
  it('the date is drawn under the clock (and under the ring), inside the canvas', () => {
    const d = Object.fromEntries(Object.entries(countdown.params).map(([k, s]) => [k, (s as { default: unknown }).default]));
    for (const m of ['clock', 'numbers']) {
      const date = (countdown.build({ ...d, mode: m, date: '15 DE NOVEMBRO' }) as (L & { y?: number })[]).find((l) => l.name === 'data')!;
      expect(date.props!.content).toBe(m === 'clock' ? 'FALTAM 2 DIAS · 15 DE NOVEMBRO' : '15 DE NOVEMBRO'); // the clock adds the days left (daysLabel)
      expect((date.y ?? 0) + 20).toBeLessThanOrEqual(countdown.height);
    }
    expect((countdown.build(d) as L[]).some((l) => l.name === 'data')).toBe(false);
  });
});
