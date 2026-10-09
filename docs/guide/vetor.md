# Motionlabs — Camada vetorial (shape layer)

> Referência do guia para agentes. O núcleo (`docs/AGENT_GUIDE.md`, `motionlabs guide`, MCP `motion_guide`) traz o
> fluxo obrigatório, as regras de qualidade e o formato essencial — leia-o antes. Leia esta referência quando for animar logo/ícone/ilustração em SVG, formas, trim paths, morph e operadores.
> Abrir: `motionlabs guide vetor` · MCP `motion_guide { "ref": "vetor" }` · `docs/guide/vetor.md`.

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
