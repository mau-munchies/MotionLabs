import fs from 'node:fs';
import path from 'node:path';

export const PACKAGE_ROOT = path.resolve(import.meta.dirname, '..');
/** the core of the agent guide: read whole before the first video */
export const guidePath = () => path.join(PACKAGE_ROOT, 'docs', 'AGENT_GUIDE.md');
/** the per-topic references of the guide (docs/guide/<name>.md), listed in the core's index */
export const guideRefsDir = () => path.join(PACKAGE_ROOT, 'docs', 'guide');

/** names of the guide's references (`projeto`, `texto`, `composicao`…) */
export function guideRefs(): string[] {
  const dir = guideRefsDir();
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.md')).map((f) => f.slice(0, -3)).sort() : [];
}

/**
 * The guide's core (no `ref`) or one reference by name (`texto`, `guide/texto`, `texto.md` and accents/case are
 * forgiven). An unknown name throws with the list of references.
 */
export function readGuide(ref?: string | null): string {
  if (!ref || !ref.trim()) return fs.readFileSync(guidePath(), 'utf8');
  const key = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().trim();
  const want = key(ref).replace(/^(docs\/)?guide\//, '').replace(/\.md$/, '');
  const name = guideRefs().find((n) => key(n) === want);
  if (!name) throw new Error(`referência do guia desconhecida: "${ref}". Disponíveis: ${guideRefs().join(', ')} (sem nome = o núcleo do guia)`);
  return fs.readFileSync(path.join(guideRefsDir(), `${name}.md`), 'utf8');
}
