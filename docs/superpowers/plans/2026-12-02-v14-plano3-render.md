# v1.4 · Plano 3 — Render que sabe se está em dia, explica a falha e não prende o agente

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** cada export deixa um registro com a impressão digital do que renderizou. `project_read` diz se o último vídeo
está em dia; repetir `render_video` sem mudança responde na hora; falha volta com motivo fechado + frase + próximo passo;
render longo não estoura o cliente MCP (job + `render_wait` + progresso); trecho parado não é renderizado duas vezes; e
existe rascunho rápido (`draft`).

**Architecture:** quatro módulos novos, testáveis sozinhos: `src/node/renderMeta.ts` (impressão digital e
`.motionlabs/renders/<id>.meta.json`), `src/node/renderFailure.ts` (classificação, disco, vigia), `src/model/staticFrames.ts`
(puro: quadros repetidos por construção) e `mcp/renderJobs.ts` (jobs do MCP em memória). `server/exporter.ts` e
`src/render-page/main.ts` ganham reaproveitamento e escala do rascunho; `src/node/engine.ts` grava o meta e lança
`RenderError`. MCP, CLI e SDK chamam as mesmas funções.

**Tech Stack:** TypeScript, zod, `@modelcontextprotocol/sdk` 1.32.1 (`extra._meta.progressToken`, `extra.sendNotification`),
`fs.statfsSync` (Node ≥ 20.11 pelo `engines`), ffmpeg e Chromium que o motor já usa, vitest, Playwright. Nenhum pacote novo.

**Spec:** `docs/superpowers/specs/2026-12-02-v14-fusao-design.md` (frente E). **Depende do plano 1**: `refuse`,
`refusalFromError`, `RefusalKind` (`mcp/reply.ts`), envelope (`mcp/envelope.ts`) e a linha `versão:` no fim do `project_read`.
O plano 1 está mexendo em `mcp/server.ts`: as linhas citadas lá são de hoje; ache pelo nome da ferramenta.

## Global Constraints
- Parâmetro novo é opcional. `render_video` sem parâmetros novos espera até o fim e devolve as duas linhas de hoje; o novo
  entra em linhas no fim.
- `renderFrame` continua só `(project, tempo)`. O rascunho usa o `scale` que ele já aceita (`src/render/renderFrame.ts:48-54`);
  o reaproveitamento decide sem olhar pixels.
- Com reaproveitamento o vídeo sai **byte a byte igual** ao sem ele. Na dúvida, o quadro é renderizado.
- Textos ao agente em pt-BR; repositório em LF; sem material de cliente nem marca do app estudado.
- Capacidade nova: SDK (`motionlabs/node`) + MCP/CLI + `docs/guide/render.md`. Commits locais na branch `v1.4`, sem push.

## Review Focus
1. **Reaproveitamento muda o vídeo?** PNG de cada quadro idêntico com e sem, num projeto com trecho parado, corte de cena e
   filho com `lag`. → e2e da Task 5. A regra é lista do que pode, nunca do que não pode.
2. **"Atualizado" falso.** Asset trocado no disco com o mesmo id, vídeo apagado ou trocado, formato ou `draft` diferente,
   motor mudado: nenhum pode passar por atualizado. → testes da Task 1.
3. **Dois renders no mesmo `out`.** Mesmos argumentos → um render só (o 2º entra no job). Outra versão do projeto no mesmo
   `out` em curso → recusa `conflict`, nunca dois ffmpeg no mesmo `.partial`. → Task 7.
4. **Compatibilidade.** Sem `wait_seconds`, espera tudo; o teste MCP de `tests/e2e/agent.spec.ts` (`render_video {dir,out}`)
   passa sem mudança. `draft` fora de mp4 é recusado com motivo.
5. **Checagem e vigia não podem atrapalhar render bom.** `statfsSync` que lança → não checa. O vigia reinicia a cada quadro e
   só dispara com 180 s parado. A falha classificada mantém o detalhe (stderr truncado). → Task 2.

---

### Task 1: Impressão digital e meta do render

**Files:** Create `src/node/renderMeta.ts` · Test `tests/unit/render-meta.test.ts`

**Interfaces:**
- Consumes: `readProject`, `resolveProjectDir` (`src/node/io.ts:600`); `parseProject` + `normalizeProject` (como em
  `server/exporter.ts:125-126`); `sourceHash()` (`src/node/renderBundle.ts:25`); `GIF_DEFAULTS`, `ExportFormat` (`server/formats.ts`).
- Produces:
  - `interface RenderOpts { format: ExportFormat; transparent?: boolean; gif?: { fps?: number; width?: number }; draft?: boolean }`
  - `canonicalJson(v)`: JSON com chaves em ordem alfabética em todo objeto, sem `undefined`.
  - `renderFingerprint(dir, opts): string` → 16 hex do sha256 de `canonicalJson({ project, assets, opts, engine })`.
    `project` = lido e passado por `parseProject` + `normalizeProject` (espaço e ordem de chaves não contam). `assets` =
    **todos** de `project.assets` como `{ id, hash, size, mtime }` (`fs.statSync(<dir>/<relativePath>)`, mtime em ms inteiro,
    arquivo sumido → `-1`); todos e não só os usados, porque fontes são achadas por nome (um asset sem uso que muda custa no
    máximo um render a mais). `opts` = `{ format, transparent: !!transparent, gif: format==='gif' ? { fps: gif?.fps ?? 15, width: gif?.width ?? 480 } : null, draft: !!draft }`.
    `engine` = `version` do `package.json` + `sourceHash()`, uma vez por processo.
  - `interface RenderMeta { version: 1; id; out; status: 'rendering'|'done'|'error'; fingerprint; opts: RenderOpts; width; height; fps; durationSec; frames; reused?; startedAt; finishedAt?; seconds?; bytes?: number|null; failure?: { code; phrase; action } }`
  - `renderMetaId(out)`: 12 hex do sha256 de `path.resolve(out)` (minúsculas no Windows).
  - `writeRenderMeta(dir, meta: Omit<RenderMeta,'id'|'version'>)`: atômico (`.tmp` + rename) em
    `<dir>/.motionlabs/renders/<id>.meta.json`; mantém os 20 mais recentes por `mtimeMs` (empate: nome); nunca lança.
  - `readRenderMeta(dir, out)` · `lastRenderMeta(dir)` (maior `startedAt`) → `RenderMeta | null`.
  - `renderStatus(dir, out, opts): { state: 'none'|'current'|'stale'|'gone'|'failed'|'rendering'; fingerprint; meta }`, nesta
    ordem: sem meta → `none`; `rendering`; `error` → `failed`; arquivo ausente ou `bytes != null` ≠ tamanho atual → `gone`;
    impressão diferente → `stale`; senão `current`.
  - `formatRenderLine(meta, state, where)` → `último export: <where(out)> · <formato> · <estado>`; estados: `atualizado` ·
    `desatualizado (o projeto mudou depois; render_video refaz)` · `o arquivo sumiu ou foi trocado` · `falhou: <code>` ·
    `renderizando ou interrompido`.
- Decisão: o meta fica em `.motionlabs/renders/` do projeto, não ao lado do vídeo. Não suja `exports/` (que vai ao cliente),
  vale para `out` fora do projeto, e o Studio lê o mesmo arquivo.

- [ ] **Step 1: Testes que falham**

```ts
const opts = { format: 'mp4' as const };
const rename = (dir: string, n: string) => { const p = readProject(dir); p.scenes[0].name = n; writeProject(dir, p); };
it('mesma entrada, mesma impressão; formatação não conta; projeto, formato, draft e asset no disco contam', () => {
  const dir = tmpProject();                                   // createProject num mkdtemp, como em project-version.test.ts
  const svg = path.join(path.dirname(dir), 'a.svg');
  fs.writeFileSync(svg, '<svg xmlns="http://www.w3.org/2000/svg" width="10" height="10"/>');
  const [asset] = importAssets(dir, [svg]);
  const a = renderFingerprint(dir, opts);
  expect(a).toMatch(/^[0-9a-f]{16}$/);
  const f = path.join(dir, 'project.json');
  fs.writeFileSync(f, JSON.stringify(JSON.parse(fs.readFileSync(f, 'utf8')), null, 4));
  expect(renderFingerprint(dir, opts)).toBe(a);
  expect(renderFingerprint(dir, { format: 'mp4', draft: true })).not.toBe(a);
  expect(renderFingerprint(dir, { format: 'gif' })).not.toBe(renderFingerprint(dir, { format: 'gif', gif: { fps: 10 } }));
  fs.writeFileSync(path.join(dir, asset.relativePath), '<svg xmlns="http://www.w3.org/2000/svg" width="200" height="200"/>');
  const b = renderFingerprint(dir, opts);
  expect(b).not.toBe(a);
  rename(dir, 'Outra'); expect(renderFingerprint(dir, opts)).not.toBe(b);
});
it('estado: none → current → gone → stale', () => {
  const dir = tmpProject(); const out = path.join(dir, 'exports', 'v.mp4');
  expect(renderStatus(dir, out, opts).state).toBe('none');
  fs.mkdirSync(path.dirname(out), { recursive: true }); fs.writeFileSync(out, 'video');
  writeRenderMeta(dir, { out, status: 'done', fingerprint: renderFingerprint(dir, opts), opts, width: 2, height: 2, fps: 30,
    durationSec: 1, frames: 30, startedAt: 1, finishedAt: 2, seconds: 1, bytes: 5 });
  expect(renderStatus(dir, out, opts).state).toBe('current');
  fs.writeFileSync(out, 'video2'); expect(renderStatus(dir, out, opts).state).toBe('gone');
  fs.writeFileSync(out, 'video'); rename(dir, 'X'); expect(renderStatus(dir, out, opts).state).toBe('stale');
  expect(formatRenderLine(readRenderMeta(dir, out)!, 'stale', (s) => s))
    .toBe(`último export: ${out} · mp4 · desatualizado (o projeto mudou depois; render_video refaz)`);
});
```
Mais um teste: 22 `writeRenderMeta` com `out` e `startedAt` diferentes → 20 arquivos `.meta.json` e `lastRenderMeta` = o 22º.

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/render-meta.test.ts` → FAIL (módulo não existe).
- [ ] **Step 3: Implementar** `src/node/renderMeta.ts` sem importar `engine.ts` nem Playwright (o `project_read` usa).
- [ ] **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** — `git add src/node/renderMeta.ts tests/unit/render-meta.test.ts && git commit -m "v1.4 E1: impressão digital do render e meta em .motionlabs/renders"`

---

### Task 2: Falhas classificadas, checagem de disco e vigia de travamento

**Files:** Create `src/node/renderFailure.ts` · Modify `server/formats.ts` (pura `estimateRenderBytes`, depois de
`outputVideo`, :114-119) · Test `tests/unit/render-failure.test.ts`

**Interfaces:**
- Produces:
  - `type RenderFailCode = 'disk_full'|'file_locked'|'no_permission'|'ffmpeg_missing'|'encoder_missing'|'bad_audio'|'missing_file'|'browser_missing'|'page_error'|'stalled'|'cancelled'|'invalid_project'|'unknown'`
  - `interface RenderFailure { code: RenderFailCode; phrase: string; action: string; detail: string }`; `detail` = últimos
    400 caracteres de `message + log`.
  - `classifyRenderFailure(e: { message: string; code?: string; log?: string }): RenderFailure`. A primeira linha da tabela
    que casar com `message + '\n' + log` (ou com `code`) decide:

| # | casa com | code | phrase | action |
|---|---|---|---|---|
| 1 | `ENOSPC`; `/No space left on device\|not enough space on the disk/i` | `disk_full` | a mensagem, se começa por `espaço insuficiente`; senão `o disco encheu durante o render` | `libere espaço nesse disco ou passe out numa pasta de outro disco (o arquivo parcial foi apagado)` |
| 2 | `EBUSY`; `EPERM` com `rename` na mensagem; `/resource busy or locked\|being used by another process/i` | `file_locked` | `o arquivo de saída está aberto em outro programa (player, editor, antivírus)` | `feche o arquivo e renderize de novo, ou passe outro out` |
| 3 | `EACCES`, `EPERM`; `/Permission denied\|operation not permitted/i` | `no_permission` | `sem permissão para gravar na pasta de saída` | `passe out numa pasta sua (p.ex. <projeto>/exports)` |
| 4 | `/ffmpeg não foi encontrado/` | `ffmpeg_missing` | 1ª linha da mensagem | `winget install --id Gyan.FFmpeg e reabra o terminal` |
| 5 | `/Unknown encoder\|Encoder .* not found/i` | `encoder_missing` | `o ffmpeg instalado não tem o codificador deste formato` | `instale o ffmpeg completo (winget install --id Gyan.FFmpeg) ou exporte em mp4` |
| 6 | `/não conseguiu ler o áudio/` | `bad_audio` | 1ª linha da mensagem | `reimporte esse áudio (asset_import) ou tire o clipe de project.audio` |
| 7 | `ENOENT`; `/No such file or directory/` | `missing_file` | `um arquivo que o render usa sumiu` | `project_validate lista os assets faltando; reimporte com asset_import` |
| 8 | `/Chromium headless/` | `browser_missing` | `o navegador do render não abriu` | `rode: npx playwright install chromium` |
| 9 | `/Erro na página de render\|recarregou no meio/` | `page_error` | 1ª linha da mensagem | `render_stills no trecho mostra a camada com problema; project_lint também` |
| 10 | `/^travou:/` | `stalled` | a mensagem | `feche outros renders e programas pesados e tente de novo; se repetir, render_stills perto do quadro onde parou` |
| 11 | `/^cancelled$/` | `cancelled` | `o render foi cancelado` | `renderize de novo se ainda precisar` |
| 12 | `/precisam ser números pares\|formato desconhecido\|draft só/` | `invalid_project` | a mensagem | `corrija settings (largura/altura pares) ou o formato e renderize de novo` |
| 13 | qualquer outra | `unknown` | `o render falhou: <1ª linha>` | `tente de novo; se repetir, project_validate e render_stills no trecho` |

  - `class RenderError extends Error { failure }`; `message` = `Render falhou (<code>): <phrase>\n→ <action>` e, para
    `unknown`/`encoder_missing`, mais `\n<detail>`.
  - `freeBytes(dir): number | null`: `statfsSync` do ancestral mais próximo que existe → `bavail * bsize`; se lançar, `null`.
  - `renderNeedBytes(estimate) = Math.ceil(estimate * 1.5) + 64 * 2**20`.
  - `diskPreflight(outPath, needBytes, free = freeBytes)`: se o livre é menor, lança
    `Object.assign(new Error(\`espaço insuficiente em ${path.dirname(outPath)}: o render precisa de ~${mb(need)} MB e há ${mb(livre)} MB livres\`), { code: 'ENOSPC' })`,
    com `mb = Math.round(b / 2**20)`. Com `null`, não faz nada.
  - `watchStall(read: () => number, ms, onStall, every = Math.min(5000, ms / 4)): () => void`: `onStall` uma vez se `read()`
    não muda por `ms`; timer com `unref`; o retorno para o vigia.
  - `server/formats.ts`: `estimateRenderBytes(format, s: Pick<EncodeSettings,'width'|'height'|'fps'|'durationSec'|'gif'> & { draft?: boolean })`
    = `Math.round(w * h * frames * bpp)`, com `w, h, frames` de `outputVideo(format, s)` e bytes por pixel: mp4 `0.12`
    (`0.04` com draft), webm-alpha `0.15`, mov-alpha `1.2`, png `3` (pasta e zip coexistem), gif `0.3`.

- [ ] **Step 1: Testes que falham**

```ts
it('classifica erros de fs e stderr do ffmpeg', () => {
  expect(classifyRenderFailure({ message: 'ffmpeg falhou (código 1): ... No space left on device' }).code).toBe('disk_full');
  expect(classifyRenderFailure({ message: "EPERM: operation not permitted, rename 'a.partial.mp4' -> 'a.mp4'", code: 'EPERM' }).code).toBe('file_locked');
  expect(classifyRenderFailure({ message: 'EACCES: permission denied, mkdir', code: 'EACCES' }).code).toBe('no_permission');
  expect(classifyRenderFailure({ message: 'ffmpeg falhou (código 1): x', log: 'Unknown encoder libx264' }).code).toBe('encoder_missing');
  expect(classifyRenderFailure({ message: 'ffmpeg não conseguiu ler o áudio voz.wav: ...' }).code).toBe('bad_audio');
  const u = classifyRenderFailure({ message: 'algo estranho\nlinha 2' });
  expect(u).toMatchObject({ code: 'unknown', phrase: 'o render falhou: algo estranho' });
  expect(u.detail).toContain('linha 2');
});
it('estimativa e checagem de disco', () => {
  const s = { width: 1920, height: 1080, fps: 30, durationSec: 10 };
  expect(estimateRenderBytes('mp4', s)).toBe(74_649_600);
  expect(renderNeedBytes(74_649_600)).toBe(179_083_264);
  expect(() => diskPreflight('C:/x/v.mp4', 179_083_264, () => 100 * 2 ** 20))
    .toThrow('espaço insuficiente em C:/x: o render precisa de ~171 MB e há 100 MB livres');
  expect(() => diskPreflight('C:/x/v.mp4', 179_083_264, () => 200 * 2 ** 20)).not.toThrow();
  expect(() => diskPreflight('C:/x/v.mp4', 179_083_264, () => null)).not.toThrow();
  expect(classifyRenderFailure({ message: 'espaço insuficiente em C:/x: …', code: 'ENOSPC' }).phrase).toMatch(/^espaço insuficiente/);
});
it('vigia: dispara só sem progresso', () => {
  vi.useFakeTimers(); let f = 0; const hit = vi.fn(); const stop = watchStall(() => f, 1000, hit, 250);
  for (let i = 0; i < 8; i++) { f++; vi.advanceTimersByTime(250); }
  expect(hit).not.toHaveBeenCalled(); vi.advanceTimersByTime(1500); expect(hit).toHaveBeenCalledTimes(1);
  stop(); vi.useRealTimers();
});
```

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/render-failure.test.ts` → FAIL.
- [ ] **Step 3: Implementar** os dois arquivos.
- [ ] **Step 4: Rodar** — `npx vitest run tests/unit/render-failure.test.ts tests/unit/export-formats.test.ts` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "v1.4 E2: falhas de render classificadas, checagem de disco e vigia de travamento"`

---

### Task 3: Exportador e motor usam meta, checagem e classificação; CLI com `--force`

**Files:** Modify `server/exporter.ts` (`Job` :18-55, `publicJob` :63-75, `JobOptions` :112-119, `runJob` :155-253) ·
`src/node/engine.ts` (`RenderResult` :102-113, `renderVideoImpl` :121-148) · `cli/index.ts` (`render` :884-917, opções
:126-160) · Test `tests/e2e/agent.spec.ts` (teste novo)

**Interfaces:**
- Consumes: Task 1 (`renderFingerprint`, `writeRenderMeta`, `renderStatus`); Task 2 (todas).
- Produces:
  - `Job` ganha `errorCode?`, `failure?: RenderFailure` e `stallSec` (`JobOptions.stallSec`, padrão 180); `publicJob` + `failure`.
  - `runJob`: depois do `mkdirSync` (:160), `diskPreflight(job.outPath, renderNeedBytes(estimateRenderBytes(job.format, { width, height, fps, durationSec, gif: job.gif })))`.
    Depois de `advance(job, 'rendering')` (:204), `watchStall(() => job.frame, job.stallSec * 1000, () => job.finish?.(new Error(\`travou: nenhum quadro novo em ${job.stallSec} s (parou no quadro ${job.frame}/${job.total})\`)))`,
    desligado num `finally` em volta do `await finished`. No `catch` (:245), `job.errorCode = (e as NodeJS.ErrnoException).code`
    e `job.failure = classifyRenderFailure({ message: job.error, code: job.errorCode, log: job.ffmpegLog })`.
  - `renderVideoImpl(dir, out, onProgress?, opts: JobOptions & { draft?: boolean } = {})`: antes do `runJob`, meta
    `status:'rendering'` com a impressão de `{format, transparent, gif, draft}`; no fim, `done` com `bytes` (`size` do arquivo;
    `null` para a pasta do png), `seconds`, `frames`, `reused`; em falha, `error` com `failure`, e lança
    `new RenderError(job.failure)` no lugar de `Error('Render falhou: …')` (:139). O ffmpeg ausente (:128) também vira `RenderError`.
  - `RenderResult` ganha `reused: number` (0 até a Task 5).
  - CLI `render`: opções `force` (confira no `parseArgs`; outros comandos já usam `o.force`) e `draft` (Task 6). Antes de
    renderizar, `renderStatus(dir, target, opts)`; em `current` sem `--force`, imprime
    `Já está renderizado e atualizado: <saida> (nada mudou desde o último render; --force refaz)` e sai com 0 (com `--json`:
    `{ upToDate: true, outPath, ...meta }`). `RenderError` imprime `message` e sai com 1, como hoje.

- [ ] **Step 1: Teste que falha** (em `tests/e2e/agent.spec.ts`, com `cli`, `cliJson` e `tmp` do arquivo)

```ts
test('CLI render: grava o meta; repetido sem mudança não renderiza; --force refaz', async () => {
  test.setTimeout(240_000);
  const dir = path.join(tmp(), 'meta.motion');
  cliJson('init', dir, '--aspect', '16:9', '--duration', '1');
  const out = path.join(dir, 'exports', 'v.mp4'); expect(cliJson('render', dir, out).outPath).toBe(out);
  expect(fs.readdirSync(path.join(dir, '.motionlabs', 'renders')).filter((f) => f.endsWith('.meta.json'))).toHaveLength(1);
  const t0 = Date.now(); expect(cliJson('render', dir, out)).toMatchObject({ upToDate: true, outPath: out, status: 'done' });
  expect(Date.now() - t0).toBeLessThan(15_000);                 // sem abrir navegador
  expect(cli('render', dir, out, '--force')).toContain('MP4 (H.264):');
});
```

- [ ] **Step 2: Rodar e ver falhar** — `npx playwright test tests/e2e/agent.spec.ts -g "CLI render"` → FAIL.
- [ ] **Step 3: Implementar** as três partes.
- [ ] **Step 4: Rodar** — `npm run typecheck`; `npx playwright test tests/e2e/agent.spec.ts tests/e2e/formats.spec.ts` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "v1.4 E3: render grava meta, checa disco, vigia travamento e explica a falha; CLI --force"`

---

### Task 4: Quadros repetidos por construção (puro)

**Files:** Create `src/model/staticFrames.ts` · Test `tests/unit/static-frames.test.ts`

**Interfaces:**
- Consumes: `sceneIndexAt`, `EPS` (`src/model/project.ts:18, 45`).
- Produces: `staticFrameRuns(project: Project): [number, number][]`: faixas inclusivas de índices `i ≥ 1` cujo quadro sai
  igual ao `i − 1`. Tempo do quadro `t_i = i / fps`, como a página de render (`src/render-page/main.ts:128`); total
  `max(1, round(durationSec × fps))`.
- Regra (lista do que pode; o resto conta como "muda a vida inteira"):
  1. O par (`i−1`, `i`) só pode ser repetido se `sceneIndexAt(t_{i−1}) === sceneIndexAt(t_i)`.
  2. Para cada camada `L` da cena, **visível ou não** (pais e mattes contam), com `b = scene.start + L.start`, os
     intervalos de mudança `[c, d]` são:
     - as bordas `[b, b]` e `[b + L.duration, b + L.duration]`;
     - cada trilha de `L.keyframes` com ≥ 2 keyframes: `[b + primeiro.time, b + último.time]` (presets já viram keyframes,
       `src/model/project.ts:495-530`);
     - `motionPath` com ≥ 2 pontos: `[b + primeiro.time, b + último.time]`;
     - a vida inteira `[b, b + L.duration]` quando: o tipo não é `text`, `shape`, `image`, `null`, `camera` nem `vector`;
       `expressions` tem qualquer entrada; `text` tem `props.animator`; algum efeito é `echo` ou `glitch`; há, em qualquer
       profundidade de `props` ou `masks`, um array `keys` não vazio ou um item `{ type: 'wiggle' }`; ou é `image` com asset `.gif`.
  3. Janela do par: `(a, t_i]`, com `a = t_{i−1} − pre`. Por cena, `pre = maior L.lag + (há blur ? shutterAngle / 360 / fps : 0)`.
     Há blur quando `settings.autoMotionBlur`, uma camada com `motionBlur: true` ou uma câmera com `props.motionBlur`.
  4. Um intervalo bloqueia se `c ≤ t_i + EPS && d ≥ a − EPS`. A folga perde no máximo um quadro por borda, de propósito.
  5. O par é repetido se nada da cena bloqueia; índices seguidos viram uma faixa.
- A lista fechada garante que um tipo de camada novo nasce "mudando".

- [ ] **Step 1: Testes que falham** (helper local `proj(scenes)` com `parseProject`; camadas `shape` mínimas como em
  `tests/e2e/formats.spec.ts:6-18`; fps 10)

```ts
it('keyframe de 0 a 0,5 s numa cena de 2 s: repete do quadro 7 ao 19', () => {
  expect(staticFrameRuns(proj([{ duration: 2, layers: [shape('a', 0, 2, { x: [kf(0, 0), kf(0.5, 100)] })] }]))).toEqual([[7, 19]]);
});
it('corte de cena e entrada de camada quebram a repetição', () => {
  const p = proj([{ duration: 1, layers: [shape('a', 0, 1)] }, { duration: 1, layers: [shape('b', 0, 1)] }]);
  expect(staticFrameRuns(p)).toEqual([[2, 9], [12, 19]]);
});
it('lag do filho estende a janela do pai', () => {
  const p = proj([{ duration: 2, layers: [shape('pai', 0, 2, { x: [kf(0, 0), kf(0.5, 100)] }), { ...shape('filho', 0, 2), parent: 'pai', lag: 0.3 }] }]);
  expect(staticFrameRuns(p)).toEqual([[10, 19]]);
});
it('vídeo e expressão não repetem enquanto vivos; vídeo que já saiu não impede o resto', () => {
  expect(staticFrameRuns(proj([{ duration: 2, layers: [videoLayer('v', 0, 2)] }]))).toEqual([]);
  expect(staticFrameRuns(proj([{ duration: 2, layers: [{ ...shape('e', 0, 2), expressions: { x: { type: 'wiggle', amp: 5, freq: 2, seed: 1 } } }] }]))).toEqual([]);
  expect(staticFrameRuns(proj([{ duration: 2, layers: [shape('a', 0, 2), videoLayer('v', 0, 0.5)] }]))).toEqual([[7, 19]]);
});
```
(Monte `videoLayer` com um asset de vídeo válido no `assets` do helper; confira os campos do `ExpressionSchema` em
`src/model/schema.ts:86` antes de fixar o wiggle.)

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/static-frames.test.ts` → FAIL.
- [ ] **Step 3: Implementar** (puro, sem `node:`; intervalos calculados uma vez por cena).
- [ ] **Step 4: Rodar** → PASS.
- [ ] **Step 5: Commit** — `git commit -m "v1.4 E4: quadros repetidos por construção (regra conservadora, sem olhar pixels)"`

---

### Task 5: Reaproveitar quadros no export

**Files:** Modify `server/exporter.ts` (`createJob` :121-152, `acceptFrame` :352-370, `publicJob`) · `server/app.ts`
(`/api/export` :224-234 lê `req.body.dedup === false`; `/input` :248-252 devolve `repeats`) · `src/render-page/main.ts`
(`runJob`, laço :125-136) · Test `tests/unit/exporter-dedup.test.ts` + `tests/e2e/formats.spec.ts`

**Interfaces:**
- Consumes: `staticFrameRuns` (Task 4).
- Produces:
  - `JobOptions.dedup?: boolean` (padrão `true`). `Job.repeats: Set<number>` (de `staticFrameRuns` quando ligado),
    `Job.last?: Buffer` (último quadro escrito), `Job.reused = repeats.size` (em `publicJob` e `RenderResult.reused`).
  - `acceptFrame`: índice em `repeats` falha com `quadro repetido não devia vir da página: <i>`. O laço de escrita vira
    `for (;;) { pendente ? escreve : repeats.has(job.frame) && job.last ? escreve job.last : break }`, atualizando `job.last`.
    O quadro 0 nunca é repetido.
  - `/input` acrescenta `repeats: [number, number][]`. A página pula `i` dentro das faixas, sem mudar a divisão
    `i ≡ worker (mod workers)`.
  - `render_video`, CLI e SDK acrescentam no fim `quadros reaproveitados: N de M (trechos parados)` quando `N > 0`. A CLI
    ganha `--no-dedup` (diagnóstico).

- [ ] **Step 1: Testes que falham**

```ts
// tests/unit/exporter-dedup.test.ts: ffmpeg falso, sem navegador
it('repetidos são escritos com o quadro anterior, em ordem, e o job termina', async () => {
  const job = createJob(tinyProject(4), os.tmpdir(), path.join(os.tmpdir(), 'x.mp4')); // fps 4, 1 s, 4×4
  job.repeats = new Set([2, 3]);
  const writes: Buffer[] = []; job.ffmpeg = fakeFfmpeg(writes); // { exitCode: null, stdin: Writable que guarda, once(){}, off(){} }
  let done = false; job.finish = () => { done = true; };
  const f = (n: number) => Buffer.alloc(frameBytes(job), n); const boom = (e: Error) => { throw e; };
  acceptFrame(job, 1, f(1), () => {}, boom); acceptFrame(job, 0, f(0), () => {}, boom);
  await job.writing;
  expect(writes.map((b) => b[0])).toEqual([0, 1, 1, 1]); expect(done).toBe(true);
});
```
```ts
// tests/e2e/formats.spec.ts: exportAs passa a aceitar `project` em extra (no lugar de smallProject())
test('reaproveitamento: sequência PNG idêntica byte a byte à sem reaproveitamento', async ({ page, request }) => {
  const a = await exportAs(page, request, 'png', { project: staticProject() });
  const b = await exportAs(page, request, 'png', { project: staticProject(), dedup: false });
  const za = new AdmZip(a).getEntries(); const zb = new AdmZip(b);
  expect(za.length).toBe(zb.getEntries().length);
  for (const e of za) expect(e.getData().equals(zb.getEntry(e.entryName)!.getData()), e.entryName).toBe(true);
});
```
`staticProject()`: duas cenas de 1 s a 30 fps. A 1ª tem um círculo com `x` de 0 a 0,4 s; a 2ª, um texto e um filho com
`lag: 0.2` cujo pai anima de 0 a 0,3 s. Confira também `info.reused > 0` no job com reaproveitamento.

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/exporter-dedup.test.ts` → FAIL.
- [ ] **Step 3: Implementar** exportador, rotas e página.
- [ ] **Step 4: Rodar** — `npx vitest run tests/unit/exporter-dedup.test.ts`;
  `npx playwright test tests/e2e/formats.spec.ts tests/e2e/render.spec.ts` → PASS (o PSNR de `render.spec.ts` cobre o mp4
  com reaproveitamento ligado).
- [ ] **Step 5: Commit** — `git commit -m "v1.4 E5: export reaproveita quadros parados (resultado idêntico)"`

---

### Task 6: Rascunho `draft`

**Files:** Modify `server/formats.ts` (`EncodeSettings.draft?`, mp4 em `ffmpegArgs` :71-76, nova `draftSettings`) ·
`server/exporter.ts` (`createJob`, `frameBytes` :342-345, `settings` de `runJob` :185) · `server/app.ts` (`/input` devolve
`scale`, `width`, `height`; `/api/export` lê `draft`) · `src/render-page/main.ts` · `src/node/engine.ts` (`outputVideo` com o
tamanho do job, :143) · `cli/index.ts` (`--draft`) · Test `tests/unit/export-formats.test.ts` + `tests/e2e/formats.spec.ts`.
São poucas linhas por arquivo; a escala precisa atravessar o caminho inteiro de uma vez, senão o tamanho do quadro não bate.

**Interfaces:**
- `draftSettings({ width, height, fps })`: `width = 2 × round(w / 4)`, `scale = width / w`, `height = 2 × round(h × scale / 2)`,
  `fps = min(fps, max(12, round(fps / 2)))`.
- `ffmpegArgs('mp4', { ...s, draft: true })` troca `-crf 16 -preset medium` por `-crf 28 -preset veryfast`; sem `draft`, o
  comando fica byte a byte igual (`export-formats.test.ts` já confere).
- `createJob(..., { draft: true })`: formato ≠ mp4 → `Error('draft só sai em mp4')` (`invalid_project`); senão
  `job.project.settings.fps` = fps do rascunho, `job.size` = `{width, height}` de saída, `job.scale` = escala (sem `draft`:
  settings e 1). `repeats` é calculado depois de trocar o fps.
- Página: depois do `prepare`, `canvas.width/height = input.width/height`, `alphaCtx(input.width, input.height)`,
  `getImageData(0, 0, input.width, input.height)`, `renderFrame(project, i / fps, ctx, input.scale ?? 1)`.
- Saída padrão com `draft`: `<nome>.draft.mp4` (CLI e MCP), para não sobrescrever o final.

- [ ] **Step 1: Testes que falham**

```ts
it('draft: metade da resolução (par), metade do fps (mín. 12), crf 28', () => {
  expect(draftSettings({ width: 1920, height: 1080, fps: 30 })).toEqual({ width: 960, height: 540, fps: 15, scale: 0.5 });
  expect(draftSettings({ width: 1080, height: 1350, fps: 24 })).toEqual({ width: 540, height: 676, fps: 12, scale: 0.5 });
  const a = ffmpegArgs('mp4', { width: 960, height: 540, fps: 15, durationSec: 1, transparent: false, draft: true }, null, 'o.mp4');
  expect(a.join(' ')).toContain('-crf 28 -preset veryfast');
});
```
E2e em `formats.spec.ts`: `exportAs(page, request, 'mp4', { draft: true })` (o `smallProject` tem 320×568, 30 fps, 2 s) →
`probe(out)` com `{ width: 160, height: 284, nb_read_frames: '30' }`.

- [ ] **Step 2: Rodar e ver falhar** → FAIL.
- [ ] **Step 3: Implementar.** Na CLI, `--draft` com outro `--format` sai com `Recusado: draft só sai em mp4` e código 2.
- [ ] **Step 4: Rodar** — `npx vitest run tests/unit/export-formats.test.ts`;
  `npx playwright test tests/e2e/formats.spec.ts tests/e2e/render.spec.ts` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "v1.4 E6: rascunho draft (meia resolução, fps reduzido, crf alto)"`

---

### Task 7: MCP — render assíncrono e idempotente, `render_wait`, progresso e estado no `project_read`

**Files:** Create `mcp/renderJobs.ts` · Modify `mcp/server.ts` (`render_video` — hoje ~:986-1015 —, nova `render_wait` logo
depois, `project_read` ~:437-451, lista de temas do `motion_guide` ~:151) · `mcp/reply.ts` (`RefusalKind` + `'render_failed'`,
nova `refuseRender`) · Test `tests/unit/render-jobs.test.ts` + `tests/e2e/agent.spec.ts`

**Interfaces:**
- `mcp/renderJobs.ts` é genérico: recebe a função que renderiza, e o teste dispensa navegador.
  - `interface RenderTicket { id; key; out; startedAt; progress: { frame; total; state }; done: Promise<void>; result?: RenderResult; error?: unknown; finishedAt? }`
  - `startOrJoin(key, out, run: (onProgress: (f, t, s) => void) => Promise<RenderResult>, now = Date.now): { ticket; joined }`.
    Mesma `key` em curso → mesmo ticket, `joined: true`. Outro ticket em curso no mesmo `out` → lança `RenderBusyError { ticket }`.
  - `getTicket(id, now = Date.now)`: terminados somem `RENDER_TICKET_TTL_MS = 600_000` depois de `finishedAt`.
  - `waitTicket(t, seconds | undefined, onTick?): Promise<'done' | 'timeout'>`. `undefined` espera tudo; `onTick` a cada
    mudança de `progress`, no máximo 1×/s, e uma última vez no fim. `id` = `r` + 8 hex aleatórios.
- `render_video` ganha `draft: z.boolean().optional().describe('rascunho rápido: meia resolução, metade do fps, só mp4; sai em <nome>.draft.mp4')`,
  `force: z.boolean().optional().describe('renderiza mesmo se o vídeo já estiver atualizado')` e
  `wait_seconds: z.number().int().min(0).max(3600).optional().describe('quanto esperar; sem ele espera tudo. Ao estourar devolve o job: continue com render_wait')`. Fluxo:
  1. `draft` fora de mp4 → `refuse('invalid', 'draft só sai em mp4', 'tire draft ou use format "mp4"')`.
  2. `renderStatus`. Em `current`, sem `force` e sem ticket em curso, responde na hora: as duas linhas de sempre montadas do
     meta (`render em Xs` = o do render anterior) e, no fim,
     `Já estava renderizado e atualizado: nada mudou desde o último render — nada foi refeito (force: true refaz).`
  3. `startOrJoin(\`${fingerprint}|${target}\`, target, …)`; `RenderBusyError` →
     `refuse('conflict', \`já há um render em curso para ${where(target)} com outra versão do projeto (job ${id})\`, \`espere com render_wait {"job":"${id}"} ou passe outro out\`)`.
  4. `waitTicket(wait_seconds)`. `timeout` → texto `Renderizando (job <id>): <frame>/<total> quadros · <state> · <s> s.\nJá está renderizando — não repita render_video; chame render_wait {"job":"<id>"}`
     e `structuredContent { status: 'rendering', job, frame, total, state, elapsedSec }` (`isError` falso). Erro →
     `refuseRender(failure)`. Sucesso → texto de hoje + `quadros reaproveitados` (Task 5) + `(este render já estava em curso e foi aproveitado)` se `joined`.
  5. Com `extra._meta?.progressToken`, `onTick` faz `extra.sendNotification({ method: 'notifications/progress', params: { progressToken, progress: frame, total, message: \`${state} ${frame}/${total}\` } })`.
- `render_wait { job: string, wait_seconds: 0..45, padrão 30 }` (`readOnlyHint`): os mesmos textos de sucesso, de
  `rendering` e de recusa, com o mesmo progresso. Job desconhecido →
  `refuse('not_found', \`job ${job} não existe (o servidor reiniciou ou ele terminou há mais de 10 min)\`, 'chame render_video com os mesmos argumentos: se o vídeo estiver pronto e atualizado, ele responde na hora')`.
- `refuseRender(f)` = `refuse('render_failed', \`${f.code} — ${f.phrase}\`, f.action)` + `structuredContent.code`. Com
  `unknown`/`encoder_missing`, o texto ganha `\n${f.detail}`. Erro que não é `RenderError` continua em `refusalFromError`.
- `project_read`: `formatRenderLine(lastRenderMeta(dir), estado, where)` entra **antes** da linha `versão:` (o teste do
  plano 1 ancora `versão:` no fim). Sem meta, nenhuma linha.

- [ ] **Step 1: Testes que falham**

```ts
// tests/unit/render-jobs.test.ts
const result = { outPath: 'o.mp4', frames: 2, durationSec: 1, width: 2, height: 2, seconds: 0, warnings: [], reused: 0 };
it('mesma chave entra no mesmo job e roda uma vez', async () => {
  let release!: () => void;
  const run = vi.fn((p) => { p(1, 2, 'rendering'); return new Promise((r) => (release = () => r(result))); });
  const a = startOrJoin('k|o.mp4', 'o.mp4', run); const b = startOrJoin('k|o.mp4', 'o.mp4', run);
  expect(b).toMatchObject({ joined: true }); expect(b.ticket.id).toBe(a.ticket.id); expect(run).toHaveBeenCalledTimes(1);
  expect(await waitTicket(a.ticket, 0)).toBe('timeout');
  expect(a.ticket.progress).toEqual({ frame: 1, total: 2, state: 'rendering' });
  release(); expect(await waitTicket(a.ticket, 5)).toBe('done'); expect(a.ticket.result).toEqual(result);
});
it('outra versão no mesmo out em curso: RenderBusyError', () => {
  startOrJoin('k1|x.mp4', 'x.mp4', () => new Promise(() => {}));
  expect(() => startOrJoin('k2|x.mp4', 'x.mp4', async () => result)).toThrow(RenderBusyError);
});
```
Mais um: ticket terminado continua em `getTicket(id, () => finishedAt + 599_000)` e some em `finishedAt + 601_000`; e,
terminado, a mesma `key` com `force` começa um ticket novo (só entra no job **em curso**).
```ts
// tests/e2e/agent.spec.ts, no teste MCP, logo depois do render_video {dir, out} que já existe
expect(textOf(await call('render_video', { dir, out }))).toContain('Já estava renderizado e atualizado');
expect(textOf(await call('project_read', { dir }))).toMatch(/último export: .*out\.mp4 · mp4 · atualizado/);
const started = (await client.callTool({ name: 'render_video', arguments: { dir, out, force: true, wait_seconds: 0 } })) as { structuredContent?: { status: string; job: string } };
expect(started.structuredContent).toMatchObject({ status: 'rendering' }); const job = started.structuredContent!.job;
expect(textOf(await call('render_video', { dir, out, force: true, wait_seconds: 0 }))).toContain(`job ${job}`);
const progress: unknown[] = [];
const wait = () => client.callTool({ name: 'render_wait', arguments: { job, wait_seconds: 45 } }, undefined, { onprogress: (p) => progress.push(p) });
let w = textOf(await wait() as never);
for (let i = 0; i < 5 && w.startsWith('Renderizando'); i++) w = textOf(await wait() as never);
expect(w).toContain('MP4 (H.264):');
expect(progress.length).toBeGreaterThanOrEqual(1);
expect(textOf(await call('render_video', { dir, format: 'gif', draft: true }))).toMatch(/^Recusado \(invalid\): draft só sai em mp4/);
```

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/render-jobs.test.ts` → FAIL.
- [ ] **Step 3: Implementar** o módulo, as duas ferramentas, a linha do `project_read`, `refuseRender` e o tema `render` na
  lista do `motion_guide`.
- [ ] **Step 4: Rodar** — `npx vitest run tests/unit`; `npx playwright test tests/e2e/agent.spec.ts` → PASS.
- [ ] **Step 5: Commit** — `git commit -m "v1.4 E7: render_video assíncrono e idempotente, render_wait, progresso e estado do export no project_read"`

---

### Task 8: SDK, guia, agentes e verificação final

**Files:**
- Modify `src/node/index.ts`: exporta `renderStatus`, `renderFingerprint`, `lastRenderMeta`, `classifyRenderFailure`,
  `RenderError` e os tipos (`renderVideo` já aceita `draft`/`dedup` nas opções).
- Modify `scripts/sdk-reference.ts` (`NODE_API`: `renderStatus`, `renderFingerprint`) e `scripts/sdk-node-examples.ts` (um
  exemplo de cada); rode `npx tsx scripts/sdk-reference.ts`.
- Create `docs/guide/render.md`: "Já está renderizado?" (meta, impressão digital, `force`) · "Render longo" (`wait_seconds`,
  `render_wait`, progresso, "não repita") · "Quando falha" (tabela `code` → ação da Task 2) · "Rascunho" (`draft`) ·
  "Trechos parados" (o que entra; vídeo, procedural, html, expressão e animador de texto sempre renderizam).
- Modify `docs/AGENT_GUIDE.md`: linha `render` no índice de referências ("exportar: vídeo em dia, render longo com
  render_wait, falhas e rascunho"); `render_wait` na lista de ferramentas (:20); **uma** linha no passo 7: "Render longo:
  `render_video` com `wait_seconds: 40` e depois `render_wait {job}` até terminar — nunca repita `render_video` enquanto ele
  renderiza; prévia rápida: `draft: true`".
- Modify `agents/motionlabs-montador.md`: rascunho com `draft` antes do final; `render_wait` em vez de repetir o render.
- Modify `CHANGELOG.md` (seção `1.4.0 (em andamento)`) e a ajuda do `render` em `cli/index.ts` (:99-103: `--draft`,
  `--force`, `--no-dedup`).
- Test: `tests/unit/guide.test.ts`, `tests/unit/sdk-reference.test.ts` (já existem).

- [ ] **Step 1:** Textos e exportações. `npx vitest run tests/unit/guide.test.ts tests/unit/sdk-reference.test.ts tests/unit/docs-imports.test.ts`
  → PASS (núcleo do guia ≤ 15 mil tokens).
- [ ] **Step 2:** `npm run schema` (o schema não muda neste plano; `git diff --stat docs/project.schema.json` sai vazio).
- [ ] **Step 3:** `npm run typecheck` → sem erros; `npm test` → PASS.
- [ ] **Step 4:** `E2E_PORT=5420 npm run test:e2e` → PASS (`render`, `formats`, `agent`, `audio-mix` e `video` exportam com
  reaproveitamento ligado).
- [ ] **Step 5:** `node bin/motionlabs.mjs run scripts/regress.ts check` → sem regressão (projetos só locais podem aparecer
  como "faltando").
- [ ] **Step 6:** Medição para o CHANGELOG: renderize um projeto de `examples/` com trecho parado, com e sem `--no-dedup`;
  anote tempo e `reused`. Escreva o número real, mesmo que o ganho seja pequeno.
- [ ] **Step 7: Commit** — `git commit -m "v1.4 E8: guia de render, SDK, agentes e changelog"`

---

## Fora deste plano
- `render_stills` assíncrono ou com progresso: roda em segundos.
- Fila de export com vários formatos e prioridade; publicar por hard link num processo filho; estimativa de memória e
  workers; plano B com menos páginas quando falta disco.
- Reaproveitamento por pixels ou hash de quadro (para vídeo e procedural parados): custa ler cada quadro e perde a garantia
  "sem olhar pixels".
- `render_cancel` pelo MCP e entrega do resultado pela fila de pedidos do Studio.
- Nada aqui exige decisão do Mau sobre custo ou pacote.
