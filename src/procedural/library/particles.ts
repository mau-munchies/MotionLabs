import type { ProceduralModule } from '../runtime';

/** Radial burst of particles from the center, with drag, gravity and fade — confetti/sparks on a beat. */
export const burst: ProceduralModule = {
  description: 'Explosão radial de partículas a partir do centro (faíscas/confete), com arrasto, gravidade e fade. É UMA explosão, no início da camada (t = 0 da camada): para repetir na batida, crie uma camada por batida (onBeats + start) ou use timeRemap.',
  tags: ['partículas', 'ênfase', 'impacto'],
  params: {
    count: { type: 'number', default: 60, min: 1, max: 600, step: 1, label: 'Quantidade' },
    colors: { type: 'colors', default: ['#FBC751', '#FF7A45', '#7BDCB5', '#ffffff'], label: 'Cores' },
    speed: { type: 'number', default: 900, min: 0, label: 'Velocidade (px/s)' },
    drag: { type: 'number', default: 2.5, min: 0, label: 'Arrasto' },
    gravity: { type: 'number', default: 600, label: 'Gravidade (px/s²)' },
    size: { type: 'number', default: 10, min: 0.5, label: 'Tamanho' },
    life: { type: 'number', default: 1.2, min: 0.05, label: 'Vida (s)' },
    shape: { type: 'enum', default: 'mix', options: ['dot', 'square', 'streak', 'mix'], label: 'Forma' },
  },
  draw(ctx, a) {
    const p = a.params;
    const cx = a.w / 2;
    const cy = a.h / 2;
    const colors: string[] = p.colors.length ? p.colors : ['#ffffff'];
    for (let i = 0; i < p.count; i++) {
      const life = p.life * a.range(i * 5 + 4, 0.6, 1);
      if (a.t >= life) continue;
      const ang = a.rand(i * 5) * a.TAU;
      const v0 = p.speed * a.range(i * 5 + 1, 0.35, 1);
      // closed-form motion with linear drag: x = v0 (1 - e^{-kt}) / k
      const k = Math.max(1e-4, p.drag);
      const dist = (v0 * (1 - Math.exp(-k * a.t))) / k;
      const x = cx + Math.cos(ang) * dist;
      const y = cy + Math.sin(ang) * dist + 0.5 * p.gravity * a.t * a.t;
      const fade = 1 - a.ease.in(a.t / life);
      const s = p.size * a.range(i * 5 + 2, 0.5, 1.2) * (0.4 + 0.6 * fade);
      const kind = p.shape === 'mix' ? ['dot', 'square', 'streak'][Math.floor(a.rand(i * 5 + 3) * 3)] : p.shape;
      ctx.globalAlpha = fade;
      ctx.fillStyle = colors[i % colors.length];
      ctx.save();
      ctx.translate(x, y);
      if (kind === 'dot') {
        ctx.beginPath();
        ctx.arc(0, 0, s / 2, 0, a.TAU);
        ctx.fill();
      } else if (kind === 'square') {
        ctx.rotate(ang + a.t * 6 * (a.rand(i, 9) - 0.5));
        ctx.fillRect(-s / 2, -s / 2, s, s * 0.6);
      } else {
        // streak along the velocity, longer while fast
        const vel = v0 * Math.exp(-k * a.t);
        const len = Math.max(s, vel * 0.035);
        ctx.rotate(Math.atan2(Math.sin(ang) * vel + p.gravity * a.t, Math.cos(ang) * vel));
        ctx.fillRect(-len, -s / 4, len, s / 2);
      }
      ctx.restore();
    }
  },
};

/** Confetti: continuous rain from the top, or two cannons firing from the bottom corners; pieces sway and flip in 3D. */
export const confetti: ProceduralModule = {
  description: 'Confete: chuva contínua caindo do topo ou dois canhões nos cantos de baixo; as peças balançam e giram em 3D.',
  tags: ['partículas', 'celebração', 'fundo'],
  params: {
    mode: { type: 'enum', default: 'rain', options: ['rain', 'cannons'], label: 'Modo (chuva / canhões)' },
    count: { type: 'number', default: 120, min: 1, max: 600, step: 1, label: 'Quantidade' },
    colors: { type: 'colors', default: ['#FBC751', '#FF7A45', '#7BDCB5', '#3A5FA8', '#ffffff'], label: 'Cores' },
    size: { type: 'number', default: 16, min: 2, max: 80, label: 'Tamanho' },
    speed: { type: 'number', default: 260, min: 20, max: 2000, label: 'Velocidade de queda (px/s)' },
    sway: { type: 'number', default: 50, min: 0, max: 400, label: 'Balanço lateral (px)' },
    spin: { type: 'number', default: 5, min: 0, max: 20, label: 'Giro' },
    power: { type: 'number', default: 1, min: 0.2, max: 3, label: 'Força dos canhões' },
  },
  draw(ctx, a) {
    const p = a.params;
    const colors: string[] = p.colors.length ? p.colors : ['#ffffff'];
    const s = p.size;
    for (let i = 0; i < p.count; i++) {
      const r = (k: number) => a.rand(i, k);
      let x: number;
      let y: number;
      let fade = 1;
      if (p.mode === 'cannons') {
        const left = i % 2 === 0;
        const delay = r(4) * 0.25;
        if (a.t < delay) continue;
        const tt = a.t - delay;
        const ang = ((-90 + (left ? 1 : -1) * (12 + r(1) * 26)) * Math.PI) / 180;
        const scale = a.h / 1920;
        const v0 = (1100 + r(2) * 900) * p.power * scale;
        const k = 1.6 + r(3) * 1.2; // air drag
        const e = 1 - Math.exp(-k * tt);
        const g = 900 * scale;
        x = (left ? 0 : a.w) + (Math.cos(ang) * v0 * e) / k;
        y = a.h + (Math.sin(ang) * v0 * e) / k + (g / k) * (tt - e / k);
        x += Math.sin(tt * (2 + r(5) * 2) + r(6) * a.TAU) * p.sway * Math.min(1, tt);
        fade = 1 - a.clamp(tt - 2.5, 0, 1);
      } else {
        const fall = p.speed * (0.6 + r(2) * 0.8);
        const span = a.h + 4 * s;
        y = ((r(1) * span + fall * a.t) % span) - 2 * s;
        x = r(3) * a.w + Math.sin(a.t * (1 + r(4) * 1.5) + r(5) * a.TAU) * p.sway;
      }
      if (fade <= 0) continue;
      const flip = Math.cos(a.t * p.spin * (0.5 + r(7)) + r(8) * a.TAU);
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.translate(x, y);
      ctx.rotate(r(9) * a.TAU + a.t * p.spin * 0.3 * (r(10) - 0.5));
      ctx.scale(1, Math.max(0.08, Math.abs(flip)));
      ctx.fillStyle = colors[i % colors.length];
      const kind = Math.floor(r(11) * 3);
      if (kind === 0) ctx.fillRect(-s / 2, -s / 4, s, s / 2);
      else if (kind === 1) {
        ctx.beginPath();
        ctx.arc(0, 0, s / 3, 0, a.TAU);
        ctx.fill();
      } else ctx.fillRect(-s / 6, -s / 2, s / 3, s);
      ctx.restore();
    }
  },
};

/** Ambient floating particles: slow upward drift with noise wobble and twinkle — bokeh/dust backgrounds. */
export const field: ProceduralModule = {
  description: 'Partículas flutuando devagar (poeira/bokeh): sobem com balanço suave e cintilam. Ótimo fundo de cena.',
  tags: ['partículas', 'fundo', 'ambiente', 'loop'],
  params: {
    count: { type: 'number', default: 60, min: 1, max: 500, step: 1, label: 'Quantidade' },
    color: { type: 'color', default: '#ffffff', label: 'Cor' },
    minSize: { type: 'number', default: 8, min: 0.5, max: 200, label: 'Tamanho mínimo' },
    maxSize: { type: 'number', default: 44, min: 0.5, max: 400, label: 'Tamanho máximo' },
    speed: { type: 'number', default: 40, min: 0, max: 600, label: 'Velocidade de subida (px/s)' },
    wobble: { type: 'number', default: 40, min: 0, max: 300, label: 'Balanço (px)' },
    opacity: { type: 'number', default: 0.7, min: 0, max: 1, label: 'Opacidade' },
    soft: { type: 'boolean', default: true, label: 'Borda suave (bokeh)' },
  },
  draw(ctx, a) {
    const p = a.params;
    const lo = Math.min(p.minSize, p.maxSize);
    const hi = Math.max(p.minSize, p.maxSize);
    for (let i = 0; i < p.count; i++) {
      const size = lo + (hi - lo) * a.rand(i, 1) ** 2;
      const rad = size / 2;
      const span = a.h + 2 * hi;
      // bigger = closer = faster (parallax)
      const v = p.speed * (0.4 + ((size - lo) / Math.max(1e-6, hi - lo)) * 0.8);
      const y = ((((a.rand(i, 2) * span - v * a.t) % span) + span) % span) - hi;
      const x = a.rand(i, 3) * a.w + a.noise(i * 7.31, a.t * 0.25) * p.wobble;
      const tw = 0.6 + 0.4 * Math.sin(a.t * (0.8 + a.rand(i, 4) * 1.6) + a.rand(i, 5) * a.TAU);
      ctx.globalAlpha = a.clamp(p.opacity * tw, 0, 1);
      if (p.soft) {
        const g = ctx.createRadialGradient(x, y, 0, x, y, rad);
        g.addColorStop(0, p.color);
        g.addColorStop(0.35, a.alpha(p.color, 0.8));
        g.addColorStop(1, a.alpha(p.color, 0));
        ctx.fillStyle = g;
      } else ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(x, y, rad, 0, a.TAU);
      ctx.fill();
    }
  },
};

/** Twinkling four-point sparkles popping in and out at random spots. */
export const sparkle: ProceduralModule = {
  description: 'Brilhos de 4 pontas que aparecem e somem em lugares aleatórios (cintilar de novidade, magia, destaque).',
  tags: ['partículas', 'brilho', 'ênfase', 'loop'],
  params: {
    count: { type: 'number', default: 18, min: 1, max: 200, step: 1, label: 'Quantidade' },
    colors: { type: 'colors', default: ['#ffffff', '#FBC751'], label: 'Cores' },
    size: { type: 'number', default: 36, min: 4, max: 300, label: 'Tamanho' },
    rate: { type: 'number', default: 0.8, min: 0.05, max: 5, label: 'Piscadas por segundo' },
    margin: { type: 'number', default: 0.08, min: 0, max: 0.45, label: 'Margem (fração da área)' },
    spin: { type: 'boolean', default: true, label: 'Girar' },
  },
  draw(ctx, a) {
    const p = a.params;
    const colors: string[] = p.colors.length ? p.colors : ['#ffffff'];
    for (let i = 0; i < p.count; i++) {
      const period = 1 / (p.rate * (0.6 + a.rand(i, 1) * 0.8));
      const phase = a.rand(i, 2) * period;
      const cycle = Math.floor((a.t + phase) / period);
      const local = ((a.t + phase) % period) / period;
      // each cycle appears somewhere else
      const mx = a.w * p.margin;
      const my = a.h * p.margin;
      const x = mx + a.rand(i * 131 + cycle, 3) * (a.w - 2 * mx);
      const y = my + a.rand(i * 131 + cycle, 4) * (a.h - 2 * my);
      const k = Math.sin(Math.PI * local) ** 2;
      if (k < 0.01) continue;
      const s = (p.size * (0.5 + a.rand(i * 131 + cycle, 5) * 0.7) * k) / 2;
      ctx.save();
      ctx.translate(x, y);
      if (p.spin) ctx.rotate((local - 0.5) * 0.8);
      ctx.globalAlpha = k;
      ctx.fillStyle = colors[(i + cycle) % colors.length];
      ctx.beginPath();
      // concave four-point star
      ctx.moveTo(0, -s);
      ctx.quadraticCurveTo(0, 0, s, 0);
      ctx.quadraticCurveTo(0, 0, 0, s);
      ctx.quadraticCurveTo(0, 0, -s, 0);
      ctx.quadraticCurveTo(0, 0, 0, -s);
      ctx.fill();
      ctx.restore();
    }
  },
};
