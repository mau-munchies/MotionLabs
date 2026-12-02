import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { checkDirection, directionSummary, formatDirection } from '../../src/node/direction';
import { createProject } from '../../src/node';

const dirs: string[] = [];
function tmpWith(files: Record<string, string>) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-direction-'));
  dirs.push(dir);
  for (const [name, body] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), body);
  return dir;
}
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

const SPEC = ['# SPEC', '## Números', '| termo | valor |', '|---|---|', '| entrada rápida | 0,35 s · out-expo |', '| título | 96 px · #F5EFE2 |',
  '## Ritmo', '| trecho (s) | o que muda |', '|---|---|', '| 0–1,2 | pergunta entra por palavra |', '| 1,2–3 | celular sobe |',
  '## BANNED', '- título que respira depois de pousar', '- logo pequeno no canto', '- toda cena entrando do mesmo jeito', ''].join('\n');
const STORY = '# STORYLINES\n## 1. O troco que some\nx\n## 2. Calendário vira celular\ny\n## 3. Ousada: o app narra\nz\nEscolhida: 1 — para o scroll no quadro 0.\n';

describe('direção verificável', () => {
  it('em dia', () => {
    const dir = tmpWith({ 'SPEC.md': SPEC, 'STORYLINES.md': STORY });
    expect(checkDirection(dir)).toEqual([]);
    expect(directionSummary(dir)).toBe('\nDireção: em dia (STORYLINES.md, SPEC.md).');
    expect(formatDirection([])).toBe('Direção em dia.');
  });

  it('adjetivo sem número e trecho longo, com linha', () => {
    const dir = tmpWith({ 'STORYLINES.md': STORY, 'SPEC.md': SPEC.replace('96 px · #F5EFE2', 'grande e elegante').replace('| 1,2–3 |', '| 1,2–3,8 |') });
    expect(checkDirection(dir).map((i) => [i.rule, i.line, i.message])).toEqual([
      ['spec-vague', 6, 'adjetivo sem número: grande, elegante'],
      ['spec-rhythm', 11, 'trecho de 2,6 s sem mudança planejada (1,2–3,8)'],
    ]);
    const text = formatDirection(checkDirection(dir));
    expect(text.split('\n')[0]).toMatch(/^- SPEC\.md:6 adjetivo sem número: grande, elegante → /);
    expect(directionSummary(dir)).toMatch(/^\nDireção: 2 ponto\(s\) — SPEC\.md:6 adjetivo sem número: grande, elegante; SPEC\.md:11 trecho de 2,6 s/);
  });

  it('storylines sem a ousada e sem escolha; GAPS só na entrega', () => {
    const dir = tmpWith({ 'SPEC.md': SPEC, 'STORYLINES.md': STORY.replace('Ousada: ', '').replace(/Escolhida:.*\n/, '') });
    expect(checkDirection(dir).map((i) => i.rule)).toEqual(['storylines-bold', 'storylines-choice']);
    expect(checkDirection(dir, { delivery: true }).map((i) => i.rule)).toContain('gaps-missing');
    fs.writeFileSync(path.join(dir, 'GAPS.md'), '# GAPS\n\n');
    expect(checkDirection(dir, { delivery: true }).map((i) => i.rule)).toContain('gaps-empty');
    fs.writeFileSync(path.join(dir, 'GAPS.md'), '# GAPS\n- nada ficou de fora\n');
    expect(checkDirection(dir, { delivery: true }).map((i) => i.rule)).not.toContain('gaps-empty');
  });

  it('projeto sem arquivos de direção: o review não ganha linha', () => {
    expect(directionSummary(tmpWith({}))).toBe('');
  });

  it('arquivos ausentes, seções faltando, contagem e BANNED curto', () => {
    expect(checkDirection(tmpWith({})).map((i) => i.rule)).toEqual(['storylines-missing', 'spec-missing']);
    const dir = tmpWith({
      'STORYLINES.md': '## a\n## b\nEscolhida: 1\n',
      'SPEC.md': '# SPEC\n## Números\n| a | 1 s |\n## BANNED\n- um\n- dois\n',
    });
    const got = checkDirection(dir).map((i) => i.rule);
    expect(got).toEqual(['storylines-count', 'storylines-bold', 'spec-section', 'spec-banned']);
  });

  it('palavra vaga: sem acento, caixa e com flexão; dentro de BANNED e de títulos não conta', () => {
    const spec = ['# SPEC', '## Números', 'Uma Animação RÁPIDA e sutis.', 'Vídeo limpo de 3 s', '## Ritmo', '## BANNED', '- visual moderno', '## Fim grande'].join('\n');
    const issues = checkDirection(tmpWith({ 'SPEC.md': spec })).filter((i) => i.rule === 'spec-vague');
    expect(issues.map((i) => [i.line, i.message])).toEqual([[3, 'adjetivo sem número: rapido, sutil']]);
  });

  it('ritmo curto demais frente à duração do project.json', () => {
    const dir = tmpWith({ 'STORYLINES.md': STORY, 'SPEC.md': SPEC });
    createProject(dir, { name: 'x' });
    const dur = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')).settings.durationSec as number;
    const got = checkDirection(dir).filter((i) => i.rule === 'spec-rhythm');
    if (dur - 0.5 > 3) expect(got.map((i) => i.line)).toEqual([11]);
    else expect(got).toEqual([]);
  });
});
