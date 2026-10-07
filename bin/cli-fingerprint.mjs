// Fingerprint of the sources the bundled CLI (dist/cli/) is built from: content hashes of every .ts/.tsx/.mjs/.json file
// under cli/, src/, server/ and mcp/ (+ package.json). Content, not mtimes: an npm tarball resets mtimes, and the bundle
// must still count as fresh there. Shared by bin/motionlabs.mjs (is the bundle fresh?) and scripts/build-cli.mjs.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

export const ROOT = path.resolve(import.meta.dirname, '..');
export const BUNDLE_DIR = path.join(ROOT, 'dist', 'cli');
export const STAMP = path.join(BUNDLE_DIR, 'fingerprint.txt');
const DIRS = ['cli', 'src', 'server', 'mcp'];
const EXT = /\.(ts|tsx|mjs|json)$/;

function walk(dir, out) {
  let list;
  try {
    list = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return;
  }
  for (const e of list) {
    if (e.name === 'node_modules' || e.name.startsWith('.')) continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out);
    else if (EXT.test(e.name)) out.push(p);
  }
}

export function fingerprint() {
  const files = [path.join(ROOT, 'package.json')];
  for (const d of DIRS) walk(path.join(ROOT, d), files);
  files.sort();
  const h = crypto.createHash('sha1');
  for (const f of files) h.update(path.relative(ROOT, f)).update('\0').update(fs.readFileSync(f)).update('\0');
  return h.digest('hex').slice(0, 20);
}

/** true when dist/cli was built from exactly these sources */
export function bundleIsFresh() {
  try {
    return fs.readFileSync(STAMP, 'utf8').trim() === fingerprint() && fs.existsSync(path.join(BUNDLE_DIR, 'index.mjs'));
  } catch {
    return false;
  }
}
