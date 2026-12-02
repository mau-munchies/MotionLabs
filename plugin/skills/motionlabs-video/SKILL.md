---
name: motionlabs-video
description: Create motion design videos (launch videos, ads, teasers, product demos, Reels/Stories, kinetic typography, animated brand pieces) as MP4 with the Motionlabs engine, using a director → builder → visual-critic loop. Use whenever the user asks to make, animate, edit or render a video or motion graphic, or mentions Motionlabs or a .motion project folder.
---

# Motionlabs video

O Motionlabs renderiza um `project.json` (cenas → camadas → keyframes) em MP4, de forma determinística. Neste plugin
tudo passa pelas **ferramentas MCP** (`mcp__plugin_motionlabs_motionlabs__<ferramenta>`); não há CLI por npx,
SDK nem script `build.ts`. Pasta padrão dos vídeos: `videos/<slug>.motion` no diretório atual.

## Antes do primeiro vídeo da sessão

0. Chame **`doctor`**. Se faltar Node, ffmpeg ou navegador, mostre ao usuário o comando que ele devolve e **pare**
   (não instale nada). Só siga quando estiver tudo certo.
0b. Se as ferramentas `mcp__plugin_motionlabs_motionlabs__*` não aparecem, o servidor não subiu. Rode `node --version`
   pelo Bash. Sem Node, ou com versão < 20.11, mostre `winget install OpenJS.NodeJS.LTS` (Windows),
   `brew install node` (macOS) ou `sudo apt install nodejs npm` (Linux) e peça para reabrir o Claude Code.
1. Leia o núcleo do guia **inteiro** com `motion_guide`; os temas, um a um, com `motion_guide { "ref": "<nome>" }`.

## O loop (vídeos novos)

A nota (7 contra 8,5+) é decidida pela direção e por olhar quadros reais; por isso cada trabalho tem seu agente:

| passo | agente | saída |
|---|---|---|
| 1. Conceito | `motionlabs:motionlabs-diretor` | `STORYLINES.md` (3 histórias, uma ousada, uma escolhida) → `CONCEITO.md` — a ideia escolhida, Gancho → Prova → Virada → Chamada, corte-chave, tabela de cenas com o texto exato, paleta, tipografia, produto, trilha, CTA, riscos → `SPEC.md` — todo adjetivo em número, algo muda a cada 1–2 s, BANNED viva |
| 2. Montagem | `motionlabs:motionlabs-montador` | o projeto, lint `ready`, folha de quadros, `GAPS.md` (o que ficou aquém, sem enfeite) |
| 3. Crítica | `motionlabs:motionlabs-critico` | `CRITICA.md` — P0 (bloqueia) / P1 (melhora) / P2 (polimento) com tempos, um preenchimento concreto para cada trecho parado, a tabela "Medido vs. olhado", veredito APROVADO (zero P0) / CORRIGIR |
| 4. Correção | `motionlabs:motionlabs-montador` (com CRITICA.md) | corrige todos os P0, depois os P1 que couberem (P2 só com rodada sobrando), lint `ready` de novo |
| 5. Render | `motionlabs:motionlabs-montador` | o MP4 |

Diretor e crítico rodam em Opus (gosto e julgamento decidem a nota); o montador em Sonnet (segue um contrato escrito).

Como conduzir:

1. **Briefing**: formato (9:16, 16:9, 1:1, 4:5), duração, texto exato, marca (hex, fontes, logo/produto, kit de marca).
   Pergunte só o que falta e bloqueia; no resto, decida com bom senso.
2. Chame o **diretor** com o briefing completo e a pasta (`videos/<slug>.motion`). Mostre ao usuário as 3 histórias
   (`STORYLINES.md`, a recomendada primeiro, uma delas ousada) e o resumo que ele devolve; se o usuário escolher outra
   ou quiser mudanças, devolva ao diretor. Uma dúvida que muda o vídeo (e só ela) você mesmo faz ao usuário, na conversa (o plugin não tem Studio: um cartão de `ask_user` não chegaria a ninguém).
3. Chame o **montador** com a pasta ("monte a partir do CONCEITO.md").
4. **Passada cega, depois o crítico.** Um subagente não abre outro, então a passada cega é sua (orquestrador): gere
   as duas folhas com `render_stills` e `out` (relativo à pasta do projeto; a resposta traz "Folha gravada em …"):
   `geral.png` (`every: 0.25`, `out: ".motionlabs/critica/geral.png"`) e `cortes.png` (`cuts: true`,
   `out: ".motionlabs/critica/cortes.png"`). Chame o **crítico** com `MODO CEGO` e só esses dois caminhos (ele lê só as
   imagens e devolve o que vê por segundo, sem gravar). Depois chame o crítico normal com a pasta, o briefing e essas
   notas: elas entram na tabela "Medido vs. olhado" como "olhado (cego)".
5. Se o veredito for **CORRIGIR** (sobrou P0), chame o montador ("corrija a CRITICA.md rodada N") e repita o passo 4
   (passada cega incluída).
   **No máximo 3 rodadas**; se ainda não aprovar, renderize assim mesmo e diga os itens abertos.
6. Com **APROVADO** (ou após a rodada 3), o montador renderiza o MP4. Diga ao usuário: caminho do arquivo, o conceito
   em uma linha, veredito final do crítico (P0/P1/P2 que sobraram), itens abertos e substituições (fonte reserva etc.).

Ajuste pequeno num vídeo existente (um texto, uma cor, uma duração) dispensa o loop: edite, `project_review` até
`ready`, olhe os quadros ao redor da mudança, renderize.

**Sem subagentes?** Faça os três trabalhos você mesmo, separados: escreva o CONCEITO.md; monte; depois, olhando só os
quadros renderizados, escreva a CRITICA.md em P0/P1/P2 (meça antes, com `project_review` e `layer_measure`) com a rubrica do guia ("O que derrubou a nota") e seja tão duro quanto um
cliente que paga.

## O guia manda usar a CLI (npx) ou o SDK? Use a ferramenta MCP

`stills` → `render_stills` · `review` → `project_review` · `lint` → `project_lint` · `render` → `render_video` ·
`audio` → `audio_generate` · `apply` → `motion_apply` · `edit` → `timeline_edit`. Projeto novo: `project_create`,
depois `project_write` com o projeto inteiro. Receitas: `motion_catalog_search` → `motion_apply`.

## Regras que evitam a maioria dos erros

- `time` de keyframe é relativo à **camada**; `start` da camada é relativo à **cena**.
- Camadas vão de trás para frente: a primeira fica atrás. Fundo da cena = retângulo de quadro cheio como primeira camada.
- Coberturas de transição ficam por cima (`coversOnTop`), nascem de um elemento que sai ou de um espaço livre — nunca
  sobre texto que fica — e usam as cores da paleta.
- Offsets do animador de texto (`x`, `y`) são em **alturas de linha**, não pixels. Títulos com mais de 8 caracteres
  revelam por palavra.
- Parenting não passa opacidade aos filhos (anime os filhos ou use um comp).
- Fontes importadas: use o `fontFamily` + `fontWeight` devolvidos pelo import. Nunca invente ids de asset nem
  referencie arquivos fora do `assets/` do projeto.
- A nota do crítico automático para em 8,0 de propósito: o portão é `ready` (0 avisos, sem sinal forte), não a nota.
