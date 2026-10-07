/**
 * Prebuilt render page for the headless engine (CLI, MCP, scripts). Starting Vite's dev server and transforming
 * the whole source graph on every `stills`/`render` cost ~1–2 min per call; a production build of render.html,
 * cached by a hash of the sources, makes later calls start in seconds. Any source change → new hash → new build.
 * Set MOTIONLABS_DEV_RENDER=1 to keep using the dev server (e.g. while debugging the renderer).
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { renameWithRetry } from './fsRetry';

const ROOT = path.resolve(import.meta.dirname, '..', '..');
const CACHE = path.join(ROOT, 'node_modules', '.cache', 'motionlabs-render');
/** what the render page is built from */
const INPUTS = ['src', 'render.html', 'index.html', 'vite.config.ts', 'package.json', 'tsconfig.json'];

function walk(p: string, out: string[]) {
  if (!fs.existsSync(p)) return;
  const st = fs.statSync(p);
  if (st.isDirectory()) for (const f of fs.readdirSync(p).sort()) walk(path.join(p, f), out);
  else out.push(`${path.relative(ROOT, p)}:${st.size}:${Math.floor(st.mtimeMs)}`);
}

/** Cheap fingerprint of the sources (paths, sizes, mtimes). */
export function sourceHash(): string {
  const list: string[] = [];
  for (const i of INPUTS) walk(path.join(ROOT, i), list);
  return crypto.createHash('sha1').update(list.join('\n')).digest('hex').slice(0, 16);
}

let pending: Promise<string | null> | null = null;

/**
 * Directory with the built render page for the current sources (building it if needed), or null when it can't be
 * built (the caller falls back to the dev server).
 */
export function renderBundle(): Promise<string | null> {
  if (process.env.MOTIONLABS_DEV_RENDER) return Promise.resolve(null);
  if (pending) return pending;
  pending = (async () => {
    const dir = path.join(CACHE, sourceHash());
    if (fs.existsSync(path.join(dir, 'render.html')) && fs.existsSync(path.join(dir, 'index.html'))) return dir;
    const tmp = `${dir}.tmp-${process.pid}-${Date.now()}`;
    try {
      const { build } = await import('vite');
      await build({
        root: ROOT,
        configFile: path.join(ROOT, 'vite.config.ts'),
        logLevel: 'error',
        build: {
          outDir: tmp,
          emptyOutDir: true,
          // the editor too: tests (and a production studio) can serve it without Vite's dev transforms
          rollupOptions: { input: { render: path.join(ROOT, 'render.html'), main: path.join(ROOT, 'index.html') } },
          // keep it readable in stack traces; speed matters more than size here
          minify: false,
          reportCompressedSize: false,
        },
      });
      try {
        renameWithRetry(tmp, dir);
      } catch {
        // another process finished the same build first: use theirs
        fs.rmSync(tmp, { recursive: true, force: true });
      }
      // keep the cache small: drop old builds
      for (const old of fs.readdirSync(CACHE)) {
        const p = path.join(CACHE, old);
        if (p !== dir && !old.includes('.tmp-') && Date.now() - fs.statSync(p).mtimeMs > 24 * 3600e3) fs.rmSync(p, { recursive: true, force: true });
      }
      return fs.existsSync(path.join(dir, 'render.html')) ? dir : null;
    } catch (e) {
      fs.rmSync(tmp, { recursive: true, force: true });
      process.stderr.write(`(aviso) não consegui pré-compilar a página de render, usando o modo dev: ${(e as Error).message}\n`);
      return null;
    }
  })();
  return pending;
}
