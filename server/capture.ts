import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { normalizeProject } from '../src/model/project';
import { parseProject } from '../src/model/schema';
import { HttpError, safeName } from './files';
import type { RequestKind } from '../src/node/requests';

/** A full-resolution frame from the export page, including unsaved edits and loaded media. */
export interface CaptureOverlay {
  kind: RequestKind;
  shape?: 'stroke' | 'rect';
  /** normalizados 0–1 ao quadro */
  points?: [number, number][];
  /** número do pedido, desenhado ao lado da marca */
  n?: number;
  /** texto da faixa no pé do quadro (trecho e vão: "6,6–8,2 s") */
  label?: string;
}

/**
 * `opts.overlay`: desenha a anotação de um pedido do Studio por cima do quadro (só no PNG — nunca no render);
 * `opts.outPath`: grava ali em vez de `exports/`.
 */
export async function captureFrame(baseUrl: string, input: unknown, dir: string, time: unknown, opts: { overlay?: CaptureOverlay; outPath?: string } = {}) {
  const project = parseProject(input);
  normalizeProject(project);
  if (typeof time !== 'number' || !Number.isFinite(time)) throw new HttpError(400, 'Tempo de captura inválido');
  const { fps, width, height, durationSec } = project.settings;
  const frame = Math.min(Math.max(0, Math.ceil(durationSec * fps) - 1), Math.max(0, Math.round(time * fps)));
  const t = frame / fps;
  const { getBrowser } = await import('../src/node/engine');
  const page = await (await getBrowser()).newPage();
  try {
    await page.goto(baseUrl + '/render.html');
    await page.waitForFunction(() => window.__renderReady === true);
    const url = await page.evaluate(async ({ project, dir, t, overlay }) => {
      (window as unknown as { __project: unknown }).__project = project;
      await window.__prepare!(project, dir);
      await window.__renderPixels!(t);
      const canvas = document.querySelector('canvas')!;
      if (overlay) {
        // anotação do humano: contorno claro + traço âmbar, espessura proporcional ao quadro
        const ctx = canvas.getContext('2d')!;
        const W = canvas.width, H = canvas.height, u = Math.max(2, Math.round(Math.min(W, H) / 270));
        const pts = (overlay.points ?? []).map(([x, y]) => [x * W, y * H] as const);
        let tag: readonly [number, number] | null = pts[0] ?? null;
        const rect = overlay.kind === 'region' && overlay.shape === 'rect' && pts.length >= 2;
        if (rect) tag = [Math.min(pts[0][0], pts[1][0]), Math.min(pts[0][1], pts[1][1])];
        // (no nested named functions: the tsx loader injects __name helpers that do not exist in the page)
        for (const [color, mult] of [['#ffffff', 2.6], ['#E5384F', 1.3]] as const) {
          ctx.save();
          ctx.lineJoin = 'round'; ctx.lineCap = 'round'; ctx.strokeStyle = color; ctx.lineWidth = u * mult;
          ctx.beginPath();
          if (rect) ctx.rect(Math.min(pts[0][0], pts[1][0]), Math.min(pts[0][1], pts[1][1]), Math.abs(pts[1][0] - pts[0][0]), Math.abs(pts[1][1] - pts[0][1]));
          else if (overlay.kind === 'region') for (let i = 0; i < pts.length; i++) { if (i) ctx.lineTo(pts[i][0], pts[i][1]); else ctx.moveTo(pts[i][0], pts[i][1]); }
          else if (overlay.kind === 'point' && pts.length) ctx.arc(pts[0][0], pts[0][1], u * 6, 0, Math.PI * 2);
          else if (overlay.kind === 'move' && pts.length >= 2) {
            // movimento: seta de onde a camada está (pts[0]) até onde o humano quer (pts[1])
            const [x0, y0] = pts[0], [x1, y1] = pts[1];
            const ang = Math.atan2(y1 - y0, x1 - x0), head = u * 8;
            ctx.moveTo(x0, y0); ctx.lineTo(x1, y1);
            ctx.moveTo(x1 - head * Math.cos(ang - 0.5), y1 - head * Math.sin(ang - 0.5)); ctx.lineTo(x1, y1);
            ctx.lineTo(x1 - head * Math.cos(ang + 0.5), y1 - head * Math.sin(ang + 0.5));
          }
          ctx.stroke();
          ctx.restore();
        }
        if (tag && overlay.n) {
          const r = u * 6;
          const cx = Math.min(W - r, Math.max(r, tag[0])), cy = Math.min(H - r, Math.max(r, tag[1] - (overlay.kind === 'point' ? 0 : r)));
          ctx.save();
          ctx.fillStyle = '#E5384F'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = u;
          ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#ffffff'; ctx.font = `700 ${Math.round(r * 1.2)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(String(overlay.n), cx, cy + 1);
          ctx.restore();
        }
        if (overlay.label) {
          // faixa no pé do quadro com o trecho pedido; o número do pedido fica à esquerda dela
          ctx.save();
          const bandH = 0.12 * H, y0 = H - bandH;
          ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(0, y0, W, bandH);
          ctx.fillStyle = '#ffffff'; ctx.font = `700 ${Math.round(0.05 * H)}px sans-serif`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
          ctx.fillText(overlay.label, W / 2, y0 + bandH / 2 + 1);
          if (overlay.n) {
            const r = u * 6, cx = r + u * 4, cy = y0 + bandH / 2;
            ctx.fillStyle = '#E5384F'; ctx.strokeStyle = '#ffffff'; ctx.lineWidth = u;
            ctx.beginPath(); ctx.arc(cx, cy, r, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
            ctx.fillStyle = '#ffffff'; ctx.font = `700 ${Math.round(r * 1.2)}px sans-serif`;
            ctx.fillText(String(overlay.n), cx, cy + 1);
          }
          ctx.restore();
        }
      }
      return canvas.toDataURL('image/png');
    }, { project, dir, t, overlay: opts.overlay ?? null });
    const id = randomUUID();
    const outPath = opts.outPath ?? path.join(path.resolve(dir), 'exports', safeName(project.name) + '-quadro-' + frame + '-' + id.slice(0, 8) + '.png');
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
    return { id, outPath, width, height, time: t, frame };
  } finally { await page.close(); }
}
