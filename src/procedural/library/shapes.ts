import type { VectorItem } from '../../model/schema';
import { fromPoints, measurePath, pointAt, type Vec2 } from '../../vector';
import type { ProceduralModule } from '../runtime';
import { ellipse, fill, group, path, stroke, trim } from './util';

/** Grid of dots whose size and color follow a ripple, a diagonal wave or noise. */
export const dotGrid: ProceduralModule = {
  description: 'Grade de pontos que pulsam em onda radial, onda diagonal ou ruído (fundo tech, “sonar”). Gera formas vetoriais.',
  tags: ['fundo', 'grade', 'loop'],
  params: {
    cols: { type: 'number', default: 11, min: 1, max: 120, step: 1, label: 'Colunas' },
    rows: { type: 'number', default: 0, min: 0, max: 200, step: 1, label: 'Linhas (0 = automático)' },
    mode: { type: 'enum', default: 'ripple', options: ['ripple', 'wave', 'noise'], label: 'Movimento' },
    color: { type: 'color', default: '#FBC751', label: 'Cor no pico' },
    color2: { type: 'color', default: '#3A5FA8', label: 'Cor no vale' },
    size: { type: 'number', default: 0.6, min: 0.05, max: 1.5, label: 'Tamanho (fração da célula)' },
    amplitude: { type: 'number', default: 0.7, min: 0, max: 1, label: 'Intensidade' },
    speed: { type: 'number', default: 0.6, min: -5, max: 5, label: 'Velocidade' },
    wavelength: { type: 'number', default: 0.35, min: 0.02, max: 3, label: 'Comprimento de onda (fração)' },
  },
  generate(a) {
    const p = a.params;
    const cols = Math.max(1, Math.round(p.cols));
    const cell = a.w / cols;
    const rows = p.rows > 0 ? Math.round(p.rows) : Math.max(1, Math.round(a.h / cell));
    const cellH = a.h / rows;
    const diag = Math.hypot(a.w, a.h);
    const BUCKETS = 6;
    const buckets: VectorItem[][] = Array.from({ length: BUCKETS }, () => []);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = (c + 0.5) * cell;
        const y = (r + 0.5) * cellH;
        let v: number;
        if (p.mode === 'wave') v = 0.5 + 0.5 * Math.sin(a.TAU * ((x + y * 0.6) / (diag * p.wavelength) - a.t * p.speed));
        else if (p.mode === 'noise') v = 0.5 + 0.5 * a.noise(x * 0.004 + a.t * p.speed * 0.4, y * 0.004);
        else v = 0.5 + 0.5 * Math.sin(a.TAU * (Math.hypot(x - a.w / 2, y - a.h / 2) / (diag * p.wavelength) - a.t * p.speed));
        v = a.clamp(v, 0, 1);
        const d = Math.min(cell, cellH) * p.size * (1 - p.amplitude + p.amplitude * v);
        if (d < 0.5) continue;
        buckets[Math.min(BUCKETS - 1, Math.floor(v * BUCKETS))].push(ellipse(`d${r}_${c}`, x, y, d));
      }
    }
    return buckets
      .map((list, b) => (list.length ? group(`level${b}`, [...list, fill('fill', a.mix(p.color2, p.color, (b + 0.5) / BUCKETS))]) : null))
      .filter(Boolean) as VectorItem[];
  },
};

/** Organic blob: a closed shape whose outline breathes with smooth noise. */
export const blob: ProceduralModule = {
  description: 'Forma orgânica (blob) cujo contorno respira com ruído suave — fundo de destaque, “gota” de marca. Gera formas vetoriais.',
  tags: ['forma', 'orgânico', 'fundo', 'loop'],
  params: {
    radius: { type: 'number', default: 0.38, min: 0.02, max: 0.5, label: 'Raio (fração do menor lado)' },
    points: { type: 'number', default: 9, min: 3, max: 40, step: 1, label: 'Pontos do contorno' },
    wobble: { type: 'number', default: 0.16, min: 0, max: 0.6, label: 'Deformação' },
    speed: { type: 'number', default: 0.35, min: 0, max: 5, label: 'Velocidade' },
    color: { type: 'color', default: '#FF7A45', label: 'Cor da borda' },
    color2: { type: 'color', default: '#FBC751', label: 'Cor do centro' },
    outline: { type: 'number', default: 0, min: 0, max: 60, label: 'Contorno (px, 0 = sem)' },
    outlineColor: { type: 'color', default: '#ffffff', label: 'Cor do contorno' },
  },
  generate(a) {
    const p = a.params;
    const n = Math.max(3, Math.round(p.points));
    const R = Math.min(a.w, a.h) * p.radius;
    const cx = a.w / 2;
    const cy = a.h / 2;
    const pts: Vec2[] = [];
    for (let i = 0; i < n; i++) {
      const th = (i / n) * a.TAU - Math.PI / 2;
      // noise sampled on a circle → seamless around the shape
      const k = 1 + p.wobble * a.noise(Math.cos(th) * 1.3 + 5, Math.sin(th) * 1.3 + a.t * p.speed);
      pts.push([cx + Math.cos(th) * R * k, cy + Math.sin(th) * R * k]);
    }
    const shape = fromPoints(pts, { closed: true, smooth: 1 });
    const grad = { kind: 'radial' as const, x1: cx - R * 0.3, y1: cy - R * 0.35, x2: cx, y2: cy, r: R * 1.5, stops: [{ offset: 0, color: p.color2 }, { offset: 1, color: p.color }] };
    const items: VectorItem[] = [path('shape', [shape]), fill('fill', p.color, 1, grad)];
    if (p.outline > 0) items.push(stroke('outline', p.outlineColor, p.outline));
    return [group('blob', items)];
  },
};

/** Concentric rings expanding from the center at a steady rhythm (radar, ping, notification). */
export const ripple: ProceduralModule = {
  description: 'Anéis concêntricos que se expandem do centro em ritmo constante (radar, “ping”, notificação, ao vivo). Gera formas vetoriais.',
  tags: ['ênfase', 'loop', 'forma'],
  params: {
    interval: { type: 'number', default: 0.7, min: 0.05, max: 20, label: 'Intervalo entre anéis (s)' },
    life: { type: 'number', default: 2.4, min: 0.1, max: 30, label: 'Vida de cada anel (s)' },
    radius: { type: 'number', default: 0.48, min: 0.02, max: 1, label: 'Raio máximo (fração do menor lado)' },
    color: { type: 'color', default: '#7BDCB5', label: 'Cor' },
    width: { type: 'number', default: 8, min: 0.3, max: 80, label: 'Espessura' },
    dot: { type: 'boolean', default: true, label: 'Ponto central' },
    dotSize: { type: 'number', default: 0.1, min: 0, max: 0.5, label: 'Tamanho do ponto (fração)' },
  },
  generate(a) {
    const p = a.params;
    const cx = a.w / 2;
    const cy = a.h / 2;
    const R = Math.min(a.w, a.h) * p.radius;
    const items: VectorItem[] = [];
    const first = Math.max(0, Math.floor((a.t - p.life) / p.interval) + 1);
    const last = Math.floor(a.t / p.interval);
    for (let k = first; k <= last; k++) {
      const age = a.t - k * p.interval;
      const f = age / p.life;
      if (f < 0 || f >= 1) continue;
      const r = R * a.ease.out(f);
      items.push(group(`ring${k}`, [ellipse('circle', cx, cy, 2 * r), stroke('stroke', p.color, p.width * (1 - f * 0.7), { opacity: 1 - f })]));
    }
    if (p.dot && p.dotSize > 0) {
      const s = Math.min(a.w, a.h) * p.dotSize * (1 + 0.08 * Math.sin(a.TAU * (a.t / p.interval)));
      items.push(group('dot', [ellipse('circle', cx, cy, s), fill('fill', p.color)]));
    }
    return items;
  },
};

/** Dashed route drawn between points (map/journey), with a moving head and start/end pins. */
export const route: ProceduralModule = {
  description: 'Rota tracejada desenhada entre pontos (mapa, jornada, entrega), com marcador andando e pinos de início/fim. Gera formas vetoriais.',
  tags: ['mapa', 'linha', 'entrada'],
  params: {
    points: { type: 'numbers', default: [0.15, 0.78, 0.38, 0.5, 0.6, 0.64, 0.86, 0.22], label: 'Pontos (x,y em fração da área, em pares)' },
    color: { type: 'color', default: '#FF7A45', label: 'Cor' },
    pinColor: { type: 'color', default: '#ffffff', label: 'Cor dos pinos' },
    width: { type: 'number', default: 9, min: 0.5, max: 60, label: 'Espessura' },
    dash: { type: 'number', default: 20, min: 0, max: 300, label: 'Traço (px, 0 = contínuo)' },
    gap: { type: 'number', default: 16, min: 0, max: 300, label: 'Espaço (px)' },
    smooth: { type: 'number', default: 1, min: 0, max: 1, label: 'Suavidade da curva' },
    duration: { type: 'number', default: 2, min: 0.05, max: 60, label: 'Duração do trajeto (s)' },
    delay: { type: 'number', default: 0.2, min: 0, max: 60, label: 'Atraso (s)' },
    guide: { type: 'boolean', default: true, label: 'Mostrar o caminho todo em transparência' },
  },
  generate(a) {
    const p = a.params;
    const flat: number[] = p.points.length >= 4 ? p.points : [0.1, 0.5, 0.9, 0.5];
    const pts: Vec2[] = [];
    for (let i = 0; i + 1 < flat.length; i += 2) pts.push([flat[i] * a.w, flat[i + 1] * a.h]);
    const curve = fromPoints(pts, { smooth: p.smooth });
    const m = measurePath(curve);
    const k = a.ease.inOut(a.clamp((a.t - p.delay) / p.duration, 0, 1));
    const dash = p.dash > 0 ? [p.dash, p.gap] : [];
    const items: VectorItem[] = [];
    if (p.guide) items.push(group('guide', [path('curve', [curve]), stroke('stroke', p.color, p.width, { opacity: 0.22, dash })]));
    items.push(group('route', [path('curve', [curve]), trim('draw', 0, k * 100), stroke('stroke', p.color, p.width, { dash })]));
    const pin = (name: string, [x, y]: Vec2, s: number) =>
      group(name, [ellipse('circle', x, y, p.width * 3.2 * s), fill('fill', p.pinColor), stroke('ring', p.color, p.width * 0.7)]);
    items.push(pin('start', pts[0], a.ease.outBack(a.clamp((a.t - p.delay + 0.3) / 0.4, 0, 1))));
    const endPop = a.ease.outBack(a.clamp((a.t - p.delay - p.duration) / 0.4, 0, 1));
    if (endPop > 0) items.push(pin('end', pts[pts.length - 1], 1.2 * endPop));
    if (k > 0 && k < 1) items.push(pin('head', pointAt(m, m.length * k), 0.8));
    return items;
  },
};
