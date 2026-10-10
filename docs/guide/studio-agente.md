# Motionlabs — Studio e agente (recarregar, rodadas, desfazer)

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
- **"Esta camada", "aqui":** `editor_selection { dir }` · `motionlabs selection <pasta>` devolvem cena, tempo e camadas (ids e nomes) que ele tem selecionados agora.
- Até 10 pedidos por envio. SDK: `readRequests`, `markRequestsDone`, `readSelection` em `motionlabs/node`.
