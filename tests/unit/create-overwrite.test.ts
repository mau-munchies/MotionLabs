// createProject(overwrite) keeps the previous project aside until the new one is saved (agent report v1.1: a recipe
// refused after createProject left an empty project on disk).
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { applyRecipe } from '../../src/catalog';
import { addStyleFinish } from '../../src/node/styleFinish';
import { createProject, readProject, writeProject } from '../../src/node/io';
import { settle } from '../../src/node/projectReplace';
import { project, scene } from '../../src/sdk';

const dirs: string[] = [];
const fresh = () => {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ml-overwrite-')), 'v.motion');
  dirs.push(path.dirname(dir));
  createProject(dir, { aspect: '9:16' });
  writeProject(dir, project({ name: 'antigo', aspect: '9:16', scenes: [scene('Original', 3, [])] }));
  return dir;
};
const sceneNames = (dir: string) => readProject(dir).scenes.map((s) => s.name);
afterEach(() => {
  settle(0);
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

describe('createProject overwrite', () => {
  it('a failure before the new project is saved brings the previous one back (not an empty project)', () => {
    const dir = fresh();
    createProject(dir, { aspect: '9:16', overwrite: true, style: 'minimal-corporativo' });
    addStyleFinish(dir, [0]); // setup writes do not count as saving
    const p = project({ name: 'novo', aspect: '9:16', scenes: [scene('Nova', 4, [])] });
    expect(() => applyRecipe(p, 'testimonial-rich', { quote: 'x', highlight: 'não está' }, { scene: 0 })).toThrow();
    expect(sceneNames(dir)).toEqual(['Cena 1']); // meanwhile: the skeleton (the CLI/MCP see the new project)
    settle(1); // the script dies with the error
    expect(sceneNames(dir)).toEqual(['Original']);
    expect(fs.readdirSync(dir)).not.toContain('.project.previous.json');
  });

  it('writeProject commits the new project; a clean exit keeps the skeleton', () => {
    const a = fresh();
    createProject(a, { overwrite: true });
    writeProject(a, project({ name: 'novo', aspect: '9:16', scenes: [scene('Nova', 4, [])] }));
    expect(fs.readdirSync(a)).not.toContain('.project.previous.json');
    settle(1); // a later failure (a render, say) does not undo a saved project
    expect(sceneNames(a)).toEqual(['Nova']);
    const b = fresh();
    createProject(b, { overwrite: true });
    settle(0);
    expect(sceneNames(b)).toEqual(['Cena 1']);
  });

  it('end to end: a script that throws after createProject(overwrite) leaves the previous project', () => {
    const dir = fresh();
    const script = path.join(path.dirname(dir), 'build.mts');
    const io = path.resolve('src/node/io.ts').replace(/\\/g, '/');
    const cat = path.resolve('src/catalog/index.ts').replace(/\\/g, '/');
    const sdk = path.resolve('src/sdk/index.ts').replace(/\\/g, '/');
    fs.writeFileSync(script, [
      `import { createProject, writeProject } from 'file:///${io}';`,
      `import { applyRecipe } from 'file:///${cat}';`,
      `import { project, scene } from 'file:///${sdk}';`,
      `const dir = ${JSON.stringify(dir)};`,
      `createProject(dir, { aspect: '9:16', overwrite: true });`,
      `const p = project({ name: 'novo', aspect: '9:16', scenes: [scene('Nova', 4, [])] });`,
      `applyRecipe(p, 'testimonial-rich', { quote: 'x', highlight: 'não está' }, { scene: 0 });`,
      `writeProject(dir, p);`,
    ].join('\n'));
    const r = spawnSync(process.execPath, ['--import', 'tsx', script], { encoding: 'utf8' });
    expect(r.status).toBe(1);
    expect(r.stderr).toMatch(/voltou ao project\.json anterior/);
    expect(sceneNames(dir)).toEqual(['Original']);
  }, 60_000);

  it('Ctrl+C (SIGINT) while the replacement waits restores too, and still ends the script', () => {
    const dir = fresh();
    const script = path.join(path.dirname(dir), 'sigint.mts');
    const io = path.resolve('src/node/io.ts').replace(/\\/g, '/');
    fs.writeFileSync(script, [
      `import { createProject } from 'file:///${io}';`,
      `createProject(${JSON.stringify(dir)}, { aspect: '9:16', overwrite: true });`,
      `process.emit('SIGINT', 'SIGINT');`, // what Ctrl+C delivers (an external kill on Windows cannot be caught)
      `setTimeout(() => console.log('ainda vivo'), 2000);`,
    ].join('\n'));
    const r = spawnSync(process.execPath, ['--import', 'tsx', script], { encoding: 'utf8' });
    expect(r.status === 0 && !r.signal).toBe(false);
    expect(r.stdout).not.toMatch(/ainda vivo/);
    expect(sceneNames(dir)).toEqual(['Original']);
    expect(fs.readdirSync(dir)).not.toContain('.project.previous.json');
  }, 60_000);
});
