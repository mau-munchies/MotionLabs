# v1.5 · Plano B — Linha do tempo e player

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o Studio ganha o player e a linha do tempo de um editor de vídeo: J/K/L, entrada/saída com repetir trecho, mudo e tela cheia; lâmina, ímã com bordas e agulha, zoom na seleção, `[`/`]`, miniaturas, forma de onda, barra de ações no clipe e selo na emenda; e os pedidos ao agente por trecho (D na régua) e por vão ("O que entra aqui?").

**Architecture:**
- Estado novo fora do `store.ts`: `src/editor/player.ts` (zustand: sentido, velocidade, entrada/saída, mudo) e `src/editor/timelineTools.ts` (ferramenta e ímã). Toda a conta é pura e testada: `src/editor/player.ts` (J/K/L, relógio, I/O) e `src/editor/timelineMath.ts` (encaixe, vão, emenda, miniaturas, picos, trecho). `src/model/timeRange.ts` formata tempos em pt-BR para o cliente e o servidor.
- O relógio rAF sai do `App.tsx` para `src/editor/playbackClock.ts` (mesma âncora em `performance.now`, agora com sentido, velocidade e trecho). Os atalhos do bloco B entram por um despachante único (`src/editor/proShortcuts.ts`) chamado com **uma** linha no `App.tsx`.
- Peças visuais em arquivos próprios (`PlayerControls`, `TimelineTools`, `TimelineOverlays`, `ClipThumbs`, `Waveform`, `ClipHoverBar`, `SeamBadges`, `RangeTool`, `RowGaps`); `Timeline.tsx` só ganha linhas de montagem. Servidor: `server/media.ts` (`GET /api/waveform`) e a faixa "6,6–8,2 s" no PNG dos pedidos (`server/capture.ts`).

**Tech Stack:** TypeScript, React 18, zustand, Express, vitest (node), Playwright (Chrome), ffmpeg (já exigido). Nenhum pacote novo.

**Spec:** `docs/superpowers/specs/2026-12-02-v15-studio-pro-design.md` §6.9, §6.8, §6.7 (só a UI de trecho e vão + PNG com faixa), com §4, §7 e §9. Contrato entre planos: `v15-contract.md` (o Plano 0 — Base roda antes: entrega `src/editor/shortcuts.ts` com combinações declaradas e os ids do bloco B, e `RequestKind` com `'range' | 'gap'` e os campos `from`, `to`, `layerIds`, `rowLayerId`, `before`, `after` em `AgentRequest`, `formatRequest`, validação do `POST /api/requests/send` e `editor_requests list`). Mock: `docs/mocks/studio-v15.html` itens ★6, ★8, ★9, ★10.

## Global Constraints
- `renderFrame` depende só de `(project, tempo)`. Entrada/saída, ferramenta, ímã, mudo, tela cheia, miniaturas, forma de onda, selos e faixas **nunca** entram no `project.json` nem no render. O projeto só muda por caminhos que já existem: `splitInScene` (lâmina), `transition()` do `src/sdk/edit.ts` (emenda/barra), `deleteSelection` (barra).
- Sem pacote npm novo. Sem mudança no schema do projeto (não rode `npm run schema`).
- Preservar (spec §9): `.timeline`, `ruler`, `timeline-resizer`, `layer-bar-*`, `kf-*`, `beat-snap`, `audio-block`, `split`; `play`, `timecode`, `preview-fps`, `preview-quality`; `preview-canvas`, `preview-overlay`, `.sel-box`, `handle-*`; todos os testids de pedidos; os nomes de botões usados por papel. Os atalhos atuais continuam com os padrões de fábrica.
- Miniaturas e forma de onda: sob demanda, em cache, fora do laço de reprodução (componentes `React.memo` com props primitivas; nada calculado a cada quadro).
- Ids de atalho fixos da Base: `play-reverse` J, `pause` K, `play-forward` L, `mark-in` I, `mark-out` O, `clear-in` Alt+I, `clear-out` Alt+O, `mute` M, `fullscreen` F, `tool-blade` B, `tool-snap` N, `tool-range` D, `zoom-selection` Z, `select-before` `[`, `select-after` `]`. Rótulos de tecla na UI vêm de `formatCombo(effectiveShortcuts(loadShortcutOverrides()).find(s => s.id === id)?.keys[0])` (remapeáveis), nunca escritos à mão.
- Arquivos compartilhados com A e C (`App.tsx`, `Timeline.tsx`, `store.ts`, `Preview.tsx`, `server/*.ts`): só ganchos pequenos, como listados em cada tarefa. `store.ts` e `Preview.tsx` não mudam neste plano. e2e novos só em arquivos novos.
- Textos da UI em pt-BR; segundos com vírgula e 1 casa: `3,0 s`, trecho `6,6–8,2 s` (travessão `–`).
- Windows: vitest pelo PowerShell (`npx vitest run <arquivo>`); edições por script só em Python com `encoding='utf-8', newline=''` (arquivos LF); nunca PowerShell para escrever arquivos. Commits locais na branch do worktree; nunca push, stash nem worktree.
- Verificação final (spec §7): `npm run typecheck`, `npm test`, `npm run test:e2e`, `npx motionlabs run scripts/regress.ts check` com 0 diferenças.

## Review Focus
1. **Pontas do relógio:** J em 0 s ou L no fim com a repetição desligada para limpo (`playing=false`, velocidade volta a 1× para frente), nunca fica "tocando" parado; Espaço depois de J retoma a 1× para frente. → Task 1 (`advanceClock` para nas pontas) e Task 2 (e2e J em 0,1 s).
2. **Entrada/saída lembrada que ficou velha:** projeto encurtado, JSON corrompido ou sem `localStorage` (janela privada) não geram `NaN` nem trecho invertido — o tempo fora do projeto é descartado. → Task 1 (`loadInOut`).
3. **Lâmina na borda:** o ímã puxa o corte para o início/fim da barra (ou a agulha fora dela): nada é dividido, sem camada de duração zero, com status explicando. → Task 6 (`bladeAt` na borda).
4. **Mídia que falta:** arquivo de áudio apagado, projeto ainda sem `project.json`, id que não é áudio: `/api/waveform` responde 400/404 com motivo, a barra aparece sem onda e o cliente **não** repete o pedido a cada quadro. → Task 9 (teste do cache de falha e do 404).
5. **Vários cenas:** trecho e vão mandam segundos do **filme** (com `scene.start`), as camadas tocadas vêm só do intervalo, e o arrasto da direita para a esquerda ou além do fim é normalizado. → Tasks 11 e 12 (`rangeFromDrag`, `rangeRequestFields`, `gapRequestFields` com duas cenas).

---

## Mapa de arquivos

| Arquivo | Papel |
|---|---|
| `src/model/timeRange.ts` (novo) | `formatSec`, `formatSpan` (pt-BR), usados no cliente e no servidor |
| `src/editor/player.ts` (novo) | store do player + J/K/L, relógio, I/O, persistência (puros) |
| `src/editor/playbackClock.ts` (novo) | hook rAF que substitui o efeito do `App.tsx` |
| `src/editor/proShortcuts.ts` (novo) | `runProShortcut(id)`: despacha os ids do bloco B |
| `src/editor/PlayerControls.tsx` (novo) | J/L, velocidade, chip de I/O, mudo, tela cheia |
| `src/editor/timelineTools.ts` (novo) | store da ferramenta (`select`/`blade`/`range`) e do ímã |
| `src/editor/timelineMath.ts` (novo) | encaixe, seleção por agulha, zoom, miniaturas, picos, emenda, vão, trecho |
| `src/editor/timelineActions.ts` (novo) | lâmina, `[`/`]`, transição na emenda, pedidos de emenda/trecho/vão |
| `src/editor/TimelineTools.tsx` (novo) | barra de ferramentas da timeline + zoom na seleção |
| `src/editor/TimelineOverlays.tsx` (novo) | faixa de I/O (régua e altura toda) e faixas de trecho pedidas |
| `src/editor/ClipThumbs.tsx`, `Waveform.tsx`, `ClipHoverBar.tsx`, `SeamBadges.tsx`, `RangeTool.tsx`, `RowGaps.tsx` (novos) | peças da timeline |
| `src/audio/analyze.ts` | + `waveformPeaks`, `waveformPointCount` |
| `src/node/waveform.ts` (novo), `server/media.ts` (novo) | cache e rota da forma de onda |
| `App.tsx`, `Timeline.tsx`, `PlaybackBar.tsx`, `BeatLines.tsx`, `soundtrack.ts`, `actions.ts`, `agentRequests.ts`, `RequestsUI.tsx`, `Icon.tsx`, `styles.css`, `server/app.ts`, `server/capture.ts`, `server/requests.ts` | ganchos pequenos |

---

### Task 1: Base pura do player (J/K/L, relógio, entrada/saída)

**Files:**
- Create: `src/model/timeRange.ts`, `src/editor/player.ts`
- Test: `tests/unit/player.test.ts`

**Interfaces:**
- Consumes: `create` de `zustand`.
- Produces:
  - `formatSec(t: number): string` → `"3,0 s"` (1 casa, vírgula); `formatSpan(from: number, to: number): string` → `"6,6–8,2 s"`.
  - `type Speed = 1 | 2 | 4`; `interface InOut { inPoint: number | null; outPoint: number | null }`; `interface Span { from: number; to: number }`.
  - `interface PlayerState extends InOut { direction: 1 | -1; rate: Speed; muted: boolean }`; `usePlayer` (zustand, estado inicial `{ direction: 1, rate: 1, inPoint: null, outPoint: null, muted: <localStorage 'ml.previewMuted' === '1'> }`); `window.__player = usePlayer` (para e2e, como `__editor`).
  - `jklStep(cur: { playing: boolean; direction: 1 | -1; rate: Speed }, key: 'J' | 'K' | 'L'): { playing: boolean; direction: 1 | -1; rate: Speed }` — K pausa e volta a `{1, 1}`; L/J no mesmo sentido tocando dobram até 4; em sentido trocado ou parado começam a 1×.
  - `interface ClockInput { t0: number; elapsed: number; direction: 1 | -1; rate: number; end: number; fps: number; loop: boolean; range: Span | null }`; `advanceClock(i: ClockInput): { t: number; stop: boolean; wrapped: boolean }`.
  - `enterRange(t: number, direction: 1 | -1, range: Span | null, loop: boolean, fps: number): number`.
  - `markIn(io: InOut, t: number): InOut`, `markOut(io: InOut, t: number): InOut`, `activeRange(io: InOut, end: number): Span | null`.
  - `inOutKey(dir: string): string` = `` `ml.inout:${dir}` ``; `saveInOut(dir: string, io: InOut): void`; `loadInOut(dir: string, duration: number): InOut` (try/catch em tudo; nunca lança).

- [ ] **Step 1: Testes que falham**

```ts
import { describe, expect, it } from 'vitest';
import { formatSec, formatSpan } from '../../src/model/timeRange';
import { activeRange, advanceClock, enterRange, inOutKey, jklStep, loadInOut, markIn, markOut, saveInOut } from '../../src/editor/player';

const base = { end: 10, fps: 30, loop: false, range: null };
it('tempos em pt-BR', () => {
  expect(formatSec(3)).toBe('3,0 s');
  expect(formatSec(6.64)).toBe('6,6 s');
  expect(formatSpan(6.6, 8.2)).toBe('6,6–8,2 s');
});
describe('J/K/L', () => {
  const paused = { playing: false, direction: 1 as const, rate: 1 as const };
  it('L toca e dobra até 4×', () => {
    let s = jklStep(paused, 'L');
    expect(s).toEqual({ playing: true, direction: 1, rate: 1 });
    s = jklStep(s, 'L'); expect(s.rate).toBe(2);
    s = jklStep(s, 'L'); expect(s.rate).toBe(4);
    expect(jklStep(s, 'L').rate).toBe(4);
  });
  it('J inverte a 1× e dobra', () => {
    const fwd2 = { playing: true, direction: 1 as const, rate: 2 as const };
    expect(jklStep(fwd2, 'J')).toEqual({ playing: true, direction: -1, rate: 1 });
    expect(jklStep(jklStep(fwd2, 'J'), 'J')).toEqual({ playing: true, direction: -1, rate: 2 });
  });
  it('K pausa e volta a 1× para frente', () => {
    expect(jklStep({ playing: true, direction: -1, rate: 4 }, 'K')).toEqual({ playing: false, direction: 1, rate: 1 });
  });
});
describe('relógio', () => {
  it('anda pela velocidade nos dois sentidos', () => {
    expect(advanceClock({ ...base, t0: 1, elapsed: 0.5, direction: 1, rate: 1 }).t).toBeCloseTo(1.5, 9);
    expect(advanceClock({ ...base, t0: 1, elapsed: 0.5, direction: 1, rate: 2 }).t).toBeCloseTo(2, 9);
    expect(advanceClock({ ...base, t0: 2, elapsed: 0.5, direction: -1, rate: 1 }).t).toBeCloseTo(1.5, 9);
  });
  it('para nas pontas sem repetir', () => {
    expect(advanceClock({ ...base, t0: 0.2, elapsed: 0.5, direction: -1, rate: 1 })).toEqual({ t: 0, stop: true, wrapped: false });
    expect(advanceClock({ ...base, t0: 9.9, elapsed: 0.2, direction: 1, rate: 1 })).toEqual({ t: 10, stop: true, wrapped: false });
  });
  it('repete o vídeo inteiro ou só o trecho; sem repetir ignora o trecho', () => {
    expect(advanceClock({ ...base, loop: true, t0: 0.2, elapsed: 0.5, direction: -1, rate: 1 })).toEqual({ t: 10 - 1 / 30, stop: false, wrapped: true });
    const range = { from: 3, to: 5.8 };
    expect(advanceClock({ ...base, loop: true, range, t0: 5.7, elapsed: 0.2, direction: 1, rate: 1 })).toEqual({ t: 3, stop: false, wrapped: true });
    expect(advanceClock({ ...base, loop: true, range, t0: 3.05, elapsed: 0.1, direction: -1, rate: 1 })).toEqual({ t: 5.8 - 1 / 30, stop: false, wrapped: true });
    expect(advanceClock({ ...base, range, t0: 5.7, elapsed: 0.2, direction: 1, rate: 1 }).t).toBeCloseTo(5.9, 9);
  });
  it('começa dentro do trecho quando repete', () => {
    const range = { from: 3, to: 5.8 };
    expect(enterRange(1, 1, range, true, 30)).toBe(3);
    expect(enterRange(7, -1, range, true, 30)).toBe(5.8 - 1 / 30);
    expect(enterRange(4, 1, range, true, 30)).toBe(4);
    expect(enterRange(1, 1, range, false, 30)).toBe(1);
  });
});
describe('entrada e saída', () => {
  it('marcar uma ponta do lado errado descarta a outra', () => {
    expect(markIn({ inPoint: null, outPoint: 5 }, 6)).toEqual({ inPoint: 6, outPoint: null });
    expect(markIn({ inPoint: null, outPoint: 5 }, 2)).toEqual({ inPoint: 2, outPoint: 5 });
    expect(markOut({ inPoint: 3, outPoint: null }, 1)).toEqual({ inPoint: null, outPoint: 1 });
  });
  it('trecho ativo', () => {
    expect(activeRange({ inPoint: null, outPoint: null }, 10)).toBeNull();
    expect(activeRange({ inPoint: 2, outPoint: null }, 10)).toEqual({ from: 2, to: 10 });
    expect(activeRange({ inPoint: null, outPoint: 3 }, 10)).toEqual({ from: 0, to: 3 });
  });
  it('lembra por pasta; lixo e tempos fora do projeto viram vazio; sem storage não lança', () => {
    const mem = new Map<string, string>();
    const g = globalThis as unknown as { localStorage?: unknown };
    g.localStorage = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v), removeItem: (k: string) => void mem.delete(k) };
    expect(inOutKey('D:/p')).toBe('ml.inout:D:/p');
    saveInOut('D:/p', { inPoint: 2, outPoint: 3 });
    expect(loadInOut('D:/p', 10)).toEqual({ inPoint: 2, outPoint: 3 });
    expect(loadInOut('D:/p', 2.5)).toEqual({ inPoint: 2, outPoint: null });
    mem.set(inOutKey('D:/p'), '{x');
    expect(loadInOut('D:/p', 10)).toEqual({ inPoint: null, outPoint: null });
    delete g.localStorage;
    expect(loadInOut('D:/p', 10)).toEqual({ inPoint: null, outPoint: null });
  });
});
```

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/player.test.ts` → FAIL (módulos não existem).

- [ ] **Step 3: Implementar** `src/model/timeRange.ts` (`t.toFixed(1).replace('.', ',')`) e `src/editor/player.ts`. O núcleo do relógio (não é óbvio pela assinatura):

```ts
export function advanceClock(i: ClockInput): { t: number; stop: boolean; wrapped: boolean } {
  const frame = 1 / i.fps;
  const lo = i.loop && i.range ? i.range.from : 0;
  const hi = i.loop && i.range ? i.range.to : i.end;
  const t = i.t0 + i.direction * i.rate * i.elapsed;
  if (i.direction > 0 && t >= hi - frame / 2) return i.loop ? { t: lo, stop: false, wrapped: true } : { t: hi, stop: true, wrapped: false };
  if (i.direction < 0 && t <= lo) return i.loop ? { t: hi - frame, stop: false, wrapped: true } : { t: lo, stop: true, wrapped: false };
  return { t, stop: false, wrapped: false };
}
```
`enterRange`: sem `loop` ou sem `range` devolve `t`; fora de `[from, to − frame/2)` devolve `from` (para frente) ou `to − frame` (para trás). `loadInOut`: descarta valor não finito, `< 0` ou `≥ duration` (entrada) / `> duration` (saída), e a saída `≤` entrada.

- [ ] **Step 4: Rodar e ver passar** — `npx vitest run tests/unit/player.test.ts` → PASS.

- [ ] **Step 5: Commit**

```bash
git add src/model/timeRange.ts src/editor/player.ts tests/unit/player.test.ts
git commit -m "v1.5 B1: player puro (J/K/L, relógio com sentido e trecho, entrada/saída)"
```

---

### Task 2: Relógio com sentido e velocidade + J/K/L no Studio

**Files:**
- Create: `src/editor/playbackClock.ts`, `src/editor/proShortcuts.ts`, `src/editor/PlayerControls.tsx`
- Modify: `src/editor/App.tsx:63-92` (o efeito do relógio vira `usePlaybackClock();`), `src/editor/App.tsx:118` (uma linha depois do `if (sc.id === 'delete' …) return;`), `src/editor/PlaybackBar.tsx:31-34` (montar J, L e velocidade), `src/editor/styles.css` (`.speed`)
- Test: `tests/e2e/player-jkl.spec.ts`

**Interfaces:**
- Consumes: Task 1 (`usePlayer`, `jklStep`, `advanceClock`, `enterRange`, `activeRange`); `useEditor` (`playing`, `loop`, `time`, `setTime`, `setPlaying`); `totalDuration`.
- Produces:
  - `usePlaybackClock(): void` em `playbackClock.ts`.
  - `runProShortcut(id: string): boolean` em `proShortcuts.ts` (true = tratou; o App faz `preventDefault` e retorna). Nesta tarefa: `play-reverse`, `pause`, `play-forward` → `jkl(key)`.
  - `jkl(key: 'J' | 'K' | 'L'): void` em `src/editor/player.ts`. As ações do player ficam todas ali (esta tarefa: `jkl`; Task 3: `markInAtPlayhead`, `markOutAtPlayhead`, `clearIn`, `clearOut`; Task 4: `toggleMute`, `toggleStageFullscreen` — as duas únicas que tocam `document`, e só quando chamadas).
  - Componentes em `PlayerControls.tsx`: `ReverseButton` (testid `play-reverse`, aria-label `Voltar (J)` com a tecla de `formatCombo`), `ForwardButton` (`play-forward`), `SpeedLabel` (`speed`, texto `1×`/`2×`/`4×`, com o sentido: `-2×` para trás).

Gancho no App (linha única, depois do `delete`):
```ts
if (runProShortcut(sc.id)) { e.preventDefault(); return; }
```

- [ ] **Step 1: e2e que falha** — `tests/e2e/player-jkl.spec.ts`. Abre como `agent-requests.spec.ts` (sem salvar): `page.goto('/')`, espera `preview-canvas`, `loadProject(p, null, null)` e `setLoop(false)`, com `p = project({ name: 'jkl', width: 640, height: 360, scenes: [scene('s', 10, [layer.rect({ id: 'box', name: 'Caixa', x: 320, y: 180, width: 120, height: 80, color: '#3366ff' })])] })`. Helper `st(page)` lê `{ time, playing }` de `__editor` e `{ rate, direction, muted }` de `__player`.

```ts
test('J/K/L: L dobra até 4×, J volta no mesmo relógio, K pausa, Espaço retoma a 1× para frente', async ({ page }) => {
  await open(page);
  await page.keyboard.press('l');
  await expect.poll(() => st(page)).toMatchObject({ playing: true, rate: 1, direction: 1 });
  await page.keyboard.press('l');
  await expect(page.getByTestId('speed')).toHaveText('2×');
  const t1 = (await st(page)).time; await page.waitForTimeout(500); const t2 = (await st(page)).time;
  expect(t2 - t1).toBeGreaterThan(0.7);                       // 2× em 0,5 s ≈ 1,0 s de vídeo
  await page.keyboard.press('l'); await page.keyboard.press('l');
  await expect(page.getByTestId('speed')).toHaveText('4×');
  await page.keyboard.press('k');
  await expect.poll(() => st(page)).toMatchObject({ playing: false, rate: 1, direction: 1 });
  await expect(page.getByTestId('speed')).toHaveText('1×');
  await page.evaluate(() => (window as unknown as Win).__editor.getState().setTime(5));
  await page.keyboard.press('j');
  await expect.poll(async () => (await st(page)).time).toBeLessThan(4.8);
  expect((await st(page)).direction).toBe(-1);
  await page.keyboard.press('Space');                          // pausa
  await page.keyboard.press('Space');                          // retoma a 1× para frente
  await expect.poll(() => st(page)).toMatchObject({ playing: true, rate: 1, direction: 1 });
  await page.keyboard.press('k');
  await page.evaluate(() => (window as unknown as Win).__editor.getState().setTime(0.1));
  await page.keyboard.press('j');                              // chega a 0 e para (repetição desligada)
  await expect.poll(() => st(page)).toMatchObject({ playing: false, time: 0, direction: 1, rate: 1 });
});
```

- [ ] **Step 2: Rodar e ver falhar** — `npx playwright test tests/e2e/player-jkl.spec.ts` → FAIL (`speed` não existe).

- [ ] **Step 3: Implementar.** O hook do relógio (âncora reanima quando muda sentido/velocidade, para a troca não dar salto; parado, a velocidade volta a 1× para frente — é isso que faz Espaço retomar a 1×):

```ts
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
```
`jkl(key)`: aplica `jklStep` ao estado atual de `useEditor.playing` + `usePlayer`, grava `direction`/`rate` em `usePlayer` **antes** de `setPlaying`. Ícones: J = `next` girado 180°, L = `next`. Na `PlaybackBar`, `<ReverseButton />` antes de `play` e `<ForwardButton /><SpeedLabel />` depois (os botões e testids atuais ficam como estão).

- [ ] **Step 4: Rodar e ver passar** — `npx playwright test tests/e2e/player-jkl.spec.ts tests/e2e/studio.spec.ts tests/e2e/preview-perf.spec.ts` → PASS (reprodução atual intacta). `npm run typecheck` limpo.

- [ ] **Step 5: Commit** — `git add` dos arquivos acima; `git commit -m "v1.5 B2: relógio com sentido e velocidade; J/K/L"`.

---

### Task 3: Entrada/saída (I/O) com repetir trecho

**Files:**
- Create: `src/editor/TimelineOverlays.tsx`
- Modify: `src/editor/PlayerControls.tsx` (+ `InOutChip`, `useInOutPersistence`), `src/editor/PlaybackBar.tsx` (chip depois do `timecode`; `title` do botão de loop vira `Repetir só o trecho (entrada → saída)` com trecho ativo), `src/editor/proShortcuts.ts` (+4 ids), `src/editor/player.ts` (+ ações), `src/editor/Timeline.tsx:443` (depois de `<RulerBeats …/>`: `<InOutRulerBand x={x} />`) e `:622` (ao lado do `BeatOverlay`: `<InOutOverlay left={(t) => namesWidth + x(t)} />`), `src/editor/Icon.tsx` (+ `markIn`, `markOut` com os paths `i-in`/`i-out` do mock), `src/editor/styles.css`
- Test: `tests/e2e/player-inout.spec.ts`

**Interfaces:**
- Consumes: Task 1 (`markIn`, `markOut`, `activeRange`, `loadInOut`, `saveInOut`, `formatSec`); `snapToFrame`.
- Produces:
  - Em `player.ts`: `markInAtPlayhead()`, `markOutAtPlayhead()` (tempo `snapToFrame(time, fps)`), `clearIn()`, `clearOut()`.
  - `proShortcuts`: `mark-in`, `mark-out`, `clear-in`, `clear-out`.
  - `InOutChip` (testid `inout`, texto `` `${formatSec(in ?? 0)} → ${formatSec(out ?? fim)}` ``, só com trecho ativo; botão `×` aria-label `Limpar entrada e saída`); `useInOutPersistence()` montado pela `PlaybackBar`: ao mudar `savedDir` carrega `loadInOut(savedDir, totalDuration)` (sem pasta: zera); ao mudar I/O com pasta, `saveInOut`.
  - `InOutRulerBand({ x })` (testid `io-band`, faixa de 6 px na régua, cor `--accent`) e `InOutOverlay({ left })` (`.tl-io`, altura toda, bordas de 2 px, `pointer-events: none`), ambos só com trecho ativo.

- [ ] **Step 1: e2e que falha** — `tests/e2e/player-inout.spec.ts`; helper `openSaved(page, request, 'inout-e2e')` igual ao de `agent-requests.spec.ts` (salva por `/api/project/save-as`, `loadProject(p, dir, dir)`), projeto de 10 s com a camada `box`; `reopen(page, dir)` = esperar `preview-canvas` e `loadProject(p, dir, dir)` de novo; `st` copiado de `player-jkl.spec.ts`; o loop do store fica no padrão (`true`).

```ts
test('I/O: marca o trecho, repete só ele, lembra por projeto e Alt+I/Alt+O limpam', async ({ page, request }) => {
  const dir = await openSaved(page, request, 'inout-e2e');
  const setTime = (t: number) => page.evaluate((t) => (window as unknown as Win).__editor.getState().setTime(t), t);
  await setTime(2); await page.keyboard.press('i');
  await setTime(3); await page.keyboard.press('o');
  await expect(page.getByTestId('inout')).toHaveText(/2,0 s → 3,0 s/);
  await expect(page.getByTestId('io-band')).toBeVisible();
  await page.getByTestId('play').click();
  const seen: number[] = [];
  for (let i = 0; i < 15; i++) { seen.push((await st(page)).time); await page.waitForTimeout(100); }
  await page.getByTestId('play').click();
  expect(Math.min(...seen)).toBeGreaterThanOrEqual(2 - 1e-6);
  expect(Math.max(...seen)).toBeLessThan(3);
  expect(seen.some((t, i) => i > 0 && t < seen[i - 1])).toBe(true);           // deu a volta
  await page.reload(); await reopen(page, dir);                                // mesmo dir → mesmo trecho
  await expect(page.getByTestId('inout')).toHaveText(/2,0 s → 3,0 s/);
  await page.keyboard.press('Alt+i');
  await expect(page.getByTestId('inout')).toHaveText(/0,0 s → 3,0 s/);
  await page.keyboard.press('Alt+o');
  await expect(page.getByTestId('inout')).toHaveCount(0);
  await expect(page.getByTestId('io-band')).toHaveCount(0);
  expect(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')).not.toMatch(/inPoint|outPoint/);
});
```

- [ ] **Step 2: Rodar e ver falhar** — `npx playwright test tests/e2e/player-inout.spec.ts` → FAIL.
- [ ] **Step 3: Implementar** conforme as Interfaces.
- [ ] **Step 4: Rodar e ver passar** — `npx playwright test tests/e2e/player-inout.spec.ts tests/e2e/player-jkl.spec.ts` → PASS; `npm run typecheck`.
- [ ] **Step 5: Commit** — `git commit -m "v1.5 B3: entrada/saída com repetir trecho, faixa na régua"`.

---

### Task 4: Mudo (M) e tela cheia do palco (F)

**Files:**
- Modify: `src/editor/player.ts` (+ `soundtrackRate`, `toggleMute`, `toggleStageFullscreen`), `src/editor/soundtrack.ts` (o `if (s.playing && gain > 0)` passa a exigir `rate !== null`; `el.playbackRate = rate`; assina também `usePlayer`), `src/editor/PlayerControls.tsx` (+ `MuteButton`, `FullscreenButton`), `src/editor/PlaybackBar.tsx` (os dois depois do loop), `src/editor/proShortcuts.ts` (`mute`, `fullscreen`), `src/editor/Icon.tsx` (+ `volume`, `volumeOff`, `fullscreen` dos paths `i-vol`/`i-full` do mock), `src/editor/styles.css` (`.preview:fullscreen { background: var(--stage) }`)
- Test: `tests/unit/player.test.ts` (+1), `tests/e2e/player-mute-fullscreen.spec.ts`

**Interfaces:**
- Produces:
  - `soundtrackRate(p: Pick<PlayerState, 'muted' | 'direction' | 'rate'>): number | null` — `null` (silêncio) com mudo ou para trás; senão a velocidade.
  - `toggleMute()` (grava `ml.previewMuted` em try/catch); `toggleStageFullscreen()`: com `document.fullscreenElement` → `exitFullscreen()`, senão `document.querySelector('[data-testid="preview-area"]')?.requestFullscreen()` com `.catch` → toast `O navegador não deixou abrir em tela cheia.`.
  - `MuteButton` (testid `mute`, `aria-pressed`), `FullscreenButton` (testid `fullscreen`, `aria-pressed` = palco em tela cheia; escuta `fullscreenchange` e chama `useViewport.getState().fit()`). Esc sai pelo navegador.

- [ ] **Step 1: Testes que falham**

```ts
it('som da prévia só a 1×/2×/4× para frente e sem mudo', () => {
  expect(soundtrackRate({ muted: false, direction: 1, rate: 2 })).toBe(2);
  expect(soundtrackRate({ muted: true, direction: 1, rate: 1 })).toBeNull();
  expect(soundtrackRate({ muted: false, direction: -1, rate: 1 })).toBeNull();
});
```
```ts
test('M silencia a prévia e F põe o palco em tela cheia (F de novo sai)', async ({ page }) => {
  await open(page);
  await page.keyboard.press('m');
  await expect(page.getByTestId('mute')).toHaveAttribute('aria-pressed', 'true');
  expect((await st(page)).muted).toBe(true);
  await page.keyboard.press('m');
  await expect(page.getByTestId('mute')).toHaveAttribute('aria-pressed', 'false');
  await page.keyboard.press('f');
  await expect.poll(() => page.evaluate(() => document.fullscreenElement?.getAttribute('data-testid') ?? null)).toBe('preview-area');
  await expect(page.getByTestId('fullscreen')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('f');
  await expect.poll(() => page.evaluate(() => document.fullscreenElement)).toBeNull();
});
```
- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/player.test.ts`; `npx playwright test tests/e2e/player-mute-fullscreen.spec.ts` → FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar e ver passar** — os dois comandos + `npx playwright test tests/e2e/audio.spec.ts` (trilha segue tocando a 1×).
- [ ] **Step 5: Commit** — `git commit -m "v1.5 B4: mudo da prévia e tela cheia do palco"`.

---

### Task 5: Matemática da timeline (encaixe, seleção pela agulha, zoom) e store das ferramentas

**Files:**
- Create: `src/editor/timelineMath.ts`, `src/editor/timelineTools.ts`
- Test: `tests/unit/timeline-math.test.ts`

**Interfaces:**
- Consumes: tipos `Project`, `Scene`, `Layer`; `findLayer`, `EPS` de `src/model/project`.
- Produces (todos puros, tempos em segundos):
  - `interface SnapContext { fps: number; pps: number; magnet: boolean; beatOn: boolean; beat?: { bpm: number; offset: number; beatsPerBar: number }; targets: number[]; px?: number }` (`px` padrão 8, em px de tela; `targets` em tempo do filme).
  - `nearestTarget(abs: number, c: SnapContext): number | null` — `null` com ímã desligado; candidatos = `targets` + a batida mais próxima (só com `beatOn` e `beat`); vence o mais perto dentro de `px / pps`.
  - `snapTimeline(t: number, base: number, c: SnapContext): number` — `nearestTarget(base + t) − base`, senão `Math.round(t * fps) / fps`.
  - `snapMove(start: number, duration: number, base: number, c: SnapContext): number` — tenta encaixar o início **e** o fim da barra; vence o menor deslocamento. Devolve direto do alvo (sem somar deslocamento, para não acumular erro de ponto flutuante): início vence → `alvo − base`; fim vence → `alvo − base − duration`; sem alvo → quadro do início.
  - `edgeTargets(scene: Scene, o: { exclude?: string; playhead?: number }): number[]` — bordas (início e fim no filme) das outras camadas, início/fim da cena e a agulha; ordenado, sem repetidos.
  - `layersEndingBefore(scene: Scene, localT: number): string[]` / `layersStartingAfter(scene: Scene, localT: number): string[]` — fim `≤ t + EPS` / início `≥ t − EPS`; fora câmera e travadas (mesmo filtro do `selectAll`).
  - `selectionSpan(project: Project, ids: string[]): { from: number; to: number } | null` (tempo do filme).
  - `zoomToRange(from: number, to: number, avail: number): { pps: number; scrollLeft: number }` — `span = max(to − from, 0.1)`; `pps = clamp(10, 600, avail × 0.9 / span)`; `scrollLeft = max(0, from × pps − 0.05 × avail)` (o Timeline soma `PAD`).
  - `timelineTools.ts`: `type TimelineTool = 'select' | 'blade' | 'range'`; `useTimelineTools` (zustand `{ tool, magnet, setTool, toggleMagnet }`; `magnet` lembrado em `ml.timelineSnap`, `'0'` = desligado, padrão ligado, try/catch); `ZOOM_SELECTION_EVENT = 'ml:timeline-zoom-selection'`.

- [ ] **Step 1: Testes que falham**

```ts
const ctx = (o: Partial<SnapContext> = {}): SnapContext => ({ fps: 30, pps: 100, magnet: true, beatOn: false, targets: [], ...o });
const L = (id: string, start: number, duration: number, extra: object = {}) => ({ id, name: id, type: 'shape', start, duration, locked: false, visible: true, ...extra });
const sc = (start: number, duration: number, layers: object[]) => ({ id: 's', name: 's', start, duration, layers }) as unknown as Scene;

it('ímã desligado: só o quadro', () => {
  expect(snapTimeline(1.02, 0, ctx({ magnet: false, targets: [1.03] }))).toBeCloseTo(31 / 30, 9);
});
it('encaixa em borda a até 8 px de tela, respeitando a base', () => {
  expect(snapTimeline(1.95, 0, ctx({ targets: [2] }))).toBe(2);
  expect(snapTimeline(1.9, 0, ctx({ targets: [2] }))).toBeCloseTo(1.9, 9);
  expect(snapTimeline(1.97, 1, ctx({ targets: [3] }))).toBe(2);
  expect(snapTimeline(2.04, 0, ctx({ targets: [2, 2.06] }))).toBe(2.06);
});
it('batida só com o ímã e o botão da batida ligados', () => {
  const beat = { bpm: 120, offset: 0, beatsPerBar: 4 };
  expect(snapTimeline(1.47, 0, ctx({ beatOn: true, beat }))).toBe(1.5);
  expect(snapTimeline(1.47, 0, ctx({ beatOn: false, beat }))).toBeCloseTo(44 / 30, 9);
  expect(snapTimeline(1.47, 0, ctx({ magnet: false, beatOn: true, beat }))).toBeCloseTo(44 / 30, 9);
});
it('mover encaixa o início ou o fim da barra', () => {
  expect(snapMove(1, 1.97, 0, ctx({ targets: [3] }))).toBeCloseTo(1.03, 9);
  expect(snapMove(1.02, 1, 0, ctx({ targets: [1] }))).toBe(1);
  expect(snapMove(1.02, 1, 0, ctx())).toBeCloseTo(31 / 30, 9);
});
it('alvos: bordas das outras camadas, cena e agulha', () => {
  expect(edgeTargets(sc(2, 4, [L('a', 0, 1), L('b', 1.5, 1)]), { exclude: 'b', playhead: 2.5 })).toEqual([2, 2.5, 3, 6]);
});
it('[ e ]: terminam antes / começam depois da agulha', () => {
  const s = sc(0, 4, [L('a', 0, 1), L('b', 1, 2), L('c', 2, 2), L('cam', 0, 4, { type: 'camera' }), L('lk', 3, 1, { locked: true })]);
  expect(layersEndingBefore(s, 1.5)).toEqual(['a']);
  expect(layersStartingAfter(s, 1.5)).toEqual(['c']);
});
it('extensão da seleção no filme', () => {
  const p = project({ name: 'z', width: 640, height: 360, scenes: [scene('a', 2, [layer.rect({ id: 'x', width: 10, height: 10 })]), scene('b', 3, [layer.rect({ id: 'r', start: 0.5, duration: 1, width: 10, height: 10 })])] });
  normalizeProject(p);
  expect(selectionSpan(p, ['r'])).toEqual({ from: 2.5, to: 3.5 });
  expect(selectionSpan(p, [])).toBeNull();
});
it('zoom na seleção', () => {
  expect(zoomToRange(1, 3, 1000)).toEqual({ pps: 450, scrollLeft: 400 });
  expect(zoomToRange(0, 0.1, 1000)).toEqual({ pps: 600, scrollLeft: 0 });
  expect(zoomToRange(2, 2, 1000)).toEqual({ pps: 600, scrollLeft: 1150 });
});
```
- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/timeline-math.test.ts` → FAIL.
- [ ] **Step 3: Implementar** conforme as Interfaces.
- [ ] **Step 4: Rodar e ver passar** — mesmo comando → PASS.
- [ ] **Step 5: Commit** — `git commit -m "v1.5 B5: matemática da timeline (ímã com bordas e agulha, [ ], zoom)"`.

---

### Task 6: Barra de ferramentas, lâmina (B), ímã (N), zoom na seleção (Z), `[`/`]`

**Files:**
- Create: `src/editor/TimelineTools.tsx`, `src/editor/timelineActions.ts`
- Modify:
  - `src/editor/actions.ts:479-504`: extrair `splitAt(time, ids)`; `splitAtPlayhead()` passa a chamá-la (mesmas mensagens de status de hoje).
  - `src/editor/Timeline.tsx`: `:410` `<div className="timeline" data-tool={tool}>` (com `const tool = useTimelineTools((s) => s.tool)`); `:419` depois de `<BeatMagnetToggle />`: `<TimelineTools />`; `:291` o `snapAt` passa a ser `snapTimeline(t, base, snapCtx(excludeId))` com `snapCtx` montado de `edgeTargets(cena da camada arrastada, { exclude: id, playhead: s.time })` (no `scrub`, sem `exclude` e sem `playhead`); `:315-317` (`layer-move`) usa `snapMove(d.s0 + dt, l.duration, sceneBase(d.id), ctx)`; `:502` primeira linha do `onPointerDown` da barra: `if (useTimelineTools.getState().tool === 'blade') { e.stopPropagation(); bladeAt(l.id, timeFromClientX(e.clientX), pps); return; }`; e uma chamada `useZoomToSelection({ scrollRef, namesWidth, setPps, fit })` no topo do componente.
  - `src/editor/proShortcuts.ts` (`tool-blade`, `tool-snap`, `zoom-selection`, `select-before`, `select-after`); `src/editor/App.tsx` caso `'select'` (`:139-141`): + `useTimelineTools.getState().setTool('select');`
  - `src/editor/Icon.tsx` (+ `blade`, `magnet`, paths `i-blade`/`i-magnet` do mock); `src/editor/styles.css` (`.tl-tools`, `.timeline[data-tool="blade"] .layer-bar { cursor: crosshair }`)
- Test: `tests/e2e/timeline-blade.spec.ts`, `tests/unit/timeline-math.test.ts` (+1 para a borda)

**Interfaces:**
- Consumes: Task 5 (tudo), `splitInScene`, `isBeatMagnetOn`, `findLayer`, `sceneIndexAt`.
- Produces:
  - `splitAt(time: number, ids: string[]): { second: string[]; notes: string[] }` em `actions.ts` (um `commit`; pula camadas onde o corte cai fora de `(start, start + duration)`).
  - `timelineActions.ts`: `bladeAt(layerId: string, absTime: number, pps: number): boolean` (encaixa com `snapTimeline` e alvos `edgeTargets(…, { exclude: layerId, playhead })`; corte fora da barra → status `O corte cai na borda da camada: nada foi dividido` e `false`; senão seleciona a 2ª parte, status `Dividida em <formatSec>`); `selectBeforePlayhead()`, `selectAfterPlayhead()`; `bladeCut(scene: Scene, layerId: string, localT: number, fps: number): boolean` (puro: `true` só se `start + 1/fps ≤ t ≤ start + duration − 1/fps`).
  - `TimelineTools` (`role="toolbar"`, aria-label `Ferramentas da linha do tempo`): `tool-select` (V), `tool-blade` (B), `tool-snap` (N, `aria-pressed` = ímã), botão `Seleção` testid `zoom-selection` (Z) que dispara `ZOOM_SELECTION_EVENT`; `aria-pressed` na ferramenta atual. Com ferramenta ≠ `select`, um `keydown` de captura em `window` (padrão do `AnnotationLayer`) faz Esc voltar a `select` e `stopPropagation`.
  - `useZoomToSelection({ scrollRef, namesWidth, setPps, fit })`: no evento, `selectionSpan` da seleção; sem seleção → `fit()`; senão `zoomToRange(from, to, clientWidth − namesWidth − 10 − 30)`, `setPps`, e no próximo `requestAnimationFrame` `scrollLeft = r.scrollLeft + 10`.
  - Com o ímã (N) desligado o encaixe é só por quadro — a batida também para (o botão `beat-snap` continua e só vale com o ímã ligado).

- [ ] **Step 1: Testes que falham**

```ts
it('lâmina só corta dentro da barra (a 1 quadro das bordas)', () => {
  const s = sc(0, 4, [L('box', 1, 2)]);
  expect(bladeCut(s, 'box', 1, 30)).toBe(false);
  expect(bladeCut(s, 'box', 3, 30)).toBe(false);
  expect(bladeCut(s, 'box', 2, 30)).toBe(true);
});
```
`tests/e2e/timeline-blade.spec.ts` (abre sem salvar, como na Task 2; helper `layers(page)` = `[{ id, start, duration }]` da cena 0; `sel(page)` = `selectedLayerIds`):
```ts
test('lâmina (B): clicar na barra divide ali num passo de desfazer; Esc volta; N liga/desliga o ímã', async ({ page }) => {
  await open(page, 4, [layer.rect({ id: 'box', name: 'Caixa', duration: 4, x: 320, y: 180, width: 120, height: 80 })]);
  await page.keyboard.press('b');
  await expect(page.getByTestId('tool-blade')).toHaveAttribute('aria-pressed', 'true');
  const bar = (await page.getByTestId('layer-bar-box').boundingBox())!;
  await page.mouse.click(bar.x + bar.width * (1.5 / 4), bar.y + bar.height / 2);
  const ls = await layers(page);
  expect(ls).toHaveLength(2);
  expect(ls.find((l) => l.id === 'box')!.duration).toBeCloseTo(1.5, 1);
  expect(ls.find((l) => l.id !== 'box')!.start).toBeCloseTo(1.5, 1);
  await page.keyboard.press('Control+z');
  expect(await layers(page)).toHaveLength(1);
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('tool-select')).toHaveAttribute('aria-pressed', 'true');
  await expect(page.getByTestId('tool-snap')).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('n');
  await expect(page.getByTestId('tool-snap')).toHaveAttribute('aria-pressed', 'false');
});
test('[ e ] selecionam pela agulha; Z dá zoom na seleção', async ({ page }) => {
  await open(page, 4, [rect('a', 0, 1), rect('b', 1, 2.5), rect('c', 3.5, 0.5)]);
  await page.evaluate(() => (window as unknown as Win).__editor.getState().setTime(1.5));
  await page.keyboard.press('[');
  expect(await sel(page)).toEqual(['a']);
  await page.keyboard.press(']');
  expect(await sel(page)).toEqual(['c']);
  await page.evaluate(() => (window as unknown as Win).__editor.getState().selectLayers(['b']));
  await page.keyboard.press('z');
  const tl = (await page.getByTestId('timeline').boundingBox())!;
  await expect.poll(async () => (await page.getByTestId('layer-bar-b').boundingBox())!.width).toBeGreaterThan(0.6 * tl.width);
});
```
(`rect(id, start, duration)` = `layer.rect({ id, name: id, start, duration, x: 320, y: 180, width: 60, height: 40 })`.)

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/timeline-math.test.ts`; `npx playwright test tests/e2e/timeline-blade.spec.ts` → FAIL.
- [ ] **Step 3: Implementar** conforme Files/Interfaces.
- [ ] **Step 4: Rodar e ver passar** — os dois + `npx playwright test tests/e2e/editor.spec.ts tests/e2e/video.spec.ts tests/e2e/audio.spec.ts` (arrastes, `split` e `beat-snap` de hoje intactos); `npm run typecheck`.
- [ ] **Step 5: Commit** — `git commit -m "v1.5 B6: ferramentas da timeline — lâmina, ímã com bordas e agulha, zoom na seleção, [ ]"`.

---

### Task 7: Barra de ações ao passar o mouse no clipe

**Files:**
- Create: `src/editor/ClipHoverBar.tsx`
- Modify: `src/editor/Timeline.tsx:522` (dentro da barra, antes do `edge right`: `<ClipHoverBar layerId={l.id} width={w(l.duration)} />`), `src/editor/styles.css` (`.clip-hoverbar` escondida; `.layer-bar:hover > .clip-hoverbar { display: flex }`; some com largura < 120 px)
- Test: `tests/e2e/timeline-blade.spec.ts` (+1)

**Interfaces:**
- Consumes: `splitAt` (Task 6), `askAboutLayer`, `deleteSelection`, `transitionToNext` (actions.ts), `Menu`.
- Produces: `ClipHoverBar({ layerId, width })` = `React.memo`; container testid `clip-hoverbar` com `onPointerDown={(e) => e.stopPropagation()}` (não inicia arraste). Botões: `clip-split` "Dividir" (seleciona a camada e `splitAt(time, [id])` na **agulha**; desabilitado com a agulha fora da barra), `clip-ask` "Pedir ao agente" (`askAboutLayer`), `clip-transition` (Menu "Transição": Corte seco / Crossfade 0,4 s / Mergulho 0,4 s / Chicote 0,4 s → seleciona e `transitionToNext(kind, 0.4)`), `clip-delete` "Excluir" (seleciona e `deleteSelection()`). Sem tela própria de "velocidade e fade" do mock (fora do spec).

- [ ] **Step 1: e2e que falha**
```ts
test('barra do clipe: Dividir na agulha e Excluir', async ({ page }) => {
  await open(page, 4, [rect('box', 0, 4)]);
  await page.evaluate(() => (window as unknown as Win).__editor.getState().setTime(2));
  await page.getByTestId('layer-bar-box').hover();
  await expect(page.getByTestId('clip-hoverbar')).toBeVisible();
  await page.getByTestId('clip-split').click();
  const ls = await layers(page);
  expect(ls).toHaveLength(2);
  const second = ls.find((l) => l.id !== 'box')!;
  await page.getByTestId(`layer-bar-${second.id}`).hover();
  await page.getByTestId(`layer-bar-${second.id}`).getByTestId('clip-delete').click();
  expect((await layers(page)).map((l) => l.id)).toEqual(['box']);
});
```
- [ ] **Step 2: Rodar e ver falhar** — `npx playwright test tests/e2e/timeline-blade.spec.ts -g "barra do clipe"` → FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar e ver passar** — `npx playwright test tests/e2e/timeline-blade.spec.ts tests/e2e/editor.spec.ts` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "v1.5 B7: barra de ações ao passar o mouse no clipe"`.

---

### Task 8: Miniaturas em barras de vídeo e imagem

**Files:**
- Create: `src/editor/ClipThumbs.tsx`
- Modify: `src/editor/timelineMath.ts` (+2), `src/editor/Timeline.tsx:516` (depois do `edge left`: `{(l.type === 'video' || l.type === 'image') && <ClipThumbs layer={l} width={Math.max(4, w(l.duration))} />}`), `src/editor/styles.css` (`.clip-thumbs`: absoluta, altura da barra, `pointer-events: none`, opacidade .85 atrás dos keyframes)
- Test: `tests/unit/timeline-math.test.ts` (+2), `tests/e2e/timeline-media.spec.ts`

**Interfaces:**
- Consumes: `videoFrameUrl(dir, asset, index)` e `assetUrl(dir, asset)` (`src/render/assets.ts`), `useEditor` (`workDir`, `project.assets`).
- Produces:
  - `thumbSlots(widthPx: number, heightPx: number, aspect: number, maxSlots = 60): { count: number; tileW: number }` — `tileW = max(16, round(heightPx × aspect))`, `count = min(maxSlots, max(1, ceil(widthPx / tileW)))`.
  - `videoThumbIndices(v: { duration: number; trimIn: number; rate: number; loop: boolean; assetDuration: number; fps: number }, count: number): number[]` — centro de cada fatia `τ = (i + 0.5) / count × duration`; fonte `trimIn + τ × rate` (`loop` → módulo `assetDuration`); índice `min(floor(assetDuration × fps) − 1, floor(fonte × fps))`. Ignora `props.time` remapeado (decisão: a tira mostra o clipe sem remapeamento).
  - `ClipThumbs({ layer, width })`: `React.memo` cujas props efetivas são primitivas (o componente extrai `assetId`, `hash`, `trimIn`, `rate`, `loop`, `duration` e arredonda `width` para múltiplos de 32 px antes do `useMemo`), então a reprodução não o redesenha. testid `clip-thumbs`, `data-count`; `count` `<img decoding="async" draggable={false}>` com a URL do quadro (vídeo) ou do arquivo (imagem). Cache = a URL imutável do servidor (`h=<hash>` + índice) + o `useMemo` por (asset, índices, altura); sem LRU extra.

- [ ] **Step 1: Testes que falham**
```ts
it('quantas miniaturas cabem', () => {
  expect(thumbSlots(200, 24, 16 / 9)).toEqual({ count: 5, tileW: 43 });
  expect(thumbSlots(10, 24, 0.5)).toEqual({ count: 1, tileW: 16 });
  expect(thumbSlots(10000, 24, 1).count).toBe(60);
});
it('quadros da tira de um vídeo (trimIn, velocidade, loop, fim do clipe)', () => {
  const v = { duration: 4, trimIn: 1, rate: 1, loop: false, assetDuration: 10, fps: 30 };
  expect(videoThumbIndices(v, 4)).toEqual([45, 75, 105, 135]);
  expect(videoThumbIndices({ ...v, rate: 2 }, 2)).toEqual([90, 210]);
  expect(videoThumbIndices({ ...v, loop: true, assetDuration: 3 }, 4)).toEqual([45, 75, 15, 45]);
  expect(videoThumbIndices({ ...v, assetDuration: 3 }, 4)).toEqual([45, 75, 89, 89]);
});
```
`tests/e2e/timeline-media.spec.ts` — montagem compartilhada pelas Tasks 8–10 (padrão de `video.spec.ts`): `tmp = mkdtemp`, `cliJson('init', dir, '--aspect', '16:9', '--duration', '4')`; `png = tests/fixtures/test-image.png`; `clip.mp4` = `ff('-f','lavfi','-i','testsrc2=size=320x180:rate=30:duration=2','-pix_fmt','yuv420p', clip)`; `wav` = `encodeWav(synthBeat({ bpm: 120, seconds: 6, offset: 0 }))`; `[img, vid, snd] = cliJson('assets', dir, png, clip, wav)`; projeto com `layer.image(img, { id: 'a', duration: 2 })`, `layer.image(img, { id: 'b', start: 2, duration: 2 })`, `layer.video(vid, { id: 'v', duration: 2, y: 100 })` e `audio: [audioTrack(snd, { id: 'm' })]`; grava `project.json`; abre com `loadProject(p, dir, dir)`.
```ts
test('miniaturas: imagem e vídeo desenham a tira', async ({ page }) => {
  const { dir } = await openMedia(page);
  const thumbs = page.getByTestId('layer-bar-v').getByTestId('clip-thumbs');
  await expect(thumbs).toBeVisible();
  const n = Number(await thumbs.getAttribute('data-count'));
  expect(n).toBeGreaterThan(0);
  await expect(thumbs.locator('img')).toHaveCount(n);
  expect(await thumbs.locator('img').first().getAttribute('src')).toContain('/api/video-frame');
  await expect.poll(() => thumbs.locator('img').first().evaluate((i: HTMLImageElement) => i.naturalWidth), { timeout: 60_000 }).toBeGreaterThan(0);
  await expect(page.getByTestId('layer-bar-a').getByTestId('clip-thumbs').locator('img').first()).toHaveAttribute('src', /\/api\/file/);
});
```
- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/timeline-math.test.ts`; `npx playwright test tests/e2e/timeline-media.spec.ts` → FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar e ver passar** — os dois + `npx playwright test tests/e2e/preview-perf.spec.ts` (fps da prévia não cai).
- [ ] **Step 5: Commit** — `git commit -m "v1.5 B8: miniaturas em barras de vídeo e imagem"`.

---

### Task 9: Forma de onda na trilha (`GET /api/waveform`)

**Files:**
- Create: `src/node/waveform.ts`, `server/media.ts`, `src/editor/waveformClient.ts`, `src/editor/Waveform.tsx`
- Modify: `src/audio/analyze.ts` (+2 puras), `src/editor/timelineMath.ts` (+ `peakSlice`), `server/app.ts:221` (`registerMediaRoutes(app);` junto do `registerReviewRoutes`), `src/editor/BeatLines.tsx:110` (dentro do `audio-block`, antes do `<span>`: `<Waveform clip={c} length={len} width={w(len)} />`), `src/editor/styles.css` (`.audio-block .waveform`)
- Test: `tests/unit/waveform.test.ts`, `tests/unit/timeline-math.test.ts` (+1), `tests/e2e/timeline-media.spec.ts` (+1)

**Interfaces:**
- Produces:
  - `analyze.ts`: `waveformPeaks(samples: Float32Array, count: number): number[]` e `waveformPointCount(duration: number): number` = `min(2000, max(1, ceil(duration × 50)))`.
  - `src/node/waveform.ts`: `interface Waveform { version: 1; duration: number; peaks: number[] }`; `waveformCachePath(dir: string, asset: Pick<Asset, 'hash'>): string` = `<dir>/.motionlabs/cache/waveform-<hash[0..24]>.json` (hash validado `^[a-f0-9]{16,128}$`, senão lança `hash de asset inválido`); `readOrBuildWaveform(dir: string, asset: Asset, decode: (file: string) => Float32Array = (f) => decodeAudio(f)): Waveform` — lê o cache `version: 1`; senão decodifica (`assetFile(dir, asset.relativePath)`, `duration = samples.length / ANALYSIS_RATE`), grava com `writeFileAtomic`; asset que não é `audio` lança `o asset <id> não é de áudio`.
  - `server/media.ts`: `registerMediaRoutes(app: Express)`; `GET /api/waveform?dir=&asset=&h=` → `Waveform` (`Cache-Control: private, max-age=31536000, immutable`). Acha o asset no `project.json` da pasta (`AssetSchema`, tipo `audio`); sem `project.json` (projeto novo), pelo `h` em `assets/<hash12>-*` com extensão `.mp3 .wav .m4a .aac .ogg .flac` (como o `unsavedVideo`). Sem asset/arquivo → 404 `áudio inexistente: <id>`; erro de leitura → 400 com a mensagem.
  - `timelineMath.ts`: `peakSlice(peaks: number[], duration: number, offset: number, len: number, columns: number): number[]` — por coluna, o máximo dos picos na fatia `[offset + c·len/columns, offset + (c+1)·len/columns)` (índices `floor(ts/duration·n)` até `max(i0+1, ceil(te/duration·n))`); fora do arquivo = 0.
  - `src/editor/waveformClient.ts` (novo, sem React): `loadWaveform(url: string, get: (url: string) => Promise<{ peaks: number[]; duration: number }> = (u) => req(u)): Promise<{ peaks: number[]; duration: number } | null>` — um `Map<string, Promise<…>>` de módulo por URL; **falha fica guardada como `null`** (sem nova busca); `waveformUrl(dir: string, asset: Asset): string` = `/api/waveform?dir=…&asset=<id>&h=<hash>`.
  - `Waveform({ clip, length, width })`: `React.memo` (props primitivas extraídas: `assetId`, `hash`, `offset`, `length`, `width` arredondada a 32 px); usa `loadWaveform`; `columns = max(1, floor(width / 2))`; SVG com uma barra vertical espelhada por coluna; testid `waveform`, `data-points` = colunas; sem dados, não desenha nada.

- [ ] **Step 1: Testes que falham**
```ts
// tests/unit/waveform.test.ts
it('picos: máximo absoluto por faixa, normalizado e com 3 casas', () => {
  expect(waveformPeaks(Float32Array.from([0, 0.5, -1, 0.25, 0, 0, 0.1, -0.2]), 4)).toEqual([0.5, 1, 0, 0.2]);
  expect(waveformPeaks(Float32Array.from([0.5, -0.25]), 10)).toEqual([1, 0.5]);
  expect(waveformPeaks(new Float32Array(100), 10)).toEqual(Array(10).fill(0));
});
it('no máximo 2000 pontos', () => {
  expect(waveformPointCount(3)).toBe(150);
  expect(waveformPointCount(60)).toBe(2000);
  expect(waveformPointCount(0)).toBe(1);
});
it('calcula uma vez e guarda em .motionlabs/cache/', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-wave-'));
  fs.mkdirSync(path.join(dir, 'assets'));
  fs.writeFileSync(path.join(dir, 'assets', 'aaaaaaaaaaaa-trilha.wav'), 'x');
  const asset = { id: 'as_1', type: 'audio', originalName: 'trilha.wav', relativePath: 'assets/aaaaaaaaaaaa-trilha.wav', hash: 'a'.repeat(32) } as Asset;
  let calls = 0;
  const decode = () => { calls++; return Float32Array.from([0, 1, 0, -0.5]); };
  expect(readOrBuildWaveform(dir, asset, decode)).toEqual({ version: 1, duration: 4 / 22050, peaks: [1] });
  readOrBuildWaveform(dir, asset, decode);
  expect(calls).toBe(1);
  expect(waveformCachePath(dir, asset)).toBe(path.join(dir, '.motionlabs', 'cache', `waveform-${'a'.repeat(24)}.json`));
  expect(fs.existsSync(waveformCachePath(dir, asset))).toBe(true);
  expect(() => readOrBuildWaveform(dir, { ...asset, type: 'image' } as Asset, decode)).toThrow(/não é de áudio/);
  expect(() => waveformCachePath(dir, { hash: '../x' })).toThrow(/hash/);
});
it('cliente: falha fica guardada e não repete o pedido', async () => {
  let calls = 0;
  const get = async () => { calls++; throw new Error('404'); };
  expect(await loadWaveform('/api/waveform?x=1', get)).toBeNull();
  expect(await loadWaveform('/api/waveform?x=1', get)).toBeNull();
  expect(calls).toBe(1);
});
// tests/unit/timeline-math.test.ts
it('fatia de picos para as colunas visíveis', () => {
  const peaks = [0.1, 0.5, 1, 0.2];
  expect(peakSlice(peaks, 4, 0, 4, 2)).toEqual([0.5, 1]);
  expect(peakSlice(peaks, 4, 1, 2, 2)).toEqual([0.5, 1]);
  expect(peakSlice(peaks, 4, 3, 2, 2)).toEqual([0.2, 0]);
});
```
```ts
// tests/e2e/timeline-media.spec.ts
test('forma de onda: trilha desenha os picos; a rota devolve ≤ 2000 pontos e guarda o cache; asset errado = 404', async ({ page, request }) => {
  const { dir, snd } = await openMedia(page);
  const wave = page.getByTestId('audio-block').getByTestId('waveform');
  await expect(wave).toBeVisible({ timeout: 60_000 });
  expect(Number(await wave.getAttribute('data-points'))).toBeGreaterThan(0);
  const r = await request.get(`/api/waveform?dir=${encodeURIComponent(dir)}&asset=${snd.id}&h=${snd.hash}`);
  const body = await r.json() as { peaks: number[] };
  expect(body.peaks.length).toBeGreaterThan(250);            // 6 s × 50/s ≈ 300 (a reamostragem pode somar 1)
  expect(body.peaks.length).toBeLessThanOrEqual(2000);
  expect(fs.readdirSync(path.join(dir, '.motionlabs', 'cache')).some((f) => f.startsWith('waveform-'))).toBe(true);
  expect((await request.get(`/api/waveform?dir=${encodeURIComponent(dir)}&asset=nao-existe`)).status()).toBe(404);
});
```
- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/waveform.test.ts tests/unit/timeline-math.test.ts`; `npx playwright test tests/e2e/timeline-media.spec.ts -g "forma de onda"` → FAIL.
- [ ] **Step 3: Implementar.** O laço dos picos (deixa explícito o arredondamento):
```ts
export function waveformPeaks(samples: Float32Array, count: number): number[] {
  const n = Math.max(1, Math.min(count, samples.length));
  const out = new Array<number>(n).fill(0);
  for (let i = 0; i < samples.length; i++) {
    const b = Math.floor((i * n) / samples.length);
    const v = Math.abs(samples[i]);
    if (v > out[b]) out[b] = v;
  }
  const max = Math.max(...out);
  return max > 0 ? out.map((v) => Math.round((v / max) * 1000) / 1000) : out;
}
```
- [ ] **Step 4: Rodar e ver passar** — os três comandos + `npx vitest run tests/unit/browser-safe.test.ts` (o editor não importa `src/node`).
- [ ] **Step 5: Commit** — `git commit -m "v1.5 B9: forma de onda da trilha com cache em .motionlabs/cache"`.

---

### Task 10: Selo na emenda

**Files:**
- Create: `src/editor/SeamBadges.tsx`
- Modify: `src/editor/timelineMath.ts` (+ `findSeams`), `src/editor/timelineActions.ts` (+2), `src/editor/agentRequests.ts` (exportar `addDraft` — Task 11 também usa), `src/editor/Timeline.tsx:523` (na `tl-track` da linha, depois da barra: `<SeamBadges scene={scene} layerId={l.id} x={x} />`), `src/editor/styles.css` (`.seam-badge`: 16×16, `top: -7px`, centrado na emenda — a borda de corte da barra fica livre abaixo)
- Test: `tests/unit/timeline-math.test.ts` (+2), `tests/e2e/timeline-media.spec.ts` (+1)

**Interfaces:**
- Consumes: `transition`, `ClipTransition` (`src/sdk/edit.ts`), `uid`, `findLayer`, `Menu`, `rangeRequestFields` (Task 11 — nesta tarefa `askAboutSeam` monta os campos à mão; a Task 11 troca pela função).
- Produces:
  - `interface Seam { aId: string; bId: string; t: number }` (`t` local da cena = fim de `a`); `findSeams(scene: Scene, fps: number): Seam[]` — pares em que `a` e `b` são `video`/`image`, nenhum ocupa a cena inteira (`start ≤ EPS` e `fim ≥ duração − EPS`), `b.start > a.start + EPS` e `|b.start − (a.start + a.duration)| ≤ 1/fps + EPS` (a regra do `nextClip`, com a tolerância de 1 quadro); ordenado por `t`.
  - `applySeamTransition(aId: string, bId: string, kind: ClipTransition): void` — um `commit`: `transition(cena, aId, bId, { kind, duration: 0.4, width, height, dipId: uid('ly') })`; erro → status com a mensagem.
  - `askAboutSeam(aId: string, bId: string): Promise<boolean>` — `addDraft('range', { from: t − 0.25, to: t + 0.25 (no filme, recortado à cena), time: t, layerIds: [aId, bId], sceneId, sceneName }, 'Pedir ao agente sobre esta emenda', 'O que fazer na passagem de "<A>" para "<B>"?')`.
  - `SeamBadges({ scene, layerId, x })`: `useMemo(findSeams)` pela identidade da cena; desenha os selos cujo `bId === layerId` em `x(scene.start + t)`; cada um é um `Menu` compacto (ícone `sparkle`, testid `seam-<aId>-<bId>`, aria-label `Transição entre "<A>" e "<B>"`) com `seam-cut` "Corte seco", `seam-crossfade` "Crossfade 0,4 s", `seam-dip` "Mergulho 0,4 s", `seam-whip` "Chicote 0,4 s", separador, `seam-ask` "Pedir ao agente sobre esta emenda". `onPointerDown` para a propagação.
  - `agentRequests.ts`: `export async function addDraft(kind, extra, title, label)` (mesma assinatura de hoje) e `export function addDraftWithText(kind: RequestKind, extra: Partial<Draft>, text: string): boolean` (o corpo de hoje depois do `askText`; `addDraft` passa a chamá-la).

- [ ] **Step 1: Testes que falham**
```ts
it('emendas entre mídias a até 1 quadro; fundo da cena e texto não contam', () => {
  // 2.015625 = 2 + 1/64: dentro de 1 quadro (1/30) e exato em ponto flutuante
  const s = sc(0, 6, [L('a', 0, 2, { type: 'video' }), L('b', 2.015625, 2, { type: 'video' }), L('t', 4.015625, 1, { type: 'text' }), L('c', 4.015625, 1.5, { type: 'image' }), L('bg', 0, 6, { type: 'image' })]);
  expect(findSeams(s, 30)).toEqual([{ aId: 'a', bId: 'b', t: 2 }, { aId: 'b', bId: 'c', t: 4.015625 }]);
});
it('vão maior que 1 quadro não é emenda', () => {
  expect(findSeams(sc(0, 6, [L('a', 0, 2, { type: 'video' }), L('b', 2.1, 2, { type: 'video' })]), 30)).toEqual([]);
});
```
```ts
test('selo na emenda: crossfade de 0,4 s entre duas imagens; pedir ao agente vira rascunho', async ({ page }) => {
  await openMedia(page);
  await page.getByTestId('seam-a-b').click();
  await page.getByTestId('seam-crossfade').click();
  await expect.poll(() => layerStart(page, 'b')).toBeCloseTo(1.6, 3);
  await page.keyboard.press('Control+z');
  await expect.poll(() => layerStart(page, 'b')).toBeCloseTo(2, 3);
  await page.getByTestId('seam-a-b').click();
  await page.getByTestId('seam-ask').click();
  await page.getByTestId('dialog-input').fill('Uma transição mais suave');
  await page.getByTestId('dialog-ok').click();
  await expect(page.getByTestId('requests-count')).toHaveText('1');
});
```
- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/timeline-math.test.ts`; `npx playwright test tests/e2e/timeline-media.spec.ts -g "selo"` → FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar e ver passar** — os dois + `npx playwright test tests/e2e/agent-requests.spec.ts` (o `addDraft` refatorado segue igual).
- [ ] **Step 5: Commit** — `git commit -m "v1.5 B10: selo na emenda com transição ou pedido ao agente"`.

---

### Task 11: Pedir por trecho (D na régua) e PNG com faixa

**Files:**
- Create: `src/editor/RangeTool.tsx`
- Modify:
  - `src/editor/timelineMath.ts` (+ `rangeFromDrag`, `rangeRequestFields`); `src/editor/timelineActions.ts` (+ `askAboutRange`; `askAboutSeam` passa a usar `rangeRequestFields`).
  - `src/editor/TimelineTools.tsx` (+ botão `tool-range`, aria-label `Pedir por trecho (D)`, ícone `pin`); `src/editor/proShortcuts.ts` (`tool-range` alterna `range`/`select`).
  - `src/editor/Timeline.tsx:443` (na régua: `<RangeRulerOverlay timeAt={timeFromClientX} pps={pps} />`) e `:622` (`<RangeDraftBands left={(t) => namesWidth + x(t)} />`).
  - `src/editor/RequestsUI.tsx`: os rótulos (`Trecho`, `Vão`) e ícones já vêm da Base; aqui só o `Meta` ganha `` ` · ${formatSpan(from, to)}` `` quando o pedido tem `from`/`to`.
  - `server/capture.ts`: a Base já deixou `CaptureOverlay.kind: RequestKind` (sem marca para os tipos novos); aqui entra `label?: string` e, com `label`, o desenho de uma faixa no pé do quadro (`fillRect(0, H − 0.12·H, W, 0.12·H)` em `rgba(0,0,0,0.6)`), o texto do `label` em branco, `700 ${round(0.05·H)}px sans-serif`, centrado, e o número do pedido à esquerda da faixa (sem funções nomeadas aninhadas, como o comentário do arquivo pede).
  - `server/requests.ts:81`: o `overlay` ganha `label` para `range` (`formatSpan(r.from, r.to)`) e `gap` (`` `Vão · ${formatSpan(r.from, r.to)}` ``); a captura já usa `r.time` (o meio do trecho).
- Test: `tests/unit/timeline-math.test.ts` (+2), `tests/e2e/timeline-requests.spec.ts`

**Interfaces:**
- Consumes: Task 5 (`snapTimeline`, `edgeTargets`), Task 10 (`addDraft`), `timelineQuery`, `sceneIndexAt`, `formatSpan`.
- Produces:
  - `rangeFromDrag(t0: number, t1: number, total: number, fps: number): { from: number; to: number } | null` — ordena, recorta em `[0, total]`, `null` abaixo de 2 quadros; 3 casas.
  - `rangeRequestFields(project: Project, from: number, to: number): { from: number; to: number; time: number; layerIds: string[]; sceneId?: string; sceneName?: string }` — `time` = meio (3 casas); `layerIds` = ids únicos de `timelineQuery(project, { from: from + 0.001, to: to − 0.001 })` na ordem dos hits; cena = a do meio.
  - `askAboutRange(from: number, to: number): Promise<boolean>` — `addDraft('range', rangeRequestFields(project, from, to), 'Pedir ao agente sobre este trecho', 'O que mudar de <formatSpan(from, to)>?')`; depois volta a ferramenta a `select` (cancelar o diálogo também volta).
  - `RangeRulerOverlay({ timeAt, pps })`: só com ferramenta `range`; cobre a régua (cursor `col-resize`), captura o ponteiro, encaixa com `snapTimeline` (alvos `edgeTargets` sem agulha), mostra a faixa viva (testid `range-live`) e no soltar chama `askAboutRange` com `rangeFromDrag`. `RangeDraftBands({ left })`: um `.tl-range` hachurado (altura toda, borda tracejada `--warn`, como o mock) por rascunho `range` com o número do rascunho; testid `range-draft`.

- [ ] **Step 1: Testes que falham**
```ts
it('arrasto vira trecho: ordena, recorta e ignora toque curto', () => {
  expect(rangeFromDrag(2, 1, 4, 30)).toEqual({ from: 1, to: 2 });
  expect(rangeFromDrag(3.5, 5, 4, 30)).toEqual({ from: 3.5, to: 4 });
  expect(rangeFromDrag(-1, 0.5, 4, 30)).toEqual({ from: 0, to: 0.5 });
  expect(rangeFromDrag(1, 1.05, 4, 30)).toBeNull();
});
it('campos do pedido de trecho em segundos do filme, com duas cenas', () => {
  const p = twoScenes(); // cena 'Abre' 2 s [x 'X' 0–2]; cena 'Meio' 4 s [bg 'Fundo' 0–4, box 'Caixa' 1–3]; normalizeProject(p)
  expect(rangeRequestFields(p, 1.5, 2.5)).toEqual({ from: 1.5, to: 2.5, time: 2, layerIds: ['x', 'bg'], sceneId: p.scenes[1].id, sceneName: 'Meio' });
});
```
`tests/e2e/timeline-requests.spec.ts` (helper `openSaved` como em `agent-requests.spec.ts`, com cena de 4 s: `box` "Caixa" 0–4 e `title` "Título" 2,5–4; `setTime(0)` e sem seleção):
```ts
test('trecho: D e arrastar na régua viram pedido "range" com o quadro do meio', async ({ page, request }) => {
  const dir = await openSaved(page, request, 'trecho-e2e');
  await page.keyboard.press('d');
  await expect(page.getByTestId('tool-range')).toHaveAttribute('aria-pressed', 'true');
  const bar = (await page.getByTestId('layer-bar-box').boundingBox())!;
  const ruler = (await page.getByTestId('ruler').boundingBox())!;
  const xAt = (t: number) => bar.x + (bar.width * t) / 4;
  await page.mouse.move(xAt(1), ruler.y + ruler.height / 2);
  await page.mouse.down();
  await page.mouse.move(xAt(2), ruler.y + ruler.height / 2, { steps: 6 });
  await page.mouse.up();
  await page.getByTestId('dialog-input').fill('Acelere esta parte');
  await page.getByTestId('dialog-ok').click();
  await expect(page.getByTestId('range-draft')).toHaveCount(1);
  await expect(page.getByTestId('tool-select')).toHaveAttribute('aria-pressed', 'true');
  await page.getByTestId('requests-button').click();
  await expect(page.getByTestId('request-draft')).toContainText('1,0–2,0 s');
  await page.getByTestId('requests-send').click();
  const file = path.join(dir, '.motionlabs', 'requests.json');
  await expect.poll(() => fs.existsSync(file) && JSON.parse(fs.readFileSync(file, 'utf8')).requests.length).toBe(1);
  const [r] = JSON.parse(fs.readFileSync(file, 'utf8')).requests;
  expect(r.kind).toBe('range');
  expect(r.from).toBeCloseTo(1, 1);
  expect(r.to).toBeCloseTo(2, 1);
  expect(r.time).toBeCloseTo(1.5, 1);
  expect(r.layerIds).toEqual(['box']);
  await expect.poll(() => fs.existsSync(path.join(dir, r.image))).toBe(true);
});
```
- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/timeline-math.test.ts`; `npx playwright test tests/e2e/timeline-requests.spec.ts` → FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar e ver passar** — os dois + `npx playwright test tests/e2e/agent-requests.spec.ts` (PNG de camada/região/pino sem faixa, como hoje).
- [ ] **Step 5: Commit** — `git commit -m "v1.5 B11: pedido por trecho na régua (D) e PNG com faixa"`.

---

### Task 12: Vão clicável — "O que entra aqui?"

**Files:**
- Create: `src/editor/RowGaps.tsx`
- Modify: `src/editor/timelineMath.ts` (+ `findRowGaps`, `gapContext`, `gapRequestFields`), `src/editor/Timeline.tsx:523` (na `tl-track` da linha: `<RowGaps scene={scene} layer={l} x={x} pps={pps} />`), `src/editor/styles.css` (`.tl-gap` tracejada `--accent-line` com opacidade 0 e `.tl-gap:hover` / `[aria-expanded="true"]` opacidade 1; `.tl-gap .plus`; `.gap-pop` largura 272 px como o mock)
- Test: `tests/unit/timeline-math.test.ts` (+3), `tests/e2e/timeline-requests.spec.ts` (+1)

**Interfaces:**
- Consumes: Task 10 (`addDraftWithText`), Task 11 (`formatSpan`), `timelineQuery`, `Popover`, `Button`, `toast`.
- Produces:
  - `interface RowGap { side: 'before' | 'after'; from: number; to: number; before?: string; after?: string }` (tempo **local** da cena; `before` = camada cuja barra termina onde o vão começa, `after` = a que começa onde ele termina).
  - `findRowGaps(scene: Scene, layerId: string, fps: number): RowGap[]` — vizinhas = as outras camadas visíveis da cena que não são `camera`/`null`. Antes: `from = max(0, maior fim de vizinha com fim ≤ início + EPS)`, `to = início`, `after = layerId`. Depois: `from = fim`, `to = min(duração da cena, menor início de vizinha com início ≥ fim − EPS)`, `before = layerId`. Só vãos `≥ 2/fps`.
  - `gapContext(project: Project, sceneIndex: number, gap: RowGap, rowLayerId: string): string` — antes: `` `De ${formatSec(a)} a ${formatSec(b)}, antes de "${linha}" entrar.` `` + (vizinha antes ? `` ` Logo depois de "${nome}".` `` : ''); depois: `` `De … a …, depois que "${linha}" sai.` `` + (vizinha depois ? `` ` Até "${nome}" entrar.` `` : ''); e por fim `` ` Toca: ${nomes}.` `` ou ` Nada mais toca aqui.` — nomes únicos de `timelineQuery(project, { from: a + 0.001, to: b − 0.001 })` sem a própria linha, separados por `, `; `a`, `b` no filme.
  - `gapRequestFields(project, sceneIndex, gap, rowLayerId): { from: number; to: number; time: number; rowLayerId: string; layerId: string; layerName: string; before?: string; after?: string; sceneId: string; sceneName: string }` (filme, 3 casas, `time` = meio).
  - `RowGaps({ scene, layer, x, pps })`: `useMemo(findRowGaps)`; desenha só vãos com `≥ 12 px` (`(to − from) × pps`); cada um é um botão `.tl-gap` (testid `gap-${side}-${layer.id}`, aria-label `O que entra aqui? <formatSpan>`) com "+" e `onPointerDown` que para a propagação; o clique abre `GapPopover` ancorado nele: `h4` "O que entra aqui?", `p` testid `gap-context`, 4 respostas prontas ("Um título por cima", "Uma legenda", "Um visual atrás", "Uma transição") que **preenchem** o campo (`aria-label` `Pedido para o vão`, placeholder "Ou escreva o pedido…"), botão "Pedir" (testid `gap-send`, desabilitado sem texto; Enter também envia) → `addDraftWithText('gap', gapRequestFields(…), texto)`, fecha e mostra o toast `Pedido adicionado · envie em Pedidos` com ação `Abrir pedidos` (`setPanelOpen(true)`).

- [ ] **Step 1: Testes que falham**
```ts
it('vãos de uma linha: antes e depois da barra, até a cena ou a vizinha', () => {
  expect(findRowGaps(sc(0, 4, [L('box', 1, 2)]), 'box', 30)).toEqual([
    { side: 'before', from: 0, to: 1, after: 'box' },
    { side: 'after', from: 3, to: 4, before: 'box' },
  ]);
  expect(findRowGaps(sc(0, 4, [L('title', 0, 0.5), L('box', 1, 2), L('tag', 3.5, 0.5)]), 'box', 30)).toEqual([
    { side: 'before', from: 0.5, to: 1, before: 'title', after: 'box' },
    { side: 'after', from: 3, to: 3.5, before: 'box', after: 'tag' },
  ]);
  expect(findRowGaps(sc(0, 4, [L('box', 0, 4)]), 'box', 30)).toEqual([]);
  expect(findRowGaps(sc(0, 4, [L('box', 0.04, 3.9)]), 'box', 30)).toEqual([]);   // < 2 quadros
});
it('contexto e campos do vão em segundos do filme (segunda cena)', () => {
  const p = twoScenes();
  const [g] = findRowGaps(p.scenes[1], 'box', 30);
  expect(gapContext(p, 1, g, 'box')).toBe('De 2,0 s a 3,0 s, antes de "Caixa" entrar. Toca: Fundo.');
  expect(gapRequestFields(p, 1, g, 'box')).toEqual({ from: 2, to: 3, time: 2.5, rowLayerId: 'box', layerId: 'box', layerName: 'Caixa', after: 'box', sceneId: p.scenes[1].id, sceneName: 'Meio' });
});
it('vão depois da barra, sem nada tocando', () => {
  const p = twoScenes();
  p.scenes[1].layers = p.scenes[1].layers.filter((l) => l.id === 'box');
  const g = findRowGaps(p.scenes[1], 'box', 30).find((x) => x.side === 'after')!;
  expect(gapContext(p, 1, g, 'box')).toBe('De 5,0 s a 6,0 s, depois que "Caixa" sai. Nada mais toca aqui.');
});
```
```ts
test('vão: "+" na linha vazia abre "O que entra aqui?" e vira pedido "gap"', async ({ page, request }) => {
  const dir = await openSavedGap(page, request, 'vao-e2e'); // cena 4 s: 'bg' "Fundo" 0–4, 'box' "Caixa" 1–3
  await page.getByTestId('gap-before-box').click();
  await expect(page.getByTestId('gap-context')).toHaveText('De 0,0 s a 1,0 s, antes de "Caixa" entrar. Toca: Fundo.');
  await page.getByRole('button', { name: 'Uma legenda' }).click();
  await expect(page.getByLabel('Pedido para o vão')).toHaveValue('Uma legenda');
  await page.getByTestId('gap-send').click();
  await page.getByTestId('requests-button').click();
  await page.getByTestId('requests-send').click();
  const file = path.join(dir, '.motionlabs', 'requests.json');
  await expect.poll(() => fs.existsSync(file) && JSON.parse(fs.readFileSync(file, 'utf8')).requests.length).toBe(1);
  const [r] = JSON.parse(fs.readFileSync(file, 'utf8')).requests;
  expect(r).toMatchObject({ kind: 'gap', from: 0, to: 1, time: 0.5, rowLayerId: 'box', after: 'box', text: 'Uma legenda' });
  expect(r.before).toBeUndefined();
  await expect.poll(() => fs.existsSync(path.join(dir, r.image))).toBe(true);
});
```
- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/timeline-math.test.ts`; `npx playwright test tests/e2e/timeline-requests.spec.ts -g "vão"` → FAIL.
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar e ver passar** — `npx vitest run tests/unit/timeline-math.test.ts`; `npx playwright test tests/e2e/timeline-requests.spec.ts tests/e2e/timeline-blade.spec.ts tests/e2e/editor.spec.ts` → PASS (os vãos não roubam cliques das barras nem do arraste).
- [ ] **Step 5: Commit** — `git commit -m "v1.5 B12: vão clicável com 'O que entra aqui?'"`.

---

### Task 13: Guia do agente e verificação do bloco

**Files:**
- Modify: `docs/guide/studio-agente.md`
- Test: `tests/unit/guide.test.ts`, `tests/unit/docs-imports.test.ts` (existentes)

**Interfaces:**
- Consumes: tudo acima. Nenhuma capacidade nova de agente além dos tipos de pedido (a Base já levou `range`/`gap` ao MCP/CLI/SDK), então `docs/AGENT_GUIDE.md` **não** muda.

- [ ] **Step 1: "Pedidos do humano"** — na linha de `kind`, acrescentar: `range` = trecho arrastado na régua (`from`, `to` em segundos do **filme**, `layerIds` = o que toca no trecho; o PNG é o quadro do meio com a faixa "6,6–8,2 s" no pé) e `gap` = vão vazio de uma linha (`from`, `to`, `rowLayerId` = a camada da linha, `before`/`after` = camada cuja barra termina antes / começa depois do vão; PNG com a faixa "Vão · 0,0–1,0 s"). Dica de uso: para `gap`, a camada nova costuma entrar como camada própria no intervalo (`start` local = `from − scene.start`); confira com `timelineQuery`/`project_storyboard`.
- [ ] **Step 2: Nova seção "Linha do tempo e player (vista do humano)"** depois de "Interações do humano no palco", em 6–8 linhas: J/K/L (1×/2×/4×, para trás no mesmo relógio), I/O + repetir trecho (fica no navegador por pasta, `ml.inout:<pasta>`, **não** no `project.json`), M (só o som da prévia) e F; lâmina (corta como `timeline_edit split`), ímã (quadro + bordas das barras + agulha + batida), Z e `[`/`]`; miniaturas e forma de onda (cache em `.motionlabs/cache/`, nunca no render); barra no clipe; selo na emenda = `transition()` do SDK com 0,4 s (o mesmo que `timeline_edit transition`). Fechar com: "A lista completa de atalhos, com as teclas que a pessoa remapeou, é o diálogo `?` do Studio — gerado da tabela `src/editor/shortcuts.ts`; não copie teclas para cá."
- [ ] **Step 3: Rodar** — `npx vitest run tests/unit/guide.test.ts tests/unit/docs-imports.test.ts` → PASS (referência < 15 mil tokens).
- [ ] **Step 4: Verificação do bloco** — `npm run typecheck` (limpo); `npm test` (tudo verde); `npm run test:e2e` (os 47 que abrem o Studio + os 6 arquivos novos: `player-jkl`, `player-inout`, `player-mute-fullscreen`, `timeline-blade`, `timeline-media`, `timeline-requests`); `npx motionlabs run scripts/regress.ts check` → 0 diferentes. Registrar qualquer falha com o nome do teste, sem pular.
- [ ] **Step 5: Commit** — `git commit -m "v1.5 B13: guia — trecho, vão, linha do tempo e player"`.

---

## Self-review (feito)

- **Cobertura do spec:** §6.9 J/K/L (T1–T2), I/O + repetir + Alt (T1, T3), M/F (T4). §6.8 V/B/N/D na barra (T6, T11), lâmina com `splitAtPlayhead` por tempo (T6), ímã com bordas + agulha + quadro + batida (T5–T6), Z e `[`/`]` (T5–T6), miniaturas (T8), forma de onda com `GET /api/waveform` ≤ 2000 pontos via `src/audio/analyze.ts` e cache em `.motionlabs/cache/` (T9), barra ao passar o mouse com Dividir/Pedir/Transição/Excluir (T7), selo com a regra do `nextClip` ±1 quadro, 4 transições a 0,4 s e pedido (T10). §6.7 UI: trecho com D/botão + faixa hachurada (T11), vão com "+", popover, contexto e 4 respostas (T12), PNG do quadro do meio com faixa (T11). §4 (render intacto, Studio não mais lento) nas Global Constraints e nos `React.memo`; §9 unidade (vão, emenda, J/K/L, picos) e e2e (lâmina, I/O, J/K/L, trecho/vão) cobertos.
- **Tipos:** `Span`/`InOut` (T1) usados em T2–T3; `SnapContext`/`edgeTargets` (T5) em T6 e T11; `addDraft`/`addDraftWithText` exportados em T10 e usados em T11–T12; `formatSpan` (T1) no cliente e no servidor; `RowGap` só em T12.
- **Dependência da Base:** ids de atalho, `RequestKind` com `range`/`gap` e os campos novos. Se a Base ainda não tiver mesclado, as Tasks 1, 5 e 8–9 não dependem dela; as demais esperam.
