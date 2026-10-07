// Module resolve hook: `import … from 'motionlabs/sdk'` (and /node, /schema) works in scripts anywhere on disk,
// not only inside this repo — the specifiers map to this package's "exports".
import { fileURLToPath, pathToFileURL } from 'node:url';
import path from 'node:path';
import fs from 'node:fs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8'));

export async function resolve(specifier, context, next) {
  if (specifier === 'motionlabs' || specifier.startsWith('motionlabs/')) {
    const sub = specifier === 'motionlabs' ? '.' : `./${specifier.slice('motionlabs/'.length)}`;
    const target = pkg.exports?.[sub];
    if (typeof target === 'string') return { url: pathToFileURL(path.join(ROOT, target)).href, shortCircuit: true };
  }
  return next(specifier, context);
}
