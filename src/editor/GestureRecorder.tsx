import { useEffect, useRef } from 'react';
import { create } from 'zustand';
import { appendSample, applyGesture, type GestureSample } from '../model/gesture';
import { numAt } from '../model/interpolate';
import { findLayer, layerLocalTime } from '../model/project';
import type { Layer } from '../model/schema';
import { isEditLocked, notifyLocked, useEditor } from '../state/store';
import { toast } from './ui/Toast';

/** "Gravar movimento": 3-2-1, o projeto toca da agulha e o arraste no palco vira keyframes de x/y (model/gesture.ts). */
export const COUNTDOWN_STEP_MS = 1000;

type Phase = 'idle' | 'countdown' | 'armed' | 'recording';
export const useGestureRec = create<{ phase: Phase; layerId: string | null; count: number }>(() => ({ phase: 'idle', layerId: null, count: 0 }));

/** a gravação mexe só em x/y: com pai, trajetória, câmera, cursor ou camada travada o x/y não é "a posição no palco" */
export function gestureBlocker(layer: Layer): string | null {
  if (layer.locked) return 'Camada travada: destrave para gravar movimento';
  if (layer.type === 'camera' || layer.type === 'cursor') return 'Câmera e cursor têm o movimento próprio (pontos e trajeto); não dá para gravar um gesto neles';
  if (layer.parent) return 'A camada tem pai: a posição é relativa a ele. Solte o pai para gravar movimento';
  if (layer.motionPath?.points.length) return 'A camada segue uma trajetória: remova-a para gravar movimento';
  return null;
}

/** estado de uma gravação em curso (fora do React: Esc/cancelar precisam alcançá-lo de qualquer lugar) */
const run = {
  timer: 0 as ReturnType<typeof setTimeout> | 0,
  samples: [] as GestureSample[],
  x0: 0,
  y0: 0,
  /** onde o ponteiro estava ao apertar e onde está agora (px do projeto) */
  p0: [0, 0] as [number, number],
  p: [0, 0] as [number, number],
  /** stops watching the agent lock (set while a take is on) */
  unwatch: null as (() => void) | null,
};

/** true while a take (countdown, armed or recording) is on: the editor's own shortcuts stay off then, except Esc (cancels) */
export const isGestureRecording = (): boolean => useGestureRec.getState().phase !== 'idle';

function reset() {
  if (run.timer) clearTimeout(run.timer);
  run.timer = 0;
  run.samples = [];
  run.unwatch?.();
  run.unwatch = null;
  useGestureRec.setState({ phase: 'idle', layerId: null, count: 0 });
}

export function startGestureRecording(layerId: string): void {
  if (useGestureRec.getState().phase !== 'idle') return;
  const s = useEditor.getState();
  // the agent is writing: the take could not be saved
  if (isEditLocked(s)) return notifyLocked();
  const hit = findLayer(s.project, layerId);
  if (!hit || gestureBlocker(hit.layer) || s.gesture) return;
  s.setPlaying(false);
  useGestureRec.setState({ phase: 'countdown', layerId, count: 3 });
  // the lock coming on mid-take would refuse every sample and the final keyframes: stop now and say why
  run.unwatch = useEditor.subscribe((st) => {
    if (!isEditLocked(st) || !run.unwatch) return;
    run.unwatch(); // first: cancelling changes the store again
    run.unwatch = null;
    cancelGestureRecording();
    toast('O agente começou a gravar o projeto: a gravação do movimento foi cancelada. Tente de novo quando ele terminar.', 'info');
  });
  const step = () => {
    const { phase, count } = useGestureRec.getState();
    if (phase !== 'countdown') return;
    if (count <= 1) {
      useGestureRec.setState({ phase: 'armed', count: 0 });
      useEditor.getState().setPlaying(true);
      return;
    }
    useGestureRec.setState({ count: count - 1 });
    run.timer = setTimeout(step, COUNTDOWN_STEP_MS);
  };
  run.timer = setTimeout(step, COUNTDOWN_STEP_MS);
}

/** Esc (ou a camada sumiu): pausa e, se já tinha começado a gravar, devolve o projeto ao instantâneo, sem passo no Desfazer */
export function cancelGestureRecording(): void {
  const { phase } = useGestureRec.getState();
  if (phase === 'idle') return;
  try {
    const s = useEditor.getState();
    s.setPlaying(false);
    if (phase === 'recording' && s.gesture) useEditor.setState({ project: s.gesture, gesture: null });
  } finally {
    reset();
  }
}

/** solta o mouse: grava os keyframes simplificados como UM passo do Desfazer (menos de 2 amostras: nada muda) */
function finishGestureRecording(): void {
  const { phase, layerId } = useGestureRec.getState();
  if (phase !== 'recording' || !layerId) return;
  try {
    const s = useEditor.getState();
    s.setPlaying(false);
    const base = s.gesture;
    const orig = base ? findLayer(base, layerId)?.layer : undefined;
    // the layer may have gone meanwhile (an agent version arrived, an undo): then nothing is recorded
    if (!base || !orig || run.samples.length < 2 || !findLayer(s.project, layerId)) {
      if (base) useEditor.setState({ project: base, gesture: null });
      toast('Nada gravado');
    } else {
      const samples = run.samples;
      // volta x/y ao que a camada tinha antes da gravação (o ao vivo mexeu neles) e aplica o gesto por cima
      s.live((d) => {
        const l = findLayer(d, layerId)?.layer;
        if (!l) return;
        l.x = orig.x;
        l.y = orig.y;
        for (const axis of ['x', 'y'] as const) {
          if (orig.keyframes[axis]) l.keyframes[axis] = orig.keyframes[axis];
          else delete l.keyframes[axis];
        }
        applyGesture(l, samples, d.settings.fps);
      });
      s.endGesture();
    }
  } finally {
    reset();
  }
}

/** uma amostra do estado atual; 'end' quando a gravação acabou (fim da camada, laço, pausa, camada removida) */
function sampleNow(layerId: string): 'ok' | 'end' {
  const s = useEditor.getState();
  const hit = findLayer(s.project, layerId);
  if (!hit || !s.playing) return 'end';
  const localT = layerLocalTime(hit.scene, hit.layer, s.time);
  if (localT >= hit.layer.duration) return 'end';
  const x = run.x0 + (run.p[0] - run.p0[0]);
  const y = run.y0 + (run.p[1] - run.p0[1]);
  if (localT >= 0 && appendSample(run.samples, { t: localT, x, y }, s.project.settings.fps) === 'stop') return 'end';
  // ao vivo: x/y estáticos seguindo o ponteiro, sem os keyframes de x/y (o resultado final vem do instantâneo)
  s.live((d) => {
    const l = findLayer(d, layerId)?.layer;
    if (!l) return;
    delete l.keyframes.x;
    delete l.keyframes.y;
    l.x = x;
    l.y = y;
  });
  return 'ok';
}

export function GestureRecorder({ k }: { k: number }) {
  const phase = useGestureRec((s) => s.phase);
  const count = useGestureRec((s) => s.count);
  const layerId = useGestureRec((s) => s.layerId);
  const ref = useRef<HTMLDivElement>(null);
  const idle = phase === 'idle';
  const recording = phase === 'recording';

  // Esc em qualquer fase; sair da tela (ou desmontar) também cancela
  useEffect(() => {
    if (idle) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.stopPropagation();
      e.preventDefault();
      cancelGestureRecording();
    };
    window.addEventListener('keydown', onKey, true);
    return () => window.removeEventListener('keydown', onKey, true);
  }, [idle]);
  useEffect(() => () => cancelGestureRecording(), []);

  // enquanto grava: uma amostra por quadro de tela
  useEffect(() => {
    if (!recording || !layerId) return;
    let raf = 0;
    const tick = () => {
      if (useGestureRec.getState().phase !== 'recording') return;
      if (sampleNow(layerId) === 'end') return finishGestureRecording();
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [recording, layerId]);

  const point = (e: React.PointerEvent): [number, number] => {
    const r = ref.current!.getBoundingClientRect();
    return [(e.clientX - r.left) / k, (e.clientY - r.top) / k];
  };
  const down = (e: React.PointerEvent) => {
    if (e.button !== 0 || useGestureRec.getState().phase !== 'armed' || !layerId) return;
    e.preventDefault();
    e.stopPropagation();
    const s = useEditor.getState();
    const hit = findLayer(s.project, layerId);
    if (!hit) return cancelGestureRecording();
    ref.current!.setPointerCapture(e.pointerId);
    const localT = Math.max(0, layerLocalTime(hit.scene, hit.layer, s.time));
    const ectx = { scene: hit.scene };
    run.x0 = numAt(hit.layer, 'x', localT, ectx);
    run.y0 = numAt(hit.layer, 'y', localT, ectx);
    run.p0 = run.p = point(e);
    run.samples = [];
    s.beginGesture();
    useGestureRec.setState({ phase: 'recording' });
    sampleNow(layerId);
  };
  const move = (e: React.PointerEvent) => {
    if (useGestureRec.getState().phase === 'recording') run.p = point(e);
  };
  const up = () => finishGestureRecording();

  return (
    <>
      {phase === 'countdown' && (
        <div className="gesture-countdown" data-testid="gesture-countdown" key={count} aria-live="assertive">{count}</div>
      )}
      {(phase === 'armed' || recording) && (
        <div
          ref={ref}
          className={`gesture-overlay ${recording ? 'recording' : ''}`}
          data-testid="gesture-overlay"
          onPointerDown={down}
          onPointerMove={move}
          onPointerUp={up}
          onPointerCancel={up}
        >
          <span className="gesture-hint">{recording ? 'Gravando… solte para parar' : 'Pressione e arraste para gravar · Esc cancela'}</span>
        </div>
      )}
    </>
  );
}
