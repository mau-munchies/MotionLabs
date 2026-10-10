# Handoff — Motionlabs

> **Quem continuar (Claude ou Astra): comece por `docs/HANDOFF-V1.2.md`, seção "▶ RETOMADA"** (estado em 10/10/2026, v1.1.0 lançada, o que é a v1.2 e como continuar).
> Abaixo, o histórico.

## Retomada Astra — 10/10/2026: etapa 3 em validação

- Implementação inicial: cabeçalho de 48 px, menu do projeto, barra de ferramentas no palco, cartões e captura PNG pelo render de exportação.
- Captura usa projeto em memória e quadro atual, com resolução integral; arquivo em exports do diretório de trabalho.
- Typecheck e 1335/1335 unitários aprovados. QA visual claro/escuro revisada; cabeçalho cabe de 360 a 1440 px.
- Captura comparada pixel a pixel com render/export: igualdade integral, mídia importada e alterações não salvas preservadas.
- Testes novos: cabeçalho/foco, atalhos T/R/E, PNG e troca rápida de tema. Corrigida corrida de cliques no tema.
- Bateria completa de 95 e2e em andamento: exports/studio-phase3-e2e.log. Faltam encerramento e regressão 505.
- Conta consultada: 99% semanal, 71% janela curta; uso ainda permitido. Fechar etapa 3 e retomar Inspector (4) quando houver capacidade.
- QA em 5196 com HMR desativado registrou aviso Vite WebSocket; repetir capturas em 5194 (HMR normal) antes de fechar. Logs/capturas em exports/studio-phase3*.
- Não considerar esta etapa validada ainda. Etapas 4/5 e correções rumo à nota 9 continuam pendentes.

## Retomada Astra — 10/10/2026: Studio fase 1, etapa 2

- Entrada atual: `docs/HANDOFF-V1.2.md`; checkpoint herdado `12f5a82`, branch local `v1.1`.
- Implementados componentes em `src/editor/ui/`, portal `#overlay-root`, diálogos Promise, toasts e galeria
  **só em desenvolvimento** `/?ui=kit`. `ui.tsx` reexporta as primitivas para os painéis existentes.
- Diálogos de salvar/abrir/novo/componente migrados; descarte oferece Salvar e continuar, Cancelar e Descartar.
  Falha ao salvar mantém o projeto e oferece nova tentativa. Avisos de dependências selecionam as camadas conectadas.
- Ícones SVG substituem os glifos dos controles. Campos numéricos validam entrada, aceitam vírgula, arrasto com
  Shift/Alt e Escape sem confirmar; valor animado usa a cor de keyframe.
- QA focada: galeria 6/6 e fluxos reais 4/4; encontrados e corrigidos foco inicial de popover, foco após clique fora,
  texto numérico concatenado ao recuperar foco e inicialização precoce do helper de testes. Cobertura adicional
  de dependências/exclusão e modais sobrepostos entrou para a bateria completa.
- **Etapa 2 VALIDADA:** typecheck limpo, 1335/1335 unitários, 91/91 e2e e regressão 505/0/0.
  Logs `exports/studio-phase2-*.log`; códigos de saída em `studio-phase2-final-status.json`.
  Capturas before/after e kit em `exports/studio-phase2/` (claro/escuro, 1440/1100 px), sem erros e
  revisadas visualmente. Capturas da galeria repetidas com animações desativadas para registrar o estado final.
  O cabeçalho antigo ainda transborda em 1100 px; a etapa 3 substitui esse layout.
- Sem mudanças no motor/schema, pacotes, baseline, commit ou push. O merge de `release/v1.1.0` permanece pendente.
- A automação `retomar-motionlabs` foi atualizada para ler o handoff v1.2; não deve voltar às tarefas antigas de
  câmera/lag/clones. Próximo após validar esta etapa: cabeçalho/barra do palco (etapa 3); depois Inspector e marca.
  As correções rumo à nota 9 continuam na fila do handoff v1.2; fases 2–6 do Studio dependem da decisão do Mau.

## v1.1.0 LANÇADA localmente (10/10, ~00h) — decisão do Mau
Release `75f830e` (branch `release/v1.1.0`, criado no worktree D:\Motionlabs-v11c a partir do 385a81b) + tag anotada
`v1.1.0`. Rodada cega 3: Motionlabs 7,55 · Remotion 7,40 · HyperFrames 7,38 (results-v11c/AVALIACAO.md). Push NÃO
feito — esperando o ok do Mau (`main` no GitHub está em a7e6156 = 1.0.0; avança por fast-forward). Pendente: mesclar
`release/v1.1.0` de volta no branch `v1.1` quando o trabalho em curso (→ 1.1.1) virar commit (conflito esperado só no
CHANGELOG: o que veio depois do 385a81b vira a seção 1.1.1). Studio fase 1 (e2) liberado.

## Time (09/10, ~22h) — as sessões foram RENOMEADAS; f1, c1 e de saíram
Gerente: motionlabs-64 (era cf). a0 = guia/exemplo/CHANGELOG (era 5f) · 33 = lint/review, dono único do lint.ts (era 44)
· b1 = áudio (era 12) · 73 (nova) = receitas/componentes (circleOpen íris, countdown correndo, notificação opaca, polegar,
"+0", keepAlive, coversOnTop) · e2 (nova) = model 3D / celular com tela viva (phone-3d-hero) · 7e (nova) = QA
(exports/qa-v11-release.md). Trabalho do time antigo ficou no disco sem commit; cada dono parte do `git diff` da área.
`HyperFrames-x86_64.AppImage` (267 MB) na raiz não é do time — não comitar.

## Studio novo (pedido do Mau, 09/10 noite) — ver docs/PLANO-STUDIO.md
Interface do HyperFrames Studio com a marca Motionlabs. Decidido: fechar a v1.1 ANTES; depois só a fase 1 (cara e marca).
HyperFrames instalado como plugin (v0.8.143); o registro de plugins do ~/.claude estava corrompido (bytes zero) — backup
em `*.corrupt-20261009`; os 8 plugins antigos (figma, frontend-design…) estão fora do registro até reinstalar.

## Rodada cega 2 (v1.1b) — RESULTADO 09/10 noite
Checkpoint `6c271e5` (verde em tudo) avaliado às cegas: **Motionlabs 7,50** (manhã 7,98) · Remotion 7,48 · HyperFrames 7,20.
saas 8,0/8,0; app 7,0/7,0 por defeitos visíveis de receitas/componentes (circleOpen como disco encolhendo, contagem congelada,
notificação translúcida, polegar sobre valores, "+0", quadro liso no pico da cobertura) e no saas gancho parado / digitação
pela metade. O crítico deu 8,7/8,6 → agora nunca passa de 8,0 (`LINT_CEILING`) e tem `ready`; o guia troca a meta por "0
avisos + sem sinal forte + tabela conferida nos quadros". Detalhes: docs/TESTE-COMPARATIVO.md e
D:\Motionlabs-bench\results-v11b\AVALIACAO.md. Worktree congelado da rodada: D:\Motionlabs-v11b (pode remover com
`git worktree remove`). Correções em curso: f1 (receitas/componentes acima), 44 (hook-static, digitação longa, counter-zero,
frozen-countdown, overlay translúcido), 5f (guia + modelo com transições variadas), c1 (celular 3D com tela viva), 12
(beat-cuts keep, dropAt). Próximo: rodada cega 3 quando essas fecharem.

## Rodada 2 rumo à nota 9 — 09/10/2026 (fim da tarde; gerente: sessão motionlabs-cf)

Meta do Mau: **v1.1 completa** e nota cega **9**. Revalidação v1.1 deu 7,98 (1º nos 4 rankings; docs/TESTE-COMPARATIVO.md).
Commits locais no branch v1.1 até `ab888b6`; **push ainda não autorizado**. Tudo abaixo está SEM commit.

Quem faz o quê (sessões irmãs; cada uma é dona dos arquivos citados):
- **44 — lint/review** (único dono de src/node/lint.ts): html-overflow (no review, pelo navegador), static-ending,
  text-effect-long (scramble), small-product, name-mismatch (info), transition-gap com janelas curtas (quadro vazio
  pós-corte) + falsos positivos (hook-missing com html, reading-time em cards de série, empty-frame com tela cheia).
  Pendências passadas: a transition-gap nova quebra 27 casos do catalog.test (pico da cobertura das receitas de
  transição) e acusa o círculo elogiado do saas em 5,3 s; QA R-2/R-4/R-5 (html 0×0 no lint, overshoot em easing com
  forma, linear-motion em kf contínuo, limiar 0,1 × 0,15 s da íris).
- **f1 — componentes/SDK:** chart.bars rótulo da base, testimonial-rich "R$", countdown-launch sem length,
  applyRecipe/createProject atômicos, `apply finish` no SDK, doc do tempo da screenComp; + QA R-7 (animador à mão).
- **5f — guia:** dividido em núcleo docs/AGENT_GUIDE.md (~40k caracteres) + docs/guide/*.md (14 referências);
  `motionlabs guide [nome|lista]`, MCP `motion_guide { ref }`; teste tests/unit/guide.test.ts. APROVADO.
  Agora: UI do texto vivo no editor (QA R-3) e depois INTEGRATION.md + exemplo "tela de app 3D com câmera".
- **12 — áudio sintetizado** determinístico (4–6 estilos + SFX; SDK/CLI/MCP; src/audio/gen/). Sem pacote npm sem perguntar.
- **c1 — camada `model` (item 4B):** rasterizador CPU, GLB/OBJ+MTL, luzes, integrado ao space3d (src/render/model3d/).
- **de — QA de release:** checklist em exports/qa-v11-release.md (R-1…R-9), bateria "agente novo" A/B.

Feito pelo cf nesta rodada (sem commit):
- Crítico calibrado contra as 4 notas cegas (src/node/critic.ts): regras novas do lint mapeadas (DEFECT_RULES),
  name-mismatch conta mesmo sendo info; **com qualquer sinal forte a estimativa para em 8,4** (8,5+ só sem defeito
  visível citado pelos avaliadores). Ele não vê o que os avaliadores elogiam, então não tenta acertar o número.
  `review --json` agora inclui `critique`.
- Render: camada html grande ou com zoom não sai mais em branco (limite de raster ~8k px / 32 Mpx); `render` deduz
  o formato pela extensão (.mov → ProRes 4444) e avisa quando não bate.
- QA R-1: o `lag` não muda mais o empilhamento 3D (o card sumia atrás do painel). R-6: o obturador abre em 0 no
  começo da camada (amostras antes da cena ficavam sem câmera → cópia nítida) + mais amostras no blur automático
  rápido. R-8/R-10: dist/cli não é mais trocado inteiro (CLI em execução não perde chunks; rename com nova tentativa
  em EPERM no Windows). Regressão: 2 quadros 0 mudaram (camera-demo, cmp-showreel — fantasma do mesmo bug do R-6 na
  v1.0); conferidos à vista e base atualizada só desses 2 projetos (505 quadros).
- f1 entregou os 6 itens (sem commit); o countdown-launch depende de 1 linha no lint.ts (passada ao 44).
- Antes do commit: tests/unit/_pm.test.ts e scripts/qa/_tmp-bars.ts são temporários de alguém — não comitar.

**Atualização 17h45 — primeira leva da rodada 2 ENTREGUE (sem commit):** lint do 44 (6 regras + falsos positivos),
áudio sintetizado do 12 (5 estilos, 7 sfx, CLI `audio`, MCP audio_generate), camada `model` do c1 (SDK `layer.model`
+ `mesh.*`, demo projects/model-demo.motion, ~0,3 s/quadro), f1 (circleOpen, ui-panel-3d com html, R-7, R-12), 5f
(UI de texto vivo, guia com "O que derrubou a nota", CHANGELOG 1.1.0 sem "em andamento", rodada cega 2 preparada em
D:\Motionlabs-bench: LEIA-ME-V11B.md). cf: R-11 (html: emoji apagava o texto — faces pré-carregadas e só as usadas).
Regressão 505/0; tsc limpo. Segunda leva em andamento: 44 texto cortado pelo quadro + tap-off-center; 12 sfx
automáticos nas transições/cliques + cortes na batida; c1 receita "produto 3D herói"; f1 rótulo "antes da Pauta" +
receitas × regras novas; 5f modelo de referência v1.1 (review 0 avisos, crítico ≥ 8,5); de QA lote 4.

Próximos: revisar as entregas (catalog.test volta a passar, regressão 0 diff), commit, nova rodada cega (mesmo
protocolo de D:\Motionlabs-bench, AVALIACAO-V11), alvo 8,5 → 9; depois CHANGELOG 1.1.0, versão e merge/push quando o Mau aprovar.

## Retomada Claude — 09/10/2026 (tarde)

- Revisado o trabalho do Astra (08–09/10): typecheck, 1083 unitários, 75/75 e2e, regressão 505/0/0 conferidos.
  Commit `7485627` no branch **v1.1** (não enviado ao GitHub; `main` intacto). Videoteste/ fora do git.
- **Lint vê o 3D:** `worldRect` usa a projeção do render para camadas em perspectiva (3D ou câmera 3D); `faint`
  passou a amostrar a vida toda da camada (faces que trocam, como card-flip, não somem do lint). Teste em space3d.test.ts.
- **Motion blur 3D otimizado:** `compositeSamples` só aloca/lê a região que o plano ocupa no obturador
  (`shutterRegion` em renderFrame.ts). Orvo nativo: 12 quadros 29,0 s → 17,4 s, imagens idênticas.
- Revisão visual das 7 receitas novas (item 6): word-swap e card-flip-3d bons; ui-panel-3d, prompt-typing,
  cta-bounce e title-sheen pequenos/parados no 9:16; depth-stack com card sobreposto e rótulo "Seu" cortado.
  Correções passadas à sessão `motionlabs-2a`. QA prática das features → `motionlabs-23` (relatório em
  exports/qa-v1.1-pratica.md). Revisão do item 7 (lint da variação) → `motionlabs-6b`.
- Catálogo: 144 receitas (137 da v1.0 + 7 novas).
- Próximo (plano combinado com o Mau): fechar itens 6/7, depois refazer saas/app com agente novo e avaliação às
  cegas (meta ≥ 8,5, menos variação); depois fidelidade do Orvo (cenas 6, 13, 9); CHANGELOG/1.1.0; 4B fica p/ 1.2.

> **Para quem continuar (Claude ou GPT Astra no Codex):** leia esta seção, depois `docs/PLANO-V1.1.md` e `AGENTS.md`.
> O motor: `project.json` → MP4 determinístico. Mapa em `AGENTS.md`. O Mau (dono) fala pt-BR; respostas curtas e honestas.

## Orvo nativo — retomada 09/10/2026, 07h24

- Limite renovado; revisão automática voltou a funcionar. Benchmark anterior concluído, inclusive Orvo light (5,6).
- Variante independente projects/orvo-clone-native.motion; gerador projects/orvo-clone/build-native.ts.
  Todos os 15 vídeos de tela substituídos: 27 camadas HTML (incluindo estados), zero video/zero assets de vídeo.
  Há uma comp do toggle para manter o bloom depois da projeção, como no original. Originais preservados.
- Markup real, sem scripts/imagens de quadros; estilos numéricos viram vars e mudanças de DOM viram estados na
  timeline. A digitação revela spans de caracteres; jogos/cursor têm posições animadas. Poses são keyframes 3D.
  Conteúdo pode ser editado no HTML e timing/keyframes no editor; gerador usa helpers legados só no build.
- CSS/motor têm z opostos: conversão inverte rotationX/Y. Perspectiva 1600; padding 150 preserva halos. Figtree 700 importada.
- QA visual: folhas orvo-native-first/more/interactive/toggle.png, comparadas com orvo-legacy-*.png em
  exports/revalidation-20261009/. Não são pixels idênticos: diferenças de rasterização e discretização em 30 fps.
- Etapa parcial (9 telas) aprovada: render completo 364,3 s; régua 5,6/10; 14 tempos em 3 páginas/ordem inversa
  sem diferenças. Arquivos orvo-native.mp4/.md/.json; native-partial-determinism.json; snapshot/hash parcial preservados.
- Etapa COMPLETA em validação: render/benchmark/determinismo rodam sequencialmente em uma execução.
  Logs: orvo-native-complete-render.log, orvo-native-complete-bench.log, native-determinism.log.
  Destinos: orvo-native-complete.mp4/.md/.json e native-determinism.json (32 tempos × 3 páginas).
  Auditoria de estrutura/hash: native-structure.json. Não alterar o JSON enquanto o render estiver em andamento.
- Nenhuma mudança no motor/schema. Próximo: fechar QA completo e atualizar docs/REVALIDACAO-V1.1.md e PLANO.
  Depois melhorar enquadramento/movimento do clone frente ao original (nota ainda baixa) e revalidar saas/app às cegas.

## Revalidação dos clones — 09/10/2026, retomada 03h21

- Renderização NOVA dos projetos existentes com o motor atual, sem alterar seus fontes. Saídas em
  exports/revalidation-20261009/; cada clone tem MP4, *-render.log, *-bench.log, relatório .md/.json, curvas e folha.
  inputs.json registra hashes dos projetos e parâmetros: motion, 640 px, até 30 fps, cortes auto, limiar 0.18.
- Revalidação concluída: G1 8,9; Dexatel 8,9; Orvo 5,6; Orvo light 5,6. Mesmas notas arredondadas anteriores.
  Relatório consolidado em docs/REVALIDACAO-V1.1.md; logs/MP4s/relatórios detalhados em exports/revalidation-20261009/.
  Limite de uso interrompeu a leitura dos resultados; retomado às 07h24. Não repetir estes renders sem mudanças.
- Estes resultados medem compatibilidade/fidelidade dos clones EXISTENTES. Não são novas notas de qualidade
  de vídeos refeitos com as features v1.1 e não substituem avaliação às cegas de saas/app.
- Auditoria Orvo: 15 camadas video (telas pré-renderizadas), 101 text, zero html no clone atual; a variante
  orvo-clone-light.motion também mantém as 15 telas em vídeo. Portanto, critério 4A+5 ainda não cumprido.
  Fontes editáveis da UI estão em projects/orvo-clone/ui/ui.html (SHOTS, funções puras de t); render.mjs é o
  pipeline legado WebM. Migrar para layer.html + vars/keyframes/planos 3D em nova variante, preservando os originais.
- Sem mudança de código do motor/schema nesta rodada. Checks aprovados do checkpoint de lag continuam válidos.

## Retomada automática e lag — 09/10/2026

- Mau autorizou continuar enquanto dorme. Heartbeat ativo neste chat: `retomar-motionlabs`, a cada hora.
  Respeitar os limites da conta; continuar quando houver capacidade e manter checkpoint. Sem commit/push/rebaseline.
- Repositório correto: D:\Motionlabs. O cwd D:\motion-lab-local é outro projeto.
- Câmera concluída: typecheck, 1077 unitários, 73/73 e2e, regressão 505/0/0.
  Logs persistentes: exports/qa-camera3d-full-e2e.log e exports/qa-camera3d-regress.log.
- Implementado `layer.lag` opcional >= 0 em segundos. `src/model/parenting.ts` define a amostragem da pose completa
  do pai no tempo atrasado. Cada ligação soma seu atraso; animação própria, visibilidade, opacidade e câmera ficam
  no tempo atual. Keyframes antes do início mantêm o primeiro valor; expressões mantêm semântica temporal normal.
- Integrado a geometry (2D), space3d (3D e profundidade), planos de edição/motionPath/cursor, SDK e painel de
  hierarquia (campo Atraso), lint de intervalos herdados. Lottie avisa que não exporta lag. Guia/schema/SDK atualizados.
- QA lag: typecheck limpo; 1082 unitários na suíte completa + teste adicional de Lottie/sem pai aprovado
  (6/6 no arquivo parent-lag). 2/2 e2e focados: pixels contra pose manual 2D/3D, seek determinístico,
  arraste com undo e save/reopen. Screenshot exports/qa-parent-lag.png.
- **Validação final concluída:** typecheck e git diff --check limpos; 1082 unitários na suíte completa e
  6/6 focados após adicionar o caso Lottie/sem pai (1083 casos distintos aprovados); 75/75 e2e;
  regressão 505 quadros, 0 diferentes, 0 ausentes. Baseline preservada. Logs exports/qa-parent-lag-*.log.
  Rótulo ajustado para Atraso, captura reinspecionada e 2/2 e2e focados repetidos após o ajuste.
- Studio iniciado na porta 5173 (PID 5476 nesta rodada), HTTP /api/config confirmado com projetos em D:\Motionlabs\projects.
  MCP stdio de outros clientes precisa de reconexão para carregar o schema novo; conexões preservadas.
- Próximos: revalidações dos briefings e clones. Protocolos em docs/PLANO-V1.1.md e docs/TESTE-COMPARATIVO.md.
  Bancada histórica D:\Motionlabs-bench (fora dos roots graváveis; leitura disponível). Fontes de clones em
  projects/g1-vinheta.motion, dexatel-teste2.motion, orvo-clone.motion e orvo-clone-light.motion;
  vídeos originais em Videoteste/ (nunca adicionar ao Git). Avaliação às cegas ainda não repetida.

## Câmera 3D — continuação de 08/10/2026

- **Validação concluída em 09/10:** 1077 unitários, 73/73 e2e, 505 quadros/0 diferenças/0 ausentes. Logs em exports/qa-camera3d-*.log.

- Implementado modo explícito `camera.props.mode: '3d'`: órbita X/Y, dolly e FOV horizontal; x/y/z é o alvo.
  Câmera 2D continua padrão. Schema acrescenta defaults mode=2d, fov=40, orbitX/Y=0, dolly=0.
- `cameraProjection/projectPose/usesPerspective` em space3d compartilham a transformação com render, profundidade,
  seleção e gestos. Planos sem transformações 3D entram na perspectiva quando a câmera está em 3D; HUD p=0 não.
  Caneta criando nova camada também converte o primeiro ponto pelo plano no tempo atual.
- SDK aceita mode/fov/orbitX/orbitY/dolly e aliases de keyframes; painel e timeline expõem os campos animáveis.
  Lottie avisa da limitação; lint geométrico continua 2D (validar enquadramento com stills/pixels).
- QA: `tests/unit/camera3d.test.ts` e `tests/e2e/camera3d.spec.ts`: matemática, compatibilidade, HUD, blur,
  seleção/arraste, controles/keyframes, save/reopen e caneta. Captura: `exports/qa-camera3d.png`.
- Schema e referência SDK regenerados; validação final em andamento (ver checkpoint acima).
- Próximos: lag no parenting e revalidações dos briefings/clones; modelos GLB/OBJ depois. Sem commit/push.

## Cursor em perspectiva — continuação de 08/10/2026

- Cursor 3D integrado ao renderer e ao editor. `pose4` usa a posição da trajetória e o aperto do clique; `rasterPose4`
  deixa o aperto para o raster local, evitando aplicá-lo duas vezes. O raster limpa os pontos do cursor para não
  deslocar novamente seu desenho dentro do buffer. A margem local inclui a onda completa de clique.
- Preview: pontos/linha da trajetória passam pelo plano do pai na profundidade atual; arraste de pontos e da
  trajetória inteira converte o mouse por esse plano. Corrigido também o arraste 2D sob pais/câmera. Um undo por gesto.
- QA: `tests/e2e/space3d-cursor.spec.ts` mede posição nos pixels, press único, onda sem corte, blur automático/opt-out,
  determinismo em seeks e edição sob pais/câmera em 2D/3D. Dois unitários comparam a transformação ao cursor 2D e
  cobrem fallback para x/y animados. Captura local: `exports/qa-space3d-cursor.png`.
- **Validação final:** typecheck e git diff --check limpos; 1072/1072 unitários; regressão 505 quadros, 0 diferentes
  e 0 ausentes. E2E: 68/69 na suíte completa; SVG excedeu o timeout durante uma pausa/demora anormal da execução
  (16 min). Reexecutado isoladamente, sem alteração de código/timeout: passou em 8,2 s. Todos os 69 casos aprovados
  ao considerar essa reexecução. Captura do cursor inspecionada; baseline preservada.
- Próxima etapa: câmera 3D completa (órbita/dolly/fov); depois lag no parenting e revalidações dos briefings/clones.
  Sem mudança de schema, commit ou push. Não regravar baseline para esconder diferenças.

## Caneta, vértices e trajetórias em perspectiva — continuação de 08/10/2026

- Caneta e edição de vértices/tangentes agora convertem entre coordenadas locais e perspectiva. Grupos vetoriais
  aninhados usam os valores animados do quadro atual, com pais e câmera. Planos atrás do olho/de perfil não aceitam
  geometria inválida; contornos são interrompidos em pontos não projetáveis.
- Pontos e alças de `motionPath` usam o plano do pai na profundidade atual da camada. O mapa fica fixo durante o
  gesto. Corrigido encurtamento cumulativo da alça oposta por arredondamento: seu comprimento é capturado no início.
- Arquivos: `src/editor/planeInteraction.ts`, `usePathTools.tsx`, `Preview.tsx`.
  QA em `tests/e2e/space3d-paths.spec.ts`; captura local `exports/qa-space3d-paths.png` inspecionada.
- **Validação final:** typecheck limpo; 1070/1070 unitários; 65/65 e2e; regressão com 505 quadros, 0 diferentes
  e 0 ausentes. Baseline preservada; git diff --check limpo.
- Próximos: integrar a camada `cursor` e seus controles de pontos ao 3D (o renderer tem tratamento próprio de posição
  e aperto), câmera 3D completa, lag e revalidações dos briefings/clones. A v1.1 inteira não está concluída.
  Sem alteração de schema ou renderer nesta rodada; nenhum commit/push. Preservar baseline e arquivos anteriores.

## Seleção em perspectiva — continuação de 08/10/2026

- **Validação final:** typecheck limpo; 1070/1070 unitários; 61/61 e2e completos; regressão 505 quadros, 0 diferentes
  e 0 ausentes. Baseline preservada. Captura da seleção em perspectiva inspecionada visualmente.

- Seleção, alças, clique/duplo clique, arraste, escala e rotação da camada agora usam a projeção 3D com pais e câmera.
  Clique respeita profundidade e rejeita planos de perfil/atrás do olho; gesto continua sendo um passo de undo.
- Matemática: `planeMap` em `src/render/space3d.ts` faz projeção/inversa exata; `src/editor/planeInteraction.ts`
  aplica caixas e captura os planos de translação/escala/rotação no início do gesto. `depthOrder` foi movida, sem mudar
  a regra, do renderer para space3d e compartilhada com o editor.
- QA: `tests/e2e/space3d-selection.spec.ts` cobre seleção por profundidade, limites projetados, arraste sob pai/câmera,
  escala/rotação e undo. Captura local: `exports/qa-space3d-selection.png`.
- Limite restante do preview: caneta/vértices vetoriais e pontos/alças de trajetórias ainda usam geometria 2D.
  Próxima integração do preview deve aplicar a projeção também a esses controles; câmera 3D completa e lag permanecem
  pendentes, seguidos das revalidações de saas/app/clones. Nenhum commit/push nesta rodada.

## Continuação Codex — 08/10/2026

- **Validação desta entrega:** typecheck limpo; unitários 1067/1067; e2e completos 58/58; regressão 505 quadros,
  0 diferentes e 0 ausentes. Baseline preservada. QA visual do editor: `exports/qa-space3d-editor.png` (local/ignorado).

- Retomada em `D:/Motionlabs` (`D:/motion-lab-local` é outro projeto). Todas as alterações anteriores preservadas;
  nenhum commit/push. As sessões dev2/dev3/QA citadas no histórico são do Claude, não agentes ativos nesta sessão.
- O código recebido estava além da tabela antiga: camada HTML e as quatro regras de variação do lint já implementadas.
- Integração corrigida: JSDoc de `layer.null` recolocado; exemplo executável de `layer.html` incluído; SDK.md regenerado.
- Editor: seção Plano 3D (rotationX, rotationY, z), keyframes e nomes na timeline; perspectiva com reset automático e
  autoMotionBlur nas configurações. Corrigido `setPath`: a primeira edição de transformações 3D opcionais era ignorada.
- Render: motion blur dos planos depois da projeção, em Float32 com alfa pré-multiplicado, incluindo pais e câmera 2D;
  automático por deslocamento das bordas projetadas; false por camada prevalece. HTML aguarda todos os rasters amostrados.
  Blend add em planos passa pela soma em luz linear. Código novo: `src/render/motionBlur.ts`.
- Testes novos: `space3d-editor.spec.ts` (edição, undo, keyframes, save/reopen), `space3d-blur.spec.ts` (média dos
  quadros projetados, determinismo, movimento do pai, auto/opt-out, HTML, câmera e add). Unitário cobre edição opcional.
- Próximos passos (atualizados na seção acima): câmera 3D com órbita/dolly/fov e lag no parenting continuam pendentes do plano. Só depois, revalidação dos clones e saas/app.
  GLB/OBJ é a etapa 4B posterior. Não considerar o plano v1.1 inteiro concluído.
- Custo: blur 3D faz uma rasterização/projeção por amostra e usa buffers do tamanho do quadro; otimização futura deve
  manter os testes de pixels. Não atualizar a baseline para esconder diferenças.

## Onde estamos (07/10/2026, noite)
- v1.0.0 publicada (tag `v1.0.0`, repo privado mau-munchies/MotionLabs). **Não commitar/pushar sem o Mau pedir.**
- Mudanças locais ainda sem commit: alça para redimensionar a timeline na vertical (`src/editor/Timeline.tsx`,
  `src/editor/styles.css`, `tests/e2e/timeline-resize.spec.ts` — verde) e este handoff + `docs/PLANO-V1.1.md`.
- `Videoteste/` (vídeos de terceiros dos testes de clonagem) está fora do git por estar não rastreado — **nunca adicionar**.
  Projetos de teste/clientes ficam em `projects/` (git-ignored): g1-vinheta, dexatel-teste2, orvo-clone, cursed-*, grail-ad.
- **Etapa 1 do plano v1.1 em andamento** (ver tabela abaixo).

## Etapa 1+ — quem faz o quê (atualizado 07/10 noite)
| Item | Dono | Estado |
|---|---|---|
| 0 régua `scripts/bench-clone.ts` | QA | **pronto** — base: g1 8,9 · Dexatel 8,9 · Orvo 5,6 (modo motion). Uso: `node bin/motionlabs.mjs run scripts/bench-clone.ts <orig.mp4> <clone.mp4> --out rel.md [--mode full] [--cuts auto|t1,t2]` |
| 1 fluidez | PrincipalDev | **pronto** — easings `back`/`elastic`/`bounce`; keyframe `continuous`; mola com velocidade herdada; `settings.autoMotionBlur`; testes `fluidity.test.ts` |
| 2 luz/VFX | dev3 | **pronto** — `fx.bloom`, `fx.edgeGlow`, `fx.sheen`, blend `add` em luz linear (`src/render/fxLight.ts`), presets, demo `projects/fx-light-demo.motion` (na regressão) |
| 3 texto vivo | dev2 | **pronto** — `props.spans`, animadores `typing`/`scramble`/`swap`, `box: 'ink'`, `anchor` no SDK; e2e `textlive.spec.ts` |
| 4A planos 3D | PrincipalDev | **pronto (núcleo)** — `rotationX`/`rotationY`/`z` em qualquer camada/null + `settings.perspective`; `src/render/space3d.ts` (homografia exata por pixel na CPU, determinística); ordem por profundidade por grupo 3D; demo `projects/space3d-demo.motion`; testes `space3d.test.ts`. Falta: motion blur em camadas 3D, campos no painel do editor |
| 7 lint da variação do agente | dev2 | em andamento (hook-missing, number-mismatch, cursor-on-phone, final-frame-fade; corrigindo saída de logo-sting/cta nos modelos) |
| 6 receitas com as features novas | dev3 | passado |
| QA exploratória das novidades + régua no clone de luz | QA | passado |
| 5 camada de interface (HTML/CSS) | PrincipalDev | próximo |
| 4B modelos 3D (GLB/OBJ) | — | depois |

Estado dos testes no fim desta atualização: typecheck limpo · vitest 1016/1016 · regress 505 quadros / 0 diferentes.
`motionlabs run` agora repassa ao script tudo o que vem depois do caminho dele.

## Como trabalhar (vale também para o Astra)
- Antes de dar algo por pronto: `npm run typecheck`, `npm test`, e2e da área (`npx playwright test tests/e2e/<arquivo>`),
  `node bin/motionlabs.mjs run scripts/regress.ts check` (**0 diferentes**; `save` só se a mudança visual for intencional
  e aprovada). Schema mudou → `npm run schema`.
- Nova capacidade para agentes entra em 3 lugares: SDK (`src/sdk`), MCP/CLI se fizer sentido, e a referência do tema em
  `docs/guide/` (o núcleo `docs/AGENT_GUIDE.md` fica ≤ 15 mil tokens; só fluxo e regras de qualidade).
- Regra central: a saída de `renderFrame` depende só de (projeto, tempo) — nada de `Date.now()`, random sem semente,
  estado acumulado.
- No Windows: escreva arquivos com LF (`.gitattributes` já força); PowerShell 5.1 corrompe UTF-8 em edição em massa.
- Time (sessões Claude locais): dev2, dev3, QA — só existem enquanto houver créditos Claude. No Astra, faça os itens
  você mesmo, um de cada vez, na ordem da tabela, rodando os testes acima a cada um.

---

# (anterior) Handoff — Motionlabs v2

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

## v1.0.0 PUBLICADA (07/10, ~03:10)
- Repositório privado **github.com/mau-munchies/MotionLabs**, branch `main` @ a7e6156, tag `v1.0.0`.
- Bateria final na árvore congelada: tsc limpo, vitest 975/975, e2e 50/50, regress 466/0, schema em dia; QA: fumaça
  no editor + modelos somente leitura verdes. CHANGELOG.md com "Conhecidos".
- Regras: material de cliente (Miss Coco, Venna) nunca entra no repo (`projects/*` ignorado, exceto os 13 projetos da
  regressão); **nenhum commit/push sem o Mau pedir**. LF forçado por `.gitattributes`.
- Revalidação às cegas (07/10): Motionlabs 7,55 de média (saas 8,35 em 1º nos dois avaliadores; app 6,75), Remotion
  7,2, HyperFrames 7,2 — ver docs/TESTE-COMPARATIVO.md.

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
