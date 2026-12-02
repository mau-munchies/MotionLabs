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
// embedded CommonJS dependencies (express, ws...) call require() for node builtins, which an ESM bundle does not have
const cjsShim = ["import { createRequire as __mlCR } from 'node:module';", 'const require = __mlCR(import.meta.url);'].join('\n');

/**
 * esbuild of cli/index.ts into `outdir` (index.mjs + lazy chunks). Default: dependencies stay external (the repo has
 * node_modules). `bundleDeps: true` (plugin package, which installs only playwright): everything is embedded except
 * playwright and the dev tooling (vite is only reached by a dynamic import in the Studio).
 */
export async function bundleCli(outdir, { bundleDeps = false } = {}) {
  // esbuild comes with tsx and vite (both dependencies)
  const esbuild = createRequire(import.meta.url)('esbuild');
  await esbuild.build({
    entryPoints: [path.join(ROOT, 'cli', 'index.ts')],
    outdir,
    outExtension: { '.js': '.mjs' },
    bundle: true,
    splitting: true,
    format: 'esm',
    platform: 'node',
    target: 'node20',
    ...(bundleDeps ? { external: ['playwright', 'playwright-core', 'vite', 'tsx', 'esbuild'] } : { packages: 'external' }),
    banner: { js: bundleDeps ? [banner, cjsShim].join('\n') : banner },
    plugins: [keepImportMeta],
    logLevel: 'error',
  });
}

/** builds dist/cli from the current sources (into a temp dir, then installed next to the old chunks); returns the fingerprint */
export async function buildCli() {
  const tmp = `${BUNDLE_DIR}.tmp-${process.pid}-${Date.now()}`;
  const stamp = fingerprint();
  await bundleCli(tmp);
  try {
    install(tmp, stamp);
  } finally {
    fs.rmSync(tmp, { recursive: true, force: true });
  }
  return stamp;
}

/**
 * rename that rides out Windows' transient locks: another CLI reading fingerprint.txt/index.mjs, or an antivirus scan,
 * makes the rename fail with EPERM/EBUSY/EACCES for a few ms (QA v1.1 R-10) — retry for up to ~2 s, like graceful-fs
 */
function renameRetry(from, to) {
  for (let i = 0; ; i++) {
    try {
      return fs.renameSync(from, to);
    } catch (e) {
      if (i >= 40 || !['EPERM', 'EBUSY', 'EACCES'].includes(e?.code)) throw e;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 50);
    }
  }
}

/** an old bundle's chunks stay this long after a newer build replaced them (a long render may still import one) */
const KEEP_OLD_MS = 3 * 3600_000;

/**
 * Puts a fresh build in dist/cli WITHOUT removing the chunks a running CLI may still import lazily (QA v1.1 R-8: a
 * render or lint --pixels died with "Cannot find module …engine-XXXX.mjs" when another call rebuilt mid-run).
 * Chunk names carry a content hash, so new ones never overwrite old ones: they are added first, then index.mjs and the
 * fingerprint are swapped by rename. Files of a build replaced more than KEEP_OLD_MS ago are deleted.
 */
function install(tmp, stamp) {
  fs.mkdirSync(BUNDLE_DIR, { recursive: true });
  const fresh = new Set([...fs.readdirSync(tmp), 'fingerprint.txt']);
  for (const f of fresh) {
    if (f === 'index.mjs' || f === 'fingerprint.txt') continue;
    const to = path.join(BUNDLE_DIR, f);
    if (!fs.existsSync(to)) renameRetry(path.join(tmp, f), to);
  }
  fs.writeFileSync(path.join(tmp, 'fingerprint.txt'), `${stamp}\n`);
  renameRetry(path.join(tmp, 'index.mjs'), path.join(BUNDLE_DIR, 'index.mjs'));
  renameRetry(path.join(tmp, 'fingerprint.txt'), path.join(BUNDLE_DIR, 'fingerprint.txt'));
  // bookkeeping: which files each replaced build left behind, and when
  const book = path.join(BUNDLE_DIR, 'replaced.json');
  let replaced = [];
  try { replaced = JSON.parse(fs.readFileSync(book, 'utf8')); } catch { replaced = []; }
  const now = Date.now();
  // a chunk that came back in this build is in use again: its old "replaced" stamp no longer applies
  for (const r of replaced) r.files = r.files.filter((f) => !fresh.has(f));
  const stale = fs.readdirSync(BUNDLE_DIR).filter((f) => !fresh.has(f) && f !== 'replaced.json' && !replaced.some((r) => r.files.includes(f)));
  if (stale.length) replaced.push({ at: now, files: stale });
  replaced = replaced.filter((r) => {
    if (!r.files.length) return false;
    if (now - r.at < KEEP_OLD_MS) return true;
    for (const f of r.files) fs.rmSync(path.join(BUNDLE_DIR, f), { force: true });
    return false;
  });
  fs.writeFileSync(book, JSON.stringify(replaced));
  // leftovers of the old swap-the-whole-dir scheme
  for (const d of fs.readdirSync(path.dirname(BUNDLE_DIR))) {
    if (d.startsWith('cli.old-') || (d.startsWith('cli.tmp-') && Date.now() - fs.statSync(path.join(path.dirname(BUNDLE_DIR), d)).mtimeMs > 600000)) fs.rmSync(path.join(path.dirname(BUNDLE_DIR), d), { recursive: true, force: true });
  }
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
