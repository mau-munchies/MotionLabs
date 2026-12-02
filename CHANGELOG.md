# Changelog

## 1.4.0 — 2026-12-03

A 1.4 faz do agente um colega de edição, mede a revisão, acelera o render e leva o motor para dentro do Claude Code:
- **Agente colega:** gravar junto com a pessoa no mesmo projeto, com versão, recusas explicadas, histórico com autor e desfazer por rodada.
- **Revisão medida:** `video_check`, `layer_measure`, memória do lint, `motion-spec.json` e crítico em P0/P1/P2: o review confere números, não só opina.
- **Render:** meta do render, falhas explicadas, reaproveitamento de quadros, rascunho e render assíncrono.
- **Diretor e conversa:** STORYLINES/SPEC/GAPS verificáveis (`motionlabs direction`) e pedidos com estado e `ask_user` para o agente conversar com a pessoa no Studio.
- **Plugin do Claude Code:** pacote com MCP, skill e agentes diretor, montador e crítico, `doctor` e teste de fumaça numa cópia limpa.

**O agente como colega de edição.** Plano 1 da 1.4: agente e pessoa gravando no mesmo projeto sem pisar um no outro.

### Gravar junto com a pessoa
- **Versão do projeto:** `project_read` devolve `versão: <12 hex>`; `project_write`, `motion_apply` e `timeline_edit` aceitam
  `baseVersion` (CLI `--base-version` em `apply` e `edit`; SDK `writeProject(…, { baseVersion })`). Se a pessoa gravou
  depois, nada é gravado e a recusa diz **o que mudou, camada por camada**. `motionlabs info`/`validate` mostram a versão.
- **Recusas com motivo e dica:** `Recusado (<tipo>): motivo` + `→ o que fazer`, com `structuredContent`
  `{ ok: false, kind, reason, hint }` (`invalid`, `conflict`, `not_found`, `no_change`, `unknown_name`, `missing_tool`).
- **Histórico com autor e mudanças;** `project_history` ganha `rounds` (gravações seguidas do mesmo autor, com o que mudou)
  e `undo_round` (desfaz a rodada; recusa se alguém gravou depois, `force` para insistir).
- **Envelope das respostas:** toda gravação que mudou algo termina com `Desfazer: project_history …`; a 2ª falha idêntica seguida
  avisa para mudar de abordagem; pedidos novos da pessoa no Studio aparecem como `Há N pedido(s) novo(s)…`.
- **"Você quis dizer":** nomes errados de receitas, estilos, camadas e regras de lint sugerem o mais parecido.
- **`timeline_query`** (MCP) · `motionlabs timeline` (CLI) · `timelineQuery` (SDK): o que está na tela num instante ou janela,
  com tempo do filme e da cena separados.
- Guia (`studio-agente`, `projeto`) e agente montador atualizados; as instruções do MCP pedem `baseVersion` em toda gravação.
- Teste da CLI (`--base-version` velha) não depende mais do aviso "recompilando a CLI".

### Revisão final da 1.4
- **Um só critério de "export em dia":** `isExportCurrent` (impressão digital do render; só sem meta vale a data do arquivo) é usado por
  `render_video`, `project_review` e `video_check`; regravar o `project.json` com o mesmo conteúdo não manda mais re-renderizar.
- **`film-silent` é `info`** (overlay, GIF e PNG não levam trilha): não tira mais o `ready` do crítico nem reprova o `lint` do review.
- **Plugin:** a skill e o montador perguntam à pessoa na conversa (o plugin não tem Studio, então `ask_user` não chega a ninguém);
  a marca do build fica no `.gitignore` do pacote e o build avisa quando o `.git` do pacote já tem commits.
- **MCP por HTTP:** o estado do envelope (2ª falha idêntica, pedidos já anunciados) e a linha do `video_check` (no ticket do job)
  sobrevivem ao servidor-por-requisição.
- Dica de ffmpeg do `encoder_missing` por sistema; o aviso de direção no review aponta `project_review`.

### Plugin do Claude Code
- **Pacote do plugin** (`npm run plugin:build -- --out <pasta>`): marketplace + plugin com o MCP, a skill `motionlabs-video` e os
  agentes diretor, montador e crítico, sem código-fonte (CLI, página de render e runner de procedurais já compilados; o
  `npm ci` do Claude Code só traz o playwright). `npm run plugin:smoke` confere o pacote numa cópia limpa (npm ci a frio,
  MCP, render de 2 s, sem ffmpeg, sem dependências) e `claude plugin validate --strict` passa sem avisos.
- **`doctor`** (CLI `motionlabs doctor [--json]` e MCP `doctor`, só leitura): confere Node ≥ 20.11, ffmpeg/ffprobe e um
  navegador e mostra o comando de instalação do sistema (winget, brew ou apt); nunca instala nada. As recusas de ffmpeg e de
  navegador passam a trazer o mesmo comando e apontar o `doctor`. O guia manda rodá-lo antes do primeiro render da sessão.
- Pacote aberto de uma pasta de marketplace local (sem `npm ci`): o lançador explica "faltam as dependências do plugin: rode
  `npm ci --ignore-scripts` em <pasta>" em vez do erro obscuro do playwright, e o `doctor` reporta o item `dependencies`.
- A instalação pelo GitHub (clone + `npm ci` do Claude Code) ainda não foi testada de ponta a ponta: exige criar o repositório.

### Conversa com a pessoa no Studio (F)
- **Pedidos com estado e conversa:** `pendente → em_andamento → feito | recusado`. `editor_requests` ganha `reply` (diz o que vai
  fazer ou pergunta) e `decline` (recusa com **motivo obrigatório**); na CLI, `motionlabs requests --reply … --note` e
  `--decline … --reason`. A lista traz à parte os pedidos abertos de antes, para contexto. A pessoa responde no Studio e o pedido
  reabre. O texto dela chega prefixado com `> ` e emoldurado como dado, nunca instrução.
- **`ask_user` (MCP) e `motionlabs questions` (CLI):** o agente pergunta por um cartão no Studio (até 4 perguntas, 2–4 opções de até 90
  caracteres, a recomendada marcada, `about` com tempo, trecho ou camada). Espera padrão de 45 s; sem resposta o cartão segue aberto e a
  resposta diz como retomar com `card`; dispensado ou expirado = caminho seguro, dito na resposta, sem perguntar de novo.
  SDK: `askUser`, `waitForAnswer`, `readQuestions`, `answerQuestion`, `dismissQuestion`; `replyRequests`, `declineRequests`.
- **Studio:** cartão de pergunta (opções, resposta digitada, "Ver o trecho", dispensar), selo no botão Pedidos, aviso quando o
  agente pergunta, e cada pedido mostra o estado, a conversa, o motivo da recusa e um campo para responder ao agente.
- Guia `studio-agente` (pedidos, `ask_user`, correções no meio da rodada) e instruções do MCP atualizadas; o montador trata
  `Há N pedido(s) novo(s)` parando no ponto seguro, respondendo com `reply`/`decline` e marcando `done` só depois de conferir.

### Diretor verificável (D)
- **STORYLINES.md** (3 histórias, uma ousada, `Escolhida: N — motivo`), **SPEC.md** (todo adjetivo vira número; ritmo: algo muda a
  cada 1–2 s; `BANNED`) e **GAPS.md** na entrega (o que faltou, stand-ins, o que não foi conferido). Referência `direcao`.
- **`motionlabs direction <pasta> [--delivery]`** confere os três arquivos (código 1 com pontos); o `project_review` ganha no fim
  a linha `Direção: …` quando a pasta tem STORYLINES/SPEC.
- **BANNED viva:** o crítico escreve "Para a BANNED" na `CRITICA.md`; o montador copia para o SPEC e confere nos quadros a cada rodada.
- Agentes diretor, montador e crítico (e as cópias do plugin) atualizados. Lista de nomes proibidos por hash em `src/node/forbiddenWords.ts`.

### Revisão medida (C)
- **Memória do lint por ferramenta** (`<projeto>/.motionlabs/lint-last.json` e `review-last.json`): `project_lint`/`project_review` dizem
  quantos problemas são novos, inalterados ou `RESOLVED <regra>: N [alvos]` e quanto a **última rodada** do agente acrescentou;
  `group: true` / `--group` agrupa o relatório por regra. SDK: `lintWithMemory`, `lintScope`, `formatLintDelta`, `formatLintGrouped`.
- **Regras novas do lint:** `film-silent`, `dead-zone`, `tween-pace`, `offscreen-most`, `stagger-irregular` (info; os limiares nascem como
  info até medir falsos positivos), `camera` (warn: mais de 2 movimentos, easing de mola, duas câmeras) e `uniform-frame` (só no review).
- **`motion-spec.json`** (opcional, na pasta do projeto): `appearsBy`, `before`, `staysInFrame`, `keepsMoving` conferidos pela regra `motion-spec`
  (warn por item que falha; "em cena" = opacidade > 0,5 e ≥ 50 % da caixa no quadro). SDK `checkMotionSpec`/`parseMotionSpec`. O schema do
  projeto não muda.
- **`video_check`** (MCP) · `motionlabs check` (CLI) · `checkVideo` (SDK): confere todos os quadros do MP4 só com ffmpeg — `vazio`, `congelado`,
  `nada-novo`, `salto`, `jitter`, `flicker`, `av-offset`, `loudness`, `cortes` — com veredito `ok | note | fix`. `render_video`/`render` já o rodam
  e mostram só o veredito e até 3 `fix` (`check: false` / `--no-check` pulam). Com o projeto conhecido, a **zona de transição** (±0,6 s do início de
  cada cena; `vazio` só até 1,2 s) rebaixa jitter/salto/vazio a nota e as pausas (`congelado`, `nada-novo`) viram nota.
- **`layer_measure`** (MCP) · `motionlabs measure` (CLI) · `measureLayer` (SDK): caixa, % no quadro, opacidade, cor e fonte (tamanho na tela) de uma
  camada num instante do filme, sem render.
- **Quadro uniforme e tira nos cortes:** o `render_stills` avisa quadros quase de uma cor só; `cuts: true` / `--cuts` mostra uma tira de −0,3 s a +0,5 s
  em volta de cada corte; o `review` acusa `uniform-frame` (warn longe do corte, info perto).
- **Checagens `pass`/`fail`/`unverified` no review:** "nenhum problema" só vale para o que rodou — o que não pôde rodar (sem MP4, camada dentro de
  composição, html não medido) é listado com o motivo; `--no-video` / `video: false` pulam o `video_check` do review.
- **Crítico em P0/P1/P2** (a nota não muda): P0 bloqueia (erros, `motion-spec`, `uniform-frame`, sinal forte), P1 melhora, P2 polimento. Agente crítico com a
  tabela *Medido vs. olhado*, a **passada cega** e a tira nos cortes.
- Guia: referência nova `revisao`; `lint` ganha as regras novas e a seção `motion-spec.json`; as instruções do MCP terminam em
  `render_video (leia o video_check)`.

### Render (E)
- **Vídeo em dia:** todo render grava um meta em `<projeto>/.motionlabs/renders/` com a impressão digital (projeto, assets,
  opções, motor). `render_video` e `motionlabs render` respondem "já estava renderizado e atualizado" sem abrir navegador nem
  ffmpeg; `force: true` / `--force` refaz. `project_read` termina com `último export: … atualizado | desatualizado`. SDK:
  `renderStatus`, `renderFingerprint`, `lastRenderMeta`.
- **Render longo no MCP:** `render_video` roda em segundo plano; `wait_seconds` devolve o job (`Renderizando (job …)`) e a
  nova ferramenta `render_wait {job}` espera mais, com progresso (`notifications/progress` quando o cliente pede). O mesmo
  render pedido de novo entra no job em curso em vez de começar outro.
- **Falhas com motivo e ação:** `Render falhou (<code>): …` + `→ o que fazer` para disco cheio, arquivo preso, sem permissão,
  ffmpeg/codificador/navegador faltando, áudio ilegível, arquivo sumido, erro de página, travamento e cancelamento
  (`RenderError`, `classifyRenderFailure`). O disco da saída é conferido antes de renderizar e o arquivo parcial é apagado.
  O vigia de travamento (180 s sem quadro novo) ajusta-se com `MOTIONLABS_STALL_SEC`.
- **Rascunho:** `--draft` / `draft: true` — meia resolução, meio fps, encode rápido, só mp4, em `<nome>.draft.mp4`
  (nunca sobre o final).
- **Trechos parados:** o export repete o quadro anterior quando nada pode ter mudado (decidido pela estrutura do projeto,
  sem olhar pixels; vídeo, procedural, html, comp, expressão e animador de texto sempre desenham) e diz
  `quadros reaproveitados: N de M`. O MP4 sai idêntico (conferido byte a byte nas duas medições abaixo). `--no-dedup` / `dedup: false` desenha tudo.
  Medido (1080×1920, 4 núcleos): um título de 10 s que segura 9 s — 6,6 s com reaproveitamento (280 de 300 quadros) contra 24,0 s
  com `--no-dedup`; `projects/components-demo.motion` (6 s, 4 de 180 quadros parados) — 17,1 s contra 17,8 s: em
  peças sem pausas o ganho é praticamente nulo.
- Guia: nova referência `render` (`motionlabs guide render`); montador usa `draft` antes do final e `render_wait` em vez de
  repetir o render. `docs/SDK.md` ganha `renderStatus` e `renderFingerprint`.

## 1.3.0 — 2026-10-14

**Vídeos melhores e o Studio trabalhando junto com o agente.** Publicada antes da rodada cega 5 (que mede o ganho de
nota da frente de qualidade): ela fica para a 1.3.x.

### Agente especialista
- **Diretor** estrutura o vídeo em **Gancho → Prova → Virada → Chamada**; o **crítico** além de apontar trecho parado
  sugere o que pôr ali; o **montador** roda em Sonnet (mais barato, mesmo loop).
- **Biblioteca de momentos premiados** (o que tirou 8,5+ às cegas): `reveal-pullback`, `object-through-cuts`,
  `icon-match-cut`, `bar-to-cta`, `chart-delta-callout`, `hook-question-answer`; tags `momento premiado` e
  `anúncio mobile` na busca do catálogo.

### Receitas e lint
- `phone-hand` redesenhada (cores por parâmetro, dedos em cápsula) e app padrão de tela cheia em `phone-frame`/`phone-hand`.
- Cenas **vivas por padrão**: `testimonial-rich` (push-in, estrelas em onda, selo), `countdown` com "FALTAM N DIAS",
  `bar-grow` com contador sincronizado à barra, `cta-final` com a marca já no quadro.
- Lint novo: `thin-after-cover` (quadro pobre depois de cobertura/mergulho), `text-touching` (rótulos grudados),
  `variable-unknown`/`variable-unused`; `empty-frame` não lê close como fundo; `transition-gap` conta a tela do aparelho.

### Studio
- **Studio + agente:** recarrega sozinho quando um agente grava o projeto (aviso de conflito se houver alteração não
  salva); **ponto de restauração por rodada do agente** (lista "Rodadas do agente", MCP `project_history`, CLI
  `motionlabs history`).
- **Apontar o que mudar:** pedir sobre uma camada, desenhar ou pôr um pino num ponto e num segundo; até 10 pedidos vão
  juntos ao agente (MCP `editor_requests`/`editor_selection`, CLI `requests`/`selection`, `--wait` para o agente de
  plantão); painel mostra "Aguardando o agente" e "Copiar instrução".
- **Palco profissional:** zoom no cursor (10–800 %), pan, réguas e guias, grade, área segura (zona do Reels/TikTok),
  ímã com linhas de encaixe, seleção por laço, setas 1/10 px, menu de contexto, alças de escala livre, texto editado no
  canvas.
- **Painéis Estrutura | Biblioteca | Revisão:** catálogo visual com prévias e "Adicionar no playhead"; revisão com a
  nota do crítico, avisos clicáveis e "Copiar para o agente".
- **Variáveis de projeto** (`{{var.nome}}` em textos, html, cores e imagens), painel próprio, "Transformar em
  variável" e **variações em lote** por CSV/JSON (`motionlabs variants`, MCP `project_variants`).
- Barra do topo mostra a versão em execução.

## 1.2.0 — 2026-10-10

**Studio fase 1 — cara e marca Motionlabs.** Só a interface do editor muda: o motor, o `project.json` e a saída de
vídeo são os mesmos (regressão de 505 quadros sem diferença); `data-testid` e nomes acessíveis foram mantidos.

### Novo
- **Tokens de cor claro/escuro:** uma única fonte de verdade em `styles.css` (`light-dark()`), neutros grafite e acento
  violeta Motionlabs; os nomes antigos de token foram removidos. `tests/unit/editor-tokens.test.ts` barra cor solta
  fora dos tokens, nome antigo, `var()` indefinido e contraste abaixo de 4,5:1 (texto) / 3:1 (ícones) nos dois temas.
- **Kit de UI próprio** (`src/editor/ui/`): botão, botão-ícone, menu, popover, abas, toggle, tooltip, campo numérico,
  toasts e **diálogos dentro do app** no lugar de `prompt/confirm/alert`.
- **Cabeçalho de 48 px** (projeto, estado de salvamento, tema, Exportar) com as ferramentas de criação na **barra do
  palco** (ícones com tooltip e atalho) e **Capturar quadro** (PNG do quadro atual).
- **Inspector com abas Design · Animação** e **seções recolhíveis** (estado guardado por tipo de camada; Alt+clique
  abre/fecha todas; seções vazias começam fechadas com a contagem).
- **Estados vazios** num padrão único (`EmptyState`: ícone em ladrilho violeta, uma frase, uma linha de ajuda, no
  máximo uma ação) no palco, na lista de camadas, no Inspector, na linha do tempo, em Efeitos/Máscaras/Expressões e
  nos diálogos Abrir e Novo projeto.
- **Marca nova:** M violeta cujo vale termina num losango (um keyframe) no cabeçalho, favicon SVG e
  `<title>` `• <projeto> — Motionlabs Studio` (o `•` só com alteração não salva).

## 1.1.1 — 2026-10-10

**Agente especialista** para o Claude Code e as correções das rodadas cegas 3 e 4 (nada muda em projetos 1.1.0 além do
que está listado). Na rodada cega 4, com o agente especialista, o Motionlabs ficou com média 7,90 (Remotion 7,40,
HyperFrames 7,58) e o maior par de notas de todas as rodadas no saas (8,7 e 8,5, 1º nos dois avaliadores).

### Novo
- **Agente especialista (Claude Code):** `npx motionlabs setup` instala, além da skill `motionlabs-video`, três
  subagentes em `.claude/agents/` — `motionlabs-diretor` (conceito antes de montar: 3 ideias → 1, gancho pergunta →
  resposta, corte que liga gancho e produto, roteiro com texto exato, um número só, paleta, trilha, ritmo → `CONCEITO.md`),
  `motionlabs-montador` (monta pelo SDK até o lint ficar `ready`, corrige a crítica, renderiza) e `motionlabs-critico`
  (olha os quadros com a rubrica dos avaliadores às cegas → `CRITICA.md` com notas, tempos e correções; aprova só com
  ≥ 8,5). A skill roda o loop diretor → montador → crítico → correção (até 3 rodadas) → MP4.

### Melhorado
- **Áudio:** `musicPlan({ style, duration, bpm?, key?, seed?, dropAt?, resolveAt? })` (CLI `audio plan`, MCP
  `audio_generate { kind: "plan" }`) devolve `bpm`, `beat`, `barSec`, `drop`… **sem gravar nada** — os mesmos valores
  que o `musicAsset` vai usar com as mesmas opções —, para dimensionar as cenas no ritmo antes do `writeProject`.
  `beat-cuts` nunca encurta uma cena abaixo do tempo de leitura do maior texto dela (a conta do lint): o corte vai
  para a batida vizinha ou fica; `--ignore-reading` / `readingTime: false` desliga e o `keep` vira exceção.
- **Transições:** `transitions.circle` e `circleOpen` nascem por padrão no meio da borda de baixo (uma cúpula subindo
  de fora do conteúdo) em vez do centro, em cima do título; `cx`/`cy` explícitos continuam valendo (receita
  `circle-cover`: `y` padrão 1).
- **Texto:** `textAnim.rise` revela por palavra quando o texto tem mais de 8 caracteres (letra a letra deixava
  palavras pela metade na tela); um `unit` explícito continua valendo.
- **Receitas:** `zoom-through-screen` com `handoff` padrão 0,35 s (fade nos últimos 60%; a tela fica por baixo da cena
  seguinte); `hook-kinetic` encadeia a última linha palavra a palavra até ~2 s (o gancho não para);
  `testimonial-rich` com `assembled` (card já montado no 1º quadro quando a cena abre com uma transição — só o
  marca-texto e o contador animam); `countdown-launch` com o 1º número já no quadro 0, números que se cruzam sem anel
  vazio, rótulo acima do anel no 9:16 e duração mínima de leitura.
- **Lint:** `cover-origin` (a cobertura de transição nasce como um disco de outra cor em cima de texto/card que
  continua na tela — lê como furo); `hook-static` mede o trecho parado sem a folga da janela (voltou a pegar o caso que
  a motivou). Refinamentos: `html-overflow` vale também na tela do celular (texto sob o canto, a câmera ou o polegar;
  sobreposição de propósito: `data-ml-overlap` / `ml-allow-overlap`); `contrast` mede o texto de componentes;
  `tiny-text` é mais brando com texto de apoio (~40 px no 9:16 ao lado de um título); `final-hold` aceita o pulso
  pequeno de um CTA vivo; `out-of-frame` ignora o braço do `phone-hand`.
- **Receitas (rodada 3):** `cta-bounce` com o toque no centro do botão e o pico do pulo ≤ 90 % da largura;
  `chart.bars` sem valores "de passagem" enquanto as barras crescem, folga entre o rótulo da referência e os valores e
  `closeAt` (tendência e selo entram até 80 % da duração); `zoom-through-screen` também mergulha no **celular 3D**
  (`phone-3d-hero`). Lint novo: `overshoot-frame` (elemento estourando o quadro no pulo), `text-collision` (texto sobre
  texto), `text-crossfade` (dois textos no mesmo lugar meio transparentes), `chart-sync` (contador × barras fora de
  sincronia); `tap-off-center` também pega o anel do toque saindo do alvo. O crítico automático pesa todas essas.
- **Templates** regenerados sem `hook-static`/`cover-origin`: `depoimentos` (uma avaliação nova chega logo depois da
  nota), `lancamento-produto`, `app-saas`, `promo-contagem`; `fx-light-demo` com uma linha de apoio que encadeia o
  gancho.

### Para agentes
- Núcleo do guia: **o que os avaliadores premiaram** (direção criativa), a cobertura nasce de um elemento que sai ou de
  um ponto livre, parenting não passa opacidade, a regra dos tempos das receitas (`at` desloca a receita; parâmetros
  contam a partir dele), o toque mira o centro do botão, `musicPlan` antes de montar e conferência em resolução cheia
  (`stills --width 1080`). Referência `procedurais`: quando a referência, a tendência e o selo do `chart.bars`
  aparecem.

## 1.1.0 — 2026-10-10

Qualidade de motion: fluidez de verdade entre keyframes, luz, texto vivo numa camada só, planos 3D com câmera 3D,
camada HTML para telas de interface, modelos 3D, trilha e efeitos sonoros sintetizados e um lint/crítico que pega os
erros que custaram nota ao agente. Em três rodadas às cegas (mesmos briefings, agente novo, só a documentação, 2
avaliadores por briefing, mesmos vídeos dos concorrentes) o Motionlabs ficou em 1º na média nas três: 7,98, 7,50 e 7,55
(Remotion 7,45 / 7,48 / 7,40; HyperFrames 7,38 / 7,20 / 7,38; na v1.0: 7,55 / 7,2 / 7,2). Detalhes e defeitos citados
em docs/TESTE-COMPARATIVO.md.

### Novo
- **Planos 3D:** `rotationX`, `rotationY` e `z` em qualquer camada ou null, todos animáveis; com um deles ≠ 0 a camada
  vira um plano visto em perspectiva (`settings.perspective`, padrão = lente de 50 mm). Grupos 3D (null + filhos) giram
  como um objeto só e se ordenam por profundidade; o desenho é na CPU, determinístico e igual no preview e no export.
  Motion blur 3D amostra o plano já projetado (pais e câmeras incluídos).
- **Câmera 3D:** `props.mode: "3d"` na camada `camera`, com alvo x/y/z, órbita (`orbitX`/`orbitY`), `dolly`, campo de
  visão (`fov`) e roll; `parallax: 0` mantém HUDs fixos. A câmera 2D continua o padrão.
- **Camada HTML** (`layer.html`, tipo `html`): HTML/CSS desenhado pelo navegador do preview e do export, sem scripts,
  com `vars` animáveis por keyframe (como variável CSS e como texto: `{{n:0}}`, `{{preco:2:pt-BR}}`) e `{{asset:<id>}}`;
  rasteriza na resolução em que aparece — o jeito certo de fazer telas de app, editores e dashboards, inclusive em 3D.
- **Ícones prontos** (`icon.*`): 29 ícones vetoriais desenhados em código (traço ou sólido) — camada `vector`
  (`icon.check({ x, y, size, color })`), itens `v.*` (`icon.items`), string SVG (`icon.svg`) e, no HTML, `{{icon:check}}`
  (1em na cor do texto). Sempre o mesmo desenho em qualquer máquina, ao contrário de emoji.
- **Texto vivo** (uma camada só, sem calcular larguras): texto rico `props.spans` (cor/peso/itálico por trecho);
  animadores `typing` (digitação com cursor que pisca), `scramble` (decodifica com semente) e `swap` (troca a palavra
  letra a letra — uma palavra ou uma lista, uma a cada `every` s); `box: "ink"` mede a caixa pelos glifos desenhados e
  `anchor: 'left' | 'right'` (SDK) põe a borda no x. SDK: `textAnim.typewriter/scramble/swap`.
- **Luz e VFX:** efeitos `fx.bloom` (limiar, várias escalas, em luz linear), `fx.edgeGlow` (contorno luminoso) e
  `fx.sheen` (faixa de luz que varre a camada); blend `add` em luz linear.
- **Fluidez:** easings `backOut`, `elastic` e `bounce`; keyframe contínuo (`continuous`: passa pelo valor sem parar,
  com inclinação limitada para não passar do vizinho); mola que herda a velocidade de chegada; `lag` no parenting
  (follow-through dos filhos); `settings.autoMotionBlur` (blur só no que se move rápido em cada quadro).
- **Lint da variação do agente:** `hook-missing` (o que `settings.hook.mustShow` lista não aparece até `by` s — o
  agente preenche a partir do briefing), `number-mismatch` (o mesmo valor em R$/% diferente entre cenas),
  `cursor-on-phone` (seta de mouse em 9:16/4:5) e `final-frame-fade` (peça principal esmaecendo no último quadro). O
  crítico conta essas regras; como lê o projeto e não vê pixels, a estimativa **nunca passa de 8,0** e `ready` diz quando o lint está limpo (0 avisos, nenhum sinal forte) — daí em diante
  decide a conferência visual dos quadros (`review --json` traz a `critique`).
- **Receitas novas que já usam os recursos da 1.1** (144 no catálogo): `ui-panel-3d`, `card-flip-3d`, `depth-stack`,
  `title-sheen`, `cta-bounce`, `word-swap`, `prompt-typing` — proporcionais ao formato e com lint limpo em 9:16, 16:9 e 1:1.
- **Editor:** painel Plano 3D (rotação X/Y, profundidade) e Câmera 3D; seleção, arraste, escala e rotação no plano em
  perspectiva, com clique na ordem de profundidade; caneta, vértices, trajetórias e cursor sob perspectiva; opção
  "Passar sem parar (contínuo)" no keyframe; perspectiva e blur automático nas configurações do projeto; timeline
  redimensionável na vertical; seção **Texto vivo** no Inspector (efeito digitação/embaralhar/trocar palavra com os
  parâmetros, "Destacar palavra" e trechos com cor/peso/itálico).
- **Régua de clone** `scripts/bench-clone.ts`: compara um clone ao original cena a cena (curva de movimento,
  quantidade, posição/escala da tinta, cortes; SSIM no modo `full`) com relatório, curvas e folha lado a lado.
- **Áudio sintetizado**, sem licença e determinístico (mesma semente = mesmo arquivo): trilhas em 5 estilos (`lofi`,
  `tech`, `corporate`, `trap`, `cinematic`) com intro, drop e acorde final que resolve antes do fim, a −14 LUFS, já
  com `settings.beat` exata e marcadores `drop`/`final`; efeitos (`whoosh`, `swoosh`, `pop`, `click`, `riser`, `impact`,
  `ding`) com o pico alinhado ao instante pedido. CLI `audio music` / `audio sfx` / `audio styles`, Node `musicAsset`,
  `sfxAsset`, `generateMusic`, `generateSfx` e MCP `audio_generate`. Som que acompanha a imagem: `audio sfx-auto` põe um
  whoosh em cada transição com cobertura e um clique em cada clique de cursor (sem duplicar); `audio beat-cuts` leva os
  cortes de cena para a batida sem mudar a duração total, com `--keep cta,3` (id, nome ou número) para as cenas que não
  podem mudar de duração (a última cena não protegida compensa o total; o resultado traz o início e a duração novos de
  cada cena, sem reler o projeto); `musicAsset` aceita `dropAt` / `resolveAt` (segundos ou `scene:<id>`) para o drop e
  o acorde final caírem nos cortes certos — com os dois, o BPM se ajusta dentro da faixa do estilo e o ataque cai no
  instante pedido (±1 quadro); `sfx-auto --reveal scene:<id>` põe um impacto suave na revelação do produto
  (`--reveal-style riser-hit`: subida → impacto) (Node `sfxForTransitions`, `beatCuts`; MCP `audio_generate` com
  `kind` `sfx-auto` / `beat-cuts`).
- **Camada `model`** (modelos 3D): `.glb` ou `.obj` + `.mtl` com texturas (assets `model`/`material`), desenhada por
  um rasterizador próprio na CPU (z-buffer, textura com correção de perspectiva, luz em espaço linear, antialias) —
  sem WebGL, idêntica no preview e no export. Sempre 3D: rotação, `z`, pais, câmera 2D/3D e ordem por profundidade dos
  planos 3D; `fit` na caixa da camada; luz ambiente hemisférica, até 4 luzes direcionais, contorno (`rim`), reflexo e
  exposição, todos animáveis. Modelo feito em código com o SDK `mesh` (primitivas, `lathe`, texturas procedurais,
  `mesh.toGlb` + `importGlb`); no editor, arrastar o `.glb` vira uma camada. Referência `modelo-3d` no guia.
  Receitas: `product-3d-hero` (produto 3D girando: forma pronta ou .glb/.obj) e `phone-3d-hero` (celular 3D que gira
  mostrando a **sua tela animada** — uma composição do projeto desenhada na tela a cada quadro).

### Melhorado
- **Guia para agentes em duas camadas:** núcleo `docs/AGENT_GUIDE.md` (~10 mil tokens, para ler inteiro) + 14
  referências por tema em `docs/guide/` (veja *Para agentes*).
- `motionlabs/node` documentado como entrada única para scripts (reexporta todo o SDK); teste garante que cada nome
  importado nas docs existe no pacote. Exemplo novo "tela de app em 3D com câmera" na referência `camera-3d`.
- Lint: camadas em perspectiva medidas pela projeção do render; `faint` amostra a vida toda da camada (faces que
  trocam, como no card-flip); valores de contador formatados como aparecem na tela.
- Lint/review — mais regras para o que os avaliadores citaram: `html-overflow` (no review, medido pelo navegador:
  texto de HTML cortado, em reticências ou coberto), `static-ending` (≥ 3,5 s parado no fim), `text-effect-long`
  (scramble > 40% do tempo de tela), `small-product` (celular/tela < 45% da largura no 9:16) e `name-mismatch` (info:
  a mesma persona com nomes diferentes) e `tap-off-center` (toque perto da borda do botão); `transition-gap` ganhou uma
  janela curta (info) para quadros quase vazios junto ao corte. Pelos defeitos da rodada cega 2: `hook-static` (gancho
  parado 1 s ou mais entre 0,5 e 2,2 s — push-in lento não conta), `counter-zero` (contador mostrando 0/"+0" antes de
  contar), `frozen-countdown` (contagem feita à mão que congela antes do zero), `overlay-translucent` (card
  translúcido por cima de texto ou tela) e `text-effect-long` também em revelação letra a letra/digitação longa (info). Menos falsos positivos: `hook-missing` com HTML, `reading-time` em cards que se revezam numa cena,
  `empty-frame` com tela cheia, `overshoot` em back/elastic/bounce e `linear-motion` em keyframe contínuo; componentes
  (como o celular em tela cheia) contam pela área que desenham em `empty-frame`, `transition-gap` e `pacing`;
  `html-overflow` também pega texto de HTML cortado pela borda do quadro. As receitas com toque passaram a mirar o
  centro do botão. `static-ending` aceita movimento lento de peça grande e corte como mudança (e julga sozinho o fim
  com contagem em `hold`); `small-product` vale para comps de tela; modelos 3D são medidos pela caixa projetada.
- Motion blur 3D processa só a região do plano no obturador (~40% mais rápido, pixels idênticos).
- `render` deduz o formato pela extensão da saída (`.mov` → ProRes 4444 com alfa) e avisa quando não bate.
- `motionlabs run` repassa as flags do script (não precisa mais de `--`).
- Componentes/SDK: rótulo da base no `chart.bars`, "R$" no `testimonial-rich`, `countdown-launch` sem `length`,
  `applyRecipe`/`createProject` atômicos, `applyFinish` (o acabamento do estilo) no SDK; animador de texto escrito à
  mão aceita campos omitidos (os padrões são preenchidos).
- `transitions.circleOpen` virou uma **íris de verdade**: a cor da cobertura com um buraco redondo em (cx, cy) que já
  está aberto no 1º quadro e cresce revelando a cena nova (antes um disco da cor antiga encolhia por cima dela — a
  "mancha" que os avaliadores viram). `transitions.circle` cresce pelo tamanho, fecha exatamente no corte (antes, 2
  quadros lisos), tem sombra suave (`shadow: false` desliga) e `ring`/`ringWidth` para nascer de dentro de um card
  sem parecer um furo (receita `circle-cover`: `ring`).
- `coversOnTop(cena)` / `isCover(camada, cena)` no SDK: as coberturas de transição sobem para o topo da cena; o
  `applyRecipe` já faz isso sozinho na cena e na seguinte (uma receita aplicada depois da transição aparecia por cima
  dela).
- `zoom-through-screen`: `handoff` (padrão 0,8 s) — a tela cheia continua só isso na cena seguinte e sai em fade,
  segurando o último quadro da comp em vez de voltar ao começo.
- Componentes, pelos defeitos da rodada cega 2: `countdown-launch` em modo relógio corre até o último quadro (não
  congela em "01") e rótulos/unidades seguem a cor dos cards; `ios-notification-card` com painel opaco; `phone-hand`
  com `thumb` 0,4 por padrão (o polegar não cobre mais a coluna de valores); `cta-button` com texto na cor que
  contrasta com o botão (o branco no laranja padrão dava 2,6:1); `cta-bounce` com `posX`/`posY`. Templates
  `app-saas` (gancho que não para: a agenda vai lotando) e `promo-contagem` (a chamada fica até o fim) regenerados.
- `ui-panel-3d` aceita a sua tela em HTML+CSS (`html`/`css`) no lugar de título e apoio, recortada nos cantos do painel.
- `textAnim.typewriter` agora gera o animador `typing` (mesmo ritmo; `stagger` vira `cps = 1/stagger`) e aceita `cps`,
  `duration` e `caret`.

### Corrigido
- Planos que sumiam sob câmera 3D: grupos 3D se ordenam entre si e só sequências do mesmo tipo são ordenadas.
- Plano que atravessa a câmera é recortado no plano próximo em vez de sumir; projeção exata direto da matriz do plano.
- `lag` não muda mais o empilhamento 3D (o card sumia atrás do painel).
- Obturador abre em 0 no começo da camada: amostras antes da cena ficavam sem câmera e geravam uma cópia nítida
  (afetava levemente 2 quadros de `camera-demo` e `cmp-showreel` também na 1.0).
- Camada HTML grande ou com zoom não sai mais em branco (limite de raster ~8 mil px / 32 Mpx).
- Camada HTML: um emoji (ex.: "⚡") ou glifo fora da fonte apagava o texto inteiro do elemento; agora só as faces de
  fonte usadas entram, pré-carregadas, e o texto aparece.
- `chart.bars`: a linha de referência e o rótulo dela não cobrem mais o valor de uma barra baixa.
- `depth-stack`: o texto do card de trás fica oculto até ele virar o da frente.
- CLI pré-compilada: a reconstrução não troca mais a pasta inteira (um comando em execução não perde arquivos;
  nova tentativa em EPERM no Windows).
- Easings back/elastic/bounce mantêm o formato depois de um keyframe contínuo.

### Quebra de compatibilidade
- Nenhuma para projetos 1.0: os campos novos do schema são opcionais e os padrões reproduzem o comportamento anterior
  (regressão de pixels: 505 quadros iguais, só os 2 quadros do bug do obturador mudaram). O tipo de asset ganhou
  `model` e `material`, e o `swap.to` aceita uma lista além de uma string.
- No sentido inverso: um projeto que usa `html`, `model`, planos 3D ou câmera 3D não abre num motor 1.0 (servidores
  `studio`/`mcp` antigos descartam campos que não conhecem — reinicie-os depois de atualizar).

### Para agentes
O guia agora tem um **núcleo** para ler inteiro antes do primeiro vídeo — fluxo obrigatório (briefing →
`settings.hook` e números → storyboard → montar → lint/review → stills → corrigir → render), regras de qualidade para
Reels, direção de arte, formato essencial, receitas por tipo de cena e o resumo do lint — e **referências por tema**
para abrir quando a tarefa pede: `motionlabs guide` (núcleo), `motionlabs guide <nome>` (`texto`, `composicao`,
`camera-3d`, `html`, `vetor`, `audio`, `catalogo`, `lint`… — `motionlabs guide lista` mostra todas) ou MCP
`motion_guide { ref }`. Preencha `settings.hook` com o que o briefing pede no gancho e use os recursos da 1.1 pelas
receitas (`ui-panel-3d`, `word-swap`, `prompt-typing`…) antes de montar à mão.

## 1.0.0 — 2026-10-07

Primeira versão completa: motor de motion design determinístico (`project.json` → MP4) para agentes de IA e pessoas,
com editor visual, SDK, CLI e MCP. Roda 100% local.

### Motor
- Render determinístico: a saída de `renderFrame` depende só de `(projeto, tempo)` (CPU raster, sem relógio, sem random
  sem semente); o mesmo projeto renderizado duas vezes dá frames idênticos. Regressão de pixels em 16 projetos / 466
  frames (`scripts/regress.ts`).
- Camadas: texto, forma, vetor estilo After Effects (trim, repeater, morph, operadores, caminhos), imagem, SVG, vídeo,
  cursor (seta, ponto ou toque — a ponta do dedo que aperta em cada toque, para vídeos de celular), null (parenting),
  câmera 2D com paralaxe, composição (precomp com time remap), procedural (código JS em
  sandbox com orçamento de tempo) e componente (elemento animado com parâmetros, protectIn/Out).
- Animação: keyframes com bezier/mola/hold, expressões (`wiggle`, `oscillate`, `loop`, `link`…), trajetória curva com
  auto-orient, animador de texto por letra/palavra/linha com seletor de faixa, texto em caminho.
- Texto: 10 fontes OFL embutidas (8 de display), fontes variáveis (peso intermediário e animado), `fit` que encolhe o
  texto até caber na largura medindo com as métricas reais da fonte; `fontFamily` no jeito CSS é normalizado.
- Composição: efeitos (desfoque, sombra, brilho, ajuste de cor, tingir, eco, glitch, LUT), máscaras, track mattes,
  blend modes, motion blur acumulado em Float32, gradação do vídeo inteiro (exposição, contraste, saturação,
  temperatura, LUT `.cube`).
- Reenquadramento: `reframeProject` leva o projeto a outro formato (fundos cobrem o quadro novo, conteúdo na área
  segura, blocos lado a lado ↔ empilhados).
- Saídas: MP4 H.264 com áudio, WebM/MOV com alfa, GIF, sequência PNG, Lottie (JSON, `.zip`, `.lottie`); 4K e 60 fps.
  Importa Lottie e SVG como camadas editáveis.

### Editor
- Preview com a mesma rasterização do export (resolução reduzida durante o play, quadro idêntico parado), timeline
  com cenas/camadas/keyframes, editor de curvas, abrir composição, multi-seleção, copiar/colar keyframes.
- Painéis de efeitos, máscaras, procedural, componente, cor do vídeo (gradação/LUT), estilo pronto e "ao trocar o
  formato" (reenquadrar); edição de clipes (dividir, ripple, fechar vão, slip, transições entre clipes).
- Trilha sonora tocando com o playhead (volume animado e ducking), grade de batidas com ímã.
- Temas claro/escuro, telas estreitas, novo projeto a partir de 15 modelos prontos.

### Agentes (SDK, CLI, MCP)
- SDK `motionlabs/sdk` (builders, easings, animações de texto, transições, efeitos, vetores, procedurais, componentes,
  áudio, edição, estilos) e `motionlabs/node` (arquivos, assets, render, Lottie, catálogo, reenquadramento); referência
  gerada do código em `docs/SDK.md`.
- CLI `motionlabs`: `init` (com `--style` / `--brand`), `assets`, `validate`, `lint`, `review`, `info`, `stills`, `render`, `run`,
  `catalog`, `apply`, `edit`, `component`, `procedural`, `audio`, `svg`, `lottie`, `presets`, `styles`, `brand`, `reframe`, `storyboard`,
  `schema`, `guide`, `studio`, `serve`, `mcp`, `setup`, `connect`. A CLI roda pré-compilada (~1 s por comando) e se
  reconstrói sozinha na primeira chamada depois de uma mudança nas fontes; o engine só carrega quando o comando renderiza;
  `<comando> --help` mostra o uso de cada um. Tempos nas opções e nas ferramentas aceitam segundos, frames (`f72`),
  batidas (`b12`), compassos (`bar3`) e somas (`b12+f3`).
- MCP (stdio; HTTP com token e pasta confinada): 32 ferramentas — ciclo do projeto, assets, lint, `project_review`
  (validar + lint + crítico + folha de contato numa chamada), `project_storyboard` (grade de cenas, mapa de batidas e
  4 stills-chave antes do MP4), stills, vídeo, catálogo, edição de timeline,
  procedurais, componentes, vetor a partir de SVG, presets, schema, estilos (`style_list`/`style_get`), kits de marca
  (`brand_kit_create/get/list/update/apply`) e `project_reframe`.
- `motionlabs setup` pluga o motor num projeto (MCP, skill do Claude Code, Cursor, `AGENTS.md`); guia para agentes em
  `docs/AGENT_GUIDE.md` (fluxo, qualidade para Reels, direção de arte, estilos, lint).

### Biblioteca
- 137 receitas de motion no catálogo (cenas inteiras, transições, textos, ênfases, câmera, dados, UI), com prévia;
  receitas de cena seguram o ritmo em qualquer duração e com textos longos (push no grupo); transições de cinema como
  a íris (fecha num círculo sobre um ponto e abre na cena seguinte) e o mergulho na tela do celular.
- 21 componentes (celular com/sem mão — a tela animada segue o tempo da camada, sem esticar —, notificação, depoimento, CTA com clique, contadores, contagem regressiva,
  gráficos…), 28 procedurais (partículas, gráficos com linha de base/tendência/selo, texturas, light leaks, glitch…).
- 6 estilos prontos de direção de arte (tech ousado, premium suave, varejo energético, editorial elegante, lúdico
  jovem, minimal corporativo): fontes por papel, paleta, ritmo, transições, acabamento e o que nunca fazer — seguidos
  pelas receitas e pelo SDK.
- Kits de marca: a marca do cliente (cores e fontes por papel sobre um estilo, logo/produto/fontes, tom e "nunca")
  salva uma vez em `_brands/<id>/` e aplicada a cada vídeo — os arquivos vão para `assets/` e a marca fica embutida no
  projeto; receitas, SDK e lint seguem a marca (explícito > marca > estilo > motor).
- 15 projetos prontos (modelos 9:16, 16:9 e 1:1).

### Áudio e vídeo
- Trilha com fades, volume por keyframes, papéis música/voz/sfx com ducking (a música abaixa só onde a voz/sfx soa,
  pela análise do áudio), pico do sfx alinhado ao início do clipe, normalização −14 LUFS em duas passadas (o render
  informa o loudness antes/depois).
- Grade de batidas com detecção de BPM e helpers de sincronia (`beat`, `onBeats`, `beatPulse`).
- Vídeo como camada (trim, velocidade, loop, áudio do clipe na mixagem) com cache de quadros.

### Qualidade (lint, review, crítico)
- `lint` de motion: easing, overshoot, entradas simultâneas, ritmo (`pacing` ponderado pela área que muda, calibrado
  nas pausas apontadas pelos avaliadores), quadro quase vazio, primeiro quadro só com fundo (`empty-first-frame`),
  lacuna depois de transição (`transition-gap`), título pequeno, texto ilegível (com micro-rótulos e texto de interface
  como info), contraste (inclusive sobre fundos procedurais), tempo de leitura (aperto de botão não conta como
  movimento; cards em sequência viram info), texto fora do quadro medido com a fonte real, fonte indisponível, keyframes de volume
  fora do clipe, componente com parte do que desenha fora do quadro (`out-of-frame`), regras do estilo/marca
  (`off-style`, `style-never`, logo numa cor proibida) e lint por pixels (pops, quadros congelados, flashes).
- `review`: validar + lint + crítico automático + folha de contato (com os quadros em volta de cada corte) numa
  subida do motor.
- Crítico automático calibrado nas 4 rodadas da avaliação às cegas.

### Conhecidos (abertos na 1.0.0)
- `transition-gap` não pega o "vazio" que é composição e não tempo (ex.: produto sozinho sem mensagem por ~0,15 s logo
  depois de uma cobertura): a folha do `review` mostra os cortes para o agente julgar.
- O preview do editor não alinha o pico do sfx (`alignPeak`) nem recorta o ducking pela região ativa — isso só vale
  no MP4; o volume do preview é limitado a 1 (o export aplica o ganho inteiro).
- Texto pequeno dentro de uma tela de dispositivo é reconhecido pelo `screenComp` ou pelo nome do comp; uma tela com
  outro nome ainda dá aviso de texto ilegível.
- Editor (P3-8): na caneta, desfazer volta um vértice por vez (decisão de UX em aberto).
- `chart.bars`: a linha tracejada de referência passa por trás de um valor quando cruza a barra (falta abrir um vão
  atrás dos valores).
- `phone-frame` / `phone-hand`: quando a instância dura mais que a animação da tela, a tela volta ao início (loop) em
  vez de segurar o último quadro.
- `testimonial-rich` em 9:16: nome longo + cargo de ~60 caracteres deixa o cargo abaixo do tamanho mínimo (o lint
  avisa `tiny-text`); encurte o cargo. Em 1:1, as aspas grandes podem dar um falso `text-out-of-frame` (a caixa estimada
  do glifo passa da borda sem o desenho passar).
- 16:9: o título do `product-hero` (96 px) fica pequeno ao lado do produto; a URL do `cta-final` sai em 28 px, no
  limite do legível no celular.
- `cursor-click`: rótulos de ~50 caracteres em 9:16 ficam um pouco abaixo do mínimo mesmo em 2 linhas.
- Lint de texto fora do quadro com câmera: avalia o fim do repouso de cada texto (o pior caso de push/zoom), não cada
  quadro; câmeras rápidas (whip pan) não são avaliadas no meio do movimento, de propósito.
- O componente `logo-sting` não aplica a fonte da marca na frase interna (não tem parâmetro de fonte).

### Notas
- O MCP da 1.0.0 é local (stdio, `npx motionlabs mcp`).
- Docker (Dockerfile + MCP HTTP remoto): experimental, a imagem não foi testada nesta versão.
- Comparativo com Remotion e HyperFrames (4 ondas + revalidação às cegas com 2 avaliadores por briefing), métricas e
  determinismo dos três: `docs/TESTE-COMPARATIVO.md`. Clientes reais usados nos testes ficam fora do repositório.
