# Motionlabs — Procedurais (camadas desenhadas por código)

> Referência do guia para agentes. O núcleo (`docs/AGENT_GUIDE.md`, `motionlabs guide`, MCP `motion_guide`) traz o
> fluxo obrigatório, as regras de qualidade e o formato essencial — leia-o antes. Leia esta referência quando for usar fundos, partículas, gráficos e contadores desenhados por código, ou escrever um procedural seu.
> Abrir: `motionlabs guide procedurais` · MCP `motion_guide { "ref": "procedurais" }` · `docs/guide/procedurais.md`.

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
  direita; o rótulo foge dos valores, dos rótulos embaixo das barras e do selo — sem lugar livre junto da linha, vira uma
  legenda "– – antes da Pauta" embaixo do gráfico e as barras encolhem um pouco; a linha se interrompe atrás dos valores que cruza), `trend: true` (linha pelo topo das barras com ponto na ponta, `trendColor`) e
  `endLabel: "+6h livres"` (selo que salta acima da barra em destaque ou da última; `endColor`/`endTextColor`).
  O selo tem o tamanho dos valores e o rótulo da referência 0,8 dele; `labelSize` (px) fixa os dois.
  **Quando cada parte aparece** (segundos da camada): as barras terminam em `delay + stagger × (n − 1) + grow`
  (padrões 0 / 0,08 / 0,7); depois a referência (+0,3 s), a tendência (+0,7 s) e por último o selo (+0,05 s, salta em
  0,35 s). Ex.: 6 barras com `delay: 0.65`, referência, tendência e selo → o selo só assenta em ~3,2 s. **O selo precisa
  de ~1 s na tela antes do corte/cobertura**: cena longa o bastante, ou `delay`/`stagger`/`grow` menores.
  Componentes com parâmetro do tipo `comp` (ex.: `phone-frame` → `screenComp`) mostram uma **composição do
  projeto** naquele espaço — a tela do celular vira uma UI animada (liste a comp em `project.comps`).
  `phone-frame` ocupa o quadro 9:16 inteiro (1080×1920) com o aparelho centrado em 600×1240; a **tela mede 564×1204** —
  é o tamanho da comp do `screenComp`. Para um celular menor ou deslocado mude `scale`/`x`/`y` da instância (`scale: 0.8`
  → tela ~451×963 na tela final), não width/height. "Zoom para dentro da tela": anime o `scale` da instância até ~1.9.
  `phone-hand` é o mesmo aparelho (mesma tela e `screenComp`) segurado por uma mão: `side` `right`/`left`, `skin`, `sleeve`.
  **Mergulho na tela** (`*zoom-through-screen`, layer = id da instância, até o fim da cena): o aparelho e a mão saem do
  quadro com motion blur, o conteúdo da tela segue nítido e a cena seguinte começa com a mesma comp enchendo o quadro
  por `handoff` s (padrão 0,35; fade nos últimos 60%), segurando o último quadro da comp (não volta ao começo), **por
  baixo** das camadas da cena seguinte — comece as entradas dela no fim do handoff; `handoff` ≥ a duração da cena = a
  tela fica a cena inteira.
  **Tempo da tela:** a `screenComp` roda no tempo da camada (`screenTime: "layer"`, padrão) — o segundo 0 da comp é o
  início da instância, então com a instância começando junto da cena **a tela segue o tempo da cena** (o que a comp faz
  em 2 s aparece 2 s depois do início da cena), sem esticar, qualquer que seja a duração da instância. No mergulho ela
  continua contando: a cena seguinte retoma a comp no tempo do corte (duração da cena − início da instância) e segue 1:1.
  Monte a comp com (cena do celular − início da instância) + a cena seguinte de duração; mais curta, ela para no último
  quadro (não recomeça). `screenTime: "component"` faz a tela esticar junto com o componente.
  Os dois componentes têm `exit` (sair no fim), `still` (parado) e, na mão, `thumb` (padrão 0,4: o polegar apoiado na borda, sem cobrir a coluna de valores; 1 = sobre a tela, 0 = recolhido; anime).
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
