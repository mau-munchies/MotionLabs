# v1.5 · Plano C — Atalhos e superfícies

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** atalhos remapeáveis no teclado desenhado (com conflito e "Trocar"), paleta Ctrl+K, faixa flutuante no
elemento selecionado (com "Apontar para mover"), Brand Kit como tela do Studio e "Gravar movimento" que vira keyframes.

**Architecture:** toda lógica que decide algo é pura e testada (`shortcutEdit.ts`, `commandSearch.ts`,
`floatingStrip.ts`, `brandSamples.ts`, `src/model/gesture.ts`); os componentes são arquivos novos montados por ganchos de
1–3 linhas em `App.tsx`, `Preview.tsx`, `TopBar.tsx`, `PropertiesPanel.tsx` e `server/app.ts`. As superfícies abertas por
evento (paleta, Brand Kit) moram num único `SurfacesHost`. Nada disso entra no `project.json` nem no `renderFrame`.

**Tech Stack:** TypeScript, React 18, zustand, Express, vitest, Playwright. Nenhum pacote novo.

**Spec:** `docs/superpowers/specs/2026-12-02-v15-studio-pro-design.md` (§6.10, §6.6, §6.11, §6.12; §4, §7, §9).
Contrato entre planos: `v15-contract.md` (o controlador o entrega junto). Mock: `docs/mocks/studio-v15.html`
(★4 faixa, ★7 Ctrl+K, `?estado=keys`, `?estado=palette`).

## Global Constraints
- Depende do **Plano 0 — Base** já na branch: `Shortcut { id; label; group; keys: string[]; hint?; scope; locked?; whileTyping? }`,
  `comboFromEvent`, `formatCombo` ("Ctrl + Shift + D"), `ShortcutOverrides`, `loadShortcutOverrides`/`saveShortcutOverrides`
  (`localStorage ml.shortcuts`), `effectiveShortcuts(o?)`, `findConflicts(o, id, combo)`, `matchShortcut(e, {typing?, overrides?})`,
  `SHORTCUTS_CHANGED_EVENT`; ids de fábrica `palette` (Ctrl+K), `view-safe-area`, e as entradas "A" (perguntar) e "C" (pino);
  `RequestKind` com `'move'` (`points: [[deX,deY],[paraX,paraY]]` normalizados + `layerId` + `time`) aceito pelo servidor.
  **Antes da Task 1**, abra `src/editor/shortcuts.ts` e anote os ids que a Base deu a A e C (este plano os chama
  `ask-agent` e `annotate-pin`; se forem outros, use os da Base em todas as tarefas) e quais entradas são `locked`.
- `renderFrame` depende só de `(project, tempo)`: faixa, seta, paleta, contagem e gravação nunca entram no render nem no
  `project.json` (exceto as edições que o usuário faz de propósito: valores, keyframes, mídia, marca aplicada).
- Sem pacote npm novo: busca do Ctrl+K, teclado e RDP escritos à mão. Sem mudança no schema do projeto.
- Arquivos compartilhados (`App.tsx`, `Preview.tsx`, `store.ts`, `Timeline.tsx`, `server/*.ts`, `TopBar.tsx`,
  `agentRequests.ts`, `RequestsUI.tsx`, `PropertiesPanel.tsx`): só ganchos pequenos, listados em cada tarefa. `store.ts` e
  `Timeline.tsx` não são tocados.
- Preservar testids do §9: `shortcuts-button`, `shortcuts`, `[data-shortcut]` (um por entrada de `SHORTCUTS`, com o `kbd`
  formatado — `tests/e2e/new-project.spec.ts:65-66` continua passando), `preview-canvas`, `preview-overlay`, `.sel-box`,
  `handle-*`, testids de pedidos.
- Textos de interface em pt-BR, no tom atual. Repo em LF; edição por script só em Python com `encoding='utf-8', newline=''`.
- Windows: vitest pelo PowerShell (`npx vitest run <arquivo>`). e2e com porta própria deste worktree:
  `$env:E2E_PORT='5197'; npx playwright test <arquivo>` (usa 5197 e 5198).
- Commits locais na branch do worktree, mensagem `v1.5 C<n>: …`; nunca push, stash nem worktree novo.
- Antes de concluir o plano: `npm run typecheck`, `npm test`, `npm run test:e2e`.

## Review Focus
1. **Combinação proibida** — remapear para uma tecla do navegador (Ctrl+W, Ctrl+T, Ctrl+N…) ou para um atalho `locked`:
   recusa com motivo, nada é gravado. → testes `recusa combinação do navegador` e `recusa atalho fixo` na Task 1.
2. **`ml.shortcuts` velho ou quebrado** (id que não existe mais, valor que não é lista, igual ao padrão): ignorado, os
   padrões valem e "Restaurar padrão" limpa. → teste `normaliza sobras` na Task 1.
3. **Seleção encostada na borda** (topo do palco, zoom alto, camada maior que a área): a faixa vai para baixo ou é presa
   dentro da área, nunca some fora da tela. → testes de `stripPlacement` na Task 5 + e2e `perto do topo` na Task 5.
4. **Arquivo e id ruins no Brand Kit** (extensão `.exe`, id repetido ou inválido, `..` no nome, aplicar num modelo
   pronto): 400 com mensagem legível, nada gravado. → testes de API na Task 7 e de `storeBrandFile` na Task 7.
5. **Gravação interrompida** (Esc no meio, soltar antes da contagem, reprodução que chega ao fim ou dá a volta no loop):
   projeto igual ao de antes ou um único passo no Ctrl+Z, nunca meio passo. → e2e `Esc cancela` na Task 11 e teste
   `para quando o tempo volta` na Task 10.

---

### Task 1: Remapear atalhos — lógica pura e preferências ativas

**Files:**
- Create: `src/editor/shortcutEdit.ts`, `src/editor/shortcutPrefs.ts`
- Modify: `src/editor/App.tsx` (chamada de `matchShortcut` ~linha 114 + 2 `case`), `src/editor/Preview.tsx` (chamada de
  `matchShortcut` ~linha 683 + `view-safe-area`)
- Test: `tests/unit/shortcut-edit.test.ts`

**Interfaces:**
- Consumes (Base): `SHORTCUTS`, `effectiveShortcuts`, `findConflicts`, `formatCombo`, `loadShortcutOverrides`,
  `saveShortcutOverrides`, `SHORTCUTS_CHANGED_EVENT`, `type Shortcut`, `type ShortcutOverrides`.
- Produces (`shortcutEdit.ts`):
  - `RESERVED_COMBOS = ['Ctrl+W', 'Ctrl+T', 'Ctrl+N', 'Ctrl+Shift+T', 'Ctrl+Shift+N', 'Ctrl+Shift+W']`
  - `type AssignResult = { kind: 'ok'; overrides: ShortcutOverrides } | { kind: 'conflict'; conflicts: Shortcut[]; swapped: ShortcutOverrides } | { kind: 'refused'; reason: string }`
  - `normalizeOverrides(o: unknown): ShortcutOverrides` — descarta ids inexistentes, valores que não são `string[]` e
    entradas iguais ao padrão de fábrica.
  - `assignCombo(o: ShortcutOverrides, id: string, combo: string): AssignResult` — regras, nesta ordem: id inexistente,
    `locked` ou só gesto (sem `keys` de fábrica) → `refused` "Este atalho não pode ser trocado"; combo em
    `RESERVED_COMBOS` → `refused` "`<formatCombo>` é do navegador"; combo já é a única do id → `ok` sem mudança; algum
    conflito `locked` → `refused` "`<formatCombo>` é fixo: “<label>”"; sem conflito → `ok` com `{...o, [id]: [combo]}`;
    com conflito → `conflict`, e `swapped` dá ao id `[combo]` e a cada conflitante as combinações dele sem `combo` mais
    as combinações anteriores do id (sem repetir). Toda saída passa por `normalizeOverrides`.
  - `KEYBOARD_ROWS: string[][]` = `[['Q','W','E','R','T','Y','U','I','O','P','[',']'], ['A','S','D','F','G','H','J','K','L',"'"], ['Z','X','C','V','B','N','M',',','.']]` (só teclas canônicas; `;` fica fora).
  - `bareKeyMap(o: ShortcutOverrides): Map<string, Shortcut>` — tecla → atalho cuja combinação efetiva é a tecla sozinha.
- Produces (`shortcutPrefs.ts`): `activeOverrides(): ShortcutOverrides` (cache de `loadShortcutOverrides()` normalizado,
  relido em `SHORTCUTS_CHANGED_EVENT` e no evento `storage`), `setOverrides(o: ShortcutOverrides): void` (normaliza, salva,
  atualiza o cache, dispara `SHORTCUTS_CHANGED_EVENT`), `useShortcutOverrides(): ShortcutOverrides` (hook React).

- [ ] **Step 1: Escrever os testes que falham** (`tests/unit/shortcut-edit.test.ts`)

```ts
it('tecla livre: ok, e voltar ao padrão limpa a entrada', () => {
  expect(assignCombo({}, 'add-text', 'G')).toEqual({ kind: 'ok', overrides: { 'add-text': ['G'] } });
  expect(assignCombo({ 'add-text': ['G'] }, 'add-text', 'T')).toEqual({ kind: 'ok', overrides: {} });
});
it('conflito: R já é “Adicionar retângulo”; Trocar dá T ao retângulo e desfaz a troca de volta', () => {
  const r = assignCombo({}, 'add-text', 'R');
  expect(r.kind).toBe('conflict');
  if (r.kind !== 'conflict') return;
  expect(r.conflicts.map((s) => s.id)).toEqual(['add-rect']);
  expect(r.swapped).toEqual({ 'add-text': ['R'], 'add-rect': ['T'] });
  const back = assignCombo(r.swapped, 'add-text', 'T');
  expect(back.kind === 'conflict' && back.swapped).toEqual({});
});
it('recusa combinação do navegador', () => {
  const r = assignCombo({}, 'add-text', 'Ctrl+W');
  expect(r.kind).toBe('refused');
  expect(r.kind === 'refused' && r.reason).toContain('navegador');
});
it('recusa atalho fixo (como alvo e como conflito)', () => {
  const fixed = SHORTCUTS.find((s) => s.locked && s.keys.length)!; // pré-condição: a Base marca ao menos um
  expect(assignCombo({}, fixed.id, 'G').kind).toBe('refused');
  const r = assignCombo({}, 'add-text', fixed.keys[0]);
  expect(r.kind === 'refused' && r.reason).toContain('fixo');
});
it('normaliza sobras: id que não existe, valor quebrado, igual ao padrão', () => {
  expect(normalizeOverrides({ ghost: ['Q'], 'add-text': 'G', 'add-rect': ['R'] })).toEqual({});
  expect(normalizeOverrides(null)).toEqual({});
});
it('mapa do teclado segue a troca', () => {
  expect(bareKeyMap({}).get('T')?.id).toBe('add-text');
  const m = bareKeyMap({ 'add-text': ['G'] });
  expect(m.get('G')?.id).toBe('add-text');
  expect(m.get('T')).toBeUndefined();
});
it('os ids do bloco C têm tratamento', () => {
  const app = fs.readFileSync('src/editor/App.tsx', 'utf8');
  for (const id of ['palette', 'ask-agent', 'annotate-pin']) expect(app).toContain(`case '${id}':`);
  expect(fs.readFileSync('src/editor/Preview.tsx', 'utf8')).toContain("'view-safe-area'");
});
```

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/shortcut-edit.test.ts` → FAIL (módulo inexistente).

- [ ] **Step 3: Implementar `shortcutEdit.ts` e `shortcutPrefs.ts`** com as assinaturas acima (`shortcutPrefs` sem React
  além do hook; todo acesso a `localStorage` já está em try/catch na Base).

- [ ] **Step 4: Ganchos**
  - `App.tsx`: `matchShortcut(e, { typing: isTyping(e), overrides: activeOverrides() })`; `case 'palette':`
    `e.preventDefault(); window.dispatchEvent(new CustomEvent('motionlabs:palette'))` (a constante `PALETTE_EVENT` chega
    na Task 4 e substitui a string); `case 'ask-agent':` uma camada selecionada → `void askAboutLayer(id)`, senão
    `toast('Selecione uma camada para pedir ao agente', 'info')`; `case 'annotate-pin':` alterna
    `useRequests.getState().setMode(mode === 'pin' ? null : 'pin')`.
  - `Preview.tsx`: `matchShortcut(e, { overrides: activeOverrides() })` e, junto de `view-rulers`,
    `if (sc.id === 'view-safe-area') { e.preventDefault(); vp.toggle('safe'); return; }`.

- [ ] **Step 5: Rodar** — `npx vitest run tests/unit/shortcut-edit.test.ts tests/unit/editor-new-project.test.ts` → PASS;
  `npm run typecheck` → sem erros.

- [ ] **Step 6: Commit** — `git add src/editor/shortcutEdit.ts src/editor/shortcutPrefs.ts src/editor/App.tsx src/editor/Preview.tsx tests/unit/shortcut-edit.test.ts; git commit -m "v1.5 C1: remapear atalhos (lógica pura, preferências ativas, A/C/área segura)"`

---

### Task 2: Diálogo de atalhos com teclado desenhado, "Trocar" e "Restaurar padrão"

**Files:**
- Create: `src/editor/KeyboardMap.tsx`
- Modify (reescrita, arquivo deste bloco): `src/editor/ShortcutsDialog.tsx`; `src/editor/styles.css` (bloco `.kb`, `.key`,
  `.conflict` com os tokens da fase 1, conforme o mock)
- Test: `tests/e2e/studio-shortcuts.spec.ts`

**Interfaces:**
- Consumes: Task 1 (`assignCombo`, `bareKeyMap`, `KEYBOARD_ROWS`, `setOverrides`, `useShortcutOverrides`); Base
  (`effectiveShortcuts`, `formatCombo`, `comboFromEvent`, `SHORTCUT_GROUPS`).
- Produces: `ShortcutsDialog({ onClose })` e `SHORTCUTS_EVENT` com os mesmos nomes de hoje;
  `KeyboardMap({ overrides, selected, onSelect }: { overrides: ShortcutOverrides; selected: string | null; onSelect: (key: string) => void })`.
- Testids: `shortcuts-keyboard`; tecla `[data-key="<tecla>"]` com `data-assigned="<id>"` quando tem função; `key-assign`
  (select "Atribuir <tecla> a…" com os atalhos de teclado não `locked`); por linha da lista `[data-shortcut=<id>]` (mantido) com
  `kbd` = combinações efetivas formatadas unidas por `  ·  ` (ou o `hint` nos gestos) e botão `shortcut-edit-<id>` (não
  aparece em `locked`/gestos); `shortcut-capture` ("Pressione a combinação… Esc cancela"); `shortcut-conflict` (texto
  "**R** já é “Adicionar retângulo”. Usar **R** para “Adicionar texto” deixa “Adicionar retângulo” sem a tecla.");
  `shortcut-swap` ("Trocar"); `shortcut-conflict-cancel` ("Cancelar"); `shortcut-refused` (motivo); `shortcuts-reset`
  ("Restaurar padrão").

- [ ] **Step 1: Escrever o e2e que falha** — `tests/e2e/studio-shortcuts.spec.ts`, abre `/` e espera `preview-canvas`;
  helper `pwKey(combo) = combo.replace(/^Ctrl\+/, 'Control+')`; `layerCount()` lê `__editor.getState().project.scenes[0].layers.length`.

```ts
test('remapear e trocar: T vira G, R ↔ texto com "Trocar", vale depois de recarregar; Restaurar padrão volta', async ({ page }) => {
  // dialog → shortcut-edit-add-text → keyboard 'g' → [data-shortcut="add-text"] kbd = 'G'; Escape fecha
  // 'g' no body → +1 camada de texto; 't' → contagem igual
  // de novo: shortcut-edit-add-text → 'r' → shortcut-conflict contém 'Adicionar retângulo' → shortcut-swap
  // kbd: add-text 'R', add-rect 'G'; localStorage ml.shortcuts = {"add-text":["R"],"add-rect":["G"]}
  // reload → 'r' → camada de texto (type 'text')
  // shortcuts-reset → add-text kbd 'T', add-rect kbd 'R'; ml.shortcuts ausente ou '{}'
});
test('teclado desenhado: clicar numa tecla atribui; conflito também pede Trocar; Esc na captura não fecha o diálogo', async ({ page }) => {
  // [data-key="T"] tem data-assigned 'add-text'; clicar [data-key="G"] → key-assign = 'add-text' → [data-key="G"] data-assigned 'add-text'
  // clicar [data-key="E"] → key-assign = 'add-text' → shortcut-conflict visível (E = elipse) → shortcut-conflict-cancel → nada muda
  // shortcut-edit-add-rect → Escape → shortcut-capture some e o diálogo (shortcuts) continua visível
  // shortcut-edit-add-text → Control+w → shortcut-refused contém 'navegador'
});
test('bloco C: área segura e pino pela tecla, A pede sobre a camada selecionada', async ({ page }) => {
  // tecla de view-safe-area (effectiveShortcuts().find(...).keys[0]) → stage-safe visível; de novo → some
  // tecla de annotate-pin → annotate-pin com aria-pressed="true"
  // seleciona uma camada (via __editor), tecla de ask-agent → dialog-input visível
});
```

- [ ] **Step 2: Rodar e ver falhar** — `$env:E2E_PORT='5197'; npx playwright test tests/e2e/studio-shortcuts.spec.ts` → FAIL.

- [ ] **Step 3: Implementar.** Topo do diálogo: título "Atalhos", a frase do mock, `KeyboardMap` (4 linhas; a última com
  Ctrl, Alt, Shift desabilitadas e Espaço atribuível como `Space`), painel da tecla selecionada com `key-assign` e a faixa
  de conflito/recusa; abaixo, a lista por grupo com `[data-shortcut]` (o que o e2e atual conta). Captura: o listener de
  `keydown` é registrado **uma vez** num `useLayoutEffect` de um filho do `Modal` (efeitos de filho rodam antes do
  `useDismiss` do `Modal`, então ele vê o Esc primeiro) e só age com `capturing`: ignora tecla só de modificador; Esc
  cancela a captura (`stopImmediatePropagation`); o resto vira `comboFromEvent(e)` → `assignCombo`. `ok` → `setOverrides`;
  `conflict` → mostra a faixa, "Trocar" aplica `swapped`; `refused` → `shortcut-refused`. "Restaurar padrão" → `setOverrides({})`.

- [ ] **Step 4: Rodar** — o spec novo e `tests/e2e/new-project.spec.ts` (painel "?") → PASS.

- [ ] **Step 5: Commit** — `v1.5 C2: diálogo de atalhos com teclado desenhado, Trocar e Restaurar padrão`.

---

### Task 3: Busca do Ctrl+K (pura)

**Files:**
- Create: `src/editor/commandSearch.ts`
- Test: `tests/unit/command-search.test.ts`

**Interfaces:**
- Produces:
  - `type CommandGroup = 'Camadas' | 'Cenas' | 'Ações' | 'Projetos' | 'Vista'`; `GROUP_ORDER: CommandGroup[]` nessa ordem.
  - `interface Match { score: number; ranges: [number, number][] }` (intervalos `[início, fim)` no texto original).
  - `fuzzyMatch(query: string, text: string): Match | null`.
  - `interface Searchable { group: CommandGroup; label: string }`;
    `searchCommands<T extends Searchable>(items: T[], query: string, perGroup = 6): { group: CommandGroup; hits: { item: T; match: Match }[] }[]`
    — grupos na ordem de `GROUP_ORDER` (não pela nota), vazios omitidos; dentro do grupo nota decrescente, empate →
    rótulo mais curto → ordem de entrada; consulta vazia → os `perGroup` primeiros de cada grupo na ordem de entrada.
  - `bestIndex(groups: ReturnType<typeof searchCommands>): number` — índice, na lista achatada (ordem de exibição), do
    acerto de maior nota (empate → o primeiro); `-1` sem acertos. É o item destacado ao digitar: a ordem fixa dos grupos
    não pode fazer um acerto fraco de "Ações" ganhar o Enter de "Réguas".
  - `comboToKeyInit(combo: string): KeyboardEventInit` — `'Ctrl+Shift+D'` → `{ key: 'D', ctrlKey: true, shiftKey: true, altKey: false, metaKey: false, bubbles: true }`;
    letra sem Shift em minúscula; `'Space'` → `key: ' '`.
  - `relativeDay(modified: number, now: number): string` — dia de calendário local: `'hoje'`, `'ontem'`, `'há N dias'`.
- Algoritmo de `fuzzyMatch` (o que os testes não determinam sozinhos): dobra caractere a caractere
  (`c.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()[0] ?? c`, mantendo índice 1:1 com o original); consulta
  aparada e dobrada; vazia → `{ score: 0, ranges: [] }`. Se a consulta é substring em `idx`: `idx === 0` →
  `3000 - texto.length`; início de palavra (caractere anterior não é letra/dígito) → `2000 - idx`; senão `1000 - idx`.
  Senão, subsequência gulosa da esquerda para a direita; `score = 500 - (fimÚltimo - início - query.length) - início`;
  intervalos consecutivos fundidos; não achou → `null`.

- [ ] **Step 1: Escrever os testes que falham**

```ts
it('prefixo > início de palavra > meio > subsequência, sem acento e sem caixa', () => {
  expect(fuzzyMatch('leg', 'Legenda')).toEqual({ score: 2993, ranges: [[0, 3]] });
  expect(fuzzyMatch('leg', 'Adicionar legenda no playhead')).toEqual({ score: 1990, ranges: [[10, 13]] });
  expect(fuzzyMatch('regua', 'Réguas')).toEqual({ score: 2994, ranges: [[0, 5]] });
  expect(fuzzyMatch('adlg', 'Adicionar legenda')).toEqual({ score: 491, ranges: [[0, 2], [10, 11], [12, 13]] });
  expect(fuzzyMatch('xyz', 'Legenda')).toBeNull();
  expect(fuzzyMatch('  ', 'Legenda')).toEqual({ score: 0, ranges: [] });
});
it('ranking dentro do grupo e grupos na ordem fixa', () => {
  const items = [
    { group: 'Ações', label: 'Adicionar legenda no playhead' }, { group: 'Projetos', label: 'Lançamento com legendas' },
    { group: 'Camadas', label: 'Fundo' }, { group: 'Camadas', label: 'Legenda' }, { group: 'Ações', label: 'Selecionar' },
  ] as const;
  const r = searchCommands([...items], 'leg');
  expect(r.map((g) => g.group)).toEqual(['Camadas', 'Ações', 'Projetos']);
  expect(r[0].hits.map((h) => h.item.label)).toEqual(['Legenda']);
  expect(r[1].hits.map((h) => h.item.label)).toEqual(['Adicionar legenda no playhead']);
});
it('limita por grupo; consulta vazia mostra na ordem de entrada', () => {
  const many = Array.from({ length: 10 }, (_, i) => ({ group: 'Camadas' as const, label: `Legenda ${i}` }));
  expect(searchCommands(many, 'leg')[0].hits).toHaveLength(6);
  expect(searchCommands(many, '')[0].hits.map((h) => h.item.label)).toEqual(many.slice(0, 6).map((m) => m.label));
});
it('o destaque começa no melhor acerto, não no primeiro grupo', () => {
  const g = searchCommands([{ group: 'Ações', label: 'Remover grupo da área' }, { group: 'Vista', label: 'Réguas' }], 'regua');
  expect(g[0].hits[0].match.score).toBe(489); // subsequência r-e-g-u-a
  expect(bestIndex(g)).toBe(1);
});
it('combo vira evento de teclado; datas relativas', () => {
  expect(comboToKeyInit('Ctrl+Shift+D')).toEqual({ key: 'D', ctrlKey: true, shiftKey: true, altKey: false, metaKey: false, bubbles: true });
  expect(comboToKeyInit('T').key).toBe('t');
  expect(comboToKeyInit('Space').key).toBe(' ');
  const now = new Date(2026, 11, 2, 10).getTime();
  expect(relativeDay(new Date(2026, 11, 2, 1).getTime(), now)).toBe('hoje');
  expect(relativeDay(new Date(2026, 11, 1, 23).getTime(), now)).toBe('ontem');
  expect(relativeDay(new Date(2026, 10, 28, 12).getTime(), now)).toBe('há 4 dias');
});
```

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/command-search.test.ts` → FAIL.
- [ ] **Step 3: Implementar `commandSearch.ts`** (módulo puro, sem React nem stores).
- [ ] **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** — `v1.5 C3: busca do Ctrl+K escrita à mão`.

---

### Task 4: Paleta Ctrl+K

**Files:**
- Create: `src/editor/commands.ts`, `src/editor/CommandPalette.tsx`, `src/editor/SurfacesHost.tsx`
- Modify: `src/editor/App.tsx` (montar `<SurfacesHost />` + trocar a string pelo `PALETTE_EVENT`),
  `src/editor/TopBar.tsx` (botão "Buscar ação, camada, projeto… Ctrl K"), `src/editor/styles.css` (`.palette` do mock)
- Test: `tests/e2e/studio-palette.spec.ts`

**Interfaces:**
- Consumes: Task 3 (`searchCommands`, `comboToKeyInit`, `relativeDay`, `CommandGroup`); Task 1 (`activeOverrides`);
  `actions.ts` (`addLayer`, `importFiles`, `pickFiles`, `ASSET_ACCEPT`, `rippleDeleteSelection`, `closeGapAtPlayhead`,
  `openProjectDir`), `askAboutLayer`, `api.listProjects`, `useViewport().toggle`.
- Produces:
  - `interface Command extends Searchable { id: string; detail?: string; keys?: string; run: () => void | Promise<void> }`
  - `buildCommands(projects: { name: string; dir: string; modified: number }[], now: number): Command[]` (lê os stores):
    **Camadas** = cada camada de cada cena de `project` (detalhe `"<cena> · 6,6 s"`, início absoluto com vírgula, 1 casa;
    `run`: pausa, leva a agulha ao início da camada se ela não está ativa agora, seleciona); **Cenas** (detalhe = início;
    `run`: agulha no início); **Ações** = atalhos efetivos com combinação, exceto grupo `Vista` e o próprio `palette`
    (`keys` = `formatCombo`; `run` = `runShortcut(id)`), mais: Adicionar null / câmera / cursor, Importar arquivos…,
    Excluir e fechar o vão, Fechar o vão no cursor e, com uma camada selecionada, `Pedir ao agente sobre “<nome>”`;
    **Projetos** (detalhe `relativeDay`; `run`: se `dirty`, `dialog.confirm` "Descartar alterações?" → `openProjectDir`);
    **Vista** = Réguas, Grade, Área segura, Ímã, Guias (detalhe "ligado"/"desligado"; `keys` dos atalhos `view-*` quando
    houver; `run`: `toggle('rulers'|'grid'|'safe'|'snap'|'guidesVisible')`).
  - `runShortcut(id: string): void` — combinação efetiva → `document.body.dispatchEvent(new KeyboardEvent('keydown', comboToKeyInit(combo)))`
    num `setTimeout(0)` depois de fechar a paleta (o `App` ignora teclas com diálogo aberto).
  - `PALETTE_EVENT = 'motionlabs:palette'`; `CommandPalette({ onClose })` — portal próprio com `useDismiss` + `useFocusTrap`
    (entra em `overlays`, então o `App` não dispara atalhos por baixo), `role="dialog"` `aria-label="Paleta de comandos"`.
  - `SurfacesHost()` — escuta `PALETTE_EVENT` (e na Task 9 `BRAND_KIT_EVENT`) e renderiza a superfície aberta.
- Testids: `command-palette`, `palette-input`, `palette-group` (`data-group`), `palette-item` (`role="option"`,
  `aria-selected`, `data-command=<id>`), `palette-button` (topo). A cada digitação o destaque vai para `bestIndex`;
  ↑/↓ movem o destaque na lista achatada, Enter roda o destacado e fecha, Esc fecha e devolve o foco. `/api/projects` é lido ao abrir; falha → grupo vazio, sem toast.
  Destaque com `<mark>` nos `ranges`.

- [ ] **Step 1: Escrever o e2e que falha** — projeto 640×360 salvo por `save-as` como `paleta-e2e`, cenas "Abertura"
  (0–2 s, camada `Fundo`) e "Produto" (2–4 s, texto `Legenda` id `legenda`, `start` 0.6), aberto com `loadProject(p, dir, dir)`.

```ts
test('Ctrl+K: camada, ação, vista e projeto pela busca', async ({ page, request }) => {
  // Control+k → command-palette visível, palette-input focado
  // 'leg' → primeiro palette-item aria-selected=true, texto contém 'Legenda' e 'Produto · 2,6 s'; Enter
  //   → command-palette some; selectedLayerIds = ['legenda']; time ≈ 2.6
  // Control+k, 'dupl' → item 'Duplicar camada' com 'Ctrl + D'; Enter → camadas da cena 'Produto' = 2
  // Control+k, 'regua' → 'Réguas'; Enter → ruler-top alterna visibilidade
  // Control+k, 'paleta-e2e' → palette-group[data-group="Projetos"] com o item; Enter → savedDir === dir
  // Control+k, ArrowDown muda aria-selected para o 2º item; Escape fecha
});
test('botão do topo abre a paleta', async ({ page }) => { /* palette-button → command-palette visível */ });
```

- [ ] **Step 2: Rodar e ver falhar** — `$env:E2E_PORT='5197'; npx playwright test tests/e2e/studio-palette.spec.ts` → FAIL.
- [ ] **Step 3: Implementar** `commands.ts`, `CommandPalette.tsx`, `SurfacesHost.tsx` e os ganchos.
- [ ] **Step 4: Rodar** o spec novo + `tests/e2e/studio-header.spec.ts` (topo) → PASS; `npm run typecheck`.
- [ ] **Step 5: Commit** — `v1.5 C4: paleta Ctrl+K (camadas, cenas, ações, projetos, vista)`.

---

### Task 5: Faixa flutuante

**Files:**
- Create: `src/editor/floatingStrip.ts`, `src/editor/FloatingStrip.tsx`, `src/editor/fontFamilies.ts`
- Modify: `src/editor/Preview.tsx` (montar a faixa ao lado de `<ZoomMenu />`), `src/editor/PropertiesPanel.tsx`
  (`families` passa a vir de `fontFamilies(project)`; o Inspector não muda de comportamento), `src/editor/styles.css` (`.strip` do mock)
- Test: `tests/unit/floating-strip.test.ts`, `tests/e2e/studio-strip.spec.ts`

**Interfaces:**
- Produces (`floatingStrip.ts`, puro):
  - `type StripField = 'font' | 'size' | 'weight' | 'color' | 'opacity' | 'fill' | 'media'`
  - `stripFields(layer: Layer): StripField[]` — `text` → `['font','size','weight','color','opacity']`; `shape` →
    `['fill','opacity']`; `image`/`video` → `['opacity','media']`; outros → `[]` (só as ações).
  - `STRIP_GAP = 8`, `STRIP_MARGIN = 8`;
    `stripPlacement(b: Rect, strip: { w: number; h: number }, area: { w: number; h: number }): { x: number; y: number; below: boolean }`
    — acima: `y = b.y - h - GAP`; se `y < MARGIN`, abaixo: `y = b.y + b.h + GAP`, e se passar de `area.h - h - MARGIN`,
    preso nesse limite; `x` centrado em `b`, preso em `[MARGIN, area.w - w - MARGIN]`.
- Produces (`fontFamilies.ts`): `fontFamilies(project: Project): string[]` — fontes do motor, `SYSTEM_FONTS` (movido do
  PropertiesPanel) e as importadas, sem repetir.
- Produces (`FloatingStrip.tsx`): `FloatingStrip({ view, target }: { view: View; target: { layer: Layer; localT: number; corners: [number, number][] } | null })`.
  Preview passa `target` só com `single` (uma camada selecionada e ativa), não travada, sem `textEdit` e com a ferramenta
  de seleção; cantos em px do projeto (`markerCorners`). A faixa ainda some com `useEditor.gesture !== null` (arraste),
  `playing`, `pathEdit` ou `useRequests.mode`. Posição: `boundsOf(corners.map(p => worldToScreen(view, p)))` +
  `stripPlacement` com o tamanho medido da faixa e da área `.preview`.
  Edição pelo caminho do Inspector: `commit(onLayer(id, l => setAnimatedValue(l, prop, v, localT, fps)), \`${id}:${prop}\`)`
  com `prop` = `props.fontSize`, `props.fontWeight`, `color`, `opacity`; fonte = `l.props.fontFamily = v` (chave `${id}:font`).
  Os `NumberField` da faixa **não** passam `onBegin/onEnd` (um gesto esconderia a própria faixa). Opacidade em % (0–100).
  "Pedir ao agente…" = `askAboutLayer(id)`. "Trocar mídia" = `replaceLayerMedia(layerId: string, file: File): Promise<boolean>`
  (exportada do `FloatingStrip.tsx`): `importFiles([file], { addLayers: false })`; tipo diferente do da camada → toast e
  `false`; senão um `commit` troca `props.assetId` e mantém a largura (altura pela proporção do asset novo).
- Testids: `floating-strip` (`role="toolbar"`, `aria-label="Edição rápida"`, `data-below`), `strip-font`, `strip-size`,
  `strip-weight`, `strip-color`, `strip-opacity`, `strip-fill`, `strip-media` (+ `strip-media-input`), `strip-move`,
  `strip-ask`.

- [ ] **Step 1: Testes unitários que falham** (`tests/unit/floating-strip.test.ts`)

```ts
const area = { w: 1000, h: 700 }, strip = { w: 300, h: 36 };
it('acima e centrada', () => expect(stripPlacement({ x: 100, y: 200, w: 200, h: 100 }, strip, area)).toEqual({ x: 50, y: 156, below: false }));
it('sem espaço em cima vai para baixo', () => expect(stripPlacement({ x: 100, y: 30, w: 200, h: 100 }, strip, area)).toEqual({ x: 50, y: 138, below: true }));
it('presa nas bordas', () => {
  expect(stripPlacement({ x: -100, y: 200, w: 200, h: 100 }, strip, area).x).toBe(8);
  expect(stripPlacement({ x: 900, y: 200, w: 200, h: 100 }, strip, area).x).toBe(692);
  expect(stripPlacement({ x: 0, y: -50, w: 1000, h: 900 }, strip, area)).toEqual({ x: 350, y: 656, below: true });
});
it('campos por tipo', () => {
  expect(stripFields({ type: 'text' } as Layer)).toEqual(['font', 'size', 'weight', 'color', 'opacity']);
  expect(stripFields({ type: 'shape' } as Layer)).toEqual(['fill', 'opacity']);
  expect(stripFields({ type: 'video' } as Layer)).toEqual(['opacity', 'media']);
  expect(stripFields({ type: 'null' } as Layer)).toEqual([]);
});
```

- [ ] **Step 2: e2e que falha** (`tests/e2e/studio-strip.spec.ts`) — projeto 640×360 salvo: texto `title` "Título"
  (x 320, y 120, `fontSize` 48), retângulo `box` "Caixa" (x 320, y 240, 120×80, `opacity` com keyframes 0 s → 0 e 2 s → 1),
  imagem `img` sobre um asset enviado por `/api/assets` (`tests/fixtures/test-image.png`); agulha em 1 s.

```ts
test('faixa flutuante: acima da seleção, edita pelo caminho do Inspector, some no arraste e na seleção múltipla', async ({ page, request }) => {
  // seleciona title → floating-strip visível; bottom da faixa ≤ top do .sel-box
  // strip-size: preencher 72 + Enter → props.fontSize = 72; Control+z → 48 (um passo)
  // seleciona box → strip-font ausente, strip-fill presente; strip-opacity 50 + Enter
  //   → keyframes.opacity tem 3 itens e um em time 1 com value 0.5; prop-opacity do Inspector mostra 0.5
  // mouse.down no centro da caixa, mouse.move 5 passos → floating-strip com count 0; mouse.up → visível
  // __editor.selectLayers(['box', 'title']) → floating-strip count 0
});
test('imagem: opacidade e trocar mídia', async ({ page, request }) => {
  // seleciona img → strip-opacity e strip-media, sem strip-font
  // setInputFiles(strip-media-input, cópia de test-image.png com 16 bytes a mais depois do IEND — outro hash, PNG válido)
  // → props.assetId mudou; project.assets.length = 2
});
test('perto do topo a faixa vai para baixo', async ({ page, request }) => {
  // title em y 12 → floating-strip data-below="true" e top da faixa ≥ bottom do .sel-box
});
```

- [ ] **Step 3: Rodar e ver falhar** (unit e e2e).
- [ ] **Step 4: Implementar** `floatingStrip.ts`, `fontFamilies.ts`, `FloatingStrip.tsx` e o gancho no Preview.
- [ ] **Step 5: Rodar** os dois arquivos novos + `tests/e2e/studio-inspector.spec.ts` + `tests/e2e/stage-interactions.spec.ts` → PASS.
- [ ] **Step 6: Commit** — `v1.5 C5: faixa flutuante no elemento selecionado`.

---

### Task 6: "Apontar para mover" → rascunho de pedido `move`

**Files:**
- Modify: `src/editor/agentRequests.ts` (`addDraft` ganha `initial?: string` repassado a `askText` → `initialValue`;
  nova `askToMove`), `src/editor/FloatingStrip.tsx` (seta), `src/editor/floatingStrip.ts` (`moveTarget`),
  `src/editor/RequestsUI.tsx` (`AnnotationLayer`: 1 ramo para `kind === 'move'`)
- Test: `tests/unit/floating-strip.test.ts`, `tests/e2e/studio-strip.spec.ts`

**Interfaces:**
- Produces:
  - `moveTarget(from: [number, number], to: [number, number], size: { w: number; h: number }): { from: [number, number]; to: [number, number] }`
    — px do projeto → 0–1, presos em `[0, 1]`, 4 casas.
  - `askToMove(layerId: string, from: [number, number], to: [number, number]): Promise<boolean>` — `addDraft('move', { layerId, layerName, points: [from, to] }, 'Pedir para mover', 'Para onde e como mover?', \`Mover “${nome}” para cá\`)`.
- Gesto: `pointerdown` em `strip-move` captura o ponteiro; seta SVG (`move-arrow`) do centro da caixa da camada até o
  ponteiro, desenhada sobre a área `.preview`; `pointerup` a ≥ 8 px do início → `askToMove` com o centro da caixa e
  `screenToWorld(view, ponto)`; < 8 px → toast "Arraste do botão até onde a camada deve ir"; Esc cancela.
- `AnnotationLayer`: rascunho/pedido `move` desenha linha de `points[0]` a `points[1]` com ponta de seta (classe `a-move`),
  mesma janela de tempo das outras anotações.

- [ ] **Step 1: Testes que falham**

```ts
it('move: normaliza e prende no quadro', () => {
  expect(moveTarget([320, 180], [512, 108], { w: 640, h: 360 })).toEqual({ from: [0.5, 0.5], to: [0.8, 0.3] });
  expect(moveTarget([320, 180], [700, -20], { w: 640, h: 360 }).to).toEqual([1, 0]);
});
```

```ts
test('apontar para mover vira pedido move que o agente lê', async ({ page, request }) => {
  // seleciona box (centro 320,240 num quadro 640×360); arrasta de strip-move até 80% × 30% do preview-canvas
  // move-arrow visível durante o arraste; dialog-input tem 'Mover “Caixa” para cá' → dialog-ok
  // requests-count = 1; annotation com a seta (a-move) visível
  // requests-button → requests-send → .motionlabs/requests.json: kind 'move', layerId 'box', time 1,
  //   points[0] ≈ [0.5, 0.667] e points[1] ≈ [0.8, 0.3] (±0.02)
});
```

- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** os specs da faixa e
  `tests/e2e/agent-requests.spec.ts` → PASS.
- [ ] **Step 5: Commit** — `v1.5 C6: apontar para mover cria rascunho de pedido move`.

---

### Task 7: Brand Kit no servidor

**Files:**
- Create: `server/brands.ts`
- Modify: `src/node/brand.ts` (nova `storeBrandFile`), `server/files.ts` (`export const UPLOAD_LIMIT = '1gb'`),
  `server/app.ts` (o `raw` usa `UPLOAD_LIMIT`; `registerBrandRoutes(app)` ao lado de `registerRequestRoutes`)
- Test: `tests/unit/brand-files.test.ts`, `tests/e2e/studio-brand-kit.spec.ts` (parte de API)

**Interfaces:**
- Produces (`src/node/brand.ts`): `BRAND_FILE_EXT = /\.(png|jpe?g|webp|svg|ttf|otf|woff2?)$/i`;
  `storeBrandFile(id: string, name: string, data: Buffer, root?: string): string` — o kit tem de existir (`readBrand`);
  extensão fora da lista → `ProjectError` "Formato não suportado no kit: <nome> (imagens PNG/JPG/WebP/SVG e fontes TTF/OTF/WOFF/WOFF2)";
  nome limpo (`path.basename`, só `[\w.\- ]`, espaços → `-`); mesmo nome com conteúdo igual → reaproveita; diferente →
  sufixo `-2`, `-3`…; devolve o nome relativo ao kit.
- Produces (`server/brands.ts`): `registerBrandRoutes(app: Express): void`; erros `ProjectError` → `HttpError(400, msg)`.
  - `GET /api/brands` → `{ root, brands }` (`brandsRoot()`, `listBrands()`)
  - `GET /api/brands/:id` → `{ brand }`
  - `POST /api/brands {brand}` → `createBrand(brand)` → `{ brand }` (id repetido → 400)
  - `PUT /api/brands/:id {brand}` → `brand.id` tem de ser `:id` (senão 400); grava o kit inteiro com
    `createBrand(brand, { overwrite: true, from: brandDir(id) })` (o formulário manda tudo; papéis apagados somem) → `{ brand }`
  - `POST /api/brands/:id/files?name=` (corpo binário, `express.raw({ type: '*/*', limit: UPLOAD_LIMIT })`) → `{ name }`
  - `GET /api/brands/:id/files/:name` → `res.sendFile(resolveInside(brandDir(id), name))`; inexistente → 404
  - `POST /api/brands/:id/apply {dir}` → pasta precisa de `project.json` (400 "Salve o projeto antes"); modelo pronto
    (`isReadOnlyTemplate`) → 400 com a frase de hoje do import; `applyBrand(dir, id)`, depois `markOwnWrite(dir)` →
    `{ project: readProject(dir) }`

- [ ] **Step 1: Testes que falham** — unit com raiz temporária (`fs.mkdtempSync`) e `createBrand({ id: 'kit-t', name: 'T' }, { root })`:

```ts
it('guarda, reaproveita igual, numera diferente, recusa extensão', () => {
  expect(storeBrandFile('kit-t', 'logo claro.png', Buffer.from('a'), root)).toBe('logo-claro.png');
  expect(storeBrandFile('kit-t', 'logo claro.png', Buffer.from('a'), root)).toBe('logo-claro.png');
  expect(storeBrandFile('kit-t', 'logo claro.png', Buffer.from('b'), root)).toBe('logo-claro-2.png');
  expect(() => storeBrandFile('kit-t', 'x.exe', Buffer.from('a'), root)).toThrow(/Formato não suportado/);
  expect(() => storeBrandFile('nao-existe', 'a.png', Buffer.from('a'), root)).toThrow(/marca inexistente/);
});
```

  e2e (só `request`; limpa `<E2E_PROJECTS_DIR>/_brands/kit-api` antes — `E2E_PROJECTS_DIR` vem de `playwright.config.ts`):

```ts
test('API do Brand Kit: criar, ler, salvar inteiro, enviar arquivo, aplicar e recusas', async ({ request }) => {
  // POST {brand:{id:'kit-api',name:'Kit API'}} → 200; de novo → 400 com 'já existe'; id 'Kit API' → 400 'id de marca inválido'
  // GET /api/brands → brands contém 'kit-api'
  // POST files?name=logo.png (test-image.png) → {name:'logo.png'}; ?name=x.exe → 400; GET files/logo.png → 200 image/png
  // GET files/..%2Fbrand.json → 400
  // PUT {brand:{...,palette:{signature:'#FF3366'},files:{logo:'logo.png'}}} → brand.json tem os dois; PUT sem palette → palette some
  // PUT com brand.id diferente → 400
  // projeto salvo 'marca-api' → apply {dir} → project.brand.id 'kit-api', settings.brand 'kit-api', asset do logo em assets/
  // apply numa pasta sem project.json → 400 'Salve o projeto'
});
```

- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** `npx vitest run tests/unit/brand-files.test.ts tests/unit/brand.test.ts`
  e o e2e de API → PASS.
- [ ] **Step 5: Commit** — `v1.5 C7: Brand Kit no servidor (rotas finas sobre brand.ts)`.

---

### Task 8: Amostras do kit (projetos pequenos, puros)

**Files:**
- Create: `src/editor/brandSamples.ts`
- Test: `tests/unit/brand-samples.test.ts`

**Interfaces:**
- Consumes: `defineBrand`, `brandStyle` (`src/styles/brand.ts`), `parseProject` (`src/model/schema`). Sem importar o SDK.
- Produces: `type SampleKind = 'title' | 'lower-third' | 'caption' | 'end-card'`;
  `SAMPLE_LABELS: Record<SampleKind, string>` = Título, Lower-third, Legenda, Chamada final;
  `brandSamples(kit: Brand): { kind: SampleKind; project: Project }[]` — 4 projetos estáticos 640×360, 30 fps, 1 s, uma
  cena, sem keyframes nem assets, desenhados em t = 0. `s = brandStyle(defineBrand(kit))`; fontes pelo papel
  (`display`/`support`/`label`, com `caps` aplicado ao texto):
  - `title`: fundo `s.palette.background`; texto `kit.name` em `display`, 56 px, cor `ink`, centro (320, 180).
  - `lower-third`: fundo `background`; retângulo `signature` (x 40–380, y 250–318); "Ana Souza" em `support` 28 px cor
    `onSignature` (x 60, y 272, alinhado à esquerda); "DIRETORA" em `label` 14 px cor `onSignature` (x 60, y 300).
  - `caption`: fundo `background`; retângulo `ink` com opacidade 0.85 (x 120–520, y 290–334); "Uma legenda de exemplo" em
    `support` 22 px cor `background`, centro (320, 312).
  - `end-card`: fundo `signature`; "Comece hoje" em `display` 44 px cor `onSignature` (320, 150); botão retângulo
    `s.cta.color` (240–400, 205–249, raio 22) com `s.cta.label ?? 'Saiba mais'` em `label` 16 px cor `s.cta.text`.

- [ ] **Step 1: Testes que falham**

```ts
const kit = { id: 'kit-s', name: 'Kit S', palette: { signature: '#FF3366', background: '#101010' }, fonts: { display: { family: 'Anton', weight: 400, caps: true, tracking: 0 } } };
it('quatro amostras válidas, na ordem', () => {
  const r = brandSamples(kit);
  expect(r.map((x) => x.kind)).toEqual(['title', 'lower-third', 'caption', 'end-card']);
  for (const x of r) expect(validateProject(JSON.parse(JSON.stringify(x.project))).ok).toBe(true);
});
it('usam as cores e fontes do kit', () => {
  const [title, lower, , end] = brandSamples(kit);
  expect(title.project.settings.background).toBe('#101010');
  const t = title.project.scenes[0].layers[0];
  expect(t.type === 'text' && [t.props.fontFamily, t.props.content]).toEqual(['Anton', 'KIT S']);
  expect(lower.project.scenes[0].layers[0].props).toMatchObject({ color: '#FF3366' });
  expect(end.project.settings.background).toBe('#FF3366');
});
```

- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** — `v1.5 C8: amostras do Brand Kit como projetos pequenos`.

---

### Task 9: Tela do Brand Kit

**Files:**
- Create: `src/editor/brandApi.ts`, `src/editor/BrandKitDialog.tsx`
- Modify: `src/editor/SurfacesHost.tsx` (escuta `BRAND_KIT_EVENT`), `src/editor/TopBar.tsx` (botão de paleta "Brand Kit"
  entre Refazer e Atalhos, como no mock), `src/editor/commands.ts` (ação "Brand Kit…"), `src/editor/styles.css`
- Test: `tests/e2e/studio-brand-kit.spec.ts` (parte de tela)

**Interfaces:**
- Consumes: rotas da Task 7; `brandSamples` (Task 8); `renderFrame`, `ensureFonts`; `saveProject`, `api.open`,
  `useEditor.replaceProject`; `STYLE_IDS`; `fontFamilies` (Task 5).
- Produces: `BRAND_KIT_EVENT = 'motionlabs:brand-kit'`; `brandApi = { list, get, create, save, upload, fileUrl, apply }`
  tipado sobre as rotas; `BrandKitDialog({ onClose })` (Modal grande "Brand Kit").
  - Coluna esquerda: kits (`brand-kit-item`, `data-id`) + `brand-kit-new` (prompt do nome → id por slug: minúsculas, sem
    acento, espaços → `-`, até 41 caracteres).
  - Editor do kit escolhido (estado local; nada grava até "Salvar kit"): `brand-name`; `brand-base` (select de `STYLE_IDS`);
    paleta por papel `brand-color-<papel>` para background, ink, signature, onSignature, accent, accent2, neutral — vazio
    = "do estilo base" (botão limpar por papel); `cta` (`brand-cta-color`, `brand-cta-text`, `brand-cta-label`) e `chart`
    (`brand-chart-color`, `brand-chart-highlight`), preservando as outras chaves; fontes por papel `brand-font-<papel>`
    (família + peso + caixa alta; `tracking` preservado, 0 se novo); logos `brand-logo-input` / `brand-logo-dark-input`
    (upload → `files.logo`/`files.logoOnDark`, miniatura por `fileUrl`); `brand-font-file-input` (upload →
    `files.fonts.push({ file, family: fontFamilyFromName(nome), weight: 400 })`); `brand-tone`; `brand-never-text` e
    `brand-never-rules` (JSON; inválido → erro no campo, não envia). Regras "Sempre" não aparecem.
  - Amostras: 4 canvases 320×180 `brand-sample` (`data-sample=<kind>`), `renderFrame(project, 0, ctx, 0.5)` depois de
    `ensureFonts(project)` e de registrar as fontes do kit com `FontFace(family, url(fileUrl), { weight })`; redesenha
    a cada mudança do formulário (debounce 150 ms).
  - `brand-save` → `brandApi.save` (erro do servidor aparece em `brand-error`); `brand-apply` "Aplicar ao projeto": sem
    `savedDir` → `dialog.confirm` "Salve o projeto primeiro" → `saveProject()`; com `dirty` → `saveProject()`; salva o kit,
    `apply`, depois `api.open(dir)` → `replaceProject` (um passo do Ctrl+Z) e toast "Marca aplicada ao projeto".

- [ ] **Step 1: e2e que falha** — limpa `_brands/kit-e2e`; projeto salvo `marca-e2e` aberto com `loadProject(p, dir, dir)`.

```ts
test('Brand Kit: criar, editar cores/fonte/logo, ver amostras, salvar e aplicar (um Ctrl+Z desfaz)', async ({ page, request }) => {
  // brand-kit-button → brand-kit visível; brand-kit-new → dialog-input 'Kit E2E' → brand-kit-item[data-id="kit-e2e"]
  // brand-sample count 4
  // brand-color-signature = '#ff3366' → pixel (150, 155) do canvas [data-sample="lower-third"] ≈ (255, 51, 102) ±8
  //   (ponto 300,310 do projeto: dentro do retângulo, fora dos textos)
  // brand-logo-input ← test-image.png → miniatura visível
  // brand-save → GET /api/brands/kit-e2e: palette.signature '#ff3366', files.logo 'test-image.png'
  // brand-apply → __editor project.brand.id 'kit-e2e', settings.brand 'kit-e2e'; project.json no disco igual
  // fecha o diálogo; Control+z → project.brand undefined
});
test('Brand Kit: regra never inválida não salva', async ({ page }) => {
  // brand-never-rules = '[{' → mensagem de erro no campo; brand-save desabilitado
});
```

- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** o spec inteiro + `tests/e2e/studio-header.spec.ts` → PASS.
- [ ] **Step 5: Commit** — `v1.5 C9: tela do Brand Kit com amostras e aplicar ao projeto`.

---

### Task 10: Gesto → keyframes (puro)

**Files:**
- Create: `src/model/gesture.ts`
- Test: `tests/unit/gesture.test.ts`

**Interfaces:**
- Produces:
  - `interface GestureSample { t: number; x: number; y: number }` (t = tempo local da camada; x/y no espaço da camada).
  - `GESTURE_TOLERANCE = 2` (px).
  - `simplifyGesture(s: GestureSample[], tolerance = GESTURE_TOLERANCE): GestureSample[]` — Ramer–Douglas–Peucker com
    distância **sincronizada no tempo** (onde o segmento a→b põe a camada no tempo da amostra), para que pausas e
    mudanças de velocidade sobrevivam como keyframes lineares:

```ts
const sed = (p: GestureSample, a: GestureSample, b: GestureSample) => {
  const u = b.t === a.t ? 0 : (p.t - a.t) / (b.t - a.t);
  return Math.hypot(p.x - (a.x + (b.x - a.x) * u), p.y - (a.y + (b.y - a.y) * u));
};
// iterativo (sem recursão): pilha de [i, j]; mantém o pior k se sed > tolerance (estrito); sempre mantém o 1º e o último
```

  - `appendSample(s: GestureSample[], next: GestureSample, fps: number): 'added' | 'same-frame' | 'stop'` — acrescenta
    `next` em `s` (muta) só quando devolve `added`; `stop` quando o tempo é menor que o da última amostra (loop, agulha
    movida); `same-frame` quando `Math.round(t * fps)` é o mesmo da última.
  - `applyGesture(layer: Layer, samples: GestureSample[], fps: number, tolerance = GESTURE_TOLERANCE): boolean` — < 2
    amostras → `false` sem mexer; senão simplifica, remove de `keyframes.x`/`keyframes.y` os que estão em
    `[t0 − 1e-6, t1 + 1e-6]`, insere os novos (`uid('kf')`, `time = snapToFrame(t, fps)`, valor arredondado a 0.1,
    `easing: { type: 'linear' }`), ordena por tempo e devolve `true`. Keyframes fora do trecho ficam.

- [ ] **Step 1: Testes que falham**

```ts
const line = (n: number, f: (i: number) => [number, number]) => Array.from({ length: n }, (_, i) => ({ t: i / 30, x: f(i)[0], y: f(i)[1] }));
it('reta em velocidade constante vira 2 pontos', () => expect(simplifyGesture(line(31, (i) => [100 + 10 * i, 50]))).toHaveLength(2));
it('canto em L mantém o canto', () => {
  const s = line(21, (i) => (i <= 10 ? [i * 10, 0] : [100, (i - 10) * 10]));
  expect(simplifyGesture(s).map((p) => p.t)).toEqual([0, 10 / 30, 20 / 30]);
});
it('pausa mantém o tempo (o RDP comum a perderia)', () => {
  const s = line(20, (i) => [Math.min(i, 9) * 10, 0]);
  expect(simplifyGesture(s).map((p) => Math.round(p.t * 30))).toEqual([0, 9, 19]);
});
it('tolerância de 2 px é estrita', () => {
  const s = line(11, (i) => [i * 10, 0]);
  expect(simplifyGesture(s.map((p, i) => (i === 5 ? { ...p, y: 2 } : p)))).toHaveLength(2);
  expect(simplifyGesture(s.map((p, i) => (i === 5 ? { ...p, y: 2.5 } : p)))).toHaveLength(3);
});
it('para quando o tempo volta; ignora o mesmo quadro', () => {
  const s = [{ t: 1, x: 0, y: 0 }];
  expect(appendSample(s, { t: 1.01, x: 1, y: 0 }, 30)).toBe('same-frame');
  expect(appendSample(s, { t: 1 + 1 / 30, x: 1, y: 0 }, 30)).toBe('added');
  expect(appendSample(s, { t: 0, x: 2, y: 0 }, 30)).toBe('stop');
});
it('aplica só no trecho gravado e mantém o resto', () => {
  const layer = parseProject(/* projeto 30 fps com retângulo; keyframes.x: 0 s → 0 e 3 s → 300 */).scenes[0].layers[0];
  expect(applyGesture(layer, line(31, (i) => [100 + i, 50]).map((p) => ({ ...p, t: p.t + 1 })), 30)).toBe(true);
  expect(layer.keyframes.x!.map((k) => [k.time, k.value])).toEqual([[0, 0], [1, 100], [2, 130], [3, 300]]);
  expect(layer.keyframes.y!.map((k) => k.value)).toEqual([50, 50]);
  expect(applyGesture(layer, [{ t: 1, x: 0, y: 0 }], 30)).toBe(false);
});
```

- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** — `v1.5 C10: gesto vira keyframes (RDP sincronizado no tempo, 2 px)`.

---

### Task 11: Gravar movimento no Studio

**Files:**
- Create: `src/editor/GestureRecorder.tsx`
- Modify: `src/editor/PropertiesPanel.tsx` (botão no fim da seção "Transformação"), `src/editor/Preview.tsx` (montar
  `<GestureRecorder k={k} />` dentro de `.stage`, depois do `<AnnotationLayer />`), `src/editor/styles.css`
- Test: `tests/e2e/studio-gesture.spec.ts`

**Interfaces:**
- Consumes: Task 10 (`appendSample`, `applyGesture`); store (`beginGesture`, `live`, `endGesture`, `setPlaying`,
  `setTime`); `layerLocalTime`, `findLayer`.
- Produces: `useGestureRec` (zustand: `{ phase: 'idle' | 'countdown' | 'armed' | 'recording'; layerId: string | null; count: number }`),
  `startGestureRecording(layerId: string): void`, `cancelGestureRecording(): void`, `COUNTDOWN_STEP_MS = 1000`,
  `GestureRecorder({ k }: { k: number })`.
- Botão `record-gesture` "Gravar movimento" (ícone de gravar), desabilitado com título explicando quando a camada tem
  pai, trajetória (`motionPath`) ou é `cursor`/`camera`/travada.
- Fluxo: `countdown` mostra 3-2-1 sobre o palco (`gesture-countdown`, `COUNTDOWN_STEP_MS` cada) → `armed`: `setPlaying(true)`
  a partir da agulha; um `div` `gesture-overlay` cobre o palco (acima do overlay SVG, para não iniciar arraste de camada).
  `pointerdown` → `beginGesture()`, guarda o x/y atual da camada e o ponto do ponteiro (px do projeto = offset no `.stage` / k)
  → `recording`: a cada `requestAnimationFrame`, amostra `{ t: localT, x: x0 + dx, y: y0 + dy }` com `appendSample`
  e mostra ao vivo por `live()` (x/y estáticos, sem os keyframes de x/y durante a gravação); `stop` ou fim da camada
  encerra. `pointerup` → `setPlaying(false)`, `live(applyGesture(...))`, `endGesture()` → **um** passo do Ctrl+Z;
  menos de 2 amostras → projeto volta ao instantâneo e toast "Nada gravado". Esc em qualquer fase → pausa e, se já houve
  `beginGesture`, `useEditor.setState({ project: gesture, gesture: null })`.

- [ ] **Step 1: e2e que falha** — projeto 640×360, retângulo `box` 0–4 s com `x` estático 160, `y` 180; agulha em 0.5 s.

```ts
test('gravar movimento: 3-2-1, arrastar no palco vira keyframes simplificados; um Ctrl+Z desfaz tudo', async ({ page, request }) => {
  // seleciona box; inspectorSection('Transformação'); record-gesture → gesture-countdown visível com '3'
  // espera gesture-overlay (≈3 s); mouse.down no centro do canvas; movimentos abaixo; mouse.up
  //   (na prática: 30 × (mouse.move +4 px em x; waitForTimeout(33)) — movimento quase constante)
  // keyframes.x: 2 ≤ length < 30 (menos keyframes que movimentos), tempos crescentes e ≥ 0.5,
  //   último valor > primeiro + 50; keyframes.y presente
  // playing === false; past cresceu exatamente 1
  // Control+z → keyframes.x ausente e x === 160
});
test('Esc cancela a gravação sem deixar passo no Desfazer', async ({ page, request }) => {
  // record-gesture → espera gesture-overlay; mouse.down; 3 moves; Escape; mouse.up
  // project igual ao de antes (JSON), past.length igual, playing false, gesture-overlay ausente
});
```

- [ ] **Step 2: Rodar e ver falhar.**
- [ ] **Step 3: Implementar.**
- [ ] **Step 4: Rodar** o spec novo +
  `tests/e2e/studio-inspector.spec.ts` + `tests/e2e/stage-interactions.spec.ts` → PASS.
- [ ] **Step 5: Commit** — `v1.5 C11: gravar movimento no palco vira keyframes de x/y`.

---

### Task 12: Documentação do bloco C

**Files:**
- Modify: `docs/guide/studio-agente.md` (em "Pedidos do humano": o tipo `move`; em "Palco (vista do humano)": faixa
  flutuante, Ctrl+K, atalhos remapeáveis, gravar movimento; nova linha sobre a tela do Brand Kit apontando para a seção
  de marca do `AGENT_GUIDE.md`), `docs/guide/http.md` (as 7 rotas `/api/brands…` numa linha cada, no formato atual)

**Conteúdo fixo:**
- Pedido `move`: `points[0]` = de onde (centro da camada no quadro), `points[1]` = para onde, ambos 0–1 sobre o quadro;
  `layerId` e `time` dizem qual camada e em que instante; o agente traduz em `x`/`y` (keyframe no `time` se a camada já
  é animada) e responde com `editor_requests done`. O texto da pessoa diz o "como" (deslizar, saltar…).
- Brand Kit: a pessoa pode criar e editar kits no Studio (botão de paleta no topo) e aplicar ao projeto; o kit é o mesmo
  `_brands/<id>/brand.json` das ferramentas `brand_kit_*` — o agente lê com `brand_kit_get` o que ela salvou.
- Gravar movimento gera keyframes lineares de `x`/`y` já simplificados: o agente pode suavizar com easing sem mexer no
  desenho. Atalhos remapeados ficam no navegador (`ml.shortcuts`), nunca no projeto.
- `AGENT_GUIDE.md` não muda (o fluxo do agente é o mesmo; `move` é mais um tipo de pedido já listado pela Base).

- [ ] **Step 1: Escrever** os trechos acima, no tom do guia.
- [ ] **Step 2: Verificação final** — `npm run typecheck`, `npm test`, `$env:E2E_PORT='5197'; npm run test:e2e` → tudo
  verde (registrar qualquer falha pré-existente com o nome do spec). Conferir: nenhum arquivo de `src/render/` mudou
  (`git diff --stat v1.5 -- src/render` vazio).
- [ ] **Step 3: Commit** — `v1.5 C12: guia do Studio — movimento, faixa, Ctrl+K, atalhos, Brand Kit e gesto`.

---

## Ganchos em arquivos compartilhados (para a junção)
| Arquivo | Tarefas | O que entra |
|---|---|---|
| `src/editor/App.tsx` | 1, 4 | `overrides` no `matchShortcut`; `case 'palette'`, `case 'ask-agent'`, `case 'annotate-pin'`; `<SurfacesHost />` |
| `src/editor/Preview.tsx` | 1, 5, 11 | `overrides` no `matchShortcut`; `view-safe-area`; `<FloatingStrip …/>`; `<GestureRecorder k={k} />` |
| `src/editor/TopBar.tsx` | 4, 9 | botões `palette-button` e `brand-kit-button` |
| `src/editor/agentRequests.ts` | 6 | `addDraft(..., initial?)`; `askToMove` |
| `src/editor/RequestsUI.tsx` | 6 | ramo `move` no `AnnotationLayer` |
| `src/editor/PropertiesPanel.tsx` | 5, 11 | `fontFamilies`; botão `record-gesture` |
| `server/app.ts`, `server/files.ts` | 7 | `UPLOAD_LIMIT`; `registerBrandRoutes(app)` |
