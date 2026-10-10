# Motionlabs — Camada HTML

> Referência do guia para agentes. O núcleo (`docs/AGENT_GUIDE.md`, `motionlabs guide`, MCP `motion_guide`) traz o
> fluxo obrigatório, as regras de qualidade e o formato essencial — leia-o antes. Leia esta referência quando for desenhar uma tela/interface em HTML+CSS (`layer.html`) — painéis de app, telas de produto, tipografia de interface.
> Abrir: `motionlabs guide html` · MCP `motion_guide { "ref": "html" }` · `docs/guide/html.md`.

## Camada HTML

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
- **Emoji e símbolos fora da fonte** (⚡, ✓, ★ coloridos…) são desenhados pela fonte de emoji **do sistema**: o mesmo
  projeto renderizado em outra máquina (Linux, Docker, outro Windows) pode sair com outro desenho, outra largura ou um
  quadrado vazio. Para algo que precisa sair igual em qualquer lugar, use um **ícone pronto** — `{{icon:nome}}` no
  markup vira um `<svg>` de 1em na cor do texto (`{{icon:check}}`, `{{icon:bolt:solid}}`; lista na referência `vetor`) —,
  um `<svg>` inline, `{{asset:<id>}}` de um SVG importado ou um glifo de uma fonte embutida/importada — nunca emoji.
- **Tela de app em 3D com câmera** (HTML num grupo 3D + câmera 3D com órbita leve): exemplo completo na referência
  `camera-3d`, seção *Exemplo: tela de app em 3D com câmera*.
