# Motionlabs v2 — plano de ataque

> Objetivo: a ferramenta que agentes de IA usam para criar motion graphics, launch videos, reels e edições
> com qualidade **acima de Remotion e HyperFrames** — e que humanos conseguem ajustar no editor visual.
> Base: estudo do HyperFrames (skills instaladas), Remotion (docs oficiais), After Effects/Lottie/Rive e dos
> 229 prompts públicos do prompt-motion.com (out/2026).

---

## 1. Tese: onde vamos ganhar

| | Remotion | HyperFrames | **Motionlabs v2** |
|---|---|---|---|
| O que o agente escreve | código React/TSX | HTML + GSAP | **dados** (`project.json`) + componentes/procedurais tipados |
| Determinismo | convenção (evitar `Math.random`, CSS transitions…) | convenção + lint + texto longo de regras | **por construção**: o motor só aceita funções puras com seed |
| Erros do agente | compilação/tipos/hooks | ids, `<template>`, CSS proibido | **validação com caminho exato** (já temos) |
| Humano ajusta? | Studio limitado (só markup “interativo”) | Studio de timeline sobre HTML | **editor visual completo**, mesmo arquivo |
| Vetores estilo After Effects | não (SVG/CSS na mão) | não (SVG + plugins GSAP) | **camadas de forma nativas** com operadores (trim, repeater…) |
| Desenho procedural em JS | sim, mas sem garantia | sim, mas sem garantia | **camada procedural em sandbox** com seed, ruído e teste de determinismo |
| Componentes reutilizáveis | componentes React | blocks/sub-composições | **componentes com parâmetros tipados** (Essential Graphics/Rive) |
| QA | o agente renderiza e olha | `check` baseado no DOM | **lint de motion + QA por pixel** (pops, cortes, contraste, ritmo) |
| Render | screenshot do DOM por frame | screenshot do DOM por frame | **Canvas 2D direto** (sem layout), paralelo por trechos |
| Licença | paga acima de 3 funcionários | vinculada a HeyGen p/ cloud | sua |

Princípio que guia tudo: **o agente descreve intenção em alto nível (receitas, componentes, procedurais), o motor
expande em dados editáveis, e o humano pode mexer em qualquer keyframe resultante.**

---

## 2. Fundação (contratos que todas as features usam)

### 2.1 Modelo de propriedade unificado
Toda propriedade animável aceita três formas — o agente aprende uma regra só:
```jsonc
"opacity": 1                                                    // estático
"x": { "keys": [ { "t": 0, "v": 400, "out": [0.16, 1] }, { "t": 0.6, "v": 960, "in": [0.3, 1] } ] }
"rotation": { "expr": "wiggle", "freq": 2, "amp": 6, "seed": 7 } // gerador puro
```
- Keyframes com **alças bezier `in`/`out`** (como o Graph Editor do AE e o Lottie), **hold**, nomes prontos
  (`easyEase`, `expoOut`, `overshoot2`) e **mola em forma fechada** (continua determinística). Posição com
  **tangentes espaciais** (trajetória curva) e **auto-orient**.
- Compatibilidade: o formato atual (`keyframes` + `easing`) é migrado automaticamente (`version: 2`).

### 2.2 Grafo de render
- Camadas desenham direto no canvas, ou num **buffer offscreen** quando precisam (máscara, matte, efeito,
  blend, motion blur, precomp). Cache de camadas estáticas entre frames.
- **Parenting e nulls**: matriz do pai × filho (sem herdar opacidade).
- **Blend modes** via `globalCompositeOperation`.

### 2.3 Biblioteca determinística (`ml`)
`rng(seed)`, `noise2D/3D(seed)`, `ease.*`, `spring()`, `lerp`, `path.*` (comprimento, ponto/tangente no
comprimento, morph), `color.*`. Disponível para procedurais, expressões e SDK. **Proibidos no motor:**
`Math.random`, `Date`, `performance.now`, timers, rede.

---

## 3. Pilares de features

### P1 · Vetor estilo After Effects (camada `shape`)
```jsonc
{ "type": "shape", "contents": [
  { "type": "group", "name": "anel", "transform": { "x": 540, "y": 960 }, "contents": [
    { "type": "ellipse", "size": [400, 400] },
    { "type": "stroke", "color": "#2F4C34", "width": 14, "cap": "round", "dash": [30, 18], "dashOffset": { "keys": [ … ] } },
    { "type": "trim", "start": 0, "end": { "keys": [ { "t": 0, "v": 0 }, { "t": 0.8, "v": 100, "ease": "expoOut" } ] } },
    { "type": "repeater", "copies": 6, "transform": { "rotation": 60, "scale": 0.9 }, "opacityStart": 1, "opacityEnd": 0.2 }
  ] } ] }
```
- **Primitivas:** rect (raio), ellipse, polystar (estrela/polígono), path bezier livre.
- **Pintura:** fill/stroke sólido ou gradiente (linear, radial, cônico), dashes animáveis, caps/joins, even-odd.
- **Operadores (em ordem, como no AE):** Trim Paths (simultâneo/individual), Repeater, Round Corners,
  Pucker & Bloat, Twist, Zig Zag, Wiggle Paths (com seed). Depois: Offset Paths e Merge Paths (Clipper2).
- **Morph de forma:** interpolação entre paths com casamento de vértices (botão → loader → check).
- **Importar SVG como formas editáveis** (Figma/Illustrator → camadas animáveis, à la Overlord).
- **Editor:** caneta bezier, edição de vértices no canvas, painel “Conteúdo” com a pilha de operadores.

### P2 · Composição profissional
- **Máscaras** bezier por camada (add/subtract/intersect, feather, expansão, invertida).
- **Track mattes** alpha/luma (+ invertidos), referenciados por **id** (nunca por índice).
- **Precomps = componentes**, com **time remap** (loop, freeze, reverso, speed ramp).
- **Efeitos:** blur, drop shadow, glow, preencher/recolorir, gradient ramp, echo (rastros), motion tile.
  Depois, em WebGL: turbulent displace, displacement, chromatic, grain.
- **Motion blur** por camada (shutter angle/phase, N subamostras — determinístico).
- **Câmera 2.5D:** z por camada, parallax, push/pan/orbit; profundidade de campo depois.

### P3 · Animação de nível profissional
- **Graph Editor** no editor: alças bezier, gráfico de velocidade, Easy Ease, presets de curva.
- **Expressões como geradores puros** (lista fechada, validável): `wiggle`, `loop(cycle|pingpong|offset)`,
  `linkTo(camada.prop, mult, soma, atraso)`, `noise`, `spring` com retarget (soma de molas), `stagger(índice)`,
  `posterize(fps)`.
- **Animadores de texto v2** (seletores de intervalo do AE): base caractere/palavra/linha, start/end/offset,
  forma (rampa, triângulo, suave), aleatório com seed; propriedades: posição, escala, rotação, opacidade,
  **blur**, tracking, cor, **eixos de fonte variável**. Os 24 efeitos de texto conhecidos (soft-blur-in,
  mask-reveal-up, stagger-from-center…) viram presets nativos — implementação própria.
- **Grade de batidas (BPM)** como trilha: marcadores, “snap” de keyframes/cortes à batida, “adiantar N frames”.

### P4 · Desenho e animação em JavaScript puro (camada `procedural`)
O diferencial pedido: o agente **desenha com código** e o resultado é um elemento animável como qualquer outro.
```jsonc
{ "type": "procedural", "fn": "particles.burst", "seed": 42,
  "params": { "count": 80, "color": "#FBC751", "speed": 900, "gravity": 1200 } }
```
```ts
// procedurals/particles.burst.ts — registrado na biblioteca do projeto ou global
export default defineProcedural({
  params: { count: num(60), color: color('#fff'), speed: num(800), gravity: num(0) },
  draw(ctx, { t, w, h, params, rng, noise, ease }) {
    for (let i = 0; i < params.count; i++) {
      const a = rng(i) * Math.PI * 2, v = params.speed * (0.5 + rng(i + 1e3) / 2);
      const x = w / 2 + Math.cos(a) * v * t, y = h / 2 + Math.sin(a) * v * t + params.gravity * t * t / 2;
      ctx.globalAlpha = 1 - ease.out(Math.min(1, t / 1.2));
      ctx.fillStyle = params.color; ctx.beginPath(); ctx.arc(x, y, 6, 0, Math.PI * 2); ctx.fill();
    }
  },
});
```
- **Dois tipos:** `draw` (pinta no canvas) e **`generate` (devolve formas vetoriais)**. O segundo é o grande
  salto: um gráfico, um logotipo geométrico ou um padrão gerado por código vira **shape layer** — dá para aplicar
  trim, repeater, morph e keyframes por cima.
- **Sandbox:** roda na página de render com globais congelados; `rng`/`noise` com seed; sem `Math.random`, `Date`,
  timers, DOM ou rede. Função pura de `(t, params, seed)`.
- **Teste automático de determinismo** (`procedural_test`): renderiza tempos fora de ordem e duas vezes, compara
  pixels, mede custo por frame. Só entra na biblioteca se passar.
- **Biblioteca inicial (~15):** partículas (burst, campo, confete), flow field, grade/dots, starfield, ondas,
  waveform, gráficos (barras, linhas, pizza, contador), mapas/rotas, gradient mesh, noise blob, ripple, código
  digitando, ASCII/halftone.

### P5 · Componentes animados (Essential Graphics / Rive)
```jsonc
"components": { "statCounter": {
  "params": { "value": { "type": "number" }, "label": { "type": "string" }, "accent": { "type": "color", "default": "#B9CC4E" } },
  "duration": 2, "protectIn": 0.5, "protectOut": 0.4,       // esticar o tempo só mexe no miolo
  "layers": [ … "{{params.accent}}" … ] } }
// uso:
{ "type": "component", "ref": "statCounter", "params": { "value": 98, "label": "clientes felizes" }, "start": 1 }
```
- Parâmetros tipados (texto, cor, número, asset, fonte, enum), **slots** e duração responsiva.
- O agente escreve **uma linha por elemento** em vez de dezenas de keyframes → menos erro, mais consistência.
- **Biblioteca inicial (~20):** lower third, CTA com clique, selo/sticker, contador, barras, toast, toggle, loader,
  cursor de demo, moldura de celular/laptop, notificação, card de review, logo sting, legenda (5 estilos),
  marquee, ticker, before/after, comparação, timeline, preço.
- Editor: painel **Componentes** com formulário de parâmetros; “Transformar seleção em componente”.

### P6 · Biblioteca de motion (catálogo navegável)
Catálogo próprio, construído com os princípios do prompt-motion, as receitas do HyperFrames e os presets do
Motion Tools. **Cada item é uma função que gera camadas/keyframes editáveis** — nunca um vídeo pronto.
- **Taxonomia:** Entradas · Saídas · Ênfase e loops · Texto cinético · Transições (wipe, iris, flood/contract,
  push, whip, zoom-through, blinds, clock, stripes, match-cut, morph de forma) · Câmera (push-in, Ken Burns,
  whip pan, orbit) · UI/produto (cursor ator, estados de UI que se transformam, toast, toggle) · Dados ·
  Logo reveals · Fundos e ambiente · **Cenas inteiras** (hook, produto, features em grade, prova social, CTA,
  assinatura).
- **Meta ~120 itens**, cada um com nome PT, descrição, parâmetros com faixas seguras, energia (calma → intensa)
  e **prévia gerada pelo próprio motor** (GIF/WebP curto).
- **Editor:** painel com busca, prévias ao passar o mouse, arrastar para camada/timeline.
- **Agentes:** `motion_catalog_search`, `motion_apply`; SDK `catalog.apply(id, params)`.

### P7 · Edição de vídeo e áudio (reels, edição)
- **Camada de vídeo** (frame exato via ffmpeg, cache): trim, velocidade, **speed ramp** (time remap), freeze.
- **Áudio:** trilha, SFX presos a eventos (alinhando o **pico** do som ao evento), voz; volume com keyframes,
  fades, **ducking**; mix no export; normalização −14 LUFS.
- **Detecção de batidas** → marcadores e snap automático.
- **Legendas** palavra a palavra (transcrição local) com estilos de componente.
- **Cor:** LUT `.cube`, correção básica. Depois: reenquadramento automático 16:9 → 9:16.
- **Saídas:** MP4, **alpha** (ProRes 4444/WebM), GIF, sequência PNG, 60 fps, 4K.

### P8 · Feito para agentes
- **Kit de marca:** cores, fontes, logo, produto, tom e listas de “proibido” reutilizáveis (`brand_kit_*`).
- **Storyboard + mapa de batidas** como etapa formal: o agente mostra a grade e 4 stills-chave antes do render
  (o padrão dos melhores prompts do prompt-motion).
- **Motion lint** (regras configuráveis por marca): easing linear em movimento, overshoot > 2%, início
  simultâneo de muitos elementos, hold > 1 s fora do final, falta de hold final, texto fora do quadro ou nos
  cantos, texto sobreposto, tempo de leitura, contraste, crossfade genérico.
- **QA por pixel:** pops de 1 frame (pico de diferença 3× os vizinhos), trechos parados, saltos de cor nas
  transições, nitidez de texto. Devolve achados com tempo, camada e sugestão.
- **Notação de tempo flexível:** segundos, frames (`"f72"`) ou batidas (`"b12"`).

### P9 · Interoperabilidade e escala
- **Lottie:** importar (milhares de animações do LottieFiles e do After Effects via Bodymovin) e exportar
  (cenas viram vetor vivo em apps/sites). O modelo de forma do P1 é alinhado ao Lottie de propósito.
- **Render paralelo** por trechos (várias abas) e cache; Docker; MCP remoto por HTTP (pendente da conversa anterior).

---

## 4. Plano de ataque (fases)

| Fase | Entrega | Critério de aceite | Tamanho |
|---|---|---|---|
| **0 · Fundação** | modelo de propriedade v2 (alças bezier, hold, spatial, expressões), migração v1→v2, grafo com buffers offscreen, parenting/nulls, blend modes, biblioteca `ml` (rng/noise/path) | projetos antigos abrem e renderizam idênticos (teste de pixel); expressões determinísticas | M |
| **1 · Vetor AE** | camada `shape` (primitivas, pintura, gradientes, dashes, trim, repeater, round, pucker, twist, zigzag, wiggle), morph de path, importar SVG → formas, caneta e edição de vértices | logo construído com line-draw + repeater feito só por agente via MCP; SVG do Figma importado e animado | G |
| **2 · Composição** | máscaras, track mattes, precomp com time remap, efeitos (blur, sombra, glow, recolor, ramp, echo), motion blur | texto revelado por forma (matte), speed ramp em precomp, motion blur sem custo > 4× | G |
| **3 · Procedural + componentes** | camada `procedural` (draw/generate), sandbox, `procedural_test`, 15 procedurais; componentes com parâmetros + 20 componentes | agente cria um procedural novo que passa no teste; vídeo de 15 s montado só com componentes | G |
| **4 · Biblioteca + texto v2 + lint** | catálogo ~120 itens com prévias, painel no editor, `motion_catalog_*`; animadores de texto v2 (blur, fonte variável, seletores); motion lint + QA por pixel; grade de batidas | “showreel test” abaixo passa no lint sem intervenção humana | G |
| **5 · Edição e áudio** | vídeo, áudio, ducking, batidas, legendas, LUT, saídas alpha/GIF | reel de 30 s com música, cortes na batida e legendas, exportado com áudio | G |
| **6 · Interop e escala** | Lottie import/export, render paralelo, Docker, MCP HTTP | animação do LottieFiles importada e editável; render 2× mais rápido | M |

Ordem: 0 → 1 → 2 → 3 → 4, com 5 podendo começar em paralelo depois da fase 0 (independe de vetor).
Cada fase entra junto em **schema + render + editor + SDK + MCP/CLI + guia + testes** (regra do `AGENTS.md`).

---

## 5. Como vamos provar que superamos

**Teste do showreel e de lançamento** (repetido no fim de cada fase):
1. O prompt viral do prompt-motion (“showreel de motion designer de 15 s — go all out”) + 3 briefings de lançamento
   (SaaS, produto físico — Miss Coco —, app).
2. O mesmo agente (Claude Code) faz cada um em **Motionlabs, Remotion e HyperFrames**.
3. Medimos: sucesso de primeira, nº de erros até renderizar, tempo de render, nota do motion lint, nota humana
   cega (você + 2 pessoas) e quanto tempo um humano leva para ajustar 3 coisas no resultado.

Meta: ganhar em sucesso de primeira, tempo de ajuste humano e nota cega a partir da fase 4.

---

## 6. Riscos e decisões

- **Schema grande demais para o agente** → receitas, componentes e procedurais expandem em dados; o guia ensina
  primeiro os atalhos, os detalhes ficam no schema.
- **Desempenho** (buffers, motion blur, efeitos) → cache de camadas estáticas, efeitos opt-in, render paralelo,
  WebGL só onde precisar.
- **Segurança do sandbox** → procedural roda isolado na página de render; código de agente passa por teste antes
  de entrar na biblioteca.
- **Direitos** → o catálogo é nosso: usamos princípios e vocabulário, não copiamos prompts nem código de terceiros.
- **Fidelidade Lottie** → importar o subconjunto que mapeia limpo; o resto vira camada Lottie opaca.

**Decidido com o Mau (06/10/2026):** (1) ordem 0 → 1 → 2 → 3 → 4 (áudio/vídeo depois); (2) biblioteca de motion e
componentes são **fechados** (diferencial comercial); (3) até o teste comparativo, tudo em **9:16** — depois o formato
segue o pedido de cada usuário.

## 7. Registro de execução

- **Fase 0 — decisão de arquitetura:** em vez de migrar para `{keys}|{expr}` inline (risco de quebrar projetos), o modelo
  cresceu de forma **aditiva**: `keyframes` e `expressions` são mapas por **caminho de propriedade** (`"x"`,
  `"props.width"`, e na fase 1 `"contents.<nome>.trim.end"`); valores estáticos ficam no lugar. Nenhuma migração é
  necessária; a regressão de pixels (`scripts/regress.ts`) garante que vídeos antigos renderizam idênticos.
- **Fase 0 — entregue (núcleo + editor):** easing `hold`; expressões `wiggle`/`oscillate`/`loop`/`link`/`posterize`;
  trajetória bezier com velocidade constante e auto-orient; parenting + camada `null`; blend modes; âncora e qualquer
  número/cor de `props` animáveis; biblioteca `ml` (rand/noise/fbm/wave); editor com alças de trajetória, pai/mistura,
  painel de expressões e linhas ƒ na timeline. Regressão 156/156 idêntica.
- **Time:** dev2 (SDK/validação/MCP/guia/testes da fase 0) e dev3 (núcleo vetorial da fase 1 em `src/vector/`).
- **Fase 0 — superfícies de agente (dev2):** SDK com parent/blend/expressions/motionPath/null; validação de referências
  (caminhos, pais, links, ciclos) com caminho exato; presets no MCP; guia; 36 testes.
- **Fase 1 — entregue:** núcleo vetorial puro `src/vector` (dev3: paths bezier, arc-length, trim exato, repeater AE,
  round/pucker/twist/zigzag/wiggle, morph por frações de arco, parser SVG com gradientes); camada `vector` no schema,
  renderer (`src/render/vector.ts`) e editor (painel Conteúdo, caneta P, edição de vértices/alças, converter em
  caminho) por mim; SDK `v.*` com helpers `lineDraw/ring/check/arrow/burst` e `vectorLayerFromSvg` (dev3) — a logo da
  Miss Coco do Figma importada e desenhando-se sozinha. Regressão de pixels segue idêntica.
- **Em andamento:** verificador de motion `project_lint` + ferramenta MCP/CLI de SVG (dev2), importação Lottie (dev3),
  fase 2 — composição: efeitos, máscaras, mattes, precomps, motion blur (eu).
- **Verificador de motion — entregue (dev2):** `lintProject`/`lintPixels`, CLI `motionlabs lint`, MCP `project_lint`,
  calibrado nos projetos reais (misscoco-v2: 19 avisos, misscoco-lancamento: 4, foundation-demo: 0).
- **Fase 2 — entregue (renderer + editor):** compositor offscreen (`src/render/compositor.ts`): efeitos
  blur/dropShadow/glow/colorAdjust/tint/echo com campos animáveis (`effects.<nome>.<campo>`), máscaras rect/elipse/path
  com add/subtract/intersect, inversão e feather, track matte alpha/luma (+ invertidos), motion blur por subamostras
  (obturador e amostras nas configurações), precomps (`project.comps` + camada `comp` com time remap, speed e loop).
  Editor: painéis Efeitos/Máscaras/Matte/Composição e "precompor seleção". SDK `fx.*`/`mask.*`/`comp()` e validação
  (dev2). Demo `projects/comp-demo.motion`. Regressão 156/156 idêntica; vitest 184; e2e verde.
- **Em andamento:** Fase 3 — camada procedural + componentes (eu); catálogo de motion (dev2); Lottie → composição
  (dev3); caça a bugs das fases 0–2 (QA).
- **Fase 3 — entregue:** camada `procedural` (código puro de (t, params, seed) em sandbox de determinismo, com
  orçamento de tempo injetado nos loops do código de agente e ctx protegido), `project.procedurals`, 22 procedurais na
  biblioteca (dev3), `checkDeterminism`, superfícies MCP/CLI/validação/guia (dev2), SDK `layer.procedural`/
  `defineProcedural` (dev3); camada `component` (templates "{{params.x}}" ou código, protectIn/Out, slots de imagem),
  `project.components`, 20 componentes (dev3), superfícies MCP/CLI/validação/guia (dev2), painéis no editor.
- **Fase 4 (parte) — entregue:** texto v2 (desfoque, espaçamento/tracking e cor por unidade + seletor de faixa estilo
  AE com início/fim/deslocamento animáveis e 6 formas), catálogo de motion com 47 receitas (dev2, indo para ~120).
- **Robustez (QA, 4 lotes):** cor validada em todo campo, tangentes do path validadas, cada camada isolada no render
  (erro não derruba o quadro), error boundary por painel no editor, precompor seguro, repetidor ≤ 1000, generate ≤ 20k,
  preview com o mesmo raster do export.
- **Em andamento:** áudio + grade de batidas (dev3), catálogo → ~120 com prévias (dev2), correções QA lotes 3–4.
- **Fase 4/5 — entregue:** áudio (asset de áudio, trilha `project.audio`, análise BPM/envelope via ffmpeg, mux no
  export) e grade de batidas com ímã na timeline (dev3); câmera 2D com paralaxe e desfoque de movimento, `scatter`
  por unidade no texto, abrir composição, criar componente da seleção, multi-seleção/copiar/colar keyframes (eu).
- **Fase 6 (parte) — entregue:** MCP por HTTP com token e pasta confinada, Dockerfile. Em andamento: render paralelo
  (dev3). Pendente: exportar Lottie.
- **Teste comparativo:** dry run 1 (showreel) feito: 12 min até o 1º render, 7/10, sem ler código; atritos corrigidos
  (SDK.md gerado do código, opções estritas, guia, lint, câmera). Dry run 2 (SaaS) em andamento.
- **Entregue:** catálogo com 129 receitas e prévias WebP (dev2); texto em caminho; render paralelo bit-idêntico
  (dev3); MCP por HTTP + Docker; correção de determinismo (buffers CPU) com regressão ampliada para 13 projetos;
  confinamento de caminhos de asset (segurança).
- **Em andamento:** vídeo como camada (dev2), export Lottie (dev3, depois dos itens de áudio do QA), ajustes de
  efeitos sob escala/câmera (eu). Teste comparativo: aguardando OK do Mau para instalar Remotion/HyperFrames.
- **06/10 noite — teste comparativo concluído** (4 ondas, avaliação às cegas: Motionlabs 7,1 → 7,5 → 7,5 → **8,0, 1º
  na onda 4**; sempre ~2× mais rápido, menos código e o único editável; ver `docs/TESTE-COMPARATIVO.md`).
  **Determinismo:** canvas na GPU dentro de `texture.grain` corrigido (CPU + guarda + `--disable-accelerated-2d-canvas`);
  regress 16 projetos / 466 frames.
- **Fase 5 — entregue o que faltava (exceto transcrição):** gradação de cor (`settings.grade` com exposição/contraste/
  saturação/temperatura + LUT 3D `.cube` como asset `lut`; efeito `lut` por camada; `src/model/lut.ts`; demo
  `projects/lut-demo.motion` no regress) (eu); áudio P7: ducking por `role`, volume com keyframes, loudness −14 LUFS
  em 2 passadas, `alignPeak` (dev2). Também: `fit` no texto com métricas reais das fontes, lint de texto que estoura
  (P2-28), `review --off` (dev2); `phone-hand` (mão segurando celular), countdown modo relógio, chart.bars `labelSize`,
  templates horizontais refeitos (dev3).
- **Pendente que precisa de OK do Mau:** fonte variável (pacotes `@fontsource-variable/*`), legendas por transcrição
  local (whisper), estilos prontos + crítico automático (`docs/_rascunho-estilos.md`, `docs/_rascunho-critico.md`).
- **07/10 madrugada:** qualidade guiada pela avaliação às cegas — receitas `zoom-through-screen` e `testimonial-rich`,
  "escala Reels" nas receitas de componente (texto principal ≥ 58 px em 9:16), lint `pacing` ponderado por área,
  motion blur em Float32, vazamento de 1 px do texto com clip corrigido, gradação de cor no editor.
