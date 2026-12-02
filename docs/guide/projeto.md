# Motionlabs — Formato do project.json — referência completa

> Referência do guia para agentes. O núcleo (`docs/AGENT_GUIDE.md`, `motionlabs guide`, MCP `motion_guide`) traz o
> fluxo obrigatório, as regras de qualidade e o formato essencial — leia-o antes. Leia esta referência quando for escrever ou editar o `project.json` à mão: todos os campos, tempo em frames/batidas, caminhos de propriedade para keyframes, expressões, trajetória curva, parenting/null, blend modes, e checar a máquina (`doctor`: Node, ffmpeg, navegador).
> Abrir: `motionlabs guide projeto` · MCP `motion_guide { "ref": "projeto" }` · `docs/guide/projeto.md`.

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
| `text` | `content` (use `\n` para quebrar linha), `fontFamily`, `fontSize`, `fontWeight`, `lineHeight` (múltiplo), `letterSpacing` (px), `align` left/center/right, `color`, `spans` (opcional: texto rico, referência `texto`, *Texto vivo*), `box` (opcional: `line` padrão / `ink` = caixa pela tinta), `animator` (opcional, abaixo), `fit` (opcional: `true` = encolhe até caber em 90% da largura do quadro/comp, ou `{ width, minSize }`; medido com a fonte real, nunca aumenta — **use em títulos/nomes que o cliente pode trocar**: um nome mais longo continua cabendo) |
| `shape` | `shape` rect/ellipse, `width`, `height`, `color` (aceita `#RRGGBBAA`), `cornerRadius`, `strokeColor`, `strokeWidth` |
| `image` | `assetId`, `width`, `height` (tamanho desenhado — mantenha a proporção do asset; PNG/JPG/WebP/SVG) |
| `video` | `assetId` (asset de vídeo), `width`, `height`, `trimIn` (s), `playbackRate`, `loop`, `volume`, `muted`, `time` (time remap em `props.time`) — referência `video` |
| `cursor` | `points` [{id,time,x,y}] trajetória, `clicks` [{id,time}] (onda + aperto), `size`, `color`, `style` arrow/dot/**touch** (toque de dedo: o padrão certo em vídeo de celular, 9:16/4:5 — seta ali acusa `cursor-on-phone`), `smoothing`, `rippleColor`. O cursor aparece desde o `start` da camada, **parado no 1º ponto** até o tempo dele: para ele surgir já se mexendo, comece a camada nesse instante (pontos a partir de 0) ou dê um fadeIn em `opacity` até lá |
| `null` | `size` (só a alça no editor). **Nunca é desenhada** — serve de pai para mover um grupo (veja *Parenting*) |
| `comp` | `compId`, `width`, `height` (tamanho desenhado), `time` (time remap via keyframes em `props.time`), `speed`, `loop` (referência `composicao`) |

**Posicionar texto.** A caixa do texto tem a largura da linha mais longa; `x/y` é o ponto de ancoragem dessa caixa e
`anchorX/anchorY` dizem onde ele fica nela (0 = borda esquerda/topo, 0.5 = centro, 1 = direita/base). `align` só alinha as
linhas *dentro* da caixa (importa com `\n`) — **não move o ponto**. Na margem esquerda: `align: 'left', anchorX: 0, x: 96`;
centralizado: `align: 'center', anchorX: 0.5, x: 540`; à direita: `align: 'right', anchorX: 1, x: 984`. A altura da caixa é
linhas × fontSize × lineHeight; `anchorY: 0` alinha pelo topo do bloco.
**Pela tinta (`box: 'ink'`)**: a caixa passa a ser a dos glifos desenhados — `anchorX: 0` põe a tinta da 1ª letra exatamente em
`x` (sem o respiro lateral da fonte) e `anchorY: 0.5` centraliza o que se vê. No SDK: `layer.text('…', { x: 96, align: 'left',
anchor: 'left', box: 'ink' })` (`anchor: 'left' | 'center' | 'right'` = atalho de `anchorX`). Sem larguras calculadas à mão.

Fontes disponíveis sem importar: **Inter** (400–800), as de display embutidas (tabela em *Qualidade para Reels*, no núcleo do guia) e as do sistema. Fonte da marca: importe o arquivo — o asset traz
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

### Blend modes (`blendMode`)

`normal` (padrão), `multiply`, `screen`, `overlay`, `darken`, `lighten`, `color-dodge`, `color-burn`, `hard-light`,
`soft-light`, `difference`, `exclusion`, `hue`, `saturation`, `color`, `luminosity`, `add`.
Use `multiply` para sombras e texturas sobre fundo claro, `screen`/`add` para brilhos e luz sobre fundo escuro,
`overlay` para granulado/textura. `add` soma **em luz linear** (como luz de verdade): vermelho + verde = amarelo, três
luzes RGB se encontram em branco, e tons médios somam sem virar branco chapado (um `lighter` em sRGB estoura bem antes).

## O que está na tela (`timeline_query`)

Os tempos do `project.json` são **da cena** (`layer.start` conta do início da cena; `keyframes[].time`, do início da camada), mas o que a pessoa diz ("aos 3,4 s o título some") é tempo do **filme**. Antes de mexer em tempo, pergunte ao motor:

- MCP `timeline_query { dir, at }` ou `{ dir, from, to }` (segundos do filme; também `"f72"`, `"b12"`, `"bar3"`; `layer` = id ou nome limita a uma camada);
  CLI `motionlabs timeline <pasta> --at 3.4` ou `--from 2 --to 5 [--layer Título]`; SDK `timelineQuery(project, { at })` (`motionlabs/sdk`).
- Cada linha: tempo do **filme** (entra–sai), cena e deslocamento **local**, tipo, o que anima na janela e o caminho para editar:

```
1.200–3.000 s (cena 2 "Abre" +0.200) "Título" text · animando opacity 1.2–1.6 · scenes[1].layers[3]
```

Lê-se: a cena 2 começa em 1,0 s do filme; a camada tem `start: 0.2` **dentro da cena**, então entra aos 1,2 s do filme. Para fazê-la entrar aos 2,0 s
do filme, o `start` local é `2.0 − 1.0 = 1.0`, não `2.0`. `animando` lista as props com keyframes que cruzam a janela (tempos já em segundos do filme);
`nada na tela nesse trecho` é uma resposta válida (quadro vazio). Layer inexistente recusa com "você quis dizer …".

### Medir uma camada (`layer_measure`)

Para saber **onde** uma camada está e **como** ela aparece num instante, sem pedir um still: MCP `layer_measure { dir, layer, at }` (`layer` = id ou nome;
`at` = tempo do **filme**, também `"f72"`, `"b12"`), CLI `motionlabs measure <pasta> <camada> --at 1.5 [--json]`, SDK `measureLayer(project, { layer, at })` /
`formatMeasure` (`motionlabs/node`). Calculado do modelo com a mesma geometria do render (pais, câmera, 3D), sem pixels:

```
"Título" (text) em 1.00s · cena 1 "Abre" +1.00 · caixa 340.0,880.0 → 740.0,1040.0 (400.0×160.0) · 100% no quadro · opacidade 1 · cor #ffffff · Inter 700 100 px (na tela 200 px)
```

`na tela` = tamanho da fonte × a escala que o zoom da câmera e os pais aplicam (legibilidade real). `(estimada)` no fim: a fonte não é embutida e a largura é
um palpite (0,58 em por letra). Camada em outra cena: a recusa diz em quais cenas ela está; camada de dentro de uma composição: meça a camada `comp`.

## Checar a máquina (`doctor`)

Antes do primeiro render da sessão (e sempre que um render falhar por ffmpeg ou navegador), confira o que o motor precisa:
MCP `doctor` (só leitura, sem argumentos) ou `motionlabs doctor [--json]` (código 1 se falta algo). Ele checa, nesta ordem:

| item | o que confere |
|---|---|
| `node` | Node 20.11 ou mais novo |
| `ffmpeg` e `ffprobe` | os dois no `PATH` |
| `browser` | Chrome, Edge ou o Chromium do Playwright abrem de verdade (headless) |
| `dependencies` | só aparece no pacote do plugin quando falta o `npm ci`: o playwright não resolve, então o navegador nem é testado |

Para cada item que falta, o `doctor` mostra o comando do sistema em que roda:

| sistema | Node | ffmpeg / ffprobe | navegador |
|---|---|---|---|
| Windows | `winget install OpenJS.NodeJS.LTS` | `winget install --id Gyan.FFmpeg` | `winget install Google.Chrome` |
| macOS | `brew install node` | `brew install ffmpeg` | `brew install --cask google-chrome` |
| Linux | `sudo apt install nodejs npm` (precisa ≥ 20.11; se o apt trouxer versão velha, use nvm) | `sudo apt install ffmpeg` | `playwright install --with-deps chromium` |

Regras para o agente: **o `doctor` nunca instala nada.** Se algo faltar, mostre à pessoa o comando que ele devolveu, peça para
rodar, fechar e reabrir o Claude Code (ou o terminal, para o `PATH` valer) e **pare** — não tente contornar com outro render
nem instalar por conta própria. Depois que ela disser que instalou, rode o `doctor` de novo; só avance com tudo `ok`.
`render_video` sem ffmpeg e `render_stills` sem navegador já recusam com o mesmo comando e apontam o `doctor`.
