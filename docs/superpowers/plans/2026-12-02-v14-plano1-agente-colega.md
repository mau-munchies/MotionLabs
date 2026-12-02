# v1.4 · Plano 1 — Escrita segura, histórico com autor e respostas que ensinam

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o agente grava sem atropelar a pessoa no Studio, cada rodada sai no histórico com autor e o que mudou, toda
gravação diz como desfazer, e as recusas do MCP dizem o motivo e o próximo passo.

**Architecture:** a versão do projeto (sha256 do `project.json`) nasce em `src/node/projectVersion.ts` e é checada em
`writeProject` (vale para MCP, CLI e SDK). O diff por camada é puro, em `src/model/projectDiff.ts`. O histórico
(`src/node/history.ts`) ganha autor, `changes` e versão final, e calcula rodadas. O MCP ganha um módulo de respostas
(`mcp/reply.ts`) e um envelope (`mcp/envelope.ts`) que acrescenta desfazer, aviso de repetição e pedidos novos.

**Tech Stack:** TypeScript, zod, `@modelcontextprotocol/sdk` 1.32.1 (já instalado; `structuredContent` sem
`outputSchema` é aceito), vitest. Nenhum pacote novo.

**Spec:** `docs/superpowers/specs/2026-12-02-v14-fusao-design.md` (frentes A e B).

## Global Constraints
- Todo parâmetro novo é opcional; toda resposta de sucesso mantém o texto de hoje e só ganha linhas no fim.
- `renderFrame` continua dependendo só de `(project, tempo)`; nada aqui toca `src/render`.
- Textos para o agente em pt-BR, no tom das mensagens atuais.
- Repositório usa LF; scripts Python que editarem arquivos usam `newline=''`.
- Mudou schema → `npm run schema`. Capacidade nova → SDK + MCP/CLI + `docs/guide/<tema>.md` (ver `AGENTS.md`).
- Sem material de cliente nem marca do app estudado em código, testes ou docs.
- Commits locais na branch `v1.4`; sem push.

## Review Focus
1. **Projeto gravado fora do MCP** (Studio salvando, editor de texto): a versão muda e o agente com `baseVersion`
   velha é recusado com diff, não sobrescreve. → teste na Task 3 (`grava por fora e recusa`).
2. **`baseVersion` que nunca foi guardada** (servidor reiniciado, versão inventada): recusa sem diff, com dica de
   ler de novo; não lança exceção crua. → teste na Task 3.
3. **Histórico antigo sem os campos novos** (pastas da 1.3): `listHistory`, `listRounds` e o Studio continuam lendo.
   → teste na Task 4 (`lê ponto da 1.3`).
4. **Ferramenta que falha ou não muda nada**: não aparece linha de desfazer nem entrada de histórico. → teste na Task 5.
5. **Modo HTTP** (`buildMcpServer({http})`): as linhas novas (desfazer, pedidos) não vazam caminho absoluto. → teste
   na Task 5, reaproveitando `connect({root})` de `tests/unit/mcp-paths.test.ts`.

---

### Task 1: Versão do projeto e cache de versões

**Files:**
- Create: `src/node/projectVersion.ts`
- Modify: `mcp/server.ts` (`project_read`, perto da linha 420)
- Test: `tests/unit/project-version.test.ts`

**Interfaces:**
- Produces:
  - `projectVersion(dir: string): string | null`: 12 primeiros hex do sha256 dos bytes de `<dir>/project.json`; `null` se o arquivo não existe.
  - `versionOfText(text: string): string`: o mesmo cálculo sobre um texto já lido.
  - `rememberVersion(dir: string): string | null`: copia o `project.json` atual para `.motionlabs/versions/<versão>.json` (escrita atômica `.tmp` + rename), mantém os 8 mais recentes por mtime e devolve a versão. Nunca lança.
  - `recallVersion(dir: string, version: string): unknown | null`: o JSON guardado, ou `null`.
  - `VERSIONS_KEEP = 8`.

- [ ] **Step 1: Escrever os testes que falham**

```ts
it('a versão muda quando o arquivo muda e é estável quando não muda', () => {
  const dir = tmpProject(); // helper local: project_create via createProject de src/node/io
  const v1 = projectVersion(dir);
  expect(v1).toMatch(/^[0-9a-f]{12}$/);
  expect(projectVersion(dir)).toBe(v1);
  fs.appendFileSync(path.join(dir, 'project.json'), ' ');
  expect(projectVersion(dir)).not.toBe(v1);
});
it('guarda até 8 versões e devolve a guardada', () => {
  const dir = tmpProject();
  const first = rememberVersion(dir)!;
  for (let i = 0; i < 9; i++) { fs.appendFileSync(path.join(dir, 'project.json'), ' '); rememberVersion(dir); }
  expect(fs.readdirSync(path.join(dir, '.motionlabs', 'versions')).filter((f) => f.endsWith('.json'))).toHaveLength(8);
  expect(recallVersion(dir, first)).toBeNull();
  expect(recallVersion(dir, projectVersion(dir)!)).toMatchObject({ scenes: expect.any(Array) });
});
it('projeto inexistente: null, sem lançar', () => {
  expect(projectVersion(path.join(os.tmpdir(), 'nao-existe.motion'))).toBeNull();
  expect(rememberVersion(path.join(os.tmpdir(), 'nao-existe.motion'))).toBeNull();
});
```

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/project-version.test.ts` → FAIL (módulo não existe).
- [ ] **Step 3: Implementar `src/node/projectVersion.ts`** com as assinaturas acima (`resolveProjectDir` de `./io`; `node:crypto` `createHash('sha256')`). A poda ordena por `mtimeMs` e, no empate, por nome.
- [ ] **Step 4: `project_read` mostra a versão** — chama `rememberVersion(dir)` e acrescenta ao fim do texto de hoje a linha `versão: <v> (passe baseVersion ao gravar)`. Teste no mesmo arquivo com o `connect()` copiado de `tests/unit/mcp-paths.test.ts`: `expect(r.text).toMatch(/\nversão: [0-9a-f]{12} \(passe baseVersion ao gravar\)$/)`.
- [ ] **Step 5: Rodar** — `npx vitest run tests/unit/project-version.test.ts` → PASS.
- [ ] **Step 6: Commit** — `git add src/node/projectVersion.ts mcp/server.ts tests/unit/project-version.test.ts && git commit -m "v1.4 A1: versão do projeto na leitura e cache de versões"`

---

### Task 2: Diff de projetos por camada

**Files:**
- Create: `src/model/projectDiff.ts`
- Test: `tests/unit/project-diff.test.ts`

**Interfaces:**
- Produces:
  - `type ChangeKind = 'added' | 'removed' | 'moved' | 'animated' | 'retimed' | 'retyped' | 'recoloured' | 'restyled'`
  - `interface LayerChange { scene: string; layerId?: string; layerName?: string; kinds: ChangeKind[] }`. Sem `layerId`, a mudança é da cena: `added`, `removed` ou `retimed`.
  - `interface ProjectChanges { layers: LayerChange[]; settings: boolean; assets: { added: string[]; removed: string[] } }`
  - `diffProjects(before: unknown, after: unknown): ProjectChanges`: aceita JSON cru (pode ser inválido); identidade por `id` de cena e camada; `scene` = nome da cena.
  - `formatChanges(c: ProjectChanges, max = 12): string`: uma linha por camada, `cena "X" · "Camada" (id): movida, animada`, e no fim `… e mais N`; `'nada mudou'` se vazio.
- Regra de classificação de um campo alterado da camada (a primeira que casar):
  - `moved`: `x y scale scaleX scaleY rotation rotationX rotationY z anchorX anchorY motionPath parent`
  - `animated`: `keyframes expressions presetIn presetOut props.animator`
  - `retimed`: `start duration`
  - `retyped`: `props.text`
  - `recoloured`: chave de `props` que casa `/colou?r|fill|stroke|gradient/i`
  - `restyled`: qualquer outro campo, inclusive `visible`, `opacity`, `effects`, `masks`, `blendMode`
  - Comparação por `JSON.stringify` do valor; `kinds` sem repetição, na ordem acima.

- [ ] **Step 1: Testes que falham**

```ts
const base = () => ({ settings: { fps: 30 }, assets: [{ id: 'a1' }], scenes: [{ id: 's1', name: 'Abre', start: 0, duration: 3, layers: [
  { id: 'L1', name: 'Título', x: 0, y: 0, start: 0, duration: 3, keyframes: {}, props: { text: 'Oi', color: '#fff' } },
  { id: 'L2', name: 'Fundo', x: 0, y: 0, start: 0, duration: 3, keyframes: {}, props: { fill: '#000' } } ] }] });
it('classifica mudanças por camada', () => {
  const a = base(); const b = base();
  b.scenes[0].layers[0].x = 40; b.scenes[0].layers[0].props.text = 'Olá';
  b.scenes[0].layers[1].props.fill = '#111';
  b.scenes[0].layers.push({ id: 'L3', name: 'Logo', x: 0, y: 0, start: 1, duration: 2, keyframes: {}, props: {} });
  const c = diffProjects(a, b);
  expect(c.layers).toEqual([
    { scene: 'Abre', layerId: 'L1', layerName: 'Título', kinds: ['moved', 'retyped'] },
    { scene: 'Abre', layerId: 'L2', layerName: 'Fundo', kinds: ['recoloured'] },
    { scene: 'Abre', layerId: 'L3', layerName: 'Logo', kinds: ['added'] },
  ]);
});
it('cena removida, asset novo e settings', () => {
  const a = base(); const b = { ...base(), scenes: [], assets: [{ id: 'a1' }, { id: 'a2' }], settings: { fps: 60 } };
  expect(diffProjects(a, b)).toEqual({ layers: [{ scene: 'Abre', kinds: ['removed'] }], settings: true, assets: { added: ['a2'], removed: [] } });
});
it('iguais e entradas inválidas não lançam', () => {
  expect(formatChanges(diffProjects(base(), base()))).toBe('nada mudou');
  expect(() => diffProjects(null, { scenes: 'x' })).not.toThrow();
});
```

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/project-diff.test.ts` → FAIL.
- [ ] **Step 3: Implementar `src/model/projectDiff.ts`** (puro, sem `node:`). Ordem de saída: cenas na ordem do `after` e, dentro delas, as camadas na ordem do `after`; as removidas vêm depois, na ordem do `before`.
- [ ] **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** — `git commit -m "v1.4 A2: diff de projetos por camada"` (com os dois arquivos)

---

### Task 3: `baseVersion` em `writeProject` e nas três ferramentas

**Files:**
- Modify: `src/node/io.ts:622-637` (`writeProject`), `src/node/edit.ts:113-117` (`editProject`)
- Modify: `mcp/server.ts`: `project_write` (:440), `motion_apply` (:779), `timeline_edit` (:819)
- Create: `mcp/reply.ts`
- Modify: `cli/index.ts`: opção `--base-version` em `edit` e `apply` (onde os argumentos desses comandos são lidos)
- Test: `tests/unit/base-version.test.ts`

**Interfaces:**
- Consumes: `projectVersion`, `rememberVersion` e `recallVersion` (Task 1); `diffProjects` e `formatChanges` (Task 2).
- Produces:
  - `class ConflictError extends ProjectError { base: string; current: string | null; changes: ProjectChanges | null }` em `src/node/io.ts`.
  - `writeProject(dir, project, opts?: { baseVersion?: string }): void`. Com `baseVersion` diferente da versão atual, lança `ConflictError` sem gravar. `changes` = `diffProjects(recallVersion(dir, base), atual)`, ou `null` se a base não estiver guardada. Depois de gravar com sucesso, chama `rememberVersion(dir)`.
  - `editProject(dir, ops, opts?: { baseVersion?: string })`, que repassa a `writeProject`.
  - `mcp/reply.ts`:
    - `type RefusalKind = 'invalid' | 'conflict' | 'not_found' | 'no_change' | 'unknown_name' | 'missing_tool'`
    - `refuse(kind: RefusalKind, reason: string, hint: string)` devolve `{ content: [{type:'text', text: \`Recusado (${kind}): ${reason}\n→ ${hint}\`}], structuredContent: { ok: false, kind, reason, hint }, isError: true }`
    - `refusalFromError(e: unknown): ReturnType<typeof refuse>` mapeia assim:
      - `ConflictError` → `conflict`, com o hint `leia de novo (project_read), preserve o que a pessoa mudou e grave com a versão nova` e o `formatChanges` anexado à razão;
      - `ENOENT` ou `projeto não encontrado` → `not_found`;
      - `ProjectError`, `RecipeError`, `EditError` → `invalid`;
      - qualquer outro → `invalid`, com a mensagem crua.
  - O `guard` de `mcp/server.ts` passa a devolver `refusalFromError(e)`. O texto continua começando pela mensagem, porque os testes atuais procuram trechos dela: confira com `npx vitest run tests/unit` antes de commitar.
  - As três ferramentas ganham `baseVersion: z.string().regex(/^[0-9a-f]{12}$/).optional().describe('versão lida em project_read; se o projeto mudou depois, a gravação é recusada com o que mudou')`. O sucesso acrescenta `versão: <nova>` no fim do texto.

- [ ] **Step 1: Testes que falham**

```ts
it('grava por fora e recusa', async () => {
  const { call, dir } = await setup();                       // project_create + connect()
  const v = (await call('project_read', { dir })).text.match(/versão: (\w{12})/)![1];
  const p = JSON.parse(fs.readFileSync(path.join(dir, 'project.json'), 'utf8'));
  p.scenes[0].name = 'Mudada no Studio';
  writeProject(dir, p);                                      // "a pessoa" gravou
  const r = await call('project_write', { dir, project: p, baseVersion: v });
  expect(r.isError).toBe(true);
  expect(r.text).toMatch(/^Recusado \(conflict\): /);
  expect(r.structured).toMatchObject({ ok: false, kind: 'conflict' });
});
it('base desconhecida: recusa sem diff e sem exceção crua', async () => {
  const { call, dir, project } = await setup();
  const r = await call('project_write', { dir, project, baseVersion: 'abcdefabcdef' });
  expect(r.text).toMatch(/^Recusado \(conflict\): .*\n→ leia de novo/s);
});
it('base certa grava e devolve a versão nova', async () => {
  const { call, dir, project } = await setup();
  const v = projectVersion(dir)!;
  const r = await call('project_write', { dir, project: { ...project, name: 'x' }, baseVersion: v });
  expect(r.isError).toBe(false);
  const nova = r.text.match(/\nversão: ([0-9a-f]{12})/)![1];
  expect(nova).not.toBe(v);
  expect(nova).toBe(projectVersion(dir));
});
it('timeline_edit e motion_apply respeitam baseVersion', async () => { /* mesma recusa com baseVersion velha */ });
it('sem baseVersion continua como na 1.3', async () => { /* project_write sem baseVersion grava */ });
```
(O `call` do teste devolve também `structured: r.structuredContent`.)

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/base-version.test.ts` → FAIL.
- [ ] **Step 3: Implementar** `ConflictError`, as opções de `writeProject`/`editProject`, `mcp/reply.ts`, o novo `guard` e o parâmetro nas três ferramentas. Na CLI, `--base-version <v>` em `edit` e `apply`, com saída `Recusado (conflict): …` e código 3.
- [ ] **Step 4: Rodar a suíte unitária inteira** — `npx vitest run tests/unit` → PASS, incluindo os testes antigos do MCP.
- [ ] **Step 5: Commit** — `git commit -m "v1.4 A3: baseVersion recusa gravação sobre edição alheia; recusas com motivo e dica"`

---

### Task 4: Histórico com autor, mudanças, versão final e rodadas

**Files:**
- Modify: `src/node/history.ts`
- Modify: `cli/index.ts:241` (autor `cli`)
- Modify: `mcp/server.ts`: `project_history` (:998)
- Test: `tests/unit/history.test.ts` (acrescentar)

**Interfaces:**
- Consumes: `diffProjects`, `formatChanges` (Task 2); `projectVersion`, `recallVersion` (Task 1); `ConflictError` (Task 3).
- Produces:
  - `type Author = 'agente' | 'cli' | 'humano'`
  - `HistoryEntry` ganha campos opcionais: `author?: Author`, `changes?: ProjectChanges`, `afterVersion?: string`.
  - `snapshotBeforeWrite(dir, label, now = Date.now(), author: Author = 'agente')`
  - `annotateEntry(dir: string, id: string): void`: lê o projeto antes (o próprio ponto) e o atual, grava `changes = diffProjects(antes, atual)` e `afterVersion = projectVersion(dir)` no arquivo do ponto (atômico). Nunca lança.
  - `interface Round { ids: string[]; first: HistoryEntry; last: HistoryEntry; author: Author; changes: ProjectChanges }`
  - `listRounds(dir: string, gapMs = 120_000): Round[]`, do mais novo para o mais antigo. Agrupa entradas seguidas do mesmo autor com até `gapMs` entre elas. `changes` = `diffProjects(projeto do first, projeto atual ou do ponto seguinte)`.
  - `undoRound(dir: string, opts?: { force?: boolean }): { restored: HistoryEntry; undoId: string | null }`. Volta ao ponto `first` da rodada mais nova. Se `projectVersion(dir) !== last.afterVersion` e não houver `force`, lança `ConflictError` com `changes = diffProjects(recallVersion(dir, last.afterVersion), atual)`: alguém mexeu depois.
  - `formatHistory` acrescenta, a cada linha, ` · <author>` e, quando houver `changes`, ` · <N camadas>`. Nova `formatRounds(rounds)`: uma rodada por bloco, com `formatChanges` indentado.
  - `project_history`:
    - novas ações `rounds` e `undo_round` (com `force?: boolean`);
    - `list` e `restore` continuam iguais;
    - a recusa por conflito usa `refusalFromError`.

- [ ] **Step 1: Testes que falham** (em `tests/unit/history.test.ts`)

```ts
it('lê ponto da 1.3 (sem author/changes)', () => {
  const dir = tmpProject();
  const id = snapshotBeforeWrite(dir, 'project_write', 1_700_000_000_000)!;
  const f = path.join(historyDir(dir), `${id}.json`);
  const raw = JSON.parse(fs.readFileSync(f, 'utf8')); delete raw.author; fs.writeFileSync(f, JSON.stringify(raw));
  expect(listHistory(dir)[0]).toMatchObject({ id, label: 'project_write' });
  expect(() => listRounds(dir)).not.toThrow();
});
it('annotateEntry guarda mudanças e versão final; rodadas agrupam por 2 min', () => {
  const dir = tmpProject();
  const a = snapshotBeforeWrite(dir, 'project_write', 1_000_000)!; renameFirstScene(dir, 'A'); annotateEntry(dir, a);
  const b = snapshotBeforeWrite(dir, 'motion_apply', 1_060_000)!; renameFirstScene(dir, 'B'); annotateEntry(dir, b);
  const c = snapshotBeforeWrite(dir, 'timeline_edit', 1_300_000)!; renameFirstScene(dir, 'C'); annotateEntry(dir, c);
  expect(listHistory(dir)[0]).toMatchObject({ id: c, author: 'agente', afterVersion: projectVersion(dir) });
  expect(listRounds(dir).map((r) => r.ids)).toEqual([[c], [a, b]]);
});
it('undo_round recusa se alguém mexeu depois, e força com force', () => {
  const dir = tmpProject();
  const a = snapshotBeforeWrite(dir, 'project_write')!; renameFirstScene(dir, 'Agente'); annotateEntry(dir, a);
  renameFirstScene(dir, 'Pessoa');                                   // gravação fora do MCP
  expect(() => undoRound(dir)).toThrow(ConflictError);
  undoRound(dir, { force: true });
  expect(firstSceneName(dir)).not.toBe('Pessoa');
});
```
(`renameFirstScene` e `firstSceneName` são helpers locais, que leem e gravam com `writeProject`.)

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/history.test.ts` → FAIL.
- [ ] **Step 3: Implementar** em `src/node/history.ts`, com `listRounds`/`undoRound`/`formatRounds`. A CLI passa `'cli'` como autor. `project_history` ganha as ações e um teste MCP (`action:'rounds'` lista a rodada; `undo_round` com conflito devolve `Recusado (conflict)`).
- [ ] **Step 4: Rodar** — `npx vitest run tests/unit/history.test.ts tests/unit/watch.test.ts` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "v1.4 A4: histórico com autor, mudanças e rodadas; desfazer rodada recusa se outro mexeu"`

---

### Task 5: Envelope do MCP — desfazer, aviso de repetição e pedidos novos

**Files:**
- Create: `mcp/envelope.ts`
- Modify: `mcp/server.ts:~108-128`: o wrapper `WRITERS` passa a usar o envelope
- Test: `tests/unit/mcp-envelope.test.ts`

**Interfaces:**
- Consumes: `snapshotBeforeWrite`, `dropIfUnchanged`, `annotateEntry` (Task 4); `readRequests` (`src/node/requests.ts:75`).
- Produces:
  - `createEnvelope(opts: { place: (abs: string) => string }): { wrap(name: string, handler: Handler): Handler }`, aplicado a **todas** as ferramentas por um único monkey-patch de `registerTool`, que substitui o atual de `WRITERS`. O patch de `scrub` do modo HTTP continua por fora, para limpar também as linhas novas.
  - **Gravação** (`WRITERS` + `args.dir` string): `snapshotBeforeWrite(dir, name)`, depois o handler. Se o ponto sobreviveu a `dropIfUnchanged`, chama `annotateEntry` e acrescenta ao texto `Desfazer: project_history {"dir":"<place(dir)>","action":"restore","id":"<id>"}`.
  - **Aviso de repetição:** guarda `name + JSON.stringify(args) + texto do erro` da última falha. Na 2ª falha idêntica seguida, acrescenta uma única vez por sequência: `Esta é a 2ª falha idêntica: não repita a mesma chamada — leia o erro, confira com project_read ou motion_guide e mude a abordagem.`
  - **Pedidos novos:** em qualquer ferramenta com `args.dir`, exceto `editor_requests`, conta os pedidos `pendente`. Se o número for > 0 e diferente do último aviso para esse `dir`, acrescenta `Há N pedido(s) novo(s) da pessoa no Studio: editor_requests {"dir":"<place(dir)>"}`.

- [ ] **Step 1: Testes que falham**

```ts
it('gravação devolve a linha de desfazer e o ponto tem changes', async () => {
  const { call, dir, project } = await setup();
  const r = await call('project_write', { dir, project: { ...project, name: 'novo' } });
  const id = r.text.match(/Desfazer: project_history .*"id":"(\d{13}-\d+)"/)![1];
  expect(listHistory(dir).find((e) => e.id === id)?.changes).toBeDefined();
});
it('falha ou nada mudou: sem desfazer', async () => {
  const { call, dir, project } = await setup();
  expect((await call('project_write', { dir, project })).text).not.toContain('Desfazer:');
  expect((await call('project_write', { dir, project: { bad: 1 } })).text).not.toContain('Desfazer:');
});
it('aviso só na 2ª falha idêntica', async () => {
  const { call, dir } = await setup();
  const args = { dir, id: 'receita-que-nao-existe' };
  expect((await call('motion_apply', args)).text).not.toContain('2ª falha idêntica');
  expect((await call('motion_apply', args)).text).toContain('2ª falha idêntica');
});
it('avisa pedidos novos uma vez', async () => {
  const { call, dir } = await setup();
  addRequests(dir, [{ kind: 'point', text: 'mais rápido', time: 1, points: [[0.5, 0.5]] }]);
  expect((await call('project_lint', { dir })).text).toContain('Há 1 pedido(s) novo(s)');
  expect((await call('project_lint', { dir })).text).not.toContain('pedido(s) novo(s)');
});
it('modo HTTP: linhas novas sem caminho absoluto', async () => { /* connect({root}), project_write, expect(text).not.toContain(root) */ });
```
(Confira a assinatura real de `addRequests` em `src/node/requests.ts:82` e ajuste o objeto do pedido a ela.)

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/mcp-envelope.test.ts` → FAIL.
- [ ] **Step 3: Implementar `mcp/envelope.ts`** e trocar o patch `WRITERS` de `mcp/server.ts` por ele.
- [ ] **Step 4: Rodar** — `npx vitest run tests/unit` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "v1.4 A5+B3+B4: desfazer em toda gravação, aviso de falha repetida e de pedidos novos"`

---

### Task 6: "Você quis dizer" nas recusas de nome

**Files:**
- Create: `src/model/closest.ts` (movido de `src/sdk/components.ts:114-136`; `components.ts` reexporta)
- Modify: `src/catalog/index.ts:229, 231, 273` · `src/sdk/edit.ts:127, 155, 244, 319` · `mcp/server.ts` `project_lint` (:473)
- Test: `tests/unit/closest.test.ts`

**Interfaces:**
- Produces:
  - `closestName(name: string, candidates: string[]): string`, com o mesmo comportamento de hoje.
  - `didYouMean(name: string, candidates: string[]): string`, que devolve `` ` — você quis dizer "${c}"?` `` ou `''`.
- As mensagens de receita, estilo e camada inexistente ganham o sufixo `didYouMean(...)`. Os candidatos são: ids de receita; ids de estilo; ids **e** nomes das camadas do projeto, ou da cena quando ela é conhecida.
- `project_lint.rules` deixa de ser `z.enum` e vira `z.record(z.string(), …)`. Um nome fora de `LINT_RULES` devolve `refuse('unknown_name', 'regra de lint inexistente: X' + didYouMean, 'regras: project_lint sem rules lista os nomes no relatório')`.

- [ ] **Step 1: Testes que falham**

```ts
it('sugere o nome mais próximo', () => {
  expect(didYouMean('lowerthird', ['lower-third', 'toast'])).toBe(' — você quis dizer "lower-third"?');
  expect(didYouMean('xyz', ['lower-third'])).toBe('');
});
it('receita e regra de lint com sugestão', async () => {
  const { call, dir } = await setup();
  expect((await call('motion_apply', { dir, id: 'toastt' })).text).toContain('você quis dizer "toast"');
  const r = await call('project_lint', { dir, rules: { 'tiny-txt': false } });
  expect(r.text).toMatch(/^Recusado \(unknown_name\): regra de lint inexistente: tiny-txt — você quis dizer "tiny-text"\?/);
});
it('camada inexistente no timeline_edit sugere id', async () => { /* id com 1 letra trocada → sugestão do id real */ });
```
(Antes de fixar `toast` no teste, confira em `motion_catalog_search` que esse id de receita existe.)

- [ ] **Step 2: Rodar e ver falhar** → FAIL.
- [ ] **Step 3: Implementar** o módulo, as mensagens e a validação manual de `rules`.
- [ ] **Step 4: Rodar** — `npx vitest run tests/unit` → PASS (`tests/unit/lint*.test.ts` incluídos).
- [ ] **Step 5: Commit** — `git commit -m "v1.4 B2: você quis dizer em receitas, estilos, camadas e regras de lint"`

---

### Task 7: `timeline_query`: o que toca em t ou entre t1 e t2

**Files:**
- Create: `src/model/timelineQuery.ts`
- Modify: `src/sdk/index.ts` (exporta), `mcp/server.ts` (nova ferramenta, `readOnlyHint`), `cli/index.ts` (comando `timeline`)
- Test: `tests/unit/timeline-query.test.ts`

**Interfaces:**
- Consumes: `layerLocalTime`, `isLayerActive`, `sceneIndexAt` (`src/model/project.ts:45-63`); `parseTime` (`src/model/timeSpec.ts:22`); `didYouMean` (Task 6).
- Produces:
  - `interface QueryHit { scene: number; sceneName: string; layerId: string; layerName: string; type: string; filmStart: number; filmEnd: number; localStart: number; animating: { prop: string; from: number; to: number }[]; path: string }`
    - `filmStart`/`filmEnd`: segundos do filme;
    - `localStart`: segundos dentro da cena;
    - `animating`: props com keyframes cujo intervalo `[primeiro, último]` cruza a janela pedida, em segundos do filme;
    - `path`: `scenes[i].layers[j]`.
  - `timelineQuery(project: Project, q: { at?: number; from?: number; to?: number; layer?: string }): QueryHit[]`:
    - `at` vira a janela `[at, at]`; com `layer` (id ou nome), devolve só aquela camada em todas as cenas, ou lança `Error` com `didYouMean`;
    - ordem: cena, depois a ordem de desenho de trás para a frente;
    - números arredondados a 3 casas.
  - `formatTimelineQuery(hits: QueryHit[], q): string`:
    - uma linha por camada: `1.200–3.000 s (cena 2 "Abre" +0.200) "Título" text · animando x 1.2–1.8, opacity 1.2–1.5 · scenes[1].layers[3]`;
    - lista vazia: `nada na tela nesse trecho`.
  - **MCP** `timeline_query {dir, at?, from?, to?, layer?}`: tempos em `TimeSpec` (`TIME_HELP`); exige `at` ou `from`+`to`, senão devolve `refuse('invalid', …, 'passe at ou from e to')`.
  - **CLI**: `motionlabs timeline <dir> [--at t] [--from t --to t] [--layer x]`.

- [ ] **Step 1: Testes que falham**

```ts
const p = projectWith([{ name: 'Abre', duration: 2, layers: [L('T', 0, 2, { x: [[0.5, 0], [1, 100]] })] },
                       { name: 'Fim', duration: 3, layers: [L('Logo', 1, 2)] }]);   // helper local monta um Project válido
it('at no meio da 2ª cena: tempo do filme e local separados', () => {
  expect(timelineQuery(p, { at: 3.5 })).toEqual([expect.objectContaining({ scene: 1, layerName: 'Logo', filmStart: 3, filmEnd: 5, localStart: 1, animating: [] })]);
});
it('janela pega animação que cruza', () => {
  const [h] = timelineQuery(p, { from: 0.8, to: 1.2 });
  expect(h.animating).toEqual([{ prop: 'x', from: 0.5, to: 1 }]);
});
it('camada por nome e sugestão quando erra', () => {
  expect(timelineQuery(p, { from: 0, to: 5, layer: 'Logo' })).toHaveLength(1);
  expect(() => timelineQuery(p, { at: 1, layer: 'Lgo' })).toThrow(/você quis dizer "Logo"/);
});
it('nada na tela', () => { expect(formatTimelineQuery(timelineQuery(p, { at: 1.95, layer: 'Logo' }), { at: 1.95 })).toBe('nada na tela nesse trecho'); });
```

- [ ] **Step 2: Rodar e ver falhar** → FAIL.
- [ ] **Step 3: Implementar** os módulos, a ferramenta e o comando. `npx tsx scripts/sdk-reference.ts`, se o SDK listar a função nova.
- [ ] **Step 4: Rodar** — `npx vitest run tests/unit/timeline-query.test.ts` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "v1.4 B5: timeline_query (SDK, MCP, CLI)"`

---

### Task 8: Guia, agentes e verificação final

**Files:**
- Modify: `docs/guide/studio-agente.md`: seção "Gravar junto com a pessoa", com `baseVersion`, recusa por conflito, desfazer devolvido, `rounds`/`undo_round` e pedidos novos no envelope.
- Modify: `docs/guide/projeto.md`: `timeline_query`, com exemplo de tempo do filme vs. local.
- Modify: `docs/AGENT_GUIDE.md`: **uma** linha no fluxo: "leia com project_read, grave com baseVersion; em `Recusado (conflict)` leia de novo e preserve o que a pessoa mudou". O índice de referências continua em dia.
- Modify: `agents/motionlabs-montador.md`: passar `baseVersion` em toda gravação; usar `timeline_query` antes de mexer em tempo.
- Modify: `CHANGELOG.md`: seção `1.4.0 (em andamento)`.
- Modify: `mcp/server.ts`: `instructions` ganha a frase `Grave sempre com baseVersion (versão do project_read).`
- Test: `tests/unit/guide.test.ts` (já confere o guia; ajustar se ele contar ferramentas ou linhas)

- [ ] **Step 1:** Escrever os textos acima. O guia núcleo deve continuar ≤ 15 mil tokens: `npx vitest run tests/unit/guide.test.ts` → PASS.
- [ ] **Step 2:** `npm run schema` (o schema do projeto não muda neste plano; o comando deve terminar sem diff em `docs/project.schema.json`).
- [ ] **Step 3:** `npm run typecheck` → sem erros.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** `E2E_PORT=5420 npm run test:e2e` → PASS (`studio-agent-sync.spec.ts` e `agent-requests.spec.ts` cobrem o Studio com o envelope novo).
- [ ] **Step 6:** `node bin/motionlabs.mjs run scripts/regress.ts check` → sem regressão (projetos só locais podem aparecer como "faltando").
- [ ] **Step 7: Commit** — `git commit -m "v1.4 A+B: guia, agentes e changelog"`
