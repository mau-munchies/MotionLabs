/**
 * Atividade do agente em disco: `<pasta do projeto>/.motionlabs/activity.jsonl`, uma linha JSON por evento
 * (`start`/`end` de cada chamada de ferramenta). O Studio lê para mostrar o que o agente está fazendo. Gravar nunca
 * pode atrapalhar a ferramenta: qualquer falha é engolida, e pasta sem project.json não ganha nada.
 */
import fs from 'node:fs';
import path from 'node:path';
import { writeFileAtomic } from './fsRetry';
import { PHASE_LABEL, type ActivityEvent } from '../model/agentActivity';

export * from '../model/agentActivity';

/** Quantas linhas sobram depois de aparar. */
export const ACTIVITY_KEEP = 500;
/** Acima disto o arquivo é aparado para as últimas `ACTIVITY_KEEP`. */
export const ACTIVITY_MAX = 1000;

export const activityFile = (dir: string): string => path.join(dir, '.motionlabs', 'activity.jsonl');

const parseLines = (text: string): string[] => text.split('\n').filter((l) => l.length > 0);

/** Linhas por arquivo neste processo (supõe um único escritor por projeto; com vários, o aparo só atrasa): evita reler o arquivo inteiro a cada evento (só relê ao passar do limite). */
const lineCount = new Map<string, number>();

/** Acrescenta um evento; passando de `ACTIVITY_MAX` linhas, regrava só as últimas `ACTIVITY_KEEP`. Nunca lança. */
export function appendActivity(dir: string, ev: ActivityEvent): void {
  const file = activityFile(dir);
  try {
    if (!fs.existsSync(path.join(dir, 'project.json'))) return;
    fs.mkdirSync(path.dirname(file), { recursive: true });
    let known = lineCount.get(file);
    if (known === undefined) known = fs.existsSync(file) ? parseLines(fs.readFileSync(file, 'utf8')).length : 0;
    fs.appendFileSync(file, JSON.stringify(ev) + '\n');
    known++;
    if (known > ACTIVITY_MAX) {
      const lines = parseLines(fs.readFileSync(file, 'utf8'));
      known = lines.length;
      if (known > ACTIVITY_MAX) {
        writeFileAtomic(file, lines.slice(-ACTIVITY_KEEP).join('\n') + '\n');
        known = ACTIVITY_KEEP;
      }
    }
    lineCount.set(file, known);
  } catch {
    /* a atividade é informativa: nunca atrapalha a ferramenta */
    lineCount.delete(file);
  }
}

/** Eventos válidos do texto JSONL, na ordem; `since` (ms epoch) devolve só os com `Date.parse(at) > since`. Linha corrompida é ignorada. */
export function parseActivityText(text: string, since?: number): ActivityEvent[] {
  const out: ActivityEvent[] = [];
  for (const line of parseLines(text)) {
    try {
      const ev = JSON.parse(line) as ActivityEvent;
      if (!ev || typeof ev !== 'object' || typeof ev.at !== 'string') continue;
      if (!Object.hasOwn(PHASE_LABEL, ev.kind) || (ev.phase !== 'start' && ev.phase !== 'end')) continue;
      if (since !== undefined && !(Date.parse(ev.at) > since)) continue;
      out.push(ev);
    } catch {
      /* linha corrompida */
    }
  }
  return out;
}

/** Eventos do arquivo do projeto na ordem; ver `parseActivityText`. Arquivo ausente: lista vazia. */
export function readActivity(dir: string, since?: number): ActivityEvent[] {
  try {
    return parseActivityText(fs.readFileSync(activityFile(dir), 'utf8'), since);
  } catch {
    return [];
  }
}
