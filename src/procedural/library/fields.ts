import type { ProceduralModule } from '../runtime';

/**
 * Flow field: particles follow a smooth noise field, leaving short trails. Each particle lives `life` s and
 * respawns elsewhere; its path is re-integrated from the start of its life every frame (no state kept).
 */
export const flowField: ProceduralModule = {
  description: 'Campo de fluxo: partículas seguem um campo de ruído suave deixando rastros curtos (fundo orgânico, “vento”, dados).',
  tags: ['fundo', 'orgânico', 'partículas', 'loop'],
  params: {
    count: { type: 'number', default: 360, min: 1, max: 1500, step: 1, label: 'Quantidade' },
    colors: { type: 'colors', default: ['#7BDCB5', '#3A5FA8', '#FBC751'], label: 'Cores' },
    scale: { type: 'number', default: 0.0022, min: 0.0002, max: 0.02, label: 'Escala do campo' },
    speed: { type: 'number', default: 90, min: 0, max: 1500, label: 'Velocidade (px/s)' },
    life: { type: 'number', default: 1.8, min: 0.3, max: 10, label: 'Vida de cada partícula (s)' },
    trail: { type: 'number', default: 18, min: 2, max: 120, step: 1, label: 'Comprimento do rastro (passos)' },
    width: { type: 'number', default: 2.2, min: 0.2, max: 20, label: 'Espessura' },
    evolve: { type: 'number', default: 0.12, min: 0, max: 2, label: 'Mudança do campo no tempo' },
    opacity: { type: 'number', default: 0.85, min: 0, max: 1, label: 'Opacidade' },
  },
  draw(ctx, a) {
    const p = a.params;
    const colors: string[] = p.colors.length ? p.colors : ['#ffffff'];
    const dt = 1 / 30;
    const trail = Math.max(2, Math.round(p.trail));
    ctx.lineWidth = p.width;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const xs = new Float64Array(trail);
    const ys = new Float64Array(trail);
    for (let i = 0; i < p.count; i++) {
      const life = p.life * (0.7 + a.rand(i, 1) * 0.6);
      const phase = a.rand(i, 2) * life;
      const cycle = Math.floor((a.t + phase) / life);
      const age = (a.t + phase) - cycle * life;
      const born = a.t - age;
      let x = a.rand(i * 977 + cycle, 3) * a.w;
      let y = a.rand(i * 977 + cycle, 4) * a.h;
      const steps = Math.floor(age / dt);
      let n = 0;
      for (let k = 0; k <= steps; k++) {
        xs[n % trail] = x;
        ys[n % trail] = y;
        n++;
        const tk = born + k * dt;
        const ang = a.noise(x * p.scale + tk * p.evolve, y * p.scale - tk * p.evolve * 0.7) * a.TAU * 1.2;
        x += Math.cos(ang) * p.speed * dt;
        y += Math.sin(ang) * p.speed * dt;
      }
      const len = Math.min(n, trail);
      if (len < 2) continue;
      ctx.globalAlpha = p.opacity * Math.sin((Math.PI * age) / life);
      ctx.strokeStyle = colors[i % colors.length];
      ctx.beginPath();
      for (let k = 0; k < len; k++) {
        const j = (n - len + k) % trail;
        if (k === 0) ctx.moveTo(xs[j], ys[j]);
        else ctx.lineTo(xs[j], ys[j]);
      }
      ctx.stroke();
    }
  },
};

/** Starfield warp: stars rush towards the viewer from a vanishing point, streaking with speed. */
export const starfield: ProceduralModule = {
  description: 'Campo de estrelas em dobra espacial: estrelas vêm do ponto de fuga em direção à câmera, com rastro de velocidade.',
  tags: ['fundo', 'espaço', 'velocidade', 'loop'],
  params: {
    count: { type: 'number', default: 360, min: 1, max: 3000, step: 1, label: 'Quantidade' },
    color: { type: 'color', default: '#ffffff', label: 'Cor' },
    speed: { type: 'number', default: 0.35, min: 0, max: 4, label: 'Velocidade (ciclos/s)' },
    streak: { type: 'number', default: 0.5, min: 0, max: 1, label: 'Rastro' },
    size: { type: 'number', default: 3, min: 0.3, max: 20, label: 'Tamanho' },
    centerX: { type: 'number', default: 0.5, min: 0, max: 1, label: 'Ponto de fuga X (fração)' },
    centerY: { type: 'number', default: 0.5, min: 0, max: 1, label: 'Ponto de fuga Y (fração)' },
  },
  draw(ctx, a) {
    const p = a.params;
    const cx = a.w * p.centerX;
    const cy = a.h * p.centerY;
    const f = Math.max(a.w, a.h) * 0.08;
    ctx.strokeStyle = p.color;
    ctx.lineCap = 'round';
    const proj = (sx: number, sy: number, z: number): [number, number] => [cx + (sx / z) * f, cy + (sy / z) * f];
    for (let i = 0; i < p.count; i++) {
      const ang = a.rand(i, 1) * a.TAU;
      const rad = 0.3 + a.rand(i, 2) * 6;
      const sx = Math.cos(ang) * rad;
      const sy = Math.sin(ang) * rad;
      const z = 1 - ((a.t * p.speed * (0.7 + a.rand(i, 3) * 0.6) + a.rand(i, 4)) % 1);
      const zz = Math.max(0.015, z);
      const tail = Math.min(1, zz + 0.02 + p.streak * 0.12);
      const [x1, y1] = proj(sx, sy, zz);
      if (x1 < -50 || y1 < -50 || x1 > a.w + 50 || y1 > a.h + 50) continue;
      const [x0, y0] = proj(sx, sy, tail);
      ctx.globalAlpha = a.clamp((1 - zz) * 1.4, 0, 1);
      ctx.lineWidth = Math.max(0.4, p.size * (1 - zz));
      ctx.beginPath();
      ctx.moveTo(x0, y0);
      ctx.lineTo(x1, y1);
      ctx.stroke();
    }
  },
};

/** Gradient mesh: big soft color blobs drifting slowly over a background — modern ambient backgrounds. */
export const gradientMesh: ProceduralModule = {
  description: 'Gradiente em malha: manchas grandes e suaves de cor que se movem devagar sobre o fundo (fundo moderno “aurora”).',
  tags: ['fundo', 'gradiente', 'ambiente', 'loop'],
  params: {
    background: { type: 'color', default: '#14213D', label: 'Fundo' },
    colors: { type: 'colors', default: ['#FF7A45', '#7BDCB5', '#3A5FA8', '#FBC751'], label: 'Cores das manchas' },
    size: { type: 'number', default: 0.5, min: 0.1, max: 2, label: 'Tamanho (fração da área)' },
    speed: { type: 'number', default: 0.12, min: 0, max: 2, label: 'Velocidade' },
    spread: { type: 'number', default: 0.38, min: 0, max: 0.8, label: 'Espalhamento' },
    opacity: { type: 'number', default: 0.85, min: 0, max: 1, label: 'Opacidade' },
  },
  draw(ctx, a) {
    const p = a.params;
    const colors: string[] = p.colors.length ? p.colors : ['#ffffff'];
    ctx.fillStyle = p.background;
    ctx.fillRect(0, 0, a.w, a.h);
    const big = Math.max(a.w, a.h);
    const n = colors.length;
    colors.forEach((c, i) => {
      // each blob owns a region (around a circle) and drifts inside it, so colors stay apart instead of turning grey
      const home = (i / n) * a.TAU + a.rand(i, 2) * 0.6;
      const x = a.w * (0.5 + 0.3 * Math.cos(home) + p.spread * 0.5 * a.noise(i * 3.1 + 0.5, a.t * p.speed));
      const y = a.h * (0.5 + 0.3 * Math.sin(home) + p.spread * 0.5 * a.noise(i * 5.7 + 11.5, a.t * p.speed + 4.2));
      const r = big * p.size * (0.75 + 0.25 * a.rand(i, 1));
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, a.alpha(c, p.opacity));
      g.addColorStop(0.45, a.alpha(c, p.opacity * 0.55));
      g.addColorStop(1, a.alpha(c, 0));
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, a.w, a.h);
    });
  },
};
