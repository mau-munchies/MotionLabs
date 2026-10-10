# Plano — Motionlabs v1.3

Preparado em 10/10/2026, depois da v1.2.0 (Studio de cara nova) publicada. Dono: Mau. Execução em **modo econômico**:
um orquestrador em Opus 5.5 + subagentes Sonnet 5.5 (implementação, QA) e Haiku 5.5 (mecânico). Referências:
`docs/TESTE-COMPARATIVO.md` (rodadas cegas 1–4), `docs/PLANO-STUDIO.md` (fases 2–6), leitura da documentação do app
desktop do HyperFrames (base da frente B).

## Onde estamos

- Rodada cega 4 (agente especialista): **7,90** — saas **8,7/8,5** (1º nos dois), app **7,2/7,2**. O que derrubou o
  app: trechos parados (depoimento 6,5–10 s, final de 4 s quase parado), tela do celular ~60 % vazia, mão desenhada
  crua, número do gráfico que não conta, contagem genérica sem data. O crítico interno acertou o saas e superestimou o
  app (já corrigido nos prompts: trecho parado, quadro ralo, número parado e mão clip-art agora bloqueiam).
- Custo do agente especialista: ~1,3 M tokens e ~1 h por vídeo (montador é ~60 % disso).
- Studio: fase 1 (cara e marca) entregue na 1.2.0. Fases 2–6 na fila.

## Duas frentes

### A — Nota 9 (qualidade do vídeo que o agente entrega) — prioridade

| # | Tarefa | Modelo | Tokens |
|---|---|---|---|
| A1 | **Corrigir na ferramenta o que derrubou o app**: `phone-hand` redesenhada (cores da paleta por parâmetro, dedos desenhados, sem "polegar fantasma"); depoimento e final **vivos por padrão** (micro-movimento contínuo, contador/relógio que andam, nada parado > 1 s); `countdown-launch` com data/dias por padrão quando é lançamento; contador do gráfico sincronizado com as barras por padrão; padrão da tela do app sem área vazia | Sonnet | 300–500 mil |
| A2 | **Agentes**: diretor com a estrutura **Gancho → Prova → Virada → Chamada** (a "virada" = o momento de transformação que os avaliadores premiaram); crítico que, além de apontar trecho parado, **sugere o que pôr ali**; **montador em Sonnet** (diretor e crítico ficam em Opus) | Opus | ~30 mil |
| A3 | **Biblioteca de momentos premiados**: transformar em receitas/exemplos o que tirou 8,5+ às cegas — "o caos era a tela do celular" (recuo que revela), "a moeda que atravessa os cortes", match cut por um ícone, barra do gráfico que vira o fundo do CTA, cota "+N" no gráfico, pergunta → resposta no gancho; categoria "anúncio mobile" no catálogo | Sonnet | 300–400 mil |
| A4 | **Lint/crítico — classes ainda abertas**: quadro "pobre"/escurecido depois do mergulho (conteúdo efetivo < ~10 % por ≥ 0,3 s), sobras da cena seguinte, rótulos grudados (folga mínima medida no navegador), falsos positivos relatados pelos agentes (close intencional virando "fundo", `transition-gap` em quadro cheio) | Sonnet | 200–300 mil |
| A5 | **Rodada cega 5** (os dois briefings, agente especialista com montador em Sonnet, mesmo protocolo) — meta: média ≥ 8,5 e app ≥ 8,0 | Sonnet + Opus | ~2 M |

### B — Studio: humano + agente (o que o HyperFrames/Framey tem e nós não)

| # | Tarefa | Modelo | Tokens |
|---|---|---|---|
| B1 | **Recarregar sozinho** quando um agente/MCP grava o projeto (com aviso de conflito); **desfazer por rodada do agente** (um ponto de restauração do `project.json` a cada gravação externa) | Sonnet | 300–400 mil |
| B2 | **Apontar o que mudar**: clicar numa camada, **desenhar** sobre o quadro ou **comentar** num ponto e num segundo; até 10 pedidos se acumulam e vão juntos ao agente (arquivo de pedidos na pasta do projeto + ferramenta MCP `editor_requests`/`editor_selection` que o agente lê); "Pedir ao agente sobre esta camada" | Sonnet | 500–700 mil |
| B3 | **Canvas profissional** (fase 2 do PLANO-STUDIO): réguas, área segura, grade, ímã com guias, zoom/pan, seleção por laço, setas, menu de contexto, alças de escala livre, editar texto no canvas | Sonnet | 800 mil–1,2 M |
| B4 | **Painéis** (fase 3): catálogo visual das receitas com "adicionar no playhead" (inclui os momentos premiados da A3); painel de Lint/Review com o crítico e "copiar para o agente" | Sonnet | 400–600 mil |
| B5 | **Variáveis**: um vídeo vira modelo; variações de produto/preço/idioma em lote | Sonnet | ~400 mil |

Fora desta versão (decidir depois): narração com voz (precisa de TTS — download/licença), docking de painéis e editor
de código (pacotes npm novos), render distribuído.

## Ordem recomendada e custo

1. **A1 + A2 + A4** (~0,5–0,8 M) → 2. **A3** (~0,3–0,4 M) → 3. **A5 rodada cega 5** (~2 M) — fecha a frente de
   qualidade com uma medição. 4. **B1 + B2** (~0,8–1,1 M), o diferencial humano + agente. 5. **B3**, **B4** e
   **B5** (~1,6–2,2 M).
- **Só a frente A:** ~2,8–3,3 M tokens (dos quais ~2 M são a rodada cega).
- **v1.3 completa (A + B, decisão do Mau em 10/10):** ~5,4–6,9 M tokens; ~3 dias de trabalho do orquestrador.
- Regra de calibragem: anotar a % semanal antes/depois de A1 e ajustar o resto.

## Critérios de pronto

- Cada tarefa: tsc limpo, testes focados verdes, suíte inteira ao fim da frente, regressão 505/0 (mudança de
  desenho de componente só com antes/depois conferido à vista), e2e verde.
- Frente A pronta quando a rodada cega 5 der **≥ 8,5 de média** (ou o resultado explicar o que falta).
- Frente B pronta com capturas claro/escuro e um teste humano no Studio (abrir, apontar, pedir ao agente, desfazer).
- Release 1.3.0 como as anteriores (worktree limpo, tag, push e Release só com ok do Mau).

## Decisões do Mau (10/10/2026)

1. A v1.3 leva **as duas frentes inteiras** (A1–A5 e B1–B5).
2. Ordem: qualidade primeiro (A → B).
3. Rodada cega 5 entra, mas só roda com ok do Mau na hora (~2 M tokens).
