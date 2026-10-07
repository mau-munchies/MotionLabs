import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ease, frameSize, kf, layer, mergeKeys, motion, project, scene, svg, textAnim, transitions } from '../../src/sdk';
import { createProject, guessFontWeight, importAssets, importSvgString, readProject, validateProject, writeProject, projectJsonSchema } from '../../src/node/io';

const FIXTURE = path.resolve('tests/fixtures/test-image.png');
const tmpDir = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ml-sdk-'));

describe('sdk builders', () => {
  it('builds a valid project; scenes are sequential and durations derived', () => {
    const p = project({
      name: 't',
      aspect: '9:16',
      scenes: [
        scene('a', 2, [layer.text('Olá', { x: 540, y: 960, animate: textAnim.rise() })]),
        scene('b', 1.5, [layer.rect({ x: 1, y: 1, width: 10, height: 10, start: 0.5 })]),
      ],
    });
    expect(p.settings).toMatchObject({ width: 1080, height: 1920, durationSec: 3.5 });
    expect(p.scenes[1].start).toBe(2);
    expect(p.scenes[0].layers[0].duration).toBe(2); // until the scene ends
    expect(p.scenes[1].layers[0]).toMatchObject({ start: 0.5, duration: 1 });
    expect(validateProject(p).ok).toBe(true);
  });

  it('fromEnd places transition layers at the end of the scene', () => {
    const sc = scene('a', 2, [transitions.circle({ color: '#000', width: 100, height: 100, length: 0.4 })]);
    expect(sc.layers[0].start).toBeCloseTo(1.6, 9);
    expect(sc.layers[0].duration).toBeCloseTo(0.4, 9);
    const stripes = scene('b', 1, [transitions.stripes({ colors: ['#1', '#2', '#3'] as never, width: 100, height: 100 })]);
    expect(stripes.layers).toHaveLength(3);
    expect(stripes.layers.every((l) => Math.abs(l.start + l.duration - 1) < 1e-9)).toBe(true);
  });

  it('image keeps aspect ratio and can cover a box', () => {
    const asset = { id: 'as_1', originalName: 'a.png', relativePath: 'assets/a.png', type: 'image' as const, hash: 'x', width: 400, height: 200 };
    expect(layer.image(asset, { width: 100 }).props).toMatchObject({ width: 100, height: 50 });
    expect(layer.image(asset, { cover: { width: 1080, height: 1920 } }).props).toMatchObject({ width: 3840, height: 1920 });
    expect(() => layer.image('as_x')).toThrow(/width e height/);
  });

  it('mergeKeys combines recipes and later maps win on the same time', () => {
    const k = mergeKeys(motion.popIn(0, 0.5), motion.spin(2, 90), { scale: [kf(0, 0.5, ease.linear)] });
    expect(k.scale!.map((x) => [x.time, x.value])).toEqual([[0, 0.5], [0.5, 1]]);
    expect(k.rotation).toHaveLength(2);
  });

  it('textAnim presets accept overrides and out phases', () => {
    const a = textAnim.rise({ delay: 0.3, stagger: 0.01, out: textAnim.exitUp(), unit: 'word' });
    expect(a).toMatchObject({ unit: 'word', clip: true, in: { delay: 0.3, stagger: 0.01, y: 1.15 }, out: { y: -1.15 } });
    expect(textAnim.drop().order).toBe('random');
  });

  it('frameSize and svg generators', () => {
    expect(frameSize('4:5', 2)).toEqual({ width: 2160, height: 2700 });
    expect(svg.starburst('#f00')).toContain('<svg');
    expect(svg.waveStrip('#0f0')).toMatch(/width="2160" height="320"/);
  });

  it('project() throws readable errors for invalid input', () => {
    expect(() => project({ name: 'x', scenes: [] })).toThrow();
  });
});

describe('node io', () => {
  it('create → import (dedup, sizes, fonts) → write → read round trip', () => {
    const dir = path.join(tmpDir(), 'v.motion');
    createProject(dir, { aspect: '1:1', duration: 3 });
    expect(() => createProject(dir)).toThrow(/Já existe/);
    const [img] = importAssets(dir, [FIXTURE]);
    expect(img).toMatchObject({ type: 'image', width: 320, height: 200 });
    expect(importAssets(dir, [FIXTURE])[0].id).toBe(img.id);
    const svgAsset = importSvgString(dir, 'burst', svg.starburst('#123456', { size: 300 }));
    expect(svgAsset).toMatchObject({ type: 'svg', width: 300, height: 300 });
    expect(fs.existsSync(path.join(dir, svgAsset.relativePath))).toBe(true);

    const p = readProject(dir);
    p.scenes[0].layers.push(layer.image(img, { x: 10, y: 10, width: 160, duration: 3 }) as never);
    writeProject(dir, p);
    expect(readProject(path.join(dir, 'project.json')).scenes[0].layers).toHaveLength(1);
  });

  it('validation reports exact paths and broken references', () => {
    const p = project({ name: 'x', scenes: [scene('a', 1, [layer.image('as_missing', { width: 10, height: 10 })])] });
    const r = validateProject(p);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.issues[0]).toMatchObject({ path: 'scenes[0].layers[0].props.assetId' });
    const bad = validateProject({ ...p, settings: { ...p.settings, fps: -1 } });
    expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.issues.some((i) => i.path === 'settings.fps')).toBe(true);
  });

  it('guesses font weights from file names', () => {
    expect(guessFontWeight('Inter-Bold.ttf')).toBe(700);
    expect(guessFontWeight('fredoka-latin-600-normal.woff2')).toBe(600);
    expect(guessFontWeight('Brand-SemiBold.otf')).toBe(600);
    expect(guessFontWeight('Brand-ExtraBold.otf')).toBe(800);
    expect(guessFontWeight('Brand-Regular.otf')).toBe(400);
  });

  it('exports a JSON Schema that mentions every layer type', () => {
    const s = JSON.stringify(projectJsonSchema());
    for (const t of ['text', 'shape', 'image', 'cursor', 'animator', 'spring']) expect(s).toContain(t);
  });
});

describe('motion.popIn keeps a base scale (QA wave 4)', () => {
  it('pops to `scale` (positional or object form); default 1', () => {
    expect(motion.popIn(0.2).scale!.map((k) => k.value)).toEqual([0, 1]);
    expect(motion.popIn(0.2, 0.6, 0, ease.bouncy, 0.5).scale!.map((k) => k.value)).toEqual([0, 0.5]);
    const o = motion.popIn({ at: 0.3, scale: 0.4, spin: -20 });
    expect(o.scale!.map((k) => k.value)).toEqual([0, 0.4]);
    expect(o.scale![1].time).toBeCloseTo(0.9, 9);
    expect(o.rotation!.map((k) => k.value)).toEqual([-20, 0]);
  });
});
