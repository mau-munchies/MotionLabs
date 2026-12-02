import { useEffect } from 'react';
import { useEditor } from '../state/store';
import { totalDuration } from '../model/project';
import { activeRange, advanceClock, enterRange, usePlayer } from './player';

/**
 * Relógio da reprodução: só avança a cabeça; os quadros sempre saem do valor do tempo. Fica ancorado no instante em que
 * a reprodução começou (performance.now), então uma cena pesada perde quadros em vez de atrasar o vídeo. Reancora quando
 * outra coisa move a cabeça (scrub tocando, repetição) e quando muda o sentido ou a velocidade, para a troca não dar salto.
 * Parado, sentido e velocidade voltam a 1× para frente — é isso que faz Espaço retomar a 1×.
 */
export function usePlaybackClock() {
  useEffect(() => {
    let raf = 0;
    let anchor: { now: number; t: number; dir: 1 | -1; rate: number } | null = null;
    let shown = -1;
    const tick = (now: number) => {
      const s = useEditor.getState();
      const p = usePlayer.getState();
      if (s.playing) {
        const fps = s.project.settings.fps;
        const end = totalDuration(s.project);
        const range = activeRange(p, end);
        if (!anchor || Math.abs(s.time - shown) > 1e-9 || anchor.dir !== p.direction || anchor.rate !== p.rate)
          anchor = { now, t: enterRange(s.time, p.direction, range, s.loop, fps), dir: p.direction, rate: p.rate };
        const r = advanceClock({ t0: anchor.t, elapsed: (now - anchor.now) / 1000, direction: p.direction, rate: p.rate, end, fps, loop: s.loop, range });
        if (r.wrapped) anchor = { ...anchor, now, t: r.t };
        if (r.stop) s.setPlaying(false);
        s.setTime(r.t);
        shown = useEditor.getState().time;
      } else {
        anchor = null;
        if (p.rate !== 1 || p.direction !== 1) usePlayer.setState({ rate: 1, direction: 1 });
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
}
