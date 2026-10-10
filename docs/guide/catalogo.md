# Motionlabs — Biblioteca de motion (catálogo completo)

> Referência do guia para agentes. O núcleo (`docs/AGENT_GUIDE.md`, `motionlabs guide`, MCP `motion_guide`) traz o
> fluxo obrigatório, as regras de qualidade e o formato essencial — leia-o antes. Leia esta referência quando for procurar a receita pronta certa e seus parâmetros: lista completa por categoria, receitas de componente e as v1.1.
> Abrir: `motionlabs guide catalogo` · MCP `motion_guide { "ref": "catalogo" }` · `docs/guide/catalogo.md`.

## Biblioteca de motion (`motion_catalog_search` / `motion_apply`)

Receitas prontas, testadas (zero avisos do lint) e parametrizáveis, que viram camadas e keyframes comuns — o
resultado fica editável. Seguem os princípios deste guia: nada linear em movimento, entradas 0.4–0.7 s expoOut/mola,
saídas 0.25–0.4 s expoIn, stagger em vez de tudo junto, overshoot só nas receitas "bouncy", transições que nascem de um ponto.

- **Buscar**: `motion_catalog_search {query?, category?, energy?}` (CLI `motionlabs catalog [busca] --category … --energy calma|média|intensa`)
  devolve id, nome, descrição, se **anima uma camada** ou **adiciona camadas**, e cada parâmetro com faixa e padrão.
- **Aplicar**: `motion_apply {dir, id, params?, scene?, layer?, at?}` (CLI `motionlabs apply <pasta> <id> --params '{…}' --scene N --layer <id> --at <s>`).
  - Receitas que **animam uma camada** (marcadas *) exigem `layer` (id) e mesclam keyframes, efeitos e máscaras nela
    (substituem só keyframes do mesmo caminho dentro do intervalo novo). `at` = segundos da camada.
  - As demais **adicionam camadas** à cena (`at` = segundos da cena). Fundos entram atrás de tudo; transições ficam no fim
    da cena e as de duas partes (`flood-contract`, `iris`, `match-cut`) também colocam a segunda parte no início da próxima cena.
  - Parâmetros fora da faixa são recusados com a mensagem do campo. Depois de aplicar: `project_lint` e `render_stills`.

| categoria | receitas (* = anima uma camada existente) |
|---|---|
| entrada | *rise-mask, *pop-spring, *slide-blur, *scale-in-soft, *wipe-reveal, *line-draw (vector), *flip-in, *drop-bounce, *blur-in, *stretch-in, *spin-in |
| saida | *exit-up, *fade-shrink, *wipe-out, *exit-down, *exit-blur, *punch-out, *slide-out |
| enfase | *pulse-loop, *float-loop, *shake, *glow-pulse, *glitch-hit, *heartbeat, *spin-loop, *breathe, confetti-rain, confetti-cannons, burst-celebrate, *sparkle-highlight, sticker-badge-spin, ticker-band |
| texto | text-rise-letters, text-word-by-word, typewriter-cursor, kinetic-stack, counter, highlight-sweep, blur-tracking-in, text-blur-exit, selector-wave, karaoke-words, color-per-word, focus-pull, split-center, headline-swap, word-pop, shine-sweep, lower-third-credit, captions-styled, circular-badge-text, text-along-wave, text-on-arc-reveal, title-sheen, word-swap |
| transicao | circle-cover, bar-cover, stripes-cover, flood-contract, iris, push, whip, zoom-through, match-cut, starfield-warp, blinds, clock-wipe, shape-morph, doors, *clip-crossfade, *dip-to-black, *whip-cut, *cut-on-beat, *zoom-through-screen |
| camera | *push-in, *ken-burns, *whip-pan, parallax-layers, *orbit, *dolly-in, *handheld, *crash-zoom, camera-push-in, camera-whip-pan, camera-parallax-pan |
| ui | cursor-click, toast, toggle, button-press, card-stack, click-ripple, code-typing, cta-button-click, ios-notification-card, price-tag-drop, phone-mockup, phone-in-hand, before-after-slider, loader-spinner, demo-cursor-tour, ui-panel-3d, card-flip-3d, depth-stack, cta-bounce, prompt-typing |
| dados | bar-grow, line-draw-chart, ring-progress, stat-counter, route-map, pie-chart, audio-waveform, stat-ring-counter, countdown-launch, timeline-steps, progress-goal, bar-to-cta, chart-delta-callout |
| logo | *logo-draw-fill (vector), *burst-reveal, *mask-reveal, *logo-blur-scale, *logo-light-sweep, logo-sting-end |
| fundo | gradient-shift, floating-shapes, grid-dots, flow-field-bg, starfield-bg, bokeh-bg, mesh-gradient-bg, waves-bg, halftone-bg, ascii-bg, dot-grid-bg, blob-bg |
| cena | hook-kinetic, product-hero, product-3d-hero, phone-3d-hero, feature-grid, cta-final, review-card-proof, comparison-columns, social-proof, signature-end, testimonial-quote, testimonial-rich, hook-question-answer |

- `camera-*` adicionam uma **câmera 2D real** (move a cena inteira): textos e logos que devem ficar parados na tela
  precisam de `parallax: 0`. `camera-whip-pan` liga `motionBlur` na câmera. As outras receitas de câmera (*push-in, *orbit…)
  animam só a camada escolhida.
- **Tamanho do texto nas receitas de texto** (`text-rise-letters`, `word-pop`, `headline-swap`, `highlight-sweep`,
  `typewriter-cursor`, `text-word-by-word`, `blur-tracking-in`…): `size: 0` (padrão) = **automático** — o tamanho de
  projeto da receita (o px da descrição, num quadro de 1080) e, no 9:16, **nunca abaixo do tamanho de título** (8% da
  altura, 154 px). No quadro alto, uma frase longa **quebra em 2–3 linhas equilibradas** (sem palavra sozinha numa linha)
  antes de encolher; as suas quebras (`
`) valem enquanto couberem nesse tamanho. Um `size` explícito vale como passado
  (e também quebra linhas no 9:16 em vez de encolher). Legendas (`karaoke-words`) e texto em curva (selo, arco) seguem
  o mínimo de leitura, não o de título; no arco use títulos curtos no 9:16.
- Receitas de **componente** (`cta-button-click`, `lower-third-credit`, `phone-mockup`…) colocam um componente embutido:
  os parâmetros são os do componente, mais `posX`/`posY` (fração do quadro), `fit` (tamanho máximo) e `length` (duração).
  `countdown-launch` corre um segundo real por número (a contagem leva `from` + 1 s). **Sem `length`** a camada vai até
  o fim da cena e o fim (o "JÁ!" — ou, sem `go`, o último número / o relógio) **fica na tela até o fim da camada**,
  sem sair (corte ou transição para a próxima cena); é o parâmetro `hold`, que a receita liga sozinha.
  **Com `length`** a instância tem essa duração e a contagem estica para preenchê-la (passe `hold: true` para manter um
  segundo por número e segurar o fim). `mode: "clock"` vira relógio de lançamento em
  4 cards (`clock: "02:14:30:05"` = DD:HH:MM:SS, `from` = quantos segundos correm, nomes em `units`); `ring: false` tira
  o anel e `goColor` pinta o "JÁ!" (vazio = cor do anel) — não pinte o anel da cor do fundo para escondê-lo.
  A linha de baixo do relógio diz "FALTAM 2 DIAS" (dias do `clock`); **passe `date` quando o briefing tiver a data**
  ("FALTAM 2 DIAS · 24/10") — a receita nunca inventa uma data (`daysLabel: false` = só a data). Relógio, anel e "JÁ!"
  **respiram em loop até o último quadro** e, no 9:16, o conjunto ocupa ~90% da largura: nada fica parado > 1 s sem você pedir.
- **Vivos por padrão** (blind round 4, "nada principal parado > 1 s"): `testimonial-rich` empurra o card (1,00→1,06) e o faz flutuar o tempo
  todo, o autor entra ~0,8 s depois do marca-texto, as estrelas dão "pop" em onda e, **sem `counter`**, um selo "★★★★★ 5,0" (do `rating`)
  entra embaixo do card (com número, ele conta); `bar-grow` mostra o valor da maior
  barra contando de 0 até ele com o mesmo início, duração e easing do crescimento dela e a barra destacada respira depois (o número é o de `values` como está: use os valores da peça;
  barras só ilustrativas ou número já no título = `counter: false`; `prefix`/`suffix` decoram o número); `cta-bounce` já pulsa até o último quadro (`keepAlive`).
- **Receitas v1.1 com os recursos novos por padrão** (use-as em vez de montar à mão):
  - `ui-panel-3d` — painel de interface inclinado em 3D (null com `rotationX/rotationY/z`, painel e textos como filhos), vindo
    de z alto com expoOut e girando devagar depois (keyframe `continuous`), borda neon `edgeGlow` (`tilt`, `tiltX`, `glow`, `glow2`).
    Com `html` (+ `css`) o painel mostra a **sua tela em HTML** no lugar do título: ocupa o painel inteiro, com os cantos
    recortados, e gira em 3D com ele. As notas da receita dizem o tamanho em px para desenhar (ex.: 907×862 no 9:16).
  - `card-flip-3d` — card que chega do fundo e vira 0 → 180° em `at` s trocando `front` por `back` (o verso é desenhado certo).
  - `depth-stack` — cards empilhados em z (`items` "A|B|C"); um a um o da frente avança para a câmera e sai, a pilha anda.
  - `title-sheen` — título que sobe e é atravessado uma vez por um `sheen` (use cor que não seja branco puro: a luz soma).
  - `cta-bounce` — botão que entra com `ease.back(2.5)` e, no `click`, afunda e acende com `bloom`.
  - `word-swap` — frase fixa (`lead`) com a palavra de destaque trocando no lugar (`words` "cria|edita|publica"), animador `swap`.
  - `prompt-typing` — caixa de prompt com borda luminosa, texto digitado com cursor (`typing`) e o trecho `highlight` em
    texto rico (`spans`); o botão de enviar pula no fim.
  - `product-3d-hero` — produto 3D (camada `model`) entrando com a câmera 3D (dolly de longe) e girando devagar até o último
    quadro, luz de recorte (`rimColor`), sombra de contato e nome/apoio embaixo. Sem arquivo: forma pronta `shape`
    (frasco, lata, caixa, esfera, joia, anel) com `productColor`, `accentColor`, `finish`; ou `asset` = id de um .glb/.obj
    importado. `spin` (graus até o fim), `tilt`, `entry`, `reflection` (reflexo no chão; dobra o custo do modelo).
  - `phone-3d-hero` — celular 3D de verdade (forma pronta `celular`: corpo arredondado, vidro, ilha, câmera traseira) com a
    **tela viva**: `screen` = id de uma composição 564×1204 desenhada na tela a cada quadro (vazio = um app de exemplo
    que se monta e não congela). Mesma entrada de câmera, giro (`turn`, sempre dentro de ±70°: a tela sempre lê), luz de
    recorte, brilho no chão (`floor`) e nome/apoio embaixo. Cores: `bodyColor`, `frameColor`, `accent`, `rimColor`.
    Use no lugar de mockup de mão ilustrada.
- Cada receita tem uma prévia animada (WebP ~2 s, 270 px) que `motion_catalog_search` devolve em `preview` quando existe.

Exemplo: título que sobe da máscara e sai para cima, sobre um fundo vivo:

```jsonc
// motion_apply {dir, id: "gradient-shift"}
// motion_apply {dir, id: "text-rise-letters", params: {"text": "Lançamento", "exit": true}, at: 0.2}
// motion_apply {dir, id: "circle-cover", params: {"color": "#FF5A36", "x": 0.5, "y": 0.7}}   → a próxima cena começa com fundo #FF5A36
```

**Projetos prontos** (`examples/projects/`, gerados por `scripts/templates.ts`): lançamento de produto, app (celular
com tela animada), depoimentos, promoção com contagem, reel na batida, citação cinética, evento e vinheta de logo —
9:16 e, quando faz sentido, 1:1/16:9. No editor: **Novo → Projeto pronto** (abre como cópia não salva). Para agentes:
copie a pasta e edite (os textos têm nomes como "Título", "Marca", "Tagline"; componentes têm parâmetros).

## Momentos premiados e "anúncio mobile"

Receitas tiradas de cenas que tiraram 8,5+ em avaliações às cegas (use-as em vez de remontar à mão):
- `bar-to-cta` — barras nascem; no fim da cena a barra destacada (`highlight`, -1 = a maior) cresce até cobrir o quadro e vira o
  fundo da cena seguinte (cor = `accent`), onde a `cta` entra (vazia = só o fundo). Duas partes: precisa de uma cena seguinte; ponha o
  conteúdo dela DEPOIS da receita (camadas novas ficam por cima do fundo). `length` = duração do crescimento.
- `chart-delta-callout` — barras com cota entre `from` e `to` (padrão: primeira → última): linha de referência, colchete que sobe com a
  barra de chegada e rótulo "+N" que conta na MESMA janela dessa barra (`percent: true` = "+N %"; `prefix`/`suffix` decoram). Use os
  valores da peça: o número é a diferença exata de `values`.
- `hook-question-answer` — a `question` está inteira no quadro 0 e a última palavra é trocada no lugar por `answer` (a partir de
  `swapAt`, ~1,4 s, até ~2,2 s) com sublinhado; o conjunto empurra devagar o tempo todo. `font`/`size` ajustam o tipo.
- `reveal-pullback` — "o caos era a tela do celular": a cena começa cheia de cartões empilhados e girados (`items`, separados por `|`);
  em `at` a câmera recua (`length`) e o caos encolhe até ser a tela de um `phone-frame`, que assenta no centro (`y`); com `tidy` os cartões se
  organizam em coluna. Ocupa a cena inteira (≥ ~2,5 s); título/legenda entram depois do recuo, acima ou abaixo do aparelho.
- `object-through-cuts` — uma moeda (`object: coin`, `symbol`) ou um `icon` acelera até a pose do corte (`cutX/cutY`, `zoom`, `spin`) e a cena
  seguinte o continua da MESMA posição, tamanho e ângulo (`toX/toY` = destino; `hold`, `exit`). Para um 2º/3º corte, aplique de novo na cena
  seguinte com `from` = o `to` anterior, `intro: false`, `exit: handoff` e `hold` = duração da cena − 2 × `lead`.
- `icon-match-cut` — match cut por ícone (variante do `match-cut`, que só faz forma lisa): o ícone cresce e gira até o lugar do selo/botão da cena
  seguinte (`x/y/size`) e, no corte, um disco (`badge`) desabrocha atrás dele — a estrela vira o selo. Deixe o lugar livre nos primeiros 0,5 s da cena seguinte.
- **Anúncio mobile**: a busca `motion_catalog_search { query: "anúncio mobile" }` (CLI `motionlabs catalog "anúncio mobile"`) devolve a
  coleção de receitas para anúncio de app no celular (9:16): as três acima, `phone-in-hand`, `phone-mockup`, `zoom-through-screen`,
  `cta-bounce`, `countdown-launch`, `testimonial-rich`, `ios-notification-card` e as de momentos (`reveal-pullback`, `object-through-cuts`,
  `icon-match-cut`). É uma tag, não uma categoria: as abas e o `category` do catálogo não mudam.
