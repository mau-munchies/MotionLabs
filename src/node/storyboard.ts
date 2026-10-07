/**
 * Storyboard as a formal step (PLANO-V2 P8, "the pattern of the best prompt-motion prompts"): before rendering the MP4,
 * the agent shows the scene grid (times, the line each scene says), the beat map and 4 key stills — hook, the two
 * central beats, the last frame — and checks them against the brief. One engine session (reuses review's sheet).
 */
import type { Layer, Project } from '../model/schema';
import { readProject, resolveProjectDir } from './io';
import { reviewProject } from './review';

export interface StoryboardResult {
  dir: string;
  scenes: { index: number; name: string; start: number; end: number; duration: number; line: string; onBeat: boolean | null }[];
  beat: { bpm: number; beats: number; cutsOnBeat: number; cuts: number } | null;
  times: number[];
  sheet?: Buffer;
}

const r2 = (t: number) => Math.round(t * 100) / 100;

/** the line a scene says: its biggest text (what a viewer reads first) */
function sceneLine(layers: Layer[]): string {
  const texts = layers
    .filter((l): l is Extract<Layer, { type: 'text' }> => l.type === 'text')
    .sort((a, b) => b.props.fontSize - a.props.fontSize);
  return texts[0]?.props.content.replace(/\s+/g, ' ').trim().slice(0, 60) ?? '';
}

/** 4 key moments: hook (by 0.6 s), the middle of the two longest middle scenes, the last frame */
export function keyTimes(p: Pick<Project, 'settings' | 'scenes'>): number[] {
  const { durationSec: D, fps } = p.settings;
  const last = Math.max(0, D - 1 / fps);
  const first = p.scenes[0];
  const hook = Math.min(0.6, (first?.duration ?? D) / 2);
  const middle = p.scenes.slice(1, -1).length ? p.scenes.slice(1, -1) : p.scenes;
  const two = [...middle].sort((a, b) => b.duration - a.duration).slice(0, 2).sort((a, b) => a.start - b.start);
  const mids = two.map((sc) => sc.start + sc.duration * 0.6);
  while (mids.length < 2) mids.push(D * (mids.length ? 0.66 : 0.33));
  const snap = (t: number) => Math.min(last, Math.max(0, Math.round(t * fps) / fps));
  return [...new Set([hook, ...mids, last].map(snap))].sort((a, b) => a - b);
}

export async function storyboardProject(dirOrFile: string, o: { width?: number } = {}): Promise<StoryboardResult> {
  const dir = resolveProjectDir(dirOrFile);
  const p = readProject(dir);
  const { fps } = p.settings;
  const beat = p.settings.beat;
  const period = beat ? 60 / beat.bpm : 0;
  const onBeat = (t: number) => {
    if (!beat) return null;
    const k = (t - (beat.offset ?? 0)) / period;
    return Math.abs(k - Math.round(k)) * period <= 1 / fps + 1e-6;
  };
  const scenes = p.scenes.map((sc, i) => ({
    index: i + 1, name: sc.name, start: r2(sc.start), end: r2(sc.start + sc.duration), duration: r2(sc.duration),
    line: sceneLine(sc.layers), onBeat: i === 0 ? null : onBeat(sc.start),
  }));
  const cuts = scenes.slice(1);
  const times = keyTimes(p);
  const r = await reviewProject(dir, { times, columns: 4, width: o.width ?? 300, lint: { rules: {} } });
  return {
    dir, scenes, times, sheet: r.sheet,
    beat: beat ? { bpm: beat.bpm, beats: Math.floor((p.settings.durationSec - (beat.offset ?? 0)) / period) + 1, cuts: cuts.length, cutsOnBeat: cuts.filter((c) => c.onBeat).length } : null,
  };
}

export function formatStoryboard(s: StoryboardResult, sheetWhere?: string): string {
  const lines = ['Storyboard — confira com o briefing ANTES do render do MP4', ''];
  for (const sc of s.scenes)
    lines.push(`${String(sc.index).padStart(2)}. ${sc.name.padEnd(18).slice(0, 18)} ${sc.start.toFixed(2)}–${sc.end.toFixed(2)} s (${sc.duration.toFixed(2)} s)${sc.onBeat === false ? ' · corte FORA da batida' : sc.onBeat ? ' · na batida' : ''}${sc.line ? `  "${sc.line}"` : ''}`);
  lines.push('');
  lines.push(s.beat
    ? `Batidas: ${s.beat.bpm} BPM, ${s.beat.beats} batidas; ${s.beat.cutsOnBeat}/${s.beat.cuts} cortes na batida${s.beat.cutsOnBeat < s.beat.cuts ? ' (snapToBeat / onBeats alinham os cortes)' : ''}`
    : 'Sem grade de batidas (settings.beat): ritmo livre. Com trilha, `motionlabs audio analyze --set-beat` cria a grade.');
  lines.push(`Stills-chave: ${s.times.map((t) => `${t.toFixed(2)} s`).join(' · ')} (gancho, os dois momentos centrais, último quadro)${sheetWhere ? `\n${sheetWhere}` : ''}`);
  lines.push('', 'Antes do MP4: o gancho mostra o que o briefing pede? A ordem das cenas é a do briefing? Os números batem entre cenas? O último quadro está completo?');
  return lines.join('\n');
}
