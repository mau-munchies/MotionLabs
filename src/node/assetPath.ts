/**
 * The only way node code should turn an asset's relativePath into a file: it must stay inside the project's
 * assets folder (through symlinks/junctions too). A project file is data written by agents — sometimes remote
 * ones — so a crafted relativePath ("../../secret.wav", "C:/…", "\\\\host\\share", "concat:…") must never make the
 * engine read or write outside the project.
 */
import fs from 'node:fs';
import path from 'node:path';

export class AssetPathError extends Error {}

function real(p: string): string {
  let cur = p;
  const rest: string[] = [];
  while (!fs.existsSync(cur)) {
    const up = path.dirname(cur);
    if (up === cur) return p;
    rest.unshift(path.basename(cur));
    cur = up;
  }
  return path.join(fs.realpathSync.native(cur), ...rest);
}

/** Absolute path of an asset file inside `<projectDir>/assets`, or throws AssetPathError. */
export function assetFile(projectDir: string, relativePath: string): string {
  if (!/^assets\//.test(relativePath) || /(^|[\\/])\.\.([\\/]|$)/.test(relativePath) || /[:\\]/.test(relativePath)) {
    throw new AssetPathError(`caminho de asset inválido: "${relativePath}" (precisa ser assets/<arquivo>, dentro do projeto)`);
  }
  const base = path.resolve(projectDir, 'assets');
  const full = path.resolve(projectDir, relativePath);
  const inside = (a: string, b: string) => {
    const rel = path.relative(a, b);
    return rel !== '' && !rel.startsWith('..') && !path.isAbsolute(rel);
  };
  if (!inside(base, full) || !inside(real(base), real(full))) {
    throw new AssetPathError(`caminho de asset fora do projeto: "${relativePath}"`);
  }
  return full;
}
