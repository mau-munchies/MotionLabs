# Plugin do Claude Code — pacote gerado, `doctor` e instalação validada

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** quem usa o Claude Code instala o Motionlabs com dois comandos (marketplace + plugin), recebe o servidor MCP,
a skill `motionlabs-video` e os agentes diretor, montador e crítico, vê o que falta na máquina (`doctor`) e tira o
primeiro MP4 sem clonar este repositório.

**Architecture:** `scripts/build-plugin.ts` gera, numa pasta fora do git (padrão `../Motionlabs-plugin`, ou `--out`), um
repositório que é marketplace e plugin ao mesmo tempo. O pacote leva a CLI pré-compilada (`dist/cli`), a página de
render pré-compilada (`dist/render`, sem vite na máquina da pessoa), o runner procedural pré-compilado, o guia
(`docs/AGENT_GUIDE.md` + `docs/guide/`), os textos do plugin (`plugin/` deste repositório) e um `package.json` + lock
só com dependências de runtime. O que é exclusivo do plugin mora em `plugin/`; os originais de `agents/` e `skills/`
não mudam. A checagem da máquina nasce em `src/node/doctor.ts` (SDK) e sai na CLI (`motionlabs doctor`) e no MCP (`doctor`).

**Tech Stack:** TypeScript, esbuild (já vem com tsx/vite), vite 8 (só no build), `@modelcontextprotocol/sdk` 1.32.1
(cliente stdio no teste de fumaça), vitest, `claude plugin` CLI. Nenhum pacote novo no Motionlabs.

**Spec:** `docs/superpowers/specs/2026-11-30-plugin-claude-code-design.md` (aprovado pelo Mau).

## Global Constraints
- Nada de `npm install` de pacote novo no Motionlabs. O lock do plugin é gerado só numa pasta do scratchpad.
- A saída fica fora do git deste repositório. O script limpa a pasta de saída, mas **nunca** apaga `.git` dentro dela.
- Fora do plano (exigem ok do Mau): criar o repositório no GitHub, `git push`, instalar no escopo `user`. Este plano
  termina com o pacote local validado e com o README trazendo os comandos para o Mau publicar.
- Instalação de teste só com `--scope local` numa pasta do scratchpad; no fim, desinstala e remove o marketplace.
- `doctor` só diagnostica e mostra o comando por sistema (winget/brew/apt); nunca instala nada.
- `renderFrame` e `src/render` não mudam. Mudou o MCP → guia (`AGENTS.md`).
- Nomes proibidos no pacote (case-insensitive): Miss Coco / MissCoco, Venna, Sber, HyperFrames, HeyGen. Em código e
  testes eles **não** aparecem por extenso: o script guarda só o sha256 de cada palavra normalizada. O README do pacote
  não cita caminho da máquina (use `<pasta-do-pacote>`).
- Textos em pt-BR; arquivos em LF (scripts Python com `newline=''`). Commits locais na `v1.4`; sem push.

## Review Focus
1. **Pacote sem fontes:** o `bin/motionlabs.mjs` de hoje (`bin/motionlabs.mjs:8-25`) calcula a impressão digital de
   `cli/ src/ server/ mcp/` (`bin/cli-fingerprint.mjs:13-14,35-43`); sem as fontes, ele daria a CLI como velha e cairia
   no tsx. O pacote leva um lançador próprio, que nunca recompila nem usa tsx. → teste na Task 5 e fumaça na Task 6.
2. **Render sem vite:** `renderBundle()` (`src/node/renderBundle.ts:35-79`) importa `vite` e, se falhar, `createApp`
   cai no dev server (`server/app.ts:325-326`), que também importa `vite`. No pacote, `dist/render` precisa vencer
   antes; se faltar, o erro deve ser claro, sem `Cannot find package 'vite'`. → teste na Task 2.
3. **Nome de ferramenta:** um agente de plugin cujo `tools:` não resolve não sobe. Todo nome reescrito
   (`mcp__plugin_motionlabs_motionlabs__<x>`) precisa existir em `buildMcpServer()`, `doctor` incluído; um nome
   inexistente derruba o build. → teste na Task 5.
4. **Vazamento:** nomes proibidos e caminhos da máquina (`X:\`, `C:\Users`, o diretório do usuário, a raiz deste
   checkout) em qualquer arquivo de texto do pacote, inclusive nos bundles `.mjs`/`.js`/`.css` e no README. → Task 5.
5. **Máquina incompleta:** sem ffmpeg, sem navegador ou com Node < 20.11, a pessoa vê o que falta e o comando do seu
   sistema, nunca uma exceção crua. → testes na Task 3 e fumaça com `PATH` sem ffmpeg na Task 6.

---

### Task 1: Medir a instalação das dependências (portão do plano)

**Files:**
- Create: `plugin/package.json` (modelo; o script põe a `version`)
- Create: `plugin/package-lock.json` (gerado no scratchpad e copiado)

**Interfaces:**
- Produces: `plugin/package.json` com `name: "motionlabs"` (o `server/buildInfo.ts:10-24` procura esse nome),
  `private: true`, `type: "module"`, `engines.node: ">=20.11"` e só estas dependências, fixadas na versão **exata**
  que está hoje em `node_modules/<pacote>/package.json`: `@modelcontextprotocol/sdk`, `zod`, `express`, `ws`,
  `adm-zip`, `image-size`, `playwright`. Ficam fora: `vite`, `@vitejs/plugin-react`, `react`, `react-dom`, `immer`,
  `zustand`, `tsx`, `@fontsource*`. Base da lista: imports nus do bundle atual (`dist/cli/*.mjs`): zod, adm-zip, ws,
  vite (dinâmico, só no Studio/dev), playwright, express, image-size e o SDK do MCP (`package.json:18-49`).

- [ ] **Step 1: Montar o modelo** — versões com `node -p "require('./node_modules/zod/package.json').version"`
  (uma por pacote). Conferir que nenhum import nu do bundle ficou de fora:
  `cat dist/cli/*.mjs | grep -oE "(from|import\()\s*['\"][^'\"./][^'\"]*['\"]" | sort -u` (ignore `node:*` e `motionlabs`).
- [ ] **Step 2: Gerar o lock numa pasta limpa** (Git Bash; `$S` = scratchpad da sessão):
  `mkdir -p "$S/plugin-lock" && cp plugin/package.json "$S/plugin-lock/" && cd "$S/plugin-lock" && npm install --package-lock-only --ignore-scripts`,
  depois `cp "$S/plugin-lock/package-lock.json" plugin/`.
- [ ] **Step 3: Cronometrar como o Claude Code instala** (3 vezes a frio, cada uma com cache vazio, e 1 com cache):
  `rm -rf node_modules && time npm ci --ignore-scripts --no-audit --no-fund --cache "$S/npm-cache-$RANDOM"` e
  `time npm ci --ignore-scripts --no-audit --no-fund`. Anotar também `du -sh node_modules` e conferir que carrega:
  `node --input-type=module -e "await import('playwright'); await import('express'); await import('@modelcontextprotocol/sdk/server/mcp.js'); console.log('ok')"`.
- [ ] **Step 4: Portão** — anote os quatro tempos aqui, ao lado deste passo. Pior tempo a frio **≤ 40 s**: segue o
  plano A (Tasks 2–8). **> 40 s**: pare e leve ao Mau o plano B, nesta ordem:
  - **B1:** embutir no `dist/cli` tudo menos `playwright` (esbuild com `external: ['playwright', 'playwright-core', 'vite', 'tsx', 'esbuild']`
    em vez de `packages: 'external'`). O lock passa a ter só `playwright`. Medir de novo.
  - **B2** (se B1 não bastar): `hooks/hooks.json` com `SessionStart` rodando `npm ci --ignore-scripts` em
    `${CLAUDE_PLUGIN_DATA}/deps` quando o hash do lock mudar. Como ESM ignora `NODE_PATH`, o lançador precisa criar
    uma junção `node_modules` → `${CLAUDE_PLUGIN_DATA}/deps/node_modules`.
- [ ] **Step 5: Commit** — `git add plugin/package.json plugin/package-lock.json && git commit -m "plugin 1: dependências de runtime do plugin e lock medido (npm ci a frio: Xs)"`

---

### Task 2: Página de render, runner procedural e CLI pré-compilados para o pacote

**Files:**
- Modify: `src/node/renderBundle.ts` (`:12-13`, `:35-79`)
- Modify: `src/node/proceduralCheck.ts` (`:51-88` `runner()`)
- Modify: `bin/cli-build.mjs` (`:40-63` `buildCli`)
- Test: `tests/unit/plugin-prebuilt.test.ts`

**Interfaces:**
- Produces:
  - `shippedRenderDir(root = ROOT): string | null`: devolve `process.env.MOTIONLABS_RENDER_DIR` se houver `render.html`
    lá; senão `<root>/dist/render` se houver `render.html`; senão `null`. (`dist/` está no `.gitignore`, e num checkout
    `dist/render` não existe.)
  - `renderBundle()` passa a chamar `shippedRenderDir()` antes de tudo. Sem página pronta **e** sem `<root>/src`
    (pacote sem fontes), lança `Error('página de render ausente no pacote: reinstale o plugin (claude plugin update motionlabs@motionlabs)')`
    em vez de tentar o vite.
  - `buildRenderPage(outDir: string, pages: ('render' | 'main')[] = ['render', 'main']): Promise<void>`: o
    `build()` do vite que hoje está dentro de `renderBundle`, extraído; `renderBundle` passa a chamá-lo.
  - `shippedRunner(root): string | null`: `MOTIONLABS_PROC_RUNNER`, ou `<root>/dist/procedural-runner.mjs`, ou `null`;
    `runner()` o usa antes do esbuild. `buildProceduralRunner(outfile: string): void`: o `esbuild.buildSync` de `runner()`, extraído.
  - `bundleCli(outdir: string): Promise<void>` em `bin/cli-build.mjs`: o `esbuild.build` de `buildCli`, extraído com
    o mesmo banner e o mesmo `keepImportMeta`. Nos bundles, `__mlRoot` = `dist/cli/../..`, então o pacote precisa ter
    `dist/cli` dois níveis abaixo da raiz, como aqui. `buildCli` passa a chamar `bundleCli(tmp)`.

- [ ] **Step 1: Testes que falham**

```ts
it('página pronta: env vence, depois dist/render, senão null', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-pkg-'));
  expect(shippedRenderDir(root)).toBeNull();
  fs.mkdirSync(path.join(root, 'dist', 'render'), { recursive: true });
  fs.writeFileSync(path.join(root, 'dist', 'render', 'render.html'), '<html></html>');
  expect(shippedRenderDir(root)).toBe(path.join(root, 'dist', 'render'));
  const other = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-env-'));
  fs.writeFileSync(path.join(other, 'render.html'), '');
  process.env.MOTIONLABS_RENDER_DIR = other;
  try { expect(shippedRenderDir(root)).toBe(other); } finally { delete process.env.MOTIONLABS_RENDER_DIR; }
});
it('runner procedural pronto é usado quando existe', () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-pkg-'));
  expect(shippedRunner(root)).toBeNull();
  fs.mkdirSync(path.join(root, 'dist'));
  fs.writeFileSync(path.join(root, 'dist', 'procedural-runner.mjs'), '');
  expect(shippedRunner(root)).toBe(path.join(root, 'dist', 'procedural-runner.mjs'));
});
it('bundleCli gera index.mjs sem caminho absoluto deste checkout', async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-cli-'));
  await bundleCli(out);
  const all = fs.readdirSync(out).map((f) => fs.readFileSync(path.join(out, f), 'utf8')).join('\n');
  expect(fs.existsSync(path.join(out, 'index.mjs'))).toBe(true);
  for (const p of [process.cwd(), process.cwd().replace(/\\/g, '/'), process.cwd().replace(/\\/g, '\\\\')]) expect(all).not.toContain(p);
}, 120_000);
it('runner pré-compilado roda um procedural sem tsx', () => { /* buildProceduralRunner(tmp) e spawnSync(node, [tmp]) com o JSON de um procedural de tests/unit/procedural.test.ts; espera { ok: true } */ });
```

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/plugin-prebuilt.test.ts` → FAIL (funções não existem).
- [ ] **Step 3: Implementar** as extrações acima, sem mudar o comportamento no checkout.
- [ ] **Step 4: Rodar** — `npx vitest run tests/unit/plugin-prebuilt.test.ts tests/unit/procedural.test.ts tests/unit/lazy-engine.test.ts` → PASS.
  Depois `npm run build:cli` e `node bin/motionlabs.mjs stills projects/foundation-demo.motion "$S/f.png" --times 0,1` → gera a folha.
- [ ] **Step 5: Commit** — `git commit -m "plugin 2: página de render, runner procedural e CLI pré-compilados reutilizáveis"`

---

### Task 3: `doctor` — Node, ffmpeg/ffprobe e navegador, com o comando de cada sistema

**Files:**
- Create: `src/node/doctor.ts`; Modify: `src/node/index.ts` (exporta)
- Modify: `server/exporter.ts:87-93` (`ffmpegMissingMessage`) e `:95-104` (`launchBrowser`), `src/node/engine.ts:75-91` (`getBrowser`)
- Modify: `cli/index.ts`: comando `doctor` (HELP em `:26`, `case` perto de `:999`); `mcp/server.ts`: ferramenta `doctor` (antes de `motion_guide`, `:144`)
- Test: `tests/unit/doctor.test.ts`

**Interfaces:**
- Produces:
  - `type DoctorId = 'node' | 'ffmpeg' | 'ffprobe' | 'browser'`
  - `interface DoctorCheck { id: DoctorId; ok: boolean; found?: string; need: string; install?: string }`. `install`
    só aparece quando `ok` é falso.
  - `interface DoctorReport { ok: boolean; platform: NodeJS.Platform; checks: DoctorCheck[] }`
  - `installHint(id: DoctorId, platform = process.platform): string`:
    - node: `winget install OpenJS.NodeJS.LTS` · `brew install node` · `sudo apt install nodejs npm` (precisa ≥ 20.11; se o apt trouxer versão velha, use nvm)
    - ffmpeg e ffprobe: `winget install --id Gyan.FFmpeg` · `brew install ffmpeg` · `sudo apt install ffmpeg`
    - browser: `winget install Google.Chrome` · `brew install --cask google-chrome` · `node "<playwright>/cli.js" install --with-deps chromium`
      (`<playwright>` = `path.dirname(createRequire(import.meta.url).resolve('playwright/package.json'))`, na máquina da pessoa).
    - Toda dica termina com `(depois feche e reabra o Claude Code ou o terminal)`.
  - `doctor(deps?: { platform?; nodeVersion?: string; run?: (cmd: string, args: string[]) => { status: number | null; stdout: string }; launchBrowser?: () => Promise<string | null> }): Promise<DoctorReport>`:
    - Node `>= 20.11` (`process.versions.node`); ffmpeg e ffprobe com `-version` (1ª linha em `found`); navegador: tenta
      `{}`, `{channel:'chrome'}`, `{channel:'msedge'}` como `getBrowser`, fecha na hora e devolve `Chromium do Playwright` / `Chrome` / `Edge`.
    - Nunca lança. Sem o pacote `playwright`, o navegador sai `ok: false`.
  - `formatDoctor(r): string`: uma linha por item (`ok    ffmpeg 7.1 …` / `falta ffmpeg → winget install …`) e, no
    fim, `Tudo pronto para renderizar.` ou `Instale o que falta, reabra o Claude Code e rode doctor de novo.`
  - `ffmpegMissingMessage(dir, platform = process.platform)`: `ffmpeg não foi encontrado no PATH.` +
    `Instale com: ${installHint('ffmpeg', platform)}` + `Confira a máquina com: doctor (MCP) ou motionlabs doctor`.
    A linha `npm run render`, que não existe no plugin, sai daqui.
  - Os dois `Rode: npx playwright install chromium` (`engine.ts:87`, `exporter.ts:103`) viram `Instale um navegador: ${installHint('browser')}` + a mesma linha do doctor.
  - CLI `motionlabs doctor [--json]`: código 0 se tudo ok, 1 se falta algo. MCP `doctor` (`readOnlyHint: true`, sem
    argumentos): devolve `formatDoctor` e `structuredContent` com o relatório.

- [ ] **Step 1: Testes que falham**

```ts
const ok = (stdout: string) => () => ({ status: 0, stdout });
const none = () => ({ status: null, stdout: '' });
it('tudo presente', async () => {
  const r = await doctor({ platform: 'win32', nodeVersion: '22.11.0', run: ok('ffmpeg version 7.1\n'), launchBrowser: async () => 'Chrome' });
  expect(r.ok).toBe(true);
  expect(r.checks.map((c) => c.id)).toEqual(['node', 'ffmpeg', 'ffprobe', 'browser']);
  expect(formatDoctor(r)).toMatch(/Tudo pronto para renderizar\.$/);
});
it('sem ffmpeg no macOS: dica do brew, sem lançar', async () => {
  const r = await doctor({ platform: 'darwin', nodeVersion: '22.11.0', run: none, launchBrowser: async () => 'Chrome' });
  expect(r.ok).toBe(false);
  expect(r.checks.find((c) => c.id === 'ffmpeg')).toMatchObject({ ok: false, install: expect.stringContaining('brew install ffmpeg') });
});
it('Node velho e sem navegador no Linux', async () => {
  const r = await doctor({ platform: 'linux', nodeVersion: '20.10.0', run: ok('ffmpeg version 6\n'), launchBrowser: async () => null });
  expect(r.checks.find((c) => c.id === 'node')?.ok).toBe(false);
  expect(r.checks.find((c) => c.id === 'browser')?.install).toMatch(/cli\.js" install --with-deps chromium/);
});
it('mensagem de ffmpeg ausente usa o comando do sistema e aponta o doctor', () => {
  expect(ffmpegMissingMessage('x', 'win32')).toContain('winget install --id Gyan.FFmpeg');
  expect(ffmpegMissingMessage('x', 'darwin')).toContain('brew install ffmpeg');
  expect(ffmpegMissingMessage('x', 'linux')).toMatch(/doctor/);
});
it('ferramenta MCP doctor existe e é só leitura', async () => { /* connect() de tests/unit/mcp-paths.test.ts:11-21; listTools tem doctor com readOnlyHint; call('doctor', {}) devolve texto com "ffmpeg" */ });
```

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/doctor.test.ts` → FAIL.
- [ ] **Step 3: Implementar** o módulo, as mensagens, o comando e a ferramenta. Antes, procure textos fixados em testes:
  `grep -rn "npm run render\|playwright install\|não foi encontrado no PATH" tests` e ajuste o que quebrar.
- [ ] **Step 4: Rodar** — `npx vitest run tests/unit` → PASS. E `node bin/motionlabs.mjs doctor` nesta máquina → tudo `ok`.
- [ ] **Step 5: Commit** — `git commit -m "plugin 3: doctor (SDK, CLI, MCP) e mensagens de ffmpeg/navegador com o comando do sistema"`

---

### Task 4: Textos do plugin — skill, montador, lançador e README

**Files:**
- Create: `plugin/skills/motionlabs-video/SKILL.md`, `plugin/agents/motionlabs-montador.md`, `plugin/launcher.mjs`, `plugin/README.md`

**Interfaces:**
- Produces:
  - **Por que existem variantes:** a skill do repositório (`skills/motionlabs-video/SKILL.md:14-16,24`) e o montador
    (`agents/motionlabs-montador.md:23`, "Projeto pelo SDK … `npx motionlabs run build.ts`") dependem de
    `npx motionlabs`, do `setup` e do SDK com tsx, e nada disso existe no plugin. A v1 do plugin trabalha **só pelo MCP**.
  - `plugin/skills/motionlabs-video/SKILL.md`:
    - frontmatter com `name: motionlabs-video` e a `description` da skill original; corpo em pt-BR, ≤ 80 linhas;
    - (0) antes do primeiro vídeo da sessão, `doctor`; se faltar algo, mostre o comando e pare (não instale nada);
    - (0b) se as ferramentas `mcp__plugin_motionlabs_motionlabs__*` não aparecerem, o servidor não subiu: rode
      `node --version` pelo Bash. Sem Node ou com versão < 20.11, mostre `winget install OpenJS.NodeJS.LTS` /
      `brew install node` / `sudo apt install nodejs npm` e peça para reabrir o Claude Code;
    - (1) leia `motion_guide`; (2) o loop diretor → montador → crítico → correção (até 3 rodadas) → MP4, com a mesma tabela da skill original e
      os agentes pelo nome do plugin (`motionlabs:motionlabs-diretor` etc.; confirme o nome na Task 7);
    - (3) onde o guia citar `npx motionlabs …` ou o SDK, use a ferramenta MCP equivalente (`stills`→`render_stills`,
      `review`→`project_review`, `lint`→`project_lint`, `render`→`render_video`, `audio`→`audio_generate`,
      `apply`→`motion_apply`, `edit`→`timeline_edit`);
    - pasta padrão dos vídeos: `videos/<slug>.motion` no diretório atual.
  - `plugin/agents/motionlabs-montador.md`:
    - mesmo frontmatter do original (`name`, `model: sonnet`, `description`), sem `tools:` (como o original: herda todas);
    - passos 1–5 e "Render final" reescritos para o MCP: `audio_generate {kind:'plan'}` → `project_write` do projeto
      inteiro e receitas por `motion_catalog_search`/`motion_apply` → `audio_generate` `music` / `beat-cuts` / `sfx-auto`
      → `project_review` até `ready` → `project_lint {pixels:true}` → `render_stills` → `render_video` (`ffprobe` pelo Bash);
      o resto (rodadas de correção, contrato do CONCEITO.md) copiado do original.
  - `plugin/launcher.mjs`, que vira `bin/motionlabs.mjs` no pacote. Sintaxe que até um Node antigo lê. Checa
    `process.versions.node` ≥ 20.11; se for menor, escreve no stderr `Motionlabs precisa do Node 20.11 ou mais novo
    (encontrado X). Atualize o Node e reabra o Claude Code.` e sai com código 1. Recusa `run`, `studio`, `serve`
    e `setup` com `não disponível no plugin; use as ferramentas MCP`. No resto, `await import('../dist/cli/index.mjs')`.
    Nunca importa `cli-fingerprint`, `cli-build` nem `tsx`.
  - `plugin/README.md` (vira o README do pacote; `{{version}}` é trocado pelo script):
    - o que é, requisitos (Node ≥ 20.11, ffmpeg, Chrome/Edge) e **instalar**: `claude plugin marketplace add <dono>/motionlabs-plugin`
      e `claude plugin install motionlabs@motionlabs`; **primeiro vídeo**: "faça um vídeo de 10 s sobre …" ou `/motionlabs:motionlabs-video`;
    - `doctor`, atualizar (`claude plugin update motionlabs@motionlabs`), problemas comuns (sem ferramentas, sem ffmpeg);
    - seção **Para quem mantém**: `npm run plugin:build -- --out <pasta-do-pacote>`, `npm run plugin:smoke -- <pasta-do-pacote>`,
      `claude plugin validate --strict <pasta-do-pacote>` e, só depois de decidir publicar (o ok é do Mau; o README não cita nomes),
      `cd <pasta-do-pacote> && git init && git add -A && git commit -m "motionlabs {{version}}" && gh repo create <dono>/motionlabs-plugin --private --source . --push`
      (convite: `gh api repos/<dono>/motionlabs-plugin/collaborators/<login> -X PUT`). Nenhum caminho da máquina.

- [ ] **Step 1:** Escrever os quatro arquivos, conferindo nome e parâmetros de cada ferramenta citada em `mcp/server.ts` (em 02/12: `project_lint` `:486`, `audio_generate` `:558`, `render_stills` `:958`, `render_video` `:986`;
  o arquivo está mudando com o plano 1, procure pelo nome).
- [ ] **Step 2:** `grep -rn "npx motionlabs\|motionlabs/node\|motionlabs run" plugin/` → nenhuma linha. **Step 3: Commit** — `git commit -m "plugin 4: skill, montador, lançador e README do plugin (só MCP)"`

---

### Task 5: `scripts/build-plugin.ts` — gerar o pacote

**Files:**
- Create: `scripts/build-plugin.ts`
- Modify: `package.json` scripts (`:6-17`): `"plugin:build": "node bin/motionlabs.mjs run scripts/build-plugin.ts"`
- Test: `tests/unit/build-plugin.test.ts`

**Interfaces:**
- Consumes: `bundleCli`, `buildRenderPage`, `buildProceduralRunner` (Task 2); `buildMcpServer` (`mcp/server.ts:81`);
  `plugin/*` (Tasks 1 e 4).
- Produces:
  - `PLUGIN = 'motionlabs'`, `SERVER = 'motionlabs'`, `TOOL_PREFIX = 'mcp__plugin_motionlabs_motionlabs__'`.
  - `mcpToolNames(): Promise<string[]>`: `listTools` de `buildMcpServer()` por `InMemoryTransport`, como em
    `tests/unit/mcp-paths.test.ts:11-21`.
  - `rewriteAgentTools(md: string, known: Set<string>): string`: troca cada `mcp__motionlabs__<x>` do frontmatter e
    do corpo por `TOOL_PREFIX + x`. Se `<x>` não estiver em `known`, lança `agente pede ferramenta inexistente: <x>`.
  - `applyRewrites(file, md, rules: [from: string | RegExp, to: string][]): string`: cada regra casa **exatamente uma
    vez**, senão lança com o arquivo e a regra (o build quebra quando o original mudar). Textos exatos: `grep -n` antes.
  - `TEXT_REWRITES`:
    - `motionlabs-diretor.md:14`: `/ contra Remotion e \w+(?=,)/` → `''` (o concorrente não vai por extenso no script)
    - `motionlabs-diretor.md:22`: `` '(MCP `motion_guide`, ou `npx motionlabs guide`)' `` → `` '(`motion_guide`)' ``
    - `motionlabs-critico.md:21`: `` '`npx motionlabs stills <pasta> <scratch>/geral.png --every 0.25`' `` → `` '`render_stills` com `every: 0.25`' ``
    - `motionlabs-critico.md:26`: `` 'Rode `npx motionlabs review <pasta>`' `` → `` 'Rode `project_review`' ``
  - `FORBIDDEN_WORDS: { sha256: string; prefixLen?: number }[]`: 5 entradas. O nome de cliente em duas palavras vira
    uma só, juntas; o banco entra como prefixo de 4 letras. Gere os hashes à mão no terminal: os nomes não vão para o
    arquivo. `wordHits(text, words)` quebra o texto em `[a-z0-9]+` (minúsculas, sem acento) e compara o hash de cada
    palavra, de cada par vizinho juntado e, com `prefixLen`, dos primeiros `prefixLen` caracteres de cada palavra.
  - `MACHINE_PATHS: RegExp[]` (case-insensitive): `/\b[a-z]:\\/`, `/\b[a-z]:\/(users|motionlabs)/`, mais `os.homedir()`
    e `process.cwd()` com `\`, `\\` e `/`. Barra normal com letra de unidade só conta seguida de `users`/`motionlabs`,
    porque JS minificado tem `x:/regex/` à vontade.
  - `scanForbidden(dir, words = FORBIDDEN_WORDS): { file: string; line: number; match: string }[]`: só arquivos de texto
    (`.md .json .mjs .js .css .html .txt .yml`); pula `node_modules` e `.git`. `match` mostra o trecho do caminho; para
    nome, só `nome proibido`.
  - `buildPlugin(opts: { out: string; skipRender?: boolean }): Promise<{ out: string; version: string; files: number }>`. Gera:
    - `.claude-plugin/plugin.json`: `{ name, version, description, author: { name: 'Motionlabs' }, keywords }`, com
      `version` do `package.json` deste repositório;
    - `.claude-plugin/marketplace.json`: `{ name: 'motionlabs', owner: { name: 'Motionlabs' }, plugins: [{ name: 'motionlabs', source: './', description, version }] }`;
    - `.mcp.json`: `{ "mcpServers": { "motionlabs": { "command": "node", "args": ["${CLAUDE_PLUGIN_ROOT}/bin/motionlabs.mjs", "mcp"], "env": { "MOTIONLABS_PROC_CACHE": "${CLAUDE_PLUGIN_DATA}/proc-cache" } } } }`;
    - `bin/motionlabs.mjs` (de `plugin/launcher.mjs`), `dist/cli/`, `dist/render/` (só a página `render`), `dist/procedural-runner.mjs`;
    - `docs/AGENT_GUIDE.md` e `docs/guide/*.md`, as únicas leituras de `docs` em runtime (`cli/paths.ts:4-8`);
    - `skills/motionlabs-video/SKILL.md`; `agents/`: diretor e crítico com `applyRewrites` + `rewriteAgentTools`, montador de `plugin/agents/`;
    - `package.json` + lock de `plugin/`, com a `version` do Motionlabs no `package.json`, no lock e em `packages[""]`;
    - `README.md` (`{{version}}` trocado) e `.gitignore` (`node_modules/`).
    - Antes de gerar, apaga tudo em `out` menos `.git`. No fim, se `scanForbidden(out)` achar algo, lança com a lista.
  - CLI do script: `--out <pasta>` (padrão `path.resolve(<raiz do repo>, '..', 'Motionlabs-plugin')`); imprime pasta,
    versão, número de arquivos e tamanho.

- [ ] **Step 1: Testes que falham**

```ts
it('reescreve tools e recusa ferramenta inexistente', () => {
  const md = '---\nname: x\ntools: Read, mcp__motionlabs__motion_guide\n---\nuse mcp__motionlabs__motion_guide';
  expect(rewriteAgentTools(md, new Set(['motion_guide']))).toBe(
    '---\nname: x\ntools: Read, mcp__plugin_motionlabs_motionlabs__motion_guide\n---\nuse mcp__plugin_motionlabs_motionlabs__motion_guide');
  expect(() => rewriteAgentTools('tools: mcp__motionlabs__nao_existe', new Set(['motion_guide']))).toThrow(/ferramenta inexistente: nao_existe/);
});
it('regra de texto precisa casar uma vez', () => {
  expect(() => applyRewrites('a.md', 'abc', [['zzz', '']])).toThrow(/a\.md/);
  expect(() => applyRewrites('a.md', 'aa', [['a', 'b']])).toThrow(/a\.md/);
});
it('acha nomes (por hash) e caminhos da máquina, ignora node_modules', () => {
  const sha = (w: string) => createHash('sha256').update(w).digest('hex');
  const words = [{ sha256: sha('zebrafoca') }, { sha256: sha('lont'), prefixLen: 4 }];   // palavras de mentira
  expect(FORBIDDEN_WORDS).toHaveLength(5);
  const d = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-scan-'));
  fs.writeFileSync(path.join(d, 'a.md'), 'ok\nfeito para a ZEBRA foca\nLontrabank\n');
  fs.writeFileSync(path.join(d, 'b.mjs'), 'const p = "D:\\\\Motionlabs\\\\x"; const r = {a:/x/};');
  fs.mkdirSync(path.join(d, 'node_modules')); fs.writeFileSync(path.join(d, 'node_modules', 'c.md'), 'zebra foca');
  expect(scanForbidden(d, words).map((h) => [path.basename(h.file), h.line])).toEqual([['a.md', 2], ['a.md', 3], ['b.mjs', 1]]);
});
it('gera o pacote completo (sem a página de render)', async () => {
  const out = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-plugin-'));
  fs.mkdirSync(path.join(out, '.git')); fs.writeFileSync(path.join(out, '.git', 'HEAD'), 'x');
  fs.writeFileSync(path.join(out, 'velho.txt'), 'x');
  const r = await buildPlugin({ out, skipRender: true });
  const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
  expect([r.version, fs.existsSync(path.join(out, '.git', 'HEAD')), fs.existsSync(path.join(out, 'velho.txt'))]).toEqual([pkg.version, true, false]);
  for (const f of ['src', 'tests', 'projects', 'examples', 'server', 'mcp', 'cli']) expect(fs.existsSync(path.join(out, f))).toBe(false);
  const json = (...p: string[]) => JSON.parse(fs.readFileSync(path.join(out, ...p), 'utf8'));
  expect(json('.claude-plugin', 'plugin.json')).toMatchObject({ name: 'motionlabs', version: pkg.version });
  expect(json('.claude-plugin', 'marketplace.json')).toMatchObject({ name: 'motionlabs', owner: { name: expect.any(String) }, plugins: [{ name: 'motionlabs', source: './' }] });
  const lock = json('package-lock.json');
  expect([lock.version, lock.packages[''].version]).toEqual([pkg.version, pkg.version]);
  const known = new Set(await mcpToolNames());
  expect(known.has('doctor')).toBe(true);
  for (const a of ['motionlabs-diretor', 'motionlabs-montador', 'motionlabs-critico']) {
    const md = fs.readFileSync(path.join(out, 'agents', `${a}.md`), 'utf8');
    expect(md).not.toMatch(/mcp__motionlabs__|npx motionlabs|motionlabs run/);
    for (const [, t] of md.matchAll(/mcp__plugin_motionlabs_motionlabs__(\w+)/g)) expect(known.has(t)).toBe(true);
  }
  expect(fs.readFileSync(path.join(out, 'bin', 'motionlabs.mjs'), 'utf8')).not.toMatch(/tsx|cli-fingerprint|cli-build/);
  expect(scanForbidden(out)).toEqual([]);
}, 180_000);
it('os originais não mudam', () => { /* hash de agents/*.md e skills/motionlabs-video/SKILL.md antes e depois de buildPlugin */ });
```

- [ ] **Step 2: Rodar e ver falhar** — `npx vitest run tests/unit/build-plugin.test.ts` → FAIL.
- [ ] **Step 3: Implementar** `scripts/build-plugin.ts`, com as funções exportadas e um `main` que só roda quando o
  arquivo é o script chamado. O teste importa sem gerar.
- [ ] **Step 4: Rodar** — `npx vitest run tests/unit/build-plugin.test.ts` → PASS. Depois gerar de verdade:
  `npm run plugin:build -- --out ../Motionlabs-plugin` → imprime versão e tamanho; `ls ../Motionlabs-plugin`.
- [ ] **Step 5: Commit** — `git commit -m "plugin 5: script que gera o pacote do plugin, com teste de nomes proibidos e de ferramentas"`

---

### Task 6: Teste de fumaça do pacote gerado, sem o checkout no caminho

**Files:**
- Create: `scripts/plugin-smoke.ts`
- Modify: `package.json` scripts: `"plugin:smoke": "node bin/motionlabs.mjs run scripts/plugin-smoke.ts"`

**Interfaces:**
- Consumes: o pacote da Task 5; `Client` + `StdioClientTransport` de `@modelcontextprotocol/sdk/client/*`; `installHint` (Task 3).
- Produces: `plugin-smoke.ts [pasta-do-pacote]`. Imprime uma linha por etapa com o tempo e sai com 1 na primeira falha.
  - **A. Cópia limpa:** copia o pacote, sem `.git`, para `os.tmpdir()/ml-plugin-smoke-<ts>/pkg`. Falha se algum
    ancestral dessa pasta tiver `node_modules`. Simula o Claude Code com
    `npm ci --ignore-scripts --no-audit --no-fund` e cronometra: > 60 s falha, > 40 s avisa.
  - **B. Sem ferramentas de dev:** `src/` não existe no pacote, e `createRequire(pkg/package.json).resolve('vite' | 'tsx' | 'react')`
    lança. `node pkg/bin/motionlabs.mjs help` → código 0, sem `recompilando` no stderr.
  - **C. MCP do pacote**, com o cliente stdio: `command: process.execPath`, `args: [pkg/bin/motionlabs.mjs, 'mcp']`,
    `cwd` numa pasta de trabalho temporária e `env` sem `NODE_PATH`.
    - `listTools` tem os mesmos nomes de `mcpToolNames()`, `doctor` incluído; `doctor` responde e lista `ffmpeg`;
    - `project_create { dir: <trab>/fumaca.motion, aspect: '16:9', duration: 2 }`;
    - `project_write` com uma camada de texto montada pelo SDK deste repositório (`project`/`scene`, como em
      `examples/lancamento-app-v11.ts`);
    - `render_stills { dir, times: [0, 1] }` → devolve uma imagem PNG;
    - `render_video { dir, out: <trab>/fumaca.mp4 }` → MP4 existe e `ffprobe` dá duração 2 ± 0,1 s.
  - **D. Sem ffmpeg:** novo cliente com `PATH` = só a pasta do `node` (no Windows, mais `SystemRoot`).
    `render_video` → `isError`, com `installHint('ffmpeg')` e `doctor` no texto; `doctor` → `falta ffmpeg`.
  - Apaga a pasta temporária no fim, também quando falha.

- [ ] **Step 1:** Escrever o script. **Step 2: Rodar** — `npm run plugin:smoke -- ../Motionlabs-plugin` → A–D ok. Anote aqui o tempo do `npm ci` e o do render.
  Se C falhar por módulo ausente, ele entra em `plugin/package.json` (lock refeito como na Task 1, Step 2); por arquivo
  ausente, entra no `buildPlugin`. Depois, rode as Tasks 5 e 6 de novo.
- [ ] **Step 3: Commit** — `git commit -m "plugin 6: fumaça do pacote gerado (npm ci, MCP, render de 2 s, ffmpeg ausente)"`

---

### Task 7: Instalar pelo Claude Code e `validate --strict`

**Files:**
- Modify (só se o validate pedir): `scripts/build-plugin.ts` e `plugin/*`

**Interfaces:**
- Consumes: o pacote em `../Motionlabs-plugin`. A CLI aceita caminho local: `claude plugin marketplace add <source>`
  ("from a URL, path, or GitHub repo"), e `install` tem `--scope user|project|local`. Conferido com `claude plugin --help` em 02/12.

- [ ] **Step 1: Validar** — `claude plugin validate --strict ../Motionlabs-plugin` → sem erros nem avisos. Se recusar
  `source: './'` (marketplace e plugin na mesma raiz), mova o plugin para `plugins/motionlabs/` no `buildPlugin`, com
  `source: './plugins/motionlabs'`, e ajuste o teste da Task 5. Metadado que faltar entra em `plugin.json` /
  `marketplace.json` no script, nunca à mão no pacote.
- [ ] **Step 2: Instalar em escopo local**, numa pasta vazia do scratchpad (`cd "$S/plugin-install" &&`):
  `claude plugin marketplace add "<caminho absoluto do pacote>" --scope local` e
  `claude plugin install motionlabs@motionlabs --scope local`; cronometre (é ele que roda o `npm ci` no limite de 60 s).
- [ ] **Step 3: Conferir o que subiu:**
  - `claude plugin details motionlabs@motionlabs` → 1 skill (`motionlabs-video`), 3 agentes e o servidor `motionlabs`;
    anote o nome exato dos agentes e, se não for `motionlabs:motionlabs-diretor`, corrija a skill da Task 4;
  - `claude plugin list --json` → caminho da instalação, com `node_modules`; `claude mcp list` (mesma pasta) → servidor conectado;
  - `claude -p "Chame a ferramenta doctor do motionlabs e repita o resultado" --allowedTools mcp__plugin_motionlabs_motionlabs__doctor`
    → texto com `ffmpeg`. Isso prova que o nome com prefixo resolve.
- [ ] **Step 4: Limpar** — `claude plugin uninstall motionlabs@motionlabs --scope local` e `claude plugin marketplace remove motionlabs`
  (confira em `--help` se `remove` aceita `--scope`). Depois, `git status` deste repositório não mostra nada da instalação.
- [ ] **Step 5: Aceite manual (com o Mau, fora da execução automática):** numa sessão nova do Claude Code com o plugin
  instalado, pedir "Faça um vídeo de 10 s sobre <tema>" → MP4 com os três agentes usando as ferramentas do plugin.
  Repetir num usuário limpo do Windows (e no macOS, se houver acesso).
- [ ] **Step 6: Commit** (se algo mudou) — `git commit -m "plugin 7: ajustes do validate --strict e da instalação local"`

---

### Task 8: Guia, README, changelog e verificação final

**Files:**
- Modify: `docs/guide/projeto.md`: seção "Checar a máquina (doctor)": o que checa, comando por sistema, nunca instala.
- Modify: `docs/AGENT_GUIDE.md`: **uma** linha no fluxo: "antes do primeiro render da sessão, `doctor`; se faltar algo,
  mostre o comando e pare". O índice de referências continua em dia.
- Modify: `mcp/server.ts:91-95` (`instructions`): acrescentar `Se faltar ffmpeg ou navegador, rode doctor.`
- Modify: `README.md`: seção curta "Plugin do Claude Code" (`plugin:build`, `plugin:smoke`); `CHANGELOG.md`: `1.4.0 (em andamento)`.
- Test: `tests/unit/guide.test.ts` (limite de 15 mil tokens do núcleo)

- [ ] **Step 1:** Escrever os textos. `npx vitest run tests/unit/guide.test.ts` → PASS.
- [ ] **Step 2:** `npm run schema` → sem diff (o schema não muda); `npm run typecheck` → sem erros; `npm test` → PASS.
- [ ] **Step 3:** `E2E_PORT=5421 npm run test:e2e` → PASS (o render do Studio continua usando `renderBundle`).
- [ ] **Step 4:** `npm run plugin:build -- --out ../Motionlabs-plugin && npm run plugin:smoke -- ../Motionlabs-plugin && claude plugin validate --strict ../Motionlabs-plugin` → tudo ok, com o guia novo dentro do pacote.
- [ ] **Step 5: Commit** — `git commit -m "plugin 8: doctor no guia, README e changelog"`. Avisar o Mau: pacote validado; publicar ("Para quem mantém") precisa do ok dele.
