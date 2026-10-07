// QA: render com trilhas variadas (mais longa/curta que o vídeo, offset/start/duration, fades, mudo, volume 0)
// e inspeção do MP4 com ffprobe/ffmpeg (duração dos streams e nível por trecho).
// Uso: node scripts/qa/audio-render.mjs <pastaSaida> [soCaso]
import { readFileSync, writeFileSync, cpSync, rmSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const [OUT, only] = process.argv.slice(2);
const SRC = 'projects/qa-audio.motion';
const base = JSON.parse(readFileSync(`${SRC}/project.json`, 'utf8'));
const id = (name) => base.assets.find((a) => a.originalName === name)?.id;
const clip = (o) => ({ id: 'au_' + Math.random().toString(36).slice(2, 8), start: 0, offset: 0, volume: 1, fadeIn: 0, fadeOut: 0, ...o });
const cases = {
  'sem áudio': [],
  'longo (20 s) em vídeo de 4 s': [clip({ assetId: id('longo.mp3') })],
  'curto (1 s) em vídeo de 4 s': [clip({ assetId: id('curto.ogg') })],
  'start 1 offset 2 duration 1.5': [clip({ assetId: id('longo.mp3'), start: 1, offset: 2, duration: 1.5 })],
  'fades maiores que o clipe': [clip({ assetId: id('curto.ogg'), fadeIn: 3, fadeOut: 3 })],
  'mudo': [clip({ assetId: id('longo.mp3'), muted: true })],
  'volume 0': [clip({ assetId: id('longo.mp3'), volume: 0 })],
  'offset além do fim do arquivo': [clip({ assetId: id('curto.ogg'), offset: 30 })],
  'start depois do fim do vídeo': [clip({ assetId: id('longo.mp3'), start: 10 })],
  'dois clipes sobrepostos': [clip({ assetId: id('longo.mp3'), volume: 0.5 }), clip({ assetId: id('clique120.m4a'), start: 0.5 })],
  'asset inexistente': [clip({ assetId: 'as_naoexiste' })],
  'asset de imagem como áudio': null,
  'asset corrompido': [clip({ assetId: id('corrompido.mp3') })],
};
const sh = (cmd, args) => { try { return execFileSync(cmd, args, { encoding: 'utf8', stdio: 'pipe', timeout: 400000 }); } catch (e) { return `ERRO(${e.status ?? 'KILLED'}): ` + ((e.stdout || '') + (e.stderr || '')).trim().split('\n').slice(0, 3).join(' / ').slice(0, 300); } };
const level = (file, ss, t) => { const o = sh('ffmpeg', ['-v', 'info', '-ss', String(ss), '-t', String(t), '-i', file, '-vn', '-af', 'volumedetect', '-f', 'null', '-']); const m = o.match(/mean_volume: (-?[\d.]+|-inf) dB/); return m ? m[1] : '—'; };
for (const [name, audio] of Object.entries(cases)) {
  if (only && name !== only) continue;
  const slug = name.replace(/[^a-z0-9]+/gi, '-').replace(/-+$/, '');
  const dir = `projects/qa-audio-${slug}.motion`;
  rmSync(dir, { recursive: true, force: true });
  cpSync(SRC, dir, { recursive: true });
  const p = JSON.parse(readFileSync(`${dir}/project.json`, 'utf8'));
  if (audio === null) {
    cpSync('tests/fixtures/test-image.png', `${dir}/img.png`);
    const imgId = sh('node', ['bin/motionlabs.mjs', 'assets', dir, `${dir}/img.png`]).trim().split(/\s+/)[0];
    p.assets = JSON.parse(readFileSync(`${dir}/project.json`, 'utf8')).assets;
    p.audio = [clip({ assetId: imgId })];
  } else p.audio = audio;
  writeFileSync(`${dir}/project.json`, JSON.stringify(p, null, 2));
  const v = sh('node', ['bin/motionlabs.mjs', 'validate', dir]).split('\n').slice(0, 2).join(' / ');
  const out = `${OUT}/au-${slug}.mp4`;
  if (existsSync(out)) rmSync(out);
  const r = sh('node', ['bin/motionlabs.mjs', 'render', dir, out]).trim().split('\n').slice(-1)[0];
  let info = '';
  if (existsSync(out)) {
    const streams = sh('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,duration', '-of', 'csv=p=0', out]).trim().replace(/\n/g, ' | ');
    const hasAudio = /audio/.test(streams);
    info = `streams: ${streams}` + (hasAudio ? ` | nível dB 0–1s ${level(out, 0, 1)} · 1–2s ${level(out, 1, 1)} · 2–3s ${level(out, 2, 1)} · 3–4s ${level(out, 3, 1)}` : '');
  }
  console.log(`## ${name}\n  validate: ${v.slice(0, 250)}\n  render: ${r.slice(0, 250)}\n  ${info}`);
}
