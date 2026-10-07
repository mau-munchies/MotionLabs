// QA: mixagem de áudio — ducking (role voice/sfx), volume com keyframes, loudness, alignPeak e casos ruins.
// Usa projects/qa-audio.motion (música = longo.mp3, senoide 440 Hz) + voz.wav (1 kHz) e whoosh.wav (pico em 0.6 s) gerados aqui.
// Uso: node scripts/qa/audio-mix.mjs <pastaSaida> [soCaso]
import { readFileSync, writeFileSync, cpSync, rmSync, existsSync, mkdirSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
const [OUT, only] = process.argv.slice(2);
mkdirSync(OUT, { recursive: true });
const SRC = 'projects/qa-audio.motion';
const sh = (cmd, args) => { const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: 900000, maxBuffer: 1 << 26 }); return { ok: r.status === 0, out: (r.stdout || '') + (r.stderr || '') }; };
// fontes extras (uma vez)
if (!existsSync(`${OUT}/voz.wav`)) {
  sh('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', 'sine=f=1000:r=48000', '-t', '1.5', '-af', 'volume=0.5', `${OUT}/voz.wav`]);
  sh('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', "aevalsrc='0.9*exp(-((t-0.6)^2)/0.005)*sin(2*PI*2000*t)':s=48000", '-t', '1.2', `${OUT}/whoosh.wav`]);
}
const base = JSON.parse(readFileSync(`${SRC}/project.json`, 'utf8'));
if (!base.assets.find((a) => a.originalName === 'voz.wav')) {
  console.log(sh('node', ['bin/motionlabs.mjs', 'assets', SRC, `${OUT}/voz.wav`, `${OUT}/whoosh.wav`]).out.trim());
}
const p0 = JSON.parse(readFileSync(`${SRC}/project.json`, 'utf8'));
const id = (n) => p0.assets.find((a) => a.originalName === n)?.id;
const clip = (o) => ({ id: 'au_' + Math.random().toString(36).slice(2, 8), start: 0, offset: 0, volume: 1, fadeIn: 0, fadeOut: 0, ...o });
const music = (o = {}) => clip({ assetId: id('longo.mp3'), role: 'music', volume: 0.8, ...o });
const voice = (o = {}) => clip({ assetId: id('voz.wav'), role: 'voice', start: 1, ...o });
const kf = (t, v) => ({ id: 'k' + t, time: t, value: v, easing: { type: 'linear' } });
const cases = {
  'ducking padrão': { audio: [music(), voice()], audioMix: { ducking: {} } },
  'sem ducking (controle)': { audio: [music(), voice()] },
  'ducking amount 0': { audio: [music(), voice()], audioMix: { ducking: { amount: 0 } } },
  'voz sem música + ducking': { audio: [voice()], audioMix: { ducking: {} } },
  'volume keyframes 0→1': { audio: [music({ keyframes: { volume: [kf(0, 0), kf(2, 1)] } })] },
  'volume keyframes fora do clipe': { audio: [music({ duration: 1, keyframes: { volume: [kf(5, 0), kf(30, 1)] } })] },
  'loudness -14': { audio: [music({ volume: 0.1 })], loudness: -14 },
  'loudness sem áudio': { audio: [], loudness: -14 },
  'alignPeak sfx em 2.0': { audio: [clip({ assetId: id('whoosh.wav'), role: 'sfx', start: 2, alignPeak: true })] },
  'alignPeak sfx em 0.2 (pico antes do 0)': { audio: [clip({ assetId: id('whoosh.wav'), role: 'sfx', start: 0.2, alignPeak: true })] },
};
// nível por janela numa banda (dB): 440 Hz = música, 1000 Hz = voz
const band = (file, f, ss, t) => { const r = sh('ffmpeg', ['-v', 'info', '-ss', String(ss), '-t', String(t), '-i', file, '-vn', '-af', `bandpass=f=${f}:width_type=q:w=8,volumedetect`, '-f', 'null', '-']); return (r.out.match(/mean_volume: (-?[\d.]+|-inf) dB/) || [, '—'])[1]; };
const peakTime = (file) => { const raw = `${OUT}/tmp.raw`; sh('ffmpeg', ['-v', 'error', '-y', '-i', file, '-vn', '-ac', '1', '-ar', '48000', '-f', 's16le', raw]); if (!existsSync(raw)) return '—'; const b = readFileSync(raw); let m = 0, at = 0; for (let i = 0; i < b.length / 2; i++) { const v = Math.abs(b.readInt16LE(i * 2)); if (v > m) { m = v; at = i; } } rmSync(raw); return (at / 48000).toFixed(3) + ' s'; };
for (const [name, c] of Object.entries(cases)) {
  if (only && name !== only) continue;
  const slug = name.replace(/[^a-z0-9]+/gi, '-').replace(/-+$/, '');
  const dir = `projects/qa-mix-${slug}.motion`;
  rmSync(dir, { recursive: true, force: true });
  cpSync(SRC, dir, { recursive: true });
  const p = JSON.parse(readFileSync(`${dir}/project.json`, 'utf8'));
  p.audio = c.audio; if (c.audioMix) p.audioMix = c.audioMix; else delete p.audioMix;
  if (c.loudness !== undefined) p.settings.loudness = c.loudness; else delete p.settings.loudness;
  writeFileSync(`${dir}/project.json`, JSON.stringify(p, null, 1));
  const v = sh('node', ['bin/motionlabs.mjs', 'validate', dir]);
  const lint = sh('node', ['bin/motionlabs.mjs', 'lint', dir]);
  const out = `${OUT}/mix-${slug}.mp4`;
  rmSync(out, { force: true });
  const r = v.ok ? sh('node', ['bin/motionlabs.mjs', 'render', dir, out]) : { ok: false, out: 'pulado' };
  const loudLine = (r.out.match(/Loudness[^\n]*/) || [''])[0];
  let info = '';
  if (existsSync(out)) {
    const streams = sh('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,duration', '-of', 'csv=p=0', out]).out.trim().replace(/\n/g, ' | ');
    info = `streams: ${streams}`;
    if (/audio/.test(streams)) {
      info += `\n   música 440 Hz por s: ${[0, 1, 2, 3].map((s) => band(out, 440, s, 1)).join(' · ')}   voz 1 kHz por s: ${[0, 1, 2, 3].map((s) => band(out, 1000, s, 1)).join(' · ')}`;
      const lufs = (sh('ffmpeg', ['-v', 'info', '-i', out, '-vn', '-af', 'ebur128', '-f', 'null', '-']).out.match(/I:\s+(-?[\d.]+) LUFS/g) || []).pop();
      info += `\n   loudness medida: ${lufs || '—'}   pico em: ${peakTime(out)}`;
    }
  }
  console.log(`## ${name}\n   validate: ${v.out.trim().split('\n').slice(0, 2).join(' / ').slice(0, 260)}\n   lint: ${(lint.out.match(/\d+ erros, \d+ avisos, \d+ infos/) || [''])[0]} ${(lint.out.match(/(warn|info)\s+[\d.]+s\s+[a-z-]+[^\n]*audio[^\n]*/i) || [''])[0].slice(0, 160)}\n   render: ${r.ok ? 'ok' : r.out.trim().split('\n').slice(-2).join(' / ').slice(0, 260)} ${loudLine}\n   ${info}`);
}
