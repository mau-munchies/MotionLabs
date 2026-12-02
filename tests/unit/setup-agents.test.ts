import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { AGENT_FILES, setup } from '../../cli/setup';
import { PACKAGE_ROOT } from '../../cli/paths';
import { wordHits } from '../../src/node/forbiddenWords';

const frontmatter = (text: string) => {
  const m = /^---\n([\s\S]*?)\n---\n/.exec(text);
  if (!m) return null;
  return Object.fromEntries(m[1].split('\n').map((l) => [l.slice(0, l.indexOf(':')).trim(), l.slice(l.indexOf(':') + 1).trim()]));
};

// the specialist agent: the skill orchestrates director → builder → visual critic, all installed by `motionlabs setup`
describe('motionlabs setup — skill + specialist subagents', () => {
  it('installs the skill and the 3 subagents into .claude/, and a second run changes nothing', () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-setup-'));
    try {
      const first = setup({ root, targets: ['claude'] });
      for (const f of AGENT_FILES) {
        const dst = path.join(root, '.claude', 'agents', f);
        expect(fs.existsSync(dst)).toBe(true);
        expect(first.find((c) => c.file === dst)?.action).toBe('created');
      }
      expect(fs.existsSync(path.join(root, '.claude', 'skills', 'motionlabs-video', 'SKILL.md'))).toBe(true);
      const again = setup({ root, targets: ['claude'] });
      expect(again.filter((c) => c.file.includes('.claude')).every((c) => c.action === 'unchanged')).toBe(true);
    } finally {
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  it('every subagent has a valid header whose name is the file name, and the skill calls each one', () => {
    const skill = fs.readFileSync(path.join(PACKAGE_ROOT, 'skills', 'motionlabs-video', 'SKILL.md'), 'utf8');
    for (const f of AGENT_FILES) {
      const text = fs.readFileSync(path.join(PACKAGE_ROOT, 'agents', f), 'utf8');
      const fm = frontmatter(text);
      expect(fm, f).not.toBeNull();
      expect(fm!.name).toBe(f.replace(/\.md$/, ''));
      expect(fm!.description.length).toBeGreaterThan(40);
      expect(skill).toContain(fm!.name);
    }
    // the agent files ship with the npm package
    const pkg = JSON.parse(fs.readFileSync(path.join(PACKAGE_ROOT, 'package.json'), 'utf8')) as { files: string[] };
    expect(pkg.files).toContain('agents');
  });

  // names of competitors and clients never go in the repo: compared by hash (src/node/forbiddenWords.ts), never written here
  it('no agent file, the skill or the guide reference mentions a competitor or a client', () => {
    const files = [...AGENT_FILES.map((f) => path.join('agents', f)), path.join('skills', 'motionlabs-video', 'SKILL.md'), path.join('docs', 'guide', 'direcao.md')];
    for (const f of files) {
      const abs = path.join(PACKAGE_ROOT, f);
      expect(fs.existsSync(abs), `${f}: arquivo ausente`).toBe(true);
      const lines = fs.readFileSync(abs, 'utf8').split(/\r?\n/);
      const hits = lines.flatMap((l, i) => (wordHits(l).length ? [i + 1] : []));
      expect(hits, `${f}: linhas com nome proibido`).toEqual([]);
    }
  });
});
