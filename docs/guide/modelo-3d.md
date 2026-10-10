# Motionlabs — Modelos 3D (GLB / OBJ)

> Referência do guia para agentes. O núcleo (`docs/AGENT_GUIDE.md`, `motionlabs guide`, MCP `motion_guide`) traz o
> fluxo obrigatório, as regras de qualidade e o formato essencial — leia-o antes. Leia esta referência quando for usar
> um modelo 3D (produto girando, joia, frasco, embalagem, objeto em cena 3D) ou gerar um em código.
> Abrir: `motionlabs guide modelo-3d` · MCP `motion_guide { "ref": "modelo-3d" }` · `docs/guide/modelo-3d.md`.

## O que é

A camada `model` desenha uma malha 3D (`.glb`, ou `.obj` com seu `.mtl` e texturas) com um rasterizador próprio na
CPU: z-buffer, textura com correção de perspectiva (bilinear), luz em espaço linear e antialias 2×2. **Sem WebGL**:
o quadro depende só de (projeto, tempo) e é idêntico no preview e no export.

- É **sempre 3D**: entra no mesmo sistema dos planos 3D (referência `camera-3d`) — `x/y/z`, `rotation` (giro no
  plano), `rotationX/rotationY`, `scale/scaleX/scaleY`, pais (`parent`, `lag`), câmera 2D/3D e paralaxe. Entre camadas
  3D vale a ordem por profundidade (um cartão com `z: 500` fica atrás do modelo); **dentro** do modelo, o z-buffer.
- O modelo é centralizado na caixa `width × height` da camada. `fit`: `contain` (padrão — o modelo inteiro cabe),
  `cover` (preenche), `none` (1 unidade do arquivo = 1 px). O pivô de rotação é a âncora (centro, por padrão).
- Luzes ficam **paradas no mundo** enquanto o modelo gira (o brilho percorre a superfície, como num estúdio).

**Atalho — receita pronta:** `motion_apply product-3d-hero` (ou `applyRecipe(p, 'product-3d-hero', { shape: 'lata',
productColor: '#C8102E' })`) monta o produto herói inteiro: câmera 3D entrando, giro lento até o fim, luz de recorte,
sombra, nome embaixo. Celular com a tela do seu app: `motion_apply phone-3d-hero` (seção *Celular com a tela viva*).
Use-as antes de montar à mão.

## Forma pronta (sem arquivo)

`layer.model({ shape: 'frasco' }, { color, accentColor, finish })` — `props.assetId: ""` + `props.shape`: `frasco`,
`lata`, `caixa` (embalagem com faixa), `esfera`, `joia` (nó), `anel` (com pedra), `celular`. `color` = corpo, `accentColor` =
tampa/aro/faixa/pedra/botões e bloco da câmera (metal), `finish` = `brilhante` | `fosco` | `metal`. As cores são animáveis (`color`,
`props.accentColor`). Bom para produto genérico, placeholder ou quando não há modelo do cliente.

## Celular com a tela viva

`shape: 'celular'` é um celular de verdade em 3D (corpo arredondado com borda suave, vidro preto, ilha, botões, bloco
de câmera atrás) cuja **tela é uma composição sua**, desenhada a cada quadro no tamanho em que a tela aparece:

```js
const tela = comp('Tela do app', { width: 564, height: 1204, duration: 4 }, [ /* rect, text, html, vídeo… */ ]);
project({ comps: [tela], scenes: [scene('s', 4, [
  layer.camera({ mode: '3d', keys: { orbitY: [kf(0, -10), kf(4, 8)] } }),
  layer.model({ shape: 'celular' }, { x: 540, y: 800, width: 880, height: 1000, screen: tela, color: '#2B2F38',
    accentColor: '#C9CCD3', finish: 'metal', keys: { rotationY: [kf(0, -30), kf(4, 20)] } }),
])] });
```
- `props.screen` = id da composição (no SDK, `screen: comp` ou o id). **564×1204 enche a tela** (outro tamanho é
  esticado); o tempo 0 dela é o início da camada, e ela repete em loop. Formas, texto (vivo também) e html entram.
- A tela não recebe luz (mostra os pixels como são), só um reflexo leve do vidro; o resto do corpo segue as luzes.
- Para a tela sempre ler, mantenha `rotationY` dentro de ±70° (de perfil ela some).
- Erros de validação: composição inexistente, `screen` em forma que não é `celular` ou em `assetId`, e a tela mostrando
  a própria composição em que o celular está (recursão).
- Pronto: `phone-3d-hero` (catálogo) monta câmera, giro, luz de recorte, brilho no chão, nome/apoio e, sem `screen`,
  um app de exemplo para trocar depois.

## Importar

```js
importAssets(dir, ['produto.glb'])                // GLB: tudo embutido (malhas, materiais, texturas PNG/JPEG)
importAssets(dir, ['caixa.obj'])                  // OBJ: o .mtl (mtllib) e as texturas (map_Kd) ao lado são importados juntos
```
CLI `motionlabs assets <pasta> produto.glb` · MCP `asset_import`. O asset fica com `type: "model"` (o `.mtl` vira
`"material"`) e `triangles`. No editor, arraste o `.glb` (ou `.obj` + `.mtl` + imagens juntos): vira uma camada.

Suportado: glTF 2.0 binário (nós com matriz/TRS, malhas indexadas ou não, triângulos/strips/fans, cor base + textura,
metálico, rugosidade, emissivo, `doubleSided`, alpha OPAQUE/MASK/BLEND) e OBJ (faces de qualquer tamanho, índices
negativos, `usemtl`, `Kd/d/Tr/Ns/Ks/Ke/Pr/Pm/map_Kd`). Normais ausentes são calculadas (suaves até 60°, quinas vivas
acima). **Não suportado** (erro claro no import): compressão Draco/meshopt, accessors esparsos, `.bin` externo.
Ignorados: animações, skins e morph targets (o modelo aparece na pose de repouso — anime com a transformação da camada),
mapas de normal/rugosidade/oclusão. Transparência BLEND deixa ver o fundo, não as partes de trás do próprio modelo.

## Camada

```js
layer.model(asset, {
  x: 540, y: 900, size: 800,                       // caixa quadrada (ou width/height)
  rotationX: -8,
  keys: { rotationY: [kf(0, -30), kf(4, 150)] },  // giro de vitrine (turntable)
  lights: [{ azimuth: -60, elevation: 35, intensity: 1.2, color: '#FFF1DE' }, { azimuth: 60, elevation: 5, intensity: 0.3 }],
  ambient: 0.45, skyColor: '#FFFFFF', groundColor: '#4A4540',
  rim: 0.4, rimColor: '#9FE6E0',                  // contorno nas bordas (fresnel)
})
```
| prop (`props.*`) | padrão | animável | o que faz |
|---|---|---|---|
| `fit` | `contain` | — | como o modelo entra na caixa |
| `ambient`, `skyColor`, `groundColor` | 0.45, branco, `#4A4540` | sim | luz ambiente hemisférica: céu ilumina o que olha para cima, chão o que olha para baixo |
| `lights[]` (até 4) | `key` (−35°, 40°, 1.1) e `fill` (55°, 10°, 0.35) | sim, `props.lights.key.intensity` / `.azimuth` / `.elevation` / `.color` | luzes direcionais (Lambert + brilho Blinn conforme a rugosidade) |
| `rim`, `rimColor`, `rimPower` | 0.25, branco, 3 | sim | luz de contorno nas bordas |
| `specular` | 1 | sim | força dos reflexos (0 = fosco) |
| `exposure` | 1 | sim | multiplica toda a luz |
| `cull` | true | — | esconde faces vistas por trás (materiais `doubleSided` mostram os dois lados) |
| `flatShading` | false | — | facetas planas (low-poly) em vez de sombreamento suave |

Direção da luz: `azimuth` é de onde a luz vem na horizontal (0 = do lado da câmera, 90 = da direita, −90 = da
esquerda, 180 = de trás — contraluz); `elevation` 90 = de cima, 0 = na altura, negativo = de baixo.

**Receitas:** *vitrine* — `rotationY` linear de −30 a 150 + `azimuth` da key passando de −70 a 10 (o brilho atravessa
o produto). *Entrada* — `z: [kf(0, 1500, ease.expoOut), kf(0.8, 0)]` + `rotationX` 25 → 0. *Câmera* — `layer.camera({
mode: '3d', keys: { orbitY: [...] } })` com o modelo e um cartão 3D atrás (`z: 500`); o fundo com `parallax: 0` fica parado.
*Sombra de contato* — uma elipse escura translúcida com blur **deitada no chão**: `rotationX` ~70 (não 90: de perfil ela
some quando a câmera orbita, e inclinada para a câmera a metade da frente aparece sob a base), `y` na base do modelo. Ela é 3D, então ordena por profundidade junto com o modelo.

**Ordem na timeline com 3D:** camadas 3D seguidas (com `rotationX/rotationY/z` próprios ou de um pai, e todo `model`)
são desenhadas da mais longe para a mais perto. Uma camada **2D no meio delas encerra essa ordenação** (ela fica onde
está na timeline e corta a sequência em duas) — então não ponha uma camada 2D (sombra, brilho) entre o cartão e o
modelo: faça-a 3D (`z`, `rotationX`) ou deixe-a antes/depois de toda a sequência 3D. Fundos/HUD com `parallax: 0` não
entram na perspectiva e não atrapalham se estiverem no começo (fundo) ou no fim (textos).

Efeitos, matte, eco e blend da camada são aplicados à imagem já projetada; `motionBlur` amostra o modelo projetado
(giros rápidos ficam com rastro). Máscaras usam o espaço 2D da camada (prefira matte). Um modelo **não** serve de
fonte de matte para outra camada. Lottie não exporta modelos (avisa).

## Modelo feito em código (SDK `mesh`)

Sem arquivo? Gere um: primitivas `mesh.box/sphere/cylinder/torus/torusKnot/lathe`, `mesh.transform/merge`, texturas
procedurais `mesh.texture(w, h, (u, v) => [r, g, b])` e `mesh.toGlb(partes)` → bytes de um `.glb`.

```js
// rótulo: creme no meio, vidro verde em cima e embaixo (v = 0 no topo da textura)
const rotulo = mesh.texture(512, 256, (u, v) => (v > 0.3 && v < 0.78 ? [246, 238, 222] : [34, 92, 96]));
const corpo = mesh.lathe([[0, -1], [0.6, -1], [0.62, 0.3], [0.2, 0.6], [0.17, 0.75], [0, 0.75]], 128); // frasco
const tampa = mesh.transform(mesh.cylinder(0.24, 0.26, 0.42), { translate: [0, 0.93, 0] });
const frasco = importGlb(dir, 'frasco', mesh.toGlb([
  mesh.part(corpo, { color: '#FFFFFF', roughness: 0.2, texture: rotulo }),
  mesh.part(tampa, { color: '#E8B04A', metallic: 1, roughness: 0.3 }),
]));
```
Unidades livres (o `fit` escala); +y para cima, +z para a câmera, `u` da textura dá a volta no `lathe` (`u = 0` de frente).
Demo completa: `scripts/model-demo.ts` → `projects/model-demo.motion` (frasco texturizado, joia de 50 mil triângulos
com câmera orbitando, caixote OBJ + MTL + PNG).

## Desempenho

Custo por quadro do modelo, medido no Chrome do export (`scripts/model-bench.ts`), 1080×1920: frasco de 11,6 mil
triângulos ≈ 0,3 s; joia de 50 mil ≈ 0,35 s; celular com tela viva (a receita `phone-3d-hero`) ≈ 0,2 s, já com
a composição da tela; o custo cresce mais com a **área** ocupada na tela (amostras 2×2) do que
com os triângulos. Muitos modelos grandes ao mesmo tempo somam. Revise com `render_stills` como sempre.
