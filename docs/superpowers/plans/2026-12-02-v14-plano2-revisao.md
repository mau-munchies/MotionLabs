# v1.4 · Plano 2 — Revisão medida e com memória

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** o agente revisa o vídeo inteiro com números em vez de impressão. O lint lembra a chamada anterior e diz o que a rodada trouxe; um gate lê todos os quadros do MP4 com ffmpeg; o briefing vira checagens declaradas (`motion-spec.json`); o review diz o que não rodou; `layer_measure` mede uma camada sem pixels; o crítico prioriza em P0/P1/P2.

**Architecture:**
- Memória do lint (`src/node/lintMemory.ts`): chaves da última checagem em `.motionlabs/lint-last.json`. "Esta rodada" linta o projeto guardado no ponto de histórico que abre a rodada (plano 1, `listRounds`): o lint é puro e leva milissegundos, então não há estado extra.
- Regras novas (mapa de animação, câmera, `film-silent`, `motion-spec`) em `src/node/lint.ts`, como as de hoje. Schema da spec em zod puro (`src/model/motionSpec.ts`); o arquivo é opcional e fica fora do `project.json`.
- Gate (`src/node/videoCheck.ts`): MP4 lido em cinza a 160 px por ffmpeg; análise pura sobre arrays. Quadro quase uniforme: função pura (`src/render/uniform.ts`) chamada na página da folha depois do `renderFrame`. O review junta tudo em `checks[]` com `pass | fail | unverified`.

**Tech Stack:** TypeScript, zod, vitest, Playwright (e2e), ffmpeg/ffprobe (já exigidos pelo export). Nenhum pacote novo.

**Spec:** `docs/superpowers/specs/2026-12-02-v14-fusao-design.md` (frente C). Pressupõe o plano 1: `refuse`/`refusalFromError` (`mcp/reply.ts`), `listRounds` (`src/node/history.ts`), `didYouMean` (`src/model/closest.ts`).

## Global Constraints
- Todo parâmetro novo é opcional. Toda resposta de sucesso (`project_lint`, `project_review`, `render_stills`, `render_video`, `motionlabs lint/review/stills/render`) mantém o texto de hoje e só ganha linhas **no fim**. O `--json` da CLI não muda de forma; campos novos só no objeto do `review`.
- `renderFrame` continua dependendo só de `(project, tempo)`: o detector de uniformidade lê os pixels **depois** do desenho, e `scripts/regress.ts check` não pode mudar.
- Textos para o agente em pt-BR, no tom das mensagens do lint; tempos formatados como hoje (`r2`/`fmt` de `lint.ts`).
- Argumentos de tempo no MCP nunca se chamam `from`/`to`/`file`/`path`: `mcp/http.ts:27` (`PATH_KEY`) os resolve como caminho. Use `at`, `start`, `end`.
- Sem material de cliente nem marca do app estudado em código, testes ou docs ("referência estudada"). LF; scripts Python com `newline=''`. Commits locais na branch `v1.4`, sem push.

## Review Focus
1. **Texto antigo intacto:** `formatLint`, `formatReview`, `formatCritique` e os textos de `render_stills`/`render_video` iguais até a última linha de hoje; o novo vem depois. → Tasks 1, 7 e 8.
2. **Memória que falha em silêncio:** `lint-last.json` corrompido, regras/pixels diferentes da chamada anterior ou projeto sem histórico: o lint não lança e diz por que não comparou. → Task 1.
3. **Gate que parece limpo sem ter rodado:** sem ffmpeg, sem som, vídeo longo demais ou MP4 mais velho que o projeto viram `skipped`/`unverified` com motivo, nunca `ok`. → Tasks 4 e 7.
4. **Falsos positivos das regras novas:** nenhuma receita de cena do catálogo ganha `warn` de `camera`; as do mapa de animação nascem `info`. → teste do catálogo na Task 2.
5. **Pureza do render:** o detector não altera o quadro desenhado (PNG da folha e regress iguais). → Task 6, Step 5.

---

### Task 1: Lint com memória (agrupado, inalterado, RESOLVED, rodada)

**Files:**
- Create: `src/node/lintMemory.ts`
- Modify: `src/node/history.ts` (exportar `historyProject`)
- Test: `tests/unit/lint-memory.test.ts`

**Interfaces:**
- Consumes: `LintIssue` (`src/node/lint.ts:97-109`), `formatLint` (`lint.ts:2944`), `listRounds` (plano 1), `validateProject` (`src/node/io.ts:487`), `motionlabsDir` (`src/node/requests.ts:53`).
- Produces:
  - `historyProject(dir: string, id: string): unknown | null` em `history.ts`: o `project` guardado no ponto, ou `null`. Nunca lança.
  - `issueKey(project: Project, i: LintIssue): string` = `` `${rule}|${caminho estável}|${mensagem sem números}` ``. Caminho estável: `scenes[i]` → `scenes#<id da cena>`, `layers[j]` → `layers#<id da camada>`, o resto do path fica. Mensagem sem números: `message.replace(/[-−]?\d+(?:[.,]\d+)?/g, '#')`.
  - `interface LintMemoryState { version: 1; scope: string; at: string; keys: string[]; labels: Record<string, string> }` (`labels[key]` = alvo legível `cena "X" · "Camada"`); `lintScope(o: { rules?: object; pixels?: boolean }): string` (JSON com as regras ordenadas).
  - `interface LintDelta { previous: 'none' | 'other-scope' | 'unreadable' | 'ok'; added: string[]; unchanged: string[]; resolved: { rule: string; count: number; targets: string[] }[]; round: { added: number; before: number } | null }`
  - `lintWithMemory(dir, project, issues, scope: string, lint: (p: Project) => LintIssue[]): LintDelta`: lê `.motionlabs/lint-last.json`, compara, grava o estado novo (atômico `.tmp` + rename); nunca lança. `round`: linta `historyProject(dir, listRounds(dir)[0].first.id)` (validado; inválido ou sem rodada → `null`) e conta só `error`/`warn`: `added` = chaves atuais que não existiam antes da rodada, `before` = as que já existiam.
  - `formatLintDelta(d): string` (linhas do fim): `ok` → `Desde a última checagem: N novos, M inalterados, K resolvidos` + uma linha `RESOLVED <regra>: <n> [<até 6 alvos>, +N]` por regra; `none` → `Primeira checagem deste projeto: nada a comparar.`; `other-scope` → `Regras/pixels diferentes da checagem anterior: sem comparação.`; `unreadable` → `Memória do lint ilegível: recomeçada.`; por último `Esta rodada adicionou N aviso(s); M já existiam antes dela.` ou `Novo ou antigo: desconhecido (nenhuma rodada no histórico).`
  - `formatLintGrouped(project, issues, d: LintDelta | null, all = false): string`: mesma 1ª linha de `formatLint`; um bloco por `severity + rule` (`warn  pacing ×2 (1 novo, 1 inalterado): cena "Abre" · "Título" 1.20s; cena "Fim" · "Logo" 3.40s`), até 2 `fix` distintos (`      → …`) e `      (+N dicas)`; infos resumidas como em `formatLint`, salvo com `all`.

- [ ] **Step 1: Testes que falham**

```ts
// helpers locais: tmpDir(p) grava o projeto com writeProject; lintTiny = (p) => lintProject(p).filter((i) => i.rule === 'tiny-text')
const base = () => project({ name: 'm', aspect: '9:16', scenes: [scene('Abre', 3, [layer.text('Oi', { id: 'T', x: 540, y: 960, size: 20 })])] });
it('chave sem números e sem índices', () => {
  const p = base(); const [i] = lintTiny(p);
  expect(issueKey(p, i)).toBe(`tiny-text|scenes#${p.scenes[0].id}.layers#T|${i.message.replace(/[-−]?\d+(?:[.,]\d+)?/g, '#')}`);
});
it('primeira, inalterado e RESOLVED', () => {
  const p = base(); const dir = tmpDir(p);
  expect(lintWithMemory(dir, p, lintTiny(p), 's', lintTiny).previous).toBe('none');
  const d2 = lintWithMemory(dir, p, lintTiny(p), 's', lintTiny);
  expect([d2.added.length, d2.unchanged.length]).toEqual([0, 1]);
  const big = base(); (big.scenes[0].layers[0].props as { fontSize: number }).fontSize = 90;
  const d3 = lintWithMemory(dir, big, lintTiny(big), 's', lintTiny);
  expect(d3.resolved).toEqual([{ rule: 'tiny-text', count: 1, targets: [`cena "Abre" · "${p.scenes[0].layers[0].name}"`] }]);
  expect(formatLintDelta(d3)).toMatch(/^RESOLVED tiny-text: 1 \[cena "Abre" · ".+"\]$/m);
});
it('escopo diferente e arquivo corrompido: não compara, não lança', () => {
  const p = base(); const dir = tmpDir(p);
  lintWithMemory(dir, p, lintTiny(p), 's', lintTiny);
  expect(lintWithMemory(dir, p, lintTiny(p), 'outro', lintTiny).previous).toBe('other-scope');
  fs.writeFileSync(path.join(dir, '.motionlabs', 'lint-last.json'), '{x');
  expect(lintWithMemory(dir, p, lintTiny(p), 'outro', lintTiny).previous).toBe('unreadable');
});
it('rodada: adicionou 1; 0 já existiam', () => {
  const clean = base(); (clean.scenes[0].layers[0].props as { fontSize: number }).fontSize = 90;
  const dir = tmpDir(clean);
  snapshotBeforeWrite(dir, 'project_write'); writeProject(dir, base());         // a rodada piorou o texto
  expect(lintWithMemory(dir, base(), lintTiny(base()), 's', lintTiny).round).toEqual({ added: 1, before: 0 });
});
it('agrupado: um bloco por regra, começa com a linha de contagem de hoje', () => {
  const p = base(); const issues = lintTiny(p);
  const g = formatLintGrouped(p, issues, null);
  expect(g.split('\n')[0]).toBe(formatLint(issues).split('\n')[0]);
  expect(g).toMatch(/^warn\s+tiny-text ×1: cena "Abre" · ".+" 0\.00s$/m);
});
```

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/lint-memory.test.ts` → FAIL (módulo não existe).
- [ ] **Step 3: Implementar** `historyProject` e `src/node/lintMemory.ts`. O alvo legível sai do path resolvido no projeto. Sem camada, vale `cena "X"`; sem cena, o próprio path.
- [ ] **Step 4: Rodar** → PASS; e `npx vitest run tests/unit/history.test.ts` → PASS.
- [ ] **Step 5: Commit** — `git add src/node/lintMemory.ts src/node/history.ts tests/unit/lint-memory.test.ts && git commit -m "v1.4 C1: lint com memória — inalterado, RESOLVED e o que a rodada trouxe"`

---

### Task 2: `film-silent`, mapa de animação e câmera

**Files:**
- Modify: `src/node/lint.ts`: `LINT_RULES` (:34-94), regras novas chamadas em `lintProject` (:2403-2447); usa `videoAudioClips` (`src/audio/videoAudio.ts:24`, já exportada)
- Test: `tests/unit/lint-v14-map.test.ts`

**Interfaces:**
- Produces (nomes em kebab-case como em `LINT_RULES`, por isso `film-silent` e não `film_silent`):
  - `film-silent` (**warn**): `durationSec ≥ 3`, `project.audio` vazio e `videoAudioClips(project)` vazio (`videoAudio.ts:24`). `path: 'audio'`, `time: 0`; message `vídeo sem som: nenhuma trilha nem vídeo com áudio — no feed o som segura a atenção`; fix `motionlabs audio music <pasta> --style … (ou asset_import + project.audio); mudo de propósito: rules {"film-silent": false}`.
  - `dead-zone` (**info**): baldes de 0,5 s de 0 até `D − 1,5`. Balde ativo = nele cai segmento de keyframe que muda de valor com ≥ 0,15 s e easing ≠ `hold` (camada visível), janela de `animator` de texto, corte de cena ou o 1º segundo de uma instância de componente. Expressões, procedurais, vídeo e loops são idle e não contam. 2+ baldes inativos seguidos → `sem evento novo por 3.5 s (0.50s–4.00s): idle não conta como acontecimento`; fix `traga a próxima entrada para 1.00s (meio do vão) ou corte o trecho`.
  - `tween-pace` (**info**): segmento de `x/y/scale*/opacity/rotation` com mudança, fora de `hold`. `< 0,2 s` → `tween rápido: 0.10 s em "x" — lê como salto`; `> 2,0 s` → `tween lento: 3.00 s em "scale" — arrasta`, exceto linear, câmera ou camada que cobre o quadro (`coversFrame`, `lint.ts:1738`): deriva deliberada, já julgada por `linear-motion`.
  - `offscreen-most` (**info**): amostras a cada 0,1 s da janela ativa com opacidade efetiva > 0,05 (`worldOpacity`, `lint.ts:2453`); a caixa (`worldRect`, `lint.ts:472`) totalmente fora do quadro em > 50 % delas → `fora do quadro em 100% do tempo visível`.
  - `stagger-irregular` (**info**): ≥ 3 camadas da mesma cena cujo 1º segmento anima o mesmo conjunto de caminhos com a mesma duração (±0,05 s) e cujos inícios cabem em < 4× a duração; maior desvio dos vãos > 30 % da média → fix com os inícios regulares `comece em 0.00, 0.17, 0.33, 0.50 s (passo 0.17 s)`.
  - `camera` (**warn**), três mensagens:
    - (a) mais de 2 movimentos numa camada `camera` (movimento = segmentos de qualquer caminho acima do ruído — x/y ≥ 2 px, scale ≥ 0,005, rotation ≥ 0,5°, `props.*` ≥ 1 — unidos quando se sobrepõem ou distam < 0,1 s): `a câmera faz 3 movimentos nesta cena (0.00–1.00 s, 2.00–3.00 s, 4.00–5.00 s): mais de 2 por plano vira passeio`;
    - (b) easing `spring`/`back`/`elastic`/`bounce` num segmento da câmera: `câmera com mola/back: o mundo balança num barbante` → `expoOut nos pousos, easeInOut no reposicionamento`;
    - (c) duas câmeras visíveis ativas ao mesmo tempo: `duas câmeras ativas em 0.00–2.00 s: só a primeira da lista vale` (`activeCamera`, `src/render/geometry.ts:369`).

- [ ] **Step 1: Testes que falham** (helpers `proj` e `only` como em `tests/unit/lint.test.ts:15-18`)

```ts
const R = (o = {}) => layer.rect({ x: 540, y: 960, width: 200, height: 200, color: '#fff', ...o });
it('film-silent só sem trilha e sem vídeo com som', () => {
  const p = proj(scene('a', 4, [R()]));
  expect(only(p, 'film-silent')).toEqual([expect.objectContaining({ severity: 'warn', path: 'audio', time: 0 })]);
  expect(only({ ...p, audio: [{ id: 'm', assetId: 'm', start: 0, duration: 4 }] } as never, 'film-silent')).toEqual([]);
});
it('dead-zone marca o vão entre eventos, ignora o fim', () => {
  const p = proj(scene('a', 6, [R({ keys: { x: [kf(0, 300, ease.expoOut), kf(0.5, 540)] } }), R({ keys: { y: [kf(4, 900, ease.expoOut), kf(4.5, 960)] } })]));
  expect(only(p, 'dead-zone')).toEqual([expect.objectContaining({ severity: 'info', time: 0.5, message: expect.stringMatching(/sem evento novo por 3\.5 s \(0\.50s–4\.00s\)/) })]);
});
it('tween-pace: rápido e lento', () => {
  const p = proj(scene('a', 4, [R({ keys: { scale: [kf(0, 0.5, ease.expoOut), kf(3, 1)] } }), R({ keys: { x: [kf(1, 300, ease.expoOut), kf(1.1, 540)] } })]));
  expect(only(p, 'tween-pace').map((i) => [i.time, /lento|rápido/.exec(i.message)![0]])).toEqual([[0, 'lento'], [1, 'rápido']]);
});
it('offscreen-most', () => expect(only(proj(scene('a', 2, [R({ x: -500 })])), 'offscreen-most')).toHaveLength(1));
it('stagger irregular sugere passo regular; regular não avisa', () => {
  const cards = (starts: number[]) => starts.map((s) => R({ keys: { opacity: [kf(s, 0, ease.expoOut), kf(s + 0.4, 1)] } }));
  expect(only(proj(scene('a', 3, cards([0, 0.1, 0.2, 0.5]))), 'stagger-irregular')[0].fix).toBe('comece em 0.00, 0.17, 0.33, 0.50 s (passo 0.17 s)');
  expect(only(proj(scene('a', 3, cards([0, 0.1, 0.2, 0.3]))), 'stagger-irregular')).toEqual([]);
});
it('camera: 3 movimentos, mola e duas câmeras', () => {
  const moves = layer.camera({ keys: { zoom: [kf(0, 1, ease.inOut), kf(1, 1.1)], x: [kf(2, 540, ease.inOut), kf(3, 600)] } });
  (moves.keyframes as Record<string, unknown[]>).scale.push(kf(4, 1.1, ease.inOut), kf(5, 1.2));   // 3º movimento
  expect(only(proj(scene('a', 6, [R(), moves])), 'camera')[0].message).toMatch(/3 movimentos/);
  expect(only(proj(scene('a', 2, [R(), layer.camera({ keys: { zoom: [kf(0, 1, ease.bouncy), kf(1, 1.2)] } })])), 'camera')[0].message).toMatch(/mola/);
  expect(only(proj(scene('a', 2, [R(), layer.camera({}), layer.camera({})])), 'camera')[0].message).toMatch(/duas câmeras/);
});
it('receitas de cena do catálogo: nenhum warn de camera', () => {
  for (const r of CATALOG.filter((x) => x.category === 'cena' && x.target === 'scene' && !x.edit))
    expect(lintProject(previewProject(r).project).filter((i) => i.rule === 'camera'), r.id).toEqual([]);
});
```
(Confira em `src/sdk/index.ts:586-600` como `layer.camera` guarda `keys.zoom` (vira `scale`) e ajuste o terceiro movimento ao formato real das keyframes.)

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/lint-v14-map.test.ts` → FAIL.
- [ ] **Step 3: Implementar** as 6 regras em `lint.ts`, com uma função `rule…` por regra, no estilo de `rulePacing` (`:1460`). As regras usam `each`, `isShown`, `windowEnd`, `worldRect`, `worldOpacity` e `coversFrame`.
- [ ] **Step 4: Rodar** — `npx vitest run tests/unit` → PASS. Se algum teste antigo checar `ready === true` do crítico num projeto mudo, passe `rules: {"film-silent": false}` nesse teste e anote no commit.
- [ ] **Step 5: Commit** — `git commit -m "v1.4 C2: film-silent, mapa de animação (zona morta, ritmo de tween, fora do quadro, stagger) e câmera"`

---

### Task 3: Motion spec declarativa (`motion-spec.json`)

**Files:**
- Create: `src/model/motionSpec.ts` (schema zod puro)
- Modify: `src/node/lint.ts` (regra `motion-spec`, `checkMotionSpec`, leitura do arquivo via `opts.dir`)
- Test: `tests/unit/motion-spec.test.ts`

**Decisão:** a spec mora num arquivo opcional `<projeto>/motion-spec.json`, fora do `project.json`. Assim o schema do
projeto e o `docs/project.schema.json` não mudam, e a spec pode ser escrita pelo diretor antes de o projeto existir.

**Interfaces:**
- Produces:
  - `MotionSpecSchema = z.object({ checks: z.array(SpecCheckSchema).max(50) })`: cada item tem `id?`, `why?` e **exatamente uma** chave (`refine`): `appearsBy: { layer; t }`, `before: { layer; other }`, `staysInFrame: { layer; start?; end? }`, `keepsMoving: { start; end; layer?; maxStill? = 1 }`. Tempos em segundos do filme; `id` padrão `<tipo> <layer>`.
  - `parseMotionSpec(json: unknown): { spec: MotionSpec } | { error: string }` (mensagem do zod em pt-BR curto); `type SpecState = 'pass' | 'fail' | 'unverified'`; `interface SpecResult { id: string; kind: string; state: SpecState; detail: string; fix?: string; time?: number }`.
  - `checkMotionSpec(project: Project, spec: MotionSpec): SpecResult[]` em `lint.ts` (camada por id ou nome; o 1º instante visível `T` é o menor entre as cenas, varrendo a cada `1/fps` com `onScreen`, `lint.ts:2461`):
    - `appearsBy`: `pass` se `T ≤ t`; `fail` com `detail` `"Logo" só aparece inteiro em 2.10s (pedido: até 1.50s)` e `fix` `pouse "Logo" até 1.40s (folga 0.10 s): start/delay menores ou entrada mais curta` (folga = `max(2/fps, 0,1)`);
    - `before`: `pass` se `T(layer) < T(other) − 1/fps`;
    - `staysInFrame` (padrão: a janela ativa): caixa sai ≤ 2 px → `pass`; 2–8 px → `pass` com `detail` `toca a borda (5 px em 2.40s)`; ≥ 8 px → `fail` com tempo e px;
    - `keepsMoving`: maior vão sem `pacingMotions` (`lint.ts:1510`, filtrado por `layer` pelo nome) em `[start, end]`; `fail` se passar de `maxStill`;
    - **`unverified`**: camada só dentro de `comps[].layers` ou peça de componente (`camada dentro de composição: meça a camada que a contém`); `appearsBy`/`before` em `procedural` (`o procedural desenha o próprio conteúdo: confira na folha`). Camada inexistente: `fail` com `didYouMean`.
  - Regra `motion-spec`: cada `fail` vira **warn** (`path: 'motion-spec.json#<id>'`, `time`, `message = detail`, `fix`). Spec inválida vira uma única issue **error**, `motion-spec.json inválido: …`. `LintOptions` ganha `spec?: MotionSpec | null`; sem `spec`, com `dir`, o lint lê `<dir>/motion-spec.json` se existir.

- [ ] **Step 1: Testes que falham**

```ts
const logo = (start: number) => layer.rect({ id: 'logo', name: 'Logo', x: 540, y: 960, width: 300, height: 300, start, color: '#fff' });
const p = proj(scene('a', 4, [logo(2.1), layer.text('CTA', { id: 'cta', x: 540, y: 1500, size: 90 })]));
it('appearsBy falha com o número e a folga', () => {
  const [r] = checkMotionSpec(p, { checks: [{ appearsBy: { layer: 'Logo', t: 1.5 } }] });
  expect(r).toMatchObject({ state: 'fail', detail: '"Logo" só aparece inteiro em 2.10s (pedido: até 1.50s)', fix: expect.stringMatching(/^pouse "Logo" até 1\.40s/) });
});
it('before e staysInFrame', () => {
  const out = checkMotionSpec(p, { checks: [{ before: { layer: 'cta', other: 'Logo' } }, { staysInFrame: { layer: 'Logo' } }] });
  expect(out.map((r) => r.state)).toEqual(['pass', 'pass']);
});
it('camada errada sugere; procedural fica unverified', () => {
  expect(checkMotionSpec(p, { checks: [{ appearsBy: { layer: 'Lgoo', t: 1 } }] })[0].detail).toMatch(/você quis dizer "Logo"/);
  const q = proj(scene('a', 2, [layer.procedural('chart.bars', { id: 'g', x: 540, y: 960, width: 600, height: 600 })]));
  expect(checkMotionSpec(q, { checks: [{ appearsBy: { layer: 'g', t: 1 } }] })[0].state).toBe('unverified');
});
it('lint lê motion-spec.json do projeto; arquivo inválido é erro', () => {
  const dir = tmpDir(p);
  fs.writeFileSync(path.join(dir, 'motion-spec.json'), JSON.stringify({ checks: [{ id: 'logo-cedo', appearsBy: { layer: 'Logo', t: 1.5 } }] }));
  expect(lintProject(p, { dir }).filter((i) => i.rule === 'motion-spec')).toEqual([expect.objectContaining({ severity: 'warn', path: 'motion-spec.json#logo-cedo', time: 2.1 })]);
  fs.writeFileSync(path.join(dir, 'motion-spec.json'), '{"checks":[{"appearsBy":{}}]}');
  expect(lintProject(p, { dir }).find((i) => i.rule === 'motion-spec')?.severity).toBe('error');
});
```

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/motion-spec.test.ts` → FAIL.
- [ ] **Step 3: Implementar** o schema, `parseMotionSpec`, `checkMotionSpec` e a regra. Exporte de `src/node/index.ts`: `checkMotionSpec`, `parseMotionSpec`, `MotionSpecSchema` e os tipos.
- [ ] **Step 4: Rodar** — `npx vitest run tests/unit/motion-spec.test.ts tests/unit/lint.test.ts` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "v1.4 C3: motion-spec.json (appearsBy, before, staysInFrame, keepsMoving) conferida pelo lint"`

---

### Task 4: `video_check`, o gate de todos os quadros do MP4

**Files:**
- Create: `src/node/videoCheck.ts`, `src/render/uniform.ts`
- Modify: `mcp/server.ts`: ferramenta `video_check` (perto de `render_video`, :969) e `render_video` com `check`; `cli/index.ts` (comando `check` e `render --no-check`)
- Test: `tests/unit/video-check.test.ts`

**Interfaces:**
- Produces:
  - `src/render/uniform.ts` (puro, seguro no navegador — `tests/unit/browser-safe.test.ts`): `nearUniform(luma: ArrayLike<number>, tol = 6): { share: number; value: number }` (fração de pixels a até `tol` da mediana, histograma de 256), `lumaOf(rgba): Uint8Array` (0,299/0,587/0,114), `UNIFORM_SHARE = 0.995`.
  - `type Tier = 'ok' | 'note' | 'fix'`; `type VideoCheckName = 'vazio' | 'congelado' | 'nada-novo' | 'salto' | 'jitter' | 'flicker' | 'av-offset' | 'loudness' | 'cortes'`; `interface VideoEvent { check: VideoCheckName; tier: Tier; at: number; end?: number; message: string; fix: string }`; `interface GrayFrames { fps: number; width: number; height: number; frames: Uint8Array[] }`.
  - `analyzeContinuity(g: GrayFrames, o: { cuts?: number[]; start?: number } = {}): VideoEvent[]`, puro; `d(a,b)` = média de |a−b|; `at` = 1º quadro/fps, `end` = (último + 1)/fps; eventos do mesmo tipo a ≤ 2 quadros se fundem:
    - **vazio:** `nearUniform(f).share ≥ UNIFORM_SHARE` seguido; ≥ 0,3 s → `fix`, menos → `note`. Corrida vazia não sai também como congelada.
    - **congelado:** `d(f[i], f[i−1]) < 0,5` seguido por > 1,5 s → `fix`; tocando o fim do vídeo, `note` de 1,5 a 3,5 s e `fix` acima.
    - **nada-novo:** a cada 0,25 s, janela de 2,5 s que não toca o fim com `max d(f[j], f[i]) < 3` e algum `d` consecutivo ≥ 0,5 (não é congelado); janelas vizinhas se fundem; `note`, ou `fix` se o trecho somar ≥ 4 s.
    - **salto:** `c[i] = d(f[i], f[i−1])`, base = mediana de `c[i−2..i+2]` sem `i`; salto se `c[i] > max(base + 3, 2·base)`. Em corte (`cuts` ±1 quadro) é só corte seco. Fora de corte: `fix` se o quadro seguinte volta (`d(f[i+1], f[i−1]) < base + 3`: pop de 1 quadro, e o salto de volta faz parte dele); se não, `note`. **jitter:** ≥ 3 saltos fora de corte em 0,5 s → `fix`.
    - **flicker:** pixel parado em `i` se `|f[i−3]−f[i+3]| < 6` e todo `k` de `[i−12, i+12]` fora de `[i−2, i+2]` difere < 6 de `f[i−3]`; exige ≥ 5 % de parados; nota = média de `|f[i]−f[i−1]|` nos parados; flicker se `nota > max(mediana(±12) + 2, 3·mediana)` e longe (±2) de um salto; `note` se `nota < 5·base`, senão `fix`.
  - `readGrayFrames(file, o: { start?; end?; maxSide? = 160 }): Promise<GrayFrames>`: `execFile('ffmpeg', ['-v','error','-ss',…,'-t',…,'-i',file,'-vf','scale=…:flags=area,format=gray','-f','rawvideo','-'])`, `maxBuffer` 512 MiB, timeout 120 s; até 120 s / 3600 quadros por chamada, senão `Error('vídeo longo: passe start e end (até 120 s por chamada)')`. `probeStreams(file)` (`ffprobe -show_streams -of json`: `start_time`/`duration` de vídeo e áudio, fps). `measureLoudness(file): { lufs; truePeak } | null` (`ebur128=peak=true`, lê `I:` e `Peak:` do resumo).
  - `interface VideoCheckResult { file: string; duration: number; frames: number; seconds: number; tier: Tier; events: VideoEvent[]; ran: VideoCheckName[]; skipped: { check: VideoCheckName | 'atual'; why: string }[]; loudness?: { lufs: number | null; truePeak: number | null } }`
  - `checkVideo(file, o: { dir?: string; start?: number; end?: number } = {}): Promise<VideoCheckResult>`: continuidade, mais
    - **av-offset:** `note` se `|v.start − a.start|` ou `|a.end − v.end|` ≥ 1 quadro; **loudness:** `fix` se pico real > −1 dBTP; `note` se I < −20 ou > −9 LUFS, ou > 1,5 longe de `settings.loudness`;
    - **cortes:** com `dir`, nos inícios de cena; `note` se ≥ 3 cortes e todos secos. Sem `dir` → `skipped` (`sem o projeto não sei onde ficam os cortes`). Sem áudio → `skipped` `loudness`/`av-offset` (`o arquivo não tem som`). Sem ffmpeg → lança `ffmpegMissingMessage` (`server/exporter.ts:87`).
    - com `dir` e MP4 mais velho que `project.json`: `skipped {check:'atual', why:'o MP4 é mais velho que o project.json: rode render_video'}` e `tier` no mínimo `note`.
  - `formatVideoCheck(r)`: `video_check: FIX · 2 a corrigir, 1 nota · 8.0 s, 240 quadros em 1.9 s`; uma linha por evento (`fix   3.20–5.00s  congelado  imagem parada por 1.8 s → <fix>`); `ok: salto, flicker, loudness (-14.1 LUFS · pico -1.6 dBTP)`; `não rodaram: cortes (sem o projeto …)`.
  - **MCP `video_check`** `{ dir?: string, file?: string, start?: number, end?: number }` (`readOnlyHint`). Sem `file`, usa o mesmo alvo padrão do `render_video` (`<dir>/exports/<nome>.mp4`). Sem os dois: `refuse('invalid', 'passe dir ou file', …)`. Arquivo ausente: `refuse('not_found', …, 'rode render_video antes')`.
  - **`render_video`** ganha `check: z.boolean().optional().describe('roda o video_check no MP4 (padrão: sim)')`. Para `mp4`, salvo com `check: false`, acrescenta `\n` + `formatVideoCheck` ao fim do texto de hoje. CLI: `motionlabs check <mp4|pasta> [--start s --end s] [--json]` e `render --no-check`.

- [ ] **Step 1: Testes que falham**

```ts
const W = 16, H = 9;
const solid = (v: number) => new Uint8Array(W * H).fill(v);
const ramp = (n: number, from = 50) => [...Array(n)].map((_, k) => solid(from + k));          // muda 1 por quadro
const g = (frames: Uint8Array[]) => ({ fps: 10, width: W, height: H, frames });
const only = (ev: VideoEvent[], c: VideoCheckName) => ev.filter((e) => e.check === c);
it('pop de 1 quadro fora de corte = fix; degrau no corte não é evento', () => {
  const f = ramp(30); f[15] = solid(200);
  expect(only(analyzeContinuity(g(f)), 'salto')).toEqual([expect.objectContaining({ tier: 'fix', at: 1.5 })]);
  const step = ramp(30).map((x, k) => (k >= 15 ? solid(150 + k) : x));
  expect(only(analyzeContinuity(g(step), { cuts: [1.5] }), 'salto')).toEqual([]);
});
it('congelado > 1,5 s no meio = fix com início e fim', () => {
  const mov = (k: number) => Uint8Array.from({ length: W * H }, (_, i) => (i * 7 + k * 3) % 256);
  const f = [...[...Array(10)].map((_, k) => mov(k)), ...Array(20).fill(mov(10)), ...[...Array(10)].map((_, k) => mov(11 + k))];
  expect(only(analyzeContinuity(g(f)), 'congelado')).toEqual([expect.objectContaining({ tier: 'fix', at: 1, end: 3 })]);
});
it('flicker em fundo parado', () => {
  const frame = (k: number, bg: number) => { const a = solid(bg); for (let y = 2; y < 6; y++) for (let x = 0; x < 4; x++) a[y * W + ((x + k) % W)] = 250; return a; };
  const f = [...Array(40)].map((_, k) => frame(k, k === 20 ? 106 : 100));   // +6 só no fundo: abaixo do limiar de salto
  expect(only(analyzeContinuity(g(f)), 'flicker')).toEqual([expect.objectContaining({ at: 2 })]);
});
it('nearUniform', () => {
  expect(nearUniform(solid(16)).share).toBe(1);
  const a = solid(16); a.fill(240, 0, 2); expect(nearUniform(a).share).toBeCloseTo(142 / 144, 5);
});
it.skipIf(!ffmpegAvailable().ok)('MP4 real: 2 s pretos viram vazio; som medido; cortes sem projeto não rodam', async () => {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ml-vc-')), 'v.mp4');
  execFileSync('ffmpeg', ['-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=1', '-f', 'lavfi', '-i', 'color=c=black:size=320x180:rate=30:duration=2',
    '-f', 'lavfi', '-i', 'sine=frequency=440:duration=3', '-filter_complex', '[0:v][1:v]concat=n=2:v=1[v]', '-map', '[v]', '-map', '2:a',
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', file]);
  const r = await checkVideo(file);
  const vazio = r.events.find((e) => e.check === 'vazio')!;
  expect([vazio.tier, Math.round(vazio.at * 10) / 10]).toEqual(['fix', 1]);
  expect(r.ran).toContain('loudness');
  expect(r.skipped).toEqual([expect.objectContaining({ check: 'cortes' })]);
  expect(formatVideoCheck(r)).toMatch(/^video_check: FIX · /);
});
```

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/video-check.test.ts` → FAIL.
- [ ] **Step 3: Implementar** os dois módulos, a ferramenta, o `check` do `render_video` e os comandos da CLI. Exporte `checkVideo` e `formatVideoCheck` de `src/node/index.ts`. Um teste MCP no mesmo arquivo cobre `video_check` sem `dir`/`file` → `Recusado (invalid)`.
- [ ] **Step 4: Rodar** → PASS (o caso com ffmpeg roda nesta máquina).
- [ ] **Step 5: Commit** — `git commit -m "v1.4 C4: video_check — gate de todos os quadros do MP4 por ffmpeg (vazio, congelado, saltos, flicker, som)"`

---

### Task 5: `layer_measure`: caixa, cor e fonte de uma camada em t, sem pixels

**Files:**
- Create: `src/node/measure.ts`
- Modify: `src/node/lint.ts` (exportar `measureGeometry`), `mcp/server.ts` (ferramenta), `cli/index.ts` (comando `measure`)
- Test: `tests/unit/layer-measure.test.ts`

**Interfaces:**
- Consumes: `worldRect` (`lint.ts:472`, que já aplica pais, câmera e projeção 3D, igual ao render) e `worldOpacity` (`:2453`); `evaluatedLayer` (`src/model/interpolate.ts`); `bundledFamily` (`src/render/textMetrics.ts:16`); `didYouMean` (plano 1).
- Produces:
  - `measureGeometry(project, layer, lt, scene): { rect; matrix; opacity }` em `lint.ts`. Ajusta `projection`/`current` como `boxToFrame` (`:510`) faz. `layerRect` (`:520`) não ajusta.
  - `interface LayerMeasure { scene: number; sceneName: string; layerId: string; layerName: string; type: string; at: number; localTime: number; active: boolean; box: { x0: number; y0: number; x1: number; y1: number; w: number; h: number; cx: number; cy: number }; inside: number; opacity: number; rotation: number; color?: string; font?: { family: string; weight: number; size: number; screenSize: number; measured: boolean } }`: números com 1 casa; `inside` = fração da caixa dentro do quadro; `screenSize` = `fontSize × hypot(matrix[2], matrix[3])`; `measured: false` quando a fonte não é embutida (largura estimada a 0,58 em).
  - `measureLayer(project: Project, q: { layer: string; at: number }): LayerMeasure`: a camada (id ou nome) na cena que contém `at`. Erros em pt-BR: em outra cena → `"Logo" não está na cena 2 em 3.00s; está nas cenas 1, 3`; inexistente → `didYouMean`; só dentro de `comps` → `camada dentro de composição: meça a camada comp`.
  - `formatMeasure(m)`: `"Título" (text) em 1.00s · cena 1 "Abre" +1.00 · caixa 340.0,880.0 → 740.0,1040.0 (400.0×160.0) · 100% no quadro · opacidade 1 · cor #ffffff · Inter 700 100 px (na tela 200 px)`; fonte com `(estimada)` quando `measured` é falso.
  - MCP `layer_measure {dir, layer, at: TimeSpec}` (`readOnlyHint`; `at` passa por `timeArg`; erros via `refusalFromError`). CLI `motionlabs measure <pasta> <camada> --at <t> [--json]`. Exporte `measureLayer` e `formatMeasure` de `src/node/index.ts`.

- [ ] **Step 1: Testes que falham**

```ts
const caixa = layer.rect({ id: 'caixa', x: 540, y: 960, width: 200, height: 100, color: '#ff0000', keys: { x: [kf(0, 540), kf(1, 640)] } });
const titulo = layer.text('Olá', { id: 'titulo', x: 540, y: 300, size: 100, font: 'Inter' });
const p = project({ name: 'm', aspect: '9:16', scenes: [scene('Abre', 2, [caixa])] });
const zoom = project({ name: 'z', aspect: '9:16', scenes: [scene('Abre', 2, [titulo, layer.camera({ zoom: 2 })])] });
it('caixa exata no tempo do filme', () => {
  const m = measureLayer(p, { layer: 'caixa', at: 1 });
  expect(m.box).toEqual({ x0: 540, y0: 910, x1: 740, y1: 1010, w: 200, h: 100, cx: 640, cy: 960 });
  expect([m.inside, m.opacity, m.color]).toEqual([1, 1, '#ff0000']);
});
it('tamanho de fonte na tela inclui o zoom da câmera', () => {
  expect(measureLayer(zoom, { layer: 'titulo', at: 0.5 }).font).toMatchObject({ family: 'Inter', size: 100, screenSize: 200, measured: true });
});
it('nome errado sugere', () => expect(() => measureLayer(p, { layer: 'caxa', at: 1 })).toThrow(/você quis dizer "caixa"/));
```

- [ ] **Step 2: Rodar e ver falhar** → FAIL.
- [ ] **Step 3: Implementar** `measureGeometry`, o módulo, a ferramenta e o comando. Um teste MCP: `layer_measure` devolve o texto de `formatMeasure`.
- [ ] **Step 4: Rodar** — `npx vitest run tests/unit/layer-measure.test.ts` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "v1.4 C5: layer_measure — caixa, cor e fonte de uma camada em t, pelo avaliador de geometria"`

---

### Task 6: Quadro quase uniforme na folha e tira em volta dos cortes

**Files:**
- Modify: `src/render-page/main.ts` (`window.__sheet`, :190-221), `src/node/engine.ts` (`StillsResult` :151, `renderStillsImpl` :160-189), `src/node/engineState.ts` (`StillsOptions` :35-44, `stillTimes` :47)
- Modify: `mcp/server.ts` `render_stills` (:942), `cli/index.ts` `stills` (:868)
- Test: `tests/unit/stills-times.test.ts` (puro) e `tests/e2e/review-v14.spec.ts` (motor)

**Interfaces:**
- Consumes: `nearUniform`, `lumaOf`, `UNIFORM_SHARE` (Task 4).
- Produces:
  - Depois de desenhar cada miniatura, `__sheet` mede `nearUniform(lumaOf(getImageData))`; com `share ≥ UNIFORM_SHARE` guarda `{ time, color }` (hex da média RGB). `window.__sheetUniform()` devolve a lista da última folha, como `__sheetErrors`. `StillsResult.uniform: { time: number; color: string }[]`.
  - `StillsOptions.cuts?: boolean` e `stillTimes(durationSec, fps, opts, sceneStarts: number[] = [])`: com `cuts`, para cada início de cena > 0, de `start − 0,3` a `start + 0,5` a cada 0,1 s, no quadro, sem repetir, até 200 (ignora `every`/`times`).
  - `render_stills` ganha `cuts: z.boolean().optional().describe('tira em volta de cada corte: −0,3 s a +0,5 s a cada 0,1 s')`; com `uniform` não vazio, uma linha no fim: `Quadro quase uniforme (#0f1115) em 0.00, 2.40 s: buraco ou pico de cobertura? Confira; se for buraco, traga conteúdo para esse instante.` CLI: `stills --cuts`.

- [ ] **Step 1: Teste puro que falha** — `stillTimes(6, 30, { cuts: true }, [0, 2.5])` devolve `[2.2, 2.3, …, 3.0]` (9 tempos, cada um múltiplo de 1/30). Com `[0, 2.5, 4.2]` são 18.
- [ ] **Step 2: Teste e2e que falha** (`tests/e2e/review-v14.spec.ts`): projeto 9:16 de 3 s com uma cena `a` de 1 s só com o fundo e uma cena `b` de 2 s com um retângulo 600×600. `renderStills(dir, { times: [0.5, 1.5] })` deve ter `uniform` = `[{ time: 0.5, color: <hex do fundo> }]`.
- [ ] **Step 3: Rodar e ver falhar** — `npx vitest run tests/unit/stills-times.test.ts` e `E2E_PORT=5421 npx playwright test tests/e2e/review-v14.spec.ts` → FAIL.
- [ ] **Step 4: Implementar.**
- [ ] **Step 5: Pureza** — `node bin/motionlabs.mjs run scripts/regress.ts check` → sem diferença; e o PNG de `motionlabs stills` do projeto do e2e tem os mesmos bytes antes (worktree no commit anterior) e depois.
- [ ] **Step 6: Commit** — `git commit -m "v1.4 C6: quadro quase uniforme na folha e tira em volta de cada corte"`

---

### Task 7: Review com checagens `pass | fail | unverified`, memória no lint e no review

**Files:**
- Modify: `src/node/review.ts` (`ReviewResult` :32-42, `reviewProject` :63-118, `formatReview` :489-496)
- Modify: `src/render-page/main.ts`: o `catch` de `__htmlOverflow` (:230) passa a devolver `{ key, problems: [], failed: true }`
- Modify: `mcp/server.ts` `project_lint` (:474-500) e `project_review` (:884-919); `cli/index.ts` `lint` (:403) e `review` (:828)
- Test: `tests/unit/review-checks.test.ts` (puro) e `tests/e2e/review-v14.spec.ts` (acrescentar)

**Interfaces:**
- Consumes: `lintWithMemory`, `formatLintDelta`, `formatLintGrouped`, `lintScope` (Task 1); `checkMotionSpec` (Task 3); `checkVideo` (Task 4); `__sheetUniform` (Task 6).
- Produces:
  - `type CheckState = 'pass' | 'fail' | 'unverified'`; `interface ReviewCheck { name: string; state: CheckState; detail?: string }`.
  - `ReviewResult` ganha `checks: ReviewCheck[]` e `memory?: LintDelta`; `ReviewOptions` ganha `video?: boolean` (padrão `true`). Checagens, na ordem:
    - `lint` (`fail` com `error`/`warn`); `motion-spec "<id>"` (uma por item, estado de `checkMotionSpec`); `desenho` (layer-error);
    - `html` (só com camadas html; algum `failed` → `unverified` `N camada(s) html não puderam ser medidas`);
    - `quadro uniforme` (de `__sheetUniform`; fora de ±0,2 s de um corte vira issue `uniform-frame` **warn**, perto do corte `info`; a regra entra em `LINT_RULES`);
    - `pixels` (só com `pixels: true`; se a análise lançar → `unverified` com a mensagem);
    - `vídeo` (MP4 padrão: ausente → `unverified` `sem MP4: render_video`; mais velho que o projeto → `unverified`; senão `checkVideo(file, {dir})`, `fail` se o tier for `fix`).
  - `formatReview` acrescenta **depois** de `revisão em X s`: `Checagens: 6 passaram, 1 falhou, 2 não rodaram — vídeo (sem MP4: render_video), motion-spec "logo-cedo" (camada dentro de composição)` (singular `passou/falhou/não rodou`) e, com `memory`, as linhas de `formatLintDelta`.
  - `project_lint` e `project_review` ganham `group: z.boolean().optional().describe('relatório agrupado por regra (menos texto em loops de correção)')`. Os dois chamam `lintWithMemory(dir, project, issues, lintScope({rules, pixels}), (p) => lintProject(p, {rules, dir}))`; texto de hoje (ou `formatLintGrouped`) + `formatLintDelta` no fim. CLI `lint --group` / `review --group`; o `--json` do `lint` continua a lista de issues.
  - O texto novo não leva caminho absoluto (alvos por nome de cena/camada; MP4 como `exports/<nome>.mp4`).

- [ ] **Step 1: Testes que falham**

```ts
it('formatReview: texto de hoje + Checagens no fim', () => {
  const r = { dir: 'x', invalid: [], issues: [], times: [0], seconds: 1.2, checks: [
    { name: 'lint', state: 'pass' }, { name: 'vídeo', state: 'unverified', detail: 'sem MP4: render_video' }] } as ReviewResult;
  const out = formatReview(r);
  expect(out.startsWith(`${formatLint([])}\nrevisão em 1.2 s`)).toBe(true);
  expect(out.split('\n').at(-1)).toBe('Checagens: 1 passou, 0 falharam, 1 não rodou — vídeo (sem MP4: render_video)');
});
it('project_lint: começa com o texto de hoje e lembra da chamada anterior', async () => {
  const { call, dir } = await setup();                                   // project_create + connect() de mcp-paths.test.ts
  const first = (await call('project_lint', { dir })).text;
  expect(first).toContain('Primeira checagem deste projeto');
  const again = (await call('project_lint', { dir })).text;
  expect(again).toMatch(/Desde a última checagem: 0 novos, \d+ inalterados, 0 resolvidos/);
  const grouped = (await call('project_lint', { dir, group: true })).text;           // group não muda o escopo
  expect(grouped).toContain('Desde a última checagem');
  expect((await call('project_lint', { dir, rules: { pacing: false } })).text).toContain('Regras/pixels diferentes');
});
```
- [ ] **Step 2: Teste e2e** (acrescentar a `review-v14.spec.ts`): no projeto da Task 6, `motionlabs review <dir> --json` traz um `checks` com `{name:'vídeo', state:'unverified'}`. Depois de `motionlabs render <dir>`, o mesmo campo vem com `state` `pass` ou `fail`, nunca `unverified`. Escreva em `motion-spec.json` um `appearsBy` que falha; o texto do review deve conter `motion-spec "`.
- [ ] **Step 3: Rodar e ver falhar** → FAIL.
- [ ] **Step 4: Implementar.** Garanta que `tests/e2e/lint.spec.ts` e `tests/e2e/review.spec.ts` continuam passando sem mudança.
- [ ] **Step 5: Rodar** — `npx vitest run tests/unit` e `E2E_PORT=5421 npx playwright test tests/e2e/review-v14.spec.ts tests/e2e/review.spec.ts tests/e2e/lint.spec.ts` → PASS.
- [ ] **Step 6: Commit** — `git commit -m "v1.4 C7: review com checagens pass/fail/unverified, 'N não rodaram' e lint com memória no MCP e na CLI"`

---

### Task 8: Crítico P0/P1/P2: automático e agente

**Files:**
- Modify: `src/node/critic.ts` (`Critique` :41-50, `critique` :132, `formatCritique` :318)
- Modify: `agents/motionlabs-critico.md`, `agents/motionlabs-montador.md`, `skills/motionlabs-video/SKILL.md`
- Test: `tests/unit/critic.test.ts` (acrescentar)

**Interfaces:**
- Produces:
  - `type Priority = 'P0' | 'P1' | 'P2'`; `interface PriorityItem { level: Priority; source: string; time?: number; message: string; fix: string }`, onde `source` é a regra ou o id do critério.
  - `Critique.priorities: PriorityItem[]`: **P0** (bloqueia) = issue `error`, sinal `strong`, e `motion-spec`/`uniform-frame` em `warn`; **P1** (melhora) = demais `warn` e sinais fracos; **P2** (polimento) = `info` de `dead-zone`, `tween-pace`, `stagger-irregular`, `offscreen-most`, `text-scale`, `crossfade-only` e `off-style`. Sem repetição por `level + fix`; ordem P0 → P2 e, no nível, por tempo.
  - A nota (`estimate`, `ready`) e o texto de hoje **não mudam**. `formatCritique` acrescenta no fim `Prioridades: P0 bloqueia 1 · P1 melhora 2 · P2 polimento 1` e até 6 P0, 6 P1 e 4 P2 (`  P0 2.10s motion-spec: <message> → <fix>`, `  (+N)` se passar).
- `agents/motionlabs-critico.md` reescrito:
  - **sem nota geral**: saída em P0/P1/P2; APROVADO = zero P0 e nenhuma checagem do review "não rodou" sem motivo escrito;
  - **tira em volta de cada corte** (`render_stills {cuts: true}` / `stills --cuts`); **medir antes de opinar**: `project_review` (checagens), `video_check` no MP4, `layer_measure` em qualquer dúvida de tamanho/borda/cor ("o modelo não mede pixel de cabeça");
  - `CRITICA.md` (o nome **continua**, porque o montador e a skill o leem) com `P0 — bloqueia`, `P1 — melhora`, `P2 — polimento`, `Não mexer` e a tabela **Medido vs. olhado** (`item | medido (ferramenta + número) | olhado (quadro, s) | concordam?`);
  - `tools:` ganha `mcp__motionlabs__video_check` e `mcp__motionlabs__layer_measure`.
- **Passada cega** no orquestrador (um subagente não abre outro): a skill gera `geral.png` (`--every 0.25`) e `cortes.png` (`--cuts`) em `<projeto>/.motionlabs/critica/`, chama `motionlabs-critico` com `MODO CEGO` e só os dois caminhos (lê só as imagens e devolve o que vê por segundo, sem gravar), e depois o crítico normal com essas notas, que entram na tabela como "olhado (cego)".
- `motionlabs-montador.md`: todos os P0, depois os P1 que couberem; P2 só com rodada sobrando. `SKILL.md`: passos 3 e 5 trocam "bloqueia"/"nota" por P0 e incluem a passada cega.

- [ ] **Step 1: Teste que falha**

```ts
it('P0/P1/P2 sem mudar a nota', () => {
  const p = video();
  const issue = (rule: string, severity: 'error' | 'warn' | 'info', time = 1) => ({ rule, severity, path: 'scenes[0]', time, message: rule, fix: `corrija ${rule}` }) as LintIssue;
  const c = critique(p, [issue('layer-error', 'error'), issue('tiny-text', 'warn', 2), issue('tween-pace', 'info', 3)]);
  expect(c.priorities.filter((x) => ['layer-error', 'tiny-text', 'tween-pace'].includes(x.source)).map((x) => [x.level, x.source]))
    .toEqual([['P0', 'layer-error'], ['P1', 'tiny-text'], ['P2', 'tween-pace']]);
  const text = formatCritique(c);
  const head = text.slice(0, text.indexOf('\nPrioridades: '));
  expect(head.split('\n').at(-1)).toMatch(/^  \d+\. /);            // o bloco de hoje termina nas perguntas numeradas
  expect(text).toMatch(/\nPrioridades: P0 bloqueia \d+ · P1 melhora \d+ · P2 polimento \d+/);
});
```
- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/critic.test.ts` → FAIL.
- [ ] **Step 3: Implementar** `critic.ts` e reescrever os três documentos.
- [ ] **Step 4: Rodar** — `npx vitest run tests/unit/critic.test.ts tests/unit/setup-agents.test.ts` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "v1.4 C8: crítico P0/P1/P2, passada cega, tira nos cortes e medido vs. olhado"`

---

### Task 9: Guia, SDK, changelog e verificação final

**Files:**
- Create: `docs/guide/revisao.md` (começa com `# Motionlabs — Revisão medida`, diz quando ler e como abrir — `motionlabs guide revisao`): memória do lint (`group`, RESOLVED, rodada); `motion-spec.json` com exemplo dos 4 tipos; `video_check` com a tabela de checks, limiares e tiers; `layer_measure`; quadro uniforme e `cuts`; checagens `pass/fail/unverified`; P0/P1/P2.
- Modify: `docs/guide/lint.md`: linhas da tabela para `film-silent`, `dead-zone`, `tween-pace`, `offscreen-most`, `stagger-irregular`, `camera`, `motion-spec` e `uniform-frame`.
- Modify: `docs/AGENT_GUIDE.md`: `video_check`/`layer_measure` na lista MCP (:20) e `check`/`measure` na do shell (:21); **uma** linha no passo 7 (Exporte): `depois do MP4, leia o veredito do video_check (fix = corrija antes de entregar)`; a linha `revisao` no índice de referências.
- Modify: `scripts/sdk-reference.ts` (`NODE_API` :373) e `scripts/sdk-node-examples.ts`: `checkVideo`, `measureLayer`, `checkMotionSpec`, `lintWithMemory` (JSDoc + exemplo); regenere `docs/SDK.md` com `node bin/motionlabs.mjs run scripts/sdk-reference.ts`.
- Modify: `CHANGELOG.md` (seção `1.4.0 (em andamento)` do plano 1: itens da frente C); `mcp/server.ts` `instructions` (:92): o fluxo termina em `render_video (leia o video_check)`.

- [ ] **Step 1:** Escrever os textos. Depois rodar `npx vitest run tests/unit/guide.test.ts tests/unit/sdk-reference.test.ts` → PASS (núcleo ≤ 15 mil tokens; índice = arquivos).
- [ ] **Step 2:** `npm run schema`: o schema do projeto não muda neste plano, então o comando termina sem diff em `docs/project.schema.json`.
- [ ] **Step 3:** `npm run typecheck` → sem erros.
- [ ] **Step 4:** `npm test` → PASS.
- [ ] **Step 5:** `E2E_PORT=5421 npm run test:e2e` → PASS.
- [ ] **Step 6:** `node bin/motionlabs.mjs run scripts/regress.ts check` → sem regressão. Projetos só locais podem aparecer como "faltando".
- [ ] **Step 7: Commit** — `git commit -m "v1.4 C: guia de revisão, SDK, agentes e changelog"`

---

## Fora deste plano (decisão do Mau ou de outra frente)
- **Juiz de LLM que esconde achados** (estágio "decisions" da referência estudada): custa chamadas pagas por checagem.
- **Testes A/B cegos** dos conflitos do guia (ritmo de stagger, overshoot, idle, push-in): frente G, só com ok na hora. Por
  isso `tween-pace`, `dead-zone` e `stagger-irregular` nascem como `info` e o stagger não tem teto de 0,5 s.
- **Duplicatas por `framemd5`** e comparação com referência (`frames_compare`): precisam de um vídeo de referência (v1.7).
- **Contraste em duas passadas no pixel real, oclusão por palavra, dwell de herói e `palette-size`** (relatório 14 §12, itens 4–7 e 10): cabem
  numa v1.4.x depois de medir os falsos positivos das regras deste plano.
- **`fix` com folga** em todas as regras antigas (formato "instrução + valor-alvo"): aqui só as regras novas o seguem.
