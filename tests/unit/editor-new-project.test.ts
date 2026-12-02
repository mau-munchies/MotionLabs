import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { buildNewProject, formatSize, NEW_FORMATS, sceneRecipes } from '../../src/editor/newProjectSpec';
import { matchShortcut, SHORTCUT_GROUPS, SHORTCUTS } from '../../src/editor/shortcuts';
import { validateProject } from '../../src/node/io';

const valid = (p: unknown) => {
  const r = validateProject(JSON.parse(JSON.stringify(p)));
  return r.ok ? [] : r.issues;
};

describe('Novo projeto', () => {
  it('blank: name, format size and length', () => {
    for (const f of NEW_FORMATS) {
      const { project } = buildNewProject({ name: '  Campanha  ', aspect: f.aspect, duration: 8 });
      expect(project.name).toBe('Campanha');
      expect([project.settings.width, project.settings.height]).toEqual(formatSize(f.aspect));
      expect(project.settings.aspect).toBe(f.aspect);
      expect(project.settings.durationSec).toBe(8);
      expect(project.scenes[0].layers).toEqual([]);
      expect(valid(project)).toEqual([]);
    }
    expect(formatSize('9:16', 2)).toEqual([2160, 3840]);
    expect(buildNewProject({ name: '', aspect: '1:1' }).project.name).toBe('Sem título');
  });

  it('every catalog scene can start a project, in every format, and the result validates', () => {
    const scenes = sceneRecipes();
    expect(scenes.length).toBeGreaterThan(5);
    expect(scenes.every((r) => r.category === 'cena' && r.target === 'scene')).toBe(true);
    for (const r of scenes)
      for (const f of NEW_FORMATS) {
        const { project } = buildNewProject({ name: r.name, aspect: f.aspect, recipe: r.id });
        expect(project.scenes[0].layers.length, `${r.id} ${f.aspect}`).toBeGreaterThan(0);
        expect(valid(project), `${r.id} ${f.aspect}`).toEqual([]);
      }
    expect(() => buildNewProject({ name: 'x', aspect: '9:16', recipe: 'nada' })).toThrow(/receita inexistente/);
  }, 60_000);
});

describe('shortcuts: one table for the keys and the panel', () => {
  const ev = (key: string, m: { ctrl?: boolean; shift?: boolean; alt?: boolean } = {}) => ({ key, ctrlKey: !!m.ctrl, metaKey: false, shiftKey: !!m.shift, altKey: !!m.alt });

  it('ids are unique, every entry has a group, label and keys', () => {
    expect(new Set(SHORTCUTS.map((s) => s.id)).size).toBe(SHORTCUTS.length);
    for (const s of SHORTCUTS) {
      expect(SHORTCUT_GROUPS).toContain(s.group);
      expect(s.label.length && (s.keys.length || s.hint?.length)).toBeTruthy();
    }
  });

  it('specific combinations win over general ones; typing only lets save through', () => {
    expect(matchShortcut(ev('d', { ctrl: true, shift: true }))?.id).toBe('split');
    expect(matchShortcut(ev('D', { ctrl: true }))?.id).toBe('duplicate');
    expect(matchShortcut(ev('z', { ctrl: true, shift: true }))?.id).toBe('redo');
    expect(matchShortcut(ev('z', { ctrl: true }))?.id).toBe('undo');
    expect(matchShortcut(ev('y', { ctrl: true }))?.id).toBe('redo');
    expect(matchShortcut(ev('v', { ctrl: true }))?.id).toBe('paste-keyframes');
    expect(matchShortcut(ev('v'))?.id).toBe('select');
    expect(matchShortcut(ev('ArrowRight', { shift: true }))?.id).toBe('frame-forward-10');
    expect(matchShortcut(ev('ArrowLeft'))?.id).toBe('frame-back');
    expect(matchShortcut(ev('S', { ctrl: true, shift: true }))?.id).toBe('save-as');
    expect(matchShortcut(ev('?', { shift: true }))?.id).toBe('help');
    expect(matchShortcut(ev('s', { ctrl: true }), { typing: true })?.id).toBe('save');
    expect(matchShortcut(ev('Delete'), { typing: true })).toBeNull();
    expect(matchShortcut(ev('q'))).toBeNull();
  });

  it('every keyboard shortcut is handled somewhere in the editor (the panel never lists a key that does nothing)', () => {
    // ids que a Base declarou para a v1.5; o bloco que tratar um id apaga-o da SUA linha
    const PENDING = new Set<string>([
      // bloco B
      'play-reverse', 'pause', 'play-forward', 'mark-in', 'mark-out', 'clear-in', 'clear-out', 'mute', 'fullscreen', 'tool-blade', 'tool-snap', 'tool-range', 'zoom-selection', 'select-before', 'select-after',
      // bloco C
      'palette', 'view-safe-area', 'ask-agent', 'annotate-pin',
      // fim
    ]);
    const dir = path.resolve('src/editor');
    const src = (fs.readdirSync(dir, { recursive: true }) as string[])
      .filter((f) => /\.tsx?$/.test(f) && path.basename(f) !== 'shortcuts.ts')
      .map((f) => fs.readFileSync(path.join(dir, f), 'utf8')).join('\n');
    const handled = (id: string) => src.includes(`case '${id}':`) || src.includes(`id === '${id}'`);
    for (const s of SHORTCUTS.filter((x) => x.keys.length)) expect(handled(s.id), s.id).toBe(!PENDING.has(s.id));
  });
});
