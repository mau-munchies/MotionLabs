# v1.5 Plano A — Agente presente (atividade, trava, cursor e pinos, aba Agente, rodadas)

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o humano vê o agente trabalhar no Studio — status ao vivo, trava enquanto ele grava, cursor no palco, pinos
por estado, aba Agente com pedidos e rodadas por fase — e desfaz uma mudança, volta até um ponto ou desfaz a rodada
vendo como o quadro estava.

**Architecture:** o envelope do MCP grava cada chamada de ferramenta em `.motionlabs/activity.jsonl` (início e fim,
com alvo); o servidor do Studio segue esse arquivo e manda as linhas novas pelo WebSocket `/api/watch` que já existe. O
cliente deriva o estado do agente (ocioso/lendo/escrevendo/renderizando) com funções puras em `src/model/agentActivity.ts`
e dele saem a trava (no `store`), o cursor, o status e as fases. As rodadas viram conceito do servidor
(`src/node/agentSessions.ts`: atividade + pontos de histórico do mesmo intervalo) e as três ações de desfazer rodam no
servidor, gravam ponto com autor `humano` e voltam ao Studio pelo caminho do `markOwnWrite`.

**Tech Stack:** TypeScript, React 19 + zustand (editor), Express 5 + `ws` (servidor), `@modelcontextprotocol/sdk`,
vitest, Playwright. Nenhum pacote novo.

**Spec:** `docs/superpowers/specs/2026-12-02-v15-studio-pro-design.md` (§6.1, §6.4, §6.5, §6.2, §6.3, §4, §7, §9).
Contrato entre planos: o Plano 0 (Base) já rodou — atalhos declarados (`src/editor/shortcuts.ts`) e pedidos com tipos
novos. Este plano não depende de nada da Base além de os testes atuais passarem. Mock: `docs/mocks/studio-v15.html` ★1, ★2, ★3, ★5.

## Global Constraints

- Regra central: `renderFrame` depende só de `(project, tempo)`. Cursor, pinos, trava, selo, "chegando" e prévia **nunca** entram no `project.json` nem no render.
- Schema do projeto não muda. Única mudança de tipo persistido: `LayerChange.sceneId?` (opcional, retrocompatível) em `src/model/projectDiff.ts` — fora do schema do projeto, sem `npm run schema`.
- Sem pacote npm novo.
- Código do navegador (`src/model`, `src/editor`, `src/state`) não importa `node:*`, `src/node/*` nem `server/*` (só `import type`); `tests/unit/browser-safe.test.ts` cobra isso.
- Arquivos compartilhados (`App.tsx`, `Timeline.tsx`, `store.ts`, `Preview.tsx`, `server/*.ts`) só ganham ganchos pequenos; o resto vai em arquivos novos. e2e novos em arquivos novos.
- Preservar testids do §9: `left-tab-library`, `left-tab-review`, `layers` visível por padrão (Estrutura continua a aba padrão); `.timeline`, `ruler`, `layer-bar-*`, `preview-canvas`, `preview-overlay`, `.sel-box`, `handle-*`; todos os testids de pedidos/perguntas/rodadas/conflito (`requests-*`, `request-*`, `question-*`, `agent-round`, `agent-round-restore`, `agent-conflict`, `agent-take`, `agent-keep`).
- Números do spec: debounce do arquivo de atividade **100 ms**; arquivo guarda as últimas **500** linhas, corta ao passar de **1000**; ocupado até **8 s** depois do último evento; `start` órfão deixa de contar depois de **30 s** (leitura, escrita, pergunta) ou **15 min** (render); sessão = sem pausa ≥ **120 s**; até **5** camadas em `targets`; cursor desliza em **900 ms** e some **1,5 s** depois do `end`; "chegando" dura **1,5 s**; pino feito/recusado some em **3 s**; prévia com atraso de **200 ms**.
- Textos fixos do spec: rótulos de fase "Olhou o projeto", "Escreveu na timeline", "Renderizou", "Perguntou a você"; status "Agente editando · <camada>"; toast "Travado enquanto o agente edita" com ação "Destravar"; sessão sem gravação "Só olhou e renderizou"; marca "Você voltou até a rodada N · ir para a N+1"; dica do `undo_round` "o humano mexeu depois; use project_history restore"; dica de dependentes "desfaça a rodada inteira".
- Falha ao gravar a atividade nunca derruba a ferramenta do MCP; nada de atividade é gravado numa pasta sem `project.json`.
- Windows: vitest pelo PowerShell (`npx vitest run <arquivo>`); e2e com `$env:E2E_PORT=5520; npx playwright test <arquivo>`. Edição por script só em Python com `encoding='utf-8', newline=''`; nunca PowerShell para escrever arquivos.
- Implementador não cria/remove worktree, não usa `git stash`, não dá push. Mensagens de commit terminam com `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Studio aberto depois de o MCP cair no meio de uma escrita** (linha `start` sem `end` no arquivo): o Studio não pode abrir travado. Teste: Task 4 (`deriveAgentState` com `start` de escrita de 31 s atrás → `idle`) e Task 5 (e2e: `start` órfão de 31 s atrás → sem `timeline-lock`).
2. **WebSocket reconecta e o backfill traz de novo eventos já vistos**: fases e contagens não podem dobrar. Teste: Task 4 (`mergeEvents` com o mesmo lote duas vezes → mesmo tamanho).
3. **O arquivo de atividade é cortado (rotação 1000 → 500) enquanto o servidor o segue**: sem exceção e sem reenviar eventos antigos. Teste: Task 3 (`ActivityTail` depois de reescrita menor → só eventos com `at` posterior ao último visto).
4. **Clicar "Desfazer" numa mudança com o Studio sujo e escolher cancelar**: o disco não muda e as edições continuam. Teste: Task 10 (e2e: sujo → diálogo → Esc → `project.json` igual, `dirty` true).
5. **Ferramenta MCP chamada numa pasta sem `project.json` (ex.: `project_create`) ou com `.motionlabs/activity.jsonl` impossível de gravar**: a ferramenta responde normalmente e nada é criado. Teste: Task 1 (`appendActivity` sem `project.json` não cria arquivo) e Task 2 (activity.jsonl é uma pasta → `project_read` responde sem erro).

---

## Mapa de arquivos

| Arquivo | Novo? | Responsabilidade |
|---|---|---|
| `src/model/agentActivity.ts` | novo | tipos do evento, `groupPhases`, `splitSessions`, `deriveAgentState`, `cursorTarget`, constantes de tempo — puro, roda no navegador e no Node |
| `src/node/activity.ts` | novo | `appendActivity`/`readActivity` (I/O, corte 1000→500); reexporta o puro |
| `mcp/envelope.ts` | muda | `start`/`end` de toda ferramenta com `dir`; `activityKind`; `target`/`targets`/`requestIds` |
| `src/node/history.ts` | muda | `annotateEntry` devolve as mudanças; `restoreHistory(…, author)`; `undoRound({by})`; `stateAfter`, `nextPointId`, `revertLayerChange`, `HistoryConflict` |
| `src/model/projectDiff.ts` | muda | `LayerChange.sceneId?` |
| `server/activityTail.ts` | novo | `ActivityTail`: segue o arquivo, debounce 100 ms, só linhas novas |
| `server/watch.ts` | muda (gancho) | liga o `ActivityTail` ao WebSocket; `GET /api/activity`; restore com autor `humano` |
| `src/node/agentSessions.ts` | novo | `listSessions` (atividade + histórico → sessões com fases e mudanças numeradas) |
| `server/agent.ts` | novo | rotas `GET /api/agent/sessions`, `POST /api/history/undo-round`, `GET /api/history/project`, `POST /api/history/revert-change` |
| `server/app.ts` | muda (1 linha) | `registerAgentRoutes(app)` |
| `src/editor/agentActivity.ts` | novo | store zustand da atividade; backfill + tique de 1 s; trava; "chegando" |
| `src/state/store.ts` | muda (gancho) | `lockedBy`, `unlockedByUser`, guarda em `commit`/`live`/`undo`/`redo` |
| `src/editor/AgentLock.tsx` | novo | selo `timeline-lock` + "Destravar"; toast da edição recusada |
| `src/editor/AgentCursor.tsx` | novo | seta "Agente · <camada>" no palco |
| `src/editor/pins.ts` | novo | estado visível dos pinos (feito/recusado por 3 s) — puro |
| `src/editor/AgentTab.tsx` | novo | aba Agente: status, perguntas, pedidos por estado, rodadas; badge |
| `src/editor/AgentRounds.tsx` | novo | lista de sessões/rodadas, fases, mudanças, prévia, ações |
| `src/editor/agentRounds.ts` | novo | chamadas das rotas, diálogo de "não salvo", adoção do projeto |
| `src/editor/roundPreview.ts` | novo | `previewProject`: projeto antigo com placeholder para asset que sumiu — puro |
| `src/editor/agent.css` | novo | estilos do bloco (importado por `AgentTab.tsx`) |
| `src/editor/agentWatch.ts`, `AgentPanels.tsx`, `RequestsUI.tsx`, `App.tsx`, `Timeline.tsx`, `Preview.tsx` | mudam (ganchos) | ver cada tarefa |
| `mcp/server.ts` | muda (pequeno) | `undo_round` com `by:'agente'` e `HistoryConflict`; descrição |
| `docs/guide/studio-agente.md`, `docs/AGENT_GUIDE.md` (linha do índice) | mudam | Task 11 |

---

### Task 1: Atividade pura + arquivo `activity.jsonl` (§6.1)

**Files:**
- Create: `src/model/agentActivity.ts`, `src/node/activity.ts`
- Test: `tests/unit/agent-activity-log.test.ts`

**Interfaces:**
- Produces (`src/model/agentActivity.ts`):
  ```ts
  export type ActivityKind = 'read' | 'write' | 'render' | 'ask';
  export interface ActivityTarget { sceneId?: string; sceneIndex?: number; layerId?: string; layerName?: string; time?: number }
  export interface ActivityEvent {
    at: string;            // ISO 8601
    call: string;          // id da chamada: o mesmo no start e no end (casa os dois)
    tool: string; kind: ActivityKind; phase: 'start' | 'end';
    ok?: boolean; ms?: number;
    target?: ActivityTarget; targets?: ActivityTarget[];   // targets: até 5, só no end de escrita
    requestIds?: string[]; summary?: string;
  }
  export interface ActivityPhase { kind: ActivityKind; label: string; activeLabel: string; count: number; ms: number; startAt: string; endAt: string; open: boolean }
  export const PHASE_LABEL: Record<ActivityKind, string>;        // read 'Olhou o projeto', write 'Escreveu na timeline', render 'Renderizou', ask 'Perguntou a você'
  export const PHASE_ACTIVE_LABEL: Record<ActivityKind, string>; // 'Olhando o projeto…', 'Escrevendo na timeline…', 'Renderizando…', 'Perguntando a você…'
  export const SESSION_GAP_MS = 120_000, IDLE_AFTER_MS = 8_000, ORPHAN_MS = 30_000, ORPHAN_RENDER_MS = 900_000, CURSOR_LINGER_MS = 1_500;
  export function groupPhases(events: ActivityEvent[]): ActivityPhase[];
  export function splitSessions(events: ActivityEvent[], gapMs?: number): ActivityEvent[][];  // cronológico; nova sessão quando a pausa ≥ gapMs
  ```
- Produces (`src/node/activity.ts`): `ACTIVITY_KEEP = 500`, `ACTIVITY_MAX = 1000`, `activityFile(dir: string): string`
  (`<dir>/.motionlabs/activity.jsonl`), `appendActivity(dir: string, ev: ActivityEvent): void`,
  `readActivity(dir: string, since?: number): ActivityEvent[]` (`since` em ms epoch; devolve `Date.parse(at) > since`),
  e `export * from '../model/agentActivity'`.

- [ ] **Step 1: Escrever os testes que falham** — `tests/unit/agent-activity-log.test.ts` (pasta temporária com `createProject`; helper `ev(kind, phase, atMs, call)`):

```ts
it('groupPhases junta chamadas seguidas do mesmo kind', () => {
  // read×3 (start/end), depois write×1, t0 = 1_000_000
  const p = groupPhases([...pair('read', 0, 100, 'a'), ...pair('read', 200, 300, 'b'), ...pair('read', 400, 500, 'c'), ...pair('write', 600, 900, 'd')]);
  expect(p.map((x) => [x.kind, x.label, x.count])).toEqual([['read', 'Olhou o projeto', 3], ['write', 'Escreveu na timeline', 1]]);
  expect(p[0].ms).toBe(500); expect(p[1].ms).toBe(300); expect(p.every((x) => !x.open)).toBe(true);
});
it('groupPhases não junta através de outro kind e marca a fase aberta', () => {
  const p = groupPhases([...pair('read', 0, 10, 'a'), ...pair('write', 20, 30, 'b'), ev('read', 'start', 40, 'c')]);
  expect(p.map((x) => x.kind)).toEqual(['read', 'write', 'read']);
  expect(p[2].open).toBe(true); expect(p[2].activeLabel).toBe('Olhando o projeto…');
});
it('render e pergunta têm rótulo próprio; end órfão conta 1', () => {
  expect(groupPhases(pair('render', 0, 10, 'a'))[0].label).toBe('Renderizou');
  expect(groupPhases([ev('ask', 'end', 5, 'x')])[0]).toMatchObject({ label: 'Perguntou a você', count: 1 });
});
it('splitSessions corta em pausa ≥ 120 s', () => {
  expect(splitSessions([ev('read', 'start', 0, 'a'), ev('read', 'end', 119_999, 'a'), ev('read', 'start', 239_999, 'b')]).map((s) => s.length)).toEqual([2, 1]);
});
it('appendActivity grava uma linha JSON e readActivity lê na ordem (e filtra por since)', () => { /* 3 eventos; readActivity(dir).length === 3; readActivity(dir, t0 + 1).length === 2 */ });
it('passa de 1000 linhas: fica com as últimas 500', () => {
  for (let i = 0; i < 1000; i++) appendActivity(dir, ev('read', 'start', i, `c${i}`));
  expect(lines()).toBe(1000);
  appendActivity(dir, ev('read', 'start', 1000, 'c1000'));
  expect(lines()).toBe(500);
  expect(readActivity(dir).at(-1)!.call).toBe('c1000');
});
it('linha corrompida é ignorada', () => { /* acrescenta 'xx{' à mão entre duas linhas válidas → readActivity tem 2 */ });
it('sem project.json não cria nada e não lança', () => {
  const empty = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-act-'));
  expect(() => appendActivity(empty, ev('read', 'start', 0, 'a'))).not.toThrow();
  expect(fs.existsSync(path.join(empty, '.motionlabs'))).toBe(false);
});
```

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/agent-activity-log.test.ts` → FAIL (módulos não existem).

- [ ] **Step 3: Implementar `src/model/agentActivity.ts`**

`groupPhases`: percorre em ordem; cada `start` abre uma chamada (conta 1); um `end` cujo `call` já abriu fecha a chamada
(não conta de novo); um `end` sem `start` conta 1. Fase nova quando o `kind` muda. `startAt` = `at` do primeiro evento,
`endAt` = `at` do último, `ms` = diferença; `open` = alguma chamada da fase ficou sem `end`. Sem `Date.now()`.

- [ ] **Step 4: Implementar `src/node/activity.ts`**

`appendActivity`: tudo dentro de `try/catch` vazio; sai cedo se `!fs.existsSync(path.join(dir, 'project.json'))`;
`mkdirSync(.motionlabs, {recursive:true})`; `fs.appendFileSync(file, JSON.stringify(ev) + '\n')`; depois, se o arquivo
tem mais de `ACTIVITY_MAX` linhas, regrava as últimas `ACTIVITY_KEEP` com `writeFileAtomic` (`src/node/fsRetry.ts`).

- [ ] **Step 5: Rodar e ver passar** — `npx vitest run tests/unit/agent-activity-log.test.ts tests/unit/browser-safe.test.ts` → PASS.

- [ ] **Step 6: Commit** — `git add src/model/agentActivity.ts src/node/activity.ts tests/unit/agent-activity-log.test.ts` · `git commit -m "v1.5 A1: atividade do agente em .motionlabs/activity.jsonl e fases"`

---

### Task 2: Envelope do MCP registra toda chamada (§6.1) + `LayerChange.sceneId`

**Files:**
- Modify: `mcp/envelope.ts` (dentro de `wrap`), `src/node/history.ts` (`annotateEntry`), `src/model/projectDiff.ts` (`LayerChange`, `diffProjects`)
- Modify (expectativas): `tests/unit/project-diff.test.ts` — as entradas de camada/cena ganham `sceneId` (`'s1'`, `'s2'`)
- Test: `tests/unit/mcp-activity.test.ts`

**Interfaces:**
- Consumes: `appendActivity`, `ActivityEvent`, `ActivityKind` (Task 1).
- Produces:
  - `LayerChange { scene: string; sceneId?: string; layerId?; layerName?; kinds }` — `diffProjects` preenche `sceneId` sempre que a cena tem `id`.
  - `annotateEntry(dir: string, id: string): ProjectChanges | null` (antes `void`; `null` quando não anotou).
  - `mcp/envelope.ts`: `export function activityKind(tool: string, input?: Record<string, unknown>): ActivityKind` —
    `WRITERS` e `project_history` com `action` `restore`/`undo_round` → `'write'`; `render_stills`, `render_video`,
    `render_wait`, `component_preview`, `procedural_test` → `'render'`; `ask_user` → `'ask'`; o resto → `'read'`.

- [ ] **Step 1: Escrever os testes que falham** — `tests/unit/mcp-activity.test.ts`, mesmo `connect`/`setup` de `tests/unit/mcp-envelope.test.ts`:

```ts
it('toda ferramenta com dir grava start e end com o mesmo call', async () => {
  await call('project_read', { dir });
  const [s, e] = readActivity(dir);
  expect([s.phase, e.phase, s.tool, s.kind, s.call === e.call, e.ok]).toEqual(['start', 'end', 'project_read', 'read', true, true]);
  expect(e.ms).toBeGreaterThanOrEqual(0);
});
it('project_write sem camada nos argumentos: target e targets vêm do diff (até 5)', async () => {
  // projeto com 6 camadas; a gravação muda o x de todas
  await call('project_write', { dir, project: moved });
  const end = readActivity(dir).filter((x) => x.phase === 'end').at(-1)!;
  expect(end.kind).toBe('write');
  expect(end.targets).toHaveLength(5);
  expect(end.target).toEqual(end.targets![0]);
  expect(end.target).toMatchObject({ sceneId: 's1', layerId: 'L1', layerName: 'Camada 1' });
});
it('target sai dos argumentos (layer, scene, time/at) já no start', async () => {
  await call('timeline_edit', { dir, op: 'split', layer: 'L1', at: 1 });
  expect(readActivity(dir)[0].target).toMatchObject({ layerId: 'L1', time: 1 });
});
it('editor_requests done leva requestIds', async () => {
  const [r] = addRequests(dir, [{ kind: 'point', text: 'x', time: 0, points: [[0.5, 0.5]] }]);
  await call('editor_requests', { dir, action: 'done', ids: [r.id] });
  expect(readActivity(dir).map((x) => x.requestIds)).toEqual([[r.id], [r.id]]);
});
it('ferramenta que falha: end com ok:false', async () => { /* project_write com projeto inválido → end.ok === false */ });
it('activity.jsonl impossível de gravar não derruba a ferramenta', async () => {
  fs.mkdirSync(path.join(dir, '.motionlabs', 'activity.jsonl'), { recursive: true });
  const r = await call('project_read', { dir });
  expect(r.isError).toBe(false);
});
it('project_history undo_round conta como escrita', () => { expect(activityKind('project_history', { action: 'undo_round' })).toBe('write'); expect(activityKind('project_history', { action: 'list' })).toBe('read'); });
```

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/mcp-activity.test.ts tests/unit/project-diff.test.ts` → FAIL.

- [ ] **Step 3: `sceneId` em `diffProjects` e `annotateEntry` devolvendo as mudanças**; atualizar as expectativas de `tests/unit/project-diff.test.ts` (só acrescentar `sceneId`).

- [ ] **Step 4: Gravar a atividade em `wrap`**

Com `dir !== null`: antes do handler, `appendActivity(dir, {at, call, tool: name, kind, phase:'start', target?, requestIds?})`;
depois (inclusive no `catch`, antes do `throw`), `phase:'end'` com `ok: !r?.isError`, `ms`. `call` = `crypto.randomUUID().slice(0, 8)`.
`target` dos argumentos: `layerId` = `input.layer_id ?? input.layer` (string), `sceneIndex` = `input.scene` (número) ou
`sceneId` = `input.scene` (string), `time` = `input.time ?? input.at` (só se número). No `end` de escrita sem `layerId` nos argumentos, usar
o retorno de `annotateEntry`: `targets` = as primeiras 5 `changes.layers` com `layerId`, como `{sceneId, layerId, layerName}`;
`target` = `targets[0]`. `requestIds` = `input.ids` quando `name === 'editor_requests'` e `action` ∈ `reply|done|decline`.
Toda gravação de atividade dentro de `try/catch` vazio (o `appendActivity` já não lança; o `catch` protege o resto).

- [ ] **Step 5: Rodar e ver passar** — `npx vitest run tests/unit/mcp-activity.test.ts tests/unit/mcp-envelope.test.ts tests/unit/project-diff.test.ts tests/unit/history.test.ts` → PASS.

- [ ] **Step 6: Commit** — `git commit -m "v1.5 A2: envelope do MCP grava início e fim de toda ferramenta com alvo; LayerChange.sceneId"`

---

### Task 3: Servidor segue o arquivo e avisa pelo `/api/watch` (§6.1)

**Files:**
- Create: `server/activityTail.ts`
- Modify: `server/watch.ts` (`subscribe` e `registerWatch`; gancho pequeno)
- Test: `tests/unit/activity-tail.test.ts`

**Interfaces:**
- Consumes: `activityFile`, `readActivity`, `ActivityEvent` (Task 1).
- Produces:
  - `export const ACTIVITY_DEBOUNCE_MS = 100;`
  - `export class ActivityTail { constructor(file: string, onEvents: (events: ActivityEvent[]) => void, debounceMs?: number); notify(): void; check(): ActivityEvent[]; dispose(): void }`
    — começa no fim atual do arquivo (só o que chegar depois); `check()` lê do deslocamento guardado até o fim,
    só linhas completas; se o arquivo ficou menor que o deslocamento (corte 1000→500), relê tudo e devolve só eventos com
    `Date.parse(at)` maior que o último `at` já emitido; chama `onEvents` só com lista não vazia.
  - Mensagem do WebSocket: `{ type: 'activity', events: ActivityEvent[] }`.
  - `GET /api/activity?dir=&since=` → `{ events: ActivityEvent[] }` (`since` em ms; ausente = todos).

- [ ] **Step 1: Escrever os testes que falham** (fake timers, como `tests/unit/watch.test.ts`):

```ts
it('rajada de notify vira UMA leitura 100 ms depois, só com as linhas novas', () => {
  appendLine(old);                     // já estava no arquivo: não sai
  const t = new ActivityTail(file, onEvents);
  appendLine(e1); appendLine(e2);
  t.notify(); t.notify(); t.notify();
  vi.advanceTimersByTime(99); expect(onEvents).not.toHaveBeenCalled();
  vi.advanceTimersByTime(1); expect(onEvents).toHaveBeenCalledTimes(1);
  expect(onEvents.mock.calls[0][0].map((e) => e.call)).toEqual(['e1', 'e2']);
});
it('linha pela metade espera o resto', () => { /* escreve '{"at":' sem \n → check() === []; completa a linha → 1 evento */ });
it('arquivo cortado (menor que o deslocamento): sem exceção e sem reenviar os antigos', () => {
  // 3 eventos emitidos; regrava o arquivo só com o último deles + 1 novo → check() devolve só o novo
});
it('arquivo ausente: check() === [] e não lança', () => { /* new ActivityTail(path inexistente, fn).check() */ });
```

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/activity-tail.test.ts` → FAIL.

- [ ] **Step 3: Implementar `ActivityTail`** (padrão do `ChangeDetector`: timer único, `dispose` limpa).

- [ ] **Step 4: Ligar em `server/watch.ts`**

`Entry` ganha `tail: ActivityTail` e `activityWatcher: fs.FSWatcher | null`. Em `subscribe`: cria o tail para
`activityFile(dir)`, com `onEvents` mandando `{type:'activity', events}` a cada cliente aberto; `fs.watch` na pasta
`<dir>/.motionlabs` (nome `activity.jsonl` → `tail.notify()`); se `.motionlabs` ainda não existe, o watcher da pasta do
projeto que já existe, ao ver o nome `.motionlabs`, liga esse segundo watcher (uma vez) e chama `tail.notify()`. No
fechamento do último cliente, `tail.dispose()` e fecha o watcher. Em `registerWatch`, a rota `GET /api/activity`
(`readActivity(dir, Number(since) || undefined)`).

- [ ] **Step 5: Rodar e ver passar** — `npx vitest run tests/unit/activity-tail.test.ts tests/unit/watch.test.ts` → PASS; `npm run typecheck` limpo.

- [ ] **Step 6: Commit** — `git commit -m "v1.5 A3: servidor segue activity.jsonl e avisa pelo /api/watch; GET /api/activity"`

---

### Task 4: Estado do agente no cliente (§6.1)

**Files:**
- Modify: `src/model/agentActivity.ts` (funções de estado)
- Create: `src/editor/agentActivity.ts`
- Modify: `src/editor/agentWatch.ts` (`connectWatch` ganha `onActivity`), `src/editor/AgentPanels.tsx` (`useAgentWatch` liga o feed)
- Test: `tests/unit/agent-state.test.ts`

**Interfaces:**
- Consumes: Task 1, `{type:'activity'}` e `GET /api/activity` (Task 3).
- Produces (`src/model/agentActivity.ts`):
  ```ts
  export type AgentState = 'idle' | 'reading' | 'writing' | 'rendering';
  export function openCalls(events: ActivityEvent[], now: number): ActivityEvent[]; // starts sem end, dentro de 30 s (15 min se kind 'render')
  export function deriveAgentState(events: ActivityEvent[], now: number): { state: AgentState; target: ActivityTarget | null; lastAt: number | null; sessionOpen: boolean };
  export function cursorTarget(events: ActivityEvent[], now: number): ActivityTarget | null;
  export function mergeEvents(a: ActivityEvent[], b: ActivityEvent[]): ActivityEvent[]; // sem repetir (call+phase), ordem por at, últimas 500
  ```
  Regras: há chamada aberta → estado do `kind` da aberta mais forte (`write` > `render` > `read`/`ask`); senão, último
  evento com idade < 8 s → estado do `kind` dele; senão `idle`. `ask` vira `'reading'`. `target` = o do evento mais novo
  que tem alvo (no `end` vale o `target` do `end`). `sessionOpen` = último evento com idade < 120 s.
  `cursorTarget`: o evento mais novo com `target.layerId`; devolve o alvo se a chamada dele está aberta (pela regra do
  órfão) ou se o `end` dela tem idade ≤ 1500 ms; senão `null`.
- Produces (`src/editor/agentActivity.ts`):
  ```ts
  export const useAgentActivity: UseBoundStore<StoreApi<{
    dir: string | null; events: ActivityEvent[]; agentState: AgentState; target: ActivityTarget | null; lastAt: number | null;
    phases: ActivityPhase[]; sessionOpen: boolean; cursor: ActivityTarget | null; arriving: { ids: string[]; until: number };
    ingest(events: ActivityEvent[], now?: number): void; recompute(now?: number): void; reset(dir: string | null): void; markArriving(now?: number): void;
  }>>;
  export function useAgentActivityFeed(savedDir: string | null): void; // reset + backfill since now−120 s + tique de 1 s
  export function resolveLayerId(project: Project, t: ActivityTarget | null): string | null; // por id; senão por nome; senão null
  export function useArrivingIds(): string[]; // ids com "chegando" ainda válido (re-renderiza no fim)
  ```
  `phases` = `groupPhases` da sessão atual (último bloco de `splitSessions`, vazio se `!sessionOpen`). `markArriving`:
  `ids` = alvos (`targets`, senão `target`) do evento de escrita mais novo, resolvidos com `resolveLayerId`, `until = now + 1500`;
  e um `end` de escrita que chegue até 1 s depois de um `markArriving` soma os alvos dele ao mesmo `arriving`.
  `connectWatch(dir, onChange, onActivity?: (events: ActivityEvent[]) => void)`.

- [ ] **Step 1: Escrever os testes que falham** — `tests/unit/agent-state.test.ts` (`now = 10_000_000`; helper `ev(kind, phase, agoMs, call, target?)`):

```ts
it('sem eventos: idle', () => expect(deriveAgentState([], now).state).toBe('idle'));
it('escrita aberta há 1 s: writing', () => expect(deriveAgentState([ev('write', 'start', 1_000, 'a')], now).state).toBe('writing'));
it('start órfão de escrita: conta até 30 s', () => {
  expect(deriveAgentState([ev('write', 'start', 29_000, 'a')], now).state).toBe('writing');
  expect(deriveAgentState([ev('write', 'start', 31_000, 'a')], now).state).toBe('idle');
});
it('start órfão de render: conta até 15 min', () => {
  expect(deriveAgentState([ev('render', 'start', 14 * 60_000, 'a')], now).state).toBe('rendering');
  expect(deriveAgentState([ev('render', 'start', 16 * 60_000, 'a')], now).state).toBe('idle');
});
it('depois do end: ocupado por 8 s', () => {
  expect(deriveAgentState([ev('read', 'start', 7_500, 'a'), ev('read', 'end', 7_000, 'a')], now).state).toBe('reading');
  expect(deriveAgentState([ev('read', 'start', 9_500, 'a'), ev('read', 'end', 9_000, 'a')], now).state).toBe('idle');
  expect(deriveAgentState([ev('write', 'start', 3_000, 'a'), ev('write', 'end', 2_000, 'a')], now).state).toBe('writing');
});
it('escrita aberta ganha de leitura aberta; pergunta vira reading', () => {
  expect(deriveAgentState([ev('read', 'start', 2_000, 'a'), ev('write', 'start', 1_000, 'b')], now).state).toBe('writing');
  expect(deriveAgentState([ev('ask', 'start', 10_000, 'a')], now).state).toBe('reading');
});
it('sessionOpen até 120 s sem evento', () => {
  expect(deriveAgentState([ev('read', 'end', 119_000, 'a')], now).sessionOpen).toBe(true);
  expect(deriveAgentState([ev('read', 'end', 121_000, 'a')], now).sessionOpen).toBe(false);
});
it('cursorTarget: aberto mostra, some 1,5 s depois do end, sem layerId não mostra', () => {
  const t = { layerId: 't1' };
  expect(cursorTarget([ev('write', 'start', 500, 'a', t)], now)).toEqual(t);
  expect(cursorTarget([ev('write', 'start', 3_000, 'a', t), ev('write', 'end', 1_400, 'a', t)], now)).toEqual(t);
  expect(cursorTarget([ev('write', 'start', 3_000, 'a', t), ev('write', 'end', 1_600, 'a', t)], now)).toBeNull();
  expect(cursorTarget([ev('write', 'start', 500, 'a', { sceneIndex: 0 })], now)).toBeNull();
});
it('mergeEvents: o mesmo lote duas vezes não dobra', () => {
  const batch = [ev('read', 'start', 2_000, 'a'), ev('read', 'end', 1_000, 'a')];
  expect(mergeEvents(mergeEvents([], batch), batch)).toHaveLength(2);
});
```

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/agent-state.test.ts` → FAIL.

- [ ] **Step 3: Implementar as funções puras** em `src/model/agentActivity.ts`.

- [ ] **Step 4: Implementar `src/editor/agentActivity.ts`** e os ganchos: `connectWatch` trata `type === 'activity'`
chamando `onActivity(msg.events)`; `useAgentWatch` passa `(evs) => useAgentActivity.getState().ingest(evs)` e chama
`useAgentActivityFeed(savedDir)`. O backfill usa `GET /api/activity?dir=&since=<Date.now() − 120000>`.

- [ ] **Step 5: Rodar e ver passar** — `npx vitest run tests/unit/agent-state.test.ts tests/unit/browser-safe.test.ts` → PASS; `npm run typecheck`.

- [ ] **Step 6: Commit** — `git commit -m "v1.5 A4: estado do agente no Studio (ocupado, órfão, sessão) a partir da atividade"`

---

### Task 5: Trava enquanto o agente grava (§6.4)

**Files:**
- Modify: `src/state/store.ts` (campos + guarda; gancho pequeno)
- Create: `src/editor/AgentLock.tsx`
- Modify: `src/editor/agentActivity.ts` (`recompute` liga/desliga a trava), `src/editor/agentWatch.ts` (`onExternalChange` chama `markArriving` depois de adotar), `src/editor/AgentPanels.tsx` (`useAgentWatch` instala o aviso), `src/editor/Timeline.tsx` (selo no `tl-toolbar` + classe `arriving` na `layer-bar`)
- Test: `tests/unit/agent-lock.test.ts`, `tests/e2e/agent-lock.spec.ts`

**Interfaces:**
- Consumes: `useAgentActivity`, `useArrivingIds`, `resolveLayerId` (Task 4).
- Produces (`src/state/store.ts`):
  ```ts
  lockedBy: null | 'agent'; unlockedByUser: boolean;
  setAgentLock: (by: null | 'agent') => void; unlockByUser: () => void; resetUnlock: () => void;
  export function isEditLocked(s: Pick<EditorState, 'lockedBy' | 'unlockedByUser'>): boolean; // lockedBy === 'agent' && !unlockedByUser
  export function setLockNotice(fn: (() => void) | null): void;
  ```
  `commit`, `live`, `undo` e `redo` com `isEditLocked(get())` não mudam nada e chamam o aviso — em `commit`/`live` só
  quando a edição mudaria o projeto (`next !== project`), para um clique sem arraste na barra não disparar o toast. `replaceProject`,
  `loadProject`, seleção, tempo e reprodução não passam pela guarda.
- Produces (`src/editor/AgentLock.tsx`): `TimelineLockBadge(): JSX.Element | null` (testid `timeline-lock`, texto
  "Travada enquanto o agente edita", botão `timeline-unlock` "Destravar"); `installLockNotice(): () => void` (toast
  "Travado enquanto o agente edita" com ação "Destravar" → `unlockByUser`; no máximo um a cada 2 s).
- `recompute`: `setAgentLock(state === 'writing' ? 'agent' : null)`; quando `sessionOpen` passa a `false`, `resetUnlock()`
  (o "Destravar" vale até o fim da sessão, 120 s sem atividade).
- `layer-bar` com id em `useArrivingIds()` ganha a classe `arriving` (tracejado com brilho, CSS em `agent.css`; com
  `prefers-reduced-motion`, sem animação).

- [ ] **Step 1: Escrever os testes de unidade que falham** — `tests/unit/agent-lock.test.ts` (usa `useEditor` direto):

```ts
beforeEach(() => { useEditor.getState().loadProject(newProject(), null, null); useEditor.getState().setAgentLock(null); useEditor.getState().resetUnlock(); });
it('travado: commit, live, undo e redo não mudam nada e avisam', () => {
  const notice = vi.fn(); setLockNotice(notice);
  useEditor.getState().commit((p) => { p.name = 'antes'; });
  useEditor.getState().setAgentLock('agent');
  useEditor.getState().commit((p) => { p.name = 'x'; });
  useEditor.getState().live((p) => { p.name = 'y'; });
  useEditor.getState().undo();
  expect(useEditor.getState().project.name).toBe('antes');
  expect(notice).toHaveBeenCalledTimes(3);
});
it('Destravar libera até resetUnlock', () => {
  useEditor.getState().setAgentLock('agent'); useEditor.getState().unlockByUser();
  useEditor.getState().commit((p) => { p.name = 'x'; });
  expect(useEditor.getState().project.name).toBe('x');
  useEditor.getState().resetUnlock();
  useEditor.getState().commit((p) => { p.name = 'z'; });
  expect(useEditor.getState().project.name).toBe('x');
});
it('replaceProject (versão do agente) passa com a trava', () => { /* setAgentLock('agent'); replaceProject({...p, name:'agente'}) → name 'agente' */ });
```

- [ ] **Step 2: Escrever o e2e que falha** — `tests/e2e/agent-lock.spec.ts`. Projeto em `E2E_PROJECTS_DIR` com `exportFixture()`
(camadas `r1`, `e1`, `t1`), aberto como em `tests/e2e/studio-agent-sync.spec.ts` (`openSaved`); o agente é simulado com
`appendActivity(dir, {at: new Date(Date.now() - agoMs).toISOString(), …})`:

```ts
test('escrita trava a edição; seleção e reprodução continuam; Destravar libera', async ({ page }) => {
  appendActivity(dir, ev('write', 'start', 0, 'c1', { layerId: 'r1' }));
  await expect(page.getByTestId('timeline-lock')).toBeVisible();
  await page.evaluate(() => (window as any).__editor.getState().commit((p: any) => { p.name = 'tentei'; }));
  await expect(page.getByTestId('toast')).toContainText('Travado enquanto o agente edita');
  expect(await name(page)).toBe('export-test');
  await page.getByTestId('layer-bar-e1').click();                      // seleção livre
  expect(await selected(page)).toEqual(['e1']);
  await page.getByTestId('timeline-unlock').click();
  await expect(page.getByTestId('timeline-lock')).toHaveCount(0);
  await page.evaluate(() => (window as any).__editor.getState().commit((p: any) => { p.name = 'agora vai'; }));
  expect(await name(page)).toBe('agora vai');
});
test('leitura não trava; start órfão de 31 s atrás não trava', async ({ page }) => {
  appendActivity(dir, ev('read', 'start', 0, 'c1'));
  appendActivity(dir, ev('write', 'start', 31_000, 'c2'));
  await page.waitForTimeout(800);
  await expect(page.getByTestId('timeline-lock')).toHaveCount(0);
});
test('a trava sai sozinha 8 s depois do end', async ({ page }) => {
  appendActivity(dir, ev('write', 'start', 0, 'c1')); appendActivity(dir, ev('write', 'end', 0, 'c1'));
  await expect(page.getByTestId('timeline-lock')).toBeVisible();
  await expect(page.getByTestId('timeline-lock')).toHaveCount(0, { timeout: 12_000 });
});
test('o clipe tocado aparece "chegando" por 1,5 s quando o projeto muda', async ({ page }) => {
  appendActivity(dir, ev('write', 'start', 0, 'c1', { layerId: 'r1' }));
  writeProject(dir, withName(readProject(dir), 'do agente'));
  appendActivity(dir, ev('write', 'end', 0, 'c1', { layerId: 'r1' }));
  await expect(page.getByTestId('layer-bar-r1')).toHaveClass(/arriving/);
  await expect(page.getByTestId('layer-bar-r1')).not.toHaveClass(/arriving/, { timeout: 4_000 });
});
```

- [ ] **Step 3: Rodar e ver falhar** — `npx vitest run tests/unit/agent-lock.test.ts`; `$env:E2E_PORT=5520; npx playwright test tests/e2e/agent-lock.spec.ts` → FAIL.

- [ ] **Step 4: Implementar** store, `AgentLock.tsx`, ganchos em `agentActivity.ts`, `agentWatch.ts`, `AgentPanels.tsx`, `Timeline.tsx`
(no `Timeline.tsx` só: `<TimelineLockBadge />` depois de `timeline-title`, `const arriving = useArrivingIds()` e
`${arriving.includes(l.id) ? 'arriving' : ''}` na classe da `layer-bar`). Criar `src/editor/agent.css` com `.timeline-lock`
e `.layer-bar.arriving` e importá-lo em `AgentLock.tsx`.

- [ ] **Step 5: Rodar e ver passar** — os dois comandos do Step 3 + `$env:E2E_PORT=5520; npx playwright test tests/e2e/studio-agent-sync.spec.ts tests/e2e/timeline-resize.spec.ts` → PASS.

- [ ] **Step 6: Commit** — `git commit -m "v1.5 A5: trava da edição enquanto o agente grava, Destravar e clipe chegando"`

---

### Task 6: Cursor do agente e pinos por estado (§6.5)

**Files:**
- Create: `src/editor/AgentCursor.tsx`, `src/editor/pins.ts`
- Modify: `src/editor/Preview.tsx` (1 elemento antes de `<AnnotationLayer …/>`), `src/editor/RequestsUI.tsx` (`AnnotationLayer`: lista de pinos e `data-status`), `src/editor/agent.css`
- Test: `tests/unit/agent-pins.test.ts`, `tests/e2e/agent-presence.spec.ts`

**Interfaces:**
- Consumes: `useAgentActivity().cursor`, `resolveLayerId` (Task 4).
- Produces:
  - `AgentCursor({ k, cornersOf }: { k: number; cornersOf: (layerId: string) => [number, number][] | null })` — testid
    `agent-cursor`, `data-layer=<id>`; seta violeta (`var(--accent)`) + rótulo "Agente · <nome da camada>"; posição = centro
    dos 4 cantos × `k`; `transition: transform 900ms var(--ease)`; com `prefers-reduced-motion: reduce`, sem transição;
    sem alvo, alvo que não resolve ou camada fora do tempo atual (`cornersOf` → `null`) → não renderiza.
    No `Preview.tsx`: `<AgentCursor k={k} cornersOf={(id) => { const a = active.find((x) => x.layer.id === id); return a ? markerCorners(a.layer, a.localT) : null; }} />`.
  - `src/editor/pins.ts`:
    ```ts
    export type PinStatus = 'rascunho' | 'pendente' | 'em_andamento' | 'feito' | 'recusado';
    export const PIN_SETTLED_MS = 3_000;
    export function trackSettled(prev: AgentRequest[], next: AgentRequest[], settled: Map<string, number>, now: number): Map<string, number>;
    // anota o instante em que o Studio VIU um pedido aberto virar feito/recusado (quem já chega fechado não entra)
    export function visiblePins(sent: AgentRequest[], settled: Map<string, number>, now: number): { r: AgentRequest; status: PinStatus }[];
    // abertos sempre; feito/recusado só se settled + 3000 > now
    ```
  - `AnnotationLayer`: `g[data-testid="annotation"]` ganha `data-status` (rascunho para os rascunhos); classes
    `pin-open` (contorno), `pin-work` (cheio, pulsa), `pin-done` (verde, ✓), `pin-no` (vermelho, ×); um timer re-renderiza
    no próximo vencimento.

- [ ] **Step 1: Escrever os testes de unidade que falham** — `tests/unit/agent-pins.test.ts`:

```ts
it('aberto aparece; feito que o Studio viu virar aparece por 3 s', () => {
  const open = req('a', 'em_andamento'); const done = req('a', 'feito');
  const settled = trackSettled([open], [done], new Map(), 1_000);
  expect(visiblePins([done], settled, 3_999).map((p) => p.status)).toEqual(['feito']);
  expect(visiblePins([done], settled, 4_001)).toEqual([]);
});
it('pedido que já chegou fechado não aparece', () => {
  const settled = trackSettled([], [req('b', 'recusado')], new Map(), 1_000);
  expect(visiblePins([req('b', 'recusado')], settled, 1_001)).toEqual([]);
});
it('pendente e em_andamento sempre', () => {
  expect(visiblePins([req('a', 'pendente'), req('b', 'em_andamento')], new Map(), 0).map((p) => p.status)).toEqual(['pendente', 'em_andamento']);
});
```

- [ ] **Step 2: Escrever o e2e que falha** — `tests/e2e/agent-presence.spec.ts` (mesmo projeto da Task 5):

```ts
test('cursor desliza até a camada que o agente edita e some 1,5 s depois do end', async ({ page }) => {
  await page.evaluate(() => (window as any).__editor.getState().selectLayers(['t1']));
  const box = (await page.locator('.sel-box').boundingBox())!;
  appendActivity(dir, ev('write', 'start', 0, 'c1', { layerId: 't1' }));
  const cur = page.getByTestId('agent-cursor');
  await expect(cur).toContainText('Agente · Título');
  await page.waitForTimeout(1_000);                                     // 900 ms de deslize
  const c = (await cur.locator('svg').boundingBox())!;                  // ponta da seta
  expect(Math.abs(c.x - (box.x + box.width / 2))).toBeLessThan(12);
  expect(Math.abs(c.y - (box.y + box.height / 2))).toBeLessThan(12);
  appendActivity(dir, ev('write', 'end', 0, 'c1', { layerId: 't1' }));
  await expect(cur).toHaveCount(0, { timeout: 4_000 });
});
test('sem alvo não há cursor; reduced motion salta', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  appendActivity(dir, ev('write', 'start', 0, 'c1'));
  await page.waitForTimeout(800);
  await expect(page.getByTestId('agent-cursor')).toHaveCount(0);
  appendActivity(dir, ev('write', 'start', 0, 'c2', { layerId: 'r1' }));
  await expect(page.getByTestId('agent-cursor')).toHaveCSS('transition-duration', '0s');
});
test('pinos por estado: pendente → em_andamento → feito some em 3 s', async ({ page }) => {
  const [r] = addRequests(dir, [{ kind: 'point', text: 'aqui', time: 0, points: [[0.5, 0.5]] }]);
  const pin = page.locator('g[data-testid="annotation"][data-kind="point"]');
  await expect(pin).toHaveAttribute('data-status', 'pendente', { timeout: 5_000 });
  replyRequests(dir, [r.id], 'vou fazer');
  await expect(pin).toHaveAttribute('data-status', 'em_andamento', { timeout: 5_000 });
  markRequestsDone(dir, [r.id]);
  await expect(pin).toHaveAttribute('data-status', 'feito', { timeout: 5_000 });
  await expect(pin).toHaveCount(0, { timeout: 5_000 });
});
```

- [ ] **Step 3: Rodar e ver falhar** — `npx vitest run tests/unit/agent-pins.test.ts`; `$env:E2E_PORT=5520; npx playwright test tests/e2e/agent-presence.spec.ts` → FAIL.

- [ ] **Step 4: Implementar** `pins.ts`, `AgentCursor.tsx`, o gancho no `Preview.tsx` e a troca no `AnnotationLayer`
(`sent.filter(isOpen)` → `visiblePins(sent, settled, Date.now())`, com `settled` num `useRef` atualizado por `trackSettled`
quando `sent` muda).

- [ ] **Step 5: Rodar e ver passar** — os comandos do Step 3 + `$env:E2E_PORT=5520; npx playwright test tests/e2e/agent-requests.spec.ts tests/e2e/stage-interactions.spec.ts` → PASS.

- [ ] **Step 6: Commit** — `git commit -m "v1.5 A6: cursor do agente no palco e pinos com estilo por estado"`

---

### Task 7: Aba Agente (§6.2)

**Files:**
- Create: `src/editor/AgentTab.tsx`
- Modify: `src/editor/App.tsx` (4ª aba; gancho pequeno), `src/editor/RequestsUI.tsx` (exportar `QuestionCardView` e `SentRow`, sem mudar o que renderizam), `src/editor/agent.css`
- Test: `tests/e2e/agent-tab.spec.ts`

**Interfaces:**
- Consumes: `useAgentActivity` (Task 4), `useRequests`, `isOpen`, `QuestionCardView`, `SentRow` (existentes).
- Produces:
  - `AgentTab(): JSX.Element` — raiz `data-testid="agent-tab"`; de cima para baixo: `AgentStatusCard`, perguntas abertas
    (`QuestionCardView`), pedidos agrupados, e o encaixe `{/* rodadas: Task 10 */}` onde a Task 10 põe `<AgentRounds />`.
  - `AgentStatusCard` — `data-testid="agent-status"`, `data-state=<AgentState>`; classe `pulse` quando não `idle`. Texto:
    `writing` → "Agente editando · <camada>" (sem alvo resolvido: "Agente editando"); `reading` → "Agente lendo o projeto";
    `rendering` → "Agente renderizando"; `idle` → "Agente parado". Subtítulo (`<small>`): o texto do primeiro pedido de
    `requestIds` do evento mais novo, se houver.
  - Pedidos: `<details data-testid="agent-requests-group" data-group=…>` na ordem `fazendo` (em_andamento), `na-fila`
    (pendente), `feitos` (feito), `recusados` (recusado); cada um com contagem no `summary`; `feitos` começa recolhido, os
    outros abertos; grupo vazio não aparece; linhas = `SentRow` (motivo da recusa e `thread` já vêm dele).
  - `AgentTabBadge(): JSX.Element | null` — `<i className="count-badge" data-testid="left-tab-agent-badge">` com
    `sent.filter(isOpen).length + questions.length`; nada quando 0.
  - `App.tsx`: `leftTab: 'structure' | 'library' | 'review' | 'agent'`; botão `left-tab-agent` "Agente" + `<AgentTabBadge />`;
    título do painel "Agente" (ícone `comment`); `{leftTab === 'agent' && <PanelBoundary name="Agente"><AgentTab /></PanelBoundary>}`.

- [ ] **Step 1: Escrever o e2e que falha** — `tests/e2e/agent-tab.spec.ts`:

```ts
test('Estrutura continua padrão; badge = pedidos abertos + perguntas abertas', async ({ page }) => {
  addRequests(dir, [pointReq('um'), pointReq('dois')]);
  askUser(dir, [{ text: 'Qual cor?', options: [{ label: 'azul' }, { label: 'verde' }] }]);
  await openSaved(page, dir);
  await expect(page.getByTestId('layers')).toBeVisible();
  await expect(page.getByTestId('left-tab-agent-badge')).toHaveText('3', { timeout: 5_000 });
});
test('status ao vivo e pedidos por estado', async ({ page }) => {
  const [a, b, c, d] = addRequests(dir, [pointReq('a'), pointReq('b'), pointReq('c'), pointReq('d')]);
  replyRequests(dir, [a.id], 'fazendo'); markRequestsDone(dir, [c.id]); declineRequests(dir, [d.id], 'fora do escopo');
  await openSaved(page, dir);
  await page.getByTestId('left-tab-agent').click();
  const tab = page.getByTestId('agent-tab');
  await expect(tab.getByTestId('agent-status')).toHaveAttribute('data-state', 'idle');
  await expect(tab.getByTestId('agent-requests-group')).toHaveCount(4, { timeout: 5_000 });
  expect(await tab.getByTestId('agent-requests-group').evaluateAll((els) => els.map((e) => e.getAttribute('data-group')))).toEqual(['fazendo', 'na-fila', 'feitos', 'recusados']);
  await expect(tab.locator('[data-group="recusados"]').getByTestId('request-declined')).toHaveText('Recusado: fora do escopo');
  appendActivity(dir, ev('write', 'start', 0, 'c1', { layerId: 't1' }));
  await expect(tab.getByTestId('agent-status')).toHaveAttribute('data-state', 'writing');
  await expect(tab.getByTestId('agent-status')).toContainText('Agente editando · Título');
});
test('responder a pergunta pela aba; o popover de pedidos continua', async ({ page }) => {
  askUser(dir, [{ text: 'Qual cor?', options: [{ label: 'azul' }, { label: 'verde' }] }]);
  await openSaved(page, dir);
  await page.getByTestId('left-tab-agent').click();
  const tab = page.getByTestId('agent-tab');
  await tab.getByTestId('question-option').first().click();
  await tab.getByTestId('question-send').click();
  await expect(tab.getByTestId('question-card')).toHaveCount(0);
  await page.getByTestId('requests-button').click();
  await expect(page.getByTestId('requests-panel')).toBeVisible();
});
```
Com `AGENT_SHOTS=<pasta>`, o teste também salva a aba em
claro e escuro (`page.screenshot`), como o `B1_SHOTS` de `studio-agent-sync.spec.ts`.

- [ ] **Step 2: Rodar e ver falhar** — `$env:E2E_PORT=5520; npx playwright test tests/e2e/agent-tab.spec.ts` → FAIL.

- [ ] **Step 3: Implementar** `AgentTab.tsx`, os ganchos em `App.tsx` e as exportações de `RequestsUI.tsx`. Estilos (cartão de
status, `.pulse`, grupos) em `agent.css`, nos tokens da fase 1, conforme o mock ★1.

- [ ] **Step 4: Rodar e ver passar** — Step 2 + `$env:E2E_PORT=5520; npx playwright test tests/e2e/studio.spec.ts tests/e2e/library-review.spec.ts tests/e2e/agent-requests.spec.ts` → PASS.
Rodar uma vez com `AGENT_SHOTS` e **ler as imagens** (claro e escuro): as 4 abas cabem sem quebrar a linha.

- [ ] **Step 5: Commit** — `git commit -m "v1.5 A7: aba Agente com status ao vivo, perguntas e pedidos por estado"`

---

### Task 8: Histórico — desfazer uma mudança, autor do restore e `undo_round` do agente (§6.3)

**Files:**
- Modify: `src/node/history.ts`, `mcp/server.ts` (ação `undo_round` do `project_history` + descrição)
- Test: `tests/unit/history-revert.test.ts`; acrescentar casos em `tests/unit/history.test.ts` (bloco `project_history no MCP`)

**Interfaces:**
- Consumes: `LayerChange.sceneId`, `annotateEntry` devolvendo mudanças (Task 2).
- Produces (`src/node/history.ts`):
  ```ts
  export class HistoryConflict extends ProjectError { readonly kind = 'conflict'; constructor(message: string, public hint: string) }
  export function restoreHistory(dir: string, id: string, author: Author = 'agente'): { restored: HistoryEntry; undoId: string | null };
  export function undoRound(dir: string, opts?: { force?: boolean; by?: Author }): { restored: HistoryEntry; undoId: string | null };
  export function nextPointId(dir: string, id: string): string | null;     // o ponto seguinte (cronológico), qualquer autor
  export function stateAfter(dir: string, id: string): unknown | null;     // projeto logo depois da gravação do ponto `id`
  export const REVERT_LABEL = 'desfazer mudança ';
  export function revertLayerChange(dir: string, roundIds: string[], layer: { sceneId: string; layerId: string }): { project: Project; undoId: string | null };
  ```
  - `restoreHistory` passa `author` ao `snapshotBeforeWrite` do ponto "antes de voltar para".
  - `undoRound`: sem `by`, igual a hoje. `by: 'agente'`: rodada mais nova com autor `humano` → sem `force` lança
    `HistoryConflict('o humano mexeu no projeto depois da sua última rodada', 'o humano mexeu depois; use project_history restore')`;
    com `force`, volta ao `first` da rodada mais nova que não é `humano`. `by: 'humano'`: a rodada mais nova, conferência de
    versão de hoje, `restoreHistory(…, 'humano')`.
  - `stateAfter(id)`: (a) `projectVersion` atual === `afterVersion` do ponto → o projeto atual; (b) `recallVersion(afterVersion)`
    (o `writeProject` já guarda a versão gravada); (c) o projeto do `nextPointId`; (d) `null`.
  - `revertLayerChange` — `before` = projeto do ponto `roundIds[0]`; `after` = `stateAfter(roundIds.at(-1))`; `current` = `project.json`.
    Camada pelo `sceneId` + `layerId` em cada um (`B`, `A`, `C`). Recusas (`HistoryConflict`, nada é gravado):
    - `after === null` → "não sei como a camada ficou depois da rodada", dica "use Voltar até aqui".
    - `JSON(A) !== JSON(C)` (inclusive um existir e o outro não) → "a camada mudou depois da rodada", dica "use Voltar até aqui".
    - cena ausente em `current` → "a cena não existe mais", dica "desfaça a rodada inteira".
    - dependentes → dica "desfaça a rodada inteira": remover (`B` ausente) com outra camada de `current` usando-a em
      `parent` ou `matte.layer`; recolocar/trocar por `B` quando `B.parent`/`B.matte.layer` aponta para camada ausente na cena,
      `B.props.compId` ausente em `current.comps` ou `B.props.assetId` ausente em `current.assets`.
    - Sem recusa: `B` ausente → remove de `current`; `C` ausente → insere `B` no índice que tinha em `before` (limitado ao
      tamanho da lista); senão troca `C` por `B` no mesmo índice. Grava: `snapshotBeforeWrite(dir, \`${REVERT_LABEL}${B?.name ?? A?.name} · ${sceneId}/${layerId} · rodada ${roundIds[0]}\`, Date.now(), 'humano')`,
      `writeProject`, `annotateEntry`. Devolve o projeto gravado e o id do ponto.
- Produces (`mcp/server.ts`): `undoRound(dir, { force, by: 'agente' })`; `HistoryConflict` → `refuse('conflict', e.message, e.hint)`;
  descrição de `undo_round`: "desfaz a sua rodada mais nova — recusa (conflict) se alguém mexeu depois, inclusive se o humano
  desfez ou voltou algo no Studio (aí use restore de um ponto)".

- [ ] **Step 1: Escrever os testes que falham** — `tests/unit/history-revert.test.ts`. Helper `agentRound(dir, mutate, at)` =
`snapshotBeforeWrite(dir, 'project_write', at, 'agente')` + `writeProject` + `annotateEntry`. Projeto com cena `s1` e
camadas `L1` (Título), `L2` (Fundo):

```ts
it('alterada: volta a camada como estava e mantém o resto da rodada', () => {
  const ids = [agentRound(dir, (p) => { layer(p, 'L1').x = 40; layer(p, 'L2').opacity = 0.5; }, t0)];
  revertLayerChange(dir, ids, { sceneId: 's1', layerId: 'L1' });
  const p = readProject(dir);
  expect(layer(p, 'L1').x).toBe(0); expect(layer(p, 'L2').opacity).toBe(0.5);
  expect(listHistory(dir)[0]).toMatchObject({ author: 'humano' });
  expect(listHistory(dir)[0].label.startsWith('desfazer mudança ')).toBe(true);
});
it('adicionada: remove', () => { /* rodada põe L3 → revert → L3 ausente */ });
it('removida: reinsere na mesma posição', () => { /* rodada tira L1 (índice 0) → revert → layers[0].id === 'L1' */ });
it('conflito: a camada mudou depois da rodada', () => {
  const ids = [agentRound(dir, (p) => { layer(p, 'L1').x = 40; }, t0)];
  writeProject(dir, mutate(readProject(dir), (p) => { layer(p, 'L1').x = 99; }));
  expect(() => revertLayerChange(dir, ids, { sceneId: 's1', layerId: 'L1' })).toThrow(HistoryConflict);
  expect(layer(readProject(dir), 'L1').x).toBe(99);
});
it('dependentes: recusa com a dica de desfazer a rodada inteira', () => {
  const ids = [agentRound(dir, (p) => { addLayer(p, 'L3'); addLayer(p, 'L4', { parent: 'L3' }); }, t0)];
  try { revertLayerChange(dir, ids, { sceneId: 's1', layerId: 'L3' }); expect.fail(); }
  catch (e) { expect((e as HistoryConflict).hint).toContain('desfaça a rodada inteira'); }
});
it('mudança em outra camada depois da rodada não impede', () => { /* depois da rodada, Studio muda L2 → revert de L1 passa */ });
it('cena removida: recusa', () => { /* rodada não mexe; depois a cena s1 some do current (projeto com 2 cenas) → HistoryConflict */ });
it('restore do Studio grava o ponto com autor humano', () => { restoreHistory(dir, ids[0], 'humano'); expect(listHistory(dir)[0].author).toBe('humano'); });
it('undoRound by agente: rodada humano depois → conflito com a dica; force volta a rodada do agente', () => {
  const ids = [agentRound(dir, (p) => { p.name = 'agente'; layer(p, 'L1').x = 40; }, t0)];
  revertLayerChange(dir, ids, { sceneId: 's1', layerId: 'L1' });          // rodada humano depois da do agente
  expect(() => undoRound(dir, { by: 'agente' })).toThrow(/humano mexeu/);
  undoRound(dir, { by: 'agente', force: true });
  expect(readProject(dir).name).toBe('Original'); expect(layer(readProject(dir), 'L1').x).toBe(0);
});
```
E em `tests/unit/history.test.ts` (MCP): depois de um `restoreHistory(dir, id, 'humano')`, `project_history {action:'undo_round'}`
devolve texto começando com `Recusado (conflict):` e contendo `o humano mexeu depois; use project_history restore`.

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/history-revert.test.ts tests/unit/history.test.ts` → FAIL.

- [ ] **Step 3: Implementar** em `src/node/history.ts` e o gancho em `mcp/server.ts`.

- [ ] **Step 4: Rodar e ver passar** — Step 2 + `npx vitest run tests/unit/mcp-envelope.test.ts tests/unit/project-diff.test.ts` → PASS.

- [ ] **Step 5: Commit** — `git commit -m "v1.5 A8: desfazer uma mudança (revertLayerChange), restore com autor e undo_round do agente respeita o humano"`

---

### Task 9: Sessões do agente e rotas do Studio (§6.1 sessão, §6.3 servidor)

**Files:**
- Create: `src/node/agentSessions.ts`, `server/agent.ts`
- Modify: `server/app.ts` (1 linha: `registerAgentRoutes(app)` junto do `registerWatch`), `server/watch.ts` (`/api/history/restore` passa `'humano'`)
- Test: `tests/unit/agent-sessions.test.ts`, `tests/unit/agent-routes.test.ts`

**Interfaces:**
- Consumes: `readActivity`, `splitSessions`, `groupPhases` (Task 1), `listHistory`, `historyProject`, `nextPointId`,
  `stateAfter`, `revertLayerChange`, `undoRound`, `HistoryConflict`, `REVERT_LABEL` (Task 8), `markOwnWrite` (`server/watch.ts`).
- Produces (`src/node/agentSessions.ts`):
  ```ts
  export interface SessionChange {
    n: number; sceneId?: string; scene: string; layerId?: string; layerName?: string; kinds: ChangeKind[];
    pointId: string;          // ponto tirado antes da última gravação da sessão que mexeu nessa camada
    afterId: string | null;   // nextPointId(pointId): o estado logo depois dela (null = é o projeto atual)
    start: number;            // segundo absoluto onde a camada começa (cena.start + camada.start)
    time: number;             // tempo da prévia: start + min(duração/2, 1)
    undoneBy?: string;        // ponto humano posterior que desfez esta camada desta sessão
  }
  export interface WentBack { text: string; goId: string | null; goLabel: string }
  export interface AgentSession {
    id: string;               // `ses-<ms do início>`
    startAt: string; endAt: string; author: Author;
    n?: number;               // "Rodada N" — só sessões com ids, a mais antiga = 1
    phases: ActivityPhase[];  // [] quando montada só do histórico
    ids: string[];            // pontos (antigo → novo); [] = "Só olhou e renderizou"
    changes: SessionChange[];
    wentBack?: WentBack;      // sessão que é só um "antes de voltar para …"
  }
  export function listSessions(dir: string, gapMs?: number): AgentSession[];   // da mais nova para a mais antiga
  ```
  Algoritmo (`listSessions`):
  1. `events = readActivity(dir)`; blocos = `splitSessions(events, gapMs)`; cada bloco é uma sessão `author:'agente'` com `phases = groupPhases(bloco)`.
  2. Pontos (`listHistory(dir)` invertido, antigo → novo) por tipo:
     - rótulo começando com `antes de voltar para ` (qualquer autor) → sessão própria com `wentBack` (passo 4), sem `n`;
     - autor `humano` com rótulo `REVERT_LABEL` → não vira sessão; marca `undoneBy` na mudança `(sceneId, layerId)` da sessão cujo `ids[0]` está no rótulo;
     - os demais → entram no bloco de atividade cujo intervalo `[startAt − 1 s, endAt + 1 s]` contém o `at`; os que não
       couberem em nenhum se agrupam como no `listRounds` (mesmo autor, ≤ `gapMs`) em sessões só do histórico (`phases: []`).
  3. Mudanças de uma sessão: para cada ponto, `entry.changes` (ou, sem anotação, `diffProjects(ponto, stateAfter(ponto))`);
     junta por `(sceneId ?? scene, layerId)`, une os `kinds`, guarda o último `pointId`; numera `n` na ordem da primeira
     aparição. `start`/`time` vêm do projeto `afterId` (ou do atual), e do projeto do ponto se a camada não existe mais;
     mudança de cena (sem `layerId`) usa a cena.
  4. `wentBack` do ponto "antes de voltar para X" (texto começa com "Você" se autor `humano`, "O agente" senão):
     - X é o `afterId` da última mudança da rodada N → `"Você voltou até a rodada N"`, `goLabel` `"ir para a N+1"`, `goId` =
       `afterId` da última mudança da rodada N+1 (sem N+1: `goId` = o próprio ponto, `goLabel` "Refazer");
     - X é o `ids[0]` da rodada N → `"Você voltou para antes da rodada N"`, `goId` = o próprio ponto, `goLabel` "Refazer";
     - senão → `"Você voltou a um ponto anterior"`, `goId` = o próprio ponto, `goLabel` "Refazer".
  5. Numera `n` nas sessões com `ids` (antiga = 1) e devolve da mais nova para a mais antiga.
- Produces (`server/agent.ts`): `export function registerAgentRoutes(app: Express): void` com
  - `GET /api/agent/sessions?dir=` → `{ sessions: AgentSession[] }`
  - `GET /api/history/project?dir=&id=` → `{ project }` ou 404 `{ error }`
  - `POST /api/history/undo-round {dir, force?}` → `undoRound(dir, {force, by:'humano'})`
  - `POST /api/history/revert-change {dir, ids, sceneId, layerId}` → `revertLayerChange`
  - Sucesso das duas: `markOwnWrite(dir)` e `{ ok: true, dir, project: readProject(dir), undoId }`. `HistoryConflict` →
    200 `{ ok:false, kind:'conflict', reason: e.message, hint: e.hint }`; `ConflictError` (versão) → 200
    `{ ok:false, kind:'conflict', reason: e.message, hint: 'desfazer mesmo assim apaga o que mudou depois da rodada' }`;
    outro erro → 400 `{ error }`.

- [ ] **Step 1: Escrever os testes que falham** — `tests/unit/agent-sessions.test.ts` (atividade e pontos com `at` controlado:
`appendActivity` com `at` explícito e `snapshotBeforeWrite(dir, label, ms, author)`):

```ts
it('atividade + 2 gravações no mesmo intervalo = 1 sessão com fases, ids e mudanças numeradas', () => {
  // t0: read start/end; t0+5s: write (ponto P1 muda L1.x); t0+20s: write (ponto P2 muda L2 e L1)
  const [s] = listSessions(dir);
  expect(s).toMatchObject({ author: 'agente', n: 1, ids: [P1, P2] });
  expect(s.phases.map((p) => p.label)).toEqual(['Olhou o projeto', 'Escreveu na timeline']);
  expect(s.changes.map((c) => [c.n, c.layerId, c.pointId])).toEqual([[1, 'L1', P2], [2, 'L2', P2]]);
  expect(s.changes[0].afterId).toBeNull();
});
it('pausa ≥ 120 s: duas sessões, a mais nova primeiro, n 2 e 1', () => { /* … */ });
it('sessão só de leitura/render: ids [] e changes []', () => { /* só eventos read/render → ids [], sem n */ });
it('ponto sem atividade vira sessão só do histórico', () => { /* snapshot sem activity → phases [], n 1 */ });
it('desfazer mudança do humano marca undoneBy', () => { /* revertLayerChange(L1) → changes[L1].undoneBy === id do ponto humano */ });
it('voltar até o fim da rodada 1 marca "Você voltou até a rodada 1 · ir para a 2"', () => {
  // rodadas 1 e 2; restoreHistory(dir, lastChangeOfRound1.afterId, 'humano')
  const marker = listSessions(dir).find((s) => s.wentBack)!;
  expect(marker.wentBack).toMatchObject({ text: 'Você voltou até a rodada 1', goLabel: 'ir para a 2' });
});
```
`tests/unit/agent-routes.test.ts` (Express mínimo: `express()`, `express.json()`, `registerAgentRoutes(app)`, `listen(0)`, `fetch`):
```ts
it('sessions devolve a lista', async () => { expect((await get('/api/agent/sessions?dir=…')).sessions).toHaveLength(1); });
it('revert-change: sucesso devolve ok, projeto e undoId; conflito devolve 200 ok:false kind conflict com hint', async () => { /* … */ });
it('undo-round: grava ponto humano', async () => { /* listHistory(dir)[0].author === 'humano' */ });
it('history/project: id inexistente → 404', async () => { /* … */ });
```

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/agent-sessions.test.ts tests/unit/agent-routes.test.ts` → FAIL.

- [ ] **Step 3: Implementar** `src/node/agentSessions.ts`, `server/agent.ts`, a linha no `server/app.ts` e o `'humano'` no restore de `server/watch.ts`.

- [ ] **Step 4: Rodar e ver passar** — Step 2 + `npx vitest run tests/unit/history.test.ts tests/unit/watch.test.ts`; `npm run typecheck` → PASS.

- [ ] **Step 5: Commit** — `git commit -m "v1.5 A9: sessões do agente (atividade + histórico) e rotas de rodadas, desfazer mudança e prévia"`

---

### Task 10: Rodadas na aba Agente — fases, mudanças, Mostrar, desfazer, Voltar até aqui, prévia (§6.3)

**Files:**
- Create: `src/editor/AgentRounds.tsx`, `src/editor/agentRounds.ts`, `src/editor/roundPreview.ts`
- Modify: `src/editor/AgentTab.tsx` (põe `<AgentRounds />` no encaixe), `src/editor/agentWatch.ts` (exportar `adopt`), `src/editor/agent.css`
- Test: `tests/unit/round-preview.test.ts`, `tests/e2e/agent-rounds.spec.ts`

**Interfaces:**
- Consumes: rotas e tipos da Task 9 (`import type { AgentSession, SessionChange } from '../node/agentSessions'`),
  `goToRequest` (`agentRequests.ts`: seleciona a camada e leva a agulha), `adopt`, `useAgentActivity` (Task 4), `renderFrame`, `assets`.
- Produces:
  - `src/editor/agentRounds.ts`:
    ```ts
    export type ActionResult = { ok: true; project: Project; undoId: string | null } | { ok: false; kind: 'conflict'; reason: string; hint: string };
    export function fetchSessions(dir: string): Promise<AgentSession[]>;
    export function runAgentAction(run: () => Promise<ActionResult>, opts?: { onConflict?: (r: Extract<ActionResult, { ok: false }>) => Promise<boolean> }): Promise<boolean>;
    export function undoChange(s: AgentSession, c: SessionChange): Promise<boolean>;  // POST /api/history/revert-change
    export function backTo(id: string): Promise<boolean>;                              // POST /api/history/restore (já existe)
    export function undoSession(): Promise<boolean>;                                   // POST /api/history/undo-round; conflito → confirma → force
    export function historyProjectCached(dir: string, id: string): Promise<unknown | null>; // cache por id
    ```
    `runAgentAction`: com `dirty`, `dialog.choose({ title: 'Há alterações não salvas' … }, [{ value: 'save', label: 'Salvar e continuar' }, { value: 'discard', label: 'Descartar', danger: true }])`;
    `null` (cancelar/Esc) → não faz nada; `save` → `saveProject()` antes. Sucesso → `adopt(project)` (um passo do Ctrl+Z
    local), `useAgentSync.setConflict(false)`, toast `ok`, recarrega as sessões. Conflito sem `onConflict` → toast `error`
    com `reason` e `hint`.
  - `src/editor/roundPreview.ts`: `export function previewProject(raw: unknown, liveAssetIds: ReadonlySet<string>): Project | null` —
    `parseProject` (falha → `null`); cada camada `image`/`video` cujo `props.assetId` não está em `liveAssetIds` vira um
    retângulo cinza `#8a8a8a` do mesmo tamanho e posição, e ganha logo acima uma camada de texto com o nome do asset
    (`asset.name ?? assetId`, branco, tamanho = 6 % da altura do quadro). Só para a prévia: nunca gravado.
  - `AgentRounds()` — `data-testid="agent-rounds-list"`; uma `section data-testid="agent-session"` por sessão, cabeçalho
    "Rodada N · <há quanto tempo> · K mudanças" (sessão aberta: "Rodada N · agora" + `.pulse`), ou "Só olhou e renderizou"
    (`agent-session-readonly`) quando `ids` vazio; fases (`agent-phase`, rótulo + " · 1 passo" / " · N passos"; fase aberta com
    `activeLabel`); botão `agent-session-undo` "Desfazer rodada" só na sessão com `ids` mais nova, se o autor não é `humano`
    e ela é a mais nova de todas; marca `agent-wentback` com `wentBack.text` + link (`agent-wentback-go`, `goLabel`) que chama `backTo(goId)`.
    Mudanças: `li data-testid="agent-change" data-layer=<layerId> data-undone=<bool>` com número, nome + tipos, e ações
    `agent-change-show` (Mostrar → `goToRequest({ time: c.start, layerId: c.layerId })`), `agent-change-undo` (Desfazer →
    `undoChange`), `agent-change-restore` "Voltar até aqui" (`backTo(c.afterId)`, só quando `afterId`); desfeita (`undoneBy`)
    mostra riscado e só "Refazer" (`agent-change-redo` → `backTo(c.undoneBy)`, só se `undoneBy` é o ponto mais novo do histórico).
    Prévia: passar o mouse 200 ms numa mudança abre `canvas data-testid="agent-change-preview"` (largura 160 px) com
    `renderFrame(previewProject(historyProjectCached(afterId) ?? projeto atual, ids dos assets atuais), c.time, ctx, 160 / width)`;
    legenda "Como estava depois da mudança N · <t> s"; projeto ilegível → "Prévia indisponível".
  - Recarrega a lista: ao montar, no `changed` do vigia, quando a atividade traz eventos (debounce 500 ms) e depois de cada ação.

- [ ] **Step 1: Escrever o teste de unidade que falha** — `tests/unit/round-preview.test.ts`:

```ts
it('asset que sumiu vira retângulo cinza com o nome', () => {
  const p = previewProject(projectWithImage('logo', 'logo.png'), new Set())!;
  const layers = p.scenes[0].layers;
  expect(layers.find((l) => l.id === 'img')).toMatchObject({ type: 'shape', props: { color: '#8a8a8a' } });
  expect(layers.some((l) => l.type === 'text' && l.props.content === 'logo.png')).toBe(true);
});
it('asset que existe fica como está; projeto inválido → null', () => {
  expect(previewProject(projectWithImage('logo', 'logo.png'), new Set(['logo']))!.scenes[0].layers.find((l) => l.id === 'img')!.type).toBe('image');
  expect(previewProject({ nope: 1 }, new Set())).toBeNull();
});
```

- [ ] **Step 2: Escrever o e2e que falha** — `tests/e2e/agent-rounds.spec.ts`. Antes de abrir: atividade de leitura + escrita com
`appendActivity` (`at` = agora − 30 s … agora − 20 s) e, no meio, uma gravação do agente
(`snapshotBeforeWrite(dir, 'project_write', Date.now() - 25_000, 'agente')` + `writeProject` mudando `r1.x` para 700 e o texto de `t1` para `'Novo'` + `annotateEntry`):

```ts
test('rodada com fases e mudanças; Mostrar; prévia ao passar o mouse', async ({ page }) => {
  await openAgentTab(page, dir);
  const s = page.getByTestId('agent-session');
  await expect(s).toHaveCount(1);
  await expect(s).toContainText('Rodada 1');
  await expect(s.getByTestId('agent-phase')).toHaveText([/Olhou o projeto · 1 passo/, /Escreveu na timeline · 1 passo/]);
  await expect(s.getByTestId('agent-change')).toHaveCount(2);
  await s.locator('[data-layer="r1"]').getByTestId('agent-change-show').click();
  expect(await selected(page)).toEqual(['r1']);
  expect(await time(page)).toBe(0);
  await s.locator('[data-layer="t1"]').hover();
  await expect(page.getByTestId('agent-change-preview')).toBeVisible({ timeout: 2_000 });
});
test('desfazer uma mudança: só aquela camada volta; vira um passo do Ctrl+Z; ponto humano', async ({ page }) => {
  await openAgentTab(page, dir);
  const past = await pastLen(page);
  await page.locator('[data-testid="agent-change"][data-layer="r1"]').getByTestId('agent-change-undo').click();
  await expect.poll(() => layerOnDisk(dir, 'r1').x).toBe(960);
  expect(layerOnDisk(dir, 't1').props.content).toBe('Novo');
  await expect(page.locator('[data-testid="agent-change"][data-layer="r1"]')).toHaveAttribute('data-undone', 'true');
  expect(await pastLen(page)).toBe(past + 1);
  expect(listHistory(dir)[0].author).toBe('humano');
});
test('Studio sujo: cancelar não toca no disco', async ({ page }) => {
  await openAgentTab(page, dir);
  await page.evaluate(() => (window as any).__editor.getState().commit((p: any) => { p.name = 'minha'; }));
  const before = fs.readFileSync(path.join(dir, 'project.json'), 'utf8');
  await page.locator('[data-testid="agent-change"][data-layer="r1"]').getByTestId('agent-change-undo').click();
  await page.keyboard.press('Escape');
  expect(fs.readFileSync(path.join(dir, 'project.json'), 'utf8')).toBe(before);
  expect(await dirty(page)).toBe(true);
});
test('desfazer a rodada volta tudo e marca a volta', async ({ page }) => {
  await openAgentTab(page, dir);
  await page.getByTestId('agent-session-undo').click();
  await expect.poll(() => layerOnDisk(dir, 't1').props.content).toBe('One clear view.');
  await expect(page.getByTestId('agent-wentback')).toContainText('Você voltou para antes da rodada 1');
});
test('sessão só de leitura', async ({ page }) => { /* só atividade read+render, sem ponto → agent-session-readonly 'Só olhou e renderizou', sem agent-change */ });
```
O diálogo antigo continua: no mesmo arquivo, `projectMenu(page, 'Rodadas do agente')` mostra `agent-round` e `agent-round-restore`.

- [ ] **Step 3: Rodar e ver falhar** — `npx vitest run tests/unit/round-preview.test.ts`; `$env:E2E_PORT=5520; npx playwright test tests/e2e/agent-rounds.spec.ts` → FAIL.

- [ ] **Step 4: Implementar** `roundPreview.ts`, `agentRounds.ts`, `AgentRounds.tsx`, o encaixe no `AgentTab.tsx` e o `export` de `adopt`.

- [ ] **Step 5: Rodar e ver passar** — Step 3 + `$env:E2E_PORT=5520; npx playwright test tests/e2e/studio-agent-sync.spec.ts tests/e2e/agent.spec.ts tests/e2e/agent-tab.spec.ts` → PASS.
Com `AGENT_SHOTS`, capturar a aba com uma rodada e a prévia aberta (claro e escuro) e **ler as imagens** contra o mock ★2.

- [ ] **Step 6: Commit** — `git commit -m "v1.5 A10: rodadas por fase na aba Agente com Mostrar, desfazer mudança, Voltar até aqui e prévia"`

---

### Task 11: Guia, índice e verificação completa

**Files:**
- Modify: `docs/guide/studio-agente.md` (seção nova), `docs/AGENT_GUIDE.md` (só a linha `studio-agente` do índice de referências)
- Test: `tests/unit/guide.test.ts` (já existe; roda)

**Interfaces:**
- Consumes: tudo acima. Nenhuma capacidade nova de SDK/CLI; MCP só muda o `undo_round` (Task 8).

- [ ] **Step 1: Escrever a seção "Atividade, trava e rodadas no Studio (1.5)" em `docs/guide/studio-agente.md`**, curta, para o agente:
  - Cada chamada de ferramenta com `dir` vai para `.motionlabs/activity.jsonl` (início e fim, alvo da camada). Nada a fazer;
    é o que o humano vê como status, cursor e fases. Passar `layer`/`scene`/`time` quando a ferramenta aceita deixa o cursor certo.
  - Enquanto você grava, o Studio trava a edição do humano (até 8 s depois da última escrita); ele pode "Destravar". Por isso:
    gravar o projeto inteiro de uma vez, não em muitos passos.
  - A aba Agente mostra pedidos por estado, perguntas e as rodadas por fase; o humano pode desfazer **uma mudança** (uma
    camada), "Voltar até aqui" ou desfazer a rodada — cada ação cria ponto de histórico com autor `humano`.
  - `project_history {action:'undo_round'}` mira a sua rodada mais nova; se o humano desfez/voltou algo depois, vem
    `Recusado (conflict)` com "o humano mexeu depois; use project_history restore" — não force: leia `rounds`, combine com ele.
  - Atualizar o trecho "O que o humano vê" (a aba Agente soma ao menu "Rodadas do agente", que continua).
- [ ] **Step 2: Linha do índice** em `docs/AGENT_GUIDE.md`: na linha `studio-agente`, acrescentar "atividade e trava no Studio, desfazer por mudança" (sem linha nova no núcleo).
- [ ] **Step 3: Rodar** `npx vitest run tests/unit/guide.test.ts tests/unit/docs-imports.test.ts` → PASS.
- [ ] **Step 4: Verificação completa** — `npm run typecheck` (limpo); `npm test` (tudo passa); `$env:E2E_PORT=5520; npm run test:e2e`
  (os 47 e2e antigos + os 5 novos passam); `node bin/motionlabs.mjs run scripts/regress.ts check` (0 diferenças de pixel).
  Se alguma falhar, parar e relatar com a saída; não seguir.
- [ ] **Step 5: Commit** — `git commit -m "v1.5 A11: guia studio-agente com atividade, trava, rodadas e undo_round"`

---

## Auto-revisão (feita)

- **Cobertura do spec:** §6.1 arquivo/corte/fases (T1), envelope com alvo/targets/requestIds e falha silenciosa (T2),
  watch + `GET /api/activity` (T3), estado ocupado/órfão/sessão (T4), sessão do agente no servidor e "Só olhou e
  renderizou" (T9/T10); §6.4 trava, toast, selo, Destravar até o fim da sessão, "chegando", banner mantido (T5); §6.5 cursor,
  reduced motion, pinos com `data-status` (T6); §6.2 aba, badge, status, perguntas, pedidos por estado, popover mantido (T7);
  §6.3 rotas, `revertLayerChange` com `sceneId`, autor `humano`, diálogo de não salvo, um passo do Ctrl+Z, `undo_round` do
  agente, Voltar até aqui, prévia 200 ms com placeholder e cache, Mostrar, diálogo antigo mantido (T8–T10); §7 guia (T11);
  §9 unidade `groupPhases`, expiração, `revertLayerChange` (5 casos) e e2e com `activity.jsonl` simulado (T1, T4, T8, T5–T7, T10).
- **Tipos:** `ActivityEvent`/`ActivityTarget`/`ActivityPhase`/`AgentState` nascem no T1/T4 e são os mesmos no T2–T10;
  `HistoryConflict`, `stateAfter`, `nextPointId`, `REVERT_LABEL` (T8) usados no T9; `AgentSession`/`SessionChange` (T9) no T10.
- **Review Focus:** os 5 itens têm teste no dono (T1, T2, T3, T4, T5, T10).
