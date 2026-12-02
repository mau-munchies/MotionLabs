/**
 * Direção verificável — confere os três arquivos de direção que o agente deixa na pasta do projeto:
 *   STORYLINES.md (3 linhas de história, uma ousada, uma escolhida), SPEC.md (números, ritmo, BANNED) e
 *   GAPS.md (o que ficou de fora; só cobrado na entrega). Nada disso entra no project.json nem no render.
 */
import fs from 'node:fs';
import path from 'node:path';
import { readProject, resolveProjectDir } from './io';

export type DirectionRule =
  | 'storylines-missing' | 'storylines-count' | 'storylines-bold' | 'storylines-choice'
  | 'spec-missing' | 'spec-section' | 'spec-vague' | 'spec-rhythm' | 'spec-banned'
  | 'gaps-missing' | 'gaps-empty';

export interface DirectionIssue {
  file: 'STORYLINES.md' | 'SPEC.md' | 'GAPS.md';
  rule: DirectionRule;
  line?: number;
  message: string;
  fix: string;
}

/** Adjetivos que não dizem nada sem um número ao lado (sem acento e sem caixa; casam com flexão de gênero e número). */
export const VAGUE_WORDS = [
  'moderno', 'clean', 'limpo', 'suave', 'rapido', 'lento', 'elegante', 'dinamico', 'impactante', 'sutil', 'grande', 'pequeno',
  'forte', 'premium', 'minimalista', 'vibrante', 'leve', 'fluido', 'sofisticado', 'marcante', 'energico', 'delicado',
] as const;

const norm = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

const VAGUE_RE = VAGUE_WORDS.map((word) => {
  const last = word[word.length - 1];
  const inflects = 'oael'.includes(last);
  const stem = inflects ? word.slice(0, -1) : word;
  const suffix = last === 'o' ? '(?:o|a|os|as)' : last === 'a' ? '(?:a|as)' : last === 'e' ? '(?:e|es)' : last === 'l' ? '(?:l|s)' : 's?';
  return { word, re: new RegExp(`(?<![a-z0-9])${stem}${suffix}(?![a-z0-9])`) };
});

const fmt = (n: number) => String(Math.round(n * 100) / 100).replace('.', ',');
const num = (s: string) => parseFloat(s.replace(',', '.'));

function readLines(file: string): string[] | null {
  try {
    return fs.readFileSync(file, 'utf8').replace(/^﻿/, '').split(/\r?\n/);
  } catch {
    return null;
  }
}

function checkStorylines(file: string): DirectionIssue[] {
  const lines = readLines(file);
  const f = 'STORYLINES.md' as const;
  if (!lines) {
    return [{ file: f, rule: 'storylines-missing', message: 'arquivo não existe na pasta do projeto',
      fix: 'escreva 3 linhas de história (## 1., ## 2., ## 3.), uma delas ousada, e a linha "Escolhida: N — por quê"' }];
  }
  const out: DirectionIssue[] = [];
  const titles = lines.filter((l) => /^##\s/.test(l));
  if (titles.length !== 3) {
    out.push({ file: f, rule: 'storylines-count', message: `${titles.length} linha(s) de história, deveriam ser 3`,
      fix: 'deixe exatamente 3 títulos "## " (um por linha de história)' });
  }
  if (!titles.some((t) => norm(t).includes('ousad'))) {
    out.push({ file: f, rule: 'storylines-bold', message: 'nenhuma das linhas de história está marcada como ousada',
      fix: 'ponha "Ousada:" no título de uma delas (a que arrisca mais)' });
  }
  if (!lines.some((l) => /^\s*(?:\*\*)?Escolhida:/.test(l))) {
    out.push({ file: f, rule: 'storylines-choice', message: 'falta a linha "Escolhida:"',
      fix: 'acrescente "Escolhida: N — por quê" dizendo qual história segue e por quê' });
  }
  return out;
}

interface Section { name: string; start: number; end: number }

function checkSpec(file: string, dir: string): DirectionIssue[] {
  const lines = readLines(file);
  const f = 'SPEC.md' as const;
  if (!lines) {
    return [{ file: f, rule: 'spec-missing', message: 'arquivo não existe na pasta do projeto',
      fix: 'escreva SPEC.md com as seções "## Números", "## Ritmo" e "## BANNED"' }];
  }
  const out: DirectionIssue[] = [];
  // sections: "## " headings, normalized; a section runs until the next heading of level 1–2 (0-based line indexes)
  const sections: Section[] = [];
  lines.forEach((l, i) => {
    if (/^#{1,2}\s/.test(l)) {
      if (sections.length) sections[sections.length - 1].end = i;
      sections.push({ name: /^##\s/.test(l) ? norm(l.replace(/^##\s+/, '')).trim() : '', start: i, end: lines.length });
    }
  });
  const find = (key: string) => sections.find((s) => s.name.startsWith(key));
  const numeros = find('numeros'), ritmo = find('ritmo'), banned = find('banned');
  for (const [sec, title] of [[numeros, 'Números'], [ritmo, 'Ritmo'], [banned, 'BANNED']] as const) {
    if (!sec) out.push({ file: f, rule: 'spec-section', message: `falta a seção "## ${title}"`, fix: `acrescente a seção "## ${title}" ao SPEC.md` });
  }

  // adjectives with no number on the line (outside headings, table separators and the BANNED list)
  lines.forEach((l, i) => {
    if (!l.trim() || /^\s*#/.test(l) || /^\s*\|?[\s:|-]*-[\s:|-]*\|?\s*$/.test(l)) return;
    if (banned && i > banned.start && i < banned.end) return;
    if (/\d/.test(l)) return;
    const n = norm(l);
    const hits = VAGUE_RE.map((v) => ({ word: v.word, at: n.search(v.re) })).filter((h) => h.at >= 0).sort((a, b) => a.at - b.at);
    if (hits.length) {
      out.push({ file: f, rule: 'spec-vague', line: i + 1, message: `adjetivo sem número: ${hits.map((h) => h.word).join(', ')}`,
        fix: 'troque o adjetivo por um número (segundos, px, cor, easing) ou apague a linha' });
    }
  });

  // rhythm: every row is "a–b | o que muda"; no stretch longer than 2 s, and it must reach the end of the video
  if (ritmo) {
    const rows: { line: number; a: number; b: number; cell: string }[] = [];
    for (let i = ritmo.start + 1; i < ritmo.end; i++) {
      const l = lines[i].trim();
      if (!l.startsWith('|')) continue;
      const cell = l.replace(/^\|/, '').split('|')[0].trim();
      const m = cell.match(/^(\d+(?:[.,]\d+)?)\s*[-–—]\s*(\d+(?:[.,]\d+)?)\s*s?$/);
      if (m) rows.push({ line: i + 1, a: num(m[1]), b: num(m[2]), cell });
    }
    for (const r of rows) {
      const len = Math.round((r.b - r.a) * 100) / 100;
      if (len > 2) {
        out.push({ file: f, rule: 'spec-rhythm', line: r.line, message: `trecho de ${fmt(len)} s sem mudança planejada (${r.cell})`,
          fix: 'quebre o trecho: planeje uma mudança (entrada, troca, movimento) a cada 2 s no máximo' });
      }
    }
    if (rows.length && fs.existsSync(path.join(dir, 'project.json'))) {
      try {
        const duration = readProject(dir).settings.durationSec;
        const last = rows.reduce((a, r) => (r.b > a.b ? r : a));
        if (last.b < duration - 0.5) {
          out.push({ file: f, rule: 'spec-rhythm', line: last.line, message: `o ritmo termina em ${fmt(last.b)} s, mas o vídeo dura ${fmt(duration)} s`,
            fix: 'cubra a tabela de ritmo até o fim do vídeo' });
        }
      } catch { /* project.json inválido: quem reclama é o validate */ }
    }
  }

  if (banned) {
    let items = 0;
    for (let i = banned.start + 1; i < banned.end; i++) if (/^\s*-\s+\S/.test(lines[i])) items++;
    if (items < 3) {
      out.push({ file: f, rule: 'spec-banned', line: banned.start + 1, message: `BANNED com ${items} item(ns), precisa de pelo menos 3`,
        fix: 'liste ao menos 3 coisas que este vídeo não pode ter, uma por linha começando com "- "' });
    }
  }
  return out.sort((a, b) => (a.line ?? 0) - (b.line ?? 0));
}

function checkGaps(file: string): DirectionIssue[] {
  const lines = readLines(file);
  const f = 'GAPS.md' as const;
  if (!lines) {
    return [{ file: f, rule: 'gaps-missing', message: 'arquivo não existe na pasta do projeto',
      fix: 'escreva GAPS.md com o que ficou de fora ou aquém do planejado (ou "nada" e por quê)' }];
  }
  if (!lines.some((l) => l.trim() && !/^\s*#/.test(l))) {
    return [{ file: f, rule: 'gaps-empty', message: 'GAPS.md está vazio (só títulos)',
      fix: 'liste o que ficou de fora ou aquém do planejado, ou escreva que nada ficou e por quê' }];
  }
  return [];
}

/** Confere STORYLINES.md e SPEC.md (e, com `delivery`, GAPS.md) na pasta do projeto, nessa ordem. */
export function checkDirection(dir: string, opts: { delivery?: boolean } = {}): DirectionIssue[] {
  const root = resolveProjectDir(dir);
  return [
    ...checkStorylines(path.join(root, 'STORYLINES.md')),
    ...checkSpec(path.join(root, 'SPEC.md'), root),
    ...(opts.delivery ? checkGaps(path.join(root, 'GAPS.md')) : []),
  ];
}

const where = (i: DirectionIssue) => `${i.file}${i.line ? `:${i.line}` : ''}`;

/** Uma linha por ponto: `- SPEC.md:6 adjetivo sem número: grande, elegante → <como corrigir>`. */
export function formatDirection(issues: DirectionIssue[]): string {
  if (!issues.length) return 'Direção em dia.';
  return issues.map((i) => `- ${where(i)} ${i.message} → ${i.fix}`).join('\n');
}

/** Uma linha para o fim do review; vazia quando a pasta não tem arquivos de direção (o review fica como era). */
export function directionSummary(dir: string): string {
  const root = resolveProjectDir(dir);
  if (!fs.existsSync(path.join(root, 'STORYLINES.md')) && !fs.existsSync(path.join(root, 'SPEC.md'))) return '';
  const issues = checkDirection(root);
  if (!issues.length) return '\nDireção: em dia (STORYLINES.md, SPEC.md).';
  const top = issues.slice(0, 3).map((i) => `${where(i)} ${i.message}`).join('; ');
  return `\nDireção: ${issues.length} ponto(s) — ${top}; rode \`project_review\` (ou \`motionlabs direction\`)`;
}
