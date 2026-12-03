# v1.5 · Plano D — Pele e movimento

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o Studio ganha a pele aprovada — layout, proporções, superfícies e movimento do benchmark, com as nossas cores — sem mudar função, render nem projeto.

**Architecture:**
- Tudo é CSS sobre os tokens (`src/editor/styles.css`) mais três módulos puros e testados: `src/editor/motion.ts` (durações dos tokens, curvas, `tween` com rAF, reduced motion), `src/editor/layoutMath.ts` (larguras das colunas, recolher sozinho, altura da linha do tempo, margens do palco) e `src/editor/leftFold.ts` (estado "recolhido" lembrado).
- A estrutura muda pouco: `<Timeline />` entra em `.main` (que vira a superfície em grade), a coluna esquerda sai do `App.tsx` para `LeftColumn.tsx`, a migalha e o cabeçalho do canvas viram `StageCrumb.tsx`, a barra do player fica por cima do palco. Saídas animadas usam um "fantasma" inerte (`leaveGhost`) em vez de mudar quem abre/fecha cada popover.
- Executa **depois** da junção de A, B e C na `v1.5`: os arquivos deles (`AgentTab`, `AgentCursor`, `agent.css`, `PlayerControls`, `TimelineToolbar`, `ClipHoverBar`, `SeamBadges`, `RowGaps`, `FloatingStrip`, `floatingStripLogic`, `CommandPalette`, `shortcutPrefs`…) já existem e são ajustados aqui.

**Tech Stack:** TypeScript, React 18, zustand, CSS (transitions, keyframes, `@container`, `color-scheme`/`light-dark()`), rAF/WAAPI, vitest (node), Playwright (Chrome). Nenhum pacote novo.

**Spec:** `docs/superpowers/specs/2026-12-02-v15-pele-design.md` (§2 tokens, §3 medidas, §4 movimento, §5 por arquivo, "Decisões aprovadas (02/12)") com o spec v1.5 `docs/superpowers/specs/2026-12-02-v15-studio-pro-design.md` §7 e §9. Mock: `docs/mocks/studio-v15-pele.html` (`?tema=escuro`, `?estado=movimento|recolhido|palette|keys`). O mock é a referência do visual fino; os valores deste plano mandam quando divergirem.

## Global Constraints

- Sem pacote npm novo. Movimento só com CSS (transition/animation) e rAF/WAAPI via `src/editor/motion.ts`.
- `prefers-reduced-motion: reduce`: todos os `--dur-*` valem `0ms`; `pulse`, `ping`, `shine`, `march` e `arriving-glow` desligados; `tween` salta direto ao fim; `leaveGhost` não cria fantasma. A regra global atual (`*{animation:none;transition:none}`) continua.
- `renderFrame` intocado: nada em `src/render`, `src/render-page`, `src/model` muda. `npx motionlabs run scripts/regress.ts check` = 0 diferenças.
- Nenhuma mudança em `project.json` nem no schema (não rodar `npm run schema`). Estado de UI novo só em `localStorage` (`ml.leftFolded`), sempre com try/catch.
- **Nenhuma cor nova.** Cor só no bloco de tokens; o que entra são misturas/aliases dos tokens atuais (`--clip-bg`, `--clip-band`, `--row-line`, `--tick`, `--selection: var(--accent)`, `--playhead: var(--text)`) e as três sombras do spec §2 (`--shadow-card`, `--shadow-pop` substituem as atuais; `--shadow-stage` e `--shadow-drag` novas). Escuro do palco e da faixa de mídia = `color-scheme: dark` + `var(--stage)` (decisão aprovada 1). Degradê do player e fundo de diálogo = `color-mix` de `--stage`/`--over-dark`.
- Preservar todo testid/seletor do spec v1.5 §9 e dos blocos A/B/C: `left-tab-structure|library|review|agent`, `layers` visível por padrão, `.timeline`, `ruler`, `timeline-resizer`, `layer-bar-*`, `kf-*`, `beat-snap`, `audio-block`, `split`, `play`, `timecode`, `preview-fps`, `preview-quality` (continua `<select>`: `preview-perf.spec.ts` usa `selectOption`), `preview-canvas`, `preview-overlay`, `preview-area`, `.sel-box`, `handle-*`, `comp-breadcrumb`, `exit-comp`, `zoom-menu`, `view-menu`, `pen-tool`, `add-component`, `import`, `annotate-*`, `requests-*`, `play-reverse`, `play-forward`, `inout`, `io-band`, `mute`/`fullscreen`, `tool-*`, `zoom-selection`, `floating-strip`, `strip-*`, `agent-cursor`, `palette-button`, `command-palette`, `palette-*`, `brand-kit-button`, `shortcuts-button`, `shortcuts`, `[data-shortcut]`, `theme-toggle`, `undo`, `redo`, `export`, `capture-frame`, `project-menu`, `build-version`, `layer-identity`, `record-gesture`, `.topbar-main`, `.main`, e os nomes de botão usados por papel. Elemento que muda de lugar leva o testid; **nunca dois elementos com o mesmo testid** no DOM.
- e2e que mudam por geometria — exatamente estes, e só nestas linhas: `studio-header.spec.ts` (altura 44 em ≥ 761 px, 48 em ≤ 760: a pele não vale no celular), `timeline-resize.spec.ts` (altura do palco medida em `.center`, porque `.main` passa a conter a linha do tempo; ↓ = 16 px; teto `vh − 286`), `player-mute-fullscreen.spec.ts:37` (tela cheia vai para `stage-card`, para levar doca e player junto). Qualquer outro e2e que quebrar é bug da pele.
- Nada do benchmark: nenhum código, nome de classe, ícone, fonte, logo ou asset; ícones só do `Icon.tsx`, fonte Inter; o nome do produto deles não aparece em código, comentário, texto de UI nem commit.
- Rótulo de tecla sempre do mapa: `useKeyLabel(id)` (Task 2). Nenhum `shortcut="…"` literal nem `<kbd>` com texto fixo em `.tsx` (teste na Task 2).
- Móvel (≤ 760 px) mantém o layout de hoje; a pele vale de 761 px para cima.
- Textos em pt-BR. Windows: vitest pelo PowerShell (`npx vitest run <arquivo>`); e2e `npx playwright test <arquivo>` com `$env:E2E_PORT` próprio se houver outra sessão; edição por script só em Python com `encoding='utf-8', newline=''`; nunca PowerShell para escrever arquivo. Commits locais na `v1.5`; nunca push, stash nem worktree.
- Cada tarefa termina com `npm run typecheck` e os testes dela verdes; a Task 8 roda tudo (`npm test`, `npm run test:e2e`, regressão).

## Review Focus

1. **Réguas ligadas × peças flutuantes:** doca, migalha e chip de zoom não cobrem `ruler-top`/`ruler-left` nem roubam o arraste de guia (o teste "captures" de `stage-viewport.spec.ts` arrasta da régua a 70 % da largura). → Task 3, e2e "réguas ligadas: a doca fica abaixo da régua" + `stage-viewport.spec.ts` inteiro.
2. **Seleção no topo ou no pé do quadro:** faixa flutuante e alças não ficam sob a doca (44 px) nem sob o player (76 px). → Task 3, unit `stripPlacement` com `bounds`.
3. **Janela pequena (761–815 px de largura, 400–600 de altura):** a esquerda recolhe sozinha sem gravar a escolha, o palco fica com ≥ 200 px nos dois eixos, sem rolagem lateral; de volta a 1600 px a coluna reabre. → Task 2, e2e 800×700; Task 5, unit `clampTimelineHeight(300, 400)`.
4. **Fechar e reabrir rápido:** o fantasma da saída nunca é clicável, não tem `data-testid`/`id`/`role`, não deixa dois menus acessíveis; reduced motion não cria fantasma. → Task 6, e2e do menu do projeto.
5. **`localStorage` bloqueado ou com lixo e pílula medida com a coluna escondida** (recolhida ou celular, `offsetWidth` 0): cai no padrão aberto e a pílula se remede ao abrir. → Task 2, unit `loadFolded`; Task 4, e2e "pílula certa depois de recolher".

---

## Mapa de arquivos

| Arquivo | Papel |
|---|---|
| `src/editor/motion.ts` (novo) | `reducedMotion`, `parseDur`, `durMs`, `cubicBezier`, `EASE`, `geometricLerp`, `tween` |
| `src/editor/layoutMath.ts` (novo) | medidas da casca, `shouldAutoFold`, altura da linha do tempo, margens do palco |
| `src/editor/leftFold.ts` (novo) | store do recolher (`ml.leftFolded`) + `loadFolded` |
| `src/editor/LeftColumn.tsx` (novo) | cabeçalho segmentado, corpos das abas, trilho de 44 px |
| `src/editor/StageCrumb.tsx` (novo) | migalha flutuante (composição + nome da cena + meta) |
| `src/editor/styles.css` | tokens e regras de todas as tarefas |
| `App.tsx`, `TopBar.tsx`, `StageToolbar.tsx`, `Preview.tsx`, `StageChrome.tsx`, `PlaybackBar.tsx`, `PlayerControls.tsx`, `player.ts`, `viewportStore.ts`, `floatingStripLogic.ts`, `FloatingStrip.tsx`, `RequestsUI.tsx`, `PropertiesPanel.tsx`, `Timeline.tsx`, `TimelineToolbar.tsx`, `BeatLines.tsx`, `ClipHoverBar.tsx`, `SeamBadges.tsx`, `RowGaps.tsx`, `CommandPalette.tsx`, `AgentCursor.tsx`, `AgentRounds.tsx`, `agent.css`, `shortcuts.ts`, `shortcutPrefs.ts`, `hooks.ts` | ajustes da pele |
| `src/editor/ui/{Tabs,Section,Popover,Modal,Toast,Tooltip,Button,IconButton,overlay}.tsx/ts` | trilho segmentado, seção animada, estados de saída, pílula |
| `tests/unit/studio-skin.test.ts` (novo), `tests/unit/editor-tokens.test.ts` | tokens, CSS de movimento, contas puras |
| `tests/e2e/studio-skin.spec.ts` (novo) | geometria e movimento no Studio real |
| `scripts/qa/pele-shots.ts` (novo) | capturas Studio × mock para a QA visual |

---

### Task 1: Tokens da pele e `motion.ts`

**Files:**
- Modify: `src/editor/styles.css` (bloco `:root` antes de `\n* {`), `src/editor/agent.css`
- Create: `src/editor/motion.ts`, `tests/unit/studio-skin.test.ts`
- Modify: `tests/unit/editor-tokens.test.ts`

**Interfaces:**
- Produces (`motion.ts`): `type DurToken = 'tip'|'press'|'hover'|'open'|'close'|'expand'|'pop'|'dialog'|'dialog-out'|'toast'|'grid'|'fold'|'zoom'|'clip'|'bar'|'rise'|'glide'|'leave'|'stagger'`; `reducedMotion(): boolean`; `parseDur(v: string): number` (ms; aceita `ms` e `s`; inválido → 0); `durMs(t: DurToken): number` (lê `--dur-<t>`/`--stagger` do `:root`; 0 com reduced motion); `cubicBezier(x1: number, y1: number, x2: number, y2: number): (t: number) => number`; `EASE: Record<'out'|'expo'|'drawer'|'io'|'in'|'cubic', (t: number) => number>` (os seis do spec §2); `geometricLerp(a: number, b: number, t: number): number`; `tween(o: { from: number; to: number; ms: number; ease: (t: number) => number; geometric?: boolean; onFrame: (v: number) => void; onDone?: () => void }): () => void` (devolve o cancelar).
- Produces (CSS): todos os tokens do spec §2, mais `--ctl: 28px`, `--selection: var(--accent)`, `--playhead: var(--text)`, `--clip-bg`, `--clip-band`, `--row-line`, `--tick` (valores do mock, linhas 39–44), `--shadow-stage`, `--shadow-drag: 0 8px 24px light-dark(rgb(28 27 34 / .16), rgb(0 0 0 / .4))`; `.scheme-dark { color-scheme: dark; }`.

- [ ] **Step 1: Write the failing tests** em `tests/unit/studio-skin.test.ts`

```ts
describe('tokens da pele', () => {
  it('cada declaração do spec §2 está no bloco de tokens, com o valor exato', () => {
    // SPEC_BLOCK = o bloco css do spec §2 copiado literalmente (incluindo as três sombras)
    for (const [name, value] of declarations(SPEC_BLOCK)) expect(tokenValue(name), name).toBe(value);
  });
  it('aliases e misturas sem cor nova', () => {
    expect(tokenValue('--selection')).toBe('var(--accent)');
    expect(tokenValue('--playhead')).toBe('var(--text)');
    expect(tokenValue('--clip-bg')).toBe('color-mix(in oklab, var(--text) 7%, var(--surface))');
    expect(tokenValue('--clip-band')).toBe('color-mix(in oklab, var(--text) 13%, var(--surface))');
    expect(tokenValue('--row-line')).toBe('color-mix(in oklab, var(--text) 6%, transparent)');
    expect(tokenValue('--tick')).toBe('color-mix(in oklab, var(--text) 10%, transparent)');
    for (const [name] of declarations(SPEC_BLOCK)) if (!name.startsWith('--shadow')) expect(tokenValue(name)).not.toMatch(/#|rgb|hsl/);
  });
  it('reduced motion zera todo --dur-* e o --stagger', () => {
    const durs = tokenNames().filter((n) => n.startsWith('--dur-') || n === '--stagger');
    expect(reducedRootDecls()).toEqual(Object.fromEntries(durs.map((n) => [n, '0ms'])));
  });
});
describe('motion.ts', () => {
  it('parseDur', () => { expect(parseDur('160ms')).toBe(160); expect(parseDur('0.2s')).toBe(200); expect(parseDur('x')).toBe(0); });
  it('curvas', () => {
    expect(cubicBezier(0, 0, 1, 1)(0.3)).toBeCloseTo(0.3, 3);
    for (const e of Object.values(EASE)) { expect(e(0)).toBeCloseTo(0, 5); expect(e(1)).toBeCloseTo(1, 5); }
    expect(EASE.out(0.5)).toBeGreaterThan(0.8);
  });
  it('geometricLerp', () => { expect(geometricLerp(80, 320, 0.5)).toBeCloseTo(160, 6); expect(geometricLerp(80, 320, 1)).toBe(320); });
  it('tween com 0 ms termina na hora, sem rAF', () => {
    const seen: number[] = []; let done = 0;
    tween({ from: 1, to: 5, ms: 0, ease: EASE.out, onFrame: (v) => seen.push(v), onDone: () => done++ });
    expect(seen).toEqual([5]); expect(done).toBe(1);
  });
});
```

Helpers do arquivo (`declarations`, `tokenValue`, `tokenNames`, `reducedRootDecls`) leem `styles.css` como texto: bloco = até `\n* {`; `reducedRootDecls` = declarações do `:root` dentro de `@media (prefers-reduced-motion: reduce)`.

Em `editor-tokens.test.ts`: as regras varridas por "no color outside the token block" e por "every var(--x)… is defined" passam a incluir todo `src/editor/**/*.css` além de `styles.css`.

- [ ] **Step 2: Run to verify it fails**
Run: `npx vitest run tests/unit/studio-skin.test.ts tests/unit/editor-tokens.test.ts`
Expected: FAIL (tokens ausentes, `motion.ts` não existe; `agent.css` acusa `#fff`, `rgb(0 0 0 …)` e `var(--ease, …)`).

- [ ] **Step 3: Implement**
- Tokens do spec §2 no `:root` (antes de `\n* {`), com os aliases/misturas acima; `--shadow-card`/`--shadow-pop` trocam de valor, `--shadow`/`--shadow-modal` ficam. `@media (prefers-reduced-motion: reduce) { :root { --dur-…: 0ms; --stagger: 0ms } }`.
- `motion.ts`: `cubicBezier` resolve x por Newton–Raphson (8 iterações) com bisseção de reserva; `durMs` usa `getComputedStyle(document.documentElement)` + `parseDur`; `tween` com `ms <= 0` ou `reducedMotion()` chama `onFrame(to)` e `onDone` na hora; com `geometric`, o valor é `geometricLerp(from, to, ease(p))`.
- `agent.css`: `#fff` → `var(--over-light)`; `rgb(0 0 0 / .45)`/`.35` → `color-mix(in oklab, var(--over-dark) 45%|35%, transparent)`; `var(--ease, …)` → `var(--ease-out)`; `900ms` → `var(--dur-glide)`.

- [ ] **Step 4: Run to verify it passes** — mesmo comando, PASS; `npm run typecheck` limpo.
- [ ] **Step 5: Commit** — `git commit -m "v1.5 D1: tokens da pele (geometria, sombra, movimento) e motion.ts"`

---

### Task 2: Casca — cabeçalho 44, superfície em grade, recolher (Ctrl+\\)

**Files:**
- Create: `src/editor/layoutMath.ts`, `src/editor/leftFold.ts`, `src/editor/LeftColumn.tsx`, `tests/e2e/studio-skin.spec.ts`
- Modify: `src/editor/App.tsx`, `src/editor/TopBar.tsx`, `src/editor/shortcuts.ts`, `src/editor/shortcutPrefs.ts`, `src/editor/ui/IconButton.tsx`, `src/editor/ui/Button.tsx`, `src/editor/PlayerControls.tsx`, `src/editor/TimelineToolbar.tsx`, `src/editor/StageToolbar.tsx`, `src/editor/styles.css`
- Test: `tests/unit/studio-skin.test.ts`, `tests/e2e/studio-skin.spec.ts`, `tests/e2e/studio-header.spec.ts`, `tests/e2e/timeline-resize.spec.ts`

**Interfaces:**
- Consumes: tokens da Task 1.
- Produces (`layoutMath.ts`): `HDR_H = 44`, `SURFACE_PX = 22`, `SURFACE_PT = 14`, `PANEL_GAP = 14`, `RAIL_W = 44`, `STAGE_MIN = 200`, `MOBILE_MAX = 760`; `leftWidth(W: number): number` (= clamp(280, 0,34·W, 400)); `rightWidth(W: number): number` (= clamp(264, 0,2·W, 320)); `stageWidth(W: number, folded: boolean): number` (= W − 2·22 − 2·14 − (folded ? 44 : leftWidth) − rightWidth); `shouldAutoFold(W: number): boolean` (= W > 760 && stageWidth(W, false) < 200).
- Produces (`leftFold.ts`): `LEFT_FOLD_KEY = 'ml.leftFolded'`; `loadFolded(read: () => string | null): boolean` ('1' → true; resto ou exceção → false); `useLeftFold` (zustand: `folded: boolean`, `toggle(): void`, `setFolded(v: boolean): void`; grava '1'/'0' com try/catch); `useEffectiveFold(): boolean` (= `folded || shouldAutoFold(innerWidth)`, ouve `resize`; o automático nunca grava).
- Produces (`LeftColumn.tsx`): `type LeftTab = 'structure' | 'library' | 'review' | 'agent'`; `LeftColumn({ tab, onTab }: { tab: LeftTab; onTab: (t: LeftTab) => void })`.
- Produces: `useKeyLabel(id: string): string` em `shortcutPrefs.ts` (primeira combinação efetiva formatada por `formatCombo`, `''` sem tecla; re-renderiza em `SHORTCUTS_CHANGED_EVENT`); `IconButton` ganha `shortcutId?: string` (o rótulo da dica vem de `useKeyLabel`); `Button` ganha `pill?: boolean` (classe `ui-pill`: raio `--r-pill`, altura 30); atalho `key('fold-left', 'Recolher / abrir o painel esquerdo', 'Vista', ['Ctrl+\\'])`.

- [ ] **Step 1: Write the failing tests**

`tests/unit/studio-skin.test.ts`:
```ts
describe('casca', () => {
  it('colunas', () => {
    expect([leftWidth(1600), leftWidth(1000), leftWidth(800)]).toEqual([400, 340, 280]);
    expect([rightWidth(1600), rightWidth(1100)]).toEqual([320, 264]);
    expect(stageWidth(1600, false)).toBe(808); expect(stageWidth(1600, true)).toBe(1164);
  });
  it('recolhe sozinha só quando o palco ficaria com menos de 200 px (e nunca no celular)', () => {
    expect(shouldAutoFold(815)).toBe(true); expect(shouldAutoFold(816)).toBe(false); expect(shouldAutoFold(760)).toBe(false);
  });
  it('loadFolded: só "1" recolhe; lixo, vazio e storage bloqueado abrem', () => {
    expect(loadFolded(() => '1')).toBe(true);
    for (const v of ['0', 'x', '', null]) expect(loadFolded(() => v)).toBe(false);
    expect(loadFolded(() => { throw new Error('blocked'); })).toBe(false);
  });
  it('Ctrl+\\ é fold-left, sem conflito', () => {
    expect(matchShortcut({ key: '\\', ctrlKey: true, metaKey: false, shiftKey: false, altKey: false })?.id).toBe('fold-left');
    expect(findConflicts({}, 'fold-left', 'Ctrl+\\')).toEqual([]);
  });
  it('nenhum rótulo de tecla escrito à mão nos .tsx', () => {
    // varre src/editor/**/*.tsx
    expect(hits(/shortcut="[^"]+"/)).toEqual([]);
    expect(hits(/<kbd>[^<{]+<\/kbd>/)).toEqual([]);
  });
});
```

`tests/e2e/studio-skin.spec.ts` (viewport padrão 1600×950, tema claro):
```ts
test('casca: cabeçalho 44, colunas 400 / 1fr / 320, vãos 14, margens 22 e 14', async ({ page }) => {
  // .topbar-main h = 44; .left {x:22, y:58, w:400}; .center x = 436; .right w = 320 e x+w = 1578;
  // .timeline {x:22, w:1556, bottom: 936}; .left: border-radius '20px', border-top-width '0px', box-shadow contém 'inset'
});
test('Ctrl+\\ recolhe a esquerda para o trilho de 44 e lembra', async ({ page }) => {
  // Control+Backslash → poll .left width 44; left-tab-structure-rail visível; layers escondido;
  // localStorage ml.leftFolded === '1'; reload → 44; clicar left-tab-library-rail → .left 400 e left-tab-library aria-selected=true
});
test('janela de 800 px: a esquerda recolhe sozinha sem gravar; sem rolagem lateral', async ({ page }) => {
  // 800×700 → .left 44; ml.leftFolded null; scrollWidth ≤ 800; volta a 1600 → .left 400
});
test('celular (390): layout de hoje, linha do tempo visível', async ({ page }) => {
  // .mobile-panels visível; .timeline visível; .topbar-main h = 48
});
test('colunas animam 160 ms ease-in-out; html.resizing desliga', async ({ page }) => {
  // .main transitionDuration contém '0.16s' e timing 'cubic-bezier(0.4, 0, 0.2, 1)';
  // window.dispatchEvent(new Event('resize')) → html tem 'resizing'; some em até 400 ms
});
```

Mudanças nos e2e existentes:
- `studio-header.spec.ts`: título "header stays on one 44px row (48 on phones)…"; `expect(header!.height).toBe(width > 760 ? 44 : 48)`.
- `timeline-resize.spec.ts`: `canvasHeight` mede `.center` (não `.main`, que agora contém a linha do tempo). Nada mais muda nesta tarefa.

- [ ] **Step 2: Run to verify it fails**
Run: `npx vitest run tests/unit/studio-skin.test.ts` e `npx playwright test tests/e2e/studio-skin.spec.ts tests/e2e/studio-header.spec.ts`
Expected: FAIL (módulos ausentes; cabeçalho 48; colunas 240/292).

- [ ] **Step 3: Implement**
- CSS: `.app { grid-template-rows: var(--hdr-h) minmax(0, 1fr) }`; `.main` = superfície do spec §5 (`grid-template-columns: var(--left-w) minmax(0,1fr) var(--right-w); grid-template-rows: minmax(0,1fr) var(--tl-h, minmax(190px, 28vh))` — o padrão novo vem na Task 5; `gap: var(--panel-gap); padding: var(--surface-pt) var(--surface-px)`; `transition: grid-template-columns var(--dur-grid) var(--ease-io)`); `.main.left-folded` usa `--rail-w`; `html.resizing .main { transition: none }`; `.left/.center/.right/.timeline`: `border: 0; border-radius: var(--r-panel); box-shadow: inset 0 0 0 1px var(--border), var(--shadow-card)`; `.timeline { grid-column: 1 / -1 }`. **Apague** os overrides da "Phase 1 / step 3" que brigam com isso (`.app {gap; padding-bottom}`, `.main {gap; padding}`, bordas/raio 10 dos painéis e `.timeline {margin}`).
- Celular (`@media (max-width: 760px)`): `.app` volta a `auto 39px minmax(0,1fr)`; `.main { display: grid; grid-template-columns: minmax(0,1fr); grid-template-rows: minmax(0,1fr) var(--tl-h, minmax(155px, 26vh)); gap: 0; padding: 0; transition: none }`; painel escolhido na linha 1 (regras `data-panel` de hoje), `.timeline { grid-row: 2 }`, raio 0; trilho e botão de recolher escondidos; `.topbar-main` continua 48.
- `TopBar.tsx`: três zonas em grade (`minmax(0,1fr) auto minmax(0,1fr)`, padding lateral `--surface-px`): esquerda = marca 24 px, menu do projeto, estado de salvamento; centro = botão `palette-button` (pílula com anel); direita = desfazer, refazer, salvar, Brand Kit, atalhos, tema, Capturar e Exportar com `pill`. `build-version` continua no DOM; abaixo de 1180 px fica escondido e o texto vira `title` do `project-menu`. Rótulos de tecla por `shortcutId` (`undo`, `redo`, `help`, `palette`).
- `useKeyLabel` substitui o `useKeyOf` local de `PlayerControls.tsx` e `TimelineToolbar.tsx` e o cálculo de `paletteKey` do `TopBar`; `StageToolbar` passa a `shortcutId` (`select`, `add-text`, `add-rect`, `add-ellipse`, `pen`). O teste de varredura lista o que mais faltar.
- `LeftColumn.tsx`: cabeçalho `.panel-head` (44 px) com o `ui-tabs left-tabs` atual (4 abas, `AgentTabBadge` do A) e `IconButton` "Recolher painel" (`data-testid="fold-left"`, `shortcutId="fold-left"`); o `panel-title` da esquerda some. Recolhida: corpos com `hidden`, e `.left-rail` vertical com um `IconButton` por aba (ícones `layers`/`film`/`check`/`comment`, `aria-label` = nome da aba, `data-testid="left-tab-<v>-rail"`; clicar abre e seleciona) + "Abrir painel".
- `App.tsx`: `<Timeline />` vira o 4º filho de `.main`; `.main` ganha `left-folded` quando `useEffectiveFold()`; `case 'fold-left': e.preventDefault(); useLeftFold.getState().toggle(); break;`; `resize` da janela põe `html.resizing` e tira 150 ms depois do último evento.

- [ ] **Step 4: Run to verify it passes** — os dois comandos do Step 2 + `npx playwright test tests/e2e/timeline-resize.spec.ts tests/e2e/studio.spec.ts tests/e2e/agent-tab.spec.ts`: PASS.
- [ ] **Step 5: Commit** — `git commit -m "v1.5 D2: casca da pele (cabeçalho 44, superfície em grade, recolher com Ctrl+\\)"`

---

### Task 3: Palco — sempre escuro, peças flutuantes, player por cima

**Files:**
- Create: `src/editor/StageCrumb.tsx`
- Modify: `src/editor/App.tsx`, `src/editor/StageToolbar.tsx`, `src/editor/RequestsUI.tsx` (só `AgentRequestsTools`), `src/editor/StageChrome.tsx` (`ZoomMenu`), `src/editor/Preview.tsx`, `src/editor/PlaybackBar.tsx`, `src/editor/player.ts` (`toggleStageFullscreen`), `src/editor/viewportStore.ts` (`fitPad`), `src/editor/floatingStripLogic.ts`, `src/editor/FloatingStrip.tsx`, `src/editor/hooks.ts`, `src/editor/layoutMath.ts`, `src/editor/styles.css`
- Test: `tests/unit/studio-skin.test.ts`, `tests/unit/floating-strip.test.ts`, `tests/e2e/studio-skin.spec.ts`, `tests/e2e/player-mute-fullscreen.spec.ts:37`

**Interfaces:**
- Consumes: `useKeyLabel`, `IconButton.shortcutId` (Task 2); `EASE`, `durMs` (Task 1).
- Produces: `STAGE_TOP_INSET = 44`, `STAGE_BOTTOM_INSET = 76`, `STAGE_NARROW = 560`, `CRUMB_META_MIN = 760` em `layoutMath.ts`; `fitPad(rulers: boolean): Pad` = `{ l: 24 + r, t: 44 + r, r: 24, b: 76 }` (r = 20 com réguas); `stripPlacement(...)` ganha o último parâmetro opcional `bounds = { top: 0, bottom: 0 }` (somado ao `STRIP_MARGIN` em cima e embaixo; `FloatingStrip` passa `{ top: STAGE_TOP_INSET, bottom: STAGE_BOTTOM_INSET }`); `useElementWidth(ref: RefObject<HTMLElement | null>): number` em `hooks.ts` (ResizeObserver); `StageCrumb()`; `PlayerScrub()` dentro de `PlaybackBar.tsx` (`data-testid="player-scrub"`, `role="slider"`); `section.center` ganha `data-testid="stage-card"` e a classe `scheme-dark`; `AgentRequestsTools({ compact }: { compact?: boolean })`.

- [ ] **Step 1: Write the failing tests**

Unit (`studio-skin.test.ts` e `floating-strip.test.ts`):
```ts
expect(fitPad(false)).toEqual({ l: 24, t: 44, r: 24, b: 76 });
expect(fitPad(true)).toEqual({ l: 44, t: 64, r: 24, b: 76 });
// área 800×600, faixa 200×44, bounds {top:44,bottom:76}
expect(stripPlacement({ x: 300, y: 50, w: 100, h: 40 }, { w: 200, h: 44 }, { w: 800, h: 600 }, 0, { top: 44, bottom: 76 })).toMatchObject({ y: 98, below: true });
const tall = stripPlacement({ x: 300, y: 40, w: 100, h: 520 }, { w: 200, h: 44 }, { w: 800, h: 600 }, 0, { top: 44, bottom: 76 });
expect(tall.y + 44).toBeLessThanOrEqual(600 - 76 - 8);
```
(Assinatura atual: `stripPlacement(b, strip, area, inset = 0)`; `bounds` entra depois de `inset` e só soma no eixo y.)

e2e (`studio-skin.spec.ts`):
```ts
test('palco sempre escuro no tema claro', …);
// emulateMedia light: stage-card color-scheme 'dark'; preview-area background-color 'rgb(12, 12, 15)';
// .left background 'rgb(255, 255, 255)'; stage-card border-radius '20px', padding '14px'
test('ferramentas, migalha e zoom flutuam; o quadro cabe entre a doca e o player', …);
// toolbar "Adicionar camadas": |centroX − centroX do stage-card| ≤ 1, topo − topo do card ∈ [14, 24];
// stage-crumb no canto superior esquerdo; zoom-menu: direita ≤ direita do card − 14;
// play: base ≤ base do card − 14 e > base do card − 14 − 76; preview-overlay: topo ≥ base da doca, base ≤ topo do .pbar
test('réguas ligadas: a doca fica abaixo da régua', …); // ruler-top base ≤ topo da doca
test('trilho de busca: clique no meio leva a agulha à metade; → anda um quadro', …);
// clique em 50 % de player-scrub → |time − total/2| ≤ 1/fps; foco + ArrowRight → +1 quadro
test('palco estreito: ferramentas de apontar vão para Mais ferramentas, sem testid repetido', …);
// 1100×800: annotate-stroke/-rect/-pin têm count() 0 fora do menu; abrir "Mais ferramentas" → cada um count() 1
test('migalha: a meta do quadro some abaixo de 760 px de palco', …);
// 1600: .crumb-meta visível ("1080 × 1920 · 30 fps"); 1300 (palco 564): escondida
```
Mudança: `player-mute-fullscreen.spec.ts:37` espera `'stage-card'` em vez de `'preview-area'`.

- [ ] **Step 2: Run to verify it fails** — `npx vitest run tests/unit/studio-skin.test.ts tests/unit/floating-strip.test.ts`; `npx playwright test tests/e2e/studio-skin.spec.ts`. FAIL.

- [ ] **Step 3: Implement**
- `.center`: `scheme-dark`, `position: relative`, `padding: var(--stage-pad)`, fundo `var(--stage)`, `box-shadow: var(--shadow-stage)`, `container: stage / inline-size`; `.preview` ocupa o card com raio `calc(var(--r-panel) - var(--stage-pad))`. O `canvas-heading` e o `CompBreadcrumb` saem do `App.tsx`.
- `StageToolbar` → doca de vidro `.stage-dock.glass` (absoluta, centro do topo, `top: calc(var(--stage-pad) + 8px)`, +20 px com `data-rulers="true"` lido de `useViewport(s => s.rulers)`); botões 30×28 raio 9, ativo `background: var(--accent); color: var(--on-accent)`; separador; do outro lado `AgentRequestsTools`. Com `useElementWidth(stage-card) < 560`, `AgentRequestsTools compact` põe os três "Apontar" como itens do menu "Mais ferramentas" (mesmos `testId`) e mantém `requests-button`. A área segura continua no `view-menu`.
- `StageCrumb`: `.crumb.glass` no canto superior esquerdo (30 px, raio 15, blur 12): com composição aberta, botão voltar redondo de 22 px (`exit-comp`) + nomes (`comp-breadcrumb` no contêiner); sempre, o nome da cena e `.crumb-meta` (`W × H · fps`), escondida por `@container stage (max-width: 760px)`. `data-testid="stage-crumb"`.
- `ZoomMenu` vira chip de vidro no canto superior direito (mesmo `zoom-menu`).
- `PlaybackBar` → `.pbar` absoluta sobre o pé do card (`left/right/bottom: var(--stage-pad)`, `padding: 22px 10px 6px`, fundo `linear-gradient(0deg, color-mix(in oklab, var(--stage) 90%, transparent), color-mix(in oklab, var(--stage) 72%, transparent) 55%, transparent)`). Em cima, `PlayerScrub` em largura total (trilho 4 px, faixa de entrada/saída em `--accent`, marcadores, bolinha). Linha: `play-reverse` · `play` (32 px redondo, fundo `var(--text)`, ícone `var(--stage)`) · `play-forward` · `timecode` · `inout` · espaço · `preview-fps` · velocidade · repetir · `mute` · `preview-quality` (o mesmo `<select>`, estilo pílula) · `fullscreen`; botões 28 raio 8; `status` à direita, cortado com reticências. Saem da barra (spec §5): início, quadro ±1 e "Replay" — as teclas continuam.
- Em tela cheia (`:fullscreen` no card) a `.pbar` some após 2 s sem mover o ponteiro (`data-idle`, `opacity` + `translateY(8px)`, `--dur-bar` `--ease-drawer`) e volta ao mover; fora da tela cheia nunca some.
- `toggleStageFullscreen` usa `[data-testid="stage-card"]`.
- `fitPad` com os valores acima.

- [ ] **Step 4: Run to verify it passes** — comandos do Step 2 + `npx playwright test tests/e2e/stage-viewport.spec.ts tests/e2e/stage-interactions.spec.ts tests/e2e/studio-strip.spec.ts tests/e2e/player-mute-fullscreen.spec.ts tests/e2e/player-inout.spec.ts tests/e2e/preview-perf.spec.ts tests/e2e/agent-requests.spec.ts tests/e2e/compedit.spec.ts`: PASS.
- [ ] **Step 5: Commit** — `git commit -m "v1.5 D3: palco sempre escuro com doca, migalha e player flutuantes"`

---

### Task 4: Abas segmentadas e Inspector

**Files:**
- Create: `src/editor/sectionSummary.ts`
- Modify: `src/editor/ui/Tabs.tsx`, `src/editor/LeftColumn.tsx`, `src/editor/ui/Section.tsx`, `src/editor/PropertiesPanel.tsx`, `src/editor/App.tsx` (tira o `panel-title` da direita), `src/editor/styles.css`
- Test: `tests/unit/studio-skin.test.ts`, `tests/e2e/studio-skin.spec.ts`

**Interfaces:**
- Consumes: `useLeftFold`, `LeftColumn` (Task 2); `askAboutLayer` (`agentRequests.ts`, bloco C); `RecordGestureButton` (`record-gesture`, bloco C).
- Produces: `useSlidingPill(list: RefObject<HTMLElement | null>, activeKey: string): void` em `ui/Tabs.tsx` (mede `offsetLeft`/`offsetWidth` da aba `[aria-selected="true"]` em `useLayoutEffect`, grava `--pill-x`/`--pill-w` no trilho; remede em `ResizeObserver` do trilho e no `transitionend` de `.main`; com largura 0 não grava); `Tabs` ganha `className?: string` e, por item, `testId?: string` e `badge?: ReactNode`; o trilho rende `<span className="seg-pill" aria-hidden="true" />`. `Section` ganha `summary?: string`; corpo em `.section-body > .section-inner`, com `inert` quando fechada. `transformSummary(l: { x: number; y: number; rotation: number }): string`, `textSummary(family: string, size: number): string` em `sectionSummary.ts`.

- [ ] **Step 1: Write the failing tests**

Unit:
```ts
expect(transformSummary({ x: 540, y: 1510, rotation: 0 })).toBe('540, 1510 · 0°');
expect(transformSummary({ x: 12.6, y: -3.2, rotation: -45.4 })).toBe('13, -3 · -45°');
expect(textSummary('Inter', 64)).toBe('Inter · 64');
```
e2e:
```ts
test('abas da esquerda: pílula invertida desliza até a aba ativa', …);
// .left .seg-pill: |x − x(left-tab-structure)| ≤ 1 e |w − w| ≤ 1; background = rgb(28, 27, 34) (--text claro);
// cor da aba ativa = rgb(255, 255, 255); clicar left-tab-review → poll pílula sob ela; transitionDuration contém '0.16s'
test('pílula certa depois de recolher, trocar pelo trilho e abrir', …);
// Control+Backslash → clicar left-tab-agent-rail → poll pílula sob left-tab-agent (±1 px)
test('Inspector: Design/Animação no cabeçalho de 44 px; seção fecha com resumo', …);
// + Retângulo → .right .panel-head h = 44 com a aba "Design"; fechar "Transformação" → prop-x escondido (poll);
// .section-summary bate /^-?\d+, -?\d+ · -?\d+°$/; .section-body tem inert; reabrir → resumo some, prop-x visível
```

- [ ] **Step 2: Run to verify it fails** — `npx vitest run tests/unit/studio-skin.test.ts`; `npx playwright test tests/e2e/studio-skin.spec.ts -g "abas|pílula|Inspector"`. FAIL.

- [ ] **Step 3: Implement**
- `.ui-tabs` vira o trilho: `position: relative; padding: 3px; border-radius: 12px; background: color-mix(in oklab, var(--text) 5%, transparent); --pill-x: 0px; --pill-w: 0px`; abas 24 px, raio 9, `color: var(--muted)`, ativa `color: var(--surface)`; `.seg-pill`: `top/bottom: 3px; width: var(--pill-w); transform: translateX(var(--pill-x)); background: var(--text); border-radius: 9px; transition: transform var(--dur-expand) var(--ease-out), width var(--dur-expand) var(--ease-out)`; badge na ativa `--accent-soft`/`--accent-ink`. Conteúdo da aba que aparece: `opacity` + `translateY(-4px → 0)` em `--dur-open` `--ease-out`. Mantém `role="tablist"`, setas (`useRovingFocus`), `aria-selected`, `aria-controls`; `ui-kit.spec.ts` continua verde.
- `LeftColumn` usa `useSlidingPill` no `left-tabs`.
- Inspector: `PropertiesPanel` põe o `Tabs` Design/Animação num `.panel-head` de 44 px no topo; sem seleção, o mesmo cabeçalho mostra "Inspector". Identidade (`layer-identity`): ícone 32 px raio 10, nome, tipo e tempo, botão limpar seleção. Rodapé fixo com `Button pill` "Perguntar ao agente sobre a <nome>" (`data-testid="inspector-ask"`, chama `askAboutLayer`). `record-gesture` ganha estilo de pílula.
- `Section`: cabeçalho 40 px com divisória em cima; `summary` aparece no cabeçalho só fechada (`.section-summary`); `.section-body { display: grid; grid-template-rows: 1fr; transition: grid-template-rows var(--dur-fold) var(--ease-expo), visibility 0s }`, fechada `grid-template-rows: 0fr; visibility: hidden; transition-delay: 0s, var(--dur-fold)`; `.section-inner { min-height: 0; overflow: hidden }`. Troque os 7 seletores `.section > …` de `styles.css` por `.section-inner > …` e apague `.section[data-open="false"] > :not(.section-head) { display: none }`. `PropertiesPanel` passa `summary` para Transformação (`transformSummary`) e Texto (`textSummary`).

- [ ] **Step 4: Run to verify it passes** — comandos do Step 2 + `npx playwright test tests/e2e/studio-inspector.spec.ts tests/e2e/ui-kit.spec.ts tests/e2e/library-review.spec.ts tests/e2e/agent-tab.spec.ts tests/e2e/studio-gesture.spec.ts`: PASS.
- [ ] **Step 5: Commit** — `git commit -m "v1.5 D4: abas segmentadas com pílula e Inspector com seções animadas"`

---

### Task 5: Linha do tempo

**Files:**
- Modify: `src/editor/layoutMath.ts`, `src/editor/Timeline.tsx`, `src/editor/TimelineToolbar.tsx`, `src/editor/BeatLines.tsx`, `src/editor/SeamBadges.tsx`, `src/editor/RowGaps.tsx`, `src/editor/ClipThumbs.tsx`, `src/editor/Waveform.tsx`, `src/editor/styles.css`
- Test: `tests/unit/studio-skin.test.ts`, `tests/e2e/studio-skin.spec.ts`, `tests/e2e/timeline-resize.spec.ts`

**Interfaces:**
- Consumes: `tween`, `EASE.cubic`, `durMs('zoom')` (Task 1).
- Produces (`layoutMath.ts`): `TL_MIN = 160`, `TL_KEEP_ABOVE = 286` (= 44 + 14 + 200 + 14 + 14: o palco nunca fica com menos de 200 px de altura), `TL_STEP = 16`; `defaultTimelineHeight(H: number): number` = `max(160, round((H − 84) · 0,4) − 41)`; `clampTimelineHeight(h: number, H: number): number` = `round(max(TL_MIN, min(h, H − TL_KEEP_ABOVE)))`. O teto `H − 593` do estudo **não** entra (ele vem de uma janela com outras faixas; o nosso teto é o palco mínimo).

- [ ] **Step 1: Write the failing tests**

Unit:
```ts
expect([defaultTimelineHeight(950), defaultTimelineHeight(500), defaultTimelineHeight(1440)]).toEqual([305, 160, 501]);
expect([clampTimelineHeight(1000, 950), clampTimelineHeight(50, 950), clampTimelineHeight(300, 400)]).toEqual([664, 160, 160]);
```
e2e:
```ts
test('linha do tempo: barra 40, régua 24, nomes 232, linhas 48/28, clipe com faixa de 16', …);
// projeto com texto animado (x com 2 keyframes): .tl-toolbar h 40; ruler h 24; .tl-name w 232; .tl-row.layer h 48;
// expandir → .tl-row.prop h 28; layer-bar-<id> h 42 (48 − 2·3); .clip-band h 16; selecionada → box-shadow contém
// 'inset 0px 0px 0px 2px'; .kf-dot: base do clipe − base do ponto ∈ [2, 4]; .timeline h 305 (janela 950)
test('zoom na seleção com reduced motion é imediato', …);
// reducedMotion 'reduce', camada selecionada, Z → largura de layer-bar-<id> já muda após dois requestAnimationFrame
```
Mudanças em `timeline-resize.spec.ts`: `ArrowDown` encolhe `before − 16`; teto `vh − 286 + 2`.

- [ ] **Step 2: Run to verify it fails** — `npx vitest run tests/unit/studio-skin.test.ts`; `npx playwright test tests/e2e/studio-skin.spec.ts -g "linha do tempo|zoom" tests/e2e/timeline-resize.spec.ts`. FAIL.

- [ ] **Step 3: Implement**
- `Timeline.tsx`: constantes vêm de `layoutMath`; sem altura guardada, `applyTimelineHeight` grava `defaultTimelineHeight(innerHeight)` (e recalcula no `resize`); ↑/↓ usam `TL_STEP`; duplo clique volta ao padrão e apaga `ml.timelineHeight` (como hoje).
- CSS: `.tl-toolbar` 40 px (`padding: 0 8px 0 14px`), régua 24, `.tl-row.layer` 48, `.tl-row.prop` 28, divisórias `--row-line`, marcas `--tick`, `--names-w: 232px` (celular continua 144). Fim da rolagem: `mask-image` com 18 px no pé do `.tl-scroll`.
- Rótulo da linha: nome + tipo em duas linhas; olho/cadeado com `opacity: 0` até `:hover`/`:focus-within` da linha (nunca `display: none`).
- Clipe: `.layer-bar` com `top/bottom: var(--tl-inset)`, raio `--tl-clip-r`, fundo `--clip-bg`, sem borda; filhos `.clip-band` (16 px, 10 px/600, nome; fundo `--clip-band`) e `.clip-body` (texto: as palavras de `props.text`; imagem/vídeo: `ClipThumbs`; áudio: `Waveform`). Mídia: `.clip-band.media { color-scheme: dark; background: var(--stage); color: var(--text) }`. Keyframes (`.kf-dot`, 8 px) no pé do corpo, 3 px da borda. Selecionado: `box-shadow: inset 0 0 0 2px var(--selection), inset 0 0 0 3px var(--surface)`. Arrastando (`.dragging` durante `layer-move`): `--shadow-drag`. `edge`/`layer-bar-*`/`kf-*` intactos.
- `BeatLines`: `audio-block` com fundo `color-mix(in oklab, var(--audio) 14%, var(--surface))` e onda a 45 %; `beat-snap` igual.
- Agulha: 1,5 px `--playhead` + `box-shadow: 0 0 0 3px color-mix(in oklab, var(--accent) 12%, transparent)`; `left` arredondado ao pixel só com `playing === false`.
- Barra: título + duração, `TimelineLockBadge` (A), espaço; à direita `TimelineTools` (B) como trilho segmentado com ativa invertida, zoom (−, range, +), "Encaixar", `BeatMagnetToggle` e `zoom-selection` em pílula. Sai a dica "Arraste para explorar · Espaço…".
- Peças do B na geometria nova: `SeamBadges` e `RowGaps` com `top/bottom: var(--tl-inset)`; `ClipThumbs`/`Waveform` dentro de `.clip-body`.
- Zoom: "Seleção Z" e "Encaixar" animam `pps` com `tween({ geometric: true, ms: durMs('zoom'), ease: EASE.cubic })`, ajustando `scrollLeft` a cada quadro para a âncora (centro da seleção / início) ficar parada. Ctrl+roda: `transform: scaleX(k)` visual no conteúdo das trilhas a partir do ponteiro e `setPps` só 150 ms depois do último evento.

- [ ] **Step 4: Run to verify it passes** — comandos do Step 2 + `npx playwright test tests/e2e/editor.spec.ts tests/e2e/kfmulti.spec.ts tests/e2e/timeline-blade.spec.ts tests/e2e/timeline-media.spec.ts tests/e2e/timeline-requests.spec.ts tests/e2e/audio.spec.ts tests/e2e/agent-lock.spec.ts`: PASS.
- [ ] **Step 5: Commit** — `git commit -m "v1.5 D5: linha do tempo com linhas de 48, clipe com faixa e zoom animado"`

---

### Task 6: Popovers, menus, diálogos, toasts e Ctrl+K — entrada e saída

**Files:**
- Modify: `src/editor/ui/overlay.ts`, `src/editor/ui/Popover.tsx`, `src/editor/ui/Modal.tsx`, `src/editor/ui/Toast.tsx`, `src/editor/ui/Tooltip.tsx`, `src/editor/CommandPalette.tsx`, `src/editor/styles.css`
- Test: `tests/e2e/studio-skin.spec.ts`

**Interfaces:**
- Consumes: `durMs`, `reducedMotion` (Task 1).
- Produces: `leaveGhost(el: HTMLElement | null, ms: number): void` em `overlay.ts` — com `el` nulo, `ms <= 0` ou reduced motion não faz nada; senão clona `el` (fundo), tira de todo o clone `id`, `data-testid`, `role`, `aria-*`, `tabindex`, põe `aria-hidden="true"`, `inert`, classe `ui-ghost` e `data-state="closing"`, anexa ao `overlayRoot()` e remove após `ms`. `toastBottom(): number` em `Toast.tsx` (= `innerHeight − topo de .timeline + 12`; sem `.timeline`, 20).

- [ ] **Step 1: Write the failing tests** (e2e)
```ts
test('menu: abre em 140 ms e fecha em 90 ms sem deixar nada clicável', …);
// project-menu → [role=menu] data-state 'open', animationDuration '0.14s'; Escape → getByRole('menu') count 0 na hora;
// #overlay-root .ui-ghost count 1, com inert e sem [data-testid]/[role] dentro; poll → 0 em ≤ 400 ms
test('reduced motion: fechar não cria fantasma', …);
test('toast centrado embaixo, acima da linha do tempo', …);
// sem seleção, tecla do ask-agent → toast: |centroX − 800| ≤ 1; base ≤ topo de .timeline − 8; animationDuration '0.16s'
test('diálogo: raio 20, padding 16, fundo sem blur', …);
// shortcuts-button → .modal border-radius '20px', padding '16px'; .modal-backdrop backdrop-filter 'none', animação 0.15s
test('Ctrl+K a 12 vh do topo, itens em cascata de 40 ms', …);
// Control+k → command-palette topo ≈ 114 (±1); palette-item nth(1) animationDelay '0.04s'
```

- [ ] **Step 2: Run to verify it fails** — `npx playwright test tests/e2e/studio-skin.spec.ts -g "menu|fantasma|toast|diálogo|Ctrl\\+K"`. FAIL.

- [ ] **Step 3: Implement**
- `Popover` (e o `Menu`, que o usa): `data-state="open"`; cleanup de `useLayoutEffect` chama `leaveGhost(ref.current, durMs('close'))`. `Modal` e `CommandPalette`: o mesmo com o `.modal-backdrop` e `durMs('dialog-out')`. `Toast`: `NoticeView` faz o mesmo com `durMs('toast')`. `Tooltip`: só entrada.
- CSS: `@keyframes pop-in { from { opacity: 0; transform: translateY(2px) scale(.98) } }` em `--dur-pop` ease-out; `.ui-ghost[data-state="closing"]` (popover/menu) com `pop-out` em `--dur-close` `--ease-in`; diálogo `dlg-in` (`opacity` + `scale(.96→1)`, `--dur-dialog` `--ease-expo`), `dlg-out` em `--dur-dialog-out` ease-in, fundo `opacity` 150 ms; toast `translateY(8px)` entra/sai em `--dur-toast` (ease-out / ease-in). Substitui `ui-open`. `.ui-ghost { pointer-events: none }`.
- Raios e superfícies (spec §3): menus e popovers `--r-pop` com `--shadow-pop`; popovers de conteúdo (`.gap-pop`, `.req-panel`) raio 14; tooltip raio `--r-pop`, `padding: 8px 10px`, 12 px, entra em `--dur-tip` (`opacity`, `translateY(2px)`, `scale(.98)`), atrasos 400/0 como hoje; `.modal` raio `--r-panel`, padding 16; `.modal-backdrop` `background: color-mix(in oklab, var(--over-dark) 30%, transparent)`, `backdrop-filter: none`.
- `.ui-toasts`: `left: 50%; right: auto; transform: translateX(-50%)`; `bottom` = `toastBottom()` em px, recalculado por `ResizeObserver` da `.timeline` e no `resize`.
- Paleta: `top: 12vh`; `.palette-item` com `style={{ '--i': Math.min(index, 8) }}` e `animation: rise-in var(--dur-rise) var(--ease-expo) both; animation-delay: calc(var(--i) * var(--stagger))`; `--i: 0` declarado na regra (o teste de tokens exige var definida).

- [ ] **Step 4: Run to verify it passes** — comando do Step 2 + `npx playwright test tests/e2e/ui-kit.spec.ts tests/e2e/studio-dialogs.spec.ts tests/e2e/studio-palette.spec.ts tests/e2e/studio-shortcuts.spec.ts tests/e2e/studio-brand-kit.spec.ts tests/e2e/new-project.spec.ts`: PASS.
- [ ] **Step 5: Commit** — `git commit -m "v1.5 D6: entrada e saída de popovers, diálogos, toasts e Ctrl+K"`

---

### Task 7: Micro-movimento — hover, seleção, faixa, clipe, player e agente

**Files:**
- Modify: `src/editor/styles.css`, `src/editor/agent.css`, `src/editor/ui/Button.tsx`, `src/editor/FloatingStrip.tsx`, `src/editor/ClipHoverBar.tsx`, `src/editor/AgentCursor.tsx`, `src/editor/AgentRounds.tsx`, `src/editor/StageCrumb.tsx`, `src/editor/PlaybackBar.tsx`
- Test: `tests/unit/studio-skin.test.ts`, `tests/e2e/studio-skin.spec.ts`

**Interfaces:**
- Consumes: tokens (Task 1), `.pbar`/`PlayerScrub`/`StageCrumb` (Task 3), `.layer-bar` nova (Task 5).
- Produces: `AgentCursor` mantém o último alvo por `durMs('leave')` com a classe `leaving` depois do `end` (some com `opacity`), em vez de desmontar na hora; `FloatingStrip` põe `style={{ '--i': index }}` nos grupos de controles.

- [ ] **Step 1: Write the failing tests**

Unit — tabela de regras de movimento lida do CSS (todo `src/editor/**/*.css` concatenado; o teste acha a regra pelo seletor e confere que o corpo contém o trecho):
```ts
const MOTION: [selector: string, mustContain: string][] = [
  ['button', 'var(--dur-hover)'], ['button:active', 'scale(.96)'], ['.sel-box', 'opacity var(--dur-open) var(--ease-out)'],
  ['.strip', 'rise-in var(--dur-bar) var(--ease-expo)'], ['.strip > *', 'calc(var(--i) * var(--stagger))'],
  ['.layer-bar::after', 'opacity var(--dur-clip)'], ['.layer-bar .edge', 'opacity var(--dur-open)'],
  ['.clip-hoverbar', 'var(--dur-bar) var(--ease-expo)'], ['.tl-gap .plus', 'scale(.6)'], ['.seam-badge:hover', 'scale(1.12)'],
  ['.scrub-track', 'transform var(--dur-hover)'], ['.crumb', 'crumb-in 180ms var(--ease-drawer)'],
  ['.agent-cursor', 'transform var(--dur-glide) var(--ease-out)'], ['.agent-cursor.leaving', 'opacity var(--dur-leave)'],
  ['.pin.doing::after', 'ping 1.4s cubic-bezier(0, 0, .2, 1) infinite'], ['.phase.active .phase-label', 'shine 1.8s linear infinite'],
  ['.chg.enter', 'rise-in var(--dur-rise) var(--ease-expo)'], ['.layer-bar.arriving', 'march 1.5s linear'],
];
for (const [sel, text] of MOTION) expect(ruleBody(sel), sel).toContain(text);
```
`ruleBody(sel)` devolve o corpo da primeira regra cujo seletor (separado por vírgula) é exatamente `sel`; `hits(re)` (Task 2) devolve `arquivo:linha` de cada casamento em `src/editor/**/*.tsx`; `reducedBlocksDisable(name)` (Task 8) diz se algum bloco `prefers-reduced-motion: reduce` zera a animação de toda regra que usa `name`.
(Os seletores de A — `.pin.doing`, `.phase.active .phase-label`, `.chg.enter` — se chamam como estiverem no código depois da junção; ajuste a tabela ao nome real, nunca o contrário.)

e2e:
```ts
test('apertar um botão encolhe para .96', …);          // mouse.down em undo → transform 'matrix(0.96, 0, 0, 0.96, 0, 0)'
test('faixa flutuante sobe em cascata', …);              // selecionar texto → floating-strip animationName 'rise-in', 0.2s; 2º grupo delay '0.04s'
test('barra do clipe aparece no hover em 200 ms', …);     // fora: .clip-hoverbar opacity '0'; hover em layer-bar-<id> → poll '1'
test('trilho do player cresce 1,5× no hover', …);         // hover player-scrub → .scrub-track transform 'matrix(1, 0, 0, 1.5, 0, 0)'
```

- [ ] **Step 2: Run to verify it fails** — `npx vitest run tests/unit/studio-skin.test.ts`; `npx playwright test tests/e2e/studio-skin.spec.ts -g "apertar|faixa|barra do clipe|trilho"`. FAIL.

- [ ] **Step 3: Implement** (valores do spec §4, um por linha da tabela)
- Botões/linhas: `transition: background-color var(--dur-hover) ease-out, color var(--dur-hover) ease-out, transform var(--dur-press) ease-out`; `:active:not(:disabled) { transform: scale(.96) }`; `IconButton` 28 px raio `--r-ctl`; `Button pill`.
- `.sel-box` entra com `opacity` em `--dur-open` `--ease-out`.
- Faixa: `rise-in` (`opacity`, `translateY(4px → 0)`) `--dur-bar` `--ease-expo`, grupos com `--i` × `--stagger`; saída via `leaveGhost(el, durMs('close'))` (90 ms, `--ease-in`).
- Clipe: lavagem `::after` `opacity 0 → .06` em `--dur-clip`; alças `opacity` em `--dur-open`; `.clip-hoverbar` deixa o `display: none` do B: `opacity: 0; translateY(4px); pointer-events: none` → hover `opacity: 1; translateY(0); pointer-events: auto` (entra `--dur-bar` `--ease-expo`, sai `--dur-close`); a regra da lâmina que esconde fica com `display: none`.
- "+" do vão `scale(.6 → 1)` e selo da emenda `scale(1.12)` no hover, `--dur-hover` `--ease-out`.
- Player: `.scrub-track` `scaleY(1 → 1.5)` e bolinha `scale(0 → 1)` no hover em `--dur-hover`.
- Migalha: `crumb-in` 180 ms `--ease-drawer` (`opacity`, `translateY(-4px)`).
- Agente (`agent.css`): cursor `transform var(--dur-glide) var(--ease-out)`, `.leaving` `opacity` em `--dur-leave`; pino "fazendo" `ping` 1,4 s; fase ativa `shine` 1,8 s; linha nova do feed `rise-in` com cascata; prévia da mudança abre 200 ms depois do hover parado, entra em `--dur-pop`; clipe "chegando": `arriving-glow` dá lugar a listras `march` 1,5 s + anel `--accent`, uma vez.
- Todo loop (`ping`, `shine`, `march`, `pulse`, `arriving-glow`) ganha `animation: none` no bloco de reduced motion.

- [ ] **Step 4: Run to verify it passes** — comandos do Step 2 + `npx playwright test tests/e2e/agent-presence.spec.ts tests/e2e/agent-rounds.spec.ts tests/e2e/studio-strip.spec.ts tests/e2e/timeline-blade.spec.ts tests/e2e/timeline-requests.spec.ts`: PASS.
- [ ] **Step 5: Commit** — `git commit -m "v1.5 D7: micro-movimento (hover, faixa, clipe, player, agente)"`

---

### Task 8: Auditoria de reduced motion, QA visual contra o mock e verificação completa

**Files:**
- Create: `scripts/qa/pele-shots.ts`
- Test: `tests/e2e/studio-skin.spec.ts`, `tests/unit/studio-skin.test.ts`

**Interfaces:**
- Consumes: tudo das Tasks 1–7.
- Produces: `npx motionlabs run scripts/qa/pele-shots.ts <saída> [porta]` (TypeScript, para usar o SDK; mesmo padrão de `scripts/regress.ts`) — com o Studio já rodando em `http://127.0.0.1:<porta>` (padrão 5194), abre o mock por `file://` e o Studio em 1600×950 (tema escuro: `?tema=escuro` no mock, `emulateMedia({ colorScheme: 'dark' })` no Studio) e grava pares `pele-<estado>-<tema>-mock.png` / `-studio.png` para `estado ∈ editor|recolhido|palette|keys` e `tema ∈ claro|escuro`. No Studio: projeto de exemplo carregado por `__editor.getState().loadProject` (feito com o SDK: vertical 1080×1920, um texto animado, uma imagem de `tests/fixtures/test-image.png`, uma trilha de áudio de `tests/fixtures`, uma camada selecionada); `recolhido` = Ctrl+\\, `palette` = Ctrl+K, `keys` = `shortcuts-button`.

- [ ] **Step 1: Write the failing tests**

Unit:
```ts
it('todo loop tem animation: none com reduced motion', () => {
  for (const name of ['pulse', 'ping', 'shine', 'march', 'arriving-glow']) expect(reducedBlocksDisable(name), name).toBe(true);
});
```
e2e:
```ts
test('reduced motion: nada se move', …);
// emulateMedia({ reducedMotion: 'reduce' }) antes do goto: todo --dur-* no :root computado = '0ms';
// .main transitionDuration '0s'; Control+Backslash → .left w 44 já no quadro seguinte;
// .ui-tabs .seg-pill transitionDuration '0s'; fechar project-menu → nenhum .ui-ghost; .pbar transitionDuration '0s'
```

- [ ] **Step 2: Run** — `npx vitest run tests/unit/studio-skin.test.ts`; `npx playwright test tests/e2e/studio-skin.spec.ts -g "reduced"`. Corrija o que falhar (FAIL aqui é achado da auditoria, não do teste).

- [ ] **Step 3: QA visual** — suba o Studio (`$env:PORT=5194; npx tsx server/index.ts`), rode `npx motionlabs run scripts/qa/pele-shots.ts <scratchpad>\pele 5194`, e **leia cada par de imagens** (Read). Para cada par, liste no relatório: proporção das colunas, alturas (cabeçalho, barras, linhas), raios e anéis, palco escuro, posição de doca/migalha/zoom/player, pílula, sombras. Conserte no CSS toda diferença de layout ou superfície e capture de novo; ficam só diferenças de conteúdo (textos, quadro do projeto) e as decididas (sem barra de janela de 40 px). Rode também o mock com `?estado=movimento` ao lado do Studio e confira à mão os 12 passos do §4 (colunas, pílula, seleção, clipe, player, popover, seção, zoom, agente, prévia, toast, Ctrl+K).

- [ ] **Step 4: Verificação completa**
Run: `npm run typecheck`; `npm test`; `npm run test:e2e`; `npx motionlabs run scripts/regress.ts check`
Expected: tudo verde; regressão "0 diferenças". Se um e2e fora da lista de mudanças das Global Constraints falhar, conserte a pele.

- [ ] **Step 5: Commit** — `git commit -m "v1.5 D8: auditoria de reduced motion e QA visual da pele"`

---

### Task 9: Documentação

**Files:**
- Modify: `docs/superpowers/specs/2026-12-02-v15-pele-design.md` (§7), `docs/guide/studio-agente.md`, `CHANGELOG.md`, `docs/HANDOFF-V1.5.md`

- [ ] **Step 1:** Spec §7: registrar o que a implementação decidiu — teto da linha do tempo `H − 286` (palco ≥ 200 px), recolher sozinho abaixo de 816 px, tooltip 400/0 ms mantido, player só some em tela cheia (2 s), qualidade da prévia continua `<select>`, tela cheia no `stage-card`, área segura continua no menu Vista, e o que a QA visual achou e ficou de fora.
- [ ] **Step 2:** `docs/guide/studio-agente.md`: um parágrafo curto "Layout do Studio" (colunas, Ctrl+\\ recolhe a esquerda, palco escuro com player por cima) — só o que um agente que guia a pessoa precisa citar. `docs/AGENT_GUIDE.md` não muda (o fluxo não mudou).
- [ ] **Step 3:** `CHANGELOG.md`: seção da 1.5 (não lançada) ganha "Pele nova do Studio" em 3–5 linhas. `docs/HANDOFF-V1.5.md`: Plano D feito, as decisões do Step 1 e o caminho das capturas da QA.
- [ ] **Step 4:** `npx vitest run tests/unit/docs-imports.test.ts tests/unit/guide.test.ts` — PASS.
- [ ] **Step 5: Commit** — `git commit -m "v1.5 D9: documentação da pele"`
