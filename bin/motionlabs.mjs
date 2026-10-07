#!/usr/bin/env node
// Entry point. Uses the precompiled CLI (dist/cli, built by `npm install` → prepare → scripts/build-cli.mjs) so
// commands start in well under a second. When the sources changed since it was built, the first call rebuilds it
// (a few seconds, one process at a time); `motionlabs run <script.ts>` (user TypeScript needs tsx), a failed rebuild
// or MOTIONLABS_NO_BUNDLE=1 load the TypeScript CLI through tsx, as before.
const command = process.argv[2];
let bundled = false;
if (command !== 'run' && !process.env.MOTIONLABS_NO_BUNDLE) {
  const { bundleIsFresh } = await import('./cli-fingerprint.mjs');
  bundled = bundleIsFresh();
  if (!bundled) {
    const { rebuildIfStale } = await import('./cli-build.mjs');
    bundled = await rebuildIfStale();
  }
}
if (bundled) {
  await import('../dist/cli/index.mjs');
} else {
  const { register: registerHooks } = await import('node:module');
  const { register } = await import('tsx/esm/api');
  register();
  // 'motionlabs/sdk' etc. resolve from scripts anywhere on disk (motionlabs run <script>)
  registerHooks('../cli/resolve-motionlabs.mjs', import.meta.url);
  await import('../cli/index.ts');
}
