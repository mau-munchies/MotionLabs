# Motionlabs — Studio e agente (gravar junto, recarregar, rodadas, desfazer)

> Referência do guia para agentes. O núcleo (`docs/AGENT_GUIDE.md`, `motionlabs guide`, MCP `motion_guide`) traz o
> fluxo obrigatório, as regras de qualidade e o formato essencial — leia-o antes. Leia esta referência quando um humano estiver com o Studio aberto no mesmo projeto, ou quando precisar voltar uma gravação sua.
> Abrir: `motionlabs guide studio-agente` · MCP `motion_guide { "ref": "studio-agente" }` · `docs/guide/studio-agente.md`.

## O que o humano vê

- O Studio (`motionlabs studio`) vigia o `project.json` do projeto **salvo** que está aberto. Quando você grava por fora
  (MCP, CLI ou SDK), ele recarrega sozinho, mantém a cena, o tempo e a seleção que ainda existirem e mostra
  "Projeto atualizado pelo agente" com a ação **Desfazer rodada**. O recarregamento é um passo do Desfazer (Ctrl+Z) do editor.
- Se o humano tinha alterações **não salvas**, o Studio não troca nada: mostra um aviso com duas saídas —
  "Carregar a versão do agente (descarta as minhas)" ou "Manter as minhas" (a próxima gravação dele sobrescreve a sua).
  Por isso: **grave o projeto inteiro de uma vez e avise o humano** em vez de gravar em muitos passos pequenos enquanto ele edita.
- O menu do projeto tem **Rodadas do agente**: cada gravação sua, com hora e a ferramenta, e o botão
  "Voltar para antes desta rodada".

## Gravar junto com a pessoa (baseVersion, conflito e desfazer)

Quando a pessoa está no Studio, ela e você escrevem o mesmo `project.json`. A versão do projeto é o que evita pisar no
trabalho dela: **leia, anote a versão, grave devolvendo-a**.

- **Ler a versão:** o `project_read` termina com `versão: <12 caracteres hex>`. As gravações `project_write`, `motion_apply` e
  `timeline_edit` terminam com `versão: <nova>` — use-a na próxima. Na CLI a versão sai em
  `motionlabs info <pasta>` e `motionlabs validate <pasta>` (linha `versão: …`); no SDK, `projectVersion(dir)` (`motionlabs/node`).
- **Gravar com `baseVersion`:** `project_write`, `motion_apply` e `timeline_edit` aceitam `baseVersion` (CLI: `--base-version <v>` em
  `apply` e `edit`; SDK: `writeProject(dir, project, { baseVersion })`). Se o projeto ainda está nessa versão, grava normalmente.
  Se a pessoa gravou no meio tempo, **nada é gravado** e vem a recusa:

  ```
  Recusado (conflict): o projeto mudou desde a versão <v> que você leu (agora <w>) — nada foi gravado
  O que mudou desde a sua leitura:
  …camadas e campos alterados…
  → leia de novo (project_read), preserve o que a pessoa mudou e grave com a versão nova
  ```

  (`structuredContent` = `{ ok: false, kind: "conflict", reason, hint }`; na CLI, a mesma mensagem no stderr com código de saída 3.)
  O que fazer: `project_read` de novo, **reaplique a sua mudança por cima do que a pessoa fez** (não grave o projeto antigo inteiro de novo)
  e grave com a versão nova. Sem `baseVersion` a gravação continua como antes (a última escrita vence).
- **Outras recusas** têm o mesmo formato `Recusado (<tipo>): motivo` + `→ dica`, com `kind` em `invalid`, `conflict`, `not_found`,
  `no_change`, `unknown_name` ou `missing_tool`. Erros de nome (receita, estilo, camada, regra de lint) acrescentam
  "você quis dizer …?" com o nome mais parecido.
- **Desfazer devolvido:** toda gravação que mudou o projeto termina com a linha
  `Desfazer: project_history {"dir":"…","action":"restore","id":"…"}`. Para voltar atrás, chame exatamente isso.
  Se a gravação não mudou nada, o ponto não é guardado e a linha não aparece.
- **Rodadas:** `project_history { dir, action: "rounds" }` agrupa as gravações seguidas do mesmo autor (até 2 min entre elas), com o
  que mudou por camada. `project_history { dir, action: "undo_round" }` desfaz a rodada mais nova; se alguém gravou depois dela,
  recusa (`conflict`) e diz o que mudou — `force: true` desfaz mesmo assim, perdendo o que veio depois (só com a pessoa de acordo).
  Cada ponto do histórico guarda o autor, o que mudou e a versão resultante.
- **Pedidos novos no envelope:** qualquer resposta pode terminar com `Há N pedido(s) novo(s) da pessoa no Studio: editor_requests …`
  (uma vez por mudança na contagem). Leia-os antes da próxima gravação.
- **Falha repetida:** a 2ª falha idêntica seguida (mesma ferramenta, argumentos e erro) acrescenta um aviso:
  não repita a chamada, mude de abordagem.
- **Tempo do filme × tempo da cena:** antes de mexer em tempo, `timeline_query` (referência `projeto`) diz o que está na tela e em que
  segundo do filme e da cena cada camada entra.

## Pontos de restauração

- Antes de cada gravação por ferramenta MCP (`project_write`, `asset_import`, `asset_generate`, `audio_generate`,
  `procedural_add`, `component_add`, `motion_apply`, `timeline_edit`, `vector_from_svg`, `brand_kit_apply`) e por comando
  da CLI (`apply`, `edit`, `assets`, `svg`, `audio music|sfx|sfx-auto|beat-cuts`, `procedural add`, `component add`,
  `brand apply`), a versão atual do `project.json` vai para `<projeto>/.motionlabs/history/<timestamp>-<n>.json`. Ficam os últimos 20.
- `writeProject` em si **não** cria ponto: scripts do SDK que montam o projeto, testes e geradores não geram histórico.
  Se o seu script rodar com um humano olhando, chame `snapshotBeforeWrite(dir, "meu-script")` antes de gravar.
- Ver e voltar: MCP `project_history { dir, action: "list" }` · `project_history { dir, action: "restore", id }` ·
  CLI `motionlabs history <pasta>` · `motionlabs history <pasta> --restore <id>` · SDK `listHistory`, `restoreHistory`,
  `snapshotBeforeWrite` (`motionlabs/node`).
- Voltar também cria um ponto da versão que estava valendo (dá para refazer). Os assets não voltam: só o `project.json`.
- `.motionlabs/` é ignorado pelo git, pelo `.zip` do projeto e pela lista de assets.

## Pedidos do humano

O humano aponta no Studio o que mudar e envia; você lê, atende e marca como feito. Tudo fica em `<pasta do projeto>/.motionlabs/`
(fora do `project.json`, do render e do `.zip`).

- **Ler (antes de mexer):** MCP `editor_requests { dir }` · CLI `motionlabs requests <pasta>` (`--all` inclui os feitos, `--json` dá o JSON).
  Cada pedido: `id`, `kind` (`layer` = uma camada · `region` = traço ou retângulo desenhado · `point` = pino num ponto e segundo),
  `text` (o que ele escreveu), `time` (s do projeto), `sceneId/sceneName`, `layerId/layerName`, `region {x,y,w,h}` e `points`
  (**normalizados 0–1** sobre o quadro: multiplique pela largura/altura de `settings`), `shape` (`stroke`/`rect`), `image`
  (PNG do quadro **com a anotação desenhada**: abra-o), `status` (`pendente`/`feito`), `createdAt`, `note`.
- **Marcar como feito:** `editor_requests { dir, action: "done", ids: [...], note: "o que fez" }` · `motionlabs requests <pasta> --done id1,id2 --note "texto"`.
  O Studio mostra `feito` + a nota sozinho (relê a cada ~3 s). Faça `project_write`, confira com `render_stills` e só então marque.
- **De plantão (o Studio não tem IA dentro — sem um agente lendo, o pedido fica "pendente"):** quando o humano for
  trabalhar no Studio, rode em segundo plano `motionlabs requests <pasta> --wait` (sai assim que chegar um pedido; `--timeout s`
  limita) ou chame `editor_requests { dir, wait_seconds: 300 }`; atenda, marque como feito e volte a esperar. Modelos prontos
  (`examples/projects`) são só leitura: o Studio pede "Salvar uma cópia" antes de enviar.
- **"Esta camada", "aqui":** `editor_selection { dir }` · `motionlabs selection <pasta>` devolvem cena, tempo e camadas (ids e nomes) que ele tem selecionados agora.
- Até 10 pedidos por envio. SDK: `readRequests`, `markRequestsDone`, `readSelection` em `motionlabs/node`.

## Palco (vista do humano)

O humano trabalha com a **vista** do palco; nada dela entra no render, na captura de quadro ou no `project.json`.

- **Zoom e pan:** Ctrl/⌘ + roda (ou pinça) dá zoom no cursor, 10 %–800 %; roda = pan vertical, Shift + roda = horizontal; Espaço + arrastar (ou botão do meio) = mão.
  Ctrl+0 ajusta, Ctrl+1 = 100 %, Ctrl+= / Ctrl+- aproximam/afastam (só com o mouse sobre o palco). O menu no canto traz Ajustar, 50 %, 100 %, 200 % e "Ampliar seleção".
  Coordenadas do projeto não mudam com o zoom: uma camada arrastada a 200 % anda a metade em px de tela, o mesmo em px do projeto.
- **Réguas** (Shift+R) em px do projeto, com a origem no canto do quadro. **Guias:** arraste da régua para criar, arraste a guia para mover, de volta à régua para apagar,
  duplo clique para digitar a posição. Ficam por projeto no navegador (localStorage, chave = pasta do projeto) — **não** estão no `project.json`; o agente não as vê.
- **Grade** (Ctrl+'): 8 % do lado menor, 40 ou 80 px. **Área segura:** ação 90 %, títulos 80 % e, em 9:16, as zonas de interface do Reels/TikTok
  (topo ~14 %, base ~20 %, lateral direita ~12 %) — componha títulos e CTAs dentro delas, o humano as verá sobre o quadro.
- Menu **Vista** (olho, na barra do palco) liga/desliga tudo; as escolhas são lembradas por usuário.

### Interações do humano no palco

Tudo isto é só da interface: o que chega ao `project.json` são os valores finais (`x`, `y`, `scale`, `scaleX`, `scaleY`, `props.content`), como se tivessem sido escritos pelo SDK.

- **Ímã** (Vista → Ímã, ligado por padrão): ao mover ou redimensionar, bordas e centros encaixam no quadro, nas outras camadas visíveis, nas guias e (grade ligada) na grade,
  a ~6 px de **tela**; três objetos com o mesmo vão mostram a distância. Alt ou Ctrl segurado desliga na hora. Não há rotação no encaixe (usa a caixa do contorno).
- **Laço:** arrastar no fundo vazio seleciona as camadas que o retângulo toca (travadas e ocultas ficam de fora); Shift soma, Alt subtrai.
- **Setas** movem a seleção 1 px (Shift: 10 px) pelo mesmo caminho do arrastar (cria/ajusta keyframe de posição no tempo atual, respeita camadas travadas);
  uma rajada vale um passo no Desfazer. Sem camada selecionada, ← → continuam avançando quadros; `,` e `.` (Shift = 10) avançam quadros sempre.
- **Botão direito** na camada (no palco ou em Camadas): duplicar, apagar, ordem (frente/trás/topo/fundo), travar, ocultar, ampliar seleção e "Pedir ao agente sobre esta camada";
  no fundo: selecionar tudo, ajustar zoom, réguas, grade, área segura, ímã.
- **Escala livre:** as alças do meio das bordas mudam só a largura (`scaleX`) ou só a altura (`scaleY`); os cantos são livres (`scaleX` e `scaleY`), com **Shift** proporcional
  (muda `scale`, o multiplicador único) e **Alt** a partir do centro. A borda oposta fica parada (por isso `x`/`y` também mudam). Para o agente: tamanho final no mundo = `scale × scaleX` por `scale × scaleY`.
  Camadas em perspectiva 3D e a câmera mantêm só os cantos uniformes.
- **Texto no palco:** duplo clique numa camada de texto edita no lugar (Enter = quebra de linha, Ctrl/⌘+Enter ou clique fora confirma, Esc cancela; um passo no Desfazer).
  Se o conteúdo é só uma variável (`{{var.nome}}`), o palco não edita: avisa e leva ao campo Texto do inspetor.

## Biblioteca (painel esquerdo, aba "Biblioteca")

O humano vê o mesmo catálogo que `motion_catalog_search` / `motion_apply` usam, como cartões com a prévia animada (WebP de `examples/out/catalog`; sem prévia, um quadro estático).

- **Busca** com a lógica de `searchCatalog` (sem acento, todas as palavras), **categoria** e chips das coleções **"Momento premiado"** e **"Anúncio mobile"** (tags de mesmo nome na receita).
- Clicar no cartão abre o formulário dos parâmetros (texto, número, cor, sim/não, lista de opções, com os padrões da receita; arrays/objetos ficam no padrão) e **"Adicionar no playhead"**.
- Aplica `applyRecipe` na cena sob o playhead, com `at` = tempo atual dentro da cena, como **um passo no Desfazer**; seleciona as camadas criadas e mostra as notas da receita num aviso.
  Receitas `target: 'layer'` pedem uma camada selecionada da cena atual (e do tipo que a receita aceita); transições "duas partes" pedem uma cena seguinte.
  Quando não dá, o botão fica desabilitado e o painel diz por quê. Nada é gravado em disco: é uma edição como outra qualquer (Ctrl+S salva).
- O que o humano adicionou aparece no próximo `project_read`; o agente deve reler o projeto antes de mexer (rodada normal do Studio).

## Revisão (painel esquerdo, aba "Revisão")

Roda o lint do projeto **aberto no Studio (inclusive o não salvo)** e a nota do crítico automático, sem renderizar: `POST /api/review { project, dir? }` → `{ issues, critique }` (`server/review.ts`; o mesmo `lintProject` + `critique` do `project_review`, menos a folha de contato e o lint de pixels).

- Mostra a **nota estimada** (0–10), o veredito **Pronto / Ainda não está pronto** e os pontos mais fracos; os avisos vêm agrupados em **Erros, Avisos e Sugestões**, cada um com regra, tempo, camada, mensagem e correção sugerida.
- Clicar num aviso leva o playhead ao tempo e seleciona a camada (quando o caminho do aviso é `scenes[i].layers[j]`).
- Atualiza ao abrir a aba, ao **salvar** e no botão **"Revisar de novo"**.
- **"Copiar para o agente"** copia uma lista numerada pronta para colar: regra, tempo, camada, mensagem e "Correção sugerida". O agente confere o resultado com `project_lint`/`project_review` depois de corrigir.
