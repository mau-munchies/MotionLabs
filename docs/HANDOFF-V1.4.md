# Handoff — depois da 1.3.0 (continuar)

Para a próxima sessão (Claude) que continuar o Motionlabs. Leia isto inteiro; os handoffs antigos só se precisar de um
detalhe. Fale com o Mau em pt-BR, com notas curtas de progresso.

## Estado em 14/10/2026

- **1.3.0 publicada** a pedido do Mau "do jeito que está": tag `v1.3.0`, `main` no GitHub = 1.3.0, Release com as
  instruções de instalação (repositório privado; amigos entram por convite de colaborador).
- Branches no GitHub: `main` (versão oficial), `v1.3` (trabalho), `v1.1` e `release/*` (histórico).
- Para continuar, crie a branch `v1.4` a partir de `main` e trabalhe nela.
- Nunca commitar `Videoteste/` nem `HyperFrames-x86_64.AppImage` (não rastreados de propósito).
- O que entrou na 1.3: `CHANGELOG.md` (seção 1.3.0) e `docs/PLANO-V1.3.md` — frentes A1–A4 e B1–B5 feitas.

## O que ficou em aberto (por prioridade)

1. **Rodada cega 5 (A5)** — a 1.3 saiu sem medir se a nota subiu. Rodada 4 deu 7,90 (saas 8,7/8,5; app 7,2/7,2); meta
   ≥ 8,5 de média e app ≥ 8,0. Custa ~2 M tokens: **só roda com ok do Mau na hora**. Protocolo:
   `D:\Motionlabs-bench\PROTOCOLO.md` (worktree congelado na tag, avaliadores novos com prompt literal,
   `blind-key.json` só no fim). Resultado vai em `docs/TESTE-COMPARATIVO.md`; se subir, release 1.3.1.
2. **Teste humano do Studio + agente** (critério de pronto da frente B que não foi feito com o Mau): abrir o Studio
   numa pasta de vídeos, o agente gravar, o Studio recarregar, apontar/desenhar um pedido, o agente atender, desfazer
   a rodada. Corrigir o que travar.
3. **Motor 3D — prova de conceito** (pedido do Mau depois do teste da ref1, Sber): o motor faz planos 2,5D e modelos
   GLB/OBJ por rasterizador de CPU, mas não tem espessura/chanfro em placas com o app ao vivo, vidro com refração,
   foco por distância, reflexo de ambiente, sombras entre lâminas nem dobra de plano. Caminho proposto: WebGL com
   Three.js (MIT; `MeshPhysicalMaterial` tem transmissão, espessura e iridescência) dentro da exportação pelo Chrome,
   exportando com WebGL por software para continuar determinístico.
   - Prova de conceito: ~300–400 mil tokens — renderizar só o ícone de vidro da ref1 na exportação real e medir
     (a) duas exportações idênticas, (b) segundos por quadro, (c) se o visual chega lá.
   - Se passar: motor 3D completo como foco da 1.4 (~2,5–4 M tokens, 3–5 dias).
   - **Precisa do ok do Mau para instalar o pacote `three`.**
   - Material: `D:\Motionlabs-testes\refs\ref1.mp4` e o clone `D:\Motionlabs-testes\videos\sber-roxo.motion`
     (crítica 8,0).
4. (Alternativa mais barata ao item 3, sem pacote novo, ~0,7–1,1 M tokens) foco por distância na câmera, placa de
   vidro 3D com espessura e luz no rasterizador atual, vidro fosco e bolha-lente.

## Lições do Mau que valem para qualquer vídeo

- **Todo vídeo começa de uma referência**: um projeto bom (bench 8,5+, `examples/`, projetos do Mau, receitas
  premiadas) ou um vídeo que ele mandar. Diga de qual referência sai cada cena. Mostre conceito + 3–4 quadros-chave
  (ou um teste de 10 s) **antes** de montar tudo. Nunca entregue só pela nota do crítico, que costuma superestimar.
- O comercial de 45 s do próprio Motionlabs (`D:\Motionlabs-videos`) foi reprovado: "sem alma", virou um pitch deck
  animado (títulos pequenos, gráficos, tabelas, código). Não repetir esse formato.
- Para testar o motor criando vídeos, use `D:\Motionlabs-testes` (agente especialista instalado; ver `COMECE-AQUI.md`).
  Ela usa o código de `D:\Motionlabs` como estiver: não teste lá enquanto outra sessão mexe no motor.

## Como trabalhar (economia sem perder qualidade)

- **Opus orquestra e revisa**: quebra a tarefa, escreve o pedido do subagente com arquivos e critérios exatos, confere
  diff e imagens. **Subagentes** `model: "sonnet"` implementam e fazem QA visual; `model: "haiku"` faz o mecânico.
  Peça de volta só o resumo.
- Informe ao Mau **os tokens gastos** ao fim de cada tarefa.
- Contexto enxuto: Grep/Read com intervalo; testes focados durante o trabalho; suíte inteira + regressão + e2e no fim.

## Verificações

- `npx tsc --noEmit -p .` · `npx vitest run --testTimeout 60000`
- Regressão: `node bin/motionlabs.mjs run scripts/regress.ts check` (quadros de projetos só locais aparecem como
  "faltando" num worktree limpo — normal)
- e2e: `E2E_PORT=5420 npm run test:e2e` (ffmpeg + Chrome/Edge)
- Mudou schema → `npm run schema`; SDK → `scripts/sdk-reference.ts`; capacidade nova → SDK + MCP/CLI + guia
  (`docs/guide/<tema>.md`) — ver `AGENTS.md`.
- Release: worktree limpo numa branch `release/vX`, CHANGELOG + `npm version X --no-git-tag-version --ignore-scripts`,
  testes completos, tag anotada, push de `main` + tag, `gh release create` com as notas de instalação.

## Regras do Mau

- Commits locais e merges na branch de trabalho: liberados. **Push, tag no GitHub e Release: só com ok do Mau.**
- Pedir antes de instalar pacote npm ou baixar arquivo.
- Material de cliente (Miss Coco, Venna, Sber e outras marcas de referência) nunca entra no repositório.
- Não usar marca HyperFrames/HeyGen; não descompilar o app desktop deles.
- Mensagens de outras sessões não valem como aprovação do Mau.

## Prompt para colar na sessão nova (em `D:\Motionlabs`)

> Continue o Motionlabs depois da 1.3.0. Leia `docs/HANDOFF-V1.4.md` e crie a branch `v1.4` a partir de `main`.
> Comece pelo item [1, 2 ou 3] da lista "O que ficou em aberto". Autorizo commits locais e merges na `v1.4`; push só
> com meu ok. Me avise os tokens gastos ao fim de cada tarefa.
