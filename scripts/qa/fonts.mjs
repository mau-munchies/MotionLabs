// QA: fontes embutidas (src/render/bundledFonts.ts). Gera projects/qa-fonts.motion com uma linha por família/peso,
// incluindo pesos inexistentes (devem cair no mais próximo) e variações do nome. Uso: node scripts/qa/fonts.mjs [saida.png]
import { mkdirSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const [png] = process.argv.slice(2);
const cases = [
  ['Inter', 800], ['Anton', 400], ['Anton', 900], ['Bebas Neue', 400], ['Archivo Black', 400], ['Oswald', 300], ['Oswald', 700],
  ['Space Grotesk', 600], ['Playfair Display', 600], ['Playfair Display', 900], ['DM Serif Display', 400], ['Unbounded', 900],
  ['JetBrains Mono', 500], ['anton', 400], ["'Bebas Neue'", 400], ['FonteQueNaoExiste', 400],
];
const base = { visible: true, locked: false, start: 0, duration: 2, anchorX: 0, anchorY: 0.5, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {} };
const layers = cases.map(([family, weight], i) => ({ ...base, id: `f${i}`, name: `${family} ${weight}`, type: 'text', x: 40, y: 70 + i * 112,
  props: { content: `${family} ${weight} — Ágil 0123 ção`, fontFamily: family, fontSize: 64, fontWeight: weight, lineHeight: 1.1, letterSpacing: 0, align: 'left', color: '#ffffff' } }));
const dir = 'projects/qa-fonts.motion';
mkdirSync(dir, { recursive: true });
writeFileSync(`${dir}/project.json`, JSON.stringify({ version: 1, name: 'qa fonts', settings: { durationSec: 2, aspect: '9:16', width: 1080, height: 1920, fps: 30, background: '#10171c' }, scenes: [{ id: 's', name: 'A', start: 0, duration: 2, layers }], assets: [] }, null, 1));
const sh = (args) => { try { return execFileSync('node', ['bin/motionlabs.mjs', ...args], { encoding: 'utf8', timeout: 600000 }).trim(); } catch (e) { return 'ERRO: ' + ((e.stdout || '') + (e.stderr || '')).trim().split('\n').slice(0, 4).join(' / '); } };
console.log('validate:', sh(['validate', dir]).split('\n')[0]);
console.log('lint:', sh(['lint', dir]).split('\n').slice(0, 6).join('\n  '));
if (png) console.log('stills:', sh(['stills', dir, png, '--times', '1', '--columns', '1', '--width', '1080']));
