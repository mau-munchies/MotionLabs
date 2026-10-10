# Studio novo — proposta da fase 1 (cara e marca)

Para: Mau e o time. Base: [PLANO-STUDIO.md](PLANO-STUDIO.md) (fase 1 aprovada, começa **depois do lançamento da
v1.1**). Proposta, mocks e o andamento da implementação (status logo abaixo).

**Decidido pelo Mau (09/10, sobre o mock):** (a) ferramentas de criação na barra sobre o palco; (b) Inspector com abas
**Design · Animação**; (c) o M novo com o keyframe no vale + favicon. Implementação nas 5 etapas da seção 5.

**Status (10/10/2026, passagem para a v1.2):**
- **Etapa 1 (tokens) — FEITA.** `src/editor/styles.css` tem um bloco único de tokens `light-dark()`; os nomes antigos
  (`--bg`, `--panel`, `--line`, `--accent-2`…) são aliases até a etapa 5. Os 45 hex soltos viraram tokens, e foram
  removidos os fallbacks `var(--x, #hex)`. Um deles escondia um bug: `--border` não existia e pintava `#2a3142` também
  no tema claro. As 18 cores de conteúdo foram para `src/editor/contentDefaults.ts`.
- Teste `tests/unit/editor-tokens.test.ts`: barra hex/rgb fora do bloco, `var()` para token inexistente e regra de tema
  escuro duplicada, e recalcula a tabela de contraste.
- Verificação da etapa 1: tsc limpo; vitest verde; e2e 81/82 no conjunto, e o `parent-lag` que faltou passa sozinho
  (é intermitente sob carga: o `expect.poll` lê `layers[1]` antes de o projeto reabrir); regressão 505/0. O layout não
  mudou.
- QA visual: `node scripts/qa/studio-shots.mjs <saída> <rótulo> [projeto.motion]` (Studio rodando) captura o editor
  vazio, com projeto e camada selecionada, e com o modal de exportar, em claro e escuro, a 1440 e 1100 px. Rode antes e
  depois de cada etapa.
- **Etapa 2 — FEITA (Astra, 10/10).** Primitivas em `src/editor/ui/`, diálogos Promise, avisos, ícones,
  galeria de desenvolvimento `/?ui=kit`, teclado/foco e helper e2e. Typecheck, 1335 unitários, 91 e2e e
  regressão 505/0/0 aprovados; capturas em `exports/studio-phase2/`. Sem pacotes novos.
- **Etapas 3–5: a fazer**, na ordem da seção 5.

**Abrir os mocks** (HTML estático, sem servidor — clique duas vezes):
- [docs/mocks/studio-fase1.html](mocks/studio-fase1.html) — o workspace com um celular 3D selecionado. Funciona: tema
  (botão da lua; `?tema=escuro` ou `?tema=claro` na URL), menu do nome do projeto → "Novo projeto" (diálogo no lugar
  do `confirm`), "Capturar quadro" (toast), seções do Inspector (clique; Alt+clique = todas), arrastar o rótulo dos
  campos numéricos (Shift ×10, Alt ×0,1), tooltips com atalho.
- [docs/mocks/studio-fase1-componentes.html](mocks/studio-fase1-componentes.html) — todos os componentes e a marca,
  claro e escuro lado a lado, em todos os estados.

Os mocks usam exatamente os tokens propostos ([mocks/tokens.css](mocks/tokens.css)) e os componentes
([mocks/ui.css](mocks/ui.css), [mocks/mock.js](mocks/mock.js)) — servem de referência visual e de comportamento para a
implementação. Nenhum código do HyperFrames foi copiado (só estudado), então esta fase não exige NOTICE; se a
implementação copiar algo, entra a atribuição do PLANO.

## Em uma olhada

| | Hoje | Proposta |
|---|---|---|
| Cores | `:root` e `[data-theme=dark]` duplicados; 45 hex soltos no resto do `styles.css` | **uma** lista de tokens, cada cor `light-dark(claro, escuro)`; teste barra hex fora dela |
| Contraste | `--muted` sobre `--bg` = 4,27:1 (abaixo do AA); bolinha "salvo" 2,85:1, "não salvo" 2,28:1 | todos os pares medidos ≥ 4,5:1 (texto) e ≥ 3:1 (ícone/gráfico), nos dois temas |
| Cabeçalho | 2 faixas, 113 px (marca + projeto + salvar/exportar; arquivo + desfazer + 11 ferramentas) | **1 faixa de 48 px**; as ferramentas de criação vão para a barra do palco |
| Painéis | colados, separados por linhas | cartões sobre a casca, com vão de 6 px; abas no topo de cada cartão |
| Diálogos | 11 `prompt/confirm/alert` nativos | diálogo próprio (Promise) e toasts |
| Ícones | 40 traços próprios + glifos Unicode (× ✕ ◇ ◆ ● ♪ ▸ ▾ ⚠ ★ ↔) | só o nosso `Icon` (+13 traços novos), sem biblioteca |
| Marca | M num quadrado; favicon vazio (`data:,`); título "Motionlabs" | M cujo vale é um keyframe, favicon SVG, wordmark + selo, título com projeto e estado |

## 1. Tokens — claro e escuro numa fonte só

Cada cor é declarada **uma vez**, como `light-dark(claro, escuro)`. O tema continua sendo `data-theme` na raiz
(`theme.ts` já faz isso); o CSS só troca o `color-scheme`, e o navegador resolve cada cor onde ela é pintada:

```css
:root { color-scheme: light; }
:root[data-theme="dark"] { color-scheme: dark; }
:root { --surface: light-dark(#FFFFFF, #19191E); /* … */ }
```

Ganho prático: um bloco pode fixar o tema só para ele (`.scheme-dark { color-scheme: dark }` — o palco escuro no tema
claro, a folha de componentes lado a lado). `light-dark()` existe no Chrome/Edge 123+, Firefox 120+ e Safari 17.5+; o
export roda no Chrome, então o canvas não é afetado.

**Neutros grafite** (levemente frios, para combinar com o violeta) e o **acento violeta Motionlabs** que já usamos:

| token | claro | escuro | uso |
|---|---|---|---|
| `--shell` | `#F2F2F5` | `#111114` | casca do app, atrás dos cartões |
| `--surface` | `#FFFFFF` | `#19191E` | cartões (painéis, linha do tempo) |
| `--inset` | `#F6F6F9` | `#212127` | campos, abas ativas, segmentados |
| `--raised` | `#FFFFFF` | `#25252C` | menus, popovers, tooltips, toasts, diálogos (+ `--shadow-pop`) |
| `--stage` | `#E9E9EF` | `#0C0C0F` | fundo do palco (com grade de pontos) |
| `--text` | `#1C1B22` | `#EDECF2` | texto principal |
| `--text-2` | `#45444F` | `#CAC8D3` | texto secundário (linhas de lista, seção fechada) |
| `--muted` | `#676574` | `#A09DAD` | rótulos, metadados (≥ 4,5:1 em toda superfície) |
| `--off` | `#8B8996` | `#73707F` | **só** controle desativado (≥ 3:1) |
| `--border` / `--border-strong` | `#E3E3EA` / `#CFCFD9` | `#2B2B33` / `#3B3B45` | separadores / contorno de botão secundário |
| `--hover` / `--press` | `--text` a 6% / 11% | idem | estados: lavagem do texto, funciona sobre qualquer superfície |
| `--accent` | `#7055E8` | `#A38AFA` | botão primário, toggle ligado, slider, foco de campo |
| `--accent-hover` | `#5F45D8` | `#B6A2FF` | hover do primário |
| `--on-accent` | `#FFFFFF` | `#170F2E` | texto sobre o acento |
| `--accent-ink` | `#5A3ED2` | `#B4A0FF` | texto/ícone violeta numa superfície; anel de foco (`--ring`) |
| `--accent-soft` / `--accent-line` | `#EEEAFE` / `#D6CCFB` | `#2A2340` / `#4B3E72` | fundo de item ativo/ligado / sua borda |
| `--selection` | = `--accent` | = `--accent` | caixa de seleção no palco, clipe selecionado |
| `--playhead` | = `--text` | = `--text` | agulha da linha do tempo — diferente do clipe selecionado |
| `--kf` | `#B0761A` | `#E8BF6A` | keyframes (losangos, valor animado) — o âmbar que já usamos |
| `--ok` / `--warn` / `--danger` | `#23845B` / `#9A6410` / `#C2384A` | `#5FC497` / `#E3B25B` / `#F28C99` | status; `--danger-soft` `#FDECEE` / `#3A2228` |

Fora das cores (valor único): raios 4 / 6 / 10 / 14 px; alturas de controle 24 / 28 / 32 px; vão entre cartões 6 px;
Inter (já vem no projeto) com números tabulares nos campos e JetBrains Mono no tempo; tamanhos 10 / 11 / 12 / 13 / 15 /
18 px; movimento ≤ 220 ms (`--ease` = `cubic-bezier(.22,1,.36,1)`; hover 140, abrir 120, fechar 90, expandir 160);
popups entram de opacidade 0,8 e escala 0,97 (nunca de 0); `prefers-reduced-motion` zera tudo. A troca de tema abre um
círculo a partir do botão (View Transitions, nativo do navegador; sem animação com movimento reduzido).

**Contraste medido** (WCAG 2, por script — não a olho):

| par | mínimo | claro | escuro |
|---|---|---|---|
| `--text` sobre `--surface` / `--shell` / `--raised` | 4,5 | 17,08 / 15,29 / 17,08 | 14,91 / 16,05 / 12,96 |
| `--text-2` sobre `--surface` / `--inset` | 4,5 | 9,58 / 8,88 | 10,60 / 9,69 |
| `--muted` sobre `--surface` / `--shell` / `--inset` | 4,5 | 5,69 / 5,09 / 5,28 | 6,61 / 7,11 / 6,04 |
| `--off` sobre `--surface` / `--inset` | 3 | 3,43 / 3,18 | 3,63 / 3,32 |
| `--on-accent` sobre `--accent` / `--accent-hover` | 4,5 | 5,06 / 6,31 | 6,62 / 8,39 |
| `--accent-ink` sobre `--surface` / `--accent-soft` / `--shell` | 4,5 | 6,88 / 5,84 / 6,15 | 7,85 / 6,66 / 8,45 |
| `--accent` sobre `--surface` / `--shell` (gráfico) | 3 | 5,06 / 4,52 | 6,32 / 6,80 |
| `--kf` sobre `--surface` / `--inset` (gráfico) | 3 | 3,85 / 3,57 | 10,08 / 9,22 |
| `--ok` / `--warn` / `--danger` sobre `--surface` | 4,5 | 4,64 / 4,99 / 5,31 | 8,20 / 8,99 / 7,49 |
| `--text` sobre `--stage` | 4,5 | 14,13 | 16,63 |

**Teste contra hex solto** (`tests/unit/editor-tokens.test.ts`): lê `src/editor/**/*.{css,tsx}` e falha em qualquer
`#hex`, `rgb()` ou `hsl()` fora do bloco de tokens. Exceções explícitas: (a) **cores de conteúdo** — as 18 cores dos
`.tsx` de hoje são todas padrões do projeto (cor inicial de um efeito, traço, destaque de texto), não de interface:
passam para um `src/editor/contentDefaults.ts` permitido; (b) sombras com `rgb(0 0 0 / x)` dentro dos tokens. O teste
também confere a tabela acima (recalcula os contrastes a partir do CSS), para que uma troca de cor que derrube o AA
quebre o vitest.

Nomes: os atuais viram os novos sem mudar o sentido — `--bg`→`--shell`, `--panel`→`--surface`, `--panel-2`/
`--input-bg`→`--inset`, `--line`→`--border`, `--accent-2`→`--accent-hover`, `--canvas`→`--stage`, `--track`/
`--track-line`→ derivados de `--accent` com `color-mix`, `--dot` → derivado de `--text`. `--kf`, `--danger`, `--accent*`
continuam.

## 2. Componentes de UI (feitos à mão, sem pacote)

O HyperFrames usa Base UI (pacote npm) para menu, popover, tooltip e abas; nós escrevemos os nossos. Ficam em
`src/editor/ui/`, um arquivo por componente; as primitivas que já existem em `ui.tsx` (`Modal`, `Section`,
`NumberField`, `ColorField`) migram para lá. Três ganchos fazem a parte difícil uma vez só: `useDismiss` (Esc e
clique fora), `useRovingFocus` (setas/Home/End em listas e abas) e `useFocusTrap` (diálogo); popups vão para um
`#overlay-root` e se posicionam por `getBoundingClientRect` com virada quando não cabem.

| componente | o essencial | comportamento obrigatório |
|---|---|---|
| **Button** | `variant` primary · secondary · ghost · danger; `size` sm 24 · md 28 · lg 32; `icon`, `loading` | foco visível (anel `--ring`); desativado continua recebendo hover para o tooltip explicar o porquê |
| **IconButton** | quadrado, sem borda; `on` (estado ligado) | `aria-label` obrigatório (o tipo exige); sempre com Tooltip |
| **Tooltip** | texto + atalho (`kbd`) | abre em 400 ms, troca instantânea entre vizinhos por 300 ms; some ao clicar; nunca bloqueia o ponteiro |
| **Menu** | itens com ícone, atalho, separador, cabeçalho, item de perigo | abre com foco no 1º item; setas, Home/End, letra pula para o item; Esc/clique fora fecha e o foco volta ao gatilho |
| **Popover** | painel ancorado (cor, ajustes rápidos) | igual ao menu para fechar; foco no 1º controle |
| **Tabs** | `role=tablist`, painel associado | tabindex itinerante; setas trocam de aba |
| **Toggle** | switch (`role=switch`) e segmentado (`aria-pressed`) | Space não vaza para o atalho de reproduzir |
| **NumberField** | rótulo arrastável, unidade, keyframe ao lado | arrasto no rótulo (Shift ×10, Alt ×0,1), ↑/↓; confirma no Enter, ao sair ou num passo; texto inválido = borda vermelha e mensagem, **sem** confirmar; valor animado em `--kf` |
| **Toast** | ok · info · erro, com ação opcional ("Desfazer", "Mostrar", "Tentar de novo") | `aria-live=polite`; some em 5 s, o de erro fica até fechar; no máx. 3 empilhados |
| **Dialog** | `await dialog.confirm({...})`, `await dialog.prompt({...})`, `dialog.alert({...})` → Promise | `role=alertdialog` quando destrutivo; foco preso; Enter confirma, Esc cancela; foco volta ao gatilho; validação inline no prompt |

**Os 11 `prompt/confirm/alert` de hoje** (a contagem de "9" juntava os dois de cada arquivo):

| onde | hoje | vira |
|---|---|---|
| `actions.ts:311`, `NewProjectDialog.tsx:37`, `OpenDialog.tsx:18` | `confirm` descartar alterações | diálogo "Descartar as alterações?" com **Salvar e continuar** · Cancelar · Descartar (perigo) — um só, reaproveitado |
| `actions.ts:344` | `prompt` nome do projeto | diálogo com campo (nome sugerido, selecionado) |
| `actions.ts:352` | `confirm` sobrescrever | diálogo "Já existe um projeto com esse nome" · Sobrescrever (perigo) |
| `actions.ts:364` | `alert` erro ao salvar | toast de erro persistente com "Tentar de novo" |
| `CompositingPanels.tsx:338`, `:577` | `alert` não dá para precompor / criar componente (lista) | diálogo de aviso com a lista e um botão "Selecionar as camadas que faltam" |
| `CompositingPanels.tsx:581` | `prompt` nome do componente | diálogo com campo e validação inline (letras, números, ponto, hífen) |
| `ComponentDefDialog.tsx:169`, `:170` | `confirm` excluir definição (com/sem instâncias) | diálogo de perigo; com instâncias, o texto diz quantas camadas viram composição |

**Glifos Unicode → ícones** (`Icon` ganha 13 traços: `capture`, `more`, `search`, `alert`, `info`, `music`, `phone`,
`vector`, `component`, `fit`, `null`, `light`, `wand`; mesmo traço 1,65–1,7 e cantos redondos dos 40 de hoje):
`✕` (9×) e o `×` de fechar → `close`; `◇`/`◆` (8×) → `diamond` vazio/cheio em `--kf`; `▸`/`▾` → `chevron`/`down`;
`♪` → `music`; `⚠` → `alert`; `●` (4×, marcadores de "ativo") → selo `badge`; `★`, `↔` → ícone próprio por caso.
O `×` de medidas ("1080×1920") fica — é texto.

## 3. Cabeçalho, Inspector e estados vazios

**Cabeçalho, 48 px, uma faixa** (mock: topo do workspace):

```
[M] motionlabs Studio │ Lançamento do app ▾  ● Salvo há 2 min      ↶ ↷ 💾 │ ⚙ ? ☾ │ [⌖ Capturar quadro] [⤓ Exportar]
```
- Marca → nome do projeto (abre o menu: configurações, salvar como, baixar .zip, novo, abrir — o "Novo/Abrir/▾" da
  segunda faixa de hoje entra aqui) → estado de salvamento (bolinha `--ok`/`--warn` + texto; título do arquivo no hover).
- Desfazer/refazer/**Salvar** (botões-ícone; o Salvar mantém `data-testid="save"`), configurações do projeto, atalhos,
  tema (com a transição em círculo), **Capturar quadro** (salva o quadro atual em PNG em `exports/`, toast com
  "Mostrar"), **Exportar** (primário). O menu do projeto tem "Salvar como".
- As 11 ferramentas de criação vão para a **barra do palco** como botões-ícone com tooltip e atalho (V, T, R, E, P…),
  com "Mais" (⋯) para as raras; o cabeçalho de 113 px vira 48 + 40 dentro do palco, e o palco ganha ~25 px.
- `<title>`: `• Lançamento do app — Motionlabs Studio` (o `•` só com alteração não salva).

**Inspector:** cabeçalho do cartão com abas **Design · Animação** (Animação reúne entrada, saída, texto animado,
trajetória e expressões, que hoje vêm no fim da mesma lista) e ⋯ (duplicar, precompor, criar componente, excluir); embaixo, a
identidade da camada (ícone do tipo + nome + "Modelo 3D · forma pronta"). Seções **recolhíveis** (27 títulos de seção
em uso hoje):
- o título inteiro é o botão (`aria-expanded`); ações da seção (+ efeito, + máscara) ficam à direita, como botões irmãos;
- abertas por padrão: Transformação e a seção do tipo da camada; vazias (Efeitos 0, Máscaras, Expressões) começam
  fechadas e mostram a contagem num selo;
- o estado fica guardado por tipo de camada + seção (localStorage); Alt+clique abre/fecha todas;
- seção fechada usa `--text-2`; chevron gira em 160 ms.

**Estados vazios** — padrão único: ícone em ladrilho violeta suave, uma frase em negrito, uma linha de ajuda, no
máximo uma ação:

| lugar | hoje | proposta |
|---|---|---|
| Palco sem camadas | "Dê movimento à sua ideia." + Adicionar texto / Importar | mantém (é a voz da marca) — só troca o desenho por ícone |
| Lista de camadas | "Tudo começa com uma camada" | **Nenhuma camada** · "Escolha uma ferramenta ou arraste um arquivo para o palco." · [+ Texto] |
| Inspector sem seleção | "Cada detalhe, do seu jeito." | **Nada selecionado** · "Clique numa camada no palco ou na lista. Shift soma à seleção." (+ a dica do 1º keyframe, como hoje) |
| Linha do tempo | "Suas camadas e keyframes aparecem aqui." | mantém, com o ícone `layers` |
| Efeitos / Máscaras / Expressões | (sem texto) | **Nenhum efeito** · "Desfoque, brilho, sombra e mais — aplicados por cima da camada." |
| Abrir projeto | "Nenhum projeto salvo ainda." | **Sem projetos salvos** · "Comece de um modelo pronto ou do zero." · [Novo projeto] |
| Novo projeto, sem modelos | caminho interno (`examples/projects…`) | "Nenhum modelo encontrado" — o caminho vai para o tooltip |

## 4. Marca

- **Logo M:** quadrado violeta (`#7055E8`, raio 9/32) com um M branco de traço redondo cujo **vale termina num
  losango — um keyframe**: o que o produto faz, no próprio nome. Versão mono (cor do texto sobre a superfície) para
  documentos. Fica em `Icon.tsx` (`BrandMark`) como SVG inline; a cor da marca é fixa (`--brand-violet`), nunca um
  token de interface.
- **Favicon:** `public/favicon.svg` (e `<link rel="icon" type="image/svg+xml">` no `index.html`, no lugar do `data:,`
  de hoje). Em 16 px o losango some, então o favicon usa o M sem ele e com traço mais grosso (ver a folha de marca).
- **Wordmark:** "motionlabs" em Inter 750, minúsculo, entreletra −0,035 em, ao lado do selo "Studio" (cinza, não
  versal — hoje é "STUDIO" em 8 px).
- Fora: nada da marca HyperFrames/HeyGen (nome, logo, verde, gradiente, "Framey").

```svg
<!-- logo (≥ 24 px) -->
<svg viewBox="0 0 32 32"><rect width="32" height="32" rx="9" fill="#7055E8"/>
  <path d="M8.6 22.4V10.2l7.4 7.4 7.4-7.4v12.2" fill="none" stroke="#fff" stroke-width="2.7" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="m16 18.9 2.5 2.5-2.5 2.5-2.5-2.5Z" fill="#fff"/></svg>
<!-- favicon (16 px) -->
<svg viewBox="0 0 32 32"><rect width="32" height="32" rx="8" fill="#7055E8"/>
  <path d="M8 23V10l8 8 8-8v13" fill="none" stroke="#fff" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/></svg>
```

## 5. Implementação: 5 etapas, cada uma com e2e verde

Começa depois do lançamento da v1.1, num branch da v1.2. Uma etapa = um commit/PR revisável. **Todas** fecham com
`npm run typecheck`, `npm test`, `npm run test:e2e` (os 45 specs) e regressão 505/0 (a fase 1 não toca `src/render`,
então o canvas não muda), mais capturas de antes/depois em claro e escuro, a 1440 e a 1100 px.

O que o e2e de hoje amarra, e como cada etapa preserva:
- **Test ids e rótulos:** os 147 `data-testid` ficam. Ficam também os nomes acessíveis que os specs procuram: "+ Texto"
  (14×), "+ Retângulo" (13×), "Abrir" (11×), "Configurações do projeto" (6×), "Ativar tema claro/escuro", "Atalhos e
  ajuda", "Painéis do editor". Um botão que vira ícone mantém o `aria-label`.
- **Diálogos nativos:** 15 specs respondem aos diálogos nativos com `page.on('dialog', …)`. Quando eles virarem o
  nosso diálogo, viram um helper `answerDialogs(page, { prompt })` com a mesma semântica (prompt → preenche e confirma;
  confirm → confirma).
- **`getByRole('dialog')`:** os modais (exportar, atalhos) continuam `role=dialog`; só a confirmação destrutiva usa
  `alertdialog`.

**Etapa 1 — Tokens (sem mudar o layout).**
- `styles.css` ganha um bloco único de tokens com `light-dark()`. Os nomes antigos viram aliases dos novos, para as 493
  linhas seguirem funcionando.
- Os 45 hex soltos passam para tokens. As bolinhas do estado de salvamento passam a usar `--ok`/`--warn` (hoje dão
  2,85 e 2,28:1).
- As 18 cores de conteúdo vão para `src/editor/contentDefaults.ts`.
- Teste novo `tests/unit/editor-tokens.test.ts`: barra hex/rgb fora dos tokens e recalcula a tabela de contraste a
  partir do CSS.
- Risco: só visual. O QA compara as capturas.

**Etapa 2 — Componentes, diálogos, toasts e ícones.**
- `src/editor/ui/` recebe os 10 componentes e os 3 ganchos, mais um `#overlay-root`. `Modal`, `Section`, `NumberField` e
  `ColorField` migram para lá; o `ui.tsx` reexporta, para não mexer nos painéis agora.
- Os 11 `prompt/confirm/alert` são trocados. O contrato do diálogo para os testes: `data-testid` `dialog-input`,
  `dialog-ok`, `dialog-cancel`.
- `Icon` ganha os 13 traços novos, e os glifos Unicode são trocados.
- Comportamento testado em e2e, porque o projeto não tem jsdom e não entra pacote novo. Uma galeria interna, só em
  desenvolvimento (`/?ui=kit`), mais `tests/e2e/ui-kit.spec.ts`, cobrem:
  - menu: setas, Home/End, Esc e o foco voltando ao gatilho;
  - diálogo: Tab preso, Enter confirma, Esc cancela;
  - abas: setas trocam a aba;
  - toggle: Space no switch não dispara o play;
  - NumberField: arrasto, ↑/↓, texto inválido sem confirmar;
  - toast: some em 5 s, o de erro fica;
  - tooltip: atraso de 400 ms.

**Etapa 3 — Cabeçalho e barra do palco.**
- `TopBar` vira uma faixa de 48 px: a marca nova, o nome do projeto ▾ (menu com Configurações, Salvar como, .zip,
  **Novo projeto**, **Abrir**) e o estado de salvamento. À direita: Desfazer, Refazer, Salvar, Configurações, Atalhos,
  tema, Capturar quadro e Exportar.
- "Novo" e "Abrir" passam para o menu, mantendo `new-project-button` e o nome "Abrir". Os 16 usos no e2e passam por
  um helper `projectMenu(page, 'Abrir')`.
- **Capturar quadro** usa o mesmo caminho do export de PNG (página de render, resolução do projeto) e grava em
  `exports/` do projeto.
- As 11 ferramentas vão para a barra do palco, com os `aria-label` e test ids de hoje (`pen-tool`, `add-vector`,
  `add-procedural`, `add-component`, `add-camera`, `add-null`, `import`). Atalhos de teclado novos só onde não colidem
  com `shortcuts.ts`.
- Os painéis viram cartões sobre a casca. O layout móvel ("Painéis do editor") continua.

**Etapa 4 — Inspector.**
- Abas **Design · Animação**: em Animação ficam Animação de entrada, Animação de saída, Animação de texto, Trajetória
  e Expressões; o resto fica em Design.
- Identidade da camada no topo e menu ⋯ (duplicar, precompor, criar componente, excluir).
- As 27 seções ficam recolhíveis, lembradas por tipo de camada e seção, com Alt+clique para todas e selo de contagem
  nas vazias.
- Regra que protege o uso e o e2e: **uma ação que mira uma seção a abre** (adicionar efeito, máscara, expressão, abrir
  o gráfico). Os specs que tocam essas seções (`add-effect`, `add-mask`, `add-expression`, `open-graph`, "+ Entrada",
  "De desfoque") passam por um helper `inspectorSection(page, 'Efeitos')`, que troca de aba e abre a seção.

**Etapa 5 — Estados vazios, marca e limpeza.**
- Os textos da tabela da seção 3, o favicon SVG, o `<title>` com projeto e estado, e o `BrandMark` novo.
- Os aliases dos nomes antigos de token são removidos (o teste da etapa 1 passa a barrar o uso deles).
- Entrada no CHANGELOG 1.2.0 e a atualização do PLANO-STUDIO.
