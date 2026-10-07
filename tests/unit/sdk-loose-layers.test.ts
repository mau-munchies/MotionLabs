import { describe, expect, it } from 'vitest';
import { layer, project, scene, transitions } from '../../src/sdk';

const stripes = () => transitions.stripes({ colors: ['#f00', '#0f0', '#00f'], width: 1080, height: 1920, length: 0.5 });

describe('SDK: layers added after scene(), errors that name the layer (wave 2 friction)', () => {
  it('layers pushed into scene.layers after scene() are placed with the scene duration', () => {
    const s = scene('fim', 3, [layer.text('Tchau', { x: 540, y: 960 })]);
    s.layers.push(...(stripes() as never[])); // spread LayerSpecs (fromEnd 0.5, no duration)
    const p = project({ name: 'p', aspect: '9:16', scenes: [s] });
    const placed = p.scenes[0].layers.filter((l) => l.name.startsWith('Transição'));
    expect(placed).toHaveLength(3);
    // each stripe (staggered fromEnd) ends exactly with the scene
    for (const l of placed) {
      expect(l.duration).toBeGreaterThan(0);
      expect(l.start + l.duration).toBeCloseTo(3, 9);
    }
  });

  it('an array pushed as one item is flattened too', () => {
    const s = scene('fim', 2, [layer.text('A')]);
    (s.layers as unknown[]).push(stripes());
    expect(project({ name: 'p', aspect: '9:16', scenes: [s] }).scenes[0].layers).toHaveLength(4);
  });

  it('project(): a schema error says which layer, by name', () => {
    const s = scene('s', 2, [layer.text('A', { name: 'título', opacity: 0.5 })]);
    (s.layers[0] as { opacity: number }).opacity = 7;
    expect(() => project({ name: 'p', aspect: '9:16', scenes: [s] })).toThrow(/scenes\[0\]\.layers\[0\] "título" · opacity/);
  });

  it('writeProject / validate: a LayerSpec without duration names the layer and says what to do', async () => {
    const { validateProject } = await import('../../src/node/io');
    const p = JSON.parse(JSON.stringify(project({ name: 'p', aspect: '9:16', scenes: [scene('s', 2, [layer.text('A')])] })));
    p.scenes[0].layers.push({ ...stripes()[0], name: 'listras-1' }); // added to the saved data, never placed
    const r = validateProject(p);
    expect(r.ok).toBe(false);
    const msgs = (r as { issues: { path: string; message: string }[] }).issues.map((i) => i.message);
    expect(msgs).toContain('camada "listras-1" sem duration: passe as camadas dentro de scene(nome, duração, [...]) (ou dê duration à camada)');
    // other layer errors get the name in front as well
    p.scenes[0].layers[1] = { ...p.scenes[0].layers[0], id: 'z', name: 'texto-ruim', opacity: 9 };
    const r2 = validateProject(p) as { issues: { message: string }[] };
    expect(r2.issues.some((i) => i.message.startsWith('camada "texto-ruim": '))).toBe(true);
  }, 30_000);
});

describe('wave 2: panel sizing and per-file font import', () => {
  it('transitions.panel covers 2× the frame width × 1.3× its height by default; fit native keeps the asset size', () => {
    const small = { id: 'as_p', originalName: 'p.svg', relativePath: 'assets/p.svg', type: 'svg' as const, hash: 'h', width: 1000, height: 1000 };
    const cover = transitions.panel(small, { width: 1080, height: 1920 }) as unknown as { props: { width: number; height: number } };
    expect(cover.props.width).toBeGreaterThanOrEqual(2160 - 1e-6);
    expect(cover.props.height).toBeGreaterThanOrEqual(1920 * 1.3 - 1e-6);
    expect(cover.props.width / cover.props.height).toBeCloseTo(1, 9); // aspect kept
    const big = { ...small, width: 2160, height: 2400 };
    expect((transitions.panel(big, { width: 1080, height: 1920 }) as unknown as { props: { width: number } }).props.width).toBeCloseTo(2160 * 1.04, 6);
    expect((transitions.panel(small, { width: 1080, height: 1920, fit: 'native' }) as unknown as { props: { width: number } }).props.width).toBe(1000);
  });

  it('importAssets: { file, fontFamily, fontWeight } per file', async () => {
    const fs = await import('node:fs');
    const os = await import('node:os');
    const path = await import('node:path');
    const { createProject, importAssets } = await import('../../src/node/io');
    const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ml-fonts-')), 'f.motion');
    createProject(dir, { name: 'f' });
    const a = path.join(path.dirname(dir), 'x-Regular.ttf');
    const b = path.join(path.dirname(dir), 'x-Bold.ttf');
    fs.writeFileSync(a, 'regular');
    fs.writeFileSync(b, 'bold');
    const [r, bo] = importAssets(dir, [{ file: a, fontFamily: 'Marca', fontWeight: 400 }, { file: b, fontFamily: 'Marca', fontWeight: 700 }]);
    expect([r.fontFamily, r.fontWeight, bo.fontFamily, bo.fontWeight]).toEqual(['Marca', 400, 'Marca', 700]);
  }, 30_000);
});
