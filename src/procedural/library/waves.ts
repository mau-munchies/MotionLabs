import type { ProceduralModule } from '../runtime';

/** Stacked wave lines (sine or noise), drifting — topographic / sound / calm backgrounds. */
export const waveLines: ProceduralModule = {
  description: 'Linhas de onda empilhadas (seno ou ruído) que se movem — fundo topográfico, som, calmaria.',
  tags: ['fundo', 'linhas', 'loop'],
  params: {
    lines: { type: 'number', default: 14, min: 1, max: 120, step: 1, label: 'Linhas' },
    colors: { type: 'colors', default: ['#7BDCB5', '#3A5FA8'], label: 'Cores (de cima para baixo)' },
    amplitude: { type: 'number', default: 60, min: 0, max: 600, label: 'Amplitude (px)' },
    frequency: { type: 'number', default: 1.6, min: 0.1, max: 12, label: 'Ondas na largura' },
    speed: { type: 'number', default: 0.25, min: -4, max: 4, label: 'Velocidade' },
    width: { type: 'number', default: 3, min: 0.3, max: 30, label: 'Espessura' },
    mode: { type: 'enum', default: 'sine', options: ['sine', 'noise'], label: 'Forma (seno / ruído)' },
    opacity: { type: 'number', default: 0.9, min: 0, max: 1, label: 'Opacidade' },
  },
  draw(ctx, a) {
    const p = a.params;
    const colors: string[] = p.colors.length ? p.colors : ['#ffffff'];
    const n = Math.max(1, Math.round(p.lines));
    const steps = Math.max(24, Math.round(a.w / 12));
    ctx.lineWidth = p.width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha = p.opacity;
    for (let j = 0; j < n; j++) {
      const k = n === 1 ? 0 : j / (n - 1);
      const base = ((j + 1) * a.h) / (n + 1);
      const c0 = colors[Math.min(colors.length - 1, Math.floor(k * (colors.length - 1)))];
      const c1 = colors[Math.min(colors.length - 1, Math.ceil(k * (colors.length - 1)))];
      const local = colors.length > 1 ? k * (colors.length - 1) - Math.floor(k * (colors.length - 1)) : 0;
      ctx.strokeStyle = a.mix(c0, c1, local);
      ctx.beginPath();
      for (let s = 0; s <= steps; s++) {
        const u = s / steps;
        const x = u * a.w;
        // soft fade of the amplitude at both ends
        const env = Math.sin(Math.PI * u) ** 0.6;
        const d = p.mode === 'noise'
          ? a.noise(u * p.frequency * 2 + j * 0.31, a.t * p.speed + j * 0.11)
          : Math.sin(a.TAU * (p.frequency * u - p.speed * a.t) + j * 0.45);
        const y = base + d * p.amplitude * env;
        if (s === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.stroke();
    }
  },
};

/**
 * Audio waveform bars. With `values` (loudness 0..1 over the layer duration, e.g. from an audio analysis)
 * bars show the recent history scrolling left; without values a plausible fake spectrum is made from noise.
 */
export const waveform: ProceduralModule = {
  description: 'Barras de áudio. Com “valores” (volume 0–1 ao longo da duração) mostra o histórico rolando; sem valores, simula um espectro com ruído.',
  tags: ['áudio', 'música', 'podcast', 'loop'],
  params: {
    values: { type: 'numbers', default: [], label: 'Volume ao longo do tempo (0–1, opcional)' },
    bars: { type: 'number', default: 48, min: 2, max: 400, step: 1, label: 'Barras' },
    style: { type: 'enum', default: 'mirror', options: ['mirror', 'bars', 'line'], label: 'Estilo (espelhado / barras / linha)' },
    color: { type: 'color', default: '#7BDCB5', label: 'Cor' },
    color2: { type: 'color', default: '#3A5FA8', label: 'Cor final (gradiente)' },
    gap: { type: 'number', default: 0.4, min: 0, max: 0.9, label: 'Espaço entre barras (fração)' },
    sensitivity: { type: 'number', default: 1, min: 0.1, max: 4, label: 'Sensibilidade' },
    speed: { type: 'number', default: 1, min: 0, max: 5, label: 'Agitação (sem valores)' },
  },
  draw(ctx, a) {
    const p = a.params;
    const vals: number[] = p.values;
    const n = Math.max(2, Math.round(p.bars));
    const slot = a.w / n;
    const bw = Math.max(1, slot * (1 - p.gap));
    const at = (tau: number) => {
      if (!vals.length) return 0;
      const x = a.clamp(tau / Math.max(1e-6, a.duration), 0, 1) * (vals.length - 1);
      const i = Math.floor(x);
      return a.lerp(vals[i] ?? 0, vals[Math.min(vals.length - 1, i + 1)] ?? 0, x - i);
    };
    const level = (i: number) => {
      let v: number;
      if (vals.length) v = at(a.t - (n - 1 - i) / 30);
      else {
        const env = 0.55 + 0.45 * a.noise(a.t * p.speed * 2.2, 3.7);
        const shape = Math.abs(a.noise(i * 0.42, a.t * p.speed * 3.1));
        const tilt = 1 - (0.5 * i) / n; // more energy in the lows
        v = env * (0.15 + 1.1 * shape) * tilt;
      }
      return a.clamp(v * p.sensitivity, 0.02, 1);
    };
    if (p.style === 'line') {
      ctx.lineWidth = Math.max(2, bw * 0.5);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      const g = ctx.createLinearGradient(0, 0, a.w, 0);
      g.addColorStop(0, p.color);
      g.addColorStop(1, p.color2);
      ctx.strokeStyle = g;
      for (const sign of [-1, 1]) {
        ctx.beginPath();
        for (let i = 0; i < n; i++) {
          const x = slot * i + slot / 2;
          const y = a.h / 2 + sign * level(i) * (a.h / 2) * 0.9;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      return;
    }
    for (let i = 0; i < n; i++) {
      const v = level(i);
      const x = slot * i + (slot - bw) / 2;
      const hgt = p.style === 'mirror' ? v * a.h : v * a.h;
      const y = p.style === 'mirror' ? (a.h - hgt) / 2 : a.h - hgt;
      ctx.fillStyle = a.mix(p.color, p.color2, i / (n - 1));
      ctx.beginPath();
      ctx.roundRect(x, y, bw, Math.max(bw, hgt), bw / 2);
      ctx.fill();
    }
  },
};
