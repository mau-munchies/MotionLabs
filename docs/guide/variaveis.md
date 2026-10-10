# Motionlabs — Variáveis (um vídeo vira modelo)

> Referência do guia para agentes. O núcleo (`docs/AGENT_GUIDE.md`, `motionlabs guide`, MCP `motion_guide`) traz o
> fluxo obrigatório e as regras de qualidade — leia-o antes. Leia esta referência quando o mesmo vídeo precisar sair em várias versões
> (produto, preço, idioma, cor de marca) ou quando um humano for trocar textos/cores/imagens sem mexer na animação.
> Abrir: `motionlabs guide variaveis` · MCP `motion_guide { "ref": "variaveis" }` · `docs/guide/variaveis.md`.

## O que é

`project.variables` é um mapa **nome → valor**. Onde o vídeo precisa do valor, escreva `{{var.nome}}`; antes de desenhar
(preview, stills, MP4) o motor troca a referência pelo valor. Sem variáveis o projeto é idêntico ao de sempre.

```jsonc
"variables": {
  "produto": { "type": "text",   "value": "Café especial", "label": "Produto" },
  "preco":   { "type": "text",   "value": "R$ 49,90" },
  "cor":     { "type": "color",  "value": "#C28A0A" },
  "foto":    { "type": "image",  "value": "as1abc" },          // id de um asset do projeto
  "sabores": { "type": "number", "value": 3 }
}
```

| tipo | valor | onde pode aparecer |
|---|---|---|
| `text` | qualquer texto | conteúdo de camada de texto, markup/css de camada `html`, qualquer prop em string |
| `color` | cor CSS | qualquer prop de cor (`"color": "{{var.cor}}"`), inclusive no css do html |
| `image` | id de asset | `props.assetId` (`"{{var.foto}}"`); a imagem tem de estar em `project.assets` |
| `number` | número | **dentro de textos** (`"{{var.sabores}} sabores"`) — props numéricas continuam números: uma prop numérica **não** aceita `{{var.x}}` |

Sintaxe: uma string que é **só** `{{var.nome}}` vira o valor (cor, id de asset, fonte); com texto em volta o valor é
**interpolado** (`"{{var.produto}} por {{var.preco}}"`). Em `html` o valor é escapado (`<`, `>`, `&`) — um texto não quebra o
markup. Nomes: letras, números e `_`, sem começar por número. Referência a variável que não existe fica como escrita e o
lint avisa (`variable-unknown`); variável que ninguém usa é `variable-unused` (info).

## Escrever

- **SDK**: `project({ variables: [variable('preco', { type: 'text', value: 'R$ 49,90', label: 'Preço' })], … })` e
  `vref('preco')` (= `"{{var.preco}}"`) nas camadas: `layer.text(vref('preco'), {…})`, `layer.rect({ color: vref('cor') })`.
  `variable(...).ref` é a mesma string. (`v` do SDK já é o construtor de vetores — por isso `vref`.)
- **JSON/MCP**: `project_write` com `variables` e as referências. `project_variables { dir, action: 'list' }` mostra valores e usos;
  `{ action: 'set', values: { preco: 'R$ 59' } }` troca o valor atual (grava; é um ponto de restauração).
- **Studio**: menu do projeto → **Variáveis** (criar, editar o valor — o preview muda na hora —, tipo, rótulo, apagar). No texto de uma
  camada, **Transformar em variável** cria a variável com o texto atual e põe `{{var.nome}}` no lugar.
- **TypeScript (`motionlabs/node`)**: `resolveVariables(project, overrides?)` (puro), `applyVariables(project, values, { keep? })`
  (projeto resolvido; com `keep: true` só troca os valores declarados), `makeVariants(pasta, linhas, { outDir, force })`, `parseCsv`, `readVariantTable`.

## Em lote: uma pasta por linha

Tabela **CSV** (cabeçalho = nomes das variáveis; `,` ou `;`; aspas para vírgulas e quebras de linha; UTF-8 com acentos) ou **JSON**
(`[{ "nome": "pt", "produto": "Café" }, …]`). Coluna opcional `nome` dá o nome da pasta; célula vazia = valor padrão do modelo.

```csv
nome,produto,preco,chamada,cor
pt,Café especial,"R$ 49,90",Compre agora,#C28A0A
en,Specialty coffee,"$ 9.90",Buy now,#0A8266
es,Café de especialidad con notas de chocolate,"€ 8,90",Compra ahora,#3A5FA8
```

```
motionlabs variants lancamento.motion tabela.csv --out variantes [--render] [--force]
project_variants { dir, rows: [{ nome: "pt", produto: "Café", preco: "R$ 49,90" }, …], outDir?, render? }
```

Grava `<out>/<nome>.motion` (padrão: `<projeto>-variantes` ao lado), com os **assets copiados** — cada variação se sustenta sozinha e continua
sendo um modelo (as variáveis ficam declaradas, com os valores da linha). O original não é tocado. Com `--render` / `render: true`
sai um MP4 por linha em `<pasta>/exports/`. O relatório traz o **lint por linha** (avisos e erros): é ali que um idioma que estoura a caixa aparece.
Uma linha ruim (número que não é número, variável desconhecida) falha sozinha, sem derrubar as outras.

## Cuidados

- **Texto longo**: o inglês cabe, o alemão e o espanhol raramente. Monte o modelo com folga (`fit: { width, minSize }` no texto, caixa maior)
  e leia o lint de cada linha: `text-out-of-frame`, `tiny-text` (o `fit` encolheu demais) e `reading-time` apontam o idioma problemático.
  Depois confira **os stills** de cada variação — o lint estima larguras para fontes que não são incluídas.
- **Fontes com acento**: use uma fonte que tenha os glifos do idioma (á ã ç ñ ü, travessão, símbolos de moeda). As fontes incluídas
  (Inter etc.) cobrem o latim; para outros alfabetos importe a fonte e use `fontFamily` (pode ser uma variável).
- **Contraste e cor**: uma variável de cor muda o fundo — o lint de contraste roda no valor de cada linha.
- **Números nas props** (tamanho, posição) não são variáveis; se o layout depende do tamanho do texto, deixe o `fit` cuidar disso.
- A variável vale em todo o projeto (cenas, `comps`, parâmetros de componentes em string). Componentes do projeto continuam com `{{params.x}}`;
  numa instância, `"params": { "titulo": "{{var.produto}}" }` liga os dois.
