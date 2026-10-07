import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { ROOT_DIR, isReadOnlyTemplate, projectsDir } from '../../server/files';

describe('ready-made projects are read-only (QA P2-32 / P3-83)', () => {
  it('templates and feature demos are read-only, in any spelling', () => {
    expect(isReadOnlyTemplate(path.join(ROOT_DIR, 'examples', 'projects', 'reel-batida.motion'))).toBe(true);
    expect(isReadOnlyTemplate(path.join(ROOT_DIR, 'examples', 'projects', 'reel-batida.motion', 'assets'))).toBe(true);
    expect(isReadOnlyTemplate(path.join(ROOT_DIR, 'examples', 'projects'))).toBe(true);
    expect(isReadOnlyTemplate(path.join(projectsDir(), 'comp-demo.motion'))).toBe(true);
  });
  it('a user project or another folder is not', () => {
    expect(isReadOnlyTemplate(path.join(projectsDir(), 'meu-video.motion'))).toBe(false);
    expect(isReadOnlyTemplate(path.join(projectsDir(), 'demo-final.motion'))).toBe(false);
    expect(isReadOnlyTemplate(path.join(ROOT_DIR, 'examples', 'out'))).toBe(false);
  });
});
