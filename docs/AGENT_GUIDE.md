# Motionlabs — guia para agentes

Motionlabs transforma um **`project.json`** em vídeo MP4. Você (agente) escreve o JSON (direto ou via SDK),
revisa frames renderizados e exporta. O mesmo arquivo abre no editor visual para um humano ajustar.

## Como acessar

| Você tem… | Use |
|---|---|
| ferramentas MCP `motionlabs` | `motion_guide`, `style_list`, `style_get`, `brand_kit_list`, `brand_kit_get`, `brand_kit_create`, `brand_kit_update`, `brand_kit_apply`, `project_create`, `project_reframe`, `asset_import`, `asset_generate`, `project_write`, `project_read`, `project_validate`, `project_lint`, `project_review`, `motion_catalog_search`, `motion_apply`, `timeline_edit`, `procedural_list`, `procedural_test`, `procedural_add`, `component_list`, `component_preview`, `component_add`, `vector_from_svg`, `render_stills`, `render_video`, `motion_presets`, `project_schema` |
| shell | `npx motionlabs styles/brand/init/reframe/assets/svg/catalog/apply/edit/procedural/component/audio/lottie/presets/validate/lint/review/info/stills/render/run/schema/guide` (+ `studio`, `serve`, `mcp`, `setup`, `connect`; veja `npx motionlabs help`) |
| um SVG (logo, ícone, ilustração do Figma) | `vector_from_svg {dir, file, fit?}` / `motionlabs svg <pasta> logo.svg --fit 520x560` → camada `vector` editável, centralizada no quadro (veja *Camada vetorial*) |
| TypeScript | `import { project, scene, comp, layer, kf, ease, expr, path, fx, mask, v, textAnim, motion, transitions, svg } from 'motionlabs/sdk'` e `import { createProject, importAssets, writeProject, renderStills, renderVideo } from 'motionlabs/node'` — referência completa de cada função e opção em **`docs/SDK.md`** (gerada do código) |
| só HTTP | `npx motionlabs serve` → API em `http://127.0.0.1:5173/api` (seção HTTP no fim) |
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
3. **Crie o projeto** (`project_create` / `motionlabs init`) e **importe assets** (`asset_import` / `motionlabs assets`). Guarde os ids retornados.
4. **Monte o projeto inteiro** e grave (`project_write` / `writeProject`). Erros voltam com o caminho exato (`scenes[2].layers[0].props.fontSize`).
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
> O `review` termina com o **crítico automático**: uma nota estimada (base 8) para os 9 critérios que um avaliador de
> motion julga — gancho, herói, benefícios, métrica, transições, CTA, identidade, acabamento, aderência —, os **3 mais
> fracos com a correção concreta** (receita/parâmetro) e uma pergunta por critério que se aplica (até 9; os `n/a` —
> sem gráfico, sem cortes… — ficam de fora) para responder olhando a folha. Calibrado contra
> as avaliações às cegas do teste comparativo (erro médio ~0,25). É um guia, não um juiz: ele lê o projeto, não vê
> pixels — faça a rodada seguinte nos 2 critérios mais fracos e responda às perguntas com a folha aberta.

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
| 9 | **Final curto** | segure ~0,5–1 s no fim, não mais | `final-hold` |
| 10 | **Revise antes do MP4** | `project_lint` sem avisos + `render_stills` olhando ritmo, vazios e legibilidade | todos |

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

## Direção de arte (o que faz um vídeo parecer profissional)

Avaliações às cegas por motion designers premiam sempre as mesmas decisões. Faça-as de propósito:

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
5. **CTA com clique que confirma, sem apagar a chamada.** O clique tem peso (botão afunda, ripple, burst, um ✓ ou
   brilho ao lado), mas **a chamada ("Baixe grátis", "Peça já") e a marca continuam legíveis até o fim** — não troque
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
    mouse, e nunca por cima do texto do botão (`cursor-on-phone`). O **último quadro está completo**: nada esmaecendo,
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
- `keyframes` é um mapa **caminho de propriedade → lista**: qualquer número ou cor da camada é animável (veja *Caminhos de propriedade*).
- Antes do 1º keyframe vale o valor dele; depois do último, o valor do último. Sem keyframes vale o campo estático.
- O **easing de um keyframe vale para o trecho até o PRÓXIMO**. O easing do último keyframe é ignorado.

### Tipos

| type | props |
|---|---|
| `text` | `content` (use `\n` para quebrar linha), `fontFamily`, `fontSize`, `fontWeight`, `lineHeight` (múltiplo), `letterSpacing` (px), `align` left/center/right, `color`, `spans` (opcional: texto rico, veja *Texto vivo*), `box` (opcional: `line` padrão / `ink` = caixa pela tinta), `animator` (opcional, abaixo), `fit` (opcional: `true` = encolhe até caber em 90% da largura do quadro/comp, ou `{ width, minSize }`; medido com a fonte real, nunca aumenta — **use em títulos/nomes que o cliente pode trocar**: um nome mais longo continua cabendo) |
| `shape` | `shape` rect/ellipse, `width`, `height`, `color` (aceita `#RRGGBBAA`), `cornerRadius`, `strokeColor`, `strokeWidth` |
| `image` | `assetId`, `width`, `height` (tamanho desenhado — mantenha a proporção do asset; PNG/JPG/WebP/SVG) |
| `video` | `assetId` (asset de vídeo), `width`, `height`, `trimIn` (s), `playbackRate`, `loop`, `volume`, `muted`, `time` (time remap em `props.time`) — veja *Vídeo como camada* |
| `cursor` | `points` [{id,time,x,y}] trajetória, `clicks` [{id,time}] (onda + aperto), `size`, `color`, `style` arrow/dot, `smoothing`, `rippleColor`. O cursor aparece desde o `start` da camada, **parado no 1º ponto** até o tempo dele: para ele surgir já se mexendo, comece a camada nesse instante (pontos a partir de 0) ou dê um fadeIn em `opacity` até lá |
| `null` | `size` (só a alça no editor). **Nunca é desenhada** — serve de pai para mover um grupo (veja *Parenting*) |
| `comp` | `compId`, `width`, `height` (tamanho desenhado), `time` (time remap via keyframes em `props.time`), `speed`, `loop` (veja *Composição*) |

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

### Tempo em frames ou batidas

No SDK, pense na unidade da edição: `const T = timeline({ fps: 30, bpm: 120 })` → `T.t('f72')` (frame 72 = 2,4 s),
`T.t('b12')` (batida 12), `T.t('bar2+f3')`, e `T.kf('b4', 1, ease.out)` cria um keyframe na batida 4. Use o mesmo fps e
a mesma grade de batidas do `project()` (`beat: { bpm, offset, beatsPerBar }`). `parseTime(spec, { fps, bpm })` faz a
conversão avulsa. O `project.json` guarda sempre segundos.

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

### Animação de texto (`props.animator`)

Anima **cada letra, palavra ou linha** com defasagem. É a ferramenta principal de tipografia cinética.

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

- **`x`/`y` em alturas de linha** (1 = uma linha), então funcionam em qualquer tamanho de fonte. `y: 1.15` + `clip` = "sobe da máscara".
- `delay` da entrada conta do início da camada. A duração total ≈ `delay + duration + stagger × (unidades − 1)`.
- Receitas: **rise** (acima); **pop** `scale 0, rotation −25, opacity 0, spring 200/12`; **drop** `y −1.6, rotation 40, order random, spring 170/14`;
  **center** `scale 0.2, opacity 0, order center`; **typewriter** = `typing` (veja *Texto vivo*);
  **saída** `out: { y: −1.15, easing expoIn, duration 0.32, stagger 0.018, delay 0.05 }`.
- `motion_presets` (CLI `motionlabs presets [pasta]`) devolve esses objetos prontos.

**Texto v2 — campos extras de cada fase (`in`/`out`)**, todos opcionais:

- `blur`: desfoque em **em** (fração do tamanho da fonte; `0.4` = 40% do fontSize) — "chega desfocado".
- `spread`: tracking a partir do centro da linha (`1` = unidades duas vezes mais afastadas, `−0.5` = apertadas).
- `color`: a unidade nasce (in) / termina (out) nessa cor e passa para a cor do texto.
- `scatter: { x?, y?, rotation?, scale? }`: deslocamento **aleatório por unidade** (semente = `animator.seed`), ± esses valores
  (x/y em alturas de linha, rotation em graus, scale como ± fator) — "as letras chegam de lugares diferentes".

```jsonc
"in": { "delay": 0.2, "duration": 0.9, "stagger": 0.03, "easing": { "type": "cubicBezier", "x1": 0.16, "y1": 1, "x2": 0.3, "y2": 1 },
        "x": 0, "y": 0, "scale": 1, "rotation": 0, "opacity": 0, "blur": 0.5, "spread": 1.2, "scatter": { "y": 1.5, "rotation": 30 } }
```

**Seletor (`animator.selector`)** — a janela do After Effects: aplica valores a um trecho do texto, com força dada pela forma.
Funciona sozinho (sem `in`/`out`) ou por cima deles.

```jsonc
"selector": { "start": 0, "end": 30, "offset": -30,       // janela em % do texto; offset desloca a janela (−100…100)
              "shape": "smooth",                            // square | rampUp | rampDown | triangle | round | smooth
              "amount": 1,                                  // força 0..1
              "x": 0, "y": -0.45, "scale": 1.25, "rotation": 0, "opacity": 1, "blur": 0, "spread": 0, "color": "#7BDCB5" }
```

Anime a janela com keyframes em `"props.animator.selector.offset"` (ou `.start`/`.end`):
- **onda**: janela de 30% com `shape: smooth`, `y` negativo e cor; `offset` de −30 a 100 (+ `loop` para repetir);
- **karaokê**: `start: 0, end: 0`, `shape: square`, `color` de destaque; `end` sobe de palavra em palavra com easing `hold`
  (`unit: "word"`) — veja `projects/text-v2-demo.motion` e as receitas `selector-wave`, `karaoke-words`, `focus-pull`, `shine-sweep`.

### Texto vivo (trechos, digitação, scramble, troca)

Tudo numa camada só, determinístico (só depende do tempo e da `seed`).

**Texto rico (`props.spans`)** — trechos com cor, peso e itálico próprios, na mesma linha; `\n` pode cair dentro de um trecho.
`content` continua sendo o texto puro (o lint lê dele): os trechos são desenhados enquanto o texto deles, junto, for igual a
`content` — se alguém editar só o `content`, a camada volta a texto simples. Num JSON escrito à mão pode deixar `content: ""`:
ele é preenchido com o texto dos trechos ao abrir.

```jsonc
"content": "Made for the way you think",
"spans": [{ "text": "Made for the way you " }, { "text": "think", "color": "#FBC751", "italic": true, "weight": 900 }]
```
SDK: `layer.text(['Made for the way you ', { text: 'think', color: '#FBC751', italic: true }], { size: 96 })`.
Os animadores (in/out/seletor, digitação…) funcionam por cima: cada letra mantém a cor/peso do seu trecho.

**Digitação (`animator.typing`)** — as letras aparecem em ordem a `cps` por segundo (ou espalhadas em `duration` s), depois
de `delay`; espaços não gastam tempo. `caret` desenha o cursor depois da última letra: fixo enquanto digita, piscando
(período `blink` s; `0` = não pisca) antes e depois.

```jsonc
"animator": { "unit": "letter", "order": "forward", "seed": 1, "clip": false, "in": null, "out": null,
              "typing": { "delay": 0.3, "cps": 14, "caret": { "color": "#FBC751", "blink": 1 } } }   // caret.width em px (padrão 6% da fonte)
```
SDK: `textAnim.typewriter({ cps: 14, delay: 0.3, caret: { color: '#FBC751' } })` (`caret: true` = cor do texto; `stagger` =
segundos por letra, o jeito antigo). Fica pronto em `delay + (letras − 1) / cps`.

**Scramble (`animator.scramble`)** — cada letra passa por `glyphs` caracteres aleatórios de `charset` (semente = `seed`) durante
`duration` s e assenta na letra certa; uma onda com `stagger` s entre letras (na `order` do animador), ou `together: true`:
todas começam embaralhadas em `delay` e assentam uma a uma. `color` tinge as letras enquanto embaralham. Minúsculas embaralham
em minúsculas. SDK: `textAnim.scramble({ duration: 0.7, stagger: 0.05, color: '#FBC751' })`.

**Troca de palavra (`animator.swap`)** — em `at` s (tempo da camada) o texto vira `to`, letra a letra: as antigas sobem e somem
(`y` alturas de linha), as novas sobem de baixo, `stagger` s entre letras; com `clip: true` passam por uma máscara. O texto
novo mantém a borda de alinhamento do antigo (esquerda/centro/direita). SDK: `textAnim.swap('depois', 1.5)` ou numa entrada:
`textAnim.rise({ swap: { to: 'depois', at: 1.6 } })`. O lint mede a caixa com o maior dos dois textos.

### Texto em curva (`props.onPath`)

As letras assentam sobre um caminho bezier (a linha de base fica no caminho), cada uma girada na tangente.

```jsonc
"onPath": { "path": { "vertices": [[-420,120],[0,-160],[420,120]], "inTangents": [[0,0],[-260,0],[0,0]],
                      "outTangents": [[0,0],[260,0],[0,0]], "closed": false },
            "offset": 0, "align": "center", "baselineShift": 0 }
```

- `path` no **espaço local** da camada ((0,0) = posição x/y): mova/gire/escale a camada normalmente (selo girando = `rotation`).
- `align`: `start` | `center` | `end` — o texto começa no início, centraliza no meio ou termina no fim do caminho; `offset` (px) desloca
  a partir daí e é animável em **`"props.onPath.offset"`** (texto correndo pela curva). `baselineShift` > 0 afasta as letras da curva.
- Caminho **fechado** dá a volta (o texto passa do fim para o começo); no **aberto**, letras além das pontas não são desenhadas.
- Todos os animadores de letra funcionam na curva (`rise`, `words`, `pop`, `center`, `drop`, `typewriter`, seletor); com `clip: true`
  cada letra surge de dentro de uma faixa sobre a própria linha de base, acompanhando a curva.
- SDK: `layer.text('…', { onPath: { path: v.shape.circle(300), align: 'start' } })` — `v.shape.circle/ellipse/points(…, { smooth: 1 })`
  geram o caminho. O círculo começa no topo e corre no sentido horário (letras por fora). Para um selo, a frase precisa
  encher a circunferência (2πr): repita-a com separadores.
- Exemplos: `projects/textpath-demo.motion` (arco, onda com offset correndo, selo girando) e as receitas `circular-badge-text`,
  `text-along-wave`, `text-on-arc-reveal`.

### Caminhos de propriedade

Keyframes e expressões são indexados pelo **caminho** da propriedade:

- Transformação: `x y scale scaleX scaleY rotation opacity anchorX anchorY`.
- `color` = atalho de `props.color` (texto, forma, cursor).
- **Qualquer número ou cor em `props`**: `props.width`, `props.height`, `props.cornerRadius`, `props.strokeWidth`,
  `props.strokeColor`, `props.fontSize`, `props.letterSpacing`… (cor = `#RRGGBB` ou `#RRGGBBAA`).

```jsonc
"keyframes": { "props.width": [ { "id": "w0", "time": 0, "value": 0,   "easing": { "type": "cubicBezier", "x1": 0.16, "y1": 1, "x2": 0.3, "y2": 1 } },
                                { "id": "w1", "time": 0.5, "value": 640, "easing": { "type": "linear" } } ],
               "color":       [ { "id": "c0", "time": 0, "value": "#3A5FA8", "easing": { "type": "hold" } },
                                { "id": "c1", "time": 1, "value": "#B4552F", "easing": { "type": "linear" } } ] }
```

Caminho inexistente ou não animável (`start`, `duration`, ids, textos) é recusado na validação com a lista do que é animável.

### Expressões (`expressions`)

Geradores puros e determinísticos — **não é código**. Mapa caminho → expressão ou lista:

```jsonc
"expressions": {
  "rotation": { "type": "wiggle", "freq": 1, "amp": 4, "seed": 1, "octaves": 1 },        // tremor orgânico ±amp
  "y":        { "type": "oscillate", "freq": 0.5, "amp": 18, "phase": 0, "wave": "sine" }, // sine|triangle|square|saw
  "scale":    [ { "type": "posterize", "fps": 8 }, { "type": "wiggle", "freq": 2, "amp": 0.05 } ],
  "x":        { "type": "link", "layer": "lider", "prop": "x", "mult": 1, "add": 0, "delay": 0.1 },
  "props.width": { "type": "loop", "mode": "pingpong" }                                    // cycle|pingpong|offset
}
```

**Ordem de aplicação** numa propriedade: (1) `posterize` e `loop` mudam o **tempo** usado para ler os keyframes;
(2) `link` **substitui** o valor base pelo de outra camada (mesma cena, em `t − delay`, `× mult + add`);
(3) `wiggle` e `oscillate` **somam** por cima. `loop` precisa de ≥ 2 keyframes; `offset` acumula (rotação infinita
com keyframes 0→90). `wiggle`/`oscillate` só valem para números. Link sem ciclos (A→B→A é recusado).

### Trajetória curva (`motionPath`)

Posição em curva bezier, como o motion path do After Effects. **Substitui x/y**: keyframes de x/y junto são recusados.
Expressões `wiggle`/`oscillate`/`posterize` em x/y **somam por cima da curva** (ex.: câmera na mão sobre o caminho);
`link`/`loop` em x/y são recusados. Um `link` de outra camada para o x/y desta lê a posição na curva.

```jsonc
"motionPath": { "autoOrient": true, "points": [
  { "id": "p0", "time": 0,   "x": 100, "y": 1500, "inX": 0,    "inY": 0,   "outX": 160, "outY": -260, "easing": { "type": "easeInOut" } },
  { "id": "p1", "time": 1.2, "x": 980, "y": 700,  "inX": -200, "inY": 120, "outX": 0,   "outY": 0,    "easing": { "type": "linear" } } ] }
```

- `in*`/`out*`: alças em px **relativas ao ponto** (0 = reta). A curva passa por todos os pontos.
- `easing` do ponto = **velocidade** até o próximo (a velocidade ao longo da curva é uniforme antes do easing).
- `autoOrient`: gira a camada na direção do movimento (somado a `rotation`) — aviões de papel, setas, carros.
- SDK: `path.smooth([{time,x,y}, …], { autoOrient })` calcula alças suaves (Catmull-Rom); `path(points)` usa as suas.

### Parenting e `null`

`"parent": "<id>"` faz a camada herdar **posição, rotação e escala** de outra camada da **mesma cena** (opacidade não).
O `x/y` do filho fica **no espaço do pai**: `(0, 0)` = ponto de ancoragem do pai. Uma camada `null` é invisível e
serve de controle: anime o null e o grupo inteiro se move.

```jsonc
{ "id": "grupo", "type": "null", "x": 540, "y": 960, "props": { "size": 120 },
  "keyframes": { "rotation": [ { "id": "r0", "time": 0, "value": -8, "easing": { "type": "spring", "stiffness": 170, "damping": 20, "mass": 1 } },
                               { "id": "r1", "time": 0.8, "value": 0, "easing": { "type": "linear" } } ] }, /* …campos comuns */ },
{ "id": "lua", "type": "shape", "parent": "grupo", "x": -220, "y": 0, /* 220 px à esquerda do null */ /* … */ }
```

Pai inexistente, de outra cena ou em ciclo é recusado. SDK: `layer.null({ id: 'grupo', … })` e `parent: 'grupo'` (ou o próprio objeto).

**Follow-through:** adicione `lag: 0.12` ao filho (JSON e SDK: `layer.rect({ parent: grupo, lag: 0.12, ... })`).
O atraso é estático, em segundos não negativos, e vale para toda a transformação herdada, inclusive 3D.
O filho mantém seus keyframes, opacidade e intervalo de exibição no tempo atual; a câmera também não atrasa.
Cada ligação amostra a pose completa do pai em `tempoDaCena - lag`: atrasos se somam numa cadeia.
Antes do primeiro keyframe, ele mantém o primeiro valor; expressões conservam sua avaliação normal em tempos negativos.
Sem pai, lag não tem efeito; ausente ou zero preserva o comportamento anterior. No editor: **Atraso**, ao lado do seletor de pai.
Não é exportado para Lottie (há aviso); use vídeo para preservar o resultado.

### Câmera 3D: órbita, dolly e lente

Ative `props.mode: "3d"` na camada `camera` (o padrão continua `"2d"`). A primeira câmera ativa/visível vale
para a cena ou precomp. Camadas comuns também viram planos sob essa câmera; `parallax: 0` mantém HUDs fixos.

- `x/y/z`: alvo observado, em coordenadas de mundo. `props.orbitX/orbitY`: órbita vertical/horizontal em graus.
  `rotation` continua sendo o roll; `scale`/zoom amplia a lente.
- `props.fov`: campo de visão horizontal em graus, 1–179 (padrão 40). Menor amplia, maior abre o enquadramento.
- `props.dolly`: deslocamento em pixels em direção ao alvo; negativo afasta. A distância inicial do olho é
  `settings.perspective` (ou o padrão proporcional à largura); a aproximação para a 1 px do alvo. Mudar a lente
  não muda essa distância: dolly altera a relação de tamanho entre planos em profundidades diferentes.
- Paralaxe fracionária atenua pan, órbita, dolly, roll e lente. Seleção, arraste, caneta, trajetórias e cursor usam
  a mesma projeção do render. Ordenação usa a profundidade vista pela câmera, preservando grupos e separadores 2D.
- Editor: selecione a câmera e marque **Câmera 3D**. Órbita X/Y, Dolly, Campo de visão e Alvo Z aceitam keyframes.
  O blur da câmera e o automático funcionam depois da projeção; `motionBlur: false` por camada prevalece.
- Lottie não representa essa câmera: a exportação avisa; use vídeo para preservar a perspectiva. A estimativa
  geométrica do lint ainda é 2D; confirme o enquadramento 3D com stills e lint de pixels.

```ts
layer.camera({ mode: '3d', x: 960, y: 540, fov: 40, motionBlur: true,
  keys: { orbitY: [kf(0, -25), kf(2, 25)], dolly: [kf(0, 0), kf(2, 180)] } })
```

No SDK, informar `fov/orbitX/orbitY/dolly` ou seus keyframes também ativa 3D, salvo `mode: '2d'` explícito.
No JSON/MCP/timeline_edit, os caminhos são `props.fov`, `props.orbitX`, `props.orbitY`, `props.dolly`.

### Câmera 2D (`camera`) e `parallax`

Para pan, zoom e chicote **da cena inteira**, use uma camada `camera` em vez de animar cada camada.

```jsonc
{ "id": "cam", "type": "camera", "x": 540, "y": 960, "scale": 1, "rotation": 0, /* …campos comuns */
  "props": { "centerX": 540, "centerY": 960 },
  "keyframes": { "scale": [ { "id": "z0", "time": 0, "value": 1, "easing": { "type": "cubicBezier", "x1": 0.65, "y1": 0, "x2": 0.35, "y2": 1 } },
                            { "id": "z1", "time": 3, "value": 1.15, "easing": { "type": "linear" } } ] } }
```

- `props.centerX/centerY` = o **centro do quadro** (com x/y iguais a eles, a câmera não muda nada).
- **`x`/`y` = o ponto da cena mostrado no centro do quadro** (pan), **`scale` = zoom** (2 = 2×), **`rotation` = roll**.
- Nunca é desenhada. Só a **primeira câmera ativa e visível** da cena (ou da composição) vale.
- Cada camada segue a câmera conforme seu **`parallax`**: `1` (padrão) = acompanha tudo; `0` = fixa na tela (legendas, HUD,
  logo no canto); `0.3` = fundo distante (mexe pouco); `1.5` = primeiro plano (mexe mais). Assim um pan com camadas em
  0.3 / 1 / 1.5 vira profundidade de verdade.
- Chicote (whip pan): `x` da câmera desloca uma largura de quadro em ~0.3 s com expoIn.
- **`props.motionBlur: true`** na câmera dá motion blur a todas as camadas que a seguem (`parallax` ≠ 0) — chicotes e
  zooms rápidos; camadas HUD (`parallax: 0`) ficam nítidas. Usa `settings.shutterAngle`/`motionBlurSamples`; em chicotes
  muito rápidos, 12–16 amostras evitam o "degrau". Exemplo: `projects/camera-demo.motion` (chicote em 2.4–3.0 s).
- **No SDK:** `layer.camera({ zoom, rotation, motionBlur, keys: { x, y, zoom } })` — o centro (e x/y padrão) é o do
  quadro, preenchido por `project()`; `parallax` é opção de qualquer camada (`layer.text('HUD', { parallax: 0 })`).

### Blend modes (`blendMode`)

`normal` (padrão), `multiply`, `screen`, `overlay`, `darken`, `lighten`, `color-dodge`, `color-burn`, `hard-light`,
`soft-light`, `difference`, `exclusion`, `hue`, `saturation`, `color`, `luminosity`, `add`.
Use `multiply` para sombras e texturas sobre fundo claro, `screen`/`add` para brilhos e luz sobre fundo escuro,
`overlay` para granulado/textura. `add` soma **em luz linear** (como luz de verdade): vermelho + verde = amarelo, três
luzes RGB se encontram em branco, e tons médios somam sem virar branco chapado (um `lighter` em sRGB estoura bem antes).

## Composição (efeitos, máscaras, mattes, precomps, motion blur)

Campos opcionais de qualquer camada. Tudo que é número ou cor é animável por caminho.

**Efeitos** (`effects`, aplicados em ordem; `name` único na camada) → anime `effects.<nome>.<campo>`:

| type | campos (padrão) | uso |
|---|---|---|
| `blur` | `radius` 10 | profundidade, foco, transições por desfoque |
| `dropShadow` | `color` #000, `opacity` .5, `angle` 135, `distance` 12, `softness` 16 | cards e produtos "descolados" do fundo |
| `glow` | `radius` 20, `intensity` 1, `color` (opcional) | neon, brilho de destaque |
| `colorAdjust` | `brightness` 1, `contrast` 1, `saturation` 1 (fatores), `hue` 0 (graus) | grade de cor, fotos lavadas |
| `tint` | `color` #fff, `amount` 1 | recolorir ícone/logo |
| `echo` | `count` 4, `delay` .05, `decay` .6 | rastro de movimento |
| `glitch` | `amount` .08 (deslocamento das fatias, fração da largura), `rgbSplit` 14 px, `slices` 7, `times` [] ou `every` s a partir de `start`, `duration` .22, `seed` 1 | falha digital em golpes curtos (gancho, troca de cena, "erro" virando solução); sem `times`/`every` = aberração cromática leve constante. Use em 1–3 momentos, não o vídeo todo |
| `lut` | `assetId` (um `.cube` importado), `amount` 1 | gradação só desta camada (um produto mais frio, um flashback); para o vídeo todo use `settings.grade` |
| `bloom` | `threshold` .6 (0–1), `intensity` 1, `radius` 40, `scales` 4 (2–5), `color` (opcional) | as partes **claras** transbordam luz (sol, texto branco, tela, faísca), em várias escalas e em luz linear |
| `edgeGlow` | `width` 12, `color` #7CF7FF, `color2` (degradê, opcional), `angle` 0, `intensity` 1, `inner` .35, `outer` 1 | contorno luminoso a partir do alfa: painel/pílula neon, texto ou logo com borda de luz, vídeo/imagem recortado |
| `sheen` | `angle` 20, `width` 80, `color` #fff, `intensity` .8, `progress` 0→1 (anime) | faixa de luz que atravessa a camada, recortada pelo alfa: título que "brilha", CTA reluzindo |

```jsonc
"effects": [ { "type": "blur", "name": "foco", "radius": 24 } ],
"keyframes": { "effects.foco.radius": [ { "id": "b0", "time": 0, "value": 24, "easing": { "type": "cubicBezier", "x1": 0.16, "y1": 1, "x2": 0.3, "y2": 1 } },
                                        { "id": "b1", "time": 0.8, "value": 0, "easing": { "type": "linear" } } ] }
```

**Luz e VFX (bloom, edgeGlow, sheen)** — calculados na CPU em float e **luz linear** (determinísticos, sem GPU). A luz é
somada canal a canal com um ombro suave: pouca luz soma fiel, muita luz se aproxima do máximo sem estourar em branco
chapado, e o que já é branco continua branco (um bloom roxo sobre texto branco deixa o texto branco e o halo roxo).
- **Brilho de verdade = `bloom`, não círculos desfocados empilhados.** Em vez de um blob radial atrás do botão, ponha
  `fx.bloom` no próprio botão/tela (o que é claro brilha) e anime `effects.<nome>.intensity` no clique.
- `bloom.threshold`: 0,5–0,7 só faz brilhar o que é quase branco; 0,15–0,3 faz cores fortes (laranja, ciano) brilharem.
  `radius` é o alcance da escala mais larga; `scales` 4–5 dá o halo longo e macio. `intensity` 1–2,5.
- `edgeGlow` funciona em qualquer coisa com alfa (forma, vetor, texto, imagem PNG, vídeo com alfa). `outer` é o halo de
  fora, `inner` a luz que entra na forma; `color2` + `angle` fazem o degradê (ciano → violeta, o "neon" de painel).
- `sheen` soma luz: em branco puro não aparece (já está no máximo) — use em texto/forma colorida ou mais escura. SDK:
  `fx.sheen({ at: 1.2, duration: 0.8 })` já cria os keyframes de `progress` (0 → 1). Uma passada por elemento, no pouso.
- Custo: cada um lê e processa os pixels da camada (bloom com raio grande é o mais caro); use nos destaques, não em
  todas as camadas. Exemplo completo: `scripts/fx-light-demo.ts` (projeto `projects/fx-light-demo.motion`).

```ts
layer.rect({ width: 600, height: 196, radius: 98, color: '#1C1E24',
  effects: [fx.edgeGlow({ color: '#3EC5FF', color2: '#8E6CFF', width: 34 }), fx.bloom({ threshold: 0.3, radius: 70 })] })
layer.video(ui, { effects: [fx.bloom({ name: 'luz', threshold: 0.35, intensity: 0, radius: 120, scales: 5, color: '#6A5BFF' })],
  keys: { 'effects.luz.intensity': [kf(0.85, 0, ease.out), kf(1.15, 1.6)] } })   // a tela "acende" no clique
```

**Máscaras** (`masks`) recortam a camada em formas no **espaço local** dela ((0,0) = posição da camada, isto é, o ponto de
ancoragem). Em `rect` e `ellipse`, **`x`/`y` é o CENTRO da forma** (não o canto) — para cobrir uma caixa de largura `w`
ancorada no centro, use `x: 0, y: 0, width: w`:
`{ "name": "janela", "shape": "rect|ellipse|path", "x": 0, "y": 0, "width": 600, "height": 260, "roundness": 0,
"feather": 12, "opacity": 1, "mode": "add|subtract|intersect", "inverted": false }` (`path` = bezier com `vertices`,
`inTangents`, `outTangents`, `closed`). Revelação clássica: anime `masks.janela.width` de 0 até a largura com expoOut.

**Matte** (`matte: { "layer": "<id>", "mode": "alpha|alphaInverted|luma|lumaInverted" }`): a camada só aparece onde a
camada fonte (mesma cena) é opaca (alpha) ou clara (luma). Foto dentro do texto = imagem com matte no texto. A fonte
normalmente fica `"visible": false` — o lint avisa (`matte-source-visible`). Sem ciclos, sem apontar para si mesma.

**Motion blur**: `"motionBlur": true` na camada; qualidade em `settings.shutterAngle` (180 = cinema) e
`settings.motionBlurSamples` (8; cada amostra redesenha a camada). Use só no que se move rápido.
Mais simples: `settings.autoMotionBlur: true` liga o desfoque **só nas camadas que se movem rápido naquele quadro**
(> ~6 px, 2° ou 3 % de escala por quadro) — entradas e saídas ganham rastro e o que está parado continua nítido;
`"motionBlur": false` numa camada a deixa de fora (texto pequeno que precisa ser lido em movimento, por exemplo).

**Camada HTML** (`layer.html(markup, { width, height, css, vars })`, tipo `html`): HTML/CSS desenhado pelo navegador
do preview e do export — **o jeito certo de fazer telas de produto, janelas de app, editor de código, dashboards e
cards de interface** (em vez de dezenas de retângulos e textos). Determinística: sem scripts; animações/transições CSS
ficam desligadas. O que se mexe vem de `vars`, animáveis por keyframe (`keys: { 'props.vars.progress': [kf(0, 0), kf(2, 100)] }`)
e que chegam ao markup como variável CSS (`width: calc(var(--progress) * 1%)`) e como texto (`{{progress}}`; `{{n:0}}` =
0 casas, padrão até 2; `{{preco:2:pt-BR}}` = separadores do idioma, "10,55", "4.820"). `{{asset:<id>}}` insere uma imagem do projeto; as fontes importadas no projeto (e as embutidas
citadas no CSS, ex. `font-family: Inter`) funcionam dentro. A caixa é `width × height` px; posição/escala/3D/efeitos são
os da camada, como em qualquer outra — combine com **Planos 3D** para a tela inclinada em perspectiva.
- Rasteriza na resolução em que aparece (zoom/3D continuam nítidos). Cada valor novo de `vars` é uma nova rasterização
  (~5–20 ms); anime poucas vars por camada e use transformações da camada para os movimentos grandes.
- Exportação Lottie não leva a camada HTML.

**Planos 3D** — `rotationX` (inclina: topo se afasta com valor +), `rotationY` (gira: borda direita se afasta com +) e
`z` (profundidade em px: + mais longe e menor, − mais perto) em qualquer camada ou null, todos animáveis. Com um deles
≠ 0 na camada ou num pai, a camada vira um **plano 3D** visto em perspectiva: `settings.perspective` (distância focal
em px; padrão ≈ 1,39 × a largura = lente de 50 mm; menor = perspectiva mais forte), olhando para o centro do quadro.
- **Painel de interface inclinado com conteúdo:** um `null` com `rotationY: -18, rotationX: 8` e o painel, os textos e os
  botões como filhos (`parent`) — tudo gira junto, como um objeto só. Filhos do mesmo grupo 3D mantêm a ordem da
  timeline entre si; grupos/camadas 3D diferentes em sequência na timeline são desenhados do mais longe ao mais perto.
- **Entrada em profundidade:** `z: [kf(0, 1200, ease.expoOut), kf(0.8, 0)]` + `rotationX` caindo para 0 — o card vem de
  longe e assenta. **Virar um card:** `rotationY` de 0 → 180 (o verso é o mesmo desenho espelhado).
- O 3D é desenhado na CPU (determinístico, igual no preview e no export) e respeita efeitos, máscaras e blend da camada
  (o efeito é aplicado no plano, antes da perspectiva). Não há interseção entre planos nem luz/sombra 3D.
- **Motion blur 3D:** `motionBlur: true` amostra o plano já projetado, incluindo movimento de pais e câmeras 2D/3D.
  Usa `settings.shutterAngle` e `motionBlurSamples`; `autoMotionBlur` detecta movimento rápido pelas bordas projetadas.
  `motionBlur: false` desliga também o blur automático e o da câmera nessa camada. Mais amostras custam mais render;
  no 3D, cada amostra rasteriza e projeta a camada. HTML animado aguarda as imagens de todos os instantes amostrados.
- **Editor:** painel **Plano 3D** com Rotação X/Y e Profundidade, todos com keyframes; vale também para nulls.
  Em **Configurações do projeto**, Perspectiva 3D ajusta a distância focal e pode voltar ao padrão automático.
  O desfoque automático também pode ser ativado ali. A câmera da cena pode ser 2D ou 3D (veja a seção de câmera acima).
- **Manipulação no preview:** seleção e alças acompanham o plano em perspectiva. O clique respeita a ordem de
  profundidade usada no render; arrastar, escalar e girar convertem o mouse para o plano local, incluindo pais e câmera.
  Planos de perfil (sem área) ou atrás da câmera não recebem cliques. Caneta, vértices e tangentes vetoriais também
  usam perspectiva, inclusive dentro de grupos animados. Pontos e alças de `motionPath` são editados no espaço do pai
  à profundidade atual da camada; cada arraste é desfeito com um undo. O `cursor` também acompanha os planos 3D:
  trajetória, aperto/onda de clique e blur usam perspectiva; seus pontos e o arraste da trajetória inteira respeitam
  pais e câmera. A onda fica no plano do cursor e acompanha a posição atual, como no cursor 2D.

**Precomps** (`project.comps` + camada `comp`): uma composição tem canvas e tempo próprios e é reutilizável.

```jsonc
"comps": [ { "id": "selo", "name": "Selo girando", "width": 400, "height": 400, "duration": 2, "layers": [ /* coords da comp */ ] } ],
// numa cena:
{ "id": "ly9", "type": "comp", "x": 860, "y": 380, "props": { "compId": "selo", "width": 400, "height": 400, "time": 0, "speed": 1, "loop": true }, /* … */ }
```

- Sem keyframes em `props.time`, a comp toca a partir de 0 em `speed` e repete se `loop`.
- **Time remap**: keyframes em `"props.time"` (segundos da comp) — congelar (valor fixo), câmera lenta, reverso.
- Uma comp não pode conter a si mesma (direta ou indiretamente); `compId` precisa existir.
- SDK: `fx.blur/dropShadow/glow/colorAdjust/tint/echo/glitch/lut/bloom/edgeGlow/sheen`, `mask.rect/ellipse/path` (todos aceitam `keys` por campo),
  opções `effects`, `masks`, `matte: { layer, mode }`, `motionBlur`; `comp(nome, {width, height, duration}, camadas)`,
  `layer.comp(c, { timeRemap, speed, loop })` e `project({ …, comps: [c] })`. `motion_presets` (CLI `motionlabs presets`) traz exemplos prontos.
- Custo: o lint `heavy-effects` avisa blur > 40 px em camadas grandes e motion blur em muitas camadas.
- **Gradação de cor (o vídeo todo)**: `settings.grade` = `{ exposure, contrast, saturation, temperature, lut, lutAmount }`
  aplicada no quadro pronto, depois de todas as camadas. `exposure` em stops (0,3 = um pouco mais claro), `temperature`
  −1 frio … 1 quente, `lut` = id de um LUT 3D `.cube` importado (`motionlabs assets <pasta> filme.cube` /
  `importAssets`; exportado do Resolve/Premiere/Photoshop) e `lutAmount` 0–1. SDK: `project({ …, grade: { lut: cube.id,
  lutAmount: 0.8, exposure: 0.1 } })`. Use uma gradação leve e única para "colar" o vídeo (o mesmo clima em todas as
  cenas); LUT forte + muita saturação vira cara de filtro. Exemplo: `examples/lut-demo.ts`.
- **Texto dentro de comps**: o que conta é o tamanho na tela final, `fontSize × escala da comp`. Em 9:16, texto para
  ser lido precisa de ≥ 58 px na tela (3% da altura; o lint `tiny-text` avisa abaixo de ~44 px, e entre 44–58 px só serve
  para texto secundário) — numa comp desenhada a 50% use ≥ 116 px. UI de mockup que não precisa ser lida (listas, rótulos
  de app) pode ficar menor se tiver opacidade < 0.35 (o lint a trata como decorativa) ou rode `lint --off tiny-text` só
  naquela etapa. Mensagem importante nunca fica só dentro do mockup em tamanho de UI: repita-a fora, grande.

## Transições (padrão obrigatório)

As cenas cortam seco. Uma transição é **uma camada de cobertura no fim da cena que sai**, e a próxima cena **começa
com um fundo da mesma cor**. Assim o corte fica invisível.

- **Círculo**: elipse do tamanho da diagonal ×2, `scale 0→1` com expoIn em ~0.45 s, `start = duração da cena − 0.45`.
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
- **Fechamento**: logo com mola, tagline palavra por palavra, CTA (pílula com `scaleX 0 → 1` backOut). Segure 1 s parado no fim.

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
| dados | bar-grow, line-draw-chart, ring-progress, stat-counter, route-map, pie-chart, audio-waveform, stat-ring-counter, countdown-launch, timeline-steps, progress-goal |
| logo | *logo-draw-fill (vector), *burst-reveal, *mask-reveal, *logo-blur-scale, *logo-light-sweep, logo-sting-end |
| fundo | gradient-shift, floating-shapes, grid-dots, flow-field-bg, starfield-bg, bokeh-bg, mesh-gradient-bg, waves-bg, halftone-bg, ascii-bg, dot-grid-bg, blob-bg |
| cena | hook-kinetic, product-hero, feature-grid, cta-final, review-card-proof, comparison-columns, social-proof, signature-end, testimonial-quote, testimonial-rich |

- `camera-*` adicionam uma **câmera 2D real** (move a cena inteira): textos e logos que devem ficar parados na tela
  precisam de `parallax: 0`. `camera-whip-pan` liga `motionBlur` na câmera. As outras receitas de câmera (*push-in, *orbit…)
  animam só a camada escolhida.
- Receitas de **componente** (`cta-button-click`, `lower-third-credit`, `phone-mockup`…) colocam um componente embutido:
  os parâmetros são os do componente, mais `posX`/`posY` (fração do quadro), `fit` (tamanho máximo) e `length` (duração).
  `countdown-launch` dura `from` + 1 s (um segundo real por número); `mode: "clock"` vira relógio de lançamento em
  4 cards (`clock: "02:14:30:05"` = DD:HH:MM:SS, `from` = quantos segundos correm, nomes em `units`); `ring: false` tira
  o anel e `goColor` pinta o "JÁ!" (vazio = cor do anel) — não pinte o anel da cor do fundo para escondê-lo.
- **Receitas v1.1 com os recursos novos por padrão** (use-as em vez de montar à mão):
  - `ui-panel-3d` — painel de interface inclinado em 3D (null com `rotationX/rotationY/z`, painel e textos como filhos), vindo
    de z alto com expoOut e girando devagar depois (keyframe `continuous`), borda neon `edgeGlow` (`tilt`, `tiltX`, `glow`, `glow2`).
  - `card-flip-3d` — card que chega do fundo e vira 0 → 180° em `at` s trocando `front` por `back` (o verso é desenhado certo).
  - `depth-stack` — cards empilhados em z (`items` "A|B|C"); um a um o da frente avança para a câmera e sai, a pilha anda.
  - `title-sheen` — título que sobe e é atravessado uma vez por um `sheen` (use cor que não seja branco puro: a luz soma).
  - `cta-bounce` — botão que entra com `ease.back(2.5)` e, no `click`, afunda e acende com `bloom`.
  - `word-swap` — frase fixa (`lead`) com a palavra de destaque trocando no lugar (`words` "cria|edita|publica"), animador `swap`.
  - `prompt-typing` — caixa de prompt com borda luminosa, texto digitado com cursor (`typing`) e o trecho `highlight` em
    texto rico (`spans`); o botão de enviar pula no fim.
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

## Procedurais (camada desenhada por código)

Quando o que você quer não é keyframe — partículas, campos de fluxo, ondas de áudio, gráficos gerados, texturas —
use uma camada `procedural`. Ela chama uma função pura de (tempo, parâmetros, seed): mesmo instante → mesmo desenho.

```jsonc
{ "id": "ly7", "type": "procedural", "x": 540, "y": 960, /* …campos comuns */
  "props": { "fn": "particles.burst", "width": 900, "height": 900, "seed": 9, "params": { "count": 140 },
             "clip": false, "time": 0, "speed": 1 } }
```

- **Embutidos**: `procedural_list` (CLI `motionlabs procedural list`) mostra todos com descrição e parâmetros —
  `particles.burst/confetti/field/sparkle`, `flow.field`, `space.starfield`, `gradient.mesh`, `waves.lines`, `audio.waveform`,
  `grid.dots`, `shape.blob/ripple`, `map.route`, `chart.bars/line/pie/counter`, `texture.halftone/ascii`, `code.typing`,
  acabamento `texture.grain`, `light.leaks`, `fx.glitch`, `texture.paper`, `texture.halftone-overlay` e o fundo
  `bg.gradient-noise`. Parâmetro `font` (chart.counter/chart.bars, legendas) aceita as fontes embutidas como `layer.text`.
  `chart.bars` aceita `labels: "Jan|Fev|Mar"`, `showValues` (+ `prefix`/`suffix`/`decimals`, contam junto com a barra) e
  `delay`; negativos crescem para baixo de uma linha do zero, `decimals: -1` (padrão) decide pelas casas dos dados e
  agrupa milhar em pt-BR (`US$ 1.234.567,89`), rótulo longo encolhe/quebra/ganha "…". **Referência e fecho** (depois
  que as barras crescem): `baseline: 14` + `baselineLabel: "antes da Pauta"` (linha tracejada da esquerda para a
  direita; o rótulo foge dos valores), `trend: true` (linha pelo topo das barras com ponto na ponta, `trendColor`) e
  `endLabel: "+6h livres"` (selo que salta acima da barra em destaque ou da última; `endColor`/`endTextColor`).
  O selo tem o tamanho dos valores e o rótulo da referência 0,8 dele; `labelSize` (px) fixa os dois.
  Componentes com parâmetro do tipo `comp` (ex.: `phone-frame` → `screenComp`) mostram uma **composição do
  projeto** naquele espaço — a tela do celular vira uma UI animada (liste a comp em `project.comps`).
  `phone-frame` ocupa o quadro 9:16 inteiro (1080×1920) com o aparelho centrado em 600×1240; a **tela mede 564×1204** —
  é o tamanho da comp do `screenComp`. Para um celular menor ou deslocado mude `scale`/`x`/`y` da instância (`scale: 0.8`
  → tela ~451×963 na tela final), não width/height. "Zoom para dentro da tela": anime o `scale` da instância até ~1.9.
  `phone-hand` é o mesmo aparelho (mesma tela e `screenComp`) segurado por uma mão: `side` `right`/`left`, `skin`, `sleeve`.
  **Mergulho na tela** (`*zoom-through-screen`, layer = id da instância, até o fim da cena): o aparelho e a mão saem do
  quadro com motion blur, o conteúdo da tela segue nítido e a cena seguinte começa com a mesma comp enchendo o quadro.
  Os dois componentes têm `exit` (sair no fim), `still` (parado) e, na mão, `thumb` (1 na tela, 0 recolhido; anime).
- `params` com valor errado ou fora da faixa é recusado na validação. Números e cores animam por caminho: `keyframes["props.params.count"]`.
- `props.time` com keyframes = **time remap** (congelar, acelerar); sem keyframes, a função vê o tempo da camada × `speed`.

**Escrever o seu** (fica em `project.procedurals`, não vai para a biblioteca):

```js
defineProcedural({
  params: { count: { type: 'number', default: 24, min: 3, max: 200 }, color: { type: 'color', default: '#F2C14E' } },
  draw(ctx, a) {                         // a = api: t, duration, progress, w, h, params, rand(i, j), noise(x, y), stagger(…), ease.*, mix, alpha, TAU
    for (let i = 0; i < a.params.count; i++) {
      const ang = a.rand(i, 1) * a.TAU + a.t * (0.4 + a.rand(i, 2));   // aleatório SEMPRE por índice, nunca Math.random
      const r = a.w * (0.12 + 0.3 * a.rand(i));
      ctx.globalAlpha = a.stagger(i, 0.04, 0.6, a.ease.expoOut);         // entram em cascata
      ctx.fillStyle = a.params.color;
      ctx.beginPath(); ctx.arc(a.w / 2 + Math.cos(ang) * r, a.h / 2 + Math.sin(ang) * r, 8, 0, a.TAU); ctx.fill();
    }
  },
})
```

- `draw(ctx, api)` pinta num canvas 2D de `width × height`; `generate(api)` devolve itens vetoriais (como uma camada `vector`).
  **Nos dois, (0, 0) é o canto SUPERIOR ESQUERDO da área** e `(api.w, api.h)` o inferior direito — diferente de uma camada
  `vector` comum, em que (0, 0) é a posição da camada (o centro). Para centralizar algo: `api.w / 2, api.h / 2`.
- **Proibido** (o teste recusa): `Math.random`, `Date`, timers, DOM, rede, e **estado guardado fora da função** — cada frame
  é calculado do zero a partir de `api.t`. Para "acumular" (rastros, física), recalcule desde 0 ou use fórmulas fechadas.
- Fluxo: `procedural_test {code, params?, stills: true}` (CLI `motionlabs procedural test arquivo.js --stills folha.png`) →
  olhe a folha → `procedural_add {dir, name, code, params?, place?}` (CLI `motionlabs procedural add <pasta> <nome> arquivo.js --place`).
  `place` já cria a camada (padrão: quadro inteiro, cena 0). Código que não compila ou não é determinístico não é gravado.

**Acabamento (camadas por cima de tudo):**

| procedural | uso | blend / opacidade |
|---|---|---|
| `texture.grain` | grão de filme animado (determinístico) por cima de tudo | overlay ou soft-light |
| `light.leaks` | manchas de luz quentes que derivam devagar | screen ou add, 0,5–0,8 |
| `fx.glitch` | golpes de glitch em `times` (ou `every`) — batidas de tipografia e cortes | screen ou normal |
| `texture.paper` | papel parado (manchas, fibras) | multiply ou soft-light, 0,6–1 |
| `texture.halftone-overlay` | retícula de impressão sutil e parada | multiply ou overlay |
| `bg.gradient-noise` | **fundo** em degradê (2–4 cores) com ruído e dithering, sem faixas — a PRIMEIRA camada, não por cima | normal |

```ts
// camada de acabamento: a última da cena, cobrindo o quadro
layer.procedural('texture.grain', { x: W / 2, y: H / 2, width: W, height: H, blend: 'overlay', params: { amount: 0.3 } })
layer.procedural('fx.glitch', { x: W / 2, y: H / 2, width: W, height: H, blend: 'screen', params: { times: onBeats(grid, { every: 4 }) } })
```

## Componentes (elementos animados reutilizáveis)

Um componente é uma mini composição parametrizada — crédito (lower third), contador, selo, card — que você usa como
uma camada só e reconfigura por `params`. Mudou o texto ou a cor? Troque o parâmetro, a animação continua certa.

```jsonc
{ "id": "ly9", "type": "component", "x": 540, "y": 1500, "start": 1, "duration": 4.8, /* …campos comuns */
  "props": { "ref": "lower-third", "params": { "name": "Mau Lima", "role": "Motionlabs" }, "width": 900, "height": 220 } }
```

- **Prontos**: `component_list` (CLI `motionlabs component list`) — nome, tamanho, duração, trechos protegidos e parâmetros.
- **Esticar**: a `duration` da camada pode ser maior ou menor que a do componente; só o **meio** estica. Os primeiros
  `protectIn` e os últimos `protectOut` segundos (entrada e saída) mantêm o tempo.
- `params` errados são recusados com o caminho (`…props.params.accent: esperado cor hex`). Parâmetros `asset` recebem o id
  de uma imagem importada (`""` = nenhuma). Números e cores animam por caminho: `keyframes["props.params.percent"]`.

**Definir o seu** (fica em `project.components`): um template de camadas com `"{{params.nome}}"`. Uma string que é
**só** o placeholder recebe o valor com o tipo (número, cor, booleano); dentro de um texto maior, é interpolada.

```jsonc
{ "name": "selo", "width": 300, "height": 300, "duration": 2, "protectIn": 0.6, "protectOut": 0,
  "params": { "label": { "type": "string", "default": "NOVO" }, "color": { "type": "color", "default": "#FF7A45" } },
  "layers": [
    { "type": "shape", "name": "disco", "x": 150, "y": 150,
      "props": { "shape": "ellipse", "width": 260, "height": 260, "color": "{{params.color}}", "cornerRadius": 0, "strokeColor": "#ffffff", "strokeWidth": 6 },
      "keyframes": { "scale": [ { "id": "k1", "time": 0, "value": 0, "easing": { "type": "spring", "stiffness": 170, "damping": 23, "mass": 1 } },
                                { "id": "k2", "time": 0.6, "value": 1, "easing": { "type": "linear" } } ] } },
    { "type": "text", "name": "texto", "x": 150, "y": 150,
      "props": { "content": "{{params.label}}", "fontFamily": "Inter", "fontSize": 72, "fontWeight": 800, "lineHeight": 1, "letterSpacing": 0, "align": "center", "color": "#ffffff" } } ] }
```

- Coordenadas e tempos são **da composição** (0..width × 0..height, 0..duration). Campos básicos omitidos (visible,
  scale, anchor…) recebem o padrão; `start`/`duration` omitidos = a composição inteira.
- Deixe folga no canvas para molas e sombras: o que passar de `width × height` é cortado.
- Todo placeholder precisa estar em `params`; a definição precisa expandir com os padrões — senão nada é gravado.
- Fluxo: `component_preview {def | ref, params?, duration?}` (CLI `motionlabs component preview <nome|def.json> --stills folha.png`)
  → olhe a folha → `component_add {dir, def, place?}` (CLI `motionlabs component add <pasta> def.json --place`).
- SDK: `defineComponent(nome, { width, height, duration, protectIn, protectOut, params, layers })` e
  `layer.component(ref | def, { params, width?, height?, … })`; procedurais: `defineProcedural(nome, { params, code })` e
  `layer.procedural(fn | def, { width, height, params, seed, … })`.
- **Editar a definição no editor:** painel Componente → **Editar definição** (componentes do projeto) — nome (sem
  repetir nem usar nome da biblioteca), descrição, duração, entrada/saída protegidas (a barra mostra o trecho que
  estica), tamanho, parâmetros (chave, tipo — inclusive `comp` —, padrão, rótulo, mín/máx, opções) e prévia 0/50/100%.
  **Renomear um parâmetro atualiza o modelo (`{{params.x}}`) e todas as instâncias** (valores e keyframes
  `props.params.x`); excluir uma definição em uso converte as instâncias em composições com o mesmo tempo. Um desfazer
  por confirmação. Em código: `src/components/defEdit.ts` (`renameParam`, `applyDefinitionEdit`, `deleteDefinition`).

## Lint de motion (`project_lint` / `motionlabs lint <pasta> [--pixels] [--json] [--all]`)

Cada item traz `rule`, `severity` (`error`/`warn`/`info`), `path` exato, `time` (s do vídeo), `message` e `fix`.
Corrija os `warn`; `info` é contexto (provavelmente intencional). Desligue regras com `rules: {"tiny-text": false}`
(CLI: `--off tiny-text`) ou mude a severidade (`{"overshoot": "info"}`).

| regra | acusa | correção típica |
|---|---|---|
| `heavy-effects` | blur/glow/sombra > 40 px em camada que cobre ≥ 25% do quadro, echo > 10 cópias, motion blur em ≥ 6 camadas ou em camada parada | raio menor, motion blur só no que se move rápido |
| `matte-source-visible` | fonte de matte também visível (info) | `visible: false` na fonte |
| `video` | time remap (`props.time`) que sai do clipe (a imagem congela no fim) e áudio de vídeo que não entra no export (camada com time remap ou dentro de composição) | valores de `props.time` dentro do clipe; `muted: true` se o áudio não importa |
| `linear-motion` | x/y/scale/rotation/largura com easing linear (info se for loop, velocidade constante > 1 s, deriva lenta ou acompanhar um movimento com easing) | expoOut na entrada, expoIn na saída, easeInOut no meio |
| `overshoot` | mola/bezier que passa do alvo: info acima de 2%, warn acima de 30% (pop a partir de zero fica info; a "mola viva" 200/12 dá ~23%) | damping maior (a mensagem dá o valor) |
| `simultaneous-start` | ≥ 3 camadas começando a se mover no mesmo frame | stagger 0.03–0.1 s (numa troca de estado, veja *Troca de estado* em Receitas) |
| `long-hold` | > 1 s sem nada mudando (fora do fim) | movimento secundário (float, Ken Burns, wiggle) ou encurtar |
| `final-hold` | < 0.6 s de respiro depois do último movimento principal | estender a última cena |
| `reading-time` | texto legível e parado menos que `0.4 + 0.05 × caracteres` s (derivas lentas, float, wiggle e um "aperto" de botão — pulso de até 8% — não atrapalham). Card de uma **sequência** (mesmo layout em 3+ cenas) e palavra de tipografia cinética viram info | mais tempo, entrada mais cedo, saída mais tarde |
| `out-of-frame` | instância de componente com mais de 20% do que ela desenha (as camadas expandidas, no repouso) fora do quadro — ex.: um botão com metade cortada | traga para dentro (x/y, posX/posY) ou diminua |
| `empty-first-frame` | o quadro 0 só tem fundo (nada na tela nem entrando até 0,1 s): a miniatura e o primeiro olhar são um cartão vazio | comece a entrada principal no frame 0 (delay 0) |
| `text-out-of-frame` / `text-in-corner` | caixa do texto em repouso fora da margem de 5% / centro nos cantos (15%) | reposicionar, reduzir fonte |
| `tiny-text` | fonte na tela < 3% da altura (vertical) ou 2.5% (horizontal/quadrado): **warn** abaixo de ~75% disso (ilegível), **info** entre 75% e 100% (ok para legenda/rodapé/rótulo, pequeno para título). **Micro-rótulo de identidade** (≤ 28 caracteres em CAIXA ALTA com tracking ≥ 0,05 em, ou em fonte mono, ex. "NOVO APP · COFRINHO") é **info** a partir de ~26 px — ok como detalhe, não como mensagem; abaixo de 26 px volta a warn. Vale também para texto dentro de composições, no tamanho em que são desenhadas | fonte maior (ou a composição maior) |
| `off-style` | (info, com `settings.style` ou kit de marca) fonte fora das 3 do estilo, ou cor fora da paleta (a mesma cor com outro alfa, branco/preto puros e tons quase iguais valem) — uma vez por fonte/cor | use `style.title/body/label` e as cores da paleta; ou tire `settings.style` se a mistura é intencional |
| `style-never` | (warn, com `settings.style` ou kit de marca) o "Nunca" verificável do estilo/marca: CAIXA ALTA numa fonte arredondada, fonte genérica sozinha em todos os títulos, procedural/efeito proibido (glitch, confete, light leaks…), cores fortes demais, logo numa cor proibida (`logo-color`) | troque pelo que o estilo pede (`motionlabs styles <id>` / `style_get`) ou mude de estilo |
| `transition-gap` | depois de uma transição que **cobre a tela** (a cena anterior termina coberta, ou esta começa coberta e a cobertura sai), o conteúdo da cena nova leva mais de ~0,15 s para chegar (algo novo ≥ 3% da tela ou metade do que a cena mostra assentada): o espectador vê um fundo vazio | entre com a peça principal **por baixo da cobertura**: start/delay ≤ 0,1 s depois do corte |
| `contrast` | contraste WCAG < 3:1 com o retângulo atrás ou o fundo do vídeo | cor do texto/fundo |
| `crossfade-only` | transição feita só por opacidade (info) | círculo, barra, painel, morph |
| `pixel-pop` / `pixel-static` / `pixel-flash` | (com pixels) frame que salta e volta, > 1 s de frames idênticos, frame estranho no corte | keyframe isolado, movimento secundário, transição |
| `layer-error` | (só no `review`) camada que deu erro ao desenhar — a folha mostra uma placa vermelha no lugar | corrija a causa (procedural: teste a função naquele tempo; asset: confira o arquivo); o MP4 sairia com a placa |
| `audio-keyframes` | keyframes de volume de um clipe da trilha depois do fim do clipe (ou negativos): nunca tocam — e, se o que sobra é volume 0, o clipe fica mudo | os tempos são em **segundos do clipe**: subtraia o `start`, ou alongue o clipe |
| `hook-missing` | (com `settings.hook`) camada pedida no gancho (`mustShow`, nome ou id) que não está inteira na tela até `by` s (padrão 1,5): opacidade > 0,5, metade da caixa dentro do quadro, letras do texto já entradas — ou nome que não existe | traga a camada para o começo da cena 1 (start/delay menores, entrada mais curta) |
| `number-mismatch` | o mesmo valor contado de dois jeitos em cenas diferentes: valores em R$/$/€/£/% (de textos e dos contadores — prefixo + valor final + sufixo) com a mesma moeda e **o mesmo rótulo** (a palavra antes do número: "Saldo R$ 2.480" × "Saldo R$ 4.820") ou **os mesmos dígitos em outra ordem** (2.480 × 4.820) | o mesmo valor em todas as cenas, ou rótulos diferentes se são coisas diferentes |
| `cursor-on-phone` | vídeo alto (9:16, 4:5) com cursor de mouse: camada `cursor` com `style: "arrow"` ou componente cujo ponteiro sai seta | `style: "touch"` (componentes: `pointer`/`style` = `"touch"`) |
| `final-frame-fade` | no **último quadro**, uma peça principal (texto não minúsculo, imagem/logo, componente, procedural que não é fundo) está esmaecendo (opacidade entre 0,05 e 0,9 depois de ter estado inteira), com as letras saindo (`animator.out`) ou no meio da saída do próprio componente. Movimento no fim é do `final-hold` | tire o fade-out/saída da peça final (`exit: false` no componente, `animator.out: null`) ou termine a saída antes |
| `font-unavailable` | (info) `fontFamily` que não é embutida, nem de um asset de fonte importado, nem genérica CSS (`sans-serif`…): o render usa uma substituta que muda de máquina para máquina. Uma vez por família | use uma fonte embutida ou importe o arquivo (`asset_import` / `motionlabs assets`) |

**A largura do texto é medida** com as métricas reais das fontes embutidas (avanço de cada caractere, sem kerning); fonte
importada/do sistema cai na estimativa de 0.58 × fontSize por caractere. Altura = linhas × fontSize × lineHeight. Confirme o
enquadramento com `render_stills`. Texto decorativo (opacidade < 0.35, **maior que o quadro inteiro**, ou gigante tom sobre tom)
não entra em leitura/tamanho e só gera `info` de enquadramento e contraste. "Maior que o quadro" só é decorativo se estiver **rolando**
(marquee: x/y percorrendo ≥ 20% do quadro, offset no path animado); título parado e opaco que não cabe é `warn` — a correção é `fit`.
`fontFamily` no jeito CSS (`"Anton"`, `'Anton', sans-serif`) é normalizado para a família (`Anton`) ao validar.

**Regras de ritmo e composição (novas):**

| regra | quando avisa | correção |
|---|---|---|
| `pacing` | vídeo ≤ 30 s ou vertical: ≥ 1,2 s em que **menos de ~3,5% da tela muda** — o movimento é pesado pela **área**: a caixa da camada × quanto dela muda em 0,25 s (deslocamento, escala, opacidade), então ícone pequeno deslizando, linha fina se desenhando, pulso de 6% num número ou fim de contador não seguram o quadro; push-in/deriva lenta em peça ≥ 5% da tela e câmera contam inteiros; fundo de tela cheia e camada "fantasma" (opacidade × alfa < 0,35) não contam. Os últimos 0,8 s podem ficar parados. `thresholds.pacingSalience` ajusta (padrão 0,035) | adiante a próxima entrada, push-in de câmera ou numa peça grande, ou corte o trecho |
| `empty-frame` | conteúdo visível (fora fundos ≥ 90% da tela) cobre < 8% do quadro por > 0,3 s, longe dos cortes | entre com a próxima peça mais cedo, aumente o elemento principal, traga um apoio |
| `text-scale` | (info, vertical) o maior texto da cena ocupa < 45% da largura no auge | 60–80% da largura em tipografia cinética |
| `never-visible` | procedural com `params.delay` ≥ duração × speed da camada (ex.: `chart.bars`) — nunca aparece | diminua o delay ou alongue a camada |
| `reading-time` *(alterada)* | palavra única numa sequência de ≥ 3 palavras únicas seguidas vira **info**, e a correção sugerida é repetir a palavra/ideia no próximo beat — nunca alongar | — |
| `tiny-text` *(já aplicada na onda 1)* | warn abaixo de ~75% do mínimo; info entre 75–100% (texto secundário) | — |

Receitas do catálogo isoladas não passam por `pacing`/`empty-frame` (são peças); as receitas de **cena inteira**
passam por `pacing` sozinhas (testado).

## Checklist de QA (em cada `render_stills`)

- [ ] Todo texto legível e **inteiro dentro do quadro** (margem ≥ 5% da largura), sem cortar acentos/descendentes.
- [ ] Contraste: produto/texto não somem no fundo (garrafa verde em fundo verde = erro clássico).
- [ ] Nada importante coberto por outra camada (confira a ordem das camadas).
- [ ] Vetores/letras na orientação certa (SVG exportado de alguns editores vem espelhado — verifique o primeiro frame parado).
- [ ] Transições: último frame da cena A = cor de fundo da cena B; nenhum "piscar" de cor.
- [ ] Cada texto fica parado tempo suficiente para ler; nada quica quando deveria estar sendo lido.
- [ ] O fim segura parado ~1 s.

## Limitações atuais

Imagens não são recortadas: para "preencher" o quadro, desenhe maior e deixe o quadro cortar. Gradientes: em camadas `vector` (fill/stroke com `gradient`); nas demais, use PNG/SVG.

## HTTP (para quem não tem MCP nem shell)

`npx motionlabs serve --port 5173` (só 127.0.0.1). JSON em `POST`, respostas JSON.
- `POST /api/project/open {dir}` → `{project}` · `POST /api/project/save {dir, project}`
- `POST /api/assets?dir=<pasta>&name=<arquivo>` (corpo binário) → registro do asset (adicione-o em `project.assets`)
- `POST /api/export {project, dir, outPath?}` → `{id}` · `GET /api/jobs/<id>` (progresso) · `GET /api/jobs/<id>/download`
- O editor visual fica em `http://127.0.0.1:5173/` (Abrir → pasta `.motion`).

**Quando um humano for ajustar no editor** (vale dizer isso a ele ao entregar):
- **Duplo clique** numa camada `comp` abre a composição para editar por dentro (o mesmo vale para o que você criou com `comp()`).
- Selecionar camadas → **"Criar componente"** transforma a seleção num componente do projeto, com parâmetros para ajustar.
- Tudo o que você gerou (receitas, procedurais, componentes) vira camadas e keyframes comuns: dá para mexer em qualquer coisa.

## Camada vetorial (shape layer)

`type: "vector"`, `props.items`: uma **pilha** de itens, como a camada de forma do After Effects. (0,0) é a posição da camada.

**Regras da pilha** (dentro de cada grupo, de cima para baixo):
1. **Geometria** (`rect`, `ellipse`, `polystar`, `path`, `group`) acrescenta paths.
2. **Operadores** (`trim`, `roundCorners`, `puckerBloat`, `twist`, `zigZag`, `wiggle`) alteram **todos os paths acima deles** no grupo.
3. **Pintura** (`fill`, `stroke`) pinta os paths acima dela. **Uma pintura posterior fica POR CIMA** da anterior
   (contorno por cima do preenchimento = `fill` antes, `stroke` depois — o contrário do painel do AE).
4. `repeater` copia **tudo acima dele** (geometria e pinturas); `scale` é fator (1 = 100%), cópia k recebe o passo k vezes.
5. Um `group` tem transformação própria (`x, y, anchorX, anchorY, scale, scaleX, scaleY, rotation, opacity`) e entrega
   seus paths ao grupo de fora — uma pintura depois do grupo pinta tudo de novo.

Unidades: `trim.start/end` em %, `trim.offset` em graus (360 = volta inteira, `mode` simultaneous|individual — individual trata
todos os paths acima como uma linha só), `roundness` em px (rect) ou % (polystar), cores em `#rrggbb[aa]`.
Gradiente em `fill.gradient`/`stroke.gradient`: `{kind: linear|radial, x1, y1, x2, y2, r, stops: [{offset 0–1, color}]}`.

**Animação por caminho, pelo `name` do item** (nomes únicos por grupo, sem ponto):
`keyframes["props.items.anel.end"]`, `keyframes["props.items.selo.items.miolo.color"]`, `keyframes["props.items.selo.rotation"]`.
Path com **morph**: `{type: "path", paths: [...], keys: [{id, time, paths, easing}]}` (vértices em qualquer número — o casamento é automático).

```jsonc
{ "type": "vector", "x": 540, "y": 960, "props": { "items": [
  { "type": "ellipse", "name": "circulo", "width": 300, "height": 300 },
  { "type": "trim", "name": "anel", "end": 0 },
  { "type": "stroke", "name": "traco", "color": "#2F4C34", "width": 14, "cap": "round" }
] },
  "keyframes": { "props.items.anel.end": [
    { "id": "k1", "time": 0.2, "value": 0, "easing": { "type": "cubicBezier", "x1": 0.16, "y1": 1, "x2": 0.3, "y2": 1 } },
    { "id": "k2", "time": 1.0, "value": 100, "easing": { "type": "linear" } } ] } }
```

**SDK** (`v.*` + `layer.vector(items, opts)`). Os helpers devolvem um grupo com a animação **já anexada**; `layer.vector`
transforma em keyframes da camada com o caminho certo (inclusive dentro de outros grupos). Dê `name` ao que for animar.

```ts
import { layer, v, kf, ease } from 'motionlabs/sdk';
layer.vector([
  v.ring(110, { width: 16, color: '#2F4C34', draw: { at: 0.2, duration: 0.9 } }),   // anel que se desenha
  v.check(120, { color: '#E8643A', draw: { at: 0.9 } }),                             // ✓ por cima
  v.group('selo', [v.star(6, 70, 40), v.roundCorners(6), v.fill(v.radialGradient(['#fff', '#FBC751']))]),
  v.animate(v.fill('#fff', { name: 'cor' }), { color: [kf(0, '#ffffff'), kf(1, '#2f4c34')] }), // qualquer prop
], { x: 540, y: 600 });
```
- Geometria: `v.rect(w,h,{roundness})`, `v.ellipse(w,h)`, `v.circle(r)`, `v.star(pontas, rExt, rInt)`, `v.polygon(lados, r)`,
  `v.path(pontos | BezierPath, {smooth: 1})`, `v.morph([{time, shape}])` com `v.shape.circle/rect/star/polygon/points`, `v.group(nome, itens, transf.)`.
- Pintura: `v.fill(cor | gradiente)`, `v.stroke(cor | gradiente, largura, {cap, join, dash})`, `v.linearGradient(cores, {x1,y1,x2,y2})`, `v.radialGradient(cores, {cx,cy,r})`.
- Operadores: `v.trim`, `v.repeater(n, {rotation, scale, x, y, startOpacity, endOpacity})`, `v.roundCorners`, `v.puckerBloat`, `v.twist`, `v.zigZag`, `v.wiggle`.
- Prontos: `v.lineDraw(geometria, {color, width, at, duration})` (desenha qualquer forma), `v.ring`, `v.check`,
  `v.arrow([x0,y0], [x1,y1], {bend})`, `v.burst({rays, radius, length})` — os quatro aceitam `draw: {at, duration, easing}` ou `draw: true`.
  `v.keysOf(itens)` devolve os keyframes gerados, se você montar o JSON à mão.

**SVG/Figma → formas editáveis** (`motionlabs/node`): um grupo por forma (`path` + `fill`/`stroke`), cores normalizadas,
gradientes lineares/radiais resolvidos, viewBox aplicado e centro do quadro do SVG em (0,0) — a posição da camada é o centro.
```ts
import { vectorLayerFromSvg } from 'motionlabs/node';
vectorLayerFromSvg('logo.svg', { x: 540, y: 1500, fit: { width: 520, height: 560 },
  draw: { at: 1, duration: 2 } });   // opcional: contorno se desenha (trim individual) e o preenchimento entra depois
```
Os grupos levam o `id` do SVG como nome (camadas do Figma: `Vector`, `Vector_2`…): anime com
`props.items.Vector_2.items.fill.color`. `svgToVectorItems(texto, opts)` devolve só os itens, para combinar com outros.
Não suportado na importação: texto, imagens, `<use>`, clipPath/máscara e CSS em `<style>` (aparecem em `skipped`/são ignorados).

## Vídeo como camada (`video`)

Clipes de vídeo (MP4, MOV, M4V, WebM) entram como camada, com corte, velocidade, loop, time remap e o **áudio do clipe no MP4**.

1. **Importe**: `motionlabs assets <pasta> clipe.mp4` / `asset_import` / arrastar no editor. O asset traz `width`, `height`,
   `fps`, `duration` e `hasAudio` (ffprobe), e os frames são extraídos uma vez para `<pasta>/.cache/video/` (na fps do clipe).
2. **Camada**:
   ```jsonc
   { "id": "ly_v", "type": "video", "x": 540, "y": 960, /* …campos comuns */ "start": 0, "duration": 4,
     "props": { "assetId": "as_…", "width": 1080, "height": 608, "trimIn": 1.5, "playbackRate": 1, "loop": false,
                "volume": 1, "muted": false, "time": 0 } }
   ```
   SDK: `layer.video(asset, { width: 1080, trimIn: 1.5 })` (tamanho como `layer.image`, `cover` para preencher o quadro;
   sem `duration`, dura o que resta do clipe).
- Instante mostrado = `trimIn + tempo da camada × playbackRate` (frame `floor(t × fps)` do clipe); `loop` repete o trecho a
  partir de `trimIn`; depois do fim (sem loop) o último frame fica parado.
- **Time remap**: keyframes em `"props.time"` (segundos do clipe) mandam no instante — congelar, câmera lenta com easing, rever.
- **Áudio**: o do clipe vai para o MP4 com `volume` (e `atempo` quando `playbackRate` ≠ 1), alinhado ao início da camada.
  Com `loop`, o trecho do áudio se repete junto com a imagem. Fica de fora com `muted`, com time remap e em vídeos dentro de composições (o render e o lint avisam). Junta-se à trilha (`project.audio`).
- Tudo o que vale para camadas vale aqui: máscaras, mattes, efeitos, blend, câmera, parenting, motion blur.
- Vídeo em tela cheia: `layer.video(asset, { cover: { width: W, height: H }, x: W / 2, y: H / 2 })`; para um "card" de vídeo,
  combine com `mask.rect(…, { roundness })` e sombra.
- Exemplo: `projects/video-demo.motion`.

### Edição (cortar, ripple, slip, transições entre clipes)

Operações de NLE — as mesmas no editor, no SDK e no MCP/CLI (`timeline_edit` / `motionlabs edit <pasta> <op>`):

| operação | o que faz |
|---|---|
| `split` (`layer`, `at` em s da cena) | divide a camada em duas no instante; a 2ª continua **exatamente** de onde a 1ª parou: keyframes, trajetória e morphs cortados e re-temporizados; vídeo começa mais adiante no clipe (`trimIn + at × playbackRate`); comp/procedural continuam via time remap; texto: entrada fica na 1ª parte, saída na 2ª |
| `delete` (`layer`, `ripple` padrão true) | remove; com ripple o que vinha depois é puxado e a cena (e as camadas de cena inteira) encurta |
| `close_gap` (`at`) | fecha o vão vazio (sem clipe na tela, fundos à parte) em volta de `at` |
| `slip` (`layer`, `delta` s do clipe) | vídeo: muda o trecho mostrado (`trimIn`) sem mover a barra |
| `transition` (`layer` = clipe que sai, `next` opcional, `kind`, `duration`) | `crossfade` (o próximo sobrepõe o fim e aparece por cima), `dip` (escurece até `color` e o próximo nasce dela — camada de cor entre os dois), `whip` (sai voando, o próximo chega do outro lado, com motion blur), `cut` (encosta) |
| `cut_on_beat` (`layer`, `division`) | roll edit: leva o corte entre este clipe e o seguinte para a batida mais próxima (`settings.beat`); o próximo continua mostrando o mesmo conteúdo no mesmo instante |

SDK (antes do projeto existir):
```ts
scene('Edição', 9, sequence([
  layer.video(a, { cover: { width: W, height: H }, x: W / 2, y: H / 2, duration: 4 }),
  layer.video(b, { cover: { width: W, height: H }, x: W / 2, y: H / 2, trimIn: 6, duration: 3.5 }),
], { transition: 'crossfade', duration: 0.5 }));          // coloca um depois do outro com a transição
const [antes, depois] = split(layer.video(a, { width: W, duration: 6 }), 2.5);   // corta uma spec
```
Projeto já montado (ou `p = project(...)`): `splitInScene(scene, id, t)`, `deleteLayer(scene, id)`, `closeGap(scene, t)`,
`slipVideo(layer, delta, duração do clipe)`, `transition(scene, idA, idB, { kind })`, `cutOnBeat(scene, idA, idB, t => snapToBeat(t, grade))`.
Receitas de catálogo equivalentes (`motion_apply` com `layer` = clipe que sai): `clip-crossfade`, `dip-to-black`, `whip-cut`, `cut-on-beat`.

Editor: **Ctrl+Shift+D** divide a camada selecionada no cursor; seção **Edição** do inspetor (dividir, excluir com ripple, fechar vão,
transição para o próximo clipe); **Alt+arrastar** a barra de um vídeo na timeline = slip.

## Áudio e batida (trilha sonora, grade de BPM)

**Referência completa da SDK** (todas as funções, opções e exemplos): [`docs/SDK.md`](SDK.md).

1. **Importe a trilha** (MP3, WAV, M4A, AAC, OGG, FLAC): `motionlabs assets <pasta> trilha.mp3` (ou arraste no editor).
   Na importação o Motionlabs mede a duração e analisa o áudio: **BPM, 1º tempo e envelope de volume** ficam em
   `assets/<arquivo>.analysis.json`. Refaça ou grave a grade no projeto com `motionlabs audio analyze <pasta> --set-beat`.
   Confira `hasBeat`: com `false` (silêncio, drone, trecho curto — menos de ~4 batidas) **não existe grade**; `bpm`/`offset`
   são só um palpite e `--set-beat` não grava nada. `confidence` (0–1) mede quantos ataques caem na grade e quantas batidas
   têm ataque; abaixo de 0,3 = sem batida. Arquivo que não é áudio de verdade é recusado na importação.
2. **Coloque na trilha do projeto** — `project.audio` (tocada no editor e mixada no MP4):
   ```jsonc
   "audio": [{ "id": "au1", "assetId": "as_…", "start": 0, "offset": 0, "volume": 1, "fadeIn": 0.5, "fadeOut": 1 }],
   "settings": { …, "beat": { "bpm": 124, "offset": 0.3, "beatsPerBar": 4 } },
   "markers": [{ "id": "m1", "time": 8.0, "label": "drop" }]
   ```
   `start` = segundo do vídeo onde começa; `offset` = corta o início do arquivo; `duration` opcional. Sem `project.audio` o MP4 sai sem áudio.
3. **Sincronize com a batida.** A batida *n* cai em `offset + n × 60/bpm` segundos (tempo do projeto). No SDK:
   ```ts
   const grid = { bpm: 124, offset: 0.3, beatsPerBar: 4 };
   layer.text('DROP', { x: 540, y: 960, start: beat(16, grid) });                    // entra na 16ª batida
   layer.text('BOOM', { x: 540, y: 960, keys: beatPulse(grid, { to: 8, peak: 1.15 }) }); // pulsa em cada batida
   // particles.burst é UMA explosão no início da camada → uma camada por batida:
   onBeats(grid, { to: 8, every: 2, nudge: -1 / 30 }).map((t) =>
     layer.procedural('particles.burst', { x: 540, y: 960, width: 1080, height: 1080, start: t, duration: 1.2 }));
   // ondas de áudio com o volume real: envelopeValues(analysis, { from: 0, duration: 4 }) → params.values do audio.waveform
   ```
   Keyframes são relativos ao início da camada: em camadas que não começam em 0, passe `layerStart` para `onBeats`/`beatPulse`.
   *Dica de ritmo:* cortes e impactos 1 frame **antes** da batida (`nudge: -1/30`) parecem mais "no tempo".
4. **No editor**: a trilha toca junto com o playhead; a linha do tempo mostra as batidas (compassos mais fortes) e o
   botão **♩ BPM** liga o ímã — keyframes e camadas grudam na batida quando chegam perto.
5. **Mixagem** (no MP4; o editor toca volume animado e ducking também):
   ```jsonc
   "audio": [
     { "id": "mus", "assetId": "as_musica", "role": "music", "volume": 0.9,
       "keyframes": { "volume": [{ "id": "k1", "time": 0, "value": 0.2, "easing": { "type": "linear" } }, { "id": "k2", "time": 2, "value": 1 }] } },
     { "id": "loc", "assetId": "as_locucao", "role": "voice", "start": 1.5 },
     { "id": "whoosh", "assetId": "as_whoosh", "role": "sfx", "start": 4.0, "alignPeak": true }
   ],
   "audioMix": { "ducking": { "amount": -10, "attack": 0.08, "release": 0.35 } },
   "settings": { …, "loudness": -14 }
   ```
   - `role`: `music` (padrão), `voice`, `sfx`. Com `audioMix.ducking`, a **música abaixa** `amount` dB (padrão −10)
     enquanto qualquer `voice`/`sfx` **soa** — começa a descer `attack` s antes e volta em `release` s depois. A janela é
     o trecho do arquivo que soa de verdade (RMS da análise do áudio ≥ −20 dB do pico): um whoosh com cauda silenciosa
     abaixa a música só em volta do som. Sem análise possível, vale o clipe inteiro. O preview do editor usa o clipe
     inteiro (só o MP4 recorta).
   - `keyframes.volume`: volume animado (ganho linear, mesmo easing das camadas) em **segundos do clipe** (0 = quando ele
     começa a tocar); substitui `volume`. Fades (`fadeIn`/`fadeOut`) continuam valendo por cima.
   - `alignPeak: true` (sfx): o **momento mais alto** do som cai exatamente em `start` (o whoosh/impacto no corte) — usa a
     análise do áudio (`motionlabs audio analyze`; sem ela o export analisa na hora).
   - `settings.loudness: -14`: normaliza o áudio exportado para −14 LUFS (Reels/YouTube; −16 podcast) em duas passadas
     (loudnorm); o render imprime `Loudness: alvo −14 LUFS · mixagem X → arquivo Y`.
   - SDK: `audioTrack(asset, { role: 'voice', start: 1.5 })`, `audioTrack(m, { keys: { volume: [kf(0, 0.2), kf(2, 1)] } })`,
     `audioTrack(w, { role: 'sfx', start: 4, alignPeak: true })`, `project({ …, audioMix: { ducking: {} }, loudness: -14 })`.

## Lottie (importar e exportar)

**Exportar** (o caminho inverso da importação): `motionlabs lottie export <pasta> [saida.json | saida.lottie | saida.zip] [--scene N] [--no-background] [--no-embed]`
(`.lottie` = dotLottie, um zip com manifest + a animação; `.zip` = o JSON com `images/` e `fonts/` ao lado)
ou, no Node, `exportLottie(pasta, saida)` / `projectToLottie(project)` (este é puro e roda no navegador). A saída lista
**o que não mapeou** — leia antes de entregar o arquivo. Imagens embutidas vão reduzidas a 2× o tamanho desenhado;
JSON acima de 5 MB gera aviso. `--no-embed` copia imagens e fontes para `images/` e `fonts/` ao lado do JSON
(publique as pastas junto).

- **Exato:** camadas `vector` (formas, caminhos com morph de mesmo nº de vértices, preenchimento/contorno/gradientes,
  trim, cantos, pucker, twist, zig zag, repetidor, grupos), `shape`, `null`, imagem (embutida em base64), precomps
  (`comp` e componentes, com remapeamento de tempo/loop), transformações com keyframes e easing bezier
  (linear, ease*, cubicBezier, hold), trajetórias curvas (motionPath + auto-orient), parentesco, máscaras, track
  mattes, blend modes, blur/sombra/tint e a câmera (vira um null por valor de parallax).
- **Assado quadro a quadro** (exato nos quadros): expressões (wiggle, oscillate, loop, link…), easing `spring`,
  valores que combinam várias propriedades animadas e morphs com nº de vértices diferente.
- **Texto** vira camada de texto do Lottie com a **fonte embutida** (a do projeto, ou a Inter padrão) — o player
  desenha a fonte certa sem tê-la instalada (`--no-embed` desliga). Animação por letra/palavra (`animate`) e texto em
  caminho **não** são exportados; texto alinhado à esquerda/direita é posicionado por estimativa de largura.
- **Sem equivalente** (viram null ou somem, sempre avisados): procedurais, vídeo, cursor, glow, colorAdjust, echo,
  motion blur, trilha sonora. Twist e wiggle de vértices (que os players não têm) viram a geometria assada.
- Conferido no player de verdade (lottie-web, renderer SVG): formas, câmera/parallax, precomps, repetidor e texto
  saem iguais ao nosso render; efeitos de camada (blur, sombra) só aparecem no renderer SVG do lottie-web.
- Conferir: `node bin/motionlabs.mjs run scripts/lottie-roundtrip.ts <saida> <projeto.motion>…` exporta, importa de
  volta com o importador e compara os pixels (PSNR por quadro + folhas de contato original/volta);
  `scripts/lottie-player-check.ts <saida> svg <projeto.motion>…` toca o arquivo no lottie-web (precisa de rede) e
  compara com o nosso render.

**Importar:** `lottieToScene(arquivo.json | arquivo.lottie)` / `lottieToLayers` (Node) — formas, nulls, sólidos,
precomps, máscaras, mattes, efeitos simples e texto (1º documento de texto; fonte por nome).

**No editor:** arraste um `.json`/`.lottie` (ou Importar) → as camadas entram por cima da cena atual, ajustadas ao
quadro; o que não importou aparece no status. Exportar → **Lottie** (`.json` embutido, `.zip` com `images/` e
`fonts/`, ou `.lottie`), com a lista do que não mapeou antes do download.
