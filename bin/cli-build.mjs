// Builds the precompiled CLI (dist/cli/index.mjs + lazy chunks) with esbuild, so commands start without tsx
// transpiling the sources on every call. Used by `prepare` (scripts/build-cli.mjs) and by bin/motionlabs.mjs, which
// rebuilds it on the first call after the sources changed (one process builds under a lock; the others wait for it).
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { BUNDLE_DIR, ROOT, bundleIsFresh, fingerprint } from './cli-fingerprint.mjs';

const LOCK = `${BUNDLE_DIR}.lock`;

// every module keeps ITS OWN import.meta: paths like path.resolve(import.meta.dirname, '..') stay relative to the
// original source file, wherever the bundle lives (dist/cli is two levels under the package root)
const keepImportMeta = {
  name: 'keep-import-meta',
  setup(build) {
    build.onLoad({ filter: /\.(ts|tsx)$/ }, async (args) => {
      if (args.path.includes('node_modules')) return undefined;
      const rel = path.relative(ROOT, args.path).replace(/\\/g, '/');
      let src = await fs.promises.readFile(args.path, 'utf8');
      if (src.includes('import.meta.'))
        src = src
          .replace(/import\.meta\.dirname/g, `__mlDir(${JSON.stringify(path.posix.dirname(rel))})`)
          .replace(/import\.meta\.filename/g, `__mlFile(${JSON.stringify(rel)})`)
          .replace(/import\.meta\.url/g, `__mlUrl(${JSON.stringify(rel)})`);
      return { contents: src, loader: args.path.endsWith('x') ? 'tsx' : 'ts' };
    });
  },
};

const banner = [
  "import { fileURLToPath as __mlF, pathToFileURL as __mlP } from 'node:url';",
  "import __mlPath from 'node:path';",
  'const __mlRoot = __mlPath.resolve(__mlPath.dirname(__mlF(import.meta.url)), "..", "..");',
  'const __mlFile = (r) => __mlPath.join(__mlRoot, r);',
  'const __mlDir = (r) => __mlPath.join(__mlRoot, r);',
  'const __mlUrl = (r) => __mlP(__mlPath.join(__mlRoot, r)).href;',
].join('\n');

/** builds dist/cli from the current sources (into a temp dir, then an atomic rename); returns the fingerprint */
export async function buildCli() {
  // esbuild comes with tsx and vite (both dependencies)
  const esbuild = createRequire(import.meta.url)('esbuild');
  const tmp = `${BUNDLE_DIR}.tmp-${process.pid}-${Date.now()}`;
  const stamp = fingerprint();
  await esbuild.build({
    entryPoints: [path.join(ROOT, 'cli', 'index.ts')],
    outdir: tmp,
    outExtension: { '.js': '.mjs' },
    bundle: true,
    splitting: true,
    format: 'esm',
    platform: 'node',
    target: 'node20',
    packages: 'external',
    banner: { js: banner },
    plugins: [keepImportMeta],
    logLevel: 'error',
  });
  fs.writeFileSync(path.join(tmp, 'fingerprint.txt'), `${stamp}\n`);
  // swap: the old bundle moves aside first, so a reader never sees a half-written dir
  const old = `${BUNDLE_DIR}.old-${process.pid}-${Date.now()}`;
  if (fs.existsSync(BUNDLE_DIR)) fs.renameSync(BUNDLE_DIR, old);
  fs.mkdirSync(path.dirname(BUNDLE_DIR), { recursive: true });
  fs.renameSync(tmp, BUNDLE_DIR);
  fs.rmSync(old, { recursive: true, force: true });
  return stamp;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * The sources changed since dist/cli was built: rebuild it once (under a lock, so parallel calls do not build
 * together; the others wait for the fresh bundle). true = dist/cli is fresh now; false = use tsx this time.
 */
export async function rebuildIfStale({ waitMs = 60000 } = {}) {
  if (bundleIsFresh()) return true;
  fs.mkdirSync(path.dirname(LOCK), { recursive: true });
  let fd = null;
  try {
    fd = fs.openSync(LOCK, 'wx');
  } catch {
    // someone is building: a lock older than 2 min belongs to a process that died — take it over
    try {
      if (Date.now() - fs.statSync(LOCK).mtimeMs > 120000) {
        fs.rmSync(LOCK, { force: true });
        fd = fs.openSync(LOCK, 'wx');
      }
    } catch {
      fd = null;
    }
  }
  if (fd === null) {
    const until = Date.now() + waitMs;
    while (Date.now() < until) {
      await sleep(250);
      if (bundleIsFresh()) return true;
      if (!fs.existsSync(LOCK)) break;
    }
    return bundleIsFresh();
  }
  try {
    fs.writeSync(fd, String(process.pid));
    process.stderr.write('motionlabs: as fontes mudaram — recompilando a CLI (uma vez)…\n');
    await buildCli();
    return bundleIsFresh();
  } catch (e) {
    process.stderr.write(`motionlabs: não deu para recompilar a CLI (${e?.message ?? e}); usando o modo lento (tsx)\n`);
    return false;
  } finally {
    fs.closeSync(fd);
    fs.rmSync(LOCK, { force: true });
  }
}
