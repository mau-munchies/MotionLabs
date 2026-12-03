// O Studio acompanha o project.json do projeto aberto: quando um agente (MCP/CLI) grava por fora, o editor é avisado.
//
//  - WebSocket próprio em /api/watch?dir=<pasta> (mesmo padrão de `upgrade` dos frames de export; o upgrade de outro
//    caminho é ignorado aqui e vice-versa).
//  - fs.watch na PASTA (a gravação atômica troca o arquivo, então vigiar o arquivo perderia o evento) + debounce.
//  - Gravação própria x externa: guardamos o hash do último conteúdo conhecido de cada projeto. O Studio registra o que
//    gravou (markOwnWrite); um evento cujo conteúdo tem o mesmo hash — gravação do próprio Studio ou evento repetido —
//    é ignorado. Só conteúdo novo vira aviso.
//  - Atividade do agente: o mesmo WebSocket também leva `{type:'activity', events}` com as linhas novas de
//    `.motionlabs/activity.jsonl` (server/activityTail.ts); GET /api/activity?dir=&since= devolve o que já está no arquivo.
//  - Histórico: GET /api/history?dir= e POST /api/history/restore (src/node/history.ts).
import crypto from 'node:crypto';
import fs from 'node:fs';
import type { Server } from 'node:http';
import path from 'node:path';
import type { Express, Request, Response } from 'express';
import { WebSocketServer, type WebSocket } from 'ws';
import { activityFile, readActivity } from '../src/node/activity';
import { listHistory, restoreHistory } from '../src/node/history';
import { readProject } from '../src/node/io';
import { ActivityTail } from './activityTail';

export const WATCH_DEBOUNCE_MS = 200;

const keyOf = (dir: string) => {
  const abs = path.resolve(dir);
  return process.platform === 'win32' ? abs.toLowerCase() : abs;
};

export const hashText = (text: string) => crypto.createHash('sha1').update(text).digest('hex');

function hashFile(file: string): string | null {
  try {
    return hashText(fs.readFileSync(file, 'utf8'));
  } catch {
    return null;
  }
}

/**
 * Decide, a cada "pode ter mudado", se o conteúdo é novo. `notify()` é chamado a cada evento do disco (rajadas viram
 * uma checagem só, `debounceMs` depois do último); `markOwn()` registra o conteúdo que o próprio Studio gravou.
 */
export class ChangeDetector {
  private last: string | null;
  private timer: NodeJS.Timeout | null = null;
  constructor(
    private readonly read: () => string | null,
    private readonly onChange: () => void,
    private readonly debounceMs: number = WATCH_DEBOUNCE_MS,
  ) {
    this.last = read();
  }
  notify(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      this.check();
    }, this.debounceMs);
  }
  check(): boolean {
    const now = this.read();
    if (now === null || now === this.last) return false; // sumiu/travado por instantes, ou nada de novo
    this.last = now;
    this.onChange();
    return true;
  }
  markOwn(): void {
    const now = this.read();
    if (now !== null) this.last = now;
  }
  dispose(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
}

/**
 * Vigia de `<dir>/.motionlabs` (onde fica activity.jsonl). A pasta pode não existir ainda (o agente não gravou nada) ou
 * ser apagada e recriada: com erro no vigia, ou um evento depois do qual a pasta não existe mais, o vigia é solto
 * (`attached` volta a false) e `ensure`/`refresh` ligam um novo — senão ficaria preso numa pasta apagada para sempre.
 */
export class ActivityDirWatch {
  private watcher: fs.FSWatcher | null = null;
  /** inode da pasta vigiada: outro inode = a pasta foi recriada */
  private ino: number | bigint | null = null;
  private readonly folder: string;
  constructor(
    dir: string,
    private readonly onActivity: () => void,
    private readonly watchFn: typeof fs.watch = fs.watch,
  ) {
    this.folder = path.join(dir, '.motionlabs');
  }
  get attached(): boolean {
    return this.watcher !== null;
  }
  /** Liga o vigia se a pasta existe (uma vez). Devolve se está ligado. */
  ensure(): boolean {
    if (this.watcher) return true;
    try {
      const ino = fs.statSync(this.folder).ino;
      const w = this.watchFn(this.folder, { persistent: false }, (ev, name) => {
        if (w !== this.watcher) return;
        if (ev === 'rename' && !fs.existsSync(this.folder)) return this.drop(); // a pasta vigiada sumiu
        if (!name || name === 'activity.jsonl') this.onActivity();
      });
      w.on('error', () => {
        if (w === this.watcher) this.drop();
      });
      this.watcher = w;
      this.ino = ino;
      return true;
    } catch {
      return false; // a pasta ainda não existe
    }
  }
  /** A pasta pode ter sido apagada ou recriada (evento na pasta do projeto): solta o vigia velho e liga de novo se dá. */
  refresh(): boolean {
    if (this.watcher) {
      let ino: number | bigint | null = null;
      try {
        ino = fs.statSync(this.folder).ino;
      } catch {
        /* sumiu */
      }
      if (ino === null || ino !== this.ino) this.drop();
    }
    return this.ensure();
  }
  private drop(): void {
    const w = this.watcher;
    this.watcher = null;
    this.ino = null;
    try {
      w?.close();
    } catch {
      /* já fechado */
    }
  }
  dispose(): void {
    this.drop();
  }
}

interface Entry {
  detector: ChangeDetector;
  watcher: fs.FSWatcher | null;
  tail: ActivityTail;
  /** vigia de `<dir>/.motionlabs` (religa quando a pasta é apagada e volta) */
  activity: ActivityDirWatch;
  clients: Set<WebSocket>;
}
const entries = new Map<string, Entry>();

/** O Studio acabou de gravar este projeto: o que está no disco agora não é "mudança de fora". */
export function markOwnWrite(dir: string): void {
  entries.get(keyOf(dir))?.detector.markOwn();
}

function subscribe(dir: string, ws: WebSocket): void {
  const key = keyOf(dir);
  let entry = entries.get(key);
  if (!entry) {
    const file = path.join(dir, 'project.json');
    const clients = new Set<WebSocket>();
    const detector = new ChangeDetector(
      () => hashFile(file),
      () => {
        for (const c of clients) if (c.readyState === c.OPEN) c.send(JSON.stringify({ type: 'changed', at: Date.now() }));
      },
    );
    const tail = new ActivityTail(activityFile(dir), (events) => {
      const msg = JSON.stringify({ type: 'activity', events });
      for (const c of clients) if (c.readyState === c.OPEN) c.send(msg);
    });
    const activity = new ActivityDirWatch(dir, () => tail.notify());
    const created: Entry = { detector, watcher: null, tail, activity, clients };
    try {
      created.watcher = fs.watch(dir, { persistent: false }, (_ev, name) => {
        if (!name || name === 'project.json') detector.notify();
        if ((!name || name === '.motionlabs') && activity.refresh()) tail.notify();
      });
      created.watcher.on('error', () => undefined);
    } catch {
      /* pasta sumiu: sem aviso, o editor continua funcionando */
    }
    activity.ensure();
    entry = created;
    entries.set(key, entry);
  }
  const e = entry;
  e.clients.add(ws);
  ws.send(JSON.stringify({ type: 'ready' }));
  ws.on('close', () => {
    e.clients.delete(ws);
    if (!e.clients.size) {
      e.detector.dispose();
      e.watcher?.close();
      e.tail.dispose();
      e.activity.dispose();
      entries.delete(key);
    }
  });
  ws.on('error', () => undefined);
}

/** Uma chamada em app.ts: WebSocket de aviso + rotas do histórico. */
export function registerWatch(app: Express, httpServer: Server, hostAllowed: (host: string) => boolean): void {
  const wss = new WebSocketServer({ noServer: true, maxPayload: 1024 });
  httpServer.on('upgrade', (req, socket, head) => {
    if (!req.url?.startsWith('/api/watch')) return; // frames de export / HMR do Vite têm os seus
    const dir = new URL(req.url, 'http://x').searchParams.get('dir');
    if (!hostAllowed(String(req.headers.host ?? '').toLowerCase()) || !dir || !fs.existsSync(path.join(dir, 'project.json'))) return socket.destroy();
    wss.handleUpgrade(req, socket, head, (ws) => subscribe(path.resolve(dir), ws));
  });

  const fail = (res: Response, e: unknown, status = 400) => res.status(status).json({ error: e instanceof Error ? e.message : String(e) });
  const dirOf = (v: unknown) => (typeof v === 'string' && v ? path.resolve(v) : null);

  app.get('/api/history', (req: Request, res: Response) => {
    const dir = dirOf(req.query.dir);
    if (!dir) return fail(res, new Error('Parâmetro ausente: dir'));
    try {
      res.json({ entries: listHistory(dir) });
    } catch (e) {
      fail(res, e);
    }
  });

  app.get('/api/activity', (req: Request, res: Response) => {
    const dir = dirOf(req.query.dir);
    if (!dir) return fail(res, new Error('Parâmetro ausente: dir'));
    try {
      res.json({ events: readActivity(dir, Number(req.query.since) || undefined) });
    } catch (e) {
      fail(res, e);
    }
  });

  app.post('/api/history/restore', (req: Request, res: Response) => {
    const dir = dirOf(req.body?.dir);
    const id = req.body?.id;
    if (!dir || typeof id !== 'string') return fail(res, new Error('Parâmetros: dir, id'));
    try {
      const r = restoreHistory(dir, id, 'humano'); // o Studio é uma pessoa pedindo para voltar
      markOwnWrite(dir); // o editor recarrega por esta resposta, sem passar pelo aviso de "mudou por fora"
      res.json({ dir, project: readProject(dir), ...r });
    } catch (e) {
      fail(res, e);
    }
  });
}
