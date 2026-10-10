# Motionlabs — Texto: animadores, texto vivo e texto em curva

> Referência do guia para agentes. O núcleo (`docs/AGENT_GUIDE.md`, `motionlabs guide`, MCP `motion_guide`) traz o
> fluxo obrigatório, as regras de qualidade e o formato essencial — leia-o antes. Leia esta referência quando for animar texto: letra/palavra/linha com defasagem, seletor (janela AE), texto rico (`spans`), digitação com cursor, scramble, troca de palavra, `box: "ink"`, texto em curva.
> Abrir: `motionlabs guide texto` · MCP `motion_guide { "ref": "texto" }` · `docs/guide/texto.md`.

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
- **Letra ou palavra:** títulos com mais de 8 caracteres revelam **por palavra** (`unit: "word"`); letra a letra só em
  palavra curta ou quando a revelação inteira cabe em ≤ 0,5 s — mais que isso deixa palavras pela metade na tela.
- Receitas: **rise** (acima); **pop** `scale 0, rotation −25, opacity 0, spring 200/12`; **drop** `y −1.6, rotation 40, order random, spring 170/14`;
  **center** `scale 0.2, opacity 0, order center`; **typewriter** = `typing` (veja *Texto vivo*);
  **saída** `out: { y: −1.15, easing expoIn, duration 0.32, stagger 0.018, delay 0.05 }`.
- `motion_presets` (CLI `motionlabs presets [pasta]`) devolve esses objetos prontos.
- **No SDK** (`layer.text(…, { animate })`) o animador escrito à mão pode omitir o que tem padrão: `unit "letter"`,
  `order "forward"`, `seed 1`, `clip false`, sem `in`/`out`; numa fase escrita em parte o resto vem do repouso (x/y 0,
  scale 1, rotation 0) com **opacity 0** e `delay 0, duration 0.5, stagger 0.03`, easing expoOut (in) / expoIn (out).
  **Só a saída:** `animate: { out: textAnim.exitUp() }` (ou `exitFade()`), ou `animate: { unit: 'word', out: { y: -1, duration: 0.4 } }`
  (sobe e some por palavra). Campo inexistente (ex.: `preset`) é recusado com a lista dos válidos. No project.json
  escrito direto, o animador vai completo (como acima).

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
**Tempo de leitura:** cada palavra precisa ficar inteira e parada `0,4 s + 0,05 s × letras` antes de trocar (o
`reading-time` mede a primeira; as seguintes também precisam desse tempo). "sozinho?" pede ~0,8 s depois de entrar:
num gancho de 3 s cabe **uma** troca; uma lista de 3 palavras pede ~3–4 s só para ela (`every` ≥ tempo de leitura +
~0,5 s da troca).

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
