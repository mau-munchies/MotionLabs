/**
 * Curated starting projects for "Novo projeto → Projeto pronto": complete, polished pieces with neutral copy and the
 * editable parts obvious (scene names, named texts, components with params). Regenerate them with:
 *   node bin/motionlabs.mjs run scripts/templates.ts [id…] [-- --check]
 * --check only builds, validates and lints (nothing written). Output: examples/projects/<id>[-<formato>].motion
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { applyRecipe } from '../src/catalog';
import { lintProject } from '../src/node/lint';
import type { Aspect } from '../src/model/schema';
import {
  audioTrack, bar, beat, beatPulse, comp, createProject, ease, encodeWav, importAssets, kf, layer, mergeKeys, motion, onBeats,
  project, readAnalysis, scene, synthBeat, textAnim, validateProject, writeProject, type LayerSpec, type Project,
} from '../src/node';

const ROOT = path.resolve(import.meta.dirname, '..');
const OUT = path.join(ROOT, 'examples', 'projects');
type Format = Exclude<Aspect, 'custom'>;
const SUFFIX: Record<Format, string> = { '9:16': '', '1:1': '-quadrado', '4:5': '-retrato', '16:9': '-horizontal' };

/**
 * a scene list + the recipes that fill it: [scene index, recipe id, params, start (s of the scene)] — or
 * [scene index, () => layers] for a hand-made layout (added on top of what is there, under later steps)
 */
type Step = [number, string, Record<string, unknown>?, number?] | [number, () => LayerSpec[]];
function build(name: string, aspect: Format, scenes: [string, number][], steps: Step[], extra: { background?: string; comps?: Parameters<typeof project>[0]['comps'] } = {}): Project {
  const p = project({ name, aspect, background: extra.background ?? '#111318', comps: extra.comps, scenes: scenes.map(([n, d]) => scene(n, d, [])) });
  for (const [si, id, params, at] of steps as [number, string | (() => LayerSpec[]), Record<string, unknown>?, number?][]) {
    if (typeof id === 'function') p.scenes[si].layers.push(...scene('·', p.scenes[si].duration, id()).layers);
    else applyRecipe(p, id, params ?? {}, { scene: si, ...(at !== undefined ? { at } : {}) });
  }
  return p;
}

// ---------- palettes (neutral, high contrast) ----------
const INK = '#111318';
const NAVY = '#14213D';
const PAPER = '#F5F1E8';
const AMBER = '#F2C14E';
const CORAL = '#FF5A36';
const TEAL = '#7BDCB5';
const BLUE = '#3A5FA8';

interface Template {
  id: string;
  name: string;
  formats: Format[];
  make(aspect: Format, dir: string): Project;
}

/**
 * Event agenda laid out for the format (not a portrait component scaled down): portrait = heading on top and four tall
 * rows filling the frame; landscape = two columns, heading on the left and the rows on the right. `current` (0-based)
 * sits on a card. Texts stay at or above the lint minimum for the format.
 */
function agenda(aspect: Format, rows: [string, string][], o: { kicker: string; title: string; place: string; current: number }): LayerSpec[] {
  const wide = aspect === '16:9';
  const left = { align: 'left' as const, anchorX: 0 };
  const g = wide
    ? { x: 150, kicker: 40, kickerY: 330, title: 96, titleY: 470, place: 44, placeY: 650, rx: 1060, rw: 720, ry: 270, step: 180, time: 64, label: 52, labelX: 1270 }
    : { x: 100, kicker: 60, kickerY: 300, title: 104, titleY: 470, place: 60, placeY: 650, rx: 100, rw: 880, ry: 860, step: 240, time: 92, label: 68, labelX: 410 };
  const out: LayerSpec[] = [
    layer.text(o.kicker, { name: 'Programação · rótulo', x: g.x, y: g.kickerY, size: g.kicker, weight: 800, color: AMBER, letterSpacing: 0.12, ...left, keys: mergeKeys(motion.fadeIn(0.1, 0.4), motion.slideIn(g.x, g.kickerY, -30, 0, 0.1, 0.5)) }),
    layer.text(o.title, { name: 'Programação · título', x: g.x, y: g.titleY, size: g.title, weight: 800, color: PAPER, lineHeight: 1.05, ...left,
      animate: textAnim.rise({ delay: 0.2, stagger: 0.02 }), keys: { scale: [kf(0.8, 1, ease.linear), kf(4.5, 1.04)] } }),
    layer.text(o.place, { name: 'Programação · local', x: g.x, y: g.placeY, size: g.place, weight: 500, color: PAPER, opacity: 0.75, ...left, keys: { opacity: [kf(0.55, 0, ease.out), kf(0.95, 0.75)] } }),
  ];
  if (wide)
    out.push(layer.rect({ name: 'Divisória', x: 990, y: 540, width: 3, height: 620, color: '#FFFFFF', opacity: 0.18, keys: { scaleY: [kf(0.15, 0, ease.expoOut), kf(0.9, 1)] } }));
  rows.forEach(([time, label], i) => {
    const y = g.ry + i * g.step;
    const at = 0.45 + i * 0.16;
    const now = i === o.current;
    if (now)
      out.push(layer.rect({ name: `Etapa ${i + 1} · destaque`, x: g.rx - 30 + (g.rw + 60) / 2, y, width: g.rw + 60, height: g.step * 0.82, radius: 24, color: '#1F3260',
        keys: mergeKeys(motion.fadeIn(at, 0.4), { scaleX: [kf(at, 0.94, ease.expoOut), kf(at + 0.5, 1)] }) }));
    else
      out.push(layer.rect({ name: `Etapa ${i + 1} · linha`, x: g.rx, y: y + g.step * 0.5, anchorX: 0, width: g.rw, height: 3, color: '#FFFFFF', opacity: 0.16,
        keys: { scaleX: [kf(at, 0, ease.expoOut), kf(at + 0.6, 1)] } }));
    out.push(
      layer.text(time, { name: `Etapa ${i + 1} · horário`, x: g.rx, y, size: g.time, weight: 800, color: AMBER, ...left,
        keys: mergeKeys(motion.fadeIn(at + 0.05, 0.35), motion.slideIn(g.rx, y, 0, 24, at + 0.05, 0.45)) }),
      layer.text(label, { name: `Etapa ${i + 1} · nome`, x: g.labelX, y, size: g.label, weight: now ? 800 : 600, color: PAPER, ...left,
        keys: mergeKeys(motion.fadeIn(at + 0.12, 0.35), motion.slideIn(g.labelX, y, 30, 0, at + 0.12, 0.45)) }),
    );
  });
  return out;
}


const TEMPLATES: Template[] = [
  {
    id: 'lancamento-produto', name: 'Lançamento de produto', formats: ['9:16', '16:9'],
    make: (aspect) => {
      const p = build('Lançamento de produto', aspect, [['Gancho', 3.2], ['Produto', 4], ['Benefícios', 4.4], ['Chamada', 4.4]], [
        [0, 'hook-kinetic', { line1: 'Chegou o', line2: 'jeito mais', line3: 'simples de criar', background: INK, color: PAPER, accent: CORAL }],
        [0, 'circle-cover', { color: NAVY }],
        [1, 'product-hero', { title: 'Seu Produto', subtitle: 'feito para durar', background: NAVY, glow: AMBER, color: PAPER }],
        [1, 'zoom-through', { color: INK, ring: AMBER }],
        [2, 'feature-grid', { title: 'Por que você vai amar', items: 'Rápido|Leve|Durável|Do seu jeito', background: INK, card: '#1D2129', color: PAPER, accent: CORAL }],
        [2, 'bar-cover', { color: INK }],
        [3, 'cta-final', { brand: 'Sua Marca', tagline: 'feito para o seu dia', cta: 'Compre agora', url: 'suamarca.com', background: INK, color: PAPER, accent: CORAL, ink: INK }],
      ]);
      return p;
    },
  },
  {
    id: 'app-saas', name: 'Lançamento de app', formats: ['9:16'],
    make: (aspect) => {
      // the app screen inside the phone: a composition the phone-frame component shows (screenComp)
      const W = 564;
      const H = 1204;
      const card = (i: number, title: string, color: string) => [
        layer.rect({ name: `Card ${i + 1}`, x: W / 2, y: 330 + i * 190, width: W - 64, height: 160, radius: 26, color: '#FFFFFF', keys: mergeKeys(motion.fadeIn(0.5 + i * 0.18, 0.4), motion.slideIn(W / 2, 330 + i * 190, 0, 60, 0.5 + i * 0.18, 0.5)) }),
        layer.rect({ name: `Card ${i + 1} · cor`, x: 70, y: 330 + i * 190, width: 12, height: 110, radius: 6, color, keys: motion.fadeIn(0.6 + i * 0.18, 0.4) }),
        layer.text(title, { name: `Card ${i + 1} · texto`, x: W / 2 + 10, y: 330 + i * 190, size: 38, weight: 700, color: NAVY, keys: motion.fadeIn(0.65 + i * 0.18, 0.4) }),
      ];
      const screen = comp('Tela do app', { width: W, height: H, duration: 5, id: 'cp_tela' }, [
        layer.rect({ name: 'Fundo da tela', x: W / 2, y: H / 2, width: W, height: H, color: '#F4F5F8' }),
        layer.text('Hoje', { name: 'Título da tela', x: W / 2, y: 160, size: 64, weight: 800, color: NAVY, animate: textAnim.rise({ delay: 0.3 }) }),
        ...card(0, 'Reunião de equipe · 9h', BLUE),
        ...card(1, 'Foco: projeto novo · 11h', CORAL),
        ...card(2, 'Academia · 18h', TEAL),
        layer.procedural('chart.bars', { name: 'Gráfico da semana', x: W / 2, y: 1000, width: W - 80, height: 220, params: { values: [3, 5, 4, 7, 6], labels: 'S|T|Q|Q|S', color: BLUE, highlight: 3, highlightColor: CORAL, delay: 1.3, labelLines: 1 } }),
      ]);
      return build('Lançamento de app', aspect, [['Problema', 3.4], ['App', 5], ['Resultado', 4.2], ['Chamada', 4.4]], [
        [0, 'gradient-shift', { from: NAVY, to: '#3B1F4A' }],
        [0, 'kinetic-stack', { lines: 'SUA AGENDA\nSEMPRE\nLOTADA?', color: PAPER, accent: CORAL, highlight: 3 }],
        // the stack lands at ~1 s: the agenda keeps filling up under it, so the hook is never still (hook-static)
        [0, 'counter', { from: 9, to: 37, suffix: ' tarefas', duration: 1.4, size: 96, color: CORAL, y: 0.8 }, 0.85],
        [0, 'camera-push-in', { amount: 0.1 }],
        [0, 'clock-wipe', { color: '#1B2233' }],
        [1, 'phone-mockup', { screenComp: 'cp_tela', frame: '#0B0F19', tilt: -6, float: 14, fit: 0.86, length: 5 }],
        [1, 'shape-morph', { color: INK }],
        [2, 'stat-counter', { to: 38, prefix: '+', suffix: '%', label: 'mais tempo livre por semana', color: PAPER, accent: TEAL, y: 0.3 }],
        // the scene's number is the "+38%" above: the bars are illustrative, so no value label (one number per piece)
        [2, 'bar-grow', { values: '30, 42, 55, 70, 100', color: '#A7ADB8', accent: TEAL, width: 0.78, height: 0.28, y: 0.7, counter: false }],
        [2, 'circle-cover', { color: INK }],
        [3, 'cta-final', { brand: 'Seu App', tagline: 'sua semana no lugar', cta: 'Baixe grátis', url: 'seuapp.com', background: INK, color: PAPER, accent: TEAL, ink: INK }],
      ], { background: '#1B2233', comps: [screen] });
    },
  },
  {
    id: 'depoimentos', name: 'Depoimentos e prova social', formats: ['9:16', '1:1'],
    make: (aspect) =>
      build('Depoimentos e prova social', aspect, [['Nota', 3.8], ['Depoimento', 4.4], ['Avaliação', 4.6], ['Assinatura', 3.6]], [
        [0, 'social-proof', { rating: '4,9', line: 'mais de 10 mil clientes satisfeitos', background: INK, color: PAPER, star: AMBER }],
        // the rating lands at ~1.1 s: a new review arrives right after, so the hook never sits still (hook-static)
        [0, 'toast', { title: 'Nova avaliação', body: '"Recomendo!"', icon: AMBER, card: PAPER, ink: INK, y: 0.12, hold: 1.7 }, 1.1],
        [0, 'circle-cover', { color: NAVY }],
        [1, 'testimonial-quote', { quote: 'Mudou a forma como eu trabalho', author: 'Nome do Cliente, Cargo', background: NAVY, color: PAPER, accent: AMBER }],
        [1, 'bar-cover', { color: '#1D2A4A' }],
        [2, 'gradient-shift', { from: '#1D2A4A', to: NAVY }],
        [2, 'review-card-proof', { quote: 'Atendimento impecável e resultado acima do esperado.', author: 'Nome do Cliente', handle: '@cliente', length: 4.6 }],
        [2, 'circle-cover', { color: INK }],
        [3, 'signature-end', { brand: 'Sua Marca', slogan: 'a confiança de quem usa', url: 'suamarca.com', background: INK, color: PAPER, accent: AMBER }],
      ]),
  },
  {
    id: 'promo-contagem', name: 'Promoção com contagem', formats: ['9:16'],
    make: (aspect) => {
      const p = build('Promoção com contagem', aspect, [['Oferta', 4.4], ['Contagem', 5], ['Chamada', 4.4]], [
        [0, 'gradient-shift', { from: '#3B1F4A', to: '#6A2148' }],
        [0, 'blur-tracking-in', { text: 'OFERTA', size: 150, y: 0.22, color: PAPER }],
        [0, 'price-tag-drop', { old: '199,90', price: '129,90', badge: '-35%', posY: 0.58, length: 4.4 }],
        // the tag lands at ~1.7 s: a slow push carries the scene to the cut (pacing)
        [0, 'camera-push-in', { amount: 0.08 }],
        [0, 'stripes-cover', { a: AMBER, b: CORAL, c: INK, angle: -12 }],
        [1, 'countdown-launch', { from: 3, go: 'AGORA', label: 'ACABA EM', color: CORAL, text: PAPER, length: 5 }],
        [1, 'whip', { color: '#3B1F4A', streak: AMBER }],
        [2, 'gradient-shift', { from: '#3B1F4A', to: INK }],
        // the title is whole from the first frame (it only settles): the cover opens on a finished call, not on bare background
        // a card of the piece's plum behind the call, there from frame 0 (the first frame is never bare background)
        [2, () => [layer.rect({ name: 'Cartão da chamada', x: 540, y: 935, width: 900, height: 730, radius: 64, color: '#6A2148' })]],
        [2, () => [layer.text('Só hoje', { name: 'Título · Só hoje', x: 540, y: 750, size: 120, weight: 800, color: PAPER, fit: { width: 907 },
          keys: { scale: [kf(0.06, 0.9, ease.expoOut), kf(0.45, 1)] } })]],
        // the last frame keeps the button whole (final-frame-fade)
        [2, 'cta-button-click', { label: 'Garantir oferta →', posY: 0.6, length: 4.4, exit: false }],
        // the call stays (the ✓ confirms beside it): a slow push keeps the end alive (pacing)
        [2, 'camera-push-in', { amount: 0.06 }],
      ], { background: INK });
      return p;
    },
  },
  {
    id: 'reel-batida', name: 'Reel no ritmo da batida', formats: ['9:16'],
    make: (aspect, dir) => {
      // a synthetic 120 BPM groove (replace it with your track: import it and run `motionlabs audio analyze --set-beat`)
      const SECONDS = 8;
      const wav = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ml-tpl-beat-')), 'batida-120.wav');
      const { samples, sampleRate } = synthBeat({ bpm: 120, seconds: SECONDS, offset: 0.25 });
      fs.writeFileSync(wav, encodeWav(samples, sampleRate));
      const [song] = importAssets(dir, [wav]);
      const a = readAnalysis(dir, song);
      const grid = a?.hasBeat ? { bpm: a.bpm, offset: a.offset, beatsPerBar: a.beatsPerBar } : { bpm: 120, offset: 0.25, beatsPerBar: 4 };
      const { width: Wd, height: Hd } = { width: aspect === '16:9' ? 1920 : 1080, height: aspect === '16:9' ? 1080 : 1920 };
      const colors = [INK, NAVY, '#3B1F4A', '#0E3B43'];
      const bars = Math.floor((SECONDS - grid.offset) / (60 / grid.bpm) / grid.beatsPerBar);
      const bg = layer.rect({
        name: 'Fundo (muda a cada compasso)', x: Wd / 2, y: Hd / 2, width: Wd * 1.3, height: Hd * 1.3, color: colors[0],
        keys: { color: Array.from({ length: bars + 1 }, (_, i) => kf(Math.max(0, bar(i, grid) - 1 / 30), colors[i % colors.length], ease.hold)) },
      });
      const words = ['SENTE', 'O', 'RITMO', 'DA', 'SUA', 'MARCA'];
      const wordLayers = words.map((w, i) => {
        // the first word is on frame 0 (the hook never opens on the bare background), the rest land on the beat
        const t = i === 0 ? 0 : beat(i * 2, grid);
        const until = beat(i * 2 + 2, grid) - 0.02;
        return layer.text(w, {
          name: `Palavra ${i + 1}`, x: Wd / 2, y: Hd * 0.42, size: 230, weight: 900, color: PAPER, start: t, duration: until - t,
          animate: textAnim.pop({ duration: 0.25, stagger: 0.02 }),
        });
      });
      const finalT = beat(words.length * 2, grid);
      // `fit`: measured with the font, so it fits the safe area even at the beat pulse's 1.08 peak — and keeps fitting
      // when the brand is swapped for a longer one (QA P2-28: "MOTIONLABS STUDIO" overflowed both sides)
      const title = layer.text('SUA MARCA', {
        name: 'Título final', x: Wd / 2, y: Hd * 0.42, size: 170, fit: { width: Math.round((Wd * 0.9) / 1.08) }, weight: 900, color: AMBER, start: finalT,
        animate: textAnim.center({ delay: 0 }), keys: beatPulse(grid, { from: 0, to: Math.max(0.5, SECONDS - finalT - 1), peak: 1.08 }),
      });
      const bursts = onBeats(grid, { to: SECONDS - 0.6, every: 2, nudge: -1 / 30 }).map((t, i) =>
        layer.procedural('particles.burst', { name: `Explosão ${i + 1}`, x: Wd / 2, y: Hd * 0.42, width: Wd, height: Hd * 0.8, start: Math.max(0, t), duration: 1.1, seed: i + 1, params: { count: 40, speed: 1000, colors: [AMBER, CORAL, TEAL, PAPER] } }));
      const cam = layer.camera({ name: 'Câmera (pulsa na batida)', keys: { zoom: onBeats(grid, { to: SECONDS - 1.2 }).flatMap((t) => [kf(t, 1.04, ease.expoOut), kf(t + 0.3, 1, ease.inOut)]) } });
      const hud = layer.text('@suamarca', { name: 'Assinatura (fixa na tela)', x: Wd / 2, y: Hd * 0.9, size: 56, weight: 700, color: PAPER, opacity: 0.85 });
      const p = project({
        name: 'Reel no ritmo da batida', aspect, background: INK, assets: [song], audio: [audioTrack(song, { fadeOut: 0.5 })], beat: grid,
        scenes: [scene('Batida', SECONDS, [bg, ...bursts, ...wordLayers, title, hud, cam])],
      });
      // the signature stays still while the camera pulses
      (p.scenes[0].layers.find((l) => l.name.startsWith('Assinatura')) as { parallax?: number }).parallax = 0;
      return p;
    },
  },
  {
    id: 'citacao', name: 'Citação em tipografia cinética', formats: ['9:16', '1:1'],
    make: (aspect) =>
      build('Citação em tipografia cinética', aspect, [['Citação', 7]], [
        [0, 'mesh-gradient-bg', { background: NAVY, a: '#3B1F4A', b: '#0E3B43', c: BLUE, d: '#6A2148', speed: 0.1 }],
        [0, 'color-per-word', { text: 'Feito é melhor\ndo que perfeito.', size: 112, color: PAPER, accent: AMBER, y: 0.45 }],
        [0, 'text-rise-letters', { text: '— Seu Nome', size: 60, weight: 600, color: PAPER, y: 0.66 }, 1.6],
        [0, 'camera-push-in', { amount: 0.12 }],
      ], { background: NAVY }),
  },
  {
    id: 'evento', name: 'Anúncio de evento', formats: ['9:16', '16:9'],
    make: (aspect) => {
      // the date card: same composition, type sized for the format (16:9 used the portrait sizes)
      const wide = aspect === '16:9';
      return build('Anúncio de evento', aspect, [['Data', 4.6], ['Programação', 4.6], ['Inscrição', 4.4]], [
        [0, 'dot-grid-bg', { peak: AMBER, valley: BLUE, mode: 'ripple', opacity: 0.35 }],
        [0, 'blur-tracking-in', { text: 'GUARDE A DATA', size: wide ? 110 : 90, y: wide ? 0.24 : 0.28, color: PAPER }],
        [0, 'text-rise-letters', { text: '12.11', size: wide ? 320 : 260, y: 0.47, color: AMBER }, 0.5],
        [0, 'text-word-by-word', { text: 'Auditório Central · 19h', size: wide ? 76 : 64, y: wide ? 0.72 : 0.64, color: PAPER }, 1],
        [0, 'camera-push-in', { amount: 0.1 }],
        [0, 'blinds', { color: NAVY, count: 8 }],
        [1, () => agenda(aspect, [['19h', 'Abertura'], ['19h30', 'Palestras'], ['21h', 'Networking'], ['22h', 'Encerramento']],
          { kicker: 'PROGRAMAÇÃO', title: 'Uma noite para\nse conectar', place: '12.11 · Auditório Central', current: 1 })],
        [1, 'doors', { color: INK, seam: AMBER }],
        [2, 'cta-final', { brand: 'Seu Evento', tagline: 'vagas limitadas', cta: 'Inscreva-se', url: 'seuevento.com', background: INK, color: PAPER, accent: AMBER, ink: INK }],
      ], { background: NAVY });
    },
  },
  {
    id: 'vinheta-logo', name: 'Vinheta de logo (4 s)', formats: ['9:16', '16:9', '1:1'],
    make: (aspect) =>
      build('Vinheta de logo', aspect, [['Vinheta', 4]], [
        [0, 'bokeh-bg', { color: AMBER, count: 30, opacity: 0.25 }],
        [0, 'logo-sting-end', { name: 'Sua Marca', tagline: 'sua frase aqui', color: NAVY, text: '#FFF4E0', length: 4, exit: false }],
      ], { background: INK }),
  },
];

// ---------- main ----------
const args = process.argv.slice(2);
const check = args.includes('--check');
const only = args.filter((a) => !a.startsWith('--'));
const list = only.length ? TEMPLATES.filter((t) => only.includes(t.id)) : TEMPLATES;
let failed = 0;
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-templates-'));
for (const t of list)
  for (const aspect of t.formats) {
    const id = `${t.id}${SUFFIX[aspect]}`;
    const dir = check ? path.join(scratch, `${id}.motion`) : path.join(OUT, `${id}.motion`);
    createProject(dir, { name: t.name, aspect, overwrite: true });
    const p = t.make(aspect, dir);
    const v = validateProject(JSON.parse(JSON.stringify(p)));
    if (!v.ok) {
      failed++;
      console.log(`✗ ${id}: inválido\n  ${v.issues.map((i) => `${i.path}: ${i.message}`).join('\n  ')}`);
      continue;
    }
    const warns = lintProject(v.project).filter((i) => i.severity === 'warn');
    writeProject(dir, v.project);
    if (warns.length) failed++;
    const layers = v.project.scenes.reduce((n, s) => n + s.layers.length, 0);
    console.log(`${warns.length ? '✗' : '✓'} ${id}  ${v.project.settings.width}×${v.project.settings.height} · ${v.project.settings.durationSec.toFixed(1)} s · ${v.project.scenes.length} cena(s) · ${layers} camadas${warns.length ? `\n    ${warns.map((w) => `${w.rule} ${w.path}${w.time !== undefined ? ` @${w.time}s` : ''}: ${w.message}`).join('\n    ')}` : ''}`);
  }
if (check) fs.rmSync(scratch, { recursive: true, force: true });
console.log(`\n${failed ? `${failed} com problema` : 'todos válidos, lint sem avisos'}${check ? ' (--check: nada gravado em examples/projects)' : ` · ${OUT}`}`);
process.exitCode = failed ? 1 : 0;
