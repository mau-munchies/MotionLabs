// Integration tests for the agent-facing surfaces: CLI and MCP server (real stdio client).
import { execFileSync, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { layer, project, scene, textAnim, transitions, motion, mergeKeys } from '../../src/sdk';

const ROOT = path.resolve(import.meta.dirname, '../..');
const BIN = path.join(ROOT, 'bin', 'motionlabs.mjs');
const FIXTURE = path.join(ROOT, 'tests', 'fixtures', 'test-image.png');
const FONT = path.join(ROOT, 'node_modules', '@fontsource', 'inter', 'files', 'inter-latin-700-normal.woff2');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'motionlabs-agent-'));
const cli = (...args: string[]) => execFileSync(process.execPath, [BIN, ...args], { encoding: 'utf8', cwd: ROOT, maxBuffer: 64 * 1024 * 1024 }); // the JSON Schema is > 1 MB
const cliJson = (...args: string[]) => JSON.parse(cli(...args, '--json'));

test('CLI: init → assets → validate → info → schema', async () => {
  test.setTimeout(240_000); // spawns the CLI many times; slow under parallel load
  const dir = path.join(tmp(), 'cli-test.motion');
  const created = cliJson('init', dir, '--aspect', '9:16', '--duration', '2', '--background', '#112233');
  expect(created.project.settings).toMatchObject({ width: 1080, height: 1920, durationSec: 2, background: '#112233' });

  const assets = cliJson('assets', dir, FIXTURE, FONT);
  expect(assets).toHaveLength(2);
  expect(assets[0]).toMatchObject({ type: 'image', width: 320, height: 200 });
  expect(assets[1]).toMatchObject({ type: 'font', fontFamily: 'inter', fontWeight: 700 });
  // same bytes again → same asset, no duplicate
  expect(cliJson('assets', dir, FIXTURE)[0].id).toBe(assets[0].id);
  expect(cliJson('info', dir).assets).toHaveLength(2);

  expect(cliJson('validate', dir)).toEqual({ ok: true });
  // break it on purpose: errors must point to the exact path
  const pj = path.join(dir, 'project.json');
  const data = JSON.parse(fs.readFileSync(pj, 'utf8'));
  data.scenes[0].layers.push({ id: 'x', type: 'text', props: { content: 'oi' } });
  fs.writeFileSync(pj, JSON.stringify(data));
  const bad = spawnSync(process.execPath, [BIN, 'validate', dir, '--json'], { encoding: 'utf8', cwd: ROOT });
  expect(bad.status).toBe(1);
  const issues = JSON.parse(bad.stdout).issues as { path: string }[];
  expect(issues.some((i) => i.path.startsWith('scenes[0].layers[0]'))).toBe(true);

  const schema = JSON.parse(cli('schema'));
  expect(schema.type).toBe('object');
  expect(JSON.stringify(schema)).toContain('animator');
});

test('MCP: tools list, create, import, write (valid + invalid), stills image, render video', async () => {
  test.setTimeout(240_000);
  const transport = new StdioClientTransport({ command: process.execPath, args: [BIN, 'mcp'], cwd: ROOT, stderr: 'pipe' });
  const client = new Client({ name: 'motionlabs-test', version: '1.0.0' });
  await client.connect(transport);
  try {
    const { tools } = await client.listTools();
    const names = tools.map((t) => t.name);
    for (const n of ['motion_guide', 'project_create', 'asset_import', 'asset_generate', 'project_write', 'project_read',
      'project_validate', 'render_stills', 'render_video', 'motion_presets', 'project_schema'])
      expect(names).toContain(n);

    const call = async (name: string, args: Record<string, unknown>) => {
      const r = (await client.callTool({ name, arguments: args })) as { content: { type: string; text?: string; data?: string; mimeType?: string }[]; isError?: boolean };
      return r;
    };
    const textOf = (r: Awaited<ReturnType<typeof call>>) => r.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');

    const guide = await call('motion_guide', {});
    expect(textOf(guide)).toContain('Fluxo de trabalho');
    expect(textOf(guide)).toContain('Índice de referências');
    // a reference by name (the core's index); an unknown name lists them
    expect(textOf(await call('motion_guide', { ref: 'texto' }))).toContain('Texto vivo');
    const unknown = await call('motion_guide', { ref: 'nada' });
    expect(unknown.isError).toBe(true);
    expect(textOf(unknown)).toMatch(/Disponíveis: .*composicao/);

    const dir = path.join(tmp(), 'mcp-test.motion');
    const created = await call('project_create', { dir, aspect: '16:9', quality: 0.5, duration: 1 });
    expect(created.isError).toBeFalsy();

    const imported = await call('asset_import', { dir, files: [FIXTURE] });
    expect(imported.isError).toBeFalsy();
    // o envelope das gravações acrescenta linhas no fim ("Desfazer: …"): o JSON é só o que vem antes
    const jsonOf = (r: Awaited<ReturnType<typeof call>>) => JSON.parse(textOf(r).replace(/\nDesfazer: [^\n]*$/, ''));
    const [asset] = jsonOf(imported);
    const generated = await call('asset_generate', { dir, kind: 'starburst', color: '#FF7A45' });
    const burst = jsonOf(generated);
    expect(burst.type).toBe('svg');

    // a project an agent could write via the SDK (or by hand)
    const W = 960;
    const H = 540;
    const p = project({
      name: 'MCP test', width: W, height: H, background: '#101820',
      assets: [asset, burst],
      scenes: [
        scene('Único', 1, [
          layer.rect({ x: W / 2, y: H / 2, width: W, height: H, color: '#101820' }),
          layer.image(asset, { x: 300, y: 270, width: 320, keys: motion.popIn(0, 0.5) }),
          layer.image(burst, { x: 720, y: 160, width: 160, keys: mergeKeys(motion.popIn(0.1), motion.spin(1, 90)) }),
          layer.text('Olá agentes', { x: 660, y: 330, size: 64, color: '#FFFFFF', animate: textAnim.rise({ delay: 0.05 }) }),
          transitions.circle({ color: '#FF7A45', width: W, height: H, length: 0.3 }),
        ]),
      ],
    });

    const written = await call('project_write', { dir, project: p });
    expect(written.isError, textOf(written)).toBeFalsy();

    const invalid = structuredClone(p) as unknown as { scenes: { layers: { props: { fontSize?: number } }[] }[] };
    invalid.scenes[0].layers[3].props.fontSize = -5;
    const rejected = await call('project_write', { dir, project: invalid });
    expect(rejected.isError).toBe(true);
    expect(textOf(rejected)).toContain('scenes[0].layers[3].props.fontSize');

    const read = await call('project_read', { dir });
    expect(textOf(read)).toContain('MCP test');

    const stills = await call('render_stills', { dir, every: 0.25, columns: 4, thumbWidth: 160 });
    expect(stills.isError, textOf(stills)).toBeFalsy();
    const img = stills.content.find((c) => c.type === 'image')!;
    expect(img.mimeType).toBe('image/png');
    const png = Buffer.from(img.data!, 'base64');
    expect(png.subarray(1, 4).toString()).toBe('PNG');
    fs.writeFileSync(test.info().outputPath('mcp-stills.png'), png);

    const out = path.join(dir, 'out.mp4');
    const video = await call('render_video', { dir, out });
    expect(video.isError, textOf(video)).toBeFalsy();
    const probe = spawnSync('ffprobe', ['-v', 'error', '-count_frames', '-select_streams', 'v:0',
      '-show_entries', 'stream=width,height,nb_read_frames', '-of', 'json', out], { encoding: 'utf8' });
    expect(JSON.parse(probe.stdout).streams[0]).toMatchObject({ width: 960, height: 540, nb_read_frames: '30' });

    // idempotente: nada mudou desde o render, então responde na hora e o project_read mostra o estado do export
    expect(textOf(await call('render_video', { dir, out }))).toContain('Já estava renderizado e atualizado');
    expect(textOf(await call('project_read', { dir }))).toMatch(/último export: .*out\.mp4 · mp4 · atualizado/);
    // force refaz; wait_seconds: 0 devolve o job na hora e quem repete entra no mesmo job
    const started = (await client.callTool({ name: 'render_video', arguments: { dir, out, force: true, wait_seconds: 0 } })) as { structuredContent?: { status: string; job: string } };
    expect(started.structuredContent).toMatchObject({ status: 'rendering' });
    const job = started.structuredContent!.job;
    expect(textOf(await call('render_video', { dir, out, force: true, wait_seconds: 0 }))).toContain(`job ${job}`);
    const progress: unknown[] = [];
    const wait = () => client.callTool({ name: 'render_wait', arguments: { job, wait_seconds: 45 } }, undefined, { onprogress: (p) => progress.push(p) });
    let w = textOf((await wait()) as never);
    for (let i = 0; i < 5 && w.startsWith('Renderizando'); i++) w = textOf((await wait()) as never);
    expect(w).toContain('MP4 (H.264):');
    expect(progress.length).toBeGreaterThanOrEqual(1);
    expect(textOf(await call('render_video', { dir, format: 'gif', draft: true }))).toMatch(/^Recusado \(invalid\): draft só sai em mp4/);
    expect(textOf(await call('render_wait', { job: 'rinexistente' }))).toMatch(/^Recusado \(not_found\): job rinexistente não existe/);
  } finally {
    await client.close();
  }
});

test('SVG → vector layer: CLI svg and MCP vector_from_svg add an editable, centered layer that renders', async () => {
  const SVG =
    '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 200 100" width="200" height="100">' +
    '<rect id="card" width="200" height="100" rx="12" fill="#3A5FA8"/><circle id="dot" cx="50" cy="50" r="30" fill="#F2C14E" stroke="#211C17" stroke-width="4"/></svg>';
  const dir = path.join(tmp(), 'svg-test.motion');
  cliJson('init', dir, '--aspect', '16:9', '--duration', '1');
  const file = path.join(tmp(), 'badge.svg');
  fs.writeFileSync(file, SVG);

  // CLI: fit into 400×400 (scale 2) and centered in the 1920×1080 frame
  const added = cliJson('svg', dir, file, '--fit', '400x400');
  expect(added.layer).toMatchObject({ type: 'vector', name: 'badge', x: 960, y: 540, start: 0, duration: 1 });
  expect(added.layer.props.items.map((i: { name: string }) => i.name)).toEqual(['card', 'dot']);
  const bad = spawnSync(process.execPath, [BIN, 'svg', dir, file, '--scene', '3'], { encoding: 'utf8', cwd: ROOT });
  expect(bad.status).toBe(1);
  expect(bad.stderr).toMatch(/cena inexistente: 3/);

  const transport = new StdioClientTransport({ command: process.execPath, args: [BIN, 'mcp'], cwd: ROOT, stderr: 'pipe' });
  const client = new Client({ name: 'motionlabs-svg-test', version: '1.0.0' });
  await client.connect(transport);
  try {
    const r = (await client.callTool({ name: 'vector_from_svg', arguments: { dir, svg: SVG, x: 300, y: 200, name: 'Selo' } })) as {
      content: { type: string; text?: string }[];
      isError?: boolean;
    };
    expect(r.isError ?? false).toBe(false);
    expect(r.content[0].text).toMatch(/Camada "Selo" .* em \(300, 200\), 2 itens: card, dot/);
    const missing = (await client.callTool({ name: 'vector_from_svg', arguments: { dir } })) as { isError?: boolean };
    expect(missing.isError).toBe(true);
  } finally {
    await client.close();
  }

  const saved = cliJson('info', dir);
  expect(saved.scenes[0].layers.map((l: { name: string }) => l.name)).toEqual(['badge', 'Selo']);
  // the project with vector layers renders through the real engine and stays valid
  cli('stills', dir, path.join(dir, 'sheet.png'), '--times', '0.5');
  expect(fs.existsSync(path.join(dir, 'sheet.png'))).toBe(true);
  expect(cliJson('validate', dir)).toEqual({ ok: true });
});

test('MCP: motion library — search, apply a scene recipe and a layer recipe, clear errors', async () => {
  const dir = path.join(tmp(), 'catalog.motion');
  cliJson('init', dir, '--aspect', '9:16', '--duration', '3');
  const transport = new StdioClientTransport({ command: process.execPath, args: [BIN, 'mcp'], cwd: ROOT, stderr: 'pipe' });
  const client = new Client({ name: 'motionlabs-catalog-test', version: '1.0.0' });
  await client.connect(transport);
  type R = { content: { type: string; text?: string }[]; isError?: boolean };
  const call = async (name: string, args: Record<string, unknown>) => (await client.callTool({ name, arguments: args })) as R;
  const textOf = (r: R) => r.content.map((c) => c.text ?? '').join('\n');
  try {
    const found = await call('motion_catalog_search', { query: 'logo', params: false });
    expect(textOf(found)).toMatch(/logo-draw-fill/);
    const bg = await call('motion_apply', { dir, id: 'floating-shapes', params: { count: 5 } });
    expect(bg.isError ?? false).toBe(false);
    const title = await call('motion_apply', { dir, id: 'text-rise-letters', params: { text: 'Olá' }, at: 0.3 });
    const id = textOf(title).match(/\((ly_[a-z0-9]+)\)/)![1];
    const exit = await call('motion_apply', { dir, id: 'exit-up', layer: id });
    expect(textOf(exit)).toMatch(/Camada animada: .*Olá/);
    const bad = await call('motion_apply', { dir, id: 'pop-spring' });
    expect(bad.isError).toBe(true);
    expect(textOf(bad)).toMatch(/informe layer/);
    // a recipe with a generated preview reports where it is (local path and the MCP HTTP route)
    const pv = textOf(await call('motion_catalog_search', { query: 'toast', params: false }));
    if (fs.existsSync(path.join(ROOT, 'examples', 'out', 'catalog', 'toast.webp'))) expect(pv).toMatch(/prévia: .*toast\.webp \(HTTP: \/catalog\/toast\.webp\)/);
    const cam = await call('motion_apply', { dir, id: 'camera-push-in', params: { amount: 0.1 } });
    expect(cam.isError ?? false).toBe(false);
  } finally {
    await client.close();
  }
  const saved = cliJson('info', dir);
  expect(saved.scenes[0].layers.slice(0, 5).every((l: { name: string }) => l.name.startsWith('Forma'))).toBe(true);
  expect(cliJson('validate', dir)).toEqual({ ok: true });
});

test('MCP: procedurals — list, test with a stills sheet, refuse non-deterministic code, add with a layer', async () => {
  test.setTimeout(240_000);
  const dir = path.join(tmp(), 'proc.motion');
  cliJson('init', dir, '--aspect', '1:1', '--duration', '2');
  const CODE = `defineProcedural({ params: { n: { type: 'number', default: 20, min: 1, max: 100 } },
    draw(ctx, a) { ctx.fillStyle = '#F2C14E'; for (let i = 0; i < a.params.n; i++) { ctx.beginPath();
      ctx.arc(a.rand(i) * a.w, (a.rand(i, 1) * a.h + a.t * 200) % a.h, 10, 0, a.TAU); ctx.fill(); } } })`;
  const transport = new StdioClientTransport({ command: process.execPath, args: [BIN, 'mcp'], cwd: ROOT, stderr: 'pipe' });
  const client = new Client({ name: 'motionlabs-proc-test', version: '1.0.0' });
  await client.connect(transport);
  type R = { content: { type: string; text?: string; data?: string; mimeType?: string }[]; isError?: boolean };
  const call = async (name: string, args: Record<string, unknown>) => (await client.callTool({ name, arguments: args })) as R;
  const textOf = (r: R) => r.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
  try {
    expect(textOf(await call('procedural_list', { params: false }))).toMatch(/particles\.burst/);
    const ok = await call('procedural_test', { code: CODE, params: { n: 30 }, stills: true });
    expect(ok.isError ?? false).toBe(false);
    expect(textOf(ok)).toMatch(/é determinístico/);
    expect(ok.content.find((c) => c.type === 'image')?.mimeType).toBe('image/png');
    const bad = await call('procedural_test', { code: 'defineProcedural({ draw(ctx) { ctx.fillRect(Math.random(), 0, 1, 1) } })', stills: false });
    expect(bad.isError).toBe(true);
    expect(textOf(bad)).toMatch(/Math\.random/);
    const added = await call('procedural_add', { dir, name: 'teste.chuva', code: CODE, place: { params: { n: 40 } } });
    expect(textOf(added)).toMatch(/Camada .* criada/);
  } finally {
    await client.close();
  }
  expect(cliJson('validate', dir)).toEqual({ ok: true });
  const proj = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
  expect(proj.procedurals[0].name).toBe('teste.chuva');
  expect(proj.scenes[0].layers.at(-1).props).toMatchObject({ fn: 'teste.chuva', params: { n: 40 } });
});

test('MCP: components — list, preview an inline definition, add with an instance, refuse a broken one', async () => {
  test.setTimeout(240_000);
  const dir = path.join(tmp(), 'comp.motion');
  cliJson('init', dir, '--aspect', '9:16', '--duration', '3');
  const def = {
    name: 'selo', width: 320, height: 320, duration: 2, protectIn: 0.6, protectOut: 0,
    params: { label: { type: 'string', default: 'NOVO' }, color: { type: 'color', default: '#FF7A45' } },
    layers: [
      { type: 'shape', name: 'disco', x: 160, y: 160, props: { shape: 'ellipse', width: 260, height: 260, color: '{{params.color}}', cornerRadius: 0, strokeColor: '#ffffff', strokeWidth: 6 },
        keyframes: { scale: [{ id: 'k1', time: 0, value: 0, easing: { type: 'easeOut' } }, { id: 'k2', time: 0.6, value: 1, easing: { type: 'linear' } }] } },
      { type: 'text', name: 'texto', x: 160, y: 160, props: { content: '{{params.label}}', fontFamily: 'Inter', fontSize: 72, fontWeight: 800, lineHeight: 1, letterSpacing: 0, align: 'center', color: '#ffffff' } },
    ],
  };
  const transport = new StdioClientTransport({ command: process.execPath, args: [BIN, 'mcp'], cwd: ROOT, stderr: 'pipe' });
  const client = new Client({ name: 'motionlabs-comp-test', version: '1.0.0' });
  await client.connect(transport);
  type R = { content: { type: string; text?: string; mimeType?: string }[]; isError?: boolean };
  const call = async (name: string, args: Record<string, unknown>) => (await client.callTool({ name, arguments: args })) as R;
  const textOf = (r: R) => r.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
  try {
    expect(textOf(await call('component_list', { params: false }))).toMatch(/lower-third/);
    const prev = await call('component_preview', { def, params: { label: 'QA' } });
    expect(prev.isError ?? false).toBe(false);
    expect(prev.content.find((c) => c.type === 'image')?.mimeType).toBe('image/png');
    const added = await call('component_add', { dir, def, place: { params: { label: 'v2' } } });
    expect(textOf(added)).toMatch(/Instância .* criada/);
    const broken = await call('component_add', { dir, def: { ...def, name: 'ruim', layers: [{ type: 'text', props: { content: '{{params.zz}}' } }] } });
    expect(broken.isError).toBe(true);
    expect(textOf(broken)).toMatch(/placeholder sem parâmetro declarado/);
  } finally {
    await client.close();
  }
  expect(cliJson('validate', dir)).toEqual({ ok: true });
});

test('CLI render: grava o meta; repetido sem mudança não renderiza; --force refaz', async () => {
  test.setTimeout(240_000);
  const dir = path.join(tmp(), 'meta.motion');
  cliJson('init', dir, '--aspect', '16:9', '--duration', '1');
  const out = path.join(dir, 'exports', 'v.mp4'); expect(cliJson('render', dir, out).outPath).toBe(out);
  expect(fs.readdirSync(path.join(dir, '.motionlabs', 'renders')).filter((f) => f.endsWith('.meta.json'))).toHaveLength(1);
  const t0 = Date.now(); expect(cliJson('render', dir, out)).toMatchObject({ upToDate: true, outPath: out, status: 'done' });
  expect(Date.now() - t0).toBeLessThan(15_000); // sem abrir navegador
  expect(cli('render', dir, out, '--force')).toContain('MP4 (H.264):');
});
