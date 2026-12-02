// Impressão digital do render e meta por render em .motionlabs/renders.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createProject, importAssets, readProject, writeProject } from '../../src/node';
import {
  canonicalJson,
  formatRenderLine,
  lastRenderMeta,
  readRenderMeta,
  renderFingerprint,
  renderMetaId,
  renderStatus,
  writeRenderMeta,
} from '../../src/node/renderMeta';

const dirs: string[] = [];
function tmpProject() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-rmeta-'));
  dirs.push(root);
  const dir = path.join(root, 'p.motion');
  createProject(dir, { name: 'Render' });
  return dir;
}
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

const opts = { format: 'mp4' as const };
const rename = (dir: string, n: string) => {
  const p = readProject(dir);
  p.scenes[0].name = n;
  writeProject(dir, p);
};

describe('renderMeta', () => {
  it('canonicalJson ordena chaves e ignora undefined', () => {
    expect(canonicalJson({ b: 1, a: { d: undefined, c: [2, { z: 1, y: 2 }] } })).toBe('{"a":{"c":[2,{"y":2,"z":1}]},"b":1}');
  });

  it('mesma entrada, mesma impressão; formatação não conta; projeto, formato, draft e asset no disco contam', () => {
    const dir = tmpProject();
    const svg = path.join(path.dirname(dir), 'a.svg');
    fs.writeFileSync(svg, '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>');
    const [asset] = importAssets(dir, [svg]);
    const a = renderFingerprint(dir, opts);
    expect(a).toMatch(/^[0-9a-f]{16}$/);
    const f = path.join(dir, 'project.json');
    fs.writeFileSync(f, JSON.stringify(JSON.parse(fs.readFileSync(f, 'utf8')), null, 4));
    expect(renderFingerprint(dir, opts)).toBe(a);
    expect(renderFingerprint(dir, { format: 'mp4', draft: true })).not.toBe(a);
    expect(renderFingerprint(dir, { format: 'gif' })).not.toBe(renderFingerprint(dir, { format: 'gif', gif: { fps: 10 } }));
    fs.writeFileSync(path.join(dir, asset.relativePath), '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"/>');
    const b = renderFingerprint(dir, opts);
    expect(b).not.toBe(a);
    rename(dir, 'Outra');
    expect(renderFingerprint(dir, opts)).not.toBe(b);
  });

  it('estado: none → current → gone → stale', () => {
    const dir = tmpProject();
    const out = path.join(dir, 'exports', 'v.mp4');
    expect(renderStatus(dir, out, opts).state).toBe('none');
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, 'video');
    writeRenderMeta(dir, {
      out, status: 'done', fingerprint: renderFingerprint(dir, opts), opts, width: 2, height: 2, fps: 30,
      durationSec: 1, frames: 30, startedAt: 1, finishedAt: 2, seconds: 1, bytes: 5,
    });
    expect(renderStatus(dir, out, opts).state).toBe('current');
    fs.writeFileSync(out, 'video2');
    expect(renderStatus(dir, out, opts).state).toBe('gone');
    fs.writeFileSync(out, 'video');
    rename(dir, 'X');
    expect(renderStatus(dir, out, opts).state).toBe('stale');
    expect(formatRenderLine(readRenderMeta(dir, out)!, 'stale', (s) => s)).toBe(
      `último export: ${out} · mp4 · desatualizado (o projeto mudou depois; render_video refaz)`,
    );
  });

  it('rendering e failed vêm antes de gone/stale; id é estável', () => {
    const dir = tmpProject();
    const out = path.join(dir, 'exports', 'v.mp4');
    const base = { out, fingerprint: 'x', opts, width: 2, height: 2, fps: 30, durationSec: 1, frames: 30, startedAt: 1 };
    writeRenderMeta(dir, { ...base, status: 'rendering' });
    expect(renderStatus(dir, out, opts).state).toBe('rendering');
    writeRenderMeta(dir, { ...base, status: 'error', failure: { code: 'X', phrase: 'p', action: 'a' } });
    const st = renderStatus(dir, out, opts);
    expect(st.state).toBe('failed');
    expect(formatRenderLine(st.meta!, 'failed', (s) => s)).toBe(`último export: ${out} · mp4 · falhou: X`);
    expect(renderMetaId(out)).toMatch(/^[0-9a-f]{12}$/);
    expect(renderMetaId(out)).toBe(renderMetaId(path.resolve(out)));
  });

  it('mantém só os 20 metas mais recentes; lastRenderMeta é o de maior startedAt', () => {
    const dir = tmpProject();
    for (let i = 1; i <= 22; i++) {
      writeRenderMeta(dir, {
        out: path.join(dir, 'exports', `v${i}.mp4`), status: 'done', fingerprint: 'f', opts, width: 2, height: 2, fps: 30,
        durationSec: 1, frames: 30, startedAt: i, bytes: null,
      });
    }
    const files = fs.readdirSync(path.join(dir, '.motionlabs', 'renders')).filter((f) => f.endsWith('.meta.json'));
    expect(files).toHaveLength(20);
    expect(lastRenderMeta(dir)!.startedAt).toBe(22);
  });
});
