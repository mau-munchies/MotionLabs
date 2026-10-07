# Handoff — Motionlabs v2 (gerente: sessão PrincipalDev)

> Leia isto ao retomar. Atualize ao fim de cada etapa. Plano completo: `docs/PLANO-V2.md` (registro de execução no fim).
> Mau (dono) pediu em 06/10/2026, ~01h: **continuar gerenciando todas as fases sem parar e manter o time sempre ocupado**.

## Regras do time

- **Time:** `PrincipalDev` (eu — gerente + renderer/editor), `dev2` e `dev3` (sessões locais; mensagens com SendMessage;
  `ListAgents` mostra se estão ocupados). Sempre que um deles avisar que terminou, **revisar e já passar a próxima tarefa**.
- **Divisão por arquivos** para não haver conflito: eu = `src/model`, `src/render`, `src/editor`, `src/state`,
  `src/render-page`; dev2 = `src/sdk/index.ts`/`fx`, `src/node/io.ts`, `src/node/lint.ts`, `mcp/`, `cli/`, seções do guia;
  dev3 = `src/vector/`, `src/sdk/vector.ts`, `src/node/svgImport.ts`, `src/node/lottieImport.ts`.
- **E2E em paralelo:** `E2E_PORT` — dev2 5191, PrincipalDev 5192, dev3 5193.
- **Antes de dar uma etapa por pronta:** `npx tsc --noEmit`, `npx vitest run`, e2e da área, e
  `node bin/motionlabs.mjs run scripts/regress.ts check` (tem que dar **0 diferentes** — vídeos antigos idênticos).
- **Schema mudou?** `node bin/motionlabs.mjs schema docs/project.schema.json` e reiniciar o studio da porta 5173
  (servidor antigo descarta campos novos ao abrir projetos).
- Não commitar sem o Mau pedir. Não publicar nada externo.

## Estado (atualizado 06/10 — fim da Fase 2 do PrincipalDev)

- **Fase 0 (fundação):** pronta — caminhos de propriedade, expressões, trajetória bezier, parenting/null, blend, `ml`.
- **Fase 1 (vetor AE):** pronta — camada `vector`, operadores, morph, caneta/edição no editor, SDK `v.*`, SVG→vetor
  (lib + CLI `motionlabs svg` + MCP `vector_from_svg`).
- **Verificador de motion:** pronto — `lintProject`/`lintPixels`, CLI `motionlabs lint`, MCP `project_lint`.
- **Fase 2 (composição) — parte do PrincipalDev PRONTA** (renderer + editor + e2e `compositing.spec.ts` verde;
  demo `projects/comp-demo.motion` verificada; bug corrigido: ações da linha de camada cobriam o nome → agora só
  aparecem na linha selecionada). Pendente: dev3 terminando Lottie → comps/máscaras/efeitos (tsc quebra em
  `lottieImport.ts` enquanto ele edita).
  - schema pronto (effects, masks, matte, motionBlur, comps + camada `comp`, settings.shutterAngle/motionBlurSamples);
  - `evaluatedLayer` já anima `effects.*`/`masks.*`;
  - **PrincipalDev:** renderer com buffers offscreen (efeitos via ctx.filter, máscaras, mattes alpha/luma, motion blur
    por subamostras com 'lighter', precomp com time remap/loop/speed) + editor (painéis Efeitos/Máscaras/Matte,
    precomp: criar a partir da seleção, entrar/sair) + e2e + demo visual;
  - **dev2:** SDK `fx.*`/`mask.*`/`comp()`, validação (matte/comp/ciclos), lint `heavy-effects`/`matte-source-visible`,
    presets MCP, seção do guia;
  - **dev3:** importação Lottie (`src/node/lottieImport.ts`).

- **Fase 3 — procedural PRONTO:** camada `procedural` (schema `props {fn, seed, width, height, params, clip, time, speed}`,
  `project.procedurals` com código de agente), runtime em `src/procedural/runtime.ts` (sandbox de determinismo, api
  rand/noise/stagger/ease…), `checkDeterminism` em `src/procedural/testing.ts`, 20 procedurais na biblioteca (dev3),
  painel Procedural no editor + e2e `procedural.spec.ts`. Demos: `projects/procedural-demo.motion`,
  `projects/procedural-library.motion`.
- **Fase 3 — componentes: núcleo PRONTO:** camada `component` (props `{ref, params, width, height}`), `project.components`
  (templates com "{{params.x}}", protectIn/Out), runtime `src/components/runtime.ts` (expansão cacheada, ids estáveis,
  `componentTime`), biblioteca `src/components/library` (lower-third, stat-counter; dev3 fazendo +18), painel Componente
  + botão no editor, e2e `component.spec.ts`, demo `projects/components-demo.motion`. ParamSpec ganhou tipo `asset`.
- **Texto v2 PRONTO (PrincipalDev):** fase com blur/spread/color + `animator.selector` (faixa AE). Demo
  `projects/text-v2-demo.motion`, e2e `textv2.spec.ts`.
- **Editor estilo AE (PrincipalDev):** abrir composição (duplo clique; `src/state/compEdit.ts`, pilha `compStack` no store,
  volta como 1 passo de desfazer; salvar/exportar usam `rootProject()`), "Criar componente" a partir da seleção,
  câmera 2D (`camera` + `parallax` por camada, em `layerPose`/`cameraView`), `scatter` por unidade no texto.
  e2e: `compedit.spec.ts`, `camera.spec.ts`, `component.spec.ts` (2). Demo `projects/camera-demo.motion`.
- **Dry run do teste comparativo (showreel, agente novo só com o guia):** 12 min até o 1º render, 7/10, 0 leitura de
  src/. Atritos viraram tarefas (referência da SDK e opções estritas → dev3; guia/lint/CLI → dev2, feito; câmera e
  scatter → eu, feito). Projeto: `projects/cmp-showreel.motion`. Protocolo: `docs/TESTE-COMPARATIVO.md`.
- **Mais editor (PrincipalDev):** seleção múltipla de keyframes (Shift/Ctrl), arrastar em grupo, Ctrl+C/V no
  playhead, easing para todos; ações da linha de camada numa linha própria (QA P1-7); desfoque de movimento da
  câmera (`camera.props.motionBlur`). e2e `kfmulti.spec.ts`.
- **Fase 6 (parte, PrincipalDev):** MCP por HTTP (`mcp/http.ts`, `motionlabs mcp --http`, token fora do localhost,
  caminhos presos a `--root`, `/files/...`), `Dockerfile` (não testado aqui: não há docker nesta máquina),
  `docs/INTEGRATION.md` §4. **dev3:** áudio + batida PRONTOS (src/audio, BeatLines, mux no export); próximo: render
  paralelo. **dev2:** catálogo → ~120 + prévias.
- **Texto em caminho (PrincipalDev):** `props.onPath` (`src/render/textPath.ts`), painel "Texto em caminho", demo
  `projects/textpath-demo.motion`; receitas + guia + SDK (dev2). Pendente meu: clip por linha e kerning no caminho.
- **Determinismo (achado do dev3):** buffers do compositor/precomp eram GPU → frames diferiam entre páginas. Tudo CPU
  (`willReadFrequently: true`). Regressão agora cobre 13 projetos (baseline salva após a correção).
- **Segurança (QA P1-9/P2-15):** `asset.relativePath` só `assets/<arquivo>` (schema) e `assetFile()` em toda leitura no
  node (`src/node/assetPath.ts`); MCP HTTP compara caminho real (junções) e, sem token, só aceita Host de loopback.
- **dev2:** vídeo como camada (Fase 5), aprovado com edição em render-page/main.ts e server/app.ts. **dev3:** render
  paralelo PRONTO (bit-idêntico, `--concurrency`); agora itens de áudio do QA, depois export Lottie.
- **Feito (QA):** efeitos/feather escalam com a escala na tela (câmera/pais/escala), selo de erro para procedural/
  componente (`reportLayerError`/`onLayerErrors`), gizmo da câmera no centro, teto do scatter, kerning e clip no
  texto em caminho. Baseline da regressão re-salva (411 frames, 13 projetos; só textpath mudou, pelo kerning).
- **dev3:** render paralelo + todos os itens de áudio do QA PRONTOS; agora export Lottie (src/export/lottie.ts).
  **dev2:** vídeo como camada (Fase 5) + P3-29 (amostrar a duração real no validate de procedurais).
- **Teste comparativo:** dry run 2 (SaaS) feito: 7 min até o 1º render, 7/10, sem ler código; métricas e atritos em
  `docs/TESTE-COMPARATIVO.md` (itens distribuídos: SDK → dev3, lint/CLI/guia → dev2).
- **TESTE COMPARATIVO EM ANDAMENTO (aprovado pelo Mau):** bancada em `D:\Motionlabs-bench` (ver
  docs/TESTE-COMPARATIVO.md). Ondas de 3 agentes (Motionlabs/Remotion/HyperFrames) por briefing; onda 1 = showreel.
  Depois de cada onda: `node measure.mjs` (dev2) e registrar. Ondas seguintes: misscoco, saas, app.
  **Ondas 1–3 FEITAS** (às cegas: Motionlabs 7,1 / 7,5 / 7,5 — distância ao 1º caiu de −1,3 para −0,5; sempre o mais
  rápido e com menos código). Falta a **onda 4 (app)** + re-renders de determinismo (`measure.mjs` sem `--only`
  regenera results de todos) + relatório final. Atenção: `measure.mjs --only X` sobrescreve results.md/json só com X.
  Pós-onda 3 (06/10 tarde): efeito `glitch` (schema/compositor/editor/SDK/guia), fontes embutidas no Lottie (dev3),
  receitas `glitch-hit` + `hook-kinetic{glitch}` (dev3), fx.blur/tint objeto ou posicional + decimais automáticos do
  chart.bars (dev2), contraste sobre fundo procedural (dev3/dev2), `cta-button` mantém a chamada (selo ✓; `confirm`
  vazio por padrão), guia: Direção de arte itens 2/5 reescritos + 9–11 (identidade, gráfico com referência, transição
  sem quadro vazio) e 4 lacunas da QA (posicionar texto, tamanhos do phone-frame, texto em comps, troca de estado).
  Em curso: dev2 `run` mais rápido (engine/vite lazy), dev3 chart.bars `baseline`/`trend`/`endLabel`, QA retest-heavy,
  depois dev2 e2e-held. **Antes da onda 4:** unit + tsc + regress + congelar src/docs.
  **Fila pós-onda 4 (QA retest-heavy, 06/10 16:30):** P2-27 lint `text-out-of-frame` subestima maiúsculas largas em
  negrito (0.58×fontSize) — "SUA MARCA" do reel-batida corta o S; medir de verdade (measureText) e/ou fit no template
  (dev2); P3-52 templates horizontais/evento com layout encolhido e vazios (dev3); P3-53 fontFamily entre aspas
  ("'Bebas Neue'") cai em fonte genérica — normalizar aspas (dev2); P3-54 fonte inexistente sem aviso no validate/lint
  (dev2); P3-55 --no-embed/.zip copiam o PNG original de 40 MB (dev3); P3-41 karaoke reaplicar receita (QA);
  templates no editor (QA, script com modal). Rascunhos para aprovar com o Mau: `docs/_rascunho-estilos.md` (estilos
  prontos) e `docs/_rascunho-critico.md` (crítico automático no review).
  **Atritos do agente Motionlabs na onda 4 (app, 30 min):** `review --off` ignorado (o `lint --off` funciona) — dev2;
  SDK.md `importSvgString` assinatura × exemplo trocados — dev2; `motion.popIn` sobrescreve o `scale` estático (deveria
  multiplicar ou documentar) — dev2; chart.bars `endLabel`/`baselineLabel` minúsculos (~22 px), não seguem `fontSize` —
  dev3; componente `countdown` com ritmo fixo (~1,3 s/número) e `go` some quando `color` = fundo; falta modo "relógio de
  lançamento" — dev3; cursor visível parado antes do 1º ponto (documentar/ocultar) — dev2; falta componente "mão
  segurando celular" — dev3; UI dentro de comp gera ~14 tiny-text por review (marca por camada, já no rascunho do crítico).
  **Onda 4 às cegas: Motionlabs 8,0 (1º), HyperFrames 7,6, Remotion 7,5.** Pontos fracos apontados: transições (6,5;
  push para dentro da tela vira retângulo escuro e a mão some 4,3–4,8 s) e trechos parados 6,5–7,75 s e 9,5–11,1 s que o
  lint `pacing` NÃO pegou — investigar por quê no projeto runs/app/motionlabs/cofrinho.motion (dev2).
- **Editor de gráfico PRONTO (PrincipalDev):** `src/editor/GraphEditor.tsx` (curva de valor, pontos e alças = easing),
  e2e `graph.spec.ts`; e2e agora serve o editor PRÉ-COMPILADO (`MOTION_PREBUILT=1`, sem HMR) — carga fria caiu de
  >5 min para segundos.
- **Segurança do studio (QA P2-22):** `server/app.ts` só atende Host de loopback na própria porta (DNS rebinding);
  `keepAliveTimeout` 65 s no studio (ECONNRESET ao consultar job sob carga). Padrões de componentes sem marca de cliente.
- **Partida rápida do motor (PrincipalDev):** página de render PRÉ-COMPILADA (`src/node/renderBundle.ts`, cache em
  `node_modules/.cache/motionlabs-render/<hash das fontes>`, `MOTIONLABS_DEV_RENDER=1` volta ao Vite dev) + desligamento
  rápido (fecha conexões keep-alive, limite de tempo). `stills` da CLI: ~60–120 s → ~16–20 s nesta máquina carregada.
  Regressão com a página pré-compilada: 438 frames, 0 diferenças.
- **Vídeo como camada PRONTO (dev2)** — camada `video`, cache de frames, áudio do vídeo no export, SDK, editor,
  e2e por PSNR. Próximo do dev2: fluxo de edição (cortar no playhead, ripple, slip, crossfade, `sequence()`).
- **Velocidade do render (PrincipalDev):** compositor com retângulo sujo (clear/blit só na área que a camada alcança;
  procedural sem clip e cursor usam o buffer todo) e camada parada com motion blur desenhada 1×. Flag de depuração
  `globalThis.__mlNoDirty` desliga os dois para comparar. Baseline re-salva (411 frames, 0 diferenças entre execuções).
- **Regra nova:** código de navegador não importa nada de node (`tests/unit/browser-safe.test.ts`); código de agente
  só roda isolado em processo filho no node (dev2, `proceduralCheck.runIsolated`).
- **Robustez:** guarda de loop (`src/procedural/guard.ts`, 1000 ms/quadro), `ColorSchema`, camadas isoladas no render
  (`layerErrors`), `PanelBoundary` no editor.
- **dev3:** áudio + grade de batidas (schema de áudio, análise ffmpeg/BPM, mux no export, timeline). **dev2:** QA lotes
  3–4 e depois catálogo → ~120 com prévias.
- **Teste comparativo (pendente de OK do Mau):** instalar Remotion e HyperFrames (pacotes npm) para gerar os mesmos
  vídeos. Não instalei nada externo sem autorização; o lado Motionlabs pode ser preparado antes.
- **Catálogo de motion PRONTO (dev2):** 47 receitas, `src/catalog`, MCP `motion_catalog_search`/`motion_apply`, CLI.
- **Na fila:** dev2 → superfícies do procedural (validação, MCP, CLI, guia) + correções do lote 1 do QA;
  dev3 → SDK `layer.procedural`/`defineProcedural`, gradientTransform no SVG (QA P2-3), mensagem "não é SVG";
  QA → lote 2 (vetor/caneta/expressões no editor + procedural).
- **Correções do QA lote 1 feitas por mim:** precompor (`precomposePlan`), repetidor ≤ 1000, ColorField com hex curto,
  seleção múltipla na timeline, fontes Inter pré-carregadas (procedurais) e schema JSON com $defs (79 KB).

## Estado 06/10 noite (PrincipalDev)
- Teste comparativo FECHADO (relatório + conclusão + determinismo dos 3 em `docs/TESTE-COMPARATIVO.md`).
- Fase 5 completa exceto transcrição: LUT/grade (eu), áudio P7 (dev2). Regress 466 frames / 16 projetos.
- Em curso: dev3 → guia (countdown clock, labelSize) + receita "mergulho na tela" (ponto mais fraco da onda 4);
  dev2 → lint `pacing` ponderado por área + ducking só na região ativa do sfx; QA → reteste (áudio, LUT, editor, phone-hand).
- **Lição:** Python no Windows grava CRLF em modo texto — use `newline='
'` (73 arquivos foram convertidos de volta a LF;
  o CRLF quebrou `scripts/sdk-reference.ts`).
- **Gradação no editor (eu, 22:30):** Configurações do projeto → "Cor do vídeo" (exposição, contraste, saturação,
  temperatura, LUT, força, remover); .cube importado/arrastado no editor e no servidor (`assetTypeOf`), aplicado ao
  vídeo inteiro se não houver LUT; e2e `grade.spec.ts`. Corrigido: guia dizia `motionlabs import` (o comando é
  `motionlabs assets`, QA P2-29); "Demos de recursos" inclui examples/projects/*-demo (P3-59).
- **07/10 madrugada (eu):** motion blur acumulado em Float32 (sem anéis em sombra/glow suaves; regress rebaselined
  só nos projetos com motionBlur); `textAnim` com clip não vaza mais 1–2 px de glifo antes da unidade começar
  (rebaselined 25 frames de texto); P3-61 (edição sem efeito não vira passo de desfazer na gradação) e P3-62 (status do
  2º LUT importado). Checagem: tsc ok, vitest 856/856, e2e grade/compositing/textv2/studio 6/6, regress 0 dif. exceto
  `components-demo` (push aprovado do dev2 — ele grava a baseline).
- **dev2 entregou:** pacing ponderado por área (calibrado nas pausas do avaliador da onda 4, sem falso positivo nas
  outras), ducking pela região ativa, `audio-keyframes`, varredura de duração das receitas de cena (`helpers.pushGroup`).
- **dev3 entregou:** `*zoom-through-screen` (mergulho na tela, phone-frame/phone-hand), `testimonial-rich` (9:16
  grande e 16:9 em 2 colunas, recusas legíveis), correções QA (labelSize limitado, countdown validado). Em curso:
  "escala Reels" no 9:16 + 9 receitas com texto < 58 px (review-card-proof primeiro).
- **Fila:** dev2 → pacing por área (tsc quebrado em lint.ts enquanto ele termina) + P3-58 (keys de volume fora do
  clipe); dev3 → screenDive + labelSize sem efeito + countdown "99:99:99:99"/"abc" (P3-60) + placeholder do phone-hand;
  QA → reteste da UI de gradação. Registrado: fileira de criação cortada a 390 px sem indicação de rolagem (P3, editor).
- **Aguardando o Mau:** aprovar estilos prontos + crítico automático; pacotes para fonte variável e whisper.

## Estado 07/10 — v1 COMPLETA em funcionalidades (decisão do Mau: v1 completa antes de lançar; git + tag v1.0.0 no fim)
- Feito: crítico automático no `review` (`src/node/critic.ts`, calibrado nas 4 ondas: erro médio ~0,25), estilos prontos
  (dev3 núcleo `src/styles`, dev2 CLI/MCP/lint, eu seletor no editor + texto novo na fonte do estilo), fontes variáveis
  (`@fontsource-variable/*`, aprovado; peso intermediário/animado), reenquadramento (`src/model/reframe.ts` +
  editor "Ao trocar o formato"; dev2 CLI `reframe`/MCP `project_reframe`), review com quadros dos cortes.
- Fora da v1 (Mau): transcrição local (whisper).
- Em curso: REVALIDAÇÃO às cegas (saas-v1 e app-v1 refeitos por agentes novos; 2 avaliadores por briefing contra
  Remotion/HyperFrames das ondas 3–4) → depois estabilização (dev2: e2e/vitest completos, auditoria de docs,
  CHANGELOG; QA: varredura de regressão; dev3: instalação limpa + Docker) → git init + tag v1.0.0.

## Próximas fases (ordem aprovada pelo Mau: 0 → 1 → 2 → 3 → 4; depois 5 e 6)

- **Fase 3 — procedural + componentes:** camada `procedural` (draw/generate em sandbox, `ml` rng/noise, teste de
  determinismo `procedural_test`), ~15 procedurais; componentes com parâmetros tipados (precomp + params + slots,
  protectIn/Out) e ~20 componentes. Biblioteca e componentes são **fechados** (diferencial comercial).
- **Fase 4 — biblioteca de motion (~120 receitas com prévia), texto v2 (blur, tracking, fonte variável, seletores),
  grade de batidas;** QA por pixel já existe.
- **Teste comparativo (critério de "superar"):** mesmo agente faz o showreel viral do prompt-motion + 3 lançamentos
  (Miss Coco, SaaS, app) em Motionlabs vs Remotion vs HyperFrames, **em 9:16**.
- **Fase 5 — edição/áudio; Fase 6 — Lottie export, render paralelo, Docker, MCP HTTP.**

## Como retomar (checklist)

1. `ListAgents` → ver dev2/dev3 (ocupados? ociosos?). Ociosos → revisar o que entregaram e mandar a próxima tarefa.
2. Ler o fim de `docs/PLANO-V2.md` (registro) e este arquivo.
3. Seguir a minha tarefa em andamento (ver "Estado").
4. Ao fechar etapa: rodar a checagem completa, atualizar este arquivo e o registro do plano.
