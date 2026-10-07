/**
 * Ready-made styles for the CLI and MCP: the list, a style's detail, and a contact sheet of its demo project — the
 * same text both surfaces print, so agents see one description.
 */
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { STYLES, STYLE_IDS, getStyle, type Style, type StyleFont } from '../styles';
import { createProject, writeProject } from './io';

/** one line per style: id, name and when to use it */
export function formatStyleList(): string {
  return [
    ...STYLE_IDS.map((id) => `${id.padEnd(20)} ${STYLES[id].name} — ${STYLES[id].use}`),
    '',
    'Detalhe: motionlabs styles <id> (folha do projeto-demo: --stills saida.png) · MCP style_get · aplicar: project_create { style } / project({ style })',
  ].join('\n');
}

const font = (role: string, f: StyleFont) =>
  `  ${role.padEnd(8)} ${f.family} ${f.weight}${f.caps ? ' · CAIXA ALTA' : ''}${f.tracking ? ` · tracking ${f.tracking > 0 ? '+' : ''}${Math.round(f.tracking * 100)}%` : ''}`;

/** a style in full: fonts by role, palette, rhythm, transitions, finish, details, CTA/chart and the "never" */
export function formatStyle(s: Style): string {
  const p = s.palette;
  return [
    `${s.name} (${s.id})`,
    `Quando usar: ${s.use}`,
    '',
    'Fontes:',
    font('título', s.fonts.display),
    font('apoio', s.fonts.support),
    font('rótulo', s.fonts.label),
    '',
    `Paleta: fundo ${p.background} · tinta ${p.ink} · assinatura ${p.signature} (texto sobre ela ${p.onSignature}) · acento ${p.accent}${p.accent2 ? ` / ${p.accent2}` : ''} · neutro ${p.neutral}`,
    `Cena inteira na cor de assinatura: ${s.fullScene.length ? s.fullScene.join(', ') : '—'}`,
    `Ritmo: entrada ${s.timing.enter} s · saída ${s.timing.exit} s · stagger ${s.timing.stagger} s · pouso ${s.timing.land} · título por ${s.timing.unit} · cenas de ${s.timing.scene[0]}–${s.timing.scene[1]} s`,
    `Transições (style.transition(i)): ${s.transitions.join(' → ')}`,
    `Acabamento: ${s.finish.length ? s.finish.map((f) => `${f.fn} (${f.blend}, ${f.opacity})`).join(', ') : '—'}`,
    '',
    'Detalhes da marca:',
    ...s.details.map((d) => `  - ${d}`),
    '',
    `Nunca: ${s.never.text}`,
  ].join('\n');
}

/** the style, or a readable error listing the ids */
export function requireStyle(id: string): Style {
  const s = getStyle(id);
  if (!s) throw new Error(`estilo inexistente: ${id} (existem: ${STYLE_IDS.join(', ')})`);
  return s;
}

/**
 * Renders a contact sheet of the style's demo project (src/styles/demo.ts) to `out`, in a throwaway project folder.
 * Returns the sheet path and the frame times.
 */
export async function writeStyleSheet(id: string, out: string, o: { aspect?: '9:16' | '1:1' | '16:9'; every?: number; width?: number } = {}): Promise<{ outPath: string; times: number[] }> {
  const s = requireStyle(id);
  const { styleDemo } = await import('../styles/demo');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `ml-style-${s.id}-`));
  try {
    const project = styleDemo(s.id, o.aspect ?? '9:16');
    createProject(path.join(dir, 'demo.motion'), { name: project.name, overwrite: true });
    writeProject(path.join(dir, 'demo.motion'), project);
    const { writeStills } = await import('./engine');
    return await writeStills(path.join(dir, 'demo.motion'), path.resolve(out), { every: o.every ?? 1, thumbWidth: o.width ?? 220, columns: 6 });
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
}
