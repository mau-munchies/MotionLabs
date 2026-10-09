# Motionlabs — Composição: efeitos, luz, máscaras, mattes, precomps, motion blur

> Referência do guia para agentes. O núcleo (`docs/AGENT_GUIDE.md`, `motionlabs guide`, MCP `motion_guide`) traz o
> fluxo obrigatório, as regras de qualidade e o formato essencial — leia-o antes. Leia esta referência quando for usar efeitos (blur, glow, sombra, glitch…), luz (`bloom`, `edgeGlow`, `sheen`), máscaras, mattes, motion blur, precomps/time remap, gradação de cor/LUT.
> Abrir: `motionlabs guide composicao` · MCP `motion_guide { "ref": "composicao" }` · `docs/guide/composicao.md`.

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
