/**
 * Edit recipes: transitions between two clips (the target layer and the clip that follows it in the scene) and the
 * cut on the beat. They change the project with the edit operations (src/sdk/edit.ts) — the same ones the editor's
 * timeline and the SDK's `sequence` use.
 */
import { z } from 'zod';
import { EditError, cutOnBeat, nextClip, snapToBeat, transition, type ClipTransition } from '../../sdk';
import { color, num } from '../helpers';
import { recipe, type EditContext } from '../types';

const nextParam = z.string().optional().describe('id da camada que entra (padrão: a próxima que começa depois desta)');

function clipTransition(kind: Exclude<ClipTransition, 'cut'>) {
  return (p: { duration: number; next?: string; color?: string }, ctx: EditContext) => {
    const b = nextClip(ctx.scene, ctx.target, p.next);
    const { width, height } = ctx.project.settings;
    const ids = new Set(ctx.scene.layers.map((l) => l.id));
    let dipId = `${ctx.target.id}_dip`;
    for (let k = 2; ids.has(dipId); k++) dipId = `${ctx.target.id}_dip${k}`;
    const r = transition(ctx.scene, ctx.target.id, b.id, { kind, duration: p.duration, color: p.color, width, height, dipId });
    return { notes: [`transição de "${ctx.target.name}" para "${b.name}"`, ...r.notes], added: r.dip ? [r.dip] : [] };
  };
}

const crossfade = recipe({
  id: 'clip-crossfade', name: 'Fusão entre clipes', category: 'transicao', tags: ['edição', 'fusão', 'crossfade', 'dissolve', 'clipes', 'vídeo', 'corte suave'], energy: 'calma',
  description: 'O clipe seguinte se sobrepõe ao fim deste e aparece por cima com um fade suave — a dissolve clássica de edição.',
  target: 'layer',
  params: z.object({ duration: num(0.5, 0.1, 2, 'duração da fusão (s)'), next: nextParam }),
  apply: () => ({}),
  edit: clipTransition('crossfade'),
  preview: { duration: 6, window: [2.2, 4.2] },
});

const dip = recipe({
  id: 'dip-to-black', name: 'Mergulho no preto', category: 'transicao', tags: ['edição', 'fade', 'preto', 'mergulho', 'dip', 'clipes', 'vídeo'], energy: 'calma',
  description: 'O clipe escurece até o preto e o seguinte nasce dele — pausa elegante entre momentos (troque a cor para um mergulho no branco).',
  target: 'layer',
  params: z.object({ duration: num(0.8, 0.2, 2, 'duração total (s)'), color: color('#000000', 'cor do mergulho'), next: nextParam }),
  apply: () => ({}),
  edit: clipTransition('dip'),
  preview: { duration: 6, window: [2.2, 4.2] },
});

const whip = recipe({
  id: 'whip-cut', name: 'Corte em chicote', category: 'transicao', tags: ['edição', 'chicote', 'whip', 'corte', 'clipes', 'vídeo', 'energia'], energy: 'intensa',
  description: 'Este clipe sai voando para o lado e o próximo chega do outro, com motion blur — corte com energia entre dois clipes.',
  target: 'layer',
  params: z.object({ duration: num(0.4, 0.15, 1, 'duração (s)'), next: nextParam }),
  apply: () => ({}),
  edit: clipTransition('whip'),
  preview: { duration: 6, window: [2.2, 4.2] },
});

const beatCut = recipe({
  id: 'cut-on-beat', name: 'Corte na batida', category: 'transicao', tags: ['edição', 'batida', 'beat', 'ritmo', 'corte', 'música', 'clipes'], energy: 'média',
  description: 'Move o corte entre este clipe e o seguinte para a batida mais próxima da trilha (settings.beat), sem mudar o que cada clipe mostra.',
  target: 'layer',
  params: z.object({ division: z.enum(['1', '2', '4']).default('1').describe('1 = batida, 2 = meia batida, 4 = quarto de batida'), next: nextParam }),
  apply: () => ({}),
  edit: (p, ctx) => {
    const grid = ctx.project.settings.beat;
    if (!grid) throw new EditError('o projeto não tem grade de batida (settings.beat): importe a trilha e rode motionlabs audio analyze --set-beat');
    const b = nextClip(ctx.scene, ctx.target, p.next);
    const s0 = ctx.scene.start;
    const r = cutOnBeat(ctx.scene, ctx.target.id, b.id, (t) => snapToBeat(s0 + t, grid, Number(p.division)) - s0);
    return { notes: [`corte entre "${ctx.target.name}" e "${b.name}" em ${r.cut} s da cena`, ...r.notes] };
  },
  preview: { duration: 6, window: [2.2, 4.2] },
});

export const EDIT_RECIPES = [crossfade, dip, whip, beatCut];
