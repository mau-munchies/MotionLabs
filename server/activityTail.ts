// Segue `.motionlabs/activity.jsonl` e entrega só o que chegou depois — o Studio empurra isso pelo /api/watch.
//
//  - Começa no fim atual do arquivo (o histórico vem por GET /api/activity, não por aqui).
//  - Lê do deslocamento guardado até o fim, só linhas completas: uma linha pela metade espera o resto.
//  - O arquivo é aparado (1000 -> 500 linhas): se ficou menor que o deslocamento, relê tudo e entrega só os eventos
//    mais novos que o último `at` já emitido, sem reenviar os antigos.
//  - Mesmo padrão do ChangeDetector (watch.ts): `notify()` por evento do disco, uma leitura `debounceMs` depois do último.
import fs from 'node:fs';
import { parseActivityText, type ActivityEvent } from '../src/node/activity';

export const ACTIVITY_DEBOUNCE_MS = 100;

/** Quantos bytes do início de `buf` formam linhas completas (até o último `\n`, inclusive). */
const completeLength = (buf: Buffer): number => buf.lastIndexOf(0x0a) + 1;

export class ActivityTail {
  private offset = 0;
  private lastAt = -Infinity;
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly file: string,
    private readonly onEvents: (events: ActivityEvent[]) => void,
    private readonly debounceMs: number = ACTIVITY_DEBOUNCE_MS,
  ) {
    // o que já está no arquivo não sai: só guarda onde parou e o `at` mais novo
    const existing = this.readFrom(0);
    if (existing) {
      this.offset = existing.end;
      for (const e of parseActivityText(existing.text)) this.lastAt = Math.max(this.lastAt, Date.parse(e.at));
    }
  }

  notify(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      this.timer = null;
      const events = this.check();
      if (events.length) this.onEvents(events);
    }, this.debounceMs);
  }

  /** Lê o que chegou desde a última leitura. Nunca lança. */
  check(): ActivityEvent[] {
    let size: number;
    try {
      size = fs.statSync(this.file).size;
    } catch {
      return [];
    }
    const truncated = size < this.offset;
    const chunk = this.readFrom(truncated ? 0 : this.offset);
    if (!chunk) return [];
    this.offset = chunk.end;
    const fresh = parseActivityText(chunk.text, truncated ? this.lastAt : undefined);
    for (const e of fresh) this.lastAt = Math.max(this.lastAt, Date.parse(e.at));
    return fresh;
  }

  dispose(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  /** Linhas completas de `from` até o fim, com o deslocamento logo depois delas; `null` se o arquivo não pôde ser lido. */
  private readFrom(from: number): { text: string; end: number } | null {
    let fd: number | null = null;
    try {
      fd = fs.openSync(this.file, 'r');
      const size = fs.fstatSync(fd).size;
      if (size <= from) return { text: '', end: from };
      const buf = Buffer.alloc(size - from);
      const n = fs.readSync(fd, buf, 0, buf.length, from);
      const used = completeLength(buf.subarray(0, n));
      return { text: buf.toString('utf8', 0, used), end: from + used };
    } catch {
      return null;
    } finally {
      if (fd !== null) fs.closeSync(fd);
    }
  }
}
