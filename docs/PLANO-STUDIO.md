# Plano — Studio novo (referência: HyperFrames Studio)

Pedido do Mau (09/10/2026): trazer a interface do HyperFrames Studio para o nosso, **com a marca Motionlabs**, e tudo o que
interessa ao produto. Decisões dele: **fechar a v1.1 antes** (o Studio novo começa na v1.2) e **por enquanto só a fase 1
(cara e marca)**; as fases 2–6 ficam na fila, para decidir depois de ver o resultado.

## Regras
- HyperFrames é Apache-2.0: podemos copiar interface e reaproveitar código **com atribuição** (NOTICE + cabeçalho no
  arquivo). A marca não: nome, logo, o verde HeyGen, "Framey" — nada disso entra.
- Sem pacote npm novo sem o ok do Mau (fase 1 não precisa de nenhum).
- Cada fase fecha com typecheck, vitest, e2e e regressão de pixels 505/0; QA à vista em claro e escuro.
- Fonte do estudo: `~/.claude/plugins/marketplaces/hyperframes/packages/studio/src` (tokens em `styles/theme.css`,
  componentes em `components/ui/`). Studio deles rodando: `npx --no-install hyperframes@0.8.137 preview` numa pasta de projeto.

## O que eles têm e nós não (inventário de 09/10)
O layout já é equivalente (estrutura / preview / inspector / timeline). A diferença está nas ferramentas. Correções:
"Capture" salva o quadro atual em PNG (não captura site); "Describe a change to the agent" não tem IA dentro — monta um
prompt com o contexto do elemento e copia; o chat de verdade é o app desktop pago deles.

## Fase 1 — Cara e marca Motionlabs  ✅ implementada (etapas 1–5, na v1.2.0 ainda não lançada)
**Status:** tokens claro/escuro, kit de UI + diálogos no app, cabeçalho 48 px + barra do palco + Capturar quadro, Inspector com abas e seções recolhíveis, estados vazios (`EmptyState`), marca nova e favicon feitos; aliases de token antigos removidos. Ver CHANGELOG 1.2.0.
Proposta e mocks do e2 (09/10): docs/STUDIO-FASE1-PROPOSTA.md e docs/mocks/ (fora do git até a v1.2).
**Decisões do Mau:** ferramentas de criação numa barra sobre o palco (cabeçalho de uma faixa só); Inspector com
abas Design · Animação e seções recolhíveis; marca nova — M violeta com o vale terminando num losango (keyframe) +
favicon. Manter os data-testid/aria-label do e2e; nada em src/render (regressão não muda).
- Tokens novos de cor (claro/escuro com uma fonte só de verdade, como o `light-dark()` deles), neutros grafite, **acento
  violeta Motionlabs**; teste que barra hex solto fora dos tokens.
- Marca: logo M revisado, favicon (hoje vazio), wordmark, título.
- Ícones consistentes com o nosso `icon.*` (sem biblioteca externa); trocar os glifos Unicode (◇◆ ▸▾ ✕ ♪…).
- Componentes de UI próprios: botão, botão-ícone, menu, popover, abas, toggle, tooltip, campo numérico; **toasts e
  diálogos** no lugar de `prompt/confirm/alert`.
- Cabeçalho: projeto, estado de salvamento, tema (com transição), "Capturar quadro" (PNG), Exportar.
- Seções do Inspector recolhíveis e estados vazios revisados.

## Fila (decidir depois da fase 1)
- **Fase 2 — Canvas:** réguas, área segura, grade, ímã com guias; zoom/pan; seleção por laço; setas; menu de contexto;
  alças de escala não uniforme; editar texto no canvas.
- **Fase 3 — Painéis:** catálogo visual das receitas com "adicionar no playhead"; assets com busca/menu; Variáveis
  (vídeo vira modelo parametrizável); camadas em árvore; fila de renders.
- **Fase 4 — Timeline e reprodução:** forma de onda; mover/cortar/volume/fades do áudio; lâmina (B); velocidade; J/K/L;
  tela cheia; faixa in/out; marcadores editáveis.
- **Fase 5 — Humano + agente:** recarregar quando um agente/MCP grava o projeto (com conflito); "pedir ao agente sobre
  esta camada"; MCP lê a seleção do humano; painel de Lint/Review com o crítico e "copiar para o agente".
- **Fase 6 — com pacotes (precisa de ok):** painéis encaixáveis (dockview), editor de código do project.json (CodeMirror),
  lista virtual na timeline, "gravar gesto" → keyframes, histórico de undo persistente compartilhado com o agente.
- Fora: telemetria PostHog, publicação em nuvem, app desktop.
