import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { normalizeProject } from '../src/model/project';
import { parseProject } from '../src/model/schema';
import { HttpError, safeName } from './files';

/** A full-resolution frame from the export page, including unsaved edits and loaded media. */
export async function captureFrame(baseUrl: string, input: unknown, dir: string, time: unknown) {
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
    const url = await page.evaluate(async ({ project, dir, t }) => {
      (window as unknown as { __project: unknown }).__project = project;
      await window.__prepare!(project, dir);
      await window.__renderPixels!(t);
      return document.querySelector('canvas')!.toDataURL('image/png');
    }, { project, dir, t });
    const id = randomUUID();
    const outPath = path.join(path.resolve(dir), 'exports', safeName(project.name) + '-quadro-' + frame + '-' + id.slice(0, 8) + '.png');
    fs.mkdirSync(path.dirname(outPath), { recursive: true });
    fs.writeFileSync(outPath, Buffer.from(url.slice(url.indexOf(',') + 1), 'base64'));
    return { id, outPath, width, height, time: t, frame };
  } finally { await page.close(); }
}
