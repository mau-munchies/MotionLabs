# v1.5 — Pele nova do Studio (layout, proporções e movimento)

Data: 02/12/2026 · Branch: `v1.5` · Mock: `docs/mocks/studio-v15-pele.html` (`?tema=escuro`, `?estado=movimento`,
`?estado=recolhido`, `?estado=palette`, `?estado=keys`, `?aba=estrutura`, `?legenda`)
Pedido do Mau: "melhorar toda a interface e animações da UI, deixar nossa interface idêntica à do HyperFrames Studio, mas com as
nossas cores". Fonte das medidas: `D:\Motionlabs-bench\hf-studio\` (07 §3, §8, §9; 13 §2.2–2.4; 01 §1) e o CSS/JS do app extraído
(`app-src/renderer/desktop-static`), lidos como dados. **Nada do código, dos ícones, das fontes, do nome ou da marca deles entra
no Motionlabs**: os valores são medidas; o CSS é nosso, os ícones são os do `Icon.tsx`, a cor é a dos nossos tokens, a fonte é Inter.

Este documento é **só a pele**. Funções, estados, servidor e testes continuam os de
`2026-12-02-v15-studio-pro-design.md` (o "spec v1.5"). Onde o spec v1.5 diz "manter o layout de hoje", esta pele mantém as
mesmas quatro regiões (esquerda · palco · Inspector · linha do tempo) e muda proporção, hierarquia, superfícies e movimento.

## 1. O que muda, em uma olhada

| | Hoje (`src/editor`) | Pele nova (medida no estudo → nosso token) |
|---|---|---|
| Casca | cabeçalho 48 px; colunas 240 / 1fr / 292; vão 6 px; cartões raio 10 com borda 1 px | cabeçalho 44 px; esquerda 34 % (280–400), direita 20 % (264–320); vão 14 px; margem 22 px nas laterais e 14 px em cima e embaixo; painéis raio 20 com anel de 1 px (sombra interna, sem borda) |
| Palco | claro no tema claro; barra de ferramentas (40 px) + cabeçalho do canvas (30 px) + barra do player (49 px) empilhadas | cartão **sempre escuro** com 14 px de respiro; ferramentas, migalha e zoom **flutuam** no topo; o player **fica por cima** do quadro, com degradê. O quadro ganha ~120 px de altura |
| Linha do tempo | linhas de 34 px, barras planas, nomes 240 px, régua 26 px, barra 47 px | linhas de 48 px; clipe com faixa de nome de 16 px + corpo (palavras, miniaturas ou forma de onda); nomes 232 px; régua 24 px; barra 40 px; altura inicial 40 % da janela |
| Controles | abas com fundo claro e texto violeta; botões retangulares | trilho segmentado com pílula ativa **invertida** (fundo = `--text`, texto = `--surface`) que desliza; ações principais em pílula (raio 999); botões-ícone 28 px raio 8 |
| Movimento | quase nada: `ui-open` 120 ms em popover/toast | sistema completo (§4): colunas 160 ms, faixa que sobe em cascata, hover de clipe 60 ms, popover 140 ms, diálogo 200/140 ms, toast 160 ms, seção 200 ms, zoom 220 ms, cursor do agente 900 ms |

## 2. Tokens novos (entram em `src/editor/styles.css` `:root`, ao lado dos atuais)

Cores: **nenhuma cor nova**. O mock só acrescenta misturas dos tokens atuais (`--clip-bg`, `--clip-band`, `--row-line`, `--tick`)
e um valor fixo para a faixa de clipe de mídia (`#0C0C0F` = o nosso `--stage` escuro).

```css
--r-panel: 20px; --r-ctl: 8px; --r-pop: 10px; --r-strip: 14px; --r-pill: 999px;
--hdr-h: 44px; --surface-pt: 14px; --surface-px: 22px; --panel-gap: 14px; --rail-w: 44px; --stage-pad: 14px;
--left-w: clamp(280px, 34vw, 400px); --right-w: clamp(264px, 20vw, 320px);
--tl-bar-h: 40px; --tl-ruler-h: 24px; --tl-row-h: 48px; --tl-lane-h: 28px; --names-w: 232px; --tl-inset: 3px; --tl-band-h: 16px; --tl-clip-r: 8px;
--dur-tip: 100ms; --dur-press: 120ms; --dur-hover: 150ms; --dur-open: 120ms; --dur-close: 90ms; --dur-expand: 160ms;
--dur-pop: 140ms; --dur-dialog: 200ms; --dur-dialog-out: 140ms; --dur-toast: 160ms; --dur-grid: 160ms; --dur-fold: 200ms;
--dur-zoom: 220ms; --dur-clip: 60ms; --dur-bar: 200ms; --dur-rise: 200ms; --dur-glide: 900ms; --dur-leave: 700ms; --stagger: 40ms;
--ease-out: cubic-bezier(.22,1,.36,1); --ease-expo: cubic-bezier(.23,1,.32,1); --ease-drawer: cubic-bezier(.32,.72,0,1);
--ease-io: cubic-bezier(.4,0,.2,1); --ease-in: cubic-bezier(.4,0,1,1); --ease-cubic: cubic-bezier(.33,1,.68,1);
/* sombras (substituem as atuais) */
--shadow-card: 0 1px 2px light-dark(rgb(28 27 34/.06), rgb(0 0 0/.4)), 0 10px 30px light-dark(rgb(28 27 34/.06), rgb(0 0 0/.28));
--shadow-pop: 0 0 0 1px light-dark(rgb(28 27 34/.07), rgb(255 255 255/.1)), 0 2px 4px light-dark(rgb(28 27 34/.06), rgb(0 0 0/.2)), 0 12px 32px -6px light-dark(rgb(28 27 34/.18), rgb(0 0 0/.8));
--shadow-stage: 0 20px 60px light-dark(rgb(12 12 15/.25), rgb(0 0 0/.5));
```
`@media (prefers-reduced-motion: reduce)` zera todos os `--dur-*` e desliga `pulse`, `ping`, `shine` e a marcha do clipe
"chegando". WAAPI/JS (zoom, cursor, rolagem) lê `matchMedia` e salta direto ao fim.

## 3. Medidas (valor do estudo → nosso token)

| Elemento | Medida no estudo | Evidência | Nosso token / valor |
|---|---|---|---|
| Grade da tela | linhas 40 (barra da janela) / 44 / resto | `grid-rows-[40px_44px_minmax(0,1fr)]` | sem a barra de 40 (somos web): `--hdr-h` 44 |
| Superfície | `gap-3.5`, `px-[22px]`, `pt-3.5` | classe `studio-surface` | `--panel-gap` 14, `--surface-px` 22, `--surface-pt` 14 (embaixo também 14; o deles é `--corner-reserve`, não medido) |
| Coluna esquerda | 34 % da janela; vira trilho de 44 px quando não cabe | `rnn=.34`, `tnn=44` | `--left-w: clamp(280px, 34vw, 400px)`; trilho `--rail-w` 44. O teto de 400 é nosso: a coluna tem listas, não conversa |
| Coluna direita | 20 % | `inn=.2` | `--right-w: clamp(264px, 20vw, 320px)` (Inspector) |
| Palco | o que sobra; mínimo 200 px de altura | 07 §3 | `minmax(0,1fr)`; abaixo de 200 px o Studio recolhe a esquerda (mesma regra deles: tira primeiro a direita, depois a esquerda — para nós, primeiro a esquerda, porque o Inspector é edição) |
| Linha do tempo | largura total; altura inicial `max(160, round((H−84)·0,4) − 41)`, teto `H − 593`; mín 160; setas ±16 px; duplo clique reseta; altura lembrada | `vnn`, 07 §3 | `--tl-h` com a mesma fórmula; `TL_MIN` 120 → 160; ↑/↓ no `timeline-resizer` mudam 16 px |
| Painel | raio 20; borda forte + `shadow-card` | `--radius-panel:20px` | `--r-panel`; anel `inset 0 0 0 1px var(--border)` + `--shadow-card` |
| Cartão do palco | fundo `--stage`, raio 20, `p-[14px]`, `shadow-stage` | classe do preview | `.scheme-dark` + `--stage`, `--stage-pad` 14, `--shadow-stage` |
| Cabeçalho do painel | aba do dock 30 px, raio 6 6 0 0 | `.hf-dock .dv-tab` | 44 px com trilho segmentado de 30 px (3 px de respiro, pílula 24 px raio 9, trilho raio 12) |
| Segmentado | trilho `bg-text-0/5 p-[3px]`, pílula ativa invertida | 07 §8 | trilho `color-mix(--text 5%)`; ativa `background: var(--text); color: var(--surface)` |
| Botão-ícone | `size-7` (28), raio 8, hover `--hover` | `tJt` | `--ctl` 28, `--r-ctl` 8 |
| Botões de ação | pílula | 07 §8 | Exportar, Capturar, Pedir, Gravar movimento: `--r-pill`, 30 px |
| Barra do player | sobre o quadro; degradê 0→55→100 %; botões 28 px; trilho cresce 1,5× no hover | `.preview-bar`, `.preview-bar-rail` | `.pbar` com `linear-gradient(0deg, rgb(8 8 10/.9), rgb(8 8 10/.72) 55%, transparent)`; botões 28 raio 8; trilho 4 px → `scaleY(1.5)` |
| Migalha do palco | 30 px, raio 15, blur 12, botão voltar 22 px redondo | `.film-crumb` | `.crumb.glass`; some o "1080×1920 · 30 fps" abaixo de 760 px de palco (`@container`) |
| Dica com tecla | raio 8, `4px 8px`, 12 px; tecla 17 px raio 5, 10 px/600 | `.preview-floating-tip`, `.preview-bar-key` | `.ftip` (claro sobre o palco escuro) |
| Tooltip comum | raio 10, `px-2.5 py-2`, 12/1,35 | classe do tooltip | `.ui-tooltip`: raio `--r-pop`, `8px 10px`, 12 px |
| Faixa flutuante | 44 px de altura, raio 14, `px-1.5`, `gap-0.5` | `data-selection-strip` | `.strip`: 44, `--r-strip`, 6 px, 2 px |
| Popover/menu | `shadow-pop` (anel + 2/4 + 12/32/−6); raio 10 | `--shadow-pop` | `--shadow-pop` novo; menus raio `--r-pop`; popovers de conteúdo (vão, pedidos) raio 14 |
| Diálogo | raio 20, `p-4`, fundo `black/30` | classe do `dialog` | `.modal`: raio `--r-panel`, padding 16 (hoje 24), fundo `rgb(0 0 0/.3)` sem blur |
| Barra da timeline | `h-10`, `px-2` | `timeline-dock-row` | `--tl-bar-h` 40; padding 0 8 0 14 |
| Régua | 24 px; marca principal ≥ 88 px; subdivisões ≥ 8 px; ≤ 2 000 marcas | 13 §2.2, §2.4 | `--tl-ruler-h` 24; mesma escolha de intervalo |
| Linha | 48 px; raia de keyframe 28; automação 72 | 13 §2.2 | `--tl-row-h` 48 (camada), `--tl-lane-h` 28 (propriedade aberta) |
| Coluna de nomes | 232 px | 13 §2.2 | `--names-w` 240 → 232 |
| Clipe | margem 3; raio 8; faixa de nome 16 px (10 px/600); alça 3 px com 8 px de folga, visível no hover; níveis < 24 / 24–60 / ≥ 60 px | `--timeline-clip-*`, `.timeline-clip__handle` | `--tl-inset` 3, `--tl-clip-r` 8, `--tl-band-h` 16; texto mostra as palavras; mídia mostra miniaturas sob faixa `#0C0C0F`; áudio com onda em `--audio` |
| Seleção do clipe | anel interno 2 px + 1 px claro | `.timeline-clip.is-selected:after` | `inset 0 0 0 2px var(--selection), inset 0 0 0 3px var(--surface)` |
| Arrastar clipe | sombra `0 8px 24px` | `--timeline-clip-shadow-dragging` | `0 8px 24px light-dark(rgb(28 27 34/.16), rgb(0 0 0/.4))` |
| Linhas e marcas | divisória 6 % do texto; marca 10 %; borda da régua 16 % | `--timeline-row-border`, `--timeline-tick-major` | `--row-line`, `--tick` |
| Agulha | 1 px com brilho do acento a 14 % | `--timeline-playhead-glow` | 1,5 px em `--playhead` (texto, papel reservado) + `0 0 0 3px` acento 12 % |
| Fim da rolagem | máscara de 40 px no pé | `@keyframes timeline-fade` | máscara de 18 px (a nossa lista é curta) |
| Tipo | escala 7–18 px; telas densas 9/10/11; números tabulares | `--text-step-*` | Inter: 10 (rótulo de clipe, meta), 11 (meta, régua), 12 (corpo), 13 (títulos de painel e feed), 15 (paleta). Mono só em tempo e números |

## 4. Movimento

Regra geral do estudo: abrir é `ease-out`, fechar é mais curto e `ease-in`; nada passa de 220 ms, exceto o cursor do agente;
largura de coluna anima com `grid-template-columns` e **desliga durante o redimensionamento** (`html.resizing`).

| Elemento | Gatilho | Propriedade | Duração | Easing | Cascata |
|---|---|---|---|---|---|
| Colunas da superfície | recolher/abrir (Ctrl+\\), trocar painel | `grid-template-columns` | 160 ms | `--ease-io` | — |
| Pílula do segmentado | trocar aba | `transform`, `width` | 160 ms | `--ease-out` | — |
| Conteúdo da aba | trocar aba | `opacity`, `translateY(-4px→0)` | 120 ms | `--ease-out` | — |
| Hover de botão/linha | ponteiro | `background`, `color` | 150 ms | ease-out | — |
| Apertar | `:active` | `scale(.96)` | 120 ms | ease-out | — |
| Dica (tooltip) | hover (atraso 400 ms na 1ª, 0 nas seguintes) | `opacity`, `translateY(2px)`, `scale(.98)` | 100 ms | ease-out | — |
| Caixa de seleção | selecionar no palco | `opacity` | 120 ms | `--ease-out` | — |
| Faixa flutuante | selecionar / soltar arraste | `opacity`, `translateY(4px→0)` | 200 ms (sai 90 ms `--ease-in`) | `--ease-expo` | 40 ms por item |
| Clipe | hover | lavagem `opacity` 0→.06; fundo | 60 ms | ease-out | — |
| Alças do clipe | hover/seleção | `opacity` | 120 ms | ease-out | — |
| Barra de ações do clipe | hover no clipe | `opacity`, `translateY(4px)` | 200 ms (sai 90 ms) | `--ease-expo` | — |
| "+" do vão, selo da emenda | hover | `opacity`, `scale(.6→1)` / `scale(1.12)` | 150 ms | `--ease-out` | — |
| Popover (vão, pedidos, menus) | abrir / fechar | `opacity`, `translateY(2px)`, `scale(.98)` | 140 ms / 90 ms | ease-out / `--ease-in` | — |
| Seção do Inspector | abrir/fechar | `grid-template-rows 0fr↔1fr`; resumo da linha aparece fechado | 200 ms | `--ease-expo` | — |
| Barra do player | ociosa / volta | `opacity`, `transform` | 200 ms | `--ease-drawer` | — |
| Trilho do player | hover | `scaleY(1→1.5)`; bolinha `scale(0→1)` | 150 ms | ease-out | — |
| Migalha | entrar numa composição | `opacity`, `translateY(-4px)` | 180 ms | `--ease-drawer` | — |
| Zoom na seleção (Z) / Ajustar | tecla, botão | `pps` interpolado **geométrico**; âncora parada; roda/pinça faz `scaleX` visual e confirma após 150 ms parado | 220 ms | `--ease-cubic` | — |
| Agulha | reprodução | `translateX` arredondado ao pixel **só parada** | — | — | — |
| Cursor do agente | `start` com alvo / `end` | `transform` até o centro da camada; sai com `opacity` | 900 ms / 700 ms | `--ease-out` | — |
| Pino "fazendo" | estado | anel `ping` (escala 2, some) | 1,4 s loop | `cubic-bezier(0,0,.2,1)` | — |
| Fase ativa no feed | agente escrevendo | brilho passando no texto (`shine`) | 1,8 s loop linear | — | — |
| Linha nova no feed / item da paleta | chegar | `opacity`, `translateY(4px)` | 200 ms | `--ease-expo` | 40 ms |
| Prévia da mudança | hover parado 200 ms | `opacity`, `translateY(2px)`, `scale(.98)` | 140 ms | ease-out | — |
| Clipe "chegando" | `changed` do watch | listras marchando + anel acento | 1,5 s e some | linear | — |
| Toast | aparecer / sair | `opacity`, `translateY(8px)` | 160 ms / 160 ms | ease-out / ease-in | — |
| Diálogo e Ctrl+K | abrir / fechar | fundo `opacity` 150 ms; caixa `opacity` + `scale(.96→1)` | 200 ms / 140 ms | `--ease-expo` / ease-in | itens 40 ms |
| Tema | trocar | círculo abrindo do botão (já existe, View Transition) | 420 ms | `--ease-out` | — |

Estudados e **deixados de fora** de propósito: mascote, confete de plano, "hold to confirm" de 2 s (só se surgir ação destrutiva sem
diálogo), squash de 240 ms em botões (não combina com o nosso tom).

## 5. Mudanças por arquivo (`src/editor`)

Todas as `data-testid`, classes usadas como seletor (`.timeline`, `.sel-box`, `.play`, `.layer-bar`…) e nomes de botões por papel do
spec v1.5 §9 continuam. Onde um elemento muda de lugar, ele leva o testid junto.

- **`styles.css`** — tokens do §2; `.app` vira `grid-template-rows: var(--hdr-h) minmax(0,1fr)` e **`.main` vira a superfície**
  (`grid-template-columns: var(--left-w) minmax(0,1fr) var(--right-w); grid-template-rows: minmax(0,1fr) var(--tl-h)`, gap/padding
  do §3, `transition: grid-template-columns var(--dur-grid) var(--ease-io)`, `html.resizing .main { transition: none }`;
  `.main.left-folded` usa `--rail-w`). `.left/.center/.right/.timeline`: raio `--r-panel`, anel interno, sem `border`.
  `.center` = `.scheme-dark`, padding 14. Linha do tempo: `.tl-row.layer` 48, `.tl-row.prop` 28, régua 24, `.tl-toolbar` 40,
  `--names-w` 232. `.layer-bar` ganha faixa de nome + corpo (§3) e lavagem de hover; `.layer-bar.selected` usa o anel duplo.
  `.ui-tabs` vira o trilho segmentado; `.ui-popover`, `.ui-tooltip`, `.ui-toast`, `.modal` com os raios e tempos do §3–4. As regras
  móveis (`@media (max-width: 760px)`) continuam as de hoje: a pele vale de 761 px para cima.
- **`App.tsx`** — `<Timeline />` entra **dentro** de `.main` (como 4º filho, `grid-column: 1 / -1`), não mais depois dela; o
  `--tl-h` continua no `.app` (herda). Esquerda: o cabeçalho `panel-title` some; o `ui-tabs left-tabs` vira trilho segmentado com
  as 4 abas (`left-tab-structure/-library/-review` e a nova `left-tab-agent`), mais o botão "Recolher painel" (Ctrl+\\).
  Estado `leftFolded` (lembrado em `localStorage`) troca a coluna pelo trilho de 44 px com um botão por aba (mesmos testids com
  sufixo `-rail`) — `layers` continua visível por padrão porque o padrão é aberto. `CompBreadcrumb` e `canvas-heading` viram a
  migalha flutuante do palco (`comp-breadcrumb`, `exit-comp` mantidos). Direita: o `panel-title` "Inspector" vira o segmentado
  Design/Animação que hoje está dentro do `PropertiesPanel`.
- **`TopBar.tsx`** — 44 px; margem lateral 22 px alinhada à superfície; três zonas em grade (esquerda: marca 24 px, menu do projeto,
  estado de salvamento; centro: botão Ctrl+K em pílula com anel; direita: desfazer, refazer, salvar, Brand Kit, atalhos, tema,
  Capturar e Exportar em pílula). `build-version` fica, só que como dica do menu do projeto quando a largura < 1180 px.
- **`StageToolbar.tsx`** — deixa de ser uma linha: vira a doca de vidro no topo central do palco (botões 30×28, raio 9; ativo em
  `--accent`); pino, desenhar, perguntar e área segura do outro lado do separador. Testids (`pen-tool`, `add-component`, `import`…)
  iguais. Abaixo de 560 px de palco, as ferramentas secundárias vão para "Mais".
- **`Preview.tsx`** — o contêiner do palco ganha `container-type: inline-size`; a área do quadro fica entre 44 px (topo, ferramentas)
  e 76 px (pé, player). `preview-canvas`, `preview-overlay`, `.sel-box`, `handle-*` intocados; o zoom do palco (38 % · Ajustar) vira
  o chip de vidro no canto superior direito.
- **`PlaybackBar.tsx`** — passa a ser absoluta sobre o pé do palco (degradê, texto branco), com o trilho de busca de largura total em
  cima (entrada/saída em faixa violeta, marcadores, bolinha no hover). Ordem: J · Reproduzir (32 px redondo, branco) · L · tempo ·
  entrada→saída · espaço · fps · velocidade · repetir · mudo · qualidade · tela cheia. `play`, `timecode`, `preview-fps`,
  `preview-quality` mantidos (o `select` de qualidade vira um botão com menu, o testid fica no gatilho e o `select` continua
  acessível dentro do menu para os testes que o usam — conferir os e2e antes de trocar o elemento).
- **`Timeline.tsx`** — barra de 40 px: título + duração, selo da trava, depois (à direita) o segmentado de ferramentas
  (V/B/N/D, ativo invertido), zoom (−, trilho, +) e "Seleção Z" em pílula. Constantes: `TL_MIN` 160, altura inicial pela fórmula
  do §3, ↑/↓ ±16 px no `timeline-resizer`, duplo clique reseta. Linhas 48; rótulos com nome + tipo em 2 linhas e olho/cadeado só no
  hover. `layer-bar-*`, `kf-*`, `ruler`, `split` mantidos; keyframes descem para o pé do corpo do clipe (8 px, 3 px da borda).
- **`BeatLines.tsx`** — `audio-block` com fundo `--audio` 14 % e onda a 45 %; `beat-snap` igual.
- **`PropertiesPanel.tsx` / `ui/Section.tsx`** — seções com cabeçalho de 40 px, divisória em cima, **resumo na linha quando fechada**
  (ex.: "540, 1510 · 0°") e abertura por `grid-template-rows` (200 ms). Identidade da camada (ícone 32 px raio 10, nome, tipo e
  tempo, limpar seleção). Rodapé fixo: "Perguntar ao agente sobre a <camada>" (A) em pílula suave. "Gravar movimento" em pílula na
  seção Transformação (spec v1.5 §6.12).
- **`ui/Tabs.tsx`** — trilho segmentado com indicador que desliza (mede `offsetLeft/offsetWidth` da aba ativa; recalcula no
  `resize` e no fim da transição da coluna). Mantém `role="tablist"`, setas e `aria-selected`.
- **`ui/Popover.tsx`, `ui/Menu.tsx`, `ui/Tooltip.tsx`, `ui/Toast.tsx`, `ui/Modal.tsx`, `ui/Dialog.tsx`** — estados de entrada **e
  saída** (hoje só entrada): `data-state="open|closing"`, desmonta depois de `--dur-close`/`--dur-dialog-out`/`--dur-toast`. Toasts
  centrados embaixo, acima da linha do tempo. Paleta Ctrl+K a 12 vh do topo, itens em cascata.
- **`ui/IconButton.tsx`, `ui/Button.tsx`** — raio `--r-ctl`, `:active scale(.96)`; variante `pill`.
- **Novos do spec v1.5 já nascem com a pele**: `FloatingStrip.tsx` (§3 faixa), aba Agente (`AgentPanels.tsx`: cartão de status,
  pergunta, pedidos agrupados, rodadas com fases, prévia ao parar o mouse e caixa "Peça uma mudança…" no pé — a caixa só abre o
  rascunho do `RequestsUI`, não é chat), cursor do agente, vão, emenda e barra do clipe.

## 6. Fora de escopo

- Painéis encaixáveis/flutuantes (dockview), abas arrastáveis, "Window" e "Reset layout": precisa de pacote; v1.6+.
- Coluna de sessões/chat, compositor com menções, estante de mídia como coluna; o Inspector **não** vira só faixa flutuante.
- Temas do usuário (Paper/Night etc.), mascote, notificações do sistema, compartilhamento.
- Faixas com vários clipes por linha, raias de automação (72 px) e rampa de velocidade (o tamanho fica reservado em `--tl-lane-h`).
- Layout móvel (< 761 px) — continua o de hoje.
- Mudar a fonte da interface: segue Inter; a deles não entra.

## Decisões aprovadas (02/12)

O Mau aprovou o desenho e as duas decisões em aberto como recomendado:

1. **O palco é sempre escuro**, também no tema claro: o cartão do palco (`.center`) usa `color-scheme: dark`, então os
   tokens `light-dark()` resolvem para o valor escuro só ali dentro (nenhuma cor nova). O resto do Studio segue o tema.
2. **A coluna esquerda tem teto de 400 px**: `--left-w: clamp(280px, 34vw, 400px)`.

Plano de execução: `docs/superpowers/plans/2026-12-02-v15-planoD-pele.md`.

## 7. O que não deu para medir

- Mínimo e máximo de cada coluna (a tabela de tamanhos não foi achada no bundle) e o `--corner-reserve` do pé: usei 280–400,
  264–320 e 14 px.
- O desenho fino da timeline deles vem de outro módulo (canvas): cores por tipo de clipe, tamanho do losango de keyframe e o visual
  da faixa de 28 px não foram lidos; o raio 8 / 12 depende do tema deles.
- Se a pílula ativa do segmentado **desliza** ou só troca: não há transição no CSS medido; o deslizar de 160 ms é decisão nossa.
- Atrasos de tooltip (primeira vez × seguintes) e o tempo da barra do player sumir em ociosidade.
- Nenhuma captura de tela do app rodando: tudo foi medido em CSS/JS estático, sem comparar pixels.
