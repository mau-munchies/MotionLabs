import { ease, expr, kf, layer, v, type LayerSpec } from '../../sdk';
import { componentTime, type ComponentModule } from '../runtime';
import { C, clampN, colorOr } from './util';

/**
 * Captions for social video (5 styles). The words are spread over the middle of the component, so stretching
 * an instance slows the speech and keeps the entrance/exit; pass `times` to sync each word with the audio.
 */
export const captions: ComponentModule = {
  description: 'Legendas de vídeo social em 5 estilos (karaokê, pop por palavra, caixa, máquina de escrever, minimalista). Estique a instância para acompanhar a fala, ou passe os tempos de cada palavra.',
  tags: ['texto', 'legenda', 'social', 'fala'],
  width: 1080,
  height: 560,
  duration: 4,
  protectIn: 0.2,
  protectOut: 0.3,
  params: {
    text: { type: 'string', default: 'Sua legenda aparece aqui, palavra por palavra, no ritmo da fala.', label: 'Texto' },
    style: { type: 'enum', default: 'karaoke', options: ['karaoke', 'pop', 'box', 'typewriter', 'minimal'], label: 'Estilo' },
    perPage: { type: 'number', default: 4, min: 1, max: 12, step: 1, label: 'Palavras por tela' },
    times: { type: 'numbers', default: [], label: 'Início de cada palavra (s no componente, opcional)' },
    size: { type: 'number', default: 80, min: 16, max: 240, label: 'Tamanho da fonte' },
    color: { type: 'color', default: C.white, label: 'Cor do texto' },
    highlight: { type: 'color', default: C.yellow, label: 'Cor do destaque' },
    box: { type: 'color', default: '#14213DE6', label: 'Cor da caixa (estilo caixa)' },
    uppercase: { type: 'boolean', default: true, label: 'Maiúsculas' },
  },
  build(p) {
    const end = 4;
    return [
      layer.procedural('text.captions', {
        name: 'legendas', x: 540, y: 280, width: 1080, height: 560,
        params: {
          text: p.text, style: p.style, perPage: clampN(p.perPage, 1, 12, 4), times: p.times, start: 0.2, span: end - 0.2 - 0.3 - 0.15,
          size: clampN(p.size, 16, 240, 80), weight: 800, color: p.color, highlight: p.highlight, box: p.box, uppercase: p.uppercase,
        },
        keys: { opacity: [kf(end - 0.3, 1, ease.in), kf(end, 0)] },
      }),
    ];
  },
};

/** Ticker band: a tilted color band slides in and the text scrolls across it seamlessly. */
export const ticker: ComponentModule = {
  description: 'Faixa letreiro: uma faixa inclinada entra e o texto rola sem emenda (ofertas, avisos, “ao vivo”).',
  tags: ['texto', 'faixa', 'promoção', 'loop'],
  width: 1080,
  height: 260,
  duration: 4,
  protectIn: 0.5,
  protectOut: 0.4,
  params: {
    text: { type: 'string', default: 'FRETE GRÁTIS HOJE', label: 'Texto' },
    separator: { type: 'string', default: '✦', label: 'Separador' },
    band: { type: 'color', default: C.yellow, label: 'Cor da faixa' },
    text2: { type: 'color', default: C.ink, label: 'Cor do texto' },
    accent: { type: 'color', default: C.orange, label: 'Cor do separador' },
    speed: { type: 'number', default: 180, min: -2000, max: 2000, label: 'Velocidade (px/s)' },
    angle: { type: 'number', default: -4, min: -30, max: 30, label: 'Inclinação (°)' },
  },
  build(p) {
    const end = 4;
    const out = 3.6;
    const ang = clampN(p.angle, -30, 30, -4);
    const enter = { scaleX: [kf(0, 0, ease.expoOut), kf(0.5, 1), kf(out, 1, ease.expoIn), kf(end, 0)] };
    return [
      layer.rect({ name: 'faixa', x: -100, y: 130, width: 1280, height: 130, color: p.band, rotation: ang, anchorX: 0, keys: enter }),
      layer.procedural('text.ticker', {
        name: 'texto', x: 540, y: 130, width: 1240, height: 130, rotation: ang, clip: true,
        params: { text: p.text, separator: p.separator, speed: p.speed, size: 68, weight: 900, color: p.text2, accent: p.accent },
        keys: { opacity: [kf(0.25, 0, ease.out), kf(0.5, 1), kf(out, 1, ease.expoIn), kf(out + 0.25, 0)] },
      }),
    ];
  },
};

/** Countdown: big numbers popping each second inside a draining ring (or a DD HH MM SS launch clock), then a "go" word. */
export const countdown: ComponentModule = {
  description: 'Contagem regressiva: números grandes estouram a cada segundo dentro de um anel que esvazia (ou um relógio de lançamento DIAS HORAS MIN SEG), e no fim aparece o “JÁ!”. Um segundo real por número: instância com duração = “Começa em” + 1 s, ou mais longa com hold (o fim segura até o fim da camada; a receita sem length faz isso).',
  tags: ['número', 'tempo', 'evento', 'ao vivo'],
  width: 800,
  height: 800,
  duration: 6,
  protectIn: 0.3,
  protectOut: 0.7,
  params: {
    mode: { type: 'enum', default: 'auto', options: ['auto', 'numbers', 'clock'], label: 'Modo: números grandes no anel (3-2-1: algo que começa AGORA), ou relógio de lançamento (dias, horas, min, seg + a data: um lançamento). auto = números; a receita escolhe o relógio quando há data ou o rótulo fala em lançamento' },
    date: { type: 'string', default: '', label: 'Data embaixo (ex.: "15 DE NOVEMBRO" ou "24/10"; vazio = sem) — num lançamento, dá ao relógio o "quando"' },
    daysLabel: { type: 'boolean', default: true, label: 'Relógio com dias a correr: a linha de baixo diz "FALTAM 3 DIAS" (dias do relógio) e, se `date` vier, "FALTAM 3 DIAS · 24/10"; false = só a data. Passe `date` quando o briefing tiver a data (nunca invente uma)' },
    from: { type: 'number', default: 5, min: 1, max: 60, step: 1, label: 'Começa em (no relógio: quantos segundos correm)' },
    clock: { type: 'string', default: '02:14:30:05', label: 'Relógio: tempo inicial DD:HH:MM:SS (ou HH:MM:SS)' },
    units: { type: 'string', default: 'DIAS|HORAS|MIN|SEG', label: 'Relógio: nomes embaixo (separe com |, vazio = sem)' },
    go: { type: 'string', default: 'JÁ!', label: 'Palavra final (vazio = sem)' },
    label: { type: 'string', default: 'COMEÇA EM', label: 'Rótulo em cima (vazio = sem)' },
    labelPos: { type: 'enum', default: 'auto', options: ['auto', 'inside', 'above'], label: 'Modo números: rótulo dentro do anel (no alto) ou acima dele (o anel fica um pouco menor); auto = dentro, e a receita põe acima no 9:16' },
    ring: { type: 'boolean', default: true, label: 'Mostrar o anel (modo números)' },
    color: { type: 'color', default: C.orange, label: 'Cor do anel / destaque' },
    goColor: { type: 'string', default: '', label: 'Cor da palavra final (vazio = cor do anel)' },
    digitColor: { type: 'string', default: '', label: 'Relógio: cor dos segundos (vazio = cor do anel / destaque)' },
    exit: { type: 'boolean', default: true, label: 'Sair no fim (desligado: a palavra final — ou o último número / o relógio — fica no último quadro)' },
    hold: { type: 'boolean', default: false, label: 'Segurar o fim: numa instância mais longa que “Começa em” + 1 s, um segundo real por número e a palavra final (ou o último estado) fica na tela até o fim da camada, sem sair; desligado, esticar alonga a contagem' },
    text: { type: 'color', default: C.white, label: 'Cor dos números' },
    track: { type: 'color', default: '#ffffff1f', label: 'Cor do trilho (e dos cards do relógio)' },
  },
  check(p) {
    const out: { name: string; message: string }[] = [];
    // optional colors ('' = follow another color): when given, a hex like every other color param
    for (const k of ['goColor', 'digitColor'])
      if (typeof p[k] === 'string' && (p[k] as string).trim() && !/^#[0-9a-fA-F]{3,8}$/.test((p[k] as string).trim()))
        out.push({ name: k, message: `esperada cor hex (#RRGGBB) ou vazio, veio ${JSON.stringify(p[k])}` });
    if (p.mode === 'clock' && p.clock !== undefined) {
      const why = clockProblem(p.clock);
      if (why) out.push({ name: 'clock', message: why });
    }
    return out;
  },
  instanceAware: true,
  build(p, instance) {
    const n = Math.round(clampN(p.from, 1, 60, 5));
    const T = countdownTime(p, n, instance);
    const { at, local, t0, t1, slot } = T;
    const out: LayerSpec[] = [];
    const clock = p.mode === 'clock';
    // exit off (or hold): what is on screen at the end stays (the go word; with no go word, the last number or the clock)
    const stay = p.exit === false || T.hold;
    // numbers mode, label above the ring: a slightly smaller ring, lower, leaves the top of the canvas to the label
    const above = !clock && !!p.label && p.labelPos === 'above';
    // alive to the last frame: the clock, the ring and the final word breathe in a loop (blind round 4: "final quase parado")
    const breathe = { scale: expr.oscillate(1, 0.014) };
    const R = above ? 300 : 330;
    const cy = above ? 440 : 400;
    if (clock) out.push(...clockLayers(p, n, T));
    else {
      const ringEnds: ReturnType<typeof kf>[] = [];
      for (let i = 0; i < n; i++) {
        // the first number is there from the layer's first frame (QA round 3: the ring spun empty ~0.3 s before it)
        const s = i === 0 ? 0 : t0 + i * slot;
        const span = t0 + (i + 1) * slot - s;
        const r0 = t0 + i * slot; // the ring drains over the number's own slot (full while the first one waits for it)
        ringEnds.push(kf(at(r0), 100, ease.linear), kf(at(r0 + slot * 0.999), 0, ease.hold));
        const last = stay && !p.go && i === n - 1;
        // the number leaves while the next one pops in (a short crossfade): the ring is never empty between two
        const tail = last || i === n - 1 ? 0 : Math.min(0.1, slot * 0.2);
        out.push(
          layer.text(String(n - i), {
            name: `n${n - i}`, x: 400, y: cy + 10, size: 300, weight: 900, color: p.text, start: at(s), duration: last ? 6 - at(s) : local(s, span + tail), expressions: breathe,
            keys: {
              scale: i === 0 ? [kf(0, 1.25, ease.expoOut), kf(local(s, Math.min(0.35, slot * 0.6)), 1)] : [kf(0, 1.6, ease.expoOut), kf(local(s, Math.min(0.35, slot * 0.6)), 1)],
              opacity: [...(i === 0 ? [kf(0, 1)] : [kf(0, 0, ease.out), kf(local(s, Math.min(0.12, slot * 0.3)), 1)]),
                // full until the next one starts, then out while it pops in (the two cross at about half each)
                ...(last ? [] : [kf(local(s, tail ? span : span - Math.min(0.06, slot * 0.1)), 1, ease.in), kf(local(s, span + tail), 0)])],
            },
          }),
        );
      }
      ringEnds.push(kf(at(t1), 0));
      if (p.ring !== false)
        out.unshift(
          layer.vector([v.circle(R, { name: 'anel' }), v.stroke(p.track, 26, { name: 'trilho' })], { name: 'trilho', x: 400, y: cy, expressions: breathe, keys: { opacity: [kf(0, 1), ...(stay ? [] : [kf(5.6, 1, ease.in), kf(6, 0)])] } }),
          layer.vector([v.circle(R, { name: 'anel' }), v.trim({ name: 'resto', end: 100 }), v.stroke(p.color, 26, { name: 'traço', cap: 'round' })], {
            name: 'anel', x: 400, y: cy, expressions: breathe, keys: { 'props.items.resto.end': ringEnds, opacity: [kf(0, 1), kf(at(t1), 1, ease.in), kf(at(t1 + 0.2), 0)] },
          }),
        );
    }
    if (p.label) {
      // over the clock, like its unit names: in the cards' color when they are opaque (it stands out where they do)
      const own = clock && solid(p.track);
      const lo = own ? 1 : 0.8;
      out.push(layer.text(p.label, { name: 'rótulo', x: 400, y: clock ? 220 : above ? 62 : 160, size: 44, weight: 700, color: own ? String(p.track).slice(0, 7) : p.text, letterSpacing: 4, opacity: lo,
        keys: { opacity: [kf(0, 0, ease.out), kf(0.3, lo), ...(stay && !p.go ? [] : [kf(at(t1), lo, ease.in), kf(at(t1 + 0.2), 0)])] } }));
    }
    // the date under it all (QA round 3: a 3-2-1 with no date read as generic for a launch); on the clock, with the days left
    // in front ("FALTAM 3 DIAS · 24/10"): the "when" is the second biggest thing on screen
    const days = clock && p.daysLabel !== false ? Math.floor(Math.min(clockSeconds(p.clock), 100 * 86400 - 1) / 86400) : 0;
    const when = [days > 0 ? `FALTAM ${days} ${days === 1 ? 'DIA' : 'DIAS'}` : '', String(p.date ?? '').trim()].filter(Boolean).join(' · ');
    if (when)
      out.push(layer.text(when, { name: 'data', x: 400, y: clock ? 650 : 772, size: clock ? Math.min(54, Math.floor(760 / (when.length * 0.7))) : 40, weight: 800, color: clock && solid(p.track) ? String(p.track).slice(0, 7) : p.text, letterSpacing: 3,
        expressions: { scale: expr.oscillate(0.8, 0.02) },
        keys: { opacity: [kf(0.2, 0, ease.out), kf(0.5, 1), ...(stay ? [] : [kf(5.6, 1, ease.in), kf(6, 0)])] } }));
    if (p.go)
      out.push(
        layer.text(p.go, {
          name: 'já', x: 400, y: cy + 10, size: 220, weight: 900, color: colorOr(p.goColor, p.color), start: at(t1), duration: 6 - at(t1), expressions: { scale: expr.oscillate(1.1, 0.03) },
          keys: { scale: [kf(0, 0, ease.backOut), kf(local(t1, 0.35), 1)], ...(stay ? {} : { opacity: [kf(0.45, 1, ease.in), kf(0.7, 0)] }) },
        }),
      );
    return out;
  },
};

/**
 * The countdown's clock. Its layers live in component time (6 s: 0.3 s in, the numbers, 0.7 s out); the times in
 * build are REAL seconds of the instance and `at` turns them into component time. Without hold (or in an instance no
 * longer than from + 1 s) the numbers fill the middle and stretching slows them: `at` is the identity, as it always
 * was. With hold in a longer instance: one real second per number, then the end state stays until the end of the
 * instance (no exit: like exit off — the piece is still there on the layer's last frame).
 */
function countdownTime(p: Record<string, any>, n: number, instance?: { duration: number }) { // eslint-disable-line @typescript-eslint/no-explicit-any
  const L = instance?.duration ?? 0;
  const hold = p.hold === true && L > n + 1 + 1e-6;
  const t0 = 0.3;
  // a launch clock with nothing after it (no go word) keeps ticking at its pace to the layer's last frame: a clock
  // stuck on its last second reads as frozen (QA blind round 2: "07 23 59 01" still for the last 1.6 s)
  const running = p.mode === 'clock' && !p.go;
  if (!hold) {
    const t1 = 5.3; // the middle: one slot per number
    const slot = (t1 - t0) / n;
    return { hold, t0, t1, slot, at: (r: number) => r, local: (_s: number, r: number) => r, ticks: running ? Math.floor((6 - t0) / slot - 1e-6) + 1 : n };
  }
  const at = (r: number) => componentTime({ duration: 6, protectIn: 0.3, protectOut: 0.7 }, L, r);
  return { hold, t0, t1: t0 + n, slot: 1, at, local: (s: number, r: number) => at(s + r) - at(s), ticks: running ? Math.max(n, Math.floor(L - t0 - 1e-6) + 1) : n };
}

/** a hex color with no transparency to speak of (#rgb, #rrggbb, or alpha ≥ 90%) */
function solid(c: unknown): boolean {
  const m = /^#([0-9a-fA-F]{3}|[0-9a-fA-F]{6})([0-9a-fA-F]{2})?$/.exec(String(c ?? '').trim());
  return !!m && (!m[2] || parseInt(m[2], 16) >= 230);
}

/** "DD:HH:MM:SS" / "HH:MM:SS" / "MM:SS" / "SS" → seconds (bad input → 0). */
/** What is wrong with a clock text ("" = fine): 1–4 parts DD:HH:MM:SS, whole numbers, days up to 99 (two digits). */
export function clockProblem(text: unknown): string {
  const raw = String(text ?? '').trim();
  const parts = raw.split(':').map((x) => x.trim());
  if (!raw || parts.length > 4 || parts.some((x) => !/^\d{1,2}$/.test(x)))
    return `use DD:HH:MM:SS com números de até 2 dígitos (ex.: "02:14:30:05", ou "30:00" para 30 min), veio "${raw}"`;
  const n = parts.map(Number);
  const names = ['dias', 'horas', 'minutos', 'segundos'].slice(-n.length);
  const limits = [100, 24, 60, 60].slice(-n.length);
  // the first part may overflow its unit only when it is not days ("90:00" = 90 min is fine); the rest may not
  for (let i = 1; i < n.length; i++) if (n[i] >= limits[i]) return `${names[i]} vai até ${limits[i] - 1}, veio ${n[i]} em "${raw}"`;
  return '';
}

export function clockSeconds(text: unknown): number {
  const parts = String(text ?? '').split(':').map((x) => Number(x.trim()));
  if (!parts.length || parts.some((x) => !Number.isFinite(x) || x < 0)) return 0;
  const mult = [86400, 3600, 60, 1].slice(-parts.length);
  return Math.round(parts.reduce((s, x, i) => s + x * mult[i], 0));
}

/** Launch clock: four cards (days, hours, minutes, seconds); a card's number changes (and pops) only when its value does. */
function clockLayers(p: Record<string, any>, n: number, T: ReturnType<typeof countdownTime>): LayerSpec[] { // eslint-disable-line @typescript-eslint/no-explicit-any
  const { at, local, t0, t1, slot, ticks } = T;
  // days show on a two-digit card: never more than 99 days (validation refuses it; this keeps a bad value drawable)
  const S0 = Math.min(clockSeconds(p.clock), 100 * 86400 - 1);
  const units = String(p.units ?? '').split('|').map((u) => u.trim());
  // the unit names sit under the cards, on whatever is behind the component: in the cards' own color when they are
  // opaque (the author made the cards stand out there), else in the text color (QA blind round 2: white at 70% on pink)
  const unitColor = solid(p.track) ? String(p.track).slice(0, 7) : p.text;
  const unitOpacity = solid(p.track) ? 1 : 0.7;
  const xs = [115, 305, 495, 685];
  const y = 410;
  const endAt = p.go ? at(t1) : 6;
  const fadeOut = p.go ? [kf(at(t1 - 0.2), 1, ease.in), kf(at(t1), 0)] : p.exit === false || T.hold ? [] : [kf(5.6, 1, ease.in), kf(6, 0)];
  const value = (sec: number, g: number) => {
    const v = Math.max(0, sec);
    return [Math.floor(v / 86400), Math.floor(v / 3600) % 24, Math.floor(v / 60) % 60, v % 60][g];
  };
  // a soft disc of the accent color behind the cards, breathing to the last frame: it fills the square (the clock alone
  // was a small strip in a sea of empty — blind round 4) and keeps the piece moving between two ticks
  const out: LayerSpec[] = [
    layer.ellipse({ name: 'brilho', x: 400, y: 400, width: 660, height: 660, color: colorOr(p.digitColor, p.color), opacity: 0.13, expressions: { scale: expr.oscillate(0.8, 0.07) },
      keys: { opacity: [kf(0, 0, ease.out), kf(0.5, 0.13), ...fadeOut.map((k) => ({ ...k, value: k.value === 1 ? 0.13 : k.value }))] } }),
  ];
  xs.forEach((x, g) => {
    out.push(layer.rect({ name: `card ${g + 1}`, x, y, width: 172, height: 190, radius: 26, color: p.track, expressions: { scale: expr.oscillate(1, g === 3 ? 0.035 : 0.018, g * 0.7) },
      keys: { opacity: [kf(0, 0, ease.out), kf(0.3, 1), ...fadeOut], scale: [kf(0, 0.85, ease.expoOut), kf(0.45, 1)] } }));
    if (units[g])
      out.push(layer.text(units[g], { name: `unidade ${g + 1}`, x, y: y + 130, size: 30, weight: 700, color: unitColor, letterSpacing: 3, opacity: unitOpacity,
        keys: { opacity: [kf(0.1, 0, ease.out), kf(0.4, unitOpacity), ...fadeOut.map((k) => ({ ...k, value: k.value === 1 ? unitOpacity : k.value }))] } }));
    // runs of the same value: tick i shows S0 - i; the first run is there from the start
    let runStart = 0; // component time (runReal: the same moment in real seconds)
    let runReal = 0;
    let cur = value(S0, g);
    const flush = (until: number, first: boolean) => {
      const dur = until - runStart;
      const last = until >= endAt - 1e-6;
      out.push(layer.text(String(cur).padStart(2, '0'), {
        name: `${['dias', 'horas', 'min', 'seg'][g]} ${cur}`, x, y: y - 6, size: 120, weight: 900, color: g === 3 ? colorOr(p.digitColor, p.color) : p.text, start: runStart, duration: dur,
        keys: {
          scale: first ? [kf(0, 0.8, ease.expoOut), kf(local(0, 0.45), 1)] : [kf(0, 1.25, ease.expoOut), kf(Math.min(local(runReal, 0.3), dur * 0.6), 1)],
          opacity: first ? [kf(0, 0, ease.out), kf(0.3, 1), ...(last ? fadeOut : [])] : last ? fadeOut.map((k) => ({ ...k, time: Math.max(0, k.time - runStart) })) : [kf(0, 1)],
        },
      }));
    };
    for (let i = 1; i < ticks; i++) {
      const next = value(S0 - i, g);
      if (next === cur) continue;
      flush(at(t0 + i * slot), runStart === 0);
      runReal = t0 + i * slot;
      runStart = at(runReal);
      cur = next;
    }
    flush(endAt, runStart === 0);
  });
  return out;
}
