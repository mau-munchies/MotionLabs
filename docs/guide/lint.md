# Motionlabs — Lint de motion: todas as regras

> Referência do guia para agentes. O núcleo (`docs/AGENT_GUIDE.md`, `motionlabs guide`, MCP `motion_guide`) traz o
> fluxo obrigatório, as regras de qualidade e o formato essencial — leia-o antes. Leia esta referência quando for entender um aviso do lint/review, ajustar limiares ou desligar regras — a tabela completa.
> Abrir: `motionlabs guide lint` · MCP `motion_guide { "ref": "lint" }` · `docs/guide/lint.md`.

## Lint de motion (`project_lint` / `motionlabs lint <pasta> [--pixels] [--json] [--all]`)

Cada item traz `rule`, `severity` (`error`/`warn`/`info`), `path` exato, `time` (s do vídeo), `message` e `fix`.
Corrija os `warn`; `info` é contexto (provavelmente intencional). Desligue regras com `rules: {"tiny-text": false}`
(CLI: `--off tiny-text`) ou mude a severidade (`{"overshoot": "info"}`).

| regra | acusa | correção típica |
|---|---|---|
| `heavy-effects` | blur/glow/sombra > 40 px em camada que cobre ≥ 25% do quadro, echo > 10 cópias, motion blur em ≥ 6 camadas ou em camada parada | raio menor, motion blur só no que se move rápido |
| `matte-source-visible` | fonte de matte também visível (info) | `visible: false` na fonte |
| `video` | time remap (`props.time`) que sai do clipe (a imagem congela no fim) e áudio de vídeo que não entra no export (camada com time remap ou dentro de composição) | valores de `props.time` dentro do clipe; `muted: true` se o áudio não importa |
| `linear-motion` | x/y/scale/rotation/largura com easing linear (info se for loop, velocidade constante > 1 s, deriva lenta ou acompanhar um movimento com easing); trecho com keyframe contínuo (`continuous`) não conta | expoOut na entrada, expoIn na saída, easeInOut no meio |
| `overshoot` | mola/bezier que passa do alvo: info acima de 2%, warn acima de 30% (pop a partir de zero fica info; a "mola viva" 200/12 dá ~23%). Easings `back`/`elastic`/`bounce` não contam: passar do alvo é o desenho deles | damping maior (a mensagem dá o valor) |
| `simultaneous-start` | ≥ 3 camadas começando a se mover no mesmo frame | stagger 0.03–0.1 s (numa troca de estado, veja *Troca de estado* em *Receitas de motion design*, no núcleo do guia) |
| `long-hold` | > 1 s sem nada mudando (fora do fim) | movimento secundário (float, Ken Burns, wiggle) ou encurtar |
| `final-hold` | < 0,6 s de respiro depois do último movimento principal | estender a última cena: o fim segura 0,6–1,5 s parado (3,5 s ou mais vira `static-ending`) |
| `reading-time` | texto legível e parado menos que `0.4 + 0.05 × caracteres` s (derivas lentas, float, wiggle e um "aperto" de botão — pulso de até 8% — não atrapalham). Viram info: card de uma **sequência** (mesmo layout em 3+ cenas, ou cards que se revezam no mesmo layout dentro de uma cena) e palavra de tipografia cinética | mais tempo, entrada mais cedo, saída mais tarde |
| `out-of-frame` | instância de componente com mais de 20% do que ela desenha (as camadas expandidas, no repouso) fora do quadro — ex.: um botão com metade cortada | traga para dentro (x/y, posX/posY) ou diminua |
| `empty-first-frame` | o quadro 0 só tem fundo (nada na tela nem entrando até 0,1 s): a miniatura e o primeiro olhar são um cartão vazio | comece a entrada principal no frame 0 (delay 0) |
| `text-out-of-frame` / `text-in-corner` | caixa do texto em repouso fora da margem de 5% / centro nos cantos (15%) | reposicionar, reduzir fonte |
| `tiny-text` | fonte na tela < 3% da altura (vertical) ou 2.5% (horizontal/quadrado): **warn** abaixo de ~75% disso (ilegível), **info** entre 75% e 100% (ok para legenda/rodapé/rótulo, pequeno para título). **Micro-rótulo de identidade** (≤ 28 caracteres em CAIXA ALTA com tracking ≥ 0,05 em, ou em fonte mono, ex. "NOVO APP · COFRINHO") é **info** a partir de ~26 px — ok como detalhe, não como mensagem; abaixo de 26 px volta a warn. Vale também para texto dentro de composições, no tamanho em que são desenhadas | fonte maior (ou a composição maior) |
| `off-style` | (info, com `settings.style` ou kit de marca) fonte fora das 3 do estilo, ou cor fora da paleta (a mesma cor com outro alfa, branco/preto puros e tons quase iguais valem) — uma vez por fonte/cor | use `style.title/body/label` e as cores da paleta; ou tire `settings.style` se a mistura é intencional |
| `style-never` | (warn, com `settings.style` ou kit de marca) o "Nunca" verificável do estilo/marca: CAIXA ALTA numa fonte arredondada, fonte genérica sozinha em todos os títulos, procedural/efeito proibido (glitch, confete, light leaks…), cores fortes demais, logo numa cor proibida (`logo-color`) | troque pelo que o estilo pede (`motionlabs styles <id>` / `style_get`) ou mude de estilo |
| `transition-gap` | depois de uma transição que **cobre a tela** (a cena anterior termina coberta, ou esta começa coberta e a cobertura sai), o conteúdo da cena nova leva mais de 0,15 s para chegar (algo novo ≥ 3% da tela ou metade do que a cena mostra assentada): o espectador vê um fundo vazio. **Janela curta (info):** 2+ quadros com < 2% de conteúdo visível de 0,3 s antes a 0,5 s depois de um corte com cobertura — até ~0,15 s de cor chapada é o pico da cobertura, confira na folha; íris com máscara não conta | entre com a peça principal **por baixo da cobertura**, para ela já estar lá quando a cobertura sai (conteúdo em ≤ 0,15 s) |
| `contrast` | contraste WCAG < 3:1 com o retângulo atrás ou o fundo do vídeo | cor do texto/fundo |
| `crossfade-only` | transição feita só por opacidade (info) | círculo, barra, painel, morph |
| `pixel-pop` / `pixel-static` / `pixel-flash` | (com pixels) frame que salta e volta, > 1 s de frames idênticos, frame estranho no corte | keyframe isolado, movimento secundário, transição |
| `layer-error` | (só no `review`) camada que deu erro ao desenhar — a folha mostra uma placa vermelha no lugar | corrija a causa (procedural: teste a função naquele tempo; asset: confira o arquivo); o MP4 sairia com a placa |
| `audio-keyframes` | keyframes de volume de um clipe da trilha depois do fim do clipe (ou negativos): nunca tocam — e, se o que sobra é volume 0, o clipe fica mudo | os tempos são em **segundos do clipe**: subtraia o `start`, ou alongue o clipe |
| `hook-missing` | (com `settings.hook`) camada pedida no gancho (`mustShow`, nome ou id) que não está inteira na tela até `by` s (padrão 1,5): opacidade > 0,5, metade da caixa dentro do quadro, letras do texto já entradas — ou nome que não existe | traga a camada para o começo da cena 1 (start/delay menores, entrada mais curta) |
| `number-mismatch` | o mesmo valor contado de dois jeitos em cenas diferentes: valores em R$/$/€/£/% (de textos e dos contadores — prefixo + valor final + sufixo) com a mesma moeda e **o mesmo rótulo** (a palavra antes do número: "Saldo R$ 2.480" × "Saldo R$ 4.820") ou **os mesmos dígitos em outra ordem** (2.480 × 4.820) | o mesmo valor em todas as cenas, ou rótulos diferentes se são coisas diferentes |
| `cursor-on-phone` | vídeo alto (9:16, 4:5) com cursor de mouse: camada `cursor` com `style: "arrow"` ou componente cujo ponteiro sai seta | `style: "touch"` (componentes: `pointer`/`style` = `"touch"`) |
| `final-frame-fade` | no **último quadro**, uma peça principal (texto não minúsculo, imagem/logo, componente, procedural que não é fundo) está esmaecendo (opacidade entre 0,05 e 0,9 depois de ter estado inteira), com as letras saindo (`animator.out`) ou no meio da saída do próprio componente. Movimento no fim é do `final-hold` | tire o fade-out/saída da peça final (`exit: false` no componente, `animator.out: null`) ou termine a saída antes |
| `small-product` | vídeo 9:16: o celular (`phone-frame`/`phone-hand`) ou a tela `html` fica abaixo de 45% da largura do quadro mesmo no maior tamanho — pequeno demais para ler a tela | aumente para ~55–70% da largura ou aproxime com a câmera na cena do produto |
| `static-ending` | os últimos **3,5 s ou mais** sem movimento relevante (o último movimento ficou longe do fim); um dígito, um cursor ou partículas não contam | encurte a última cena para 0,6–1,5 s depois do último movimento, ou mova algo de verdade até o fim (CTA que pulsa, push-in lento, marca que entra) |
| `text-effect-long` | `scramble` embaralhando mais de 40% do tempo em que o texto está na tela: quadros pegos no meio parecem texto quebrado | encurte `duration`/`stagger` ou deixe o texto mais tempo assentado |
| `name-mismatch` | (info) dois nomes de pessoa (saudação, autor, parâmetro) em cenas diferentes para a mesma persona | use um nome só para a persona (ou deixe claro que são pessoas diferentes) |
| `html-overflow` | (só no `review`, medido pelo navegador) texto de camada `html` cortado por uma caixa/`overflow`, em reticências, coberto por um elemento do fluxo (overlays `absolute`/`fixed`, como cursor e dica, não contam) ou cortado pela **borda do quadro** onde a camada está (tela maior que o quadro, câmera; inclusive dentro de comp): aviso quando o corte dura ≥ 0,5 s, info dentro da margem de 5%; entradas, zooms e camadas com blur não contam | dê espaço ao texto no CSS, encurte-o, tire o elemento de cima ou traga a tela para dentro do quadro |
| `tap-off-center` | o toque/clique de um cursor (inclusive o de dentro de um componente) cai longe do centro do botão em que clica: mais de 40% do meio-tamanho, com tolerância de 12 px | mire o centro do botão no instante do clique (no componente, o parâmetro de posição do ponteiro) |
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
| `empty-frame` | conteúdo visível (fora fundos ≥ 90% da tela; um componente conta pela área que desenha, não pela caixa da instância) cobre < 8% do quadro por > 0,3 s, longe dos cortes | entre com a próxima peça mais cedo, aumente o elemento principal, traga um apoio |
| `text-scale` | (info, vertical) o maior texto da cena ocupa < 45% da largura no auge | 60–80% da largura em tipografia cinética |
| `never-visible` | procedural com `params.delay` ≥ duração × speed da camada (ex.: `chart.bars`) — nunca aparece | diminua o delay ou alongue a camada |
| `reading-time` *(alterada)* | palavra única numa sequência de ≥ 3 palavras únicas seguidas vira **info**, e a correção sugerida é repetir a palavra/ideia no próximo beat — nunca alongar | — |
| `tiny-text` *(já aplicada na onda 1)* | warn abaixo de ~75% do mínimo; info entre 75–100% (texto secundário) | — |

Receitas do catálogo isoladas não passam por `pacing`/`empty-frame` (são peças); as receitas de **cena inteira**
passam por `pacing` sozinhas (testado).
