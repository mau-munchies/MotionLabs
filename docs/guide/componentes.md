# Motionlabs — Componentes (elementos animados reutilizáveis)

> Referência do guia para agentes. O núcleo (`docs/AGENT_GUIDE.md`, `motionlabs guide`, MCP `motion_guide`) traz o
> fluxo obrigatório, as regras de qualidade e o formato essencial — leia-o antes. Leia esta referência quando for usar componentes prontos (botão, celular, cards, contagem, legendas…) ou criar os seus.
> Abrir: `motionlabs guide componentes` · MCP `motion_guide { "ref": "componentes" }` · `docs/guide/componentes.md`.

## Componentes (elementos animados reutilizáveis)

Um componente é uma mini composição parametrizada — crédito (lower third), contador, selo, card — que você usa como
uma camada só e reconfigura por `params`. Mudou o texto ou a cor? Troque o parâmetro, a animação continua certa.

```jsonc
{ "id": "ly9", "type": "component", "x": 540, "y": 1500, "start": 1, "duration": 4.8, /* …campos comuns */
  "props": { "ref": "lower-third", "params": { "name": "Mau Lima", "role": "Motionlabs" }, "width": 900, "height": 220 } }
```

- **Prontos**: `component_list` (CLI `motionlabs component list`) — nome, tamanho, duração, trechos protegidos e parâmetros.
- **Esticar**: a `duration` da camada pode ser maior ou menor que a do componente; só o **meio** estica. Os primeiros
  `protectIn` e os últimos `protectOut` segundos (entrada e saída) mantêm o tempo.
- `params` errados são recusados com o caminho (`…props.params.accent: esperado cor hex`). Parâmetros `asset` recebem o id
  de uma imagem importada (`""` = nenhuma). Números e cores animam por caminho: `keyframes["props.params.percent"]`.

**Celular com a tela do seu app** (`phone-frame`, `phone-hand`): a tela recebe uma **composição do projeto** pelo
parâmetro `screenComp` (liste a comp em `project.comps`; por exemplo uma camada `html` com a UI do app) ou um print
pelo `screen`.
`phone-frame` ocupa o quadro 9:16 inteiro (1080×1920) com o aparelho centrado em 600×1240; a **tela mede 564×1204** —
é o tamanho da comp do `screenComp`. Para um celular menor ou deslocado mude `scale`/`x`/`y` da instância (`scale: 0.8`
→ tela ~451×963 na tela final), não width/height. "Zoom para dentro da tela": anime o `scale` da instância até ~1.9.
`phone-hand` é o mesmo aparelho (mesma tela e `screenComp`) segurado por uma mão: `side` `right`/`left`. A mão é chapada, só
com cores dos parâmetros — `skin` (qualquer cor, combine com a paleta da peça), `skinShade` (sombra; vazio = `skin` escurecida),
`sleeve` e `cuff` (punho; vazio = `sleeve` escurecida). `thumb` 0–1 deita ou recolhe o polegar.
Sem `screen` nem `screenComp` os dois mostram um **app padrão que enche a tela** (barra de status, cabeçalho, card com o número
e gráfico, lista de 4 linhas) nas cores `screenColor` (fundo), `appAccent` (destaque), com `appTitle` e `appValue` (o número).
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

**Definir o seu** (fica em `project.components`): um template de camadas com `"{{params.nome}}"`. Uma string que é
**só** o placeholder recebe o valor com o tipo (número, cor, booleano); dentro de um texto maior, é interpolada.

```jsonc
{ "name": "selo", "width": 300, "height": 300, "duration": 2, "protectIn": 0.6, "protectOut": 0,
  "params": { "label": { "type": "string", "default": "NOVO" }, "color": { "type": "color", "default": "#FF7A45" } },
  "layers": [
    { "type": "shape", "name": "disco", "x": 150, "y": 150,
      "props": { "shape": "ellipse", "width": 260, "height": 260, "color": "{{params.color}}", "cornerRadius": 0, "strokeColor": "#ffffff", "strokeWidth": 6 },
      "keyframes": { "scale": [ { "id": "k1", "time": 0, "value": 0, "easing": { "type": "spring", "stiffness": 170, "damping": 23, "mass": 1 } },
                                { "id": "k2", "time": 0.6, "value": 1, "easing": { "type": "linear" } } ] } },
    { "type": "text", "name": "texto", "x": 150, "y": 150,
      "props": { "content": "{{params.label}}", "fontFamily": "Inter", "fontSize": 72, "fontWeight": 800, "lineHeight": 1, "letterSpacing": 0, "align": "center", "color": "#ffffff" } } ] }
```

- Coordenadas e tempos são **da composição** (0..width × 0..height, 0..duration). Campos básicos omitidos (visible,
  scale, anchor…) recebem o padrão; `start`/`duration` omitidos = a composição inteira.
- Deixe folga no canvas para molas e sombras: o que passar de `width × height` é cortado.
- Todo placeholder precisa estar em `params`; a definição precisa expandir com os padrões — senão nada é gravado.
- Fluxo: `component_preview {def | ref, params?, duration?}` (CLI `motionlabs component preview <nome|def.json> --stills folha.png`)
  → olhe a folha → `component_add {dir, def, place?}` (CLI `motionlabs component add <pasta> def.json --place`).
- SDK: `defineComponent(nome, { width, height, duration, protectIn, protectOut, params, layers })` e
  `layer.component(ref | def, { params, width?, height?, … })`; procedurais: `defineProcedural(nome, { params, code })` e
  `layer.procedural(fn | def, { width, height, params, seed, … })`.
- **Editar a definição no editor:** painel Componente → **Editar definição** (componentes do projeto) — nome (sem
  repetir nem usar nome da biblioteca), descrição, duração, entrada/saída protegidas (a barra mostra o trecho que
  estica), tamanho, parâmetros (chave, tipo — inclusive `comp` —, padrão, rótulo, mín/máx, opções) e prévia 0/50/100%.
  **Renomear um parâmetro atualiza o modelo (`{{params.x}}`) e todas as instâncias** (valores e keyframes
  `props.params.x`); excluir uma definição em uso converte as instâncias em composições com o mesmo tempo. Um desfazer
  por confirmação. Em código: `src/components/defEdit.ts` (`renameParam`, `applyDefinitionEdit`, `deleteDefinition`).
