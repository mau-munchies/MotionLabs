// QA: áudio da camada de vídeo no export (rate 1/2/0.5, mudo, loop, remap, dentro de comp). Mede streams e frequência.
// Uso: node scripts/qa/video-audio.mjs <pastaSaida>
import { readFileSync, writeFileSync, cpSync, rmSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const [OUT] = process.argv.slice(2);
const SRC = 'projects/qa-video.motion';
const src = JSON.parse(readFileSync(`${SRC}/project.json`, 'utf8'));
const relogio = src.assets.find((a) => a.originalName === 'relogio.mp4').id; // tom de 880 Hz, 4 s
const base = { visible: true, locked: false, start: 0, duration: 4, anchorX: 0.5, anchorY: 0.5, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {} };
const vid = (props, keys) => ({ ...base, id: 'v', name: 'v', type: 'video', x: 540, y: 960, keyframes: keys || {}, props: { assetId: relogio, width: 320, height: 240, trimIn: 0, playbackRate: 1, loop: false, volume: 1, muted: false, time: 0, ...props } });
const cases = {
  'rate 1': [vid({})],
  'rate 2': [vid({ playbackRate: 2 })],
  'rate 0.5': [vid({ playbackRate: 0.5 })],
  'mudo': [vid({ muted: true })],
  'loop trim 3': [vid({ loop: true, trimIn: 3 })],
  'remap': [vid({}, { 'props.time': [{ id: 'a', time: 0, value: 2, easing: { type: 'linear' } }, { id: 'b', time: 4, value: 0, easing: { type: 'linear' } }] })],
};
const sh = (cmd, args) => { try { return execFileSync(cmd, args, { encoding: 'utf8', stdio: 'pipe', timeout: 900000 }); } catch (e) { return 'ERRO: ' + ((e.stdout || '') + (e.stderr || '')).trim().split('\n').slice(0, 3).join(' / '); } };
const freq = (file) => { const raw = `${OUT}/tmp.raw`; sh('ffmpeg', ['-v', 'error', '-y', '-i', file, '-vn', '-ac', '1', '-ar', '48000', '-f', 's16le', raw]); if (!existsSync(raw)) return '—'; const b = readFileSync(raw); const n = Math.min(b.length / 2, 48000); let z = 0, prev = 0; for (let i = 0; i < n; i++) { const v = b.readInt16LE(i * 2); if ((v < 0) !== (prev < 0)) z++; prev = v; } rmSync(raw); return `${Math.round(z / 2 / (n / 48000))} Hz no 1º s`; };
for (const [name, layers] of Object.entries(cases)) {
  const dir = `projects/qa-vaudio-${name.replace(/[^a-z0-9]+/gi, '-')}.motion`;
  rmSync(dir, { recursive: true, force: true });
  cpSync(SRC, dir, { recursive: true });
  const p = { ...src, comps: [], scenes: [{ id: 's', name: 'A', start: 0, duration: 4, layers }], audio: [] };
  writeFileSync(`${dir}/project.json`, JSON.stringify(p, null, 1));
  const out = `${OUT}/va-${name.replace(/[^a-z0-9]+/gi, '-')}.mp4`;
  if (existsSync(out)) rmSync(out);
  const r = sh('node', ['bin/motionlabs.mjs', 'render', dir, out]).trim().split('\n').slice(-1)[0];
  const streams = existsSync(out) ? sh('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,duration', '-of', 'csv=p=0', out]).trim().replace(/\n/g, ' | ') : '';
  console.log(`## ${name}: ${r.slice(0, 120)}\n   ${streams}${/audio/.test(streams) ? ' | ' + freq(out) : ''}`);
}
