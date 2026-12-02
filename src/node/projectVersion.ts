// Versão do project.json: os 12 primeiros hex do sha256 dos bytes do arquivo. O agente a recebe ao ler o projeto e a
// devolve ao gravar (baseVersion), para o motor saber sobre qual versão ele trabalhou. As últimas versões lidas ficam em
// <projeto>/.motionlabs/versions/ para permitir comparar com o que o agente viu. Nada aqui lança por causa do cache.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { resolveProjectDir } from './io';

export const VERSIONS_KEEP = 8;

const VERSION_RE = /^[0-9a-f]{12}$/;

function hash(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex').slice(0, 12);
}

/** Versão de um texto de project.json já lido (o mesmo cálculo de projectVersion). */
export function versionOfText(text: string): string {
  return hash(text);
}

/** Versão atual do projeto, ou null se não há project.json. */
export function projectVersion(dir: string): string | null {
  try {
    return hash(fs.readFileSync(path.join(resolveProjectDir(dir), 'project.json')));
  } catch {
    return null;
  }
}

function versionsDir(abs: string): string {
  return path.join(abs, '.motionlabs', 'versions');
}

/**
 * Copia o project.json atual para .motionlabs/versions/<versão>.json e mantém só as VERSIONS_KEEP mais recentes
 * (por mtime; empate por nome). Devolve a versão, ou null quando não há o que guardar. Nunca lança.
 */
export function rememberVersion(dir: string): string | null {
  try {
    const abs = resolveProjectDir(dir);
    const data = fs.readFileSync(path.join(abs, 'project.json'));
    const version = hash(data);
    const vdir = versionsDir(abs);
    fs.mkdirSync(vdir, { recursive: true });
    const target = path.join(vdir, `${version}.json`);
    // mtime sempre acima do mais novo já guardado: a ordem de poda não depende da resolução do relógio do disco
    let newest = 0;
    for (const f of fs.readdirSync(vdir)) {
      if (!f.endsWith('.json')) continue;
      try {
        newest = Math.max(newest, fs.statSync(path.join(vdir, f)).mtimeMs);
      } catch {
        /* sumiu no meio: ignora */
      }
    }
    fs.writeFileSync(`${target}.tmp`, data);
    fs.renameSync(`${target}.tmp`, target); // mesma versão lida de novo: reescreve e vira a mais recente
    const when = new Date(Math.max(Date.now(), Math.floor(newest) + 2));
    fs.utimesSync(target, when, when);
    const kept = fs
      .readdirSync(vdir)
      .filter((f) => f.endsWith('.json'))
      .map((f) => ({ f, m: fs.statSync(path.join(vdir, f)).mtimeMs }))
      .sort((a, b) => b.m - a.m || (a.f < b.f ? -1 : a.f > b.f ? 1 : 0));
    for (const old of kept.slice(VERSIONS_KEEP)) fs.rmSync(path.join(vdir, old.f), { force: true });
    return version;
  } catch {
    return null;
  }
}

/** O project.json guardado para `version`, ou null (nunca viu, já podado ou ilegível). */
export function recallVersion(dir: string, version: string): unknown | null {
  if (!VERSION_RE.test(version)) return null;
  try {
    return JSON.parse(fs.readFileSync(path.join(versionsDir(resolveProjectDir(dir)), `${version}.json`), 'utf8'));
  } catch {
    return null;
  }
}
