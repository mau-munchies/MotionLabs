import type { ProceduralModule } from '../runtime';

/** Animated halftone: a rotated grid of dots whose size follows a moving radial/linear/noise field. */
export const halftone: ProceduralModule = {
  description: 'Retícula (halftone) animada: grade girada de pontos cujo tamanho segue um campo radial, linear ou de ruído em movimento.',
  tags: ['textura', 'fundo', 'retrô', 'loop'],
  params: {
    cell: { type: 'number', default: 30, min: 4, max: 200, label: 'Tamanho da célula (px)' },
    color: { type: 'color', default: '#FF7A45', label: 'Cor dos pontos' },
    background: { type: 'color', default: '#00000000', label: 'Fundo (transparente = sem fundo)' },
    mode: { type: 'enum', default: 'radial', options: ['radial', 'linear', 'noise'], label: 'Campo' },
    angle: { type: 'number', default: 30, min: -180, max: 180, label: 'Ângulo da grade (°)' },
    speed: { type: 'number', default: 0.35, min: -4, max: 4, label: 'Velocidade' },
    minDot: { type: 'number', default: 0.06, min: 0, max: 1, label: 'Ponto mínimo (fração)' },
    maxDot: { type: 'number', default: 0.95, min: 0, max: 1.5, label: 'Ponto máximo (fração)' },
  },
  draw(ctx, a) {
    const p = a.params;
    if (!/^#?[0-9a-f]{6}00$/i.test(p.background)) {
      ctx.fillStyle = p.background;
      ctx.fillRect(0, 0, a.w, a.h);
    }
    const cell = Math.max(4, p.cell);
    const rad = (p.angle * Math.PI) / 180;
    const cs = Math.cos(rad);
    const sn = Math.sin(rad);
    const cx = a.w / 2;
    const cy = a.h / 2;
    const half = Math.hypot(a.w, a.h) / 2;
    const n = Math.ceil(half / cell) + 1;
    const diag = half * 2;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    for (let j = -n; j <= n; j++) {
      for (let i = -n; i <= n; i++) {
        const x = cx + (i * cs - j * sn) * cell;
        const y = cy + (i * sn + j * cs) * cell;
        if (x < -cell || y < -cell || x > a.w + cell || y > a.h + cell) continue;
        let v: number;
        if (p.mode === 'linear') v = 0.5 + 0.5 * Math.sin(a.TAU * ((x + y * 0.4) / diag * 1.5 - a.t * p.speed));
        else if (p.mode === 'noise') v = 0.5 + 0.5 * a.noise(x * 0.004 + a.t * p.speed * 0.5, y * 0.004);
        else v = 0.5 + 0.5 * Math.sin(a.TAU * (Math.hypot(x - cx, y - cy) / diag * 2.2 - a.t * p.speed));
        const r = (cell / 2) * a.lerp(p.minDot, p.maxDot, a.clamp(v, 0, 1));
        if (r < 0.3) continue;
        ctx.moveTo(x + r, y);
        ctx.arc(x, y, r, 0, a.TAU);
      }
    }
    ctx.fill();
  },
};

/** ASCII art field: characters chosen by the brightness of a moving noise field. */
export const ascii: ProceduralModule = {
  description: 'Campo ASCII: caracteres escolhidos pelo brilho de um ruído em movimento (estética terminal/hacker).',
  tags: ['textura', 'tecnologia', 'fundo', 'loop'],
  params: {
    cell: { type: 'number', default: 34, min: 8, max: 120, label: 'Tamanho do caractere (px)' },
    color: { type: 'color', default: '#7BDCB5', label: 'Cor' },
    color2: { type: 'color', default: '#ffffff', label: 'Cor dos mais claros' },
    charset: { type: 'string', default: ' .:-=+*#%@', label: 'Caracteres (do escuro ao claro)' },
    scale: { type: 'number', default: 0.006, min: 0.0005, max: 0.05, label: 'Escala do ruído' },
    speed: { type: 'number', default: 0.3, min: 0, max: 4, label: 'Velocidade' },
    font: { type: 'string', default: 'JetBrains Mono, Menlo, Consolas, monospace', label: 'Fonte (monoespaçada)' },
  },
  draw(ctx, a) {
    const p = a.params;
    const chars: string = p.charset.length ? p.charset : ' .:-=+*#%@';
    const size = Math.max(8, p.cell);
    const colW = size * 0.62;
    const rowH = size * 1.05;
    ctx.font = `600 ${size}px ${p.font}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const cols = Math.ceil(a.w / colW);
    const rows = Math.ceil(a.h / rowH);
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const x = (c + 0.5) * colW;
        const y = (r + 0.5) * rowH;
        const n = 0.5 + 0.5 * (0.65 * a.noise(x * p.scale + a.t * p.speed, y * p.scale) + 0.35 * a.noise(x * p.scale * 2.7 - a.t * p.speed, y * p.scale * 2.7 + 9));
        const v = a.clamp(n, 0, 0.9999);
        const ch = chars[Math.floor(v * chars.length)];
        if (!ch || ch === ' ') continue;
        ctx.fillStyle = v > 0.78 ? p.color2 : p.color;
        ctx.globalAlpha = 0.35 + 0.65 * v;
        ctx.fillText(ch, x, y);
      }
    }
  },
};

const KEYWORDS = new Set([
  'const', 'let', 'var', 'function', 'return', 'if', 'else', 'for', 'while', 'import', 'from', 'export', 'default', 'new',
  'class', 'await', 'async', 'true', 'false', 'null', 'undefined', 'def', 'in', 'of', 'type', 'interface',
]);
const TOKEN = /(\/\/.*$|#.*$)|('(?:[^'\\]|\\.)*'?|"(?:[^"\\]|\\.)*"?|`(?:[^`\\]|\\.)*`?)|(\b\d+(?:\.\d+)?\b)|([A-Za-z_$][\w$]*)|(\s+)|(.)/g;

/** Code being typed line by line with simple syntax colors and a blinking cursor, in a terminal-like panel. */
export const codeTyping: ProceduralModule = {
  description: 'Código sendo digitado com cores de sintaxe simples e cursor piscando, num painel estilo editor (demos de produto/dev).',
  tags: ['texto', 'tecnologia', 'código', 'entrada'],
  params: {
    code: {
      type: 'string',
      default: "import { motion } from 'motionlabs';\n\n// anima o logo\nconst cena = motion.scene({ fps: 30 });\ncena.add(logo, { ease: 'expoOut' });\nawait cena.render(1080);",
      label: 'Código',
    },
    cps: { type: 'number', default: 32, min: 1, max: 400, label: 'Caracteres por segundo' },
    delay: { type: 'number', default: 0.3, min: 0, max: 30, label: 'Atraso (s)' },
    fontSize: { type: 'number', default: 34, min: 8, max: 160, label: 'Tamanho da fonte' },
    lineHeight: { type: 'number', default: 1.55, min: 1, max: 3, label: 'Altura da linha' },
    font: { type: 'string', default: 'JetBrains Mono, Menlo, Consolas, monospace', label: 'Fonte' },
    text: { type: 'color', default: '#E6EDF3', label: 'Cor do texto' },
    keyword: { type: 'color', default: '#FF7AB2', label: 'Cor das palavras-chave' },
    string: { type: 'color', default: '#7BDCB5', label: 'Cor das strings' },
    number: { type: 'color', default: '#FBC751', label: 'Cor dos números' },
    comment: { type: 'color', default: '#7D8590', label: 'Cor dos comentários' },
    panel: { type: 'boolean', default: true, label: 'Painel de fundo' },
    panelColor: { type: 'color', default: '#0D1117', label: 'Cor do painel' },
  },
  draw(ctx, a) {
    const p = a.params;
    const pad = Math.max(16, p.fontSize * 1.3);
    const top = p.panel ? pad + p.fontSize * 1.2 : pad * 0.5;
    if (p.panel) {
      ctx.fillStyle = p.panelColor;
      ctx.beginPath();
      ctx.roundRect(0, 0, a.w, a.h, Math.min(a.w, a.h) * 0.04);
      ctx.fill();
      ['#FF5F57', '#FEBC2E', '#28C840'].forEach((c, i) => {
        ctx.fillStyle = c;
        ctx.beginPath();
        ctx.arc(pad + i * p.fontSize * 0.75, pad * 0.75, p.fontSize * 0.22, 0, a.TAU);
        ctx.fill();
      });
    }
    ctx.font = `500 ${p.fontSize}px ${p.font}`;
    ctx.textAlign = 'left';
    ctx.textBaseline = 'alphabetic';
    const code: string = p.code;
    const shown = Math.max(0, Math.floor((a.t - p.delay) * p.cps));
    const typing = shown < code.length;
    let left = shown;
    let cx = pad;
    let cy = top + p.fontSize;
    const lines = code.split('\n');
    for (let li = 0; li < lines.length && left >= 0; li++) {
      const y = top + p.fontSize + li * p.fontSize * p.lineHeight;
      let x = pad;
      cx = x;
      cy = y;
      for (const m of lines[li].matchAll(TOKEN)) {
        if (left <= 0) break;
        const [tok, comment, str, num, word] = m;
        const part = tok.slice(0, left);
        left -= part.length;
        ctx.fillStyle = comment ? p.comment : str ? p.string : num ? p.number : word && KEYWORDS.has(word) ? p.keyword : p.text;
        ctx.fillText(part, x, y);
        x += ctx.measureText(part).width;
        cx = x;
      }
      if (li < lines.length - 1) left -= 1; // the newline
      if (left < 0) break;
    }
    // cursor: solid while typing, blinking after
    if (typing || Math.floor(a.t * 2) % 2 === 0) {
      ctx.fillStyle = p.text;
      ctx.globalAlpha = typing ? 1 : 0.85;
      ctx.fillRect(cx + 2, cy - p.fontSize * 0.82, Math.max(2, p.fontSize * 0.09), p.fontSize);
    }
  },
};
