# Motionlabs — Lint de motion: todas as regras

> Referência do guia para agentes. O núcleo (`docs/AGENT_GUIDE.md`, `motionlabs guide`, MCP `motion_guide`) traz o
> fluxo obrigatório, as regras de qualidade e o formato essencial — leia-o antes. Leia esta referência quando for entender um aviso do lint/review, ajustar limiares ou desligar regras — a tabela completa.
> A revisão com números (memória do lint, `motion-spec.json`, `video_check`, `layer_measure`, P0/P1/P2) está em `revisao`.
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
| `final-hold` | < 0,6 s de respiro depois do último movimento principal (um pulso pequeno de vai-e-volta — escala ≤ 6%, posição ≤ 1,5%, rotação ≤ 4°, como o CTA vivo — conta como movimento lento, não principal) | estender a última cena: o fim segura 0,6–1,5 s parado (3,5 s ou mais vira `static-ending`) |
| `reading-time` | texto legível e parado menos que `0.4 + 0.05 × caracteres` s (derivas lentas, float, wiggle e um "aperto" de botão — pulso de até 8% — não atrapalham). Viram info: card de uma **sequência** (mesmo layout em 3+ cenas, ou cards que se revezam no mesmo layout dentro de uma cena) e palavra de tipografia cinética | mais tempo, entrada mais cedo, saída mais tarde |
| `out-of-frame` | instância de componente com mais de 20% do que ela desenha (as camadas expandidas, no repouso) fora do quadro — ex.: um botão com metade cortada; no `phone-hand` o braço/mão pode sair do quadro, o aparelho não | traga para dentro (x/y, posX/posY) ou diminua |
| `empty-first-frame` | o quadro 0 só tem fundo (nada na tela nem entrando até 0,1 s): a miniatura e o primeiro olhar são um cartão vazio | comece a entrada principal no frame 0 (delay 0) |
| `text-out-of-frame` / `text-in-corner` | caixa do texto em repouso fora da margem de 5% / centro nos cantos (15%) | reposicionar, reduzir fonte |
| `tiny-text` | fonte na tela < 3% da altura (vertical) ou 2.5% (horizontal/quadrado): **warn** abaixo de ~75% disso (ilegível), **info** entre 75% e 100% (ok para legenda/rodapé/rótulo, pequeno para título). **Texto de apoio** (há outro ≥ 1,4× maior na cena) só avisa abaixo de 70% do mínimo (~40 px no 9:16) — a correção pede ≥ 77% (~45 px); título continua ≥ 58 px. **Micro-rótulo de identidade** (≤ 28 caracteres em CAIXA ALTA com tracking ≥ 0,05 em, ou em fonte mono, ex. "NOVO APP · COFRINHO") é **info** a partir de ~26 px — ok como detalhe, não como mensagem; abaixo de 26 px volta a warn; com mais de 28 caracteres a correção é **encurtar** o rótulo, não aumentar a fonte. Vale também para texto dentro de composições, no tamanho em que são desenhadas | fonte maior (ou a composição maior); micro-rótulo longo: encurte |
| `off-style` | (info, com `settings.style` ou kit de marca) fonte fora das 3 do estilo, ou cor fora da paleta (a mesma cor com outro alfa, branco/preto puros e tons quase iguais valem) — uma vez por fonte/cor | use `style.title/body/label` e as cores da paleta; ou tire `settings.style` se a mistura é intencional |
| `style-never` | (warn, com `settings.style` ou kit de marca) o "Nunca" verificável do estilo/marca: CAIXA ALTA numa fonte arredondada, fonte genérica sozinha em todos os títulos, procedural/efeito proibido (glitch, confete, light leaks…), cores fortes demais, logo numa cor proibida (`logo-color`) | troque pelo que o estilo pede (`motionlabs styles <id>` / `style_get`) ou mude de estilo |
| `transition-gap` | depois de uma transição que **cobre a tela** (a cena anterior termina coberta, ou esta começa coberta e a cobertura sai), o conteúdo da cena nova leva mais de 0,15 s para chegar (algo novo ≥ 3% da tela ou metade do que a cena mostra assentada): o espectador vê um fundo vazio. **Janela curta (info):** 2+ quadros com < 2% de conteúdo visível de 0,3 s antes a 0,5 s depois de um corte com cobertura — até ~0,15 s de cor chapada é o pico da cobertura, confira na folha; íris com máscara não conta | entre com a peça principal **por baixo da cobertura**, para ela já estar lá quando a cobertura sai (conteúdo em ≤ 0,15 s) |
| `contrast` | contraste WCAG < 3:1 com o retângulo atrás ou o fundo do vídeo; texto de componente também conta — sobre a cena é warn, sobre o próprio card do componente é info | cor do texto/fundo |
| `crossfade-only` | transição feita só por opacidade (info) | círculo, barra, painel, morph |
| `pixel-pop` / `pixel-static` / `pixel-flash` | (com pixels) frame que salta e volta, > 1 s de frames idênticos, frame estranho no corte | keyframe isolado, movimento secundário, transição |
| `layer-error` | (só no `review`) camada que deu erro ao desenhar — a folha mostra uma placa vermelha no lugar | corrija a causa (procedural: teste a função naquele tempo; asset: confira o arquivo); o MP4 sairia com a placa |
| `uniform-frame` | (só no `review`) um quadro da folha saiu quase de uma cor só (um buraco, ou um pico de cobertura): **warn** longe de um corte e do início (±0,2 s), **info** perto deles (fundo da transição, fade-in) | confira a folha nesse instante; se for buraco, traga conteúdo para ele (`render_stills` com `cuts: true` mostra a tira em volta do corte) |
| `audio-keyframes` | keyframes de volume de um clipe da trilha depois do fim do clipe (ou negativos): nunca tocam — e, se o que sobra é volume 0, o clipe fica mudo | os tempos são em **segundos do clipe**: subtraia o `start`, ou alongue o clipe |
| `hook-missing` | (com `settings.hook`) camada pedida no gancho (`mustShow`, nome ou id) que não está inteira na tela até `by` s (padrão 1,5): opacidade > 0,5, metade da caixa dentro do quadro, letras do texto já entradas — ou nome que não existe | traga a camada para o começo da cena 1 (start/delay menores, entrada mais curta) |
| `number-mismatch` | o mesmo valor contado de dois jeitos em cenas diferentes: valores em R$/$/€/£/% (de textos e dos contadores — prefixo + valor final + sufixo) com a mesma moeda e **o mesmo rótulo** (a palavra antes do número: "Saldo R$ 2.480" × "Saldo R$ 4.820") ou **os mesmos dígitos em outra ordem** (2.480 × 4.820) | o mesmo valor em todas as cenas, ou rótulos diferentes se são coisas diferentes |
| `cursor-on-phone` | vídeo alto (9:16, 4:5) com cursor de mouse: camada `cursor` com `style: "arrow"` ou componente cujo ponteiro sai seta | `style: "touch"` (componentes: `pointer`/`style` = `"touch"`) |
| `final-frame-fade` | no **último quadro**, uma peça principal (texto não minúsculo, imagem/logo, componente, procedural que não é fundo) está esmaecendo (opacidade entre 0,05 e 0,9 depois de ter estado inteira), com as letras saindo (`animator.out`) ou no meio da saída do próprio componente. Movimento no fim é do `final-hold` | tire o fade-out/saída da peça final (`exit: false` no componente, `animator.out: null`) ou termine a saída antes |
| `small-product` | vídeo 9:16: o celular (`phone-frame`/`phone-hand`), a tela `html` ou uma `comp` de tela (tela/screen/app/celular/phone/mockup no nome da camada ou da comp) fica abaixo de 45% da largura do quadro mesmo no maior tamanho — pequeno demais para ler a tela | aumente para ~55–70% da largura ou aproxime com a câmera na cena do produto |
| `static-ending` | os últimos **3,5 s ou mais** sem movimento relevante (o último movimento ficou longe do fim); um dígito, um cursor ou partículas não contam; movimento lento e contínuo de peça grande (texto ≥ 5% da altura ou camada ≥ 3% do quadro, por ≥ 0,5 s) e um corte para cena nova contam | encurte a última cena para 0,6–1,5 s depois do último movimento, ou mova algo de verdade até o fim (CTA que pulsa, push-in lento, marca que entra) |
| `text-effect-long` | `scramble` embaralhando mais de 40% do tempo em que o texto está na tela: quadros pegos no meio parecem texto quebrado (warn); revelação dura de frase (digitação, letra através de recorte, letra sem fade) por ≥ 0,6 s ou > 30% do tempo na tela, em ≥ 2 palavras ou > 8 caracteres: deixa palavras pela metade (info) | scramble: encurte `duration`/`stagger` ou deixe o texto mais tempo assentado; revelação: por palavra, ou ≤ 0,5 s |
| `hook-static` | vídeo de 2+ cenas com ≥ 5 s (curto ou vertical): entre 0,5 e 2,2 s, 1 s ou mais sem nenhum evento — push-in lento, deriva e tremida não contam | encadeie eventos até ~2 s: entrada palavra a palavra, troca de palavra ou número subindo por volta de 1–1,5 s, ou corte antes de 1,5 s |
| `counter-zero` | contador visível mostrando 0 por mais de 0,2 s antes de contar (`chart.counter` antes do `delay`, ou número de `html` `{{var}}` que sobe de 0) — lê como dado vazio ("+0") | comece a animar quando a camada aparece ou parta de um valor diferente de zero |
| `frozen-countdown` | contagem regressiva feita à mão (texto trocando números, números em sequência no mesmo lugar, número de `html` descendo) que para num valor diferente de zero e fica na tela ≥ 1,5 s ou 1,5 passo da contagem, o que for maior (2 s por número → só avisa com 3 s parada) | corra até zero (ou até a palavra final) ou corte antes; o componente `countdown` em modo relógio já corre até o último quadro |
| `overlay-translucent` | card em repouso (forma ou banner/toast/painel de componente), 3–90% do quadro, translúcido (opacidade × alfa entre 0,15 e 0,98), por cima de texto, `html`, precomp ou tela de aparelho — o conteúdo de trás aparece | card opaco (alfa 1) ou tire o texto de baixo |
| `name-mismatch` | (info) dois nomes de pessoa (saudação, autor, parâmetro) em cenas diferentes para a mesma persona | use um nome só para a persona (ou deixe claro que são pessoas diferentes) |
| `html-overflow` | (só no `review`, medido pelo navegador) texto de camada `html` cortado por uma caixa/`overflow`, em reticências, coberto por um elemento do fluxo (overlays `absolute`/`fixed`, como cursor e dica, não contam) ou cortado pela **borda do quadro** onde a camada está (tela maior que o quadro, câmera; inclusive dentro de comp); na tela do `phone-frame`/`phone-hand`, também texto cortado pelo canto arredondado, sob a câmera ou **sob o polegar**: aviso quando o corte dura ≥ 0,5 s, info dentro da margem de 5%; entradas, zooms e camadas com blur não contam; sobreposição de propósito (cards empilhados): `data-ml-overlap` ou classe `ml-allow-overlap` no elemento | dê espaço ao texto no CSS, encurte-o, tire o elemento de cima ou traga a tela para dentro do quadro |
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
| `pacing` | vídeo ≤ 30 s ou vertical: ≥ 1,2 s em que **menos de ~3,5% da tela muda** — o movimento é pesado pela **área**: a caixa da camada × quanto dela muda em 0,25 s (deslocamento, escala, opacidade), então ícone pequeno deslizando, linha fina se desenhando, pulso de 6% num número ou fim de contador não seguram o quadro; push-in/deriva lenta em peça ≥ 5% da tela e câmera contam inteiros; texto andando no caminho (`props.onPath.offset` animado) conta; fundo de tela cheia e camada "fantasma" (opacidade × alfa < 0,35) não contam. Os últimos 0,8 s podem ficar parados; com um componente em `hold: true` na tela (contagem segurando a palavra final) a pausa final não é julgada aqui — quem julga é o `static-ending`. `thresholds.pacingSalience` ajusta (padrão 0,035) | adiante a próxima entrada, push-in de câmera ou numa peça grande, ou corte o trecho |
| `empty-frame` | conteúdo visível (fora fundos: camadas que cobrem ≥ 90% da tela **o tempo todo** — um close intencional, que só enche o quadro por um momento, é conteúdo; um componente conta pela área que desenha, não pela caixa da instância; um `model` 3D, pela caixa projetada — de perfil ele não some) cobre < 8% do quadro por > 0,3 s, longe dos cortes | entre com a próxima peça mais cedo, aumente o elemento principal, traga um apoio |
| `thin-after-cover` | depois de um corte com cobertura ou mergulho, o conteúdo visível fica < 10% da tela por ≥ 0,3 s nos 2 s seguintes (a faixa entre `transition-gap` e `empty-frame`; não repete os dois). Um componente com tela (`screen*` apontando para uma comp) em quadro cheio é conteúdo | traga a peça principal ou um apoio grande assim que a cobertura sai; mantenha a tela do mergulho na cena nova |
| `text-touching` | dois textos empilhados (mesma coluna) com folga entre a tinta < ¼ da altura da linha do menor, ≥ 0,5 s, sem se sobrepor (sobreposição é `text-collision`) | meia linha de folga, ou um texto só com quebra de linha |
| `variable-unknown` | o projeto usa `{{var.nome}}` sem a variável declarada em `project.variables` (ou com maiúsculas diferentes) | declare a variável ou corrija o nome |
| `variable-unused` | (info) variável declarada que nada usa | escreva `{{var.nome}}` onde ela deve valer, ou apague |
| `film-silent` | (info) vídeo de 3 s ou mais sem trilha (`project.audio` vazio) e sem vídeo com som: no feed o som segura a atenção; overlay (`webm-alpha`, `mov-alpha`, `png`, `gif`) não leva trilha, então não é problema | `motionlabs audio music <pasta> --style …` (ou `asset_import` + `project.audio`); mudo de propósito: `rules {"film-silent": false}` |
| `dead-zone` | (info) o mapa de animação em baldes de 0,5 s, de 0 até `duração − 1,5 s`: balde ativo = cai nele um segmento de keyframe que muda de valor (≥ 0,15 s, fora de `hold`), uma janela de `animator` de texto, um corte de cena ou o 1º segundo de um componente; expressões, procedurais, vídeo e loops são idle e não contam. 2+ baldes inativos seguidos viram um vão | traga a próxima entrada para o meio do vão ou corte o trecho |
| `tween-pace` | (info) segmento de x/y/scale/opacity/rotation com mudança, fora de `hold`: < 0,2 s lê como salto; > 2 s arrasta (linear, câmera e camada que cobre o quadro ficam de fora: deriva deliberada, julgada por `linear-motion`) | 0,3–0,6 s numa entrada; 0,5–1,2 s para o lento |
| `offscreen-most` | (info) a caixa da camada fica totalmente fora do quadro em mais de 50% do tempo em que está visível (opacidade > 0,05, amostras a cada 0,1 s) | traga para dentro (x/y) ou apague a camada esquecida |
| `stagger-irregular` | (info) 3+ camadas da mesma cena cujo 1º segmento anima os mesmos caminhos com a mesma duração (±0,05 s) e cujos inícios cabem em < 4× a duração, mas os vãos entre os inícios se desviam > 30% da média | a mensagem dá os inícios regulares (`comece em 0.00, 0.17, 0.33, 0.50 s`) |
| `camera` | (warn) mais de 2 movimentos numa câmera (segmentos acima do ruído — x/y ≥ 2 px, scale ≥ 0,005, rotação ≥ 0,5°, `props.*` ≥ 1 —, unidos quando se sobrepõem ou distam < 0,1 s); easing `spring`/`back`/`elastic`/`bounce` num segmento da câmera; duas câmeras visíveis ativas ao mesmo tempo (só a primeira da lista vale) | 1–2 movimentos por plano; `expoOut` nos pousos, `easeInOut` no reposicionamento; uma câmera por vez |
| `motion-spec` | (warn por item que falha; error se o arquivo é inválido) item de `motion-spec.json` não cumprido: `appearsBy` (camada em cena só depois de `t`), `before` (entra depois da outra), `staysInFrame` (caixa sai do quadro), `keepsMoving` (vão parado > `maxStill`); camada inexistente também falha. `path: motion-spec.json#<id>`; veja a seção *motion-spec.json* abaixo | a mensagem dá o instante e a folga: `pouse "X" até 1.40 (folga 0.10 s): start/delay menores`; ou corrija o item do arquivo |
| `text-scale` | (info, vertical) o maior texto da cena ocupa < 45% da largura no auge | 60–80% da largura em tipografia cinética |
| `never-visible` | procedural com `params.delay` ≥ duração × speed da camada (ex.: `chart.bars`) — nunca aparece | diminua o delay ou alongue a camada |
| `reading-time` *(alterada)* | palavra única numa sequência de ≥ 3 palavras únicas seguidas vira **info**, e a correção sugerida é repetir a palavra/ideia no próximo beat — nunca alongar | — |
| `tiny-text` *(já aplicada na onda 1)* | warn abaixo de ~75% do mínimo; info entre 75–100% (texto secundário) | — |

Receitas do catálogo isoladas não passam por `pacing`/`empty-frame` (são peças); as receitas de **cena inteira**
passam por `pacing` sozinhas (testado).

## motion-spec.json: o que o diretor pediu, conferido

Arquivo **opcional** `<pasta>/motion-spec.json` (fora do `project.json`; o schema do projeto não muda). O lint o lê sozinho e cada item
que falha vira um `warn` da regra `motion-spec`; o `review` lista um `motion-spec "<id>"` por item como `pass`, `fail` ou `unverified`. Arquivo
malformado: um `error` com o campo (`checks[0].appearsBy.t: falta`). Tempos em **segundos do filme**; camadas por id ou nome. Cada item leva `id?`,
`why?` e **uma só** destas chaves (até 50 itens):

| campo | pede |
|---|---|
| `appearsBy { layer, t }` | a camada está **em cena** até `t` |
| `before { layer, other }` | a camada entra antes da outra |
| `staysInFrame { layer, start?, end? }` | a caixa não sai do quadro (até 2 px é dentro, até 8 px toca a borda); padrão: enquanto a camada está ativa |
| `keepsMoving { start, end, layer?, maxStill = 1 }` | nenhum vão parado maior que `maxStill` s em `[start, end]` (da camada, ou do filme como o `pacing` o pesa) |

**Em cena** (`onScreen`) = opacidade **> 0,5** e **≥ 50 % da caixa** dentro do quadro (texto: letras já entradas). `unverified`: camada dentro de
composição ou componente, ou conteúdo de procedural (o JSON não mostra). Exemplo e detalhes em `revisao`; `rules: {"motion-spec": false}` desliga.

## Checagens do review: passou, falhou, NÃO rodou

O fim do `review` traz `Checagens: 6 passaram, 1 falhou, 2 não rodaram — vídeo (sem MP4: render_video), motion-spec "logo-cedo" (camada dentro de composição)`. "Nenhum problema" só vale para o que rodou: uma checagem que não pôde rodar fica `unverified` e é listada com o motivo, nunca some. Na ordem: `lint`; um `motion-spec "<id>"` por item do `motion-spec.json`; `desenho` (camada que deu erro ao desenhar); `html` (só com camada html; `N camada(s) html não puderam ser medidas` quando o navegador não mediu); `quadro uniforme`; `pixels` (só com `pixels: true`); `vídeo` (o MP4 padrão `exports/<nome>.mp4`: ausente ou mais velho que o projeto = não rodou, senão o `video_check`; `video: false` / `--no-video` pulam). As que falharam vêm numa linha `Falharam:` antes das checagens. O `--json` do `review` traz `checks` e `memory`.

O `lint` e o `review` também lembram da chamada anterior (`<projeto>/.motionlabs/lint-last.json`): o fim da resposta diz quantos problemas são novos, inalterados ou RESOLVED, e quanto a última rodada do agente acrescentou. `group: true` (MCP) / `--group` (CLI) agrupa o relatório por regra, com menos texto para loops de correção. O `render_video` e o `render` só mostram o veredito, a contagem e os itens a corrigir (até 3) do `video_check`; as notas ficam em número (`video_check` lista tudo).

## video_check: o MP4 que saiu (todos os quadros, só com ffmpeg)

O lint e o `review` olham o projeto; o `video_check` (MCP `video_check {dir|file, start?, end?}` · CLI `motionlabs check <mp4|pasta> [--dir pasta] [--start s --end s] [--json]`) olha o arquivo. `render_video` e `motionlabs render` já o rodam no MP4 e acrescentam o veredito ao fim da resposta; `check: false` (MCP) / `--no-check` (CLI) pulam. Sem modelo de visão: leva bem menos de 1 s por segundo de vídeo, até 120 s por chamada (use `start`/`end` em vídeo longo).

| verificação | o que acusa | nível |
|---|---|---|
| `vazio` | quadro de cor chapada (≥ 99,5% dos pixels a ±6 níveis da mediana) | `fix` a partir de 0,3 s, senão `note` |
| `congelado` | imagem sem mudar por mais de 1,5 s (no fim do vídeo: nota de 1,5 a 3,5 s) | `fix` |
| `nada-novo` | 2,5 s em que a imagem mal sai do lugar mas ainda mexe | `note`; `fix` se somar ≥ 4 s |
| `salto` | o quadro muda muito mais que o ritmo ao redor, fora de um corte de cena: pop de 1 quadro | `fix`; salto que não volta, `note` |
| `jitter` | 3 ou mais saltos em 0,5 s (a imagem treme) | `fix` |
| `flicker` | o fundo parado pisca por um instante | `note`, ou `fix` se forte |
| `av-offset`, `loudness` | som e imagem começam/terminam juntos; pico real > −1 dBTP (`fix`); volume fora de −20…−9 LUFS ou a > 1,5 do `settings.loudness` (`note`) | só com som |
| `cortes` | 3 ou mais cortes de cena e todos secos (só com a pasta do projeto) | `note` |

Veredito: `ok` · `note` (olhe, pode ser de propósito) · `fix` (corrija e exporte de novo). Cada linha traz o instante (`3.20–5.00s`), o motivo e o que fazer.

**Zona de transição.** Com o projeto conhecido (`render_video`, `render`, ou `dir` no `video_check`), uma janela de ±0,6 s em volta do início de cada cena é zona de transição: whip, glitch e cobertura mexem na imagem de propósito, então `jitter`, `salto` e `vazio` ali saem só como `note` com "(transição)". **Só rebaixa evento INTEIRO dentro da zona**, e `vazio` só até **1,2 s**: uma tela vazia que começa no corte e segue por segundos continua `fix`. Também com o projeto conhecido, `congelado` e `nada-novo` ficam em `note` (segurar um quadro é decisão de ritmo, e o lint já cobre as pausas). Um MP4 solto (`file` sem `dir`) mantém o rigor total, e o `video_check` sem `dir` avisa que não sabe onde ficam os cortes. Com `dir`, um MP4 mais velho que o `project.json` vira `note` ("rode render_video").
