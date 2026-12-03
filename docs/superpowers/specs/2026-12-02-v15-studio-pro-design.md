# v1.5 — Studio profissional (design)

Data: 02/12/2026 · Branch: `v1.5` (a partir de `v1.4` / 1.4.0) · Mock aprovado: `docs/mocks/studio-v15.html`
Estudo de origem: `D:\Motionlabs-bench\hf-studio\00-SINTESE.md` (v1.5), `07-app-interface.md` §5 e §10–11, `13-studio-app-lib.md` §2–3, §8.
Nada do código do app estudado entra no Motionlabs: só as ideias, reimplementadas. Sem marca HyperFrames/HeyGen.

## 1. Intenção

O Mau quer o Studio no nível de um editor profissional, trazendo o melhor da interface do HyperFrames Studio. A 1.4
deixou o agente seguro por dentro (versões, histórico com autor, recusas que ensinam, pedidos com estado, perguntas);
a 1.5 põe isso **na tela**: ver o agente trabalhar, apontar o que mudar no tempo e no quadro, desfazer por etapa vendo
como estava, e editar a linha do tempo como num editor de vídeo.

Direção escolhida pelo Mau (02/12): **manter o layout de hoje** (Estrutura · palco · Inspector · linha do tempo) e
**acrescentar os gestos** — não reorganizar o Studio em volta de um chat.

## 2. Objetivos (os 10 itens do mock + 2 sem tela)

1. **Aba Agente** no cartão da esquerda: pedidos com estado (na fila, fazendo, ✓ feito, recusado com motivo),
   perguntas do agente e o que ele está fazendo agora.
2. **Rodadas por fase**: feed da rodada agrupado em fases ("Leu o projeto · 3 passos", "Escrevendo a timeline…"),
   mudanças numeradas por camada com miniatura, **Mostrar**, **desfazer uma mudança**, **Voltar até aqui** e
   **prévia do quadro ao passar o mouse**.
3. **Trava**: a edição fica travada enquanto o agente grava, com selo na linha do tempo e saída manual ("Destravar").
4. **Faixa flutuante** no elemento selecionado (texto: fonte, tamanho, peso, cor, opacidade; forma: preenchimento,
   opacidade; imagem/vídeo: opacidade, trocar mídia) + "Apontar para mover" + "Pedir ao agente…".
5. **Cursor do agente** no palco, deslizando até a camada que ele está editando; pinos com estilo por estado.
6. **Player de editor**: J/K/L (vai e volta, 1×/2×/4×), I/O (entrada e saída) com repetir trecho, M (mudo), F (tela cheia).
7. **Ctrl+K**: paleta de comandos (camadas, cenas, ações, projetos, alternâncias de vista).
8. **Ferramentas da linha do tempo**: lâmina (B), ímã (N), pedir por trecho (arrastar na régua com D),
   zoom na seleção (Z), `[`/`]` (selecionar antes/depois da agulha), miniaturas em vídeo/imagem, forma de onda no áudio,
   barra de ações ao passar o mouse no clipe.
9. **Vão clicável**: "O que entra aqui?" com respostas prontas e o contexto (tempo, linha, o que toca).
10. **Selo na emenda** entre dois clipes para aplicar uma transição (corte, crossfade, mergulho, chicote) ou pedir ao agente.
11. **Atalhos remapeáveis** com teclado desenhado, conflito e "Trocar" (sem tela própria no mock além do diálogo).
12. **Brand Kit** como tela no Studio e **gravar gesto** que vira keyframes.

## 3. Não-objetivos

- Chat embutido no Studio (o agente segue externo: Claude Code pelo MCP/plugin). A aba Agente mostra o que ele faz e
  recebe pedidos; não é uma conversa livre.
- Transcrição/edição por texto, multicâmera, compartilhamento em nuvem, mascote, temas do usuário (v1.6+ ou nunca).
- Modelo de "faixas" com vários clipes por linha: a linha do tempo continua uma linha por camada.
- Registrar no histórico os salvamentos comuns do Studio (o desfazer do Studio continua o Ctrl+Z local). As três ações
  da aba Agente (desfazer uma mudança, Voltar até aqui, desfazer rodada) são a exceção: rodam no servidor e **criam**
  ponto de histórico com autor `humano` (ver 6.3).

## 4. Anti-objetivos (falhou mesmo funcionando)

- O render mudar por causa da interface: pinos, cursor, faixa, trava e selos **nunca** entram no `project.json` nem no
  `renderFrame` (regra central do AGENTS.md).
- A trava prender o humano: sinal velho ou agente morto não pode deixar o Studio travado — expira sozinho e tem "Destravar".
- Quebrar o fluxo que já funciona: os 47 e2e que abrem o Studio, os `data-testid` existentes (lista no §9) e os atalhos
  atuais continuam valendo com os padrões de fábrica.
- Studio mais lento: miniaturas e forma de onda são calculadas sob demanda, em cache, fora do laço de reprodução.

## 5. Abordagens consideradas

| | Abordagem | Troca | Decisão |
|---|---|---|---|
| A | Manter o layout e acrescentar os gestos (aba Agente, faixa flutuante, timeline profissional) | Menos risco aos testes e ao hábito; mais itens cabem na 1.5 | **Escolhida pelo Mau** |
| B | Studio centrado no agente (coluna de conversa, Inspector vira só faixa flutuante, estante de mídia) | Muda tudo; quebra muitos testes; precisaria de chat embutido | Descartada |

Dentro de A, para "saber que o agente está trabalhando" (a peça que falta):

| | Sinal de atividade | Troca | Decisão |
|---|---|---|---|
| A1 | O envelope do MCP grava `.motionlabs/activity.jsonl` (uma linha por chamada de ferramenta) e o servidor do Studio observa esse arquivo e avisa pelo WebSocket `/api/watch` | Funciona com MCP em stdio ou HTTP no mesmo disco; nada novo de rede | **Escolhida (minha decisão)** |
| A2 | O MCP chama um endpoint HTTP do Studio | Depende de saber a porta do Studio; quebra se o Studio não estiver aberto | Descartada |
| A3 | Inferir pelo `project.json` mudando | Já existe; só avisa depois — não dá para travar antes nem mostrar fases | Mantida só como rede de segurança (banner de conflito) |

## 6. Design por parte

### 6.1 Sinal de atividade do agente (base de 1, 2, 3 e 5)
- `src/node/activity.ts` (puro + I/O): `appendActivity(dir, ev)` acrescenta em `.motionlabs/activity.jsonl`
  `{at, tool, kind: 'read'|'write'|'render'|'ask', phase: 'start'|'end', ok?, ms?, target?: {sceneId?, layerId?, time?},
  requestIds?, summary?}`; mantém só as últimas 500 linhas (corta ao passar de 1000). `readActivity(dir, since?)`.
  `groupPhases(events)` (pura): junta chamadas seguidas do mesmo `kind` em fases com rótulo humano
  ("Olhou o projeto", "Escreveu na timeline", "Renderizou", "Perguntou a você"), contagem e duração.
- `mcp/envelope.ts` registra `start` antes e `end` depois de **toda** ferramenta com `dir` (não só as de escrita);
  `target` sai dos argumentos (`layer_id`/`layer`, `scene`, `time`) quando existirem; no `end` de uma escrita, quando
  os argumentos não nomeiam camada (caso do `project_write`), vem do diff que o envelope já calcula (`annotateEntry`):
  `targets` = até 5 camadas mudadas `{sceneId, layerId, layerName}`, e `target` = a primeira. `requestIds` quando a
  chamada for `editor_requests reply/done/decline`. Falha ao gravar a atividade nunca derruba a ferramenta.
  *(Decisão minha, apontada pelo revisor: só pelos argumentos o cursor quase nunca apareceria.)*
- `server/watch.ts` passa a observar `.motionlabs/activity.jsonl` (fs.watch no arquivo, debounce 100 ms) e manda
  `{type:'activity', events}` (só as novas) pelo WebSocket existente. `GET /api/activity?dir=&since=` para quem entra depois.
- Estado no cliente (`src/editor/agentActivity.ts`, zustand): `agentState: 'idle'|'reading'|'writing'|'rendering'`,
  `lastAt`, `target`, fases da sessão atual. **Ocupado** = há um `start` sem `end` dentro do limite ou o último evento
  tem < 8 s; depois de 8 s sem evento volta a `idle` (o agente pensando entre chamadas não trava nada).
  `start` órfão (MCP caiu) deixa de contar depois de **30 s** (leitura, escrita, pergunta) ou **15 min** (render).
- **Sessão do agente** = eventos de atividade sem pausa ≥ 120 s (o mesmo intervalo do `listRounds`). É a unidade da
  aba Agente: montada no servidor juntando a atividade e os pontos de histórico gravados no mesmo intervalo. Sessão
  só de leitura/render/pergunta aparece ("Só olhou e renderizou"), sem ações de desfazer.
  *(Decisão minha: rodada vira conceito do servidor, a partir da atividade.)*

### 6.2 Aba Agente (1)
- 4ª aba `left-tab-agent` ("Agente", com badge = pedidos abertos + perguntas abertas). A aba Estrutura continua a padrão.
- Conteúdo, de cima para baixo: cartão de status (pulsa quando ocupado: "Agente editando · Legenda"); perguntas abertas
  (reusa `QuestionCardView`); pedidos enviados agrupados por estado (fazendo → na fila → feitos → recusados, recolhíveis),
  com motivo da recusa e a conversa (`thread`) — reusa as partes do `RequestsPanel`; rodadas (6.3).
- O popover de pedidos da barra do palco **continua** (rascunhos e envio, testids atuais); a aba só soma.

### 6.3 Rodadas, desfazer por mudança e prévia (2)
- Servidor: `GET /api/agent/sessions?dir=` (sessões de 6.1, cada uma com fases, `ids` de histórico, autor e `changes`); `POST /api/history/undo-round {dir, ids, force?}` (usa `undoRound` com os `ids` da sessão do botão: volta ao primeiro, confere o afterVersion do último; devolve conflito como
  `{ok:false, kind:'conflict', reason, hint}`); `GET /api/history/project?dir=&id=` (devolve `historyProject`).
- **Desfazer uma mudança**: `revertLayerChange(dir, roundIds, layerRef)` em `src/node/history.ts`: pega a camada no
  ponto anterior à rodada e a recoloca no projeto atual (ou remove, se foi adicionada; ou reinsere na mesma posição,
  se foi removida). Recusa (`kind:'conflict'`) se a camada mudou depois da rodada. Para isso `LayerChange` ganha
  `sceneId` (opcional, retrocompatível). Grava pelo caminho normal (`writeProject` + histórico com autor `humano`).
  Camadas com pais/mattes/comps dependentes: recusa com dica ("desfaça a rodada inteira") em vez de deixar órfãos.
- **As três ações (desfazer mudança, Voltar até aqui, desfazer rodada) e o Studio**: rodam no servidor e criam ponto
  de histórico com autor `humano` (para poder refazer). Se o Studio tiver edições não salvas, pergunta antes (salvar e
  continuar / descartar / cancelar). Depois, o Studio recarrega pelo caminho do `markOwnWrite` e empilha o estado
  anterior como **um** passo do Ctrl+Z local.
- **`undo_round` do agente (MCP/CLI)** passa a mirar a última rodada de autor `agente`; se houver rodada `humano`
  depois dela, recusa como conflito (`kind:'conflict'`, dica: "o humano mexeu depois; use project_history restore").
  *(Decisão minha: sem isso o agente desfaria o desfazer do humano.)*
- **Voltar até aqui** = `restoreHistory(id)` que já existe (já guarda o estado atual para refazer); a lista marca
  "Você voltou até a rodada N · ir para a N+1".
- **Prévia ao passar o mouse** (atraso 200 ms): busca o projeto da história e desenha com `renderFrame` num canvas
  pequeno no cliente, no tempo da mudança; assets que o projeto antigo usava e não existem mais aparecem como
  placeholder (cinza com o nome). Cache por `id`.
- **Mostrar**: seleciona a camada e leva a agulha ao início dela.
- O diálogo antigo `AgentRoundsDialog` (testids `agent-round`, `agent-round-restore`) continua no menu do projeto.

### 6.4 Trava (3)
- `store` ganha `lockedBy: null | 'agent'` e `unlockedByUser` (até o próximo `idle`). Enquanto `writing`:
  `commit()`/`live()` de edição recusam com toast "Travado enquanto o agente edita · Destravar"; a linha do tempo mostra o
  selo `timeline-lock`; seleção, reprodução, zoom e pedidos continuam livres.
- Trava só em `writing` (não em `reading`/`rendering`). Expira com o `idle` de 6.1 e com o limite do `start` órfão.
  "Destravar" vale até o fim da **sessão** do agente (120 s sem atividade).
- Ao chegar o `changed` do watch, o clipe tocado pelo `target` aparece com o estado "chegando" (tracejado com brilho)
  por 1,5 s. O banner de conflito atual continua como rede de segurança.

### 6.5 Cursor do agente e pinos (5)
- Overlay no palco (fora do render): seta violeta com rótulo "Agente · <camada>" que desliza (900 ms, ease) até o centro
  da caixa da camada `target` no tempo atual; some 1,5 s depois do `end`. Sem `target` não aparece.
  Respeita `prefers-reduced-motion` (salta, sem deslizar).
- `AnnotationLayer`: pinos com estilo por estado — aberto (contorno), fazendo (cheio, pulsa), feito (verde ✓, some em 3 s),
  recusado (vermelho ×, some em 3 s); `data-status` no `g[data-testid="annotation"]`.

### 6.6 Faixa flutuante (4)
- `src/editor/FloatingStrip.tsx`: aparece acima da caixa de seleção (ou abaixo, se não couber), ancorada por
  `worldToScreen(selectionBounds)`; só com **uma** camada selecionada e fora de gesto de arraste; some durante o arraste.
- Campos por tipo: texto (fonte, tamanho, peso, cor, opacidade), forma (preenchimento, opacidade), imagem/vídeo
  (opacidade, trocar mídia). Edita pelo mesmo caminho do Inspector (`setAnimatedValue` no tempo local → keyframe se
  a propriedade já for animada). "Pedir ao agente…" = `askAboutLayer`. "Apontar para mover" = arrastar uma seta do
  elemento até o destino → rascunho de pedido `kind:'move'` `{from:[x,y], to:[x,y], layerId, time}`.
- O Inspector não muda.

### 6.7 Pedidos por trecho, vão e movimento (8, 9, 4)
- `AgentRequest.kind` ganha `'range'` (`from`, `to`, `layerIds?`), `'gap'` (`from`, `to`, `rowLayerId?`, `before?`,
  `after?`) e `'move'` (`from`, `to` em coordenadas normalizadas). `formatRequest` descreve cada um com o que toca no
  intervalo (`timelineQuery`). A captura PNG de um trecho usa o quadro do meio com uma faixa "6,6–8,2 s".
  O `editor_requests list` mostra os campos novos. Sem mudança no schema do projeto.
- **Trecho**: com D (ou o botão de pino da barra da timeline) arrasta-se na régua; vira rascunho com faixa hachurada.
- **Vão**: um trecho vazio numa linha (antes do início ou depois do fim da barra da camada, até a borda da cena ou da
  barra vizinha mais próxima no tempo) mostra "+" ao passar o mouse; clicar abre o popover "O que entra aqui?"
  com o contexto e 4 respostas prontas ("Um título por cima", "Uma legenda", "Um visual atrás", "Uma transição") que
  preenchem o texto; Enviar cria um pedido `gap`. *(Decisão minha: como cada linha é uma camada, o "vão" é o espaço
  vazio da linha; é o que o nosso modelo tem de equivalente às faixas com vários clipes.)*

### 6.8 Linha do tempo profissional (8, 10)
- Ferramentas na barra da timeline: Selecionar (V), Lâmina (B: clicar numa barra divide ali, reusa a lógica de
  `splitAtPlayhead` com um tempo dado), Ímã (N: liga/desliga o encaixe; o encaixe passa a incluir bordas de outras
  barras e a agulha, além de quadro e batida), Pedir por trecho (D). Z = zoom na seleção; `[`/`]` = selecionar as
  camadas que terminam antes / começam depois da agulha.
- **Miniaturas** em barras de vídeo e imagem: tiras de quadros via `/api/video-frame` (vídeo) ou o próprio arquivo
  (imagem), quantidade pela largura em px, cache por (asset, tempo, altura).
- **Forma de onda** no áudio (trilha e `project.audio`): `GET /api/waveform?dir=&asset=` devolve picos (máx 2000 pontos),
  calculados uma vez com `src/audio/analyze.ts` e guardados em `.motionlabs/cache/`.
- **Barra ao passar o mouse** numa barra: Dividir, Pedir ao agente, Transição, Excluir (reusa `layerMenu`/`actions`).
- **Selo na emenda**: onde uma camada de mídia termina e outra começa no mesmo instante (±1 quadro) — a mesma regra
  do `nextClip` do SDK — aparece um selo; o menu aplica `transition()` do `sdk/edit.ts` (corte, crossfade, mergulho,
  chicote, 0,4 s padrão) ou cria um pedido ao agente sobre aquela emenda.

### 6.9 Player (6)
- J/K/L: L avança (cada toque dobra até 4×), J volta (reprodução para trás no mesmo relógio rAF), K pausa.
- I/O marcam entrada/saída (estado do editor, por projeto em `localStorage`), faixa violeta na régua; com a repetição
  ligada, toca só o trecho. Alt+I/Alt+O limpam.
- M = mudo (som da prévia); F = tela cheia do palco (Fullscreen API; Esc sai).

### 6.10 Atalhos remapeáveis e Ctrl+K (11, 7)
- `SHORTCUTS` passa de predicados para **combinações declaradas** (`keys: ['Ctrl+Shift+D']`, `scope`, `locked?`);
  um único `matchShortcut` lê as combinações efetivas (padrão + `localStorage ml.shortcuts`). Os padrões de fábrica
  são os de hoje + os novos (B, N, D na timeline, Z, `[`, `]`, J, K, L, I, O, M, F, A, C, S para área segura, Ctrl+K).
  *(Conflito real a resolver no plano: hoje `d` é usado num e2e — conferir o escopo antes de dar D à timeline.)*
- Diálogo de atalhos vira o teclado desenhado do mock: clicar numa tecla mostra/edita; conflito mostra "Trocar".
  "Restaurar padrão". Os testids `shortcuts`, `[data-shortcut]` continuam.
- **Ctrl+K**: paleta com busca por trechos (sem pacote novo): camadas e cenas da cena/projeto, ações (as dos atalhos +
  ações do `actions.ts`), projetos recentes (`/api/projects`), alternâncias de vista (réguas, grade, área segura).

### 6.11 Brand Kit (12)
- Servidor: `GET /api/brands`, `GET /api/brands/:id`, `POST /api/brands` (criar), `PUT /api/brands/:id`,
  `POST /api/brands/:id/apply {dir}` — finos, sobre `src/node/brand.ts`.
- **Sem mudar o schema** (decisão minha): a tela edita os campos que o `Brand` já tem — paleta pelos papéis do estilo
  base, `cta`, `chart`, fontes (display, apoio, rótulo), logos (claro/escuro), `tone` e as regras `never` (texto e
  regras estruturadas). Regras "Sempre" ficam de fora (iriam no schema do projeto). Envio de logo e fonte:
  `POST /api/brands/:id/files` grava em `_brands/<id>/` (mesmo limite de tamanho do import de assets).
- Tela (diálogo grande, botão de paleta no topo): lista de kits; editor dos campos acima; **amostras**
  (título, lower-third, legenda, chamada final) desenhadas com `renderFrame` a partir de pequenos projetos gerados
  com o kit. "Aplicar ao projeto" chama o apply.

### 6.12 Gravar gesto (12)
- Botão "Gravar movimento" no Inspector (seção Transformação) com a camada selecionada: conta 3-2-1, reproduz em tempo
  real a partir da agulha, e enquanto o botão do mouse estiver pressionado no palco grava a posição a cada quadro;
  soltar para. A trilha vira keyframes de `x`/`y` simplificados (Ramer–Douglas–Peucker, tolerância 2 px) — função pura
  em `src/model/gesture.ts`. Um Ctrl+Z desfaz a gravação inteira.

## 7. Restrições

- `renderFrame` depende só de `(project, tempo)`; nada da interface entra no render nem no `project.json`.
- Sem pacote npm novo (Ctrl+K, teclado, forma de onda e RDP são escritos à mão). Se algo exigir pacote, pedir ao Mau.
- MCP novo só onde faz sentido: `editor_requests` mostra os tipos novos; nenhum outro tool novo é obrigatório.
  Capacidades novas para agentes seguem o AGENTS.md (SDK, MCP/CLI, guia). Guia: `docs/guide/studio-agente.md` ganha
  trecho/vão/movimento e a atividade; `AGENT_GUIDE.md` só uma linha se mudar o fluxo.
- Schema do projeto: só `LayerChange.sceneId` (fora do schema do projeto). Se algo mexer no schema, `npm run schema`.
- Material de cliente nunca no repositório. Mocks usam só a imagem genérica já existente.
- Verificação antes de concluir: `npm run typecheck`, `npm test`, `npm run test:e2e`, regressão de pixels 0 diferenças.

## 8. Ordem sugerida (para o plano)

1. **Agente presente**: 6.1 atividade → 6.4 trava → 6.5 cursor e pinos → 6.2 aba Agente → 6.3 rodadas/prévia/desfazer.
2. **Linha do tempo e player**: 6.9 player → 6.8 ferramentas, miniaturas, onda, barra, emenda → 6.7 trecho e vão.
3. **Atalhos e superfícies**: 6.10 atalhos + Ctrl+K → 6.6 faixa flutuante (+ movimento) → 6.11 Brand Kit → 6.12 gravar gesto.

Os três blocos podem andar em paralelo em worktrees (como na 1.4), com junção no fim; 6.7 depende de 6.1/6.2 só na UI.

## 9. Testes e o que não quebrar

- Unidade: `groupPhases`, expiração do estado ocupado, `revertLayerChange` (adicionada/removida/alterada/conflito/dependentes),
  cálculo de vão e de emenda, formatação dos pedidos novos, combinações de atalhos e conflitos, RDP, busca do Ctrl+K.
- e2e novos por item (aba Agente com atividade simulada gravando `activity.jsonl`; trava e Destravar; rodadas e desfazer
  uma mudança; trecho/vão; lâmina; I/O; J/K/L; remapear e trocar; Ctrl+K; faixa flutuante; Brand Kit; gravar gesto).
- Preservar: `left-tab-library`, `left-tab-review`, `layers` visível por padrão; `.timeline`, `ruler`, `timeline-resizer`,
  `layer-bar-*`, `kf-*`, `beat-snap`, `audio-block`, `split`; `play`, `timecode`, `preview-fps`, `preview-quality`;
  `preview-canvas`, `preview-overlay`, `.sel-box`, `handle-*`; todos os testids de pedidos/perguntas/rodadas/conflito;
  `shortcuts-button`, `shortcuts`, `[data-shortcut]`; os nomes de botões usados por papel.

## 10. O que fica para quem constrói

Visual fino dentro dos tokens da fase 1 (o mock é a referência), textos exatos dos toasts, limites de cache, a
distribuição das tarefas por plano e a escolha das teclas onde houver conflito com o uso atual (registrar como decisão).
