# Motionlabs

Motor de motion design para agentes de IA **e** para pessoas: um `project.json` descreve o vídeo (cenas, camadas,
keyframes, efeitos, código procedural, componentes, áudio) e vira MP4 bit a bit idêntico a cada render. Um agente monta
o vídeo pelo SDK/CLI/MCP; uma pessoa abre o mesmo projeto no editor visual (camadas, timeline, keyframes, curvas) e
continua de onde o agente parou. Roda 100% local — sem chamadas de IA ou API em runtime.

## Para agentes de IA (plugar em qualquer projeto)

```bash
npm i -D "file:D:/Motionlabs"   # no projeto que vai produzir vídeos
npx motionlabs setup            # .mcp.json, skill do Claude Code, Cursor, AGENTS.md, pasta videos/
```

**Agente especialista (Claude Code):** o `setup` instala a skill `motionlabs-video` e três subagentes em
`.claude/agents/` — **`motionlabs-diretor`** (conceito: ideia, gancho, roteiro, paleta, trilha → `CONCEITO.md`),
**`motionlabs-montador`** (monta pelo SDK até o lint ficar `ready`) e **`motionlabs-critico`** (olha os quadros com a
rubrica dos avaliadores às cegas → `CRITICA.md`). A skill roda o loop diretor → montador → crítico → correção (até 3
rodadas) → MP4. Basta pedir "faça um vídeo de …" no Claude Code depois do setup (reabra a sessão para carregar os agentes).

- **Guia para agentes**: [`docs/AGENT_GUIDE.md`](docs/AGENT_GUIDE.md) — o núcleo (fluxo, qualidade para Reels, direção
  de arte, formato do projeto, receitas, lint), para ler inteiro. **Comece por ele.** Referências por tema em
  [`docs/guide/`](docs/guide/) (texto, composição e luz, 3D, HTML, vetor, áudio, catálogo, todas as regras do lint…).
- **SDK**: `motionlabs/sdk` (builders, easings, animações de texto, transições, efeitos, vetores, procedurais,
  componentes, áudio) e `motionlabs/node` (arquivos, assets, render). Referência gerada do código: [`docs/SDK.md`](docs/SDK.md).
- **CLI** (`npx motionlabs help`): `init`, `assets`, `validate`, `lint`, `review`, `info`, `stills`, `render`, `run`,
  `styles`, `brand`, `reframe`, `catalog`, `apply`, `edit`, `component`, `procedural`, `audio`, `svg`, `lottie`, `presets`,
  `schema`, `doctor`, `guide`, `studio`, `serve`, `mcp`, `setup`, `connect`.
- **MCP** (`npx motionlabs mcp`, stdio; `--http` com token e pasta confinada): 32 ferramentas — criar/gravar/validar,
  `project_lint`, `project_review` (validar + lint + crítico automático + folha de contato numa chamada),
  `project_storyboard`, `render_stills`, `render_video`, estilos prontos (`style_list`/`style_get`), kits de marca (`brand_kit_*`),
  `project_reframe`, catálogo de motion,
  edição de timeline, componentes, procedurais, vetor a partir de SVG…
- **Contrato**: [`docs/project.schema.json`](docs/project.schema.json) · **Integração**: [`docs/INTEGRATION.md`](docs/INTEGRATION.md)

## Plugin do Claude Code

Para quem só quer pedir vídeos no Claude Code, sem clonar este repositório: o motor também sai como um plugin pronto
(MCP, skill `motionlabs-video` e os agentes diretor, montador e crítico, sem código-fonte). O pacote é gerado numa pasta
fora do repositório e conferido antes de qualquer publicação:

```bash
npm run plugin:build -- --out ../Motionlabs-plugin      # gera o pacote (a pasta precisa estar vazia ou ser de um build anterior)
npm run plugin:smoke -- ../Motionlabs-plugin            # npm ci a frio, MCP, render de 2 s, sem ffmpeg e sem dependências
claude plugin validate --strict ../Motionlabs-plugin
```

O guia do plugin (instalar pelo GitHub ou de uma pasta local, `doctor`, problemas comuns) é [`plugin/README.md`](plugin/README.md).
Publicar o pacote (criar o repositório no GitHub) é uma decisão à parte e ainda não foi feita; por isso o caminho de
instalação pelo GitHub não foi testado de ponta a ponta. `motionlabs doctor` confere Node, ffmpeg e navegador e mostra o
comando de instalação do seu sistema (não instala nada).

## Instalar e rodar

Requisitos: Node 20+, ffmpeg no PATH, Google Chrome ou Edge (renderizador headless).

```bash
npm install
npm run dev                                          # editor em http://localhost:5173
npx motionlabs studio --projects <pasta> --port 5195 # editor apontando para outra pasta de projetos
npx motionlabs render "projects/meu-video.motion" "saida.mp4"
```

Sem ffmpeg: `winget install --id Gyan.FFmpeg`, feche e reabra o terminal. Sem Chrome nem Edge na máquina:
`npx playwright install chromium` (uma vez).

Uso previsto na v1: **local** (editor + CLI + MCP por stdio no mesmo computador). Servidor remoto (MCP HTTP com
token, `Dockerfile`, `docs/INTEGRATION.md` §4) é **experimental** — a imagem Docker não foi testada nesta versão.

## O que tem

- **Camadas**: texto, forma, vetor (estilo After Effects: trim, repeater, morph, operadores, caneta), imagem, SVG, vídeo,
  cursor, null (parenting), câmera 2D com paralaxe, composição (precomp com time remap), procedural (código JS
  determinístico em sandbox) e componente (elemento animado com parâmetros).
- **Animação**: keyframes com bezier/mola/hold, editor de curvas, expressões (`wiggle`, `oscillate`, `loop`, `link`…),
  trajetória curva com auto-orient, stagger, animador de texto por letra/palavra/linha com seletor de faixa (AE), texto
  em caminho, `fit` que encolhe o texto para caber.
- **Composição**: efeitos (desfoque, sombra, brilho, ajuste de cor, tingir, eco, glitch, LUT), máscaras, track mattes,
  blend modes, motion blur, gradação de cor do vídeo inteiro (exposição, contraste, saturação, temperatura, LUT `.cube`).
- **Biblioteca** (fechada): 137 receitas de motion no catálogo (cenas, transições, textos, ênfases), 21 componentes
  (celular com/sem mão, notificação, depoimento, CTA, contadores, gráficos…), 28 procedurais (partículas, gráficos,
  texturas, light leaks, glitch…), 15 projetos prontos, 6 estilos prontos de direção de arte (fontes por papel,
  paleta, ritmo, transições, acabamento, o que nunca fazer) e 10 fontes OFL embutidas (8 de display), com versões
  variáveis (peso intermediário e animado).
- **Áudio**: trilha com fades, volume por keyframes, ducking (música abaixa sob voz/sfx), pico de sfx alinhado ao
  evento, grade de batidas com detecção de BPM, normalização −14 LUFS.
- **Qualidade**: `lint` de motion (ritmo ponderado por área, quadro vazio, primeiro quadro vazio, lacuna de transição,
  texto pequeno/ilegível, contraste, tempo de leitura, texto fora do quadro, regras do estilo…), lint por pixels,
  `review` com crítico automático e folha de contato que inclui os cortes de cena.
- **Saídas**: MP4 H.264 (com áudio), WebM/MOV com alfa, GIF, sequência PNG, Lottie (JSON, `.zip`, `.lottie`); 4K e
  60 fps. Importa Lottie e SVG como camadas editáveis. Reenquadra o projeto para outro formato (9:16 ↔ 16:9, 1:1,
  4:5) numa cópia, com o conteúdo na área segura.
- **Editor**: preview com a mesma rasterização do export, timeline com cenas/camadas/keyframes, abrir composição,
  multi-seleção e copiar/colar keyframes, painéis de efeitos/máscaras/procedural/componente, temas claro/escuro, telas
  estreitas.

## Garantias

- **Determinismo**: a saída de `renderFrame` depende só de `(projeto, tempo)` — CPU raster, sem relógio, sem random
  sem semente. Regressão de pixels em 16 projetos / 466 frames (`npx motionlabs run scripts/regress.ts check`); o mesmo
  projeto renderizado duas vezes dá frames idênticos.
- **Testes**: `npm run typecheck`, `npm test` (unitários), `npm run test:e2e` (Playwright + ffmpeg reais).
- **Segurança**: assets confinados à pasta do projeto, código procedural em sandbox com orçamento de tempo, MCP HTTP com
  token, servidor do editor só em loopback.

## Comparativo

O mesmo agente fez os mesmos 4 vídeos (9:16) no Motionlabs, no Remotion e no HyperFrames, com avaliação às cegas por
um motion designer sênior: o Motionlabs foi ~2× mais rápido, exigiu 2–4× menos código, foi o único editável sem código
e terminou em 1º na qualidade da última rodada. Detalhes, métricas e determinismo dos três em
[`docs/TESTE-COMPARATIVO.md`](docs/TESTE-COMPARATIVO.md).

## Projetos

Projetos ficam em `<pasta>.motion/` (`project.json` + `assets/`); arquivos importados são copiados byte a byte. Pastas
configuráveis: `MOTION_PROJECTS_DIR`, `MOTION_EXPORTS_DIR` (padrão: `projects/` e `exports/`).

## Arquitetura

`src/model` (schema zod, interpolação, easing, texto, LUT — puro e testado) · `src/render` (renderFrame em Canvas 2D,
usado pelo preview e pelo export) · `src/editor` (React) · `src/render-page` (página headless do export) · `server`
(Express + exporter ffmpeg) · `src/node` (I/O, engine, lint, review) · `src/sdk` · `src/catalog`, `src/components`,
`src/procedural` (biblioteca) · `cli` · `mcp`. Regras para quem desenvolve: [`AGENTS.md`](AGENTS.md).

Mudanças por versão: [`CHANGELOG.md`](CHANGELOG.md).
