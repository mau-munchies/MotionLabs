import { describe, expect, it } from 'vitest';
import { defineComponent, defineProcedural, kf, layer, project, scene, type Ctx, type ProceduralApi } from '../../src/sdk';
import { validateProject } from '../../src/node/io';
import { compileProcedural, resolveProcedural } from '../../src/procedural/runtime';
import { checkDeterminism } from '../../src/procedural/testing';
import { expandComponent, resolveComponent } from '../../src/components/runtime';

const ok = (p: ReturnType<typeof project>) => {
  const r = validateProject(JSON.parse(JSON.stringify(p)));
  expect(r.ok ? [] : r.issues).toEqual([]);
};

describe('SDK · procedural', () => {
  it('layer.procedural builds a built-in procedural layer (timeRemap → props.time)', () => {
    const l = layer.procedural('chart.line', { x: 540, y: 960, width: 900, height: 600, params: { color: '#FF7A45' }, seed: 7, clip: true,
      timeRemap: [kf(0, 0), kf(2, 1)] });
    expect(l).toMatchObject({ type: 'procedural', name: 'chart.line', x: 540, props: { fn: 'chart.line', seed: 7, width: 900, height: 600, clip: true, speed: 1 } });
    expect(l.keyframes['props.time'].map((k) => k.value)).toEqual([0, 1]);
    ok(project({ name: 'p', aspect: '9:16', scenes: [scene('s', 2, [l])] }));
    expect(() => layer.procedural('chart.line', { width: 0, height: 10 })).toThrow(/width e height/);
  });

  it('defineProcedural accepts code as a string, a function (= draw) or an object with methods', { timeout: 30_000 }, () => {
    const asString = defineProcedural('t.str', { code: '({ draw(ctx, a) { ctx.fillRect(0, 0, a.w * a.progress, 10); } })' });
    const asFn = defineProcedural('t.fn', {
      params: { color: { type: 'color', default: '#FBC751' } },
      code: (ctx, a) => {
        ctx.fillStyle = a.params.color;
        ctx.fillRect(0, 0, a.w * a.progress, a.h);
      },
    });
    const asObj = defineProcedural('t.obj', {
      description: 'pulso',
      code: {
        draw(ctx, a) {
          ctx.beginPath();
          ctx.arc(a.w / 2, a.h / 2, 10 + 5 * a.wave('sine', a.t), 0, a.TAU);
          ctx.fill();
        },
      },
    });
    const asGen = defineProcedural('t.gen', {
      code: { generate: (a) => [{ type: 'rect', name: 'r', x: a.w / 2, y: a.h / 2, width: a.w * a.progress, height: 10, roundness: 0 }, { type: 'fill', name: 'f', color: '#fff', opacity: 1, rule: 'nonzero' }] },
    });
    for (const d of [asString, asFn, asObj, asGen]) {
      const mod = compileProcedural(d.code);
      expect(checkDeterminism(mod, { params: {} }).ok).toBe(true);
    }
    expect(asFn.params.color).toMatchObject({ default: '#FBC751' });
    expect(asObj.description).toBe('pulso');
    // a project with its own procedurals validates, and resolveProcedural finds them
    const p = project({
      name: 'p', aspect: '1:1', procedurals: [asFn, asGen],
      scenes: [scene('s', 1, [layer.procedural(asFn, { x: 540, y: 540, width: 400, height: 400 }), layer.procedural('t.gen', { width: 100, height: 100 })])],
    });
    ok(p);
    expect(resolveProcedural(p, 't.fn')?.params?.color).toBeTruthy();
  });

  it('accepts draw functions typed with CanvasRenderingContext2D or the exported Ctx/ProceduralApi (QA P3-18)', () => {
    const typed = defineProcedural('t.typed', { code: (ctx: CanvasRenderingContext2D, a: ProceduralApi) => ctx.fillRect(0, 0, a.w, 1) });
    const viaCtx = defineProcedural('t.ctx', { code: { draw: (ctx: Ctx, a: ProceduralApi) => ctx.fillRect(0, 0, a.w, 2) } });
    expect(typed.name).toBe('t.typed');
    expect(viaCtx.name).toBe('t.ctx');
  });

  it('defineProcedural fails early with a readable message', () => {
    expect(() => defineProcedural('bad name', { code: '({ draw() {} })' })).toThrow(/nome inválido/);
    expect(() => defineProcedural('t.rand', { code: (ctx) => ctx.fillRect(Math.random(), 0, 1, 1) })).toThrow(/t\.rand.*Math\.random/);
    const outside = 42;
    expect(() => defineProcedural('t.closure', { code: (ctx) => ctx.fillRect(outside, 0, 1, 1) })).toThrow(/t\.closure/);
    expect(() => defineProcedural('t.syntax', { code: '({ draw(ctx { }) })' })).toThrow(/procedural inválido/);
  });

  it('project() rejects layers that use unknown procedurals/components', () => {
    expect(() => project({ name: 'p', scenes: [scene('s', 1, [layer.procedural('nao.existe', { width: 10, height: 10 })])] })).toThrow(/procedural "nao.existe"/);
    expect(() => project({ name: 'p', scenes: [scene('s', 1, [layer.component('lower-third', { width: 10, height: 10, name: 'x' }), layer.component('fantasma', { width: 10, height: 10 })])] }))
      .toThrow(/componente "fantasma"/);
  });
});

describe('SDK · components', () => {
  it('layer.component uses the built-in size by default', () => {
    const mod = resolveComponent(undefined, 'lower-third')!;
    const l = layer.component('lower-third', { x: 540, y: 1500, params: { name: 'Mau' }, duration: 4 });
    expect(l).toMatchObject({ type: 'component', props: { ref: 'lower-third', params: { name: 'Mau' }, width: mod.width, height: mod.height } });
    ok(project({ name: 'c', aspect: '9:16', scenes: [scene('s', 5, [l])] }));
    expect(() => layer.component('meu.desconhecido')).toThrow(/defineComponent/);
  });

  it('defineComponent takes SDK layers with placeholders, validates them and expands with params', () => {
    const tag = defineComponent('meu.selo', {
      width: 400, height: 140, duration: 2, protectIn: 0.5, protectOut: 0.4,
      params: { text: { type: 'string', default: 'NOVO' }, color: { type: 'color', default: '#FBC751' }, size: { type: 'number', default: 64 } },
      layers: [
        layer.rect({ x: 200, y: 70, width: 380, height: 120, radius: 60, color: '{{params.color}}' }),
        layer.text('{{params.text}}!', { x: 200, y: 70, size: '{{params.size}}' as unknown as number, color: '#14213D', fromEnd: 1 }),
      ],
    });
    expect(tag).toMatchObject({ name: 'meu.selo', width: 400, height: 140, duration: 2, protectIn: 0.5, protectOut: 0.4 });
    expect(tag.layers[1]).toMatchObject({ start: 1, duration: 1 }); // fromEnd resolved against the component duration
    const p = project({ name: 'c', aspect: '1:1', components: [tag], scenes: [scene('s', 3, [layer.component(tag, { x: 540, y: 300, params: { text: 'OFERTA', size: 80 } })])] });
    ok(p);
    const comp = expandComponent(resolveComponent(p, 'meu.selo')!, 'meu.selo', { text: 'OFERTA', size: 80 });
    const text = comp.layers.find((l) => l.type === 'text');
    expect(text?.type === 'text' && text.props.content).toBe('OFERTA!');
    expect(text?.type === 'text' && text.props.fontSize).toBe(80);
  });

  it('QA batch 4: name hint, protect check, param types checked by project()', () => {
    expect(() => layer.component('lowerThird')).toThrow(/você quis dizer "lower-third"/);
    expect(() => defineComponent('p', { width: 10, height: 10, duration: 1, protectIn: 0.6, protectOut: 0.6, layers: [layer.text('x')] })).toThrow(/precisa caber na duração/);
    const tag = defineComponent('t.tag', { width: 100, height: 50, duration: 1, params: { text: { type: 'string', default: 'A' } }, layers: [layer.text('{{params.text}}')] });
    expect(() => project({ name: 'p', components: [tag], scenes: [scene('s', 1, [layer.component(tag, { params: { text: 42 } })])] })).toThrow(/text: esperado texto, veio 42/);
    expect(() => project({ name: 'p', scenes: [scene('s', 1, [layer.procedural('chart.bars', { width: 10, height: 10, params: { color: 7 } })])] })).toThrow(/color: esperado cor/);
    expect(() => project({ name: 'p', scenes: [scene('s', 1, [layer.procedural('chart.bar', { width: 10, height: 10 })])] })).toThrow(/você quis dizer "chart.bars"/);
  });

  it('unknown options fail with a suggestion; scene() accepts the object form', () => {
    expect(() => layer.text('X', { fontSize: 200 } as never)).toThrow(/layer\.text: opção desconhecida "fontSize" \(você quis dizer "size"\?\)/);
    expect(() => layer.rect({ width: 10, height: 10, cornerRadius: 4 } as never)).toThrow(/"cornerRadius" \(você quis dizer "radius"\?\)/);
    expect(() => layer.text('X', { colr: '#fff' } as never)).toThrow(/"colr" \(você quis dizer "color"\?\)/);
    expect(() => layer.procedural('chart.bars', { width: 10, height: 10, parms: {} } as never)).toThrow(/"parms" \(você quis dizer "params"\?\)/);
    expect(() => layer.component('lower-third', { prams: {} } as never)).toThrow(/"prams" \(você quis dizer "params"\?\)/);
    expect(() => project({ name: 'p', scenes: [scene('s', 1, [layer.text('x')])], fps: 30, backgroud: '#000' } as never)).toThrow(/project: opção desconhecida "backgroud" \(você quis dizer "background"\?\)/);
    expect(() => layer.text({ content: 'x' } as never)).toThrow(/1º argumento é o texto/);
    const a = scene({ name: 'A', duration: 2, layers: [layer.text('oi')] });
    expect(a).toMatchObject({ name: 'A', duration: 2 });
    expect(a.layers).toHaveLength(1);
    expect(() => scene({ name: 'A', duration: 2 } as never)).toThrow(/scene\(nome, duração, camadas\)/);
    expect(() => scene({ name: 'A', duration: 2, layers: [], dur: 1 } as never)).toThrow(/"dur"/);
  });

  it('detects components that contain themselves (direct and mutual)', () => {
    expect(() => defineComponent('eu', { width: 10, height: 10, duration: 1, layers: [layer.component('eu', { width: 5, height: 5 })] })).toThrow(/eu → eu/);
    const a = defineComponent('a', { width: 10, height: 10, duration: 1, layers: [layer.component('b', { width: 5, height: 5 })] });
    const b = defineComponent('b', { width: 10, height: 10, duration: 1, layers: [layer.component('a', { width: 5, height: 5 })] });
    expect(() => project({ name: 'p', components: [a, b], scenes: [scene('s', 1, [layer.text('x')])] })).toThrow(/a → b → a/);
  });

  it('defineComponent reports undeclared placeholders and invalid layers', () => {
    expect(() => defineComponent('x', { width: 10, height: 10, duration: 1, layers: [layer.text('{{params.titulo}}')] })).toThrow(/\{\{params\.titulo\}\}/);
    expect(() => defineComponent('y', { width: 10, height: 10, duration: 1, layers: [{ type: 'text', props: { content: 1 } }] })).toThrow(/componente y/);
    expect(() => defineComponent('z', { width: 0, height: 10, duration: 1, layers: [] })).toThrow(/positivos/);
  });
});
