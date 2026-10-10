// QA v1.1 — entrega do b1 (áudio): trilha com dropAt/resolveAt nas cenas, determinismo da trilha e beatCuts com keep.
// Uso: node bin/motionlabs.mjs run scripts/qa/v11-audio-b1.ts
import { createHash } from 'node:crypto';
import path from 'node:path';
import { beatCuts, createProject, generateMusic, musicAsset, readProject, writeProject } from '../../src/node';
import { layer, project, scene } from '../../src/sdk';

const dir = path.resolve('projects/qa-b1-audio.motion');
const durs = [3.6, 3.6, 3.6, 4.2];
const ids = ['gancho', 'reveal', 'prova', 'cta'];
const make = () => project({
  name: 'qa-b1', aspect: '9:16', background: '#111',
  scenes: ids.map((id, i) => ({ ...scene(id, durs[i], [layer.text(id.toUpperCase(), { x: 540, y: 960, size: 120, color: '#fff' })]), id })),
});
const out: Record<string, unknown> = {};
const ok = (name: string, pass: boolean, detail: unknown) => { out[name] = { pass, detail }; };
const rms = (a: Float32Array, sr: number, t0: number, t1: number) => {
  let s = 0, n = 0;
  for (let i = Math.max(0, Math.floor(t0 * sr)); i < Math.min(a.length, Math.floor(t1 * sr)); i++, n++) s += a[i] * a[i];
  return 20 * Math.log10(Math.sqrt(s / Math.max(1, n)) + 1e-9);
};

// 1. musicAsset com dropAt/resolveAt nas cenas: marcadores, grade e onde a energia muda
createProject(dir, { aspect: '9:16', overwrite: true });
writeProject(dir, make());
const m = musicAsset(dir, { style: 'tech', seed: 7, dropAt: 'scene:reveal', resolveAt: 'scene:cta' }).music;
const p1 = readProject(dir);
const [s2, s4] = [p1.scenes[1].start, p1.scenes[3].start];
const onGrid = (t: number) => { const k = (t - m.offset) / (60 / m.bpm); return Math.abs(k - Math.round(k)) * (60 / m.bpm); };
ok('drop na cena reveal', Math.abs(m.drop - s2) < 1 / 30, { drop: m.drop, sceneStart: s2, bpm: m.bpm, offset: m.offset, offGrid: onGrid(m.drop) });
ok('final na cena cta', Math.abs(m.resolveAt - s4) < 1 / 30, { resolveAt: m.resolveAt, sceneStart: s4, offGrid: onGrid(m.resolveAt) });
ok('markers drop/final', ['drop', 'final'].every((l) => p1.markers?.some((k) => k.label === l)), p1.markers);
ok('settings.beat = grade da trilha', p1.settings.beat?.bpm === m.bpm && p1.settings.beat?.offset === m.offset, p1.settings.beat);

// energia: 0,4 s antes × depois do drop (o groove cheio entra) e o golpe final
const g = generateMusic({ style: 'tech', seed: 7, duration: p1.settings.durationSec, dropAt: s2, resolveAt: s4 });
const sr = g.sampleRate;
ok('energia sobe no drop', rms(g.left, sr, g.drop + 0.05, g.drop + 0.45) - rms(g.left, sr, g.drop - 0.45, g.drop - 0.05) > 2,
  { antes: rms(g.left, sr, g.drop - 0.45, g.drop - 0.05).toFixed(1), depois: rms(g.left, sr, g.drop + 0.05, g.drop + 0.45).toFixed(1) });
ok('golpe no final', rms(g.left, sr, g.resolveAt, g.resolveAt + 0.15) > rms(g.left, sr, g.resolveAt - 0.3, g.resolveAt - 0.15),
  { antes: rms(g.left, sr, g.resolveAt - 0.3, g.resolveAt - 0.15).toFixed(1), golpe: rms(g.left, sr, g.resolveAt, g.resolveAt + 0.15).toFixed(1) });
ok('loudness', Math.abs(g.lufs - -14) < 0.5 && g.truePeakDb < -1, { lufs: g.lufs, truePeakDb: g.truePeakDb });

// 2. determinismo: mesma semente → mesmas amostras
const h = (r: { left: Float32Array; right: Float32Array }) => createHash('md5').update(Buffer.from(r.left.buffer)).update(Buffer.from(r.right.buffer)).digest('hex');
const g2 = generateMusic({ style: 'tech', seed: 7, duration: p1.settings.durationSec, dropAt: s2, resolveAt: s4 });
ok('determinismo', h(g) === h(g2), h(g));
// dropAt fora do vídeo / cena inexistente
for (const bad of [{ dropAt: 'scene:nada' }, { dropAt: 40 }, { resolveAt: -1 }] as const) {
  try { musicAsset(dir, { ...bad, add: false }); ok(`recusa ${JSON.stringify(bad)}`, false, 'aceitou'); } catch (e) { ok(`recusa ${JSON.stringify(bad)}`, true, (e as Error).message); }
}

// 3. beatCuts com keep: com a trilha em 124 BPM, os cortes de 3,6 s caem fora da batida
const tempoDir = path.resolve('projects/qa-b1-beat.motion');
createProject(tempoDir, { aspect: '9:16', overwrite: true });
writeProject(tempoDir, make());
musicAsset(tempoDir, { style: 'tech', seed: 7, bpm: 124 });
const free = beatCuts(tempoDir);
const kept = beatCuts(tempoDir, { keep: ['prova'] });
ok('keep: prova mantém 3,6 s', kept.scenes[2].duration === 3.6 && kept.scenes[2].kept, kept.scenes);
ok('keep: duração total igual', Math.abs(kept.scenes.reduce((s, c) => s + c.duration, 0) - 15) < 0.011, { free: free.scenes.map((s) => s.duration), kept: kept.scenes.map((s) => s.duration), notes: kept.notes });
ok('keep por número/nome', beatCuts(tempoDir, { keep: [3] }).scenes[2].duration === 3.6, null);
try { beatCuts(tempoDir, { keep: ['provaa'] }); ok('keep com erro de digitação recusado', false, 'aceitou'); } catch (e) { ok('keep com erro de digitação recusado', true, (e as Error).message); }
const all = beatCuts(tempoDir, { keep: [1, 2, 3, 4] });
ok('keep de tudo: nenhum corte e aviso', all.cuts.length === 0 && all.notes.some((n) => n.includes('protegidas')), all.notes);
const applied = beatCuts(tempoDir, { keep: ['prova'], apply: true });
const after = readProject(tempoDir);
ok('apply: projeto bate com o plano', after.scenes.every((s, i) => Math.abs(s.duration - applied.scenes[i].duration) < 0.011) && Math.abs(after.settings.durationSec - 15) < 0.011,
  after.scenes.map((s) => [s.id, s.start, s.duration]));

console.log(JSON.stringify(out, null, 2));
console.log(Object.values(out).every((v) => (v as { pass: boolean }).pass) ? 'TUDO OK' : 'FALHAS: ' + Object.entries(out).filter(([, v]) => !(v as { pass: boolean }).pass).map(([k]) => k).join(' | '));
