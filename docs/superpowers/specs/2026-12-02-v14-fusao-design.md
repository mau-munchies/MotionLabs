# v1.4 — Agente colega e revisão medida (design)

Status: direção dada pelo Mau em 02/12/2026 ("termine os relatórios e depois comece o plano de fusão para a V1.4").
Origem: estudo do HyperFrames Studio (fora do repositório, em `D:\Motionlabs-bench\hf-studio\00-SINTESE.md`, seção
"Plano de fusão"). Só ideias: nenhum código, nome ou marca do app estudado entra aqui.

## Intenção
O agente passa a trabalhar como um colega que edita junto com uma pessoa no Studio: não atropela a edição dela, diz o
que mudou em cada rodada, deixa desfazer com segurança e recebe respostas que ensinam em vez de erros crus. Depois
disso, a revisão passa a medir o vídeo inteiro e a lembrar do que já foi visto.

## Frentes (cada uma vira um plano próprio em `docs/superpowers/plans/`)
| Frente | Conteúdo | Plano |
|---|---|---|
| A. Escrita segura e histórico | `version` na leitura, `baseVersion` na gravação com recusa e diff por camada; histórico com autor, `changes[]` e versão final; desfazer devolvido em toda gravação; desfazer a rodada recusando se outro mexeu depois | 1 |
| B. Respostas do MCP | recusa `{ok:false, kind, reason, hint}`; "você quis dizer"; aviso na 2ª falha idêntica; aviso de pedidos novos; `timeline_query` | 1 |
| C. Revisão | lint com memória (agrupado, inalterado, RESOLVED, novo vs. já existia); gate de todos os quadros com ffmpeg; motion spec; `film_silent`; quadro quase uniforme; `layer_measure`; crítico P0/P1/P2 com passada cega | 2 |
| E. Render | `meta.json` com fingerprint; falhas classificadas e preflight de disco; render assíncrono e idempotente com `render_wait`; dedup de quadros estáticos; preset `draft` | 3 |
| D + F. Diretor, entrega e conversa | STORYLINES, SPEC com BANNED, "algo muda a cada 1–2 s", GAPS.md; `ask_user` em cartão; pedidos como threads com estado e `DECLINED`; correções no meio da rodada | 4 |
| G. A/B cego dos 4 conflitos do guia | só com ok do Mau na hora (custo de avaliadores) | — |

## Não pode acontecer
- Quebrar agentes e scripts que já usam o MCP: todo parâmetro novo é opcional, toda resposta de sucesso mantém o texto
  de hoje e só ganha linhas no fim.
- `renderFrame` deixar de depender só de `(project, tempo)`.
- Material de cliente ou marca do app estudado no repositório.
- Instalar pacote npm sem ok do Mau (nenhuma frente precisa de pacote novo).

## Decisões de construção (minhas, corrigíveis)
- A versão do projeto é o sha256 dos bytes do `project.json`, 12 primeiros hex. Barata e muda a cada gravação.
- O conflito é checado em `writeProject` (`opts.baseVersion`), para valer igual no MCP, na CLI e no SDK.
- Para mostrar o diff de um conflito, o servidor guarda as últimas 8 versões lidas ou gravadas em
  `.motionlabs/versions/<versão>.json`. Sem a base guardada, a recusa sai sem diff.
- A rodada passa a ser calculada no servidor (mesma regra de hoje do Studio: gravações do agente com até 2 min entre
  elas). O Studio continua com a lógica própria nesta versão.
- `layer_measure` foi para a frente C, porque depende do avaliador de geometria do render.

## Pronto quando
Cada plano termina com `npm run typecheck`, `npm test` e `npm run test:e2e` passando, guia atualizado (`docs/guide/` e
uma linha no `docs/AGENT_GUIDE.md` quando o fluxo muda) e `npm run schema` quando o schema mudar.
