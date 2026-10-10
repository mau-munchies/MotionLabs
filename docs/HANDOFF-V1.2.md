# Handoff — Motionlabs v1.2 (para o Astra)

Escrito em 10/10/2026 pela sessão Claude que gerenciava o time (motionlabs-64, antes "cf"). A partir daqui o Astra
conduz a v1.2. O dono do produto é o **Mau** (fala pt-BR; respostas curtas, honestas, com números). Este arquivo é o
ponto de entrada; o resto está linkado. O histórico completo está em `docs/HANDOFF.md` (não precisa ler inteiro).

## ▶ RETOMADA — 10/10/2026 tarde (Claude, sessão nova, modo econômico) — LEIA ISTO PRIMEIRO

O Mau voltou a usar o Claude para terminar a v1.2 e pediu para **economizar a cota semanal** (≈33 % usados no fim da
manhã de 10/10). Esta seção manda sobre o resto do arquivo quando houver conflito.

**▶ FEITO 10/10 noite:** tarefas 1–5 concluídas. Etapas 2–3 `dcffc09`, 4 `944e6a7`, 5 `22ebe5d`, correção do QA `50cab64`; **tag local `v1.2.0` = `6065023`** (branch `release/v1.2.0`, worktree `D:\Motionlabs-rel111`), mesclada no `v1.1`. QA final: tsc limpo, vitest 1338/1338, e2e 99/99, regressão 0 diferentes. **Falta só: push + Release no GitHub (com ok do Mau).** Decisões mantidas: seções do Inspector abertas por padrão (menos as vazias); M violeta fixo nos dois temas.

**Estado do git (10/10 ~13h):**
- **`main` no GitHub = `6116004` = v1.1.1** (tag `v1.1.1`, Release publicada para os amigos do Mau:
  https://github.com/mau-munchies/MotionLabs/releases/tag/v1.1.1). Contém tudo até `166216b` + a release 1.1.0 mesclada.
  Feita no worktree `D:\Motionlabs-rel111` (branch `release/v1.1.1`). Testada lá: tsc limpo, vitest 1337/1337, e2e 83/83,
  regressão 349/349 iguais (os 156 quadros "ausentes" são de projetos locais fora do git: misscoco-* e examples/out).
- **Branch `v1.1` (pasta `D:\Motionlabs`) = `166216b`** + o trabalho do Astra **sem commit** (Studio etapas 2 e 3:
  ~55 arquivos em `src/editor`, `server/app.ts`, `server/capture.ts`, `src/editor/ui/`, `StageToolbar.tsx`, testes e2e
  novos). Falta mesclar `release/v1.1.1` no `v1.1` — faça DEPOIS de comitar o trabalho do Astra (conflito esperado só em
  CHANGELOG.md/package.json: a release manda nas seções 1.1.0/1.1.1 e na versão 1.1.1).
- Push só com ok explícito do Mau. `HyperFrames-x86_64.AppImage` na raiz não é do projeto (não comitar).

**Agente especialista (novo, já na v1.1.1):** `agents/motionlabs-{diretor,montador,critico}.md` + skill
`skills/motionlabs-video/SKILL.md`, instalados pelo `motionlabs setup`. Rodada cega 4 com ele: **7,90** (saas 8,7/8,5;
app 7,2/7,2) × Remotion 7,40 × HyperFrames 7,58 — ver `docs/TESTE-COMPARATIVO.md`. Custa ~1,3 M tokens e ~1 h por vídeo.

**O que falta da v1.2 (Studio fase 1, plano em `docs/STUDIO-FASE1-PROPOSTA.md` §5) e QUEM faz (modelo):**

| # | Tarefa | Modelo | Tokens estim. |
|---|---|---|---|
| 1 | **Fechar a etapa 3 do Astra**: o e2e dele deu 93 ok / **2 falhas** — `camera.spec.ts:8` (zoom 2× + arrastar sob a câmera) e `camera3d.spec.ts:42` (picking 3D + save/reopen); ver `exports/studio-phase3-e2e.log` e `test-results/`. Decidir se é regressão da barra do palco/cabeçalho ou intermitência; corrigir; rodar tsc + vitest + e2e + regressão; conferir capturas claro/escuro (`scripts/qa/studio-shots.mjs`); **comitar as etapas 2–3** | Sonnet (QA/correção) · Opus só revisa o resumo | 250–400 mil |
| 2 | Mesclar `release/v1.1.1` no `v1.1` | Opus (rápido) | ~20 mil |
| 3 | **Etapa 4 — Inspector com abas Design · Animação**, seções recolhíveis e lembradas (o `PropertiesPanel.tsx` é enorme: ler por trechos com grep, nunca inteiro) | Sonnet implementa pela proposta · Opus revisa o diff | 500–700 mil |
| 4 | **Etapa 5** — estados vazios num padrão só, favicon SVG, `<title>`, BrandMark novo (M violeta com losango), remover os aliases de tokens, CHANGELOG 1.2.0 | Sonnet | 200–300 mil |
| 5 | QA final (suíte inteira uma vez, capturas claro/escuro 1440/1100) + release 1.2.0 (mesmo roteiro da 1.1.1: worktree limpo, testes, tag, push com ok do Mau, Release com notas) | Haiku/Sonnet no QA · Opus no release | 150–250 mil |

**Total estimado: ~1,1–1,6 M tokens, só ~15 % em Opus; 3–5 h.**

**Regras de economia (combinadas com o Mau):**
- **Um orquestrador** (esta sessão, Opus) + **subagentes** pelo Agent tool com `model: "sonnet"` (implementação e QA) ou
  `model: "haiku"` (rodar testes, resumir logs, regenerar docs). Prompts curtos e precisos, com caminhos de arquivo e
  critério de pronto; o subagente devolve resumo, não despejo de arquivo. Nada de time de 6 sessões trocando mensagens.
- Ler arquivos grandes por trechos (Grep + Read com offset/limit). Capturas de tela com `scale: 0.5`.
- Testes **focados** a cada passo (`npx vitest run <arquivo>`, `npx playwright test <spec>`); suíte inteira só no fim de
  cada etapa. Sob carga: `--testTimeout 60000`; o parent-lag "lag control persists" é intermitente.
- **Nenhuma rodada cega na v1.2** (é interface, não qualidade de vídeo) — a rodada é o item mais caro (~3 M tokens).
- **Calibrar a cota:** o Mau anota a % semanal antes e depois da tarefa 1; o orquestrador reporta os tokens gastos
  (some o `subagent_tokens` de cada agente) para converter tokens → % e prever o resto.

## Checkpoint Astra — 10/10/2026

**Studio fase 1, etapa 2 concluída e validada:** componentes/diálogos/toasts/ícones, 1335 unitários, 91 e2e,
505 quadros sem diferenças. Capturas claro/escuro e logs em `exports/studio-phase2*`. Detalhe no topo de
`docs/HANDOFF.md`. Etapa 3 implementada e em validação: typecheck e 1335 unitários aprovados; 95 e2e em execução, regressão pendente.
Leia o topo do HANDOFF.md e os logs exports/studio-phase3* antes de repetir verificações. Conta em 99% semanal.
Próxima implementação depois de fechar a etapa 3: Inspector (etapa 4).
Sem commit/push/rebaseline; preservar a árvore local. A automação foi atualizada para este handoff.

## 1. Onde estamos

- **v1.1.0 lançada e publicada**: tag `v1.1.0` = commit `75f830e` (branch `release/v1.1.0`), já no GitHub
  (`main` = 75f830e; repositório **privado** `mau-munchies/MotionLabs`; Release com instruções para amigos instalarem:
  https://github.com/mau-munchies/MotionLabs/releases/tag/v1.1.0). Instalação limpa testada: clone → `npm install`
  (~40 s) → Studio em localhost → render OK.
- **Branch de trabalho: `v1.1`** (local). Último commit: ver `git log` — o checkpoint deste handoff junta a 1.1.1 em
  andamento e a etapa 1 do Studio novo (seção 3). O `release/v1.1.0` ainda precisa ser **mesclado de volta** no `v1.1`
  (conflito só no CHANGELOG: mantenha a seção 1.1.0 da release e a 1.1.1 por cima).
- **Push**: só com ok explícito do Mau, a cada vez. Commits locais no `v1.1` estão autorizados (o Mau pediu commits).
- **Avaliação às cegas** (o que manda na nota): 3 rodadas na v1.1 — médias 7,98 / 7,50 / 7,55, sempre 1º na média
  contra Remotion (7,45 / 7,48 / 7,40) e HyperFrames (7,38 / 7,20 / 7,38). **Meta do Mau: nota 9.** Detalhes e todos
  os defeitos citados: `docs/TESTE-COMPARATIVO.md` (seções "Rodada cega 2/3") e `D:\Motionlabs-bench\results-v11*\AVALIACAO.md`.

## 2. O que é a v1.2 (decisões do Mau)

1. **Studio novo — fase 1 "cara e marca"** (a interface do HyperFrames Studio com a marca Motionlabs). Plano:
   `docs/PLANO-STUDIO.md`; proposta detalhada (tokens, componentes, os 11 diálogos, cabeçalho, inspector, estados vazios,
   marca, **seção 5 = ordem de implementação**): `docs/STUDIO-FASE1-PROPOSTA.md`; mocks clicáveis em claro/escuro:
   `docs/mocks/studio-fase1.html` e `studio-fase1-componentes.html` (abrem servindo a pasta: `python -m http.server`).
   Decisões já tomadas: **ferramentas numa barra sobre o palco** (cabeçalho de 1 faixa, 48 px); **Inspector com abas
   Design · Animação** e seções recolhíveis; **marca nova**: M violeta com o vale terminando num losango (keyframe) +
   favicon. Acento violeta #7055E8 / #A38AFA. Nada da marca HyperFrames/HeyGen (Apache-2.0: pode reaproveitar código
   com atribuição; nesta fase nada foi copiado). Fases 2–6 (canvas, painéis, timeline, humano+agente, docking/CodeMirror)
   estão na fila do PLANO-STUDIO — o Mau decide depois de ver a fase 1. Pacote npm novo só com ok do Mau.
2. **Continuar rumo à nota 9** (1.1.x): fechar as classes de defeito da rodada 3 (seção 4) e rodar a rodada cega 4.

## 3. Estado de cada frente (no checkpoint deste handoff)

| Frente | Feito | Pela metade / próximo |
|---|---|---|
| **Studio fase 1** | Etapa 1 ✅ tokens: `src/editor/styles.css` com `light-dark()` + aliases dos nomes antigos, 45 hex → tokens, `src/editor/contentDefaults.ts`, `tests/unit/editor-tokens.test.ts` (anti-hex + contraste AA), `scripts/qa/studio-shots.mjs` (capturas claro/escuro). Layout igual (regressão 505/0). | Etapa 2 concluída (checkpoint acima). Restam 3→5. Escopo de referência: (2) `src/editor/ui/` (Button, IconButton, Tooltip, Menu, Popover, Tabs, Toggle, NumberField, Toast, Dialog-Promise + useDismiss/useRovingFocus/useFocusTrap, #overlay-root) e troca dos 11 `prompt/confirm/alert` (actions.ts 311/344/352/364, CompositingPanels 338/577/581, OpenDialog 18, NewProjectDialog 37, ComponentDefDialog 169/170) + 13 ícones e fim dos glifos Unicode; (3) cabeçalho 48 px, ferramentas na barra do palco, cartões, "Capturar quadro"; (4) Inspector com abas; (5) estados vazios, favicon, título, BrandMark, remover aliases, CHANGELOG 1.2.0. |
| **Lint / review** (`src/node/lint.ts`, `review.ts`, `src/render/htmlCheck.ts`) | Rodada 2: `hook-static` (≥ 1 s parado em 0,5–2,2 s, vídeo ≥ 5 s; R-37 corrigido), `counter-zero`, `frozen-countdown`, `overlay-translucent`, `cover-origin`, `text-effect-long` (warn no scramble; info na revelação dura). Rodada 3: `overshoot-frame`, `text-collision` (tinta sobreposta ≥ 25% por ≥ 0,5 s), `text-crossfade` (dois textos no mesmo lugar a 0,3–0,7 de opacidade; no review também dentro do html), `chart-sync` (contador × barras ≥ 0,6 s fora), `tap-off-center` (anel saindo do alvo). Atritos: pulso de CTA = segurar, `data-ml-overlap`, tiny-text de apoio, braço do phone-hand, contraste de componente. Testes: `lint-blind-v11.test.ts`, `review.test.ts`, e2e html-overflow. | R-42/R-45 "quadro pobre/escurecido depois do mergulho": não é vazio ≥ 0,3 s; proposta: medir conteúdo efetivo dentro da comp ampliada + escurecimento (< ~10% por ≥ 0,3 s após corte), calibrar nos 32 projetos. `text-collision` com folga mínima (rótulo grudado) só com métricas reais de fonte no review. O ripple do clique deveria usar a pose do cursor NO clique (`renderFrame.ts` ~421). |
| **Crítico** (`src/node/critic.ts`) | Teto `LINT_CEILING = 8` (não enxerga pixels; na rodada 2 deu 8,7 a vídeos que valeram 7–8), `ready` = 0 avisos + 0 sinal forte, bônus verificáveis, regras novas mapeadas em `DEFECT_RULES`. | Ligar cada regra nova em `DEFECT_RULES` (critério, forte/fraco) quando ela nascer. |
| **Receitas / componentes** | Rodada 2 toda corrigida (íris de verdade no `circleOpen`, contagem correndo, notificação opaca, polegar, "+0", `coversOnTop`). 1.1.1: origem padrão do `circle`/`circleOpen` na borda de baixo; `testimonial-rich` `assembled` (auto quando a cena abre com cobertura; `RecipeContext.opensWithCover`); countdown com 1º número no quadro 0, `labelPos` auto, `length` mínimo com nota, `date` + `mode:'auto'`; `hook-kinetic` sem gancho parado; zoom-through-screen com `handoff` 0,35 s **e mergulho no celular 3D** (`phone-3d-hero`); cta-bounce com toque no centro e pico ≤ 90% da largura; chart.bars sem valores "de passagem", folga do rótulo da referência e `closeAt`. Stills em `exports/73-receitas/`. | `settle.ts` (PROCEDURAL_PHASES do chart.bars) ainda supõe extras depois das barras → usar `extrasTiming`. Mergulho 2D chega à tela cheia só no corte (último quadro ~70%) → usar o "último quadro" do 3D. Guia citar o mergulho no celular 3D e trocar o modelo para phone-3d-hero. |
| **Áudio** | `musicPlan` (BPM antes do projeto), `musicAsset` dropAt/resolveAt, `beatCuts` com keep + tempo de leitura, `sfx-auto --reveal`. Ordem: musicPlan → montar → writeProject → musicAsset (mesmas opções) → beatCuts → sfx-auto → review. | `musicPlan` com `'scene:<id>'`; reveal com chave estável depois de beat-cuts; tempo de leitura dentro de componentes/comps. |
| **Celular 3D** | `layer.model` `shape:'celular'` com tela viva (html/comp como textura), receita `phone-3d-hero`, e2e preview = export, ~0,2 s/quadro; o zoom-through-screen já mergulha nele. | — (armadilha: `modelFit` usa o canvas de medição do navegador; em Node use `phoneFit` de screenDive.ts; a comp do celular faz loop no tempo exato da duração). |
| **Guia** (`docs/AGENT_GUIDE.md` + `docs/guide/*.md`) | "O caminho" (até `ready` + conferência visual), tabela "O que derrubou a nota", bloco **"O que os avaliadores premiaram"**, modelo `examples/lancamento-app-v11.ts` (0 avisos, ready; phone-frame prateado). CHANGELOG com seção 1.1.1. | Manter a tabela com os nomes de regra novos; trocar phone-frame → phone-3d-hero no modelo quando o mergulho aceitar o 3D. |
| **QA** | Checklist `exports/qa-v11-release.md`; guia do papel **`exports/QA-HANDOFF.md`**; retestes das rodadas: `node scripts/qa/v11-cega2-retest.mjs [app|saas] --tag <x>` e `v11-cega3-retest.mjs` (~3 min; copiam o bench para `projects/qa-cegaN-*` e rodam o roteiro do agente sem mudar nada). | Abertos R-38…R-46 (seção 4). |

## 4. Rumo à nota 9 — o que fazer

Lição das 3 rodadas: cada rodada fecha uma classe de defeito, mas a variação entre execuções do agente (±0,5) é maior
que o ganho por rodada. Prioridades:
1. **Fechar classes de defeito da rodada 3** (QA R-38…R-46; quadros em `exports/qa-v11-release/cega3/`):
   rótulo de gráfico sobre rótulo (R-38) · barras/valores piscando atrás da cobertura (R-39) · botão estourando o quadro
   no overshoot (R-40) · toque abaixo do botão (R-41) · quadro pobre depois de mergulho/push-in (R-42, R-45) ·
   texto-fantasma em crossfade (R-43) · barras cheias × contador atrasado (R-44) · sobras da cena seguinte (R-46).
   **No checkpoint deste handoff R-38/39/40/41/43/44 já têm regra e/ou correção de receita** — rode o reteste da
   rodada 3 (`v11-cega3-retest.mjs --tag <commit>`) para confirmar; R-42/R-45/R-46 continuam abertos. Para cada um: regra no lint (com teste no caso real) **e** correção
   no padrão da receita. Critério do QA: a correção tem que aparecer **sem mudar o roteiro do agente** (`--tag`).
2. **Direção criativa** (o que os avaliadores premiaram — já no guia): corte que liga gancho e produto, pergunta →
   resposta em 2 s, um número só, paleta única inclusive nas transições, transição que nasce de um elemento,
   aparelho em vez de mão ilustrada, nada de crossfade com texto.
3. **Rodada cega 4** com o motor que fechar 1–2 (protocolo abaixo).

## 5. Como verificar (antes de dizer "pronto")

```
npx tsc --noEmit -p .                                   # limpo
npx vitest run                                          # ~4 min; sob carga use --testTimeout 60000
node bin/motionlabs.mjs run scripts/regress.ts check    # 505 quadros, 0 diferentes, 0 ausentes
E2E_PORT=5199 npm run test:e2e                          # ~4–9 min, 82 specs (parent-lag "lag control persists" é intermitente sob carga: rode sozinho)
```
- Mudou o schema → `npm run schema`. Mudou o SDK → `node bin/motionlabs.mjs run scripts/sdk-reference.ts` (o
  sdk-reference.test cobra). Mudou exemplo/template → `node bin/motionlabs.mjs run scripts/templates.ts` + templates.test.
- **Regressão mudou?** Só rebaselinar (`regress.ts save <projeto>`) depois de **olhar** o quadro antes/depois e
  confirmar que a mudança é intencional; nunca rebaseline geral.
- **Exemplo modelo** (`examples/lancamento-app-v11.ts`) é o que os agentes copiam: depois de mexer no SDK/receitas,
  rode-o, `motionlabs review examples/out/lancamento-app-v11.motion` (0 avisos, ready) e OLHE a folha.

## 6. Rodada cega (protocolo)

Bancada em `D:\Motionlabs-bench` (fora do repo). Kit da rodada 3 como modelo: `LEIA-ME-V11C.md`, `PROMPT-AGENTE-V11C.md`,
`AVALIACAO-V11C.md`, `manifest-v11c.json`. Para a rodada 4: copiar com -v11d, **semente nova anotada antes**, criar um
**worktree congelado** do commit avaliado (`git worktree add --detach D:\Motionlabs-v11d <commit>` + junção de
`node_modules`: `mklink /J D:\Motionlabs-v11d\node_modules D:\Motionlabs\node_modules`) e trocar só o caminho da
ferramenta no prompt. 2 agentes criadores novos (saas, app) → preencher o manifest com o REPORT.md → `node measure.mjs
manifest-v11d.json --skip-rerender --out results-v11d --seed <semente>` → copiar SÓ `side-by-side.{png,mp4}` para
`cego-v11d/` e conferir `ffprobe` sem tags → 4 avaliadores novos (prompts palavra por palavra) → só então abrir
`blind-key.json` → registrar em `results-v11d/AVALIACAO.md` e `docs/TESTE-COMPARATIVO.md`. Os vídeos dos
concorrentes são sempre os mesmos (a variação deles mede o ruído dos avaliadores).

## 7. Regras e armadilhas

- `renderFrame` depende só de (projeto, tempo): nada de `Date.now()`, random sem semente ou estado acumulado.
- Windows: o PowerShell 5.1 corrompe UTF-8 em edição em massa; o repo é **LF** (Python: `newline=''`; cuidado com `\n`
  dentro de strings TS em heredoc — já virou quebra de linha real). Nada de arquivo temporário em `src/` ou `tests/`.
- Studio novo: manter os **147 `data-testid`** e os nomes acessíveis que os e2e procuram ("+ Texto", "+ Retângulo",
  "Abrir", "Configurações do projeto", "Ativar tema claro/escuro", "Atalhos e ajuda", painéis móveis). Os 15 specs que
  respondem `page.on('dialog')` passam a usar o helper planejado `answerDialogs(page, {prompt})` (data-testid
  `dialog-input/ok/cancel`). Não ler tokens `light-dark()` via `getPropertyValue` (volta a string).
- Guia: núcleo ≤ 15k tokens (chars/4; hoje ~12,3k) e lido inteiro pelos agentes; detalhe vai em `docs/guide/<tema>.md`;
  toda receita citada na tabela de receitas tem que existir; `referência \`x\`` precisa apontar para arquivo real.
- Áudio: determinístico pela semente; testes medem por sinal (onset ±1 quadro, −14 LUFS, pico ≤ −1 dBTP), não por ouvido.
  `settings.beat.offset ≠ 0` com dropAt/resolveAt.
- Material de cliente (Miss Coco, Venna) e `Videoteste/` **nunca** entram no git (`projects/` é ignorado, exceto os de
  regressão). Downloads e pacotes npm: perguntar ao Mau antes. `HyperFrames-x86_64.AppImage` na raiz não é do projeto.
- `motionlabs stills <pasta>` sem saída grava `stills.png` dentro do projeto: passe o caminho de saída.
- Worktrees antigos das rodadas (`D:\Motionlabs-v11b`, `D:\Motionlabs-v11c`) podem ser removidos com
  `git worktree remove` (o v11c tem o branch `release/v1.1.0` — mescle antes).
