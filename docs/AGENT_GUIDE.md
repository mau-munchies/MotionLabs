# Motionlabs — guia para agentes

Motionlabs transforma um **`project.json`** em vídeo MP4. Você (agente) escreve o JSON (direto ou via SDK),
revisa frames renderizados e exporta. O mesmo arquivo abre no editor visual para um humano ajustar.

**Como ler este guia.** Este arquivo é o **núcleo**: leia-o **inteiro** antes do primeiro vídeo. Os detalhes de cada
recurso (3D, HTML, áudio, componentes, todas as regras do lint…) estão em **referências por tema** — o *Índice* no fim
diz quando ler cada uma: `motionlabs guide <nome>` · MCP `motion_guide { "ref": "<nome>" }` · `docs/guide/<nome>.md`.

**O caminho:** briefing → storyboard com o que o gancho deve mostrar (`settings.hook`) e os números → monte copiando a
**estrutura** do **modelo v1.1** `examples/lancamento-app-v11.ts` (num projeto: `node_modules/motionlabs/examples/…`) —
não o estilo: crie identidade própria → `motionlabs review` / `project_review` a cada rodada até o crítico dizer
**pronto** (`ready`: 0 `warn`, nenhum sinal forte) → **conferência visual**: a tabela *O que derrubou a nota* olhando os
quadros → MP4. A nota do crítico não é a meta: sem ver pixels ela para em 8,0.

## Como acessar

| Você tem… | Use |
|---|---|
| ferramentas MCP `motionlabs` | `motion_guide`, `style_list`, `style_get`, `brand_kit_list`, `brand_kit_get`, `brand_kit_create`, `brand_kit_update`, `brand_kit_apply`, `project_create`, `project_reframe`, `asset_import`, `asset_generate`, `project_write`, `project_read`, `project_validate`, `project_lint`, `project_review`, `project_storyboard`, `motion_catalog_search`, `motion_apply`, `timeline_edit`, `procedural_list`, `procedural_test`, `procedural_add`, `component_list`, `component_preview`, `component_add`, `vector_from_svg`, `render_stills`, `render_video`, `render_wait`, `video_check`, `audio_generate`, `motion_presets`, `project_schema`, `project_history`, `timeline_query`, `layer_measure` |
| shell | `npx motionlabs styles/brand/init/reframe/assets/svg/catalog/apply/edit/procedural/component/audio/lottie/presets/validate/lint/review/storyboard/info/stills/render/check/measure/run/schema/guide` (+ `studio`, `serve`, `mcp`, `setup`, `connect`; veja `npx motionlabs help`) |
| um SVG (logo, ícone, ilustração do Figma) | `vector_from_svg {dir, file, fit?}` / `motionlabs svg <pasta> logo.svg --fit 520x560` → camada `vector` editável, centralizada no quadro (referência `vetor`) |
| TypeScript | num script Node, importe **tudo de `motionlabs/node`** — ele reexporta o SDK inteiro: `import { createProject, importAssets, writeProject, renderStills, renderVideo, project, scene, comp, layer, kf, ease, expr, path, fx, mask, v, textAnim, motion, transitions, svg, icon } from 'motionlabs/node'`. `motionlabs/sdk` é só a parte pura (builders, sem arquivos nem render; roda no navegador). Referência completa de cada função e opção em **`docs/SDK.md`** (gerada do código) |
| só HTTP | `npx motionlabs serve` → API em `http://127.0.0.1:5173/api` (referência `http`) |
| agente em outra máquina | MCP por HTTP (`npx motionlabs mcp --http`, token, `--root`) ou Docker — veja `docs/INTEGRATION.md` §4 |

**Armadilhas do SDK (e o que o SDK faz):** camadas empurradas em `cena.layers` **depois** de `scene()` (ex.:
`cena.layers.push(...transitions.stripes({…}))`) são posicionadas por `project()` com a duração da cena; erros de
validação dizem a **camada pelo nome** (`scenes[0].layers[3] "listras-1" · opacity: …`). Tamanhos: `v.rect`/`v.ellipse`
recebem o tamanho **inteiro**, `v.circle`/`v.ring`/`v.star`/`v.polygon` recebem **raio**. `transitions.panel(asset,
{ width, height })` recebe o tamanho do **quadro** e encaixa a imagem (`fit: 'cover'`). `importAssets(pasta, [{ file,
fontFamily, fontWeight }, …])` dá família/peso por arquivo (as opções do 3º argumento valem para todos).
**Tempos na CLI e no MCP** (`--at`, `--delta`, `--duration`, `--times`, `--every`; `at`/`delta`/`duration`/`times`/`every`
no `timeline_edit`, `motion_apply`, `render_stills` e `project_review`) aceitam a notação flexível, resolvida com o fps e
a grade de batidas do projeto: `2.4`, `"2.4s"`, `"f72"` (frames), `"b8"` (8ª batida de `settings.beat`), `"bar3"`,
`"b12+f3"` — ex.: `motionlabs apply <pasta> word-pop --at b8`, `motionlabs stills <pasta> --times 0,b4,b8`. Batidas sem
grade dão erro dizendo como criá-la (`motionlabs audio analyze --set-beat`). No SDK: `timeline({ fps, bpm }).t("b8")`.

## Fluxo de trabalho (siga sempre)

1. **Entenda a marca e o objetivo**: cores (hex), fontes, logo, produto, tom, formato (9:16 Reels/Stories, 16:9, 1:1, 4:5) e duração.
2. **Storyboard antes do JSON**: liste cenas com tempo, texto exato e o movimento de cada uma. Mantenha **4–8 cenas em 15 s**.
   Anote do briefing **o que ele pede no gancho** (ex.: "mão segurando o celular", o nome do app) e **os números** — um
   valor por coisa, igual em todas as cenas.
   Vídeo novo: STORYLINES.md (3, uma ousada) → CONCEITO.md → SPEC.md (todo adjetivo em número, ritmo a cada 1–2 s, BANNED); na entrega, GAPS.md (referência `direcao`).
   Se o humano usa o Studio, leia `editor_requests` antes de mexer (pedidos apontados por ele) e marque como feito ao terminar; enquanto ele trabalha, fique de plantão com `motionlabs requests <pasta> --wait` em segundo plano (referência `studio-agente`).
3. **Crie o projeto** (`project_create` / `motionlabs init`) e **importe assets** (`asset_import` / `motionlabs assets`). Guarde os ids retornados.
   Antes do primeiro render da sessão, rode `doctor` (MCP; CLI `motionlabs doctor`); se faltar algo, mostre o comando e pare (referência `projeto`).
4. **Monte o projeto inteiro** e grave (`project_write` / `writeProject`). Erros voltam com o caminho exato (`scenes[2].layers[0].props.fontSize`). Cada gravação cria um ponto de restauração (`project_history`) e o Studio aberto recarrega.
   Leia com `project_read`, grave com `baseVersion`; em `Recusado (conflict)` leia de novo e preserve o que a pessoa mudou (referência `studio-agente`).
   **Preencha `settings.hook`** com os nomes das camadas que mostram o que o briefing pede no gancho:
   `"hook": { "mustShow": ["Celular na mão", "Título"], "by": 1.5 }` (SDK: `project({ …, hook: { mustShow: [...] } })`).
   Sem ele o lint não tem como saber o que o gancho deve mostrar — `hook-missing` só confere o que está listado ali.
   Antes de animar à mão, procure uma receita pronta na **biblioteca de motion** (`motion_catalog_search` → `motion_apply`).
5. **Lint de motion** (`project_lint` / `motionlabs lint`): corrija os avisos (`warn`) antes de olhar frames — é instantâneo.
6. **QA visual obrigatório**: `render_stills` com `every: 0.25` nas cenas novas. **Olhe a imagem.** Corrija e repita (checklist abaixo).
   Antes de exportar, `project_lint` com `pixels: true` pega pops de 1 frame e flashes no corte que a folha de frames não mostra.
7. **Exporte** (`render_video`) e informe o caminho, o que foi decidido e o que ficou pendente (fontes substitutas, textos a validar).
   Formatos (`motionlabs render <pasta> [saida] --format …`, `renderVideo(…, { format })`, `render_video` com `format`):
   `mp4` (padrão, H.264 + trilha) · `webm-alpha` (VP9 **com transparência** — overlays para web/editores; o fundo
   `settings.background` não é pintado) · `mov-alpha` (ProRes 4444 com alfa, para Premiere/Final Cut/DaVinci; arquivo
   grande) · `png` (sequência num `.zip`; `--transparent` mantém o alfa) · `gif` (otimizado: 15 fps, 480 px de largura,
   paleta única — `--fps`/`--width` mudam; GIF e PNG não levam áudio). Overlay transparente = deixe o fundo vazio e
   exporte `webm-alpha`/`mov-alpha` (nada de retângulo de fundo cobrindo o quadro).
   **Tempo de render** (máquina de 4 núcleos): ~0,2 s por quadro em 1080×1920 com texto/vetor/HTML/3D,
   ~0,4 s com bloom/blur forte, até ~0,7 s com HTML + 3D + motion blur, e +~0,3 s por modelo 3D grande na tela — um vídeo
   de 15 s em 9:16 leva ~1,5–5 min.
   **Depois do MP4, leia o veredito do `video_check`** (`fix` = corrija antes de entregar; referência `revisao`).
   Planeje as iterações com `review`/`stills` (segundos) e deixe o MP4 para o fim.
   Render longo: `render_video` com `wait_seconds: 40` e depois `render_wait {job}` até terminar — nunca repita `render_video` enquanto ele renderiza; prévia rápida: `draft: true` (referência `render`).

> **Iteração rápida:** em vez de `lint` + `stills` separados, use **`project_review {dir}`** (MCP) /
> **`motionlabs review <pasta>`** (CLI): valida, roda o lint e devolve a folha de contato numa única subida do motor
> (padrão: 1 frame a cada 0,5 s, até ~24, **mais 0,1 s antes e 0,15 s depois de cada corte de cena** — onde aparecem
> quadro vazio, cobertura sem conteúdo e saída brusca). Regras desligam como no lint: `rules: {"pacing": false}` (MCP) / `--off pacing`
> ou `--only tiny-text,contrast` (CLI). Use `render_stills` só para olhar momentos específicos de perto.
>
> **Antes do MP4, o storyboard:** `project_storyboard {dir}` (MCP) / `motionlabs storyboard <pasta>` devolve a grade
> de cenas (tempos e a frase de cada uma), o mapa de batidas (quais cortes caem na batida) e 4 stills-chave (gancho, os
> dois momentos centrais, o último quadro). Confira contra o briefing — o que ele pede no gancho, a ordem, números
> coerentes, último quadro completo — e só então renderize.
>
> O `review` termina com o **crítico automático**: uma nota estimada para os 9 critérios de um avaliador de motion
> (gancho, herói, benefícios, métrica, transições, CTA, identidade, acabamento, aderência), os **3 mais fracos com a
> correção concreta** e uma pergunta por critério que se aplica, para responder olhando a folha. Cada critério parte de
> 8: defeito desconta, acerto que os avaliadores elogiam soma; a média **nunca passa de 8,0** — acima disso só os olhos
> decidem. Ele lê o projeto, não vê pixels: enquanto pedir "corrija os avisos e sinais fortes", faça a rodada seguinte
> nos critérios mais fracos; quando disser que o lint está limpo (`ready`), responda às perguntas com a folha aberta.

## Qualidade para Reels (leia antes de montar)

Vídeo curto vertical é julgado nos 2 primeiros segundos e no ritmo. Confira cada item antes de renderizar — o lint
avisa a maioria (`project_lint` / `motionlabs lint`); olhe também a folha de contato (`render_stills`).

| # | Regra | Como | Lint |
|---|---|---|---|
| 1 | **Gancho no 1º segundo** | algo já se mexe no frame 0; uma palavra/frase grande ocupando **60–80% da largura** | `text-scale` (info) |
| 2 | **Tipografia de impacto** | título em fonte display (tabela abaixo), peso alto, poucas palavras por vez | `text-scale`, `tiny-text` |
| 3 | **Nunca ≥ 1,2 s parado** | entradas em sequência, push-in lento no título (`scale` 1 → 1.05), câmera (`camera-push-in`) | `pacing` |
| 4 | **Sem quadro vazio** | o conteúdo cobre ≥ 8% da tela; a próxima peça entra antes da anterior sair | `empty-frame` |
| 5 | **Cortes e palavras na batida** | `settings.beat` + `onBeats`/`snapToBeat`; palavra única por batida em sequência é o efeito, não erro | `reading-time` (info na sequência) |
| 6 | **Transições com intenção** | uma família por vídeo (cobertura, máscara, zoom), 0,3–0,6 s, nascendo de um ponto | `crossfade-only`, `simultaneous-start` |
| 7 | **Paleta curta** | 2 cores + 1 de destaque; contraste ≥ 4,5:1 no texto | `contrast` |
| 8 | **Acabamento** | `texture.grain` (blend overlay), `light.leaks` (screen, 0,5–0,8), glitch nos golpes (efeito `fx.glitch({ times })` na camada ou procedural `fx.glitch` por cima) | — |
| 9 | **Final curto** | segure **0,6–1,5 s** parado no fim — menos acusa `final-hold`; 3,5 s ou mais quase parado acusa `static-ending` | `final-hold`, `static-ending` |
| 10 | **Revise antes do MP4** | `project_lint` sem avisos + `render_stills` olhando ritmo, vazios e legibilidade | todos |
| 11 | **Nunca mudo** | sem música do cliente, **depois de gravar o projeto** e nesta ordem: `motionlabs audio music <pasta> --style tech\|lofi\|corporate\|trap\|cinematic` (trilha sintetizada, sem licença, com batida e marcadores) → `audio beat-cuts <pasta> --apply` (cortes na batida; **muda a duração das cenas**, nunca abaixo do tempo de leitura; `--keep cta,3` fixa uma cena: id, nome ou número a partir de 1) → `audio sfx-auto <pasta>` (whoosh em cada cobertura, clique em cada toque); avulso: `audio sfx <pasta> pop --at <s>`. SDK: `musicAsset` → `beatCuts({ apply: true, keep })` → `sfxForTransitions`, tudo antes do `review` final. Precisa do BPM para dimensionar as cenas antes de gravar? `musicPlan({ style, duration })` / `audio plan` dá `bpm`/`beat`/`barSec` sem gravar nada; depois `musicAsset` com as mesmas opções — referência `audio` | — |

**Fontes display embutidas** (use `fontFamily` com o nome exato; pesos disponíveis entre parênteses):
Inter, Oswald, Space Grotesk, Playfair Display, Unbounded e JetBrains Mono também têm **versão variável**: qualquer peso
100–900 e **peso animado** (`keys: { 'props.fontWeight': [kf(0, 200), kf(1, 900)] }` — um título que "engorda" na
batida). As demais (Anton, Bebas Neue, Archivo Black, DM Serif) usam o peso mais próximo que têm.

| Fonte | Quando |
|---|---|
| Anton | manchete condensada gigante, esporte, promo, "CAPS que ocupam a tela" |
| Bebas Neue | títulos condensados limpos, números grandes, contagem regressiva |
| Archivo Black | impacto pesado e largo, chamadas curtas ("SÓ HOJE") |
| Oswald | condensada versátil para frases inteiras em caixa alta |
| Unbounded | tech/futurista, marcas jovens, números |
| Space Grotesk | SaaS/produto, interfaces, texto de apoio moderno |
| Playfair Display | editorial, luxo, citações elegantes |
| DM Serif Display | títulos serifados calorosos (beleza, gastronomia) |
| JetBrains Mono | código, dados, estética terminal |

Regra de bolso: **uma** display para títulos + Inter para apoio. Display só em textos grandes (≥ 8% da altura).

## Estilos prontos (comece por um)

Um estilo decide de uma vez fontes por papel, paleta, cor-assinatura em cena inteira, família de transições, ritmo,
acabamento, CTA e gráfico. Escolha um quando a marca não trouxer a sua:

| estilo | quando | display / apoio | assinatura | transições | acabamento |
|---|---|---|---|---|---|
| `tech-ousado` | SaaS, apps, IA, fintech jovem | Unbounded 900 / Inter (+ mono nos rótulos) | lima `#B6FF3B` sobre noite | circle-cover, iris, zoom-through | grão |
| `premium-suave` | beleza, joias, hotelaria, bem-estar | DM Serif Display / Inter | verde `#24443A` sobre creme | flood-contract, push, shape-morph | papel, light leaks, grão |
| `varejo-energetico` | ofertas, delivery, Black Friday | Anton CAIXA ALTA / Inter 700 | vermelho `#FF3B30` sobre amarelo | stripes-cover, whip, bar-cover | retícula |
| `editorial-elegante` | mídia, livros, moda, relatórios | Playfair Display 900 / DM Serif | vermelho `#C8102E` sobre preto | blinds, bar-cover, match-cut | grão |
| `ludico-jovem` | Gen Z, jogos, snacks, apps sociais | Unbounded caixa baixa / Inter | rosa `#FF6FB5` sobre creme | circle-cover, shape-morph, iris | grão leve |
| `minimal-corporativo` | B2B, bancos, saúde, institucional | Inter 800 / Inter (+ mono) | azul `#2563EB` sobre branco | push, bar-cover, zoom-through | nenhum |

- `project({ style: 'tech-ousado', … })` grava `settings.style`, e o fundo segue o estilo. As receitas aplicadas ao
  projeto pegam cores e fontes dele para os parâmetros que você **não** passar: **explícito > estilo > padrão**.
  Elas garantem contraste e encolhem a fonte display quando ela é mais larga.
- `const s = style('tech-ousado')` dá `s.title(texto, o)`, `s.body()` e `s.label()` (fontes, caixa, tracking e
  animação do estilo), `s.finish({ width, height })` (camadas de acabamento por cima) e `s.transition(i)` (a i-ésima
  transição da família, para variar sem sair dela). Você também pode passar `applyRecipe(p, id, params, { style })`.
  Caixa alta do estilo: palavras como "iOS"/"iPhone" ficam como escritas; `{ caps: false }` mantém o texto todo como
  está. `s.title` já vem com `fit: true` (encolhe para caber em 90% da largura com fontes largas; `fit: null` desliga).
- Acabamento num projeto já montado no SDK: `applyFinish(p)` (todas as cenas) ou `applyFinish(p, [0, 2])` põe por cima
  o acabamento do estilo/marca do projeto — o mesmo de `motionlabs apply <pasta> finish` / motion_apply `finish`;
  chame depois de montar as cenas e antes do `writeProject` (repetir não duplica).
- Para ver um estilo aplicado: `motionlabs styles <id> --stills`, ou `styleDemo(id)` de `motionlabs/node` (gancho, resultado,
  depoimento e CTA em ~15 s). O lint avisa `off-style` (info: fonte/cor fora do estilo) e `style-never` (warn: o
  "nunca" do estilo, por exemplo CAIXA ALTA em Unbounded no `ludico-jovem` ou glitch no `premium-suave`).

## Kits de marca (a marca do cliente, reusada em todos os vídeos)

Quando o vídeo é de um cliente com identidade própria, **salve a marca uma vez** e crie cada vídeo com ela:
`brand_kit_create { brand, from }` (MCP) / `motionlabs brand create <brand.json>` (CLI). Um kit é um estilo pronto de
base (`base`: ritmo, transições, acabamento) com o que é da marca por cima:
```jsonc
{ "id": "minha-marca", "name": "Minha Marca", "base": "premium-suave",
  "fonts": { "display": { "family": "Fredoka", "weight": 700, "caps": false, "tracking": 0 } },   // só o que difere
  "palette": { "background": "#F3EBD5", "ink": "#2F4C34", "signature": "#2F4C34", "accent": "#FBC751" },
  "files": { "logo": "marca/logo.svg", "logoOnDark": "marca/logo-branco.svg", "product": ["fotos/produto.png"],
             "fonts": [{ "file": "fontes/Fredoka-Bold.woff2", "family": "Fredoka", "weight": 700 }] },
  "tone": "Natural, leve e simpático; frases curtas.",
  "never": { "text": "CAIXA ALTA na fonte arredondada; logo nunca em outra cor.",
             "rules": [{ "kind": "caps-font", "fonts": ["Fredoka"] }, { "kind": "logo-color", "forbidden": ["#C28A0A"] }] } }
```
- Os arquivos (caminhos relativos a `from` / ao `brand.json`) são **copiados para o kit**, em `_brands/<id>/` dentro da
  pasta de projetos (`projects/` ou `videos/`; `MOTION_BRANDS_DIR` muda). `brand_kit_list` / `brand_kit_get` /
  `brand_kit_update` (fontes e paleta mesclam por papel) / `motionlabs brand list|show|update`.
- **Aplicar**: `project_create { dir, aspect, brand }` / `motionlabs init <pasta> --brand <id>` (ou `brand_kit_apply` /
  `brand apply` num projeto existente) copia logo, produto e fontes para `assets/` e **embute a marca no projeto**
  (`project.brand`, com os ids dos assets) — o projeto continua autossuficiente. A partir daí receitas, SDK e lint seguem a
  marca: **explícito > marca > estilo > motor**.
- O lint cobra a marca: `off-style` (fonte/cor fora da marca) e `style-never` com as regras do `never` — inclusive
  `logo-color` (o logo — o asset do kit ou uma camada chamada "logo" — pintado ou tingido numa cor proibida; no
  `lint`/`review`/`project_lint` as cores de dentro do SVG do logo também são lidas: um arquivo que já vem dourado avisa).
- `tone` é para você: escreva os textos no tom da marca.
- Limite atual: o componente `logo-sting` (receita `logo-sting-end`) usa o logo da marca, mas a frase de dentro dele
  fica na fonte do componente (não tem parâmetro de fonte) — para a frase na fonte da marca, use `signature-end`.

## Outros formatos (reenquadrar)

Para levar um vídeo pronto a outro formato (Reels 9:16 → YouTube 16:9, quadrado 1:1, feed 4:5), **reenquadre primeiro**
e só depois ajuste à mão: `project_reframe { dir, aspect }` (MCP) / `motionlabs reframe <pasta> 16:9` (CLI) /
`reframeDir(pasta, '16:9')` (`motionlabs/node`). Ele grava uma **cópia** (`<nome>-16x9.motion` ao lado, com os assets — o
original fica intacto; `--out <pasta>`, `--in-place` para reescrever o original): fundos passam a cobrir o quadro novo, o
conteúdo de cada cena vai para um null **"Reenquadro"** que cabe na área segura, e quando a orientação vira, blocos lado a
lado (produto | texto) são empilhados (e vice-versa). O resultado traz o relatório por cena (escala do conteúdo) e o lint.
Depois: **`project_review` na cópia** e corrija o que o lint apontar — texto que encolheu abaixo do mínimo (`tiny-text`),
peças encostando nas bordas, lacunas depois de transições. Mexa nas camadas dentro do "Reenquadro" (posições relativas a
ele) ou na escala dele.

**Um vídeo, várias versões** (produto, preço, idioma): declare `project.variables`, escreva `{{var.nome}}` nos textos/cores/imagens e gere uma pasta por linha de um CSV com `project_variants` / `motionlabs variants <pasta> tabela.csv` (o lint vem por linha — texto longo estoura a caixa); detalhes na referência `variaveis`.

## Direção de arte (o que faz um vídeo parecer profissional)

**O que os avaliadores premiaram** (3 rodadas às cegas — a diferença entre 7,5 e 8+ está aqui, não no lint):
- **Uma virada**: a estrutura Gancho → Prova → **Virada** → Chamada; a virada é um acontecimento visual de
  transformação (o caos que vira ordem, a barra que vira o fundo do CTA) — os vídeos 8,5+ tinham uma, os de 7,2 não.
- **Esses momentos já são receitas**: `motion_catalog_search { query: "momento premiado" }` (ou "anúncio mobile") —
  `reveal-pullback`, `object-through-cuts`, `icon-match-cut`, `bar-to-cta`, `chart-delta-callout`, `hook-question-answer`.
- **Um corte que liga o gancho ao produto**: o que o gancho mostra *vira* o produto ("o calendário lotado era a tela
  do celular") — match cut, mergulho na tela, o mesmo objeto atravessando o corte.
- **Pergunta no gancho → resposta em ~2 s**: "seu troco sumindo?" → "seu troco guardado." (troca de palavra no lugar).
- **Um número só**, o mesmo em todas as cenas (saldo, gráfico, depoimento) — e ele é o payoff do vídeo.
- **Paleta única, inclusive nas transições**: um wipe roxo fora da paleta foi punido; cobertura = cor da marca.
- **Transição que nasce de um elemento** ("a estrela vira íris", o círculo que sai do "ó"), nunca de um ponto aleatório.
- **O aparelho, não a mão**: a mão ilustrada (`phone-hand`) leu como clip-art → `phone-frame` (funciona com o mergulho
  `*zoom-through-screen`), ou o celular 3D `phone-3d-hero` quando não houver mergulho.
- **Sem crossfade entre cenas com texto**: as duas frases sobrepostas deixam um fantasma; use cobertura ou corte seco.

E as decisões que eles sempre premiam — faça-as de propósito:

1. **Frame 0 nunca vazio.** O herói (produto, palavra, logo) já está entrando no primeiro quadro e assenta até ~0,3 s;
   o título fica legível até ~0,6–1,0 s. Nada de fundo liso esperando o conteúdo.
2. **Uma ideia por cena, num mundo só.** Cada benefício/feature tem o mesmo layout (o espectador entende a estrutura)
   e se diferencia pelo **acento** (cor do ícone/número, um detalhe), não trocando o fundo inteiro a cada cena —
   fundos alternados (claro/roxo/escuro) parecem slides. Um elemento recorrente atravessa as cenas e se move entre
   elas (o produto/celular que encolhe e vira moldura, um selo "01/02/03", a barra de progresso).
3. **Hierarquia em 3 níveis.** Rótulo pequeno (pílula "01 · benefício") → palavra/número GRANDE (fonte display) →
   uma linha curta de apoio (Inter). Indicador de progresso (3 traços) ajuda em listas.
4. **Cenas ricas em detalhe concreto.** Prova social não é só um número: estrelas entrando uma a uma, contador que
   desacelera no fim (não em 1 s), cartões de "novo pedido · cidade" deslizando. Detalhe específico vende.
5. **CTA com clique que confirma, sem apagar a chamada.** O clique tem peso (botão afunda, ripple, burst, um `icon.check`
   — em html `{{icon:check}}`; nunca emoji — ou brilho ao lado), mas **a chamada ("Baixe grátis", "Peça já") e a marca continuam legíveis até o fim** — não troque
   o texto do botão por uma confirmação ("Pronto ✓"), que muda a mensagem final. Botão grande, cursor visível antes de
   clicar, onde baixar (lojas/site) embaixo.
6. **Respeite o tom da marca.** Fonte arredondada/suave não vira CAIXA ALTA gritada; "leve/premium" pede espaço em
   branco, poucas cores, formas leves — nada de formas escuras pesadas ou cara de promoção de varejo.
7. **Composição equilibrada.** O herói não fica cortado na borda brigando com o texto; texto e herói dividem o quadro
   (terços). Elementos decorativos ficam atrás e com opacidade baixa.
8. **Transições variadas mas da mesma família**, e nascendo de algo na cena (do produto, de um círculo, da onda da
   marca). Repetir a mesma transição 5× cansa; 5 transições sem relação parecem aleatórias. Para entrar "dentro" do
   celular use `*zoom-through-screen` (layer = a instância de phone-frame/phone-hand): a tela vira a próxima cena sem emenda.
9. **Identidade que dá para reconhecer.** Sem marca dada, crie uma: fonte display com personalidade (Unbounded,
   Archivo Black, Anton, DM Serif… — Inter/Space Grotesk sozinhas parecem "SaaS genérico"), uma cor-assinatura usada
   com coragem (fundo de cena inteira no gancho ou no CTA) e **2–3 detalhes de marca recorrentes**: micro-rótulos em
   mono ("RESULTADO MÉDIO · BETA"), uma faixa marquee com o nome, uma grade/textura de fundo, um formato de card.
10. **Gráfico com referência.** Métrica não é só barras crescendo: mostre o "antes" (linha de base tracejada ou barra
    cinza rotulada), destaque o resultado (última barra na cor-assinatura), conte o número junto com as barras e
    feche com um rótulo curto ("+6h livres"). Uma linha de tendência por cima ajuda.
11. **Transição não é quadro vazio.** Um wipe/círculo de cor cobre a tela por no máximo ~0,15 s: a cena seguinte já
    está por baixo quando ele abre. Uma cena "segurando" o celular parado por > 1 s é tempo morto — algo nele se mexe.
    Prova social: `testimonial-rich` (estrelas estourando, frase palavra a palavra com marca-texto no trecho que vende,
    autor com avatar e um contador ao vivo) em vez de um card estático com texto.
12. **O que o briefing pede no gancho entra no gancho.** Se o briefing abre com "mão segurando o celular", o celular
    está no quadro até ~0,5 s — não depois de um pôster tipográfico. Releia o briefing contra a folha antes do MP4.
    **Escreva isso no projeto:** `settings.hook = { "mustShow": ["Celular na mão", "Título"], "by": 1.5 }` — os nomes
    (ou ids) das camadas que mostram o que o briefing pede no gancho; o lint (`hook-missing`) avisa se alguma não está
    inteira na tela (opacidade > 0,5, dentro do quadro, letras já entradas) até `by` s.
13. **Números coerentes.** O mesmo valor aparece igual em todas as cenas (saldo, gráfico, depoimento): um
    "R$ 2.480" no saldo e "+R$ 4.820" no gráfico derruba a credibilidade do anúncio inteiro. O lint (`number-mismatch`)
    compara valores em R$/$/€/% entre cenas — mesmo rótulo antes do número ou os mesmos dígitos trocados.
14. **Celular é toque, não mouse.** Em anúncio de app (9:16), o clique é um toque (ponto + anel), nunca a seta do
    mouse (`cursor-on-phone`); o toque mira o **centro** do botão — pode cobrir parte do texto —, nunca a borda
    (`tap-off-center`). O **último quadro está completo**: nada esmaecendo,
    botão e marca nítidos (`final-frame-fade`; componentes com saída: `exit: false` no da última cena).
15. **Use o tempo para lapidar.** Depois do 1º render válido, faça pelo menos 3 rodadas de `review` olhando
    especificamente estes itens e o checklist acima — a diferença entre "ok" e "profissional" está nessas rodadas.

## Formato do `project.json`

```jsonc
{
  "version": 1,
  "name": "Lançamento",
  "settings": { "durationSec": 15, "aspect": "9:16", "width": 1080, "height": 1920, "fps": 30, "background": "#F3EBD5" },
  "scenes": [            // em sequência; start é recalculado (soma das durações anteriores)
    { "id": "sc1", "name": "Abertura", "start": 0, "duration": 2,
      "layers": [ /* ordem = profundidade: a PRIMEIRA fica atrás, a ÚLTIMA na frente */ ] }
  ],
  "assets": [ /* criados por asset_import — não invente ids */ ]
}
```

`settings.durationSec` é sempre a soma das cenas (recalculado). Largura/altura precisam ser **pares**.

### Camada (campos comuns)

```jsonc
{ "id": "ly1", "name": "Título", "type": "text|shape|image|cursor|null",
  "visible": true, "locked": false,
  "start": 0.2,        // segundos desde o início DA CENA
  "duration": 1.8,     // segundos; a camada some depois
  "x": 540, "y": 960,  // posição do ponto de ancoragem, em px do quadro (0,0 = canto superior esquerdo)
  "anchorX": 0.5, "anchorY": 0.5,   // 0..1 dentro da caixa da camada (0.5 = centro)
  "scale": 1, "scaleX": 1, "scaleY": 1, "rotation": 0, "opacity": 1,
  "keyframes": { "y": [ { "id": "k1", "time": 0, "value": 1100, "easing": { "type": "spring", "stiffness": 170, "damping": 20, "mass": 1 } },
                        { "id": "k2", "time": 0.6, "value": 960, "easing": { "type": "linear" } } ] },
  // opcionais: "expressions", "motionPath", "parent", "blendMode" (seções abaixo)
  "props": { /* por tipo */ } }
```

- **Tempo dos keyframes é relativo ao início DA CAMADA** (não da cena nem do vídeo).
- `keyframes` é um mapa **caminho de propriedade → lista**: qualquer número ou cor da camada é animável (referência `projeto`, *Caminhos de propriedade*).
- Antes do 1º keyframe vale o valor dele; depois do último, o valor do último. Sem keyframes vale o campo estático.
- O **easing de um keyframe vale para o trecho até o PRÓXIMO**. O easing do último keyframe é ignorado.

### Tipos

| type | props |
|---|---|
| `text` | `content` (use `\n` para quebrar linha), `fontFamily`, `fontSize`, `fontWeight`, `lineHeight` (múltiplo), `letterSpacing` (px), `align` left/center/right, `color`, `spans` (opcional: texto rico, referência `texto`), `box` (opcional: `line` padrão / `ink` = caixa pela tinta), `animator` (opcional, abaixo), `fit` (opcional: `true` = encolhe até caber em 90% da largura do quadro/comp, ou `{ width, minSize }`; medido com a fonte real, nunca aumenta — **use em títulos/nomes que o cliente pode trocar**: um nome mais longo continua cabendo) |
| `shape` | `shape` rect/ellipse, `width`, `height`, `color` (aceita `#RRGGBBAA`), `cornerRadius`, `strokeColor`, `strokeWidth` |
| `image` | `assetId`, `width`, `height` (tamanho desenhado — mantenha a proporção do asset; PNG/JPG/WebP/SVG) |
| `video` | `assetId` (asset de vídeo), `width`, `height`, `trimIn` (s), `playbackRate`, `loop`, `volume`, `muted`, `time` (time remap em `props.time`) — referência `video` |
| `model` | `assetId` (asset `model`: .glb ou .obj+.mtl), `width`, `height` (caixa onde o modelo é encaixado), `fit`, luzes (`ambient`, `lights[]`, `rim`…). Sempre 3D: gire com `rotationX/Y`. SDK `layer.model`; modelo feito em código com `mesh.*` — referência `modelo-3d` |
| `cursor` | `points` [{id,time,x,y}] trajetória, `clicks` [{id,time}] (onda + aperto), `size`, `color`, `style` arrow/dot/**touch** (toque de dedo: o padrão certo em vídeo de celular, 9:16/4:5 — seta ali acusa `cursor-on-phone`), `smoothing`, `rippleColor`. O cursor aparece desde o `start` da camada, **parado no 1º ponto** até o tempo dele: para ele surgir já se mexendo, comece a camada nesse instante (pontos a partir de 0) ou dê um fadeIn em `opacity` até lá |
| `null` | `size` (só a alça no editor). **Nunca é desenhada** — serve de pai para mover um grupo (referência `projeto`, *Parenting*). O pai passa posição, rotação e escala, **não a opacidade** (diferente do After Effects): para o fade de um grupo, anime a `opacity` de cada filho ou ponha o grupo numa comp e anime a camada `comp` |
| `comp` | `compId`, `width`, `height` (tamanho desenhado), `time` (time remap via keyframes em `props.time`), `speed`, `loop` (referência `composicao`) |

**Posicionar texto.** A caixa do texto tem a largura da linha mais longa; `x/y` é o ponto de ancoragem dessa caixa e
`anchorX/anchorY` dizem onde ele fica nela (0 = borda esquerda/topo, 0.5 = centro, 1 = direita/base). `align` só alinha as
linhas *dentro* da caixa (importa com `\n`) — **não move o ponto**. Na margem esquerda: `align: 'left', anchorX: 0, x: 96`;
centralizado: `align: 'center', anchorX: 0.5, x: 540`; à direita: `align: 'right', anchorX: 1, x: 984`. A altura da caixa é
linhas × fontSize × lineHeight; `anchorY: 0` alinha pelo topo do bloco.
**Pela tinta (`box: 'ink'`)**: a caixa passa a ser a dos glifos desenhados — `anchorX: 0` põe a tinta da 1ª letra exatamente em
`x` (sem o respiro lateral da fonte) e `anchorY: 0.5` centraliza o que se vê. No SDK: `layer.text('…', { x: 96, align: 'left',
anchor: 'left', box: 'ink' })` (`anchor: 'left' | 'center' | 'right'` = atalho de `anchorX`). Sem larguras calculadas à mão.

Fontes disponíveis sem importar: **Inter** (400–800), as de display embutidas (tabela em *Qualidade para Reels*) e as do sistema. Fonte da marca: importe o arquivo — o asset traz
`fontFamily` e `fontWeight` (deduzido do nome: `Marca-Bold.ttf` → 700). Use exatamente esse par no texto.

### Easing

`linear`, `easeIn`, `easeOut`, `easeInOut`, `cubicBezier {x1,y1,x2,y2}`, `spring {stiffness, damping, mass}`, `hold`.
A mola é esticada para caber entre os dois keyframes (overshoot preservado).
- **hold** `{ "type": "hold" }` — segura o valor até o próximo keyframe e pula (piscar, contador, stop-motion, troca de cor seca).
- **expoOut** `cubicBezier .16,1,.3,1` — entradas (padrão do motion design).
- **expoIn** `cubicBezier .7,0,.84,0` — saídas e coberturas de transição.
- **mola viva** `spring 200/12/1` — pops, selos, logo. **mola calma** `170/20–22/1` — movimentos grandes.
- **backOut** `cubicBezier .34,1.56,.64,1` — botões e pílulas.
- **back** `{ "type": "back", "overshoot": 1.70158 }` (SDK `ease.back(s)`) — passa do alvo **uma vez** e volta; 1,7 ≈ 10 %,
  3 ≈ 20 %. O "pop" de botão/pílula/card com peso, sem a vibração da mola.
- **elastic** `{ "type": "elastic", "amplitude": 1, "period": 0.3 }` (`ease.elastic(a, p)`) — balança em volta do alvo e
  assenta; `period` menor = mais balanços. Ícones, selos, rotação de "aceno". Use pouco: chama atenção.
- **bounce** `{ "type": "bounce", "bounces": 3, "restitution": 0.5 }` (`ease.bounce(n, r)`) — cai no alvo e **quica** sem
  passar dele (objeto caindo no chão, número que despenca). Para algo que cai, o keyframe de chegada é o "chão".

**Keyframe contínuo** — `"continuous": true` no keyframe (SDK `kf(t, v, easing, { continuous: true })`): a curva passa
por ele **sem parar** — a velocidade que chega é a que sai (o "auto-bezier/continuous" do After Effects). Sem isso, dois
trechos com easing se encontram parados no keyframe do meio e o movimento dá um tranco. Use em trajetórias com pontos
intermediários (um objeto que cruza a tela e faz uma curva, um zoom que acelera e segue), em cadeias de escala/rotação
e numa mola que deve **sair já em movimento**: um keyframe contínuo com easing `spring` parte com a velocidade de chegada
em vez de do repouso. Onde o valor muda de direção (um pico) a velocidade é 0 — não passa do pico; no primeiro e no
último keyframe também. Cores ignoram a flag.

### Animação de texto (resumo — completo na referência `texto`)

`props.animator` anima **cada letra, palavra ou linha** com defasagem — a ferramenta principal de tipografia cinética.
Comece pelos presets (`textAnim.rise/words/pop/drop/center/typewriter` no SDK; `motion_presets` / `motionlabs presets`
devolvem os objetos prontos):

```jsonc
"animator": {
  "unit": "letter",            // letter | word | line
  "order": "forward",          // forward | reverse | center | edges | random (com seed)
  "seed": 1,
  "clip": true,                // máscara por linha: as unidades surgem de dentro da linha
  "in":  { "delay": 0.1, "duration": 0.55, "stagger": 0.035, "easing": { "type": "cubicBezier", "x1": 0.16, "y1": 1, "x2": 0.3, "y2": 1 },
           "x": 0, "y": 1.15, "scale": 1, "rotation": 0, "opacity": 1 },   // valores DE ONDE vem
  "out": null                  // ou uma fase: valores PARA ONDE vai, terminando `delay` s antes do fim da camada
}
```

- **`x`/`y` em alturas de linha** (1 = uma linha): `y: 1.15` + `clip` = "sobe da máscara". Duração ≈ `delay + duration + stagger × (unidades − 1)`.
- Na mesma camada, sem calcular larguras: **texto rico** (`props.spans`: cor/peso/itálico por trecho — "Made for the way
  you **think**"), **digitação com cursor** (`textAnim.typewriter({ cps, caret })`), **scramble**, **troca de palavra**
  (`textAnim.swap`), **seletor** (a janela do After Effects: onda, karaokê, brilho) e alinhamento **pela tinta**
  (`box: 'ink'`, `anchor: 'left'`). Fases com `blur`, `spread`, `color` e `scatter`; texto em curva (`props.onPath`).
  Tudo isso está na referência **`texto`**.

## Transições (padrão obrigatório)

As cenas cortam seco. Uma transição é **uma camada de cobertura no fim da cena que sai**, e a próxima cena **começa
com um fundo da mesma cor**. Assim o corte fica invisível. A cobertura fica **por cima de tudo** na cena: o `applyRecipe`
já reordena sozinho; se você empurrar camadas à mão depois da transição, chame `coversOnTop(cena)` (projeto todo:
`p.scenes.forEach(coversOnTop)`).

- **Círculo**: `transitions.circle({ color, width, height, cx, cy })` no fim da cena A (cresce com expoIn em ~0.45 s e
  fecha exatamente no corte; **nasce de um elemento que sai ou de um ponto livre do quadro**, nunca em cima de
  texto/card que continua na tela — o disco crescendo por cima lê como furo; dentro de um card, dê `ring`) e, para abrir
  a cena B, `transitions.circleOpen({ … })`: uma **íris** — a cor da cobertura com um buraco redondo em (cx, cy) que já
  está aberto no quadro 0 e cresce (expoOut) revelando a cena. À mão: retângulo do quadro com máscara elíptica
  **invertida** que cresce (como a receita `iris`). Não segure o quadro coberto: até ~0,15 s de cor chapada no corte é
  o pico da cobertura (info, olhe a folha); acima disso sem conteúdo é aviso do `transition-gap`.
- **Barra/painel**: retângulo maior que o quadro (cantos arredondados ~160) subindo de baixo com expoIn em ~0.38 s; termine 2 frames antes do fim.
- **Onda**: `asset_generate kind=wavePanel` e suba o painel (topo ondulado) com deslocamento lateral.
- **Morph**: um elemento (produto, logo) fica na MESMA posição no último frame da cena A e no primeiro da cena B, enquanto o fundo muda atrás dele (círculo nascendo atrás do produto).
- Varie: não use a mesma transição mais de 2× seguidas.

Fundo de cena: retângulo do tamanho do quadro como primeira camada (`settings.background` vale para o vídeo todo).

## Receitas de motion design

- **Ritmo**: cenas de 1.5–2.5 s; cena-herói 3 s. Algo entra ou se move em todo frame, mas **só um foco por vez**.
- **Leitura**: o texto precisa ficar parado e inteiro por pelo menos `0.4 s + 0.05 s × caracteres` antes de sair.
- **Entradas**: 0.4–0.7 s com expoOut ou mola; **saídas**: 0.25–0.4 s com expoIn (mais rápidas que entradas).
- **Stagger**: letras 0.02–0.05 s; palavras 0.06–0.1 s; elementos (cards, selos) 0.1–0.15 s.
- **Troca de estado** (clique, toggle, "pronto"): escalone em vez de trocar tudo no mesmo frame. O botão afunda
  (`scale 1 → 0.94`, 0.08 s) → +0.06 s a cor muda → +0.06 s o texto troca (sai 0.12 s, entra 0.2 s) → +0.1 s ícone/burst.
  O cursor clica no frame do "afundar" e o novo estado segura até o fim: causa → efeito, e o `simultaneous-start` some.
- **Hierarquia**: 1 título grande (≥ 9% da largura por letra em 9:16), 1 apoio menor; nunca 3 tamanhos competindo.
- **Palavra-fantasma**: palavra gigante em cor de baixo contraste atrás de tudo, deslizando devagar (parallax).
- **Marquee**: texto longo repetido (`TEXTO • TEXTO • `×2) numa faixa girada ±6–12°, deslocando x (e y proporcional ao ângulo).
- **Produto**: entra de baixo com mola (`spring 150/14`) e leve rotação 12–16° → 0; sombra (elipse achatada) cresce junto; depois flutua (±20 px).
- **Impacto**: quando algo "pousa", amasse o que está atrás (`scaleY 1 → 0.88 → 1` em 0.08/0.5 s) e desça 15–20 px.
- **Selos/stickers**: `asset_generate starburst`, pop com mola + rotação contínua lenta; texto do selo com `animator` por palavra.
- **Fotos**: Ken Burns (`scale 1 → 1.08–1.16`, deriva 30–60 px) para nunca ficar estático; preencha o quadro mantendo a proporção.
- **Fechamento**: logo com mola, tagline palavra por palavra, CTA (pílula com `scaleX 0 → 1` backOut). Segure ~1 s parado no fim (0,6–1,5 s).

## Receitas prontas por tipo de cena (biblioteca de motion)

Antes de animar à mão, aplique uma receita (testada, sem avisos do lint, editável depois).
**Buscar:** `motion_catalog_search {query?, category?, energy?}` / `motionlabs catalog [busca]`. **Aplicar:**
`motion_apply {dir, id, params?, scene?, layer?, at?}` / `motionlabs apply <pasta> <id> --params '{…}' --scene N`. Receitas
marcadas com * **animam uma camada existente** (passe `layer`); as demais **adicionam camadas** à cena — muitas penduradas
num **null pai** (grupo, painel 3D, push-in): para mover ou escalar o conjunto, mexa no pai; os filhos têm x/y relativos a ele.
**Tempos:** nas que adicionam camadas, `at` desloca a receita inteira e os tempos dos parâmetros (`click`, `delay`…)
contam **a partir do `at`**; transições e saídas presas ao fim da cena ignoram `at`. Nas marcadas com *, `at` é quando a
animação começa, no tempo da camada animada. Lista completa,
parâmetros e detalhes: referência **`catalogo`**.

| cena | comece por |
|---|---|
| gancho (0–2 s) | `hook-kinetic`, `kinetic-stack`, `word-pop`, `word-swap`, `title-sheen`, `camera-push-in`, `*glitch-hit` |
| produto / herói | `product-hero`, `product-3d-hero` (produto 3D girando: forma pronta ou .glb/.obj), `phone-3d-hero` (celular 3D com a sua tela), `phone-in-hand`, `phone-mockup`, `ui-panel-3d`, `card-flip-3d`, `*push-in` |
| benefícios / features | `feature-grid`, `card-stack`, `depth-stack`, `timeline-steps`, `comparison-columns` |
| demo de app / interface | `cta-button-click`, `cursor-click`, `demo-cursor-tour`, `prompt-typing`, `code-typing`, `toggle`, `ios-notification-card` |
| métrica / gráfico | `stat-counter`, `stat-ring-counter`, `bar-grow`, `line-draw-chart`, `progress-goal`, `countdown-launch` |
| prova social | `testimonial-rich`, `review-card-proof`, `social-proof`, `testimonial-quote` |
| CTA / fecho | `cta-final`, `cta-bounce`, `signature-end`, `logo-sting-end` (com `exit: false` no último quadro) |
| transição (uma família por vídeo) | `circle-cover`, `iris`, `zoom-through`, `whip`, `match-cut`, `flood-contract`, `stripes-cover` |
| texto de apoio / legenda | `text-word-by-word`, `highlight-sweep`, `karaoke-words`, `captions-styled`, `lower-third-credit` |
| fundo | `gradient-shift`, `mesh-gradient-bg`, `grid-dots`, `bokeh-bg`, `floating-shapes` |

**Modelo completo v1.1:** `examples/lancamento-app-v11.ts` (veja *O caminho*; copie a estrutura, não o visual) — estilo pronto, `settings.hook`,
troca de palavra no gancho, celular com tela em HTML, gráfico com referência, transições que não se repetem (círculo → mergulho na tela → íris), CTA vivo, som na ordem.

Em 9:16 o clique é **toque** (as receitas de componente já trocam `pointer`/`style` para `touch` em quadros altos).
`camera-*` move a cena inteira: textos que devem ficar parados na tela levam `parallax: 0`.

## Lint e revisão (resumo — todas as regras na referência `lint`)

`project_lint {dir}` / `motionlabs lint <pasta>` (instantâneo) e `project_review {dir}` / `motionlabs review <pasta>`
(lint + folha de contato + crítico automático). Cada item traz `rule`, `severity`, `path` exato, `time`, `message` e
`fix`. **Corrija todos os `warn`**; `info` é contexto. Desligue uma regra com `rules: {"tiny-text": false}` (CLI `--off
tiny-text`); `pixels: true` (CLI `--pixels`) pega pops de 1 quadro e flashes no corte antes do MP4.

As regras que mais derrubam nota numa avaliação às cegas — e a correção típica:

| regra | acusa | correção |
|---|---|---|
| `hook-missing` | o que `settings.hook.mustShow` lista não está inteiro na tela até `by` s | traga para o começo da cena 1 |
| `empty-first-frame` / `empty-frame` | quadro 0 só com fundo / conteúdo < 8% da tela por > 0,3 s | entrada principal no frame 0; próxima peça mais cedo |
| `pacing` | ≥ 1,2 s em que quase nada da tela muda | push-in lento, próxima entrada mais cedo, corte |
| `transition-gap` | depois de uma cobertura, a cena nova demora > 0,15 s para ter conteúdo (2+ quadros quase vazios perto do corte: info) | entre por baixo da cobertura |
| `text-out-of-frame` / `out-of-frame` | texto ou componente cortado na borda (margem 5%) | `fit: true`, fonte menor, reposicionar |
| `tiny-text` / `contrast` / `reading-time` | ilegível: pequeno, sem contraste ou rápido demais | fonte maior, cor, mais tempo parado |
| `number-mismatch` | o mesmo valor (R$, %) diferente entre cenas | um valor por coisa, igual em todas as cenas |
| `cursor-on-phone` | seta de mouse num vídeo 9:16 / 4:5 | `style: "touch"` (componentes: `pointer: "touch"`) |
| `final-frame-fade` / `final-hold` | último quadro com a peça sumindo / sem respiro no fim | `exit: false`, sem fade final, segure 0,6–1,5 s |
| `style-never` / `off-style` | o "nunca" do estilo ou da marca, fonte/cor fora da paleta | troque pelo que o estilo pede |

## Checklist de QA (em cada `render_stills`)

- [ ] Todo texto legível e **inteiro dentro do quadro** (margem ≥ 5% da largura), sem cortar acentos/descendentes.
- [ ] Contraste: produto/texto não somem no fundo (garrafa verde em fundo verde = erro clássico).
- [ ] Nada importante coberto por outra camada (confira a ordem das camadas).
- [ ] Vetores/letras na orientação certa (SVG exportado de alguns editores vem espelhado — verifique o primeiro frame parado).
- [ ] A resposta de `render_stills` avisa "Quadro quase uniforme" (buraco ou pico de cobertura)? Confira esse instante; `cuts: true` (CLI `--cuts`) mostra a tira de −0,3 s a +0,5 s em volta de cada corte.
- [ ] Transições: último frame da cena A = cor de fundo da cena B; nenhum "piscar" de cor.
- [ ] Cada texto fica parado tempo suficiente para ler; nada quica quando deveria estar sendo lido.
- [ ] O fim segura parado 0,6–1,5 s (nem menos, nem segundos a fio).
- [ ] Dúvida numa miniatura (palavra-fantasma "sem letras", traço fino, recorte)? Confira em resolução cheia:
  `motionlabs stills <pasta> --times 2.4 --width 1080 --columns 1` (MCP `render_stills` com `thumbWidth: 1080`).

**O que derrubou a nota** (avaliadores às cegas, v1.1 e rodada 2) — confira cada linha **olhando os quadros** antes do
MP4; o lint pega só parte:

| defeito | regra | correção |
|---|---|---|
| celular/tela pequeno no 9:16 (< 45% da largura) | `small-product` | 55–70% da largura, ou aproxime com a câmera na cena do produto |
| quadro quase vazio logo depois do corte | `transition-gap` | a peça principal já está lá quando a cobertura sai (conteúdo em ≤ 0,15 s) |
| final parado por segundos (≥ 3,5 s) | `static-ending` | corte para 0,6–1,5 s depois do último movimento, ou o final vivo: CTA que pulsa, push-in lento |
| scramble longo (parece texto quebrado) | `text-effect-long` | embaralhado ≤ 40% do tempo de tela do texto |
| a mesma pessoa com nomes diferentes | `name-mismatch` (info) | um nome só na saudação da tela e no depoimento |
| texto cortado/truncado dentro do HTML | `html-overflow` (só no `review`) | caixa maior, fonte menor ou texto mais curto no markup |
| toque na borda do botão | `tap-off-center` | o cursor/toque mira o **centro** do botão (até 40% do meio-tamanho; pode cobrir parte do texto), nunca a borda |
| disco/mancha da transição sobre o conteúdo | — | nasce de um elemento que sai ou de um ponto livre, nunca sobre texto/card que fica; sai inteira do quadro |
| o mesmo círculo em todas as transições | — | varie dentro da família (`s.transition(i)`, outro centro/forma) |
| gancho parado depois de 0,5 s | `hook-static` | algo segue se mexendo: troca de palavra, push-in, segunda peça |
| contagem congelada / contador "+0" | `frozen-countdown` / `counter-zero` | o número anda até o valor final e nunca aparece zerado na tela |
| palavras pela metade na digitação | `text-effect-long` (info) | a digitação termina antes do corte; corte em frase inteira |
| notificação translúcida / polegar sobre valores | `overlay-translucent` / `html-overflow` (review) | card opaco; mão e cursor longe dos números |

## Limitações atuais

Imagens não são recortadas: para "preencher" o quadro, desenhe maior e deixe o quadro cortar. Gradientes: em camadas `vector` (fill/stroke com `gradient`); nas demais, use PNG/SVG.

## Índice de referências (leia quando…)

Cada referência é autossuficiente. Abra pelo nome: `motionlabs guide <nome>` (CLI), `motion_guide { "ref": "<nome>" }` (MCP)
ou o arquivo `docs/guide/<nome>.md`. A referência completa do SDK (cada função e opção) é `docs/SDK.md`.

| nome | leia quando… |
|---|---|
| `projeto` | escrever ou editar o `project.json` à mão: todos os campos, tempo em frames/batidas, tempo do filme × da cena (`timeline_query`), caminhos de propriedade para keyframes, expressões, trajetória curva, parenting/null, blend modes, e checar a máquina (`doctor`: Node, ffmpeg, navegador) |
| `texto` | animar texto: letra/palavra/linha com defasagem, seletor (janela AE), texto rico (`spans`), digitação com cursor, scramble, troca de palavra, `box: "ink"`, texto em curva |
| `composicao` | usar efeitos (blur, glow, sombra, glitch…), luz (`bloom`, `edgeGlow`, `sheen`), máscaras, mattes, motion blur, precomps/time remap, gradação de cor/LUT |
| `camera-3d` | inclinar painéis em perspectiva (`rotationX/Y`, `z`), usar câmera 2D/3D (push-in, órbita, dolly) ou parallax |
| `modelo-3d` | usar um modelo 3D (`.glb`, `.obj` + `.mtl`): produto girando, joia, embalagem — luzes, encaixe, ou gerar o modelo em código (`mesh`) |
| `html` | desenhar uma tela/interface em HTML+CSS (`layer.html`) — painéis de app, telas de produto, tipografia de interface |
| `catalogo` | procurar a receita pronta certa e seus parâmetros: lista completa por categoria, receitas de componente e as v1.1 |
| `procedurais` | usar fundos, partículas, gráficos e contadores desenhados por código, ou escrever um procedural seu |
| `variaveis` | transformar o vídeo em modelo: `{{var.nome}}` (texto, cor, número, imagem), valores pelo Studio/MCP, e variações em lote por CSV/JSON (produto, preço, idioma) com lint por linha |
| `componentes` | usar componentes prontos (botão, celular, cards, contagem, legendas…) ou criar os seus |
| `lint` | entender um aviso do lint/review, ajustar limiares ou desligar regras — a tabela completa |
| `revisao` | revisar com números: o que o lint lembra entre chamadas (`group`, RESOLVED), `motion-spec.json`, o `video_check` do MP4 exportado, `layer_measure`, quadro uniforme e tira nos cortes, checagens `pass/fail/unverified` e as prioridades P0/P1/P2 |
| `vetor` | ícones prontos (`icon.*`), animar logo/ilustração em SVG, formas, trim paths, morph e operadores |
| `video` | usar clipes de vídeo, cortar/ripple/slip e transições entre clipes |
| `render` | exportar: vídeo em dia, render longo com `render_wait`, falhas e rascunho |
| `audio` | pôr som: trilha e efeitos **sintetizados** sem licença (`audio music` / `audio sfx` / MCP `audio_generate`), trilha própria, voz, ducking, loudness e grade de batidas (BPM, cortes na batida) |
| `lottie` | importar uma animação Lottie ou exportar o projeto como Lottie |
| `http` | não tiver MCP nem shell: a API HTTP do `motionlabs serve` |
| `direcao` | começar um vídeo novo ou entregá-lo: as 3 storylines (uma ousada), o SPEC.md com números e ritmo a cada 1–2 s, a BANNED viva (crítico → montador), o GAPS.md honesto e `motionlabs direction` |
| `studio-agente` | um humano está com o Studio aberto no projeto: gravar com `baseVersion` e tratar `Recusado (conflict)`, pedidos que ele aponta (`editor_requests`: responder, recusar com motivo, feito), perguntas por cartão (`ask_user`), recarga automática, conflito com as edições dele, atividade e trava no Studio, desfazer por mudança, pontos de restauração e voltar uma rodada (`project_history`, `rounds`, `undo_round`) |
