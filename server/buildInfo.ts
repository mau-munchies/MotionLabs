// Which Motionlabs is running: the package version plus, in a git checkout, the branch and commit — shown in the
// Studio top bar so a stale server (started before a change) is easy to spot.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

export interface BuildInfo { version: string; branch?: string; commit?: string; dirty?: boolean }

/** the package root: the nearest folder up from this file whose package.json is motionlabs (works from src and dist) */
function packageRoot(): string | null {
  let dir = import.meta.dirname;
  for (let i = 0; i < 6; i++) {
    const file = path.join(dir, 'package.json');
    if (fs.existsSync(file)) {
      try {
        if ((JSON.parse(fs.readFileSync(file, 'utf8')) as { name?: string }).name === 'motionlabs') return dir;
      } catch { /* not ours */ }
    }
    const up = path.dirname(dir);
    if (up === dir) break;
    dir = up;
  }
  return null;
}

const git = (root: string, args: string[]) => {
  try {
    return execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], timeout: 3000 }).trim();
  } catch { return ''; }
};

let cached: BuildInfo | null = null;

/** read once at startup: a server keeps showing the code it started with, which is the point */
export function buildInfo(): BuildInfo {
  if (cached) return cached;
  const root = packageRoot();
  if (!root) return (cached = { version: '?' });
  const { version } = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')) as { version: string };
  const info: BuildInfo = { version };
  // only a checkout of this repo (an installed package has no .git of its own)
  if (fs.existsSync(path.join(root, '.git'))) {
    const branch = git(root, ['rev-parse', '--abbrev-ref', 'HEAD']);
    const commit = git(root, ['rev-parse', '--short', 'HEAD']);
    if (branch) info.branch = branch;
    if (commit) info.commit = commit;
    if (commit) info.dirty = git(root, ['status', '--porcelain', '--untracked-files=no']).length > 0;
  }
  return (cached = info);
}
