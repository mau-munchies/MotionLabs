// Vigia de <projeto>/.motionlabs (atividade do agente): se a pasta some (apagada, ou o vigia dá erro), o vigia velho é
// solto e um novo liga quando ela volta — antes ficava preso numa pasta apagada e a atividade parava de chegar.
import { EventEmitter } from 'node:events';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { ActivityDirWatch } from '../../server/watch';

class FakeWatcher extends EventEmitter {
  closed = false;
  constructor(public cb: (ev: string, name: string | null) => void) {
    super();
  }
  close() {
    this.closed = true;
  }
}

const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

function setup() {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-actwatch-'));
  dirs.push(dir);
  const made: FakeWatcher[] = [];
  let events = 0;
  const watch = ((p: string, _o: unknown, cb: (ev: string, name: string | null) => void) => {
    if (!fs.existsSync(p)) throw Object.assign(new Error('ENOENT'), { code: 'ENOENT' });
    const w = new FakeWatcher(cb);
    made.push(w);
    return w as unknown as fs.FSWatcher;
  }) as unknown as typeof fs.watch;
  const aw = new ActivityDirWatch(dir, () => events++, watch);
  return { dir, made, aw, events: () => events };
}

describe('ActivityDirWatch', () => {
  it('sem a pasta não liga; liga quando ela aparece', () => {
    const { dir, made, aw } = setup();
    expect(aw.ensure()).toBe(false);
    fs.mkdirSync(path.join(dir, '.motionlabs'));
    expect(aw.ensure()).toBe(true);
    expect(aw.ensure()).toBe(true);
    expect(made).toHaveLength(1);
  });

  it('erro no vigia: solta e religa quando a pasta voltar', () => {
    const { dir, made, aw } = setup();
    fs.mkdirSync(path.join(dir, '.motionlabs'));
    aw.ensure();
    made[0].emit('error', new Error('EPERM'));
    expect(made[0].closed).toBe(true);
    expect(aw.attached).toBe(false);
    expect(aw.ensure()).toBe(true);
    expect(made).toHaveLength(2);
  });

  it('pasta apagada (evento rename e ela não existe mais): solta; recriada: religa', () => {
    const { dir, made, aw } = setup();
    const ml = path.join(dir, '.motionlabs');
    fs.mkdirSync(ml);
    aw.ensure();
    fs.rmSync(ml, { recursive: true });
    made[0].cb('rename', null);
    expect(made[0].closed).toBe(true);
    expect(aw.attached).toBe(false);
    fs.mkdirSync(ml);
    expect(aw.refresh()).toBe(true);
    expect(made).toHaveLength(2);
  });

  it('pasta apagada e recriada antes de o vigia velho perceber: refresh troca o vigia', () => {
    const { dir, made, aw } = setup();
    const ml = path.join(dir, '.motionlabs');
    fs.mkdirSync(ml);
    aw.ensure();
    fs.rmSync(ml, { recursive: true });
    fs.mkdirSync(ml);
    fs.writeFileSync(path.join(ml, 'activity.jsonl'), ''); // pasta nova (outro inode, na maioria dos sistemas)
    const sameIno = fs.statSync(ml).ino === (aw as unknown as { ino: number | bigint | null }).ino;
    expect(aw.refresh()).toBe(true);
    expect(made).toHaveLength(sameIno ? 1 : 2);
    if (!sameIno) expect(made[0].closed).toBe(true);
  });

  it('activity.jsonl mudou: avisa; outro arquivo: não', () => {
    const { dir, made, aw, events } = setup();
    fs.mkdirSync(path.join(dir, '.motionlabs'));
    aw.ensure();
    made[0].cb('change', 'activity.jsonl');
    made[0].cb('change', 'history');
    expect(events()).toBe(1);
    aw.dispose();
    expect(made[0].closed).toBe(true);
    expect(aw.attached).toBe(false);
  });
});
