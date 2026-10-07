// Builds the precompiled CLI (dist/cli): `npm run build:cli`, and `prepare` on npm install / npm ci / npm pack.
// The work is in bin/cli-build.mjs (shipped with the package: bin/motionlabs.mjs rebuilds a stale bundle by itself).
import path from 'node:path';
import { buildCli } from '../bin/cli-build.mjs';
import { BUNDLE_DIR, ROOT } from '../bin/cli-fingerprint.mjs';

const started = Date.now();
const stamp = await buildCli();
console.log(`CLI pré-compilada em ${path.relative(ROOT, BUNDLE_DIR)} (${Date.now() - started} ms, ${stamp})`);
