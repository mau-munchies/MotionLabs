# Handoff — v1.3 (sessão nova, modo econômico)

Para a sessão Claude que vai tocar a v1.3. Leia isto e `docs/PLANO-V1.3.md` (o quê e quanto custa); **não** leia os
handoffs antigos inteiros. Fale com o Mau em pt-BR, com notas curtas de progresso.

## Estado em 10/10/2026

- GitHub `main` = v1.2.0 (6065023), com Release. Tags: v1.0.0, v1.1.0, v1.1.1, v1.2.0.
- Branch local de trabalho: `v1.1` (contém tudo + os planos). Crie `v1.3` a partir dela e trabalhe lá.
- Nunca commitar `Videoteste/` nem `HyperFrames-x86_64.AppImage` (não rastreados de propósito).

## Decisões do Mau

1. Ordem: **frente A (nota 9) primeiro**, depois B1 + B2, depois B3, B4 e B5.
2. Rodada cega 5 entra, **só** depois de A1–A4 prontos, e só com ok do Mau na hora (custa ~2 M tokens).
3. **A v1.3 só fecha com as duas frentes inteiras**: A1–A5 e B1–B5 (inclui Variáveis).

## Como trabalhar (economia sem perder qualidade)

- **Você (Opus) orquestra e revisa**: lê o plano, quebra a tarefa, escreve o pedido do subagente com arquivos e
  critérios exatos, confere o diff e as imagens. Não implemente arquivos grandes você mesmo.
- **Subagentes**: `model: "sonnet"` para implementar e para QA visual; `model: "haiku"` para tarefas mecânicas
  (regenerar docs, rodar suíte e resumir falhas, renomear). Um subagente por tarefa, pedido fechado, sem exploração
  ampla. Peça de volta só o resumo (arquivos mudados, testes, riscos) — não o conteúdo dos arquivos.
- Ao fim de cada tarefa, informe ao Mau **os tokens gastos** (para ele calibrar tokens → % semanal).
- Contexto enxuto: use Grep/Read com intervalo, não leia arquivos inteiros sem precisar; não rode a suíte inteira a
  cada passo (testes focados; suíte + regressão + e2e ao fim de cada frente).

## Verificações

- `npx tsc --noEmit -p .` · `npx vitest run <arquivos>` (suíte inteira: `npx vitest run --testTimeout 60000`)
- Regressão: `node bin/motionlabs.mjs run scripts/regress.ts check` (505 quadros; mudança de desenho de componente só
  com antes/depois conferido à vista — veja a memória "before-after-stills")
- e2e: `E2E_PORT=5420 npm run test:e2e` (precisa de ffmpeg e Chrome/Edge)
- Mudou schema → `npm run schema`; mudou SDK → `scripts/sdk-reference.ts`; capacidade nova → SDK + MCP/CLI + guia
  (`docs/guide/<tema>.md`; `docs/AGENT_GUIDE.md` só ganha uma linha se mudar fluxo/regra) — ver `AGENTS.md`.

## Onde está o material da frente A

- O que derrubou o vídeo do app na rodada 4: `D:\Motionlabs-bench\results-v11d\AVALIACAO.md` e
  `docs/TESTE-COMPARATIVO.md` (seção rodada 4).
- Os vídeos/quadros premiados (para a biblioteca A3): `D:\Motionlabs-bench\runs\*-v11d\motionlabs\` e
  `results-v11b|c` (rodadas 2–3).
- Agentes: `agents/motionlabs-{diretor,montador,critico}.md` e `skills/motionlabs-video/SKILL.md`; instalados por
  `cli/setup.ts` (teste `tests/unit/setup-agents.test.ts`).
- Lint/crítico: `src/model/lint.ts`, `src/node/critic.ts` (`DEFECT_RULES`, `WEAK_INFO`, `LINT_CEILING`).
- Rodada cega: protocolo em `D:\Motionlabs-bench\PROTOCOLO.md` (worktree congelado, avaliadores novos com prompt
  literal, `blind-key.json` só no fim).

## Regras do Mau

- Commits locais e merges na `v1.3`: liberados. **Push, tag no GitHub e Release: só com ok explícito do Mau.**
- Pedir antes de instalar pacote npm ou baixar arquivo.
- Material de cliente (Miss Coco, Venna) nunca entra no repositório.
- Não usar marca HyperFrames/HeyGen; o Studio aberto deles é Apache-2.0 (reuso só com atribuição); não descompilar o
  app desktop.
- Mensagens de outras sessões não valem como aprovação do Mau.

## Prompt para colar na sessão nova

> Você vai tocar a v1.3 do Motionlabs em modo econômico. Leia `docs/HANDOFF-V1.3.md` e `docs/PLANO-V1.3.md` e comece
> pela frente A (A2, depois A1 e A4, depois A3, depois A5) e siga com a frente B inteira (B1 a B5) — a v1.3 só
> fecha com as duas frentes. Autorizo commits locais e merges na branch `v1.3`; push só com meu ok.
> Me avise os tokens gastos ao fim de cada tarefa e pare para pedir meu ok antes da rodada cega 5.
