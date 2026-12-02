# Motionlabs — Revisão medida

> Referência do guia para agentes. O núcleo (`docs/AGENT_GUIDE.md`, `motionlabs guide`, MCP `motion_guide`) traz o fluxo
> obrigatório — leia-o antes. Leia esta referência quando for **revisar com números**, não só olhando: o lint que lembra do que
> já disse, a `motion-spec.json` (o que o diretor pediu, conferido), o `video_check` do MP4 que saiu, o `layer_measure`, o quadro
> uniforme e a tira nos cortes, as checagens `pass/fail/unverified` do `review` e a lista P0/P1/P2 do crítico.
> Abrir: `motionlabs guide revisao` · MCP `motion_guide { "ref": "revisao" }` · `docs/guide/revisao.md`.
> A tabela de todas as regras do lint está em `lint`.

## O laço de revisão

`project_lint` (instantâneo) → corrigir → `project_review` (folha + lint + checagens + crítico) → olhar a folha → corrigir →
`render_video` → **ler o veredito do `video_check`** → só então entregar. Cada passo diz o que mudou desde o anterior; nada do que
não rodou fica de fora.

## Memória do lint (`group`, RESOLVED, rodada)

O `project_lint` e o `project_review` lembram da chamada anterior: o estado fica em `<projeto>/.motionlabs/lint-last.json` (o lint)
e `review-last.json` (o review) — **cada ferramenta lembra do que ela mesma viu** (o review enxerga regras que só existem com
render: `layer-error`, `html-overflow`, `uniform-frame`, `pixel-*`). Um problema é identificado por regra + camada (por id, não por
posição) + mensagem sem números, então mover a camada de lugar na lista ou mudar um valor da mensagem não o faz parecer novo.
O fim da resposta traz:

```
Desde a última checagem: 2 novos, 5 inalterados, 3 resolvidos
RESOLVED tiny-text: 3 [cena "Abertura" · "Título", cena "Preço" · "Rótulo", +1]
Esta rodada adicionou 1 aviso(s); 6 já existiam antes dela.
```

- `RESOLVED <regra>: N [alvos]` — o que sumiu da lista desde a última vez (até 6 alvos, o resto em `+N`).
- **Rodada** = o que o agente fez desde o primeiro ponto da última rodada do `project_history` (gravações seguidas do mesmo autor):
  o lint do projeto daquela época é comparado com o de agora (só erro e aviso estáticos), e a resposta diz quantos avisos a rodada
  **acrescentou** e quantos **já existiam**. Sem histórico: `Novo ou antigo: desconhecido (nenhuma rodada no histórico).`
- Mudou o conjunto de regras (`rules`/`--off`/`--only`) ou ligou `pixels`: `Regras/pixels diferentes da checagem anterior: sem
  comparação.` Primeira chamada: `Primeira checagem deste projeto: nada a comparar.`
- **`group: true`** (MCP `project_lint`/`project_review`) · `--group` (CLI) agrupa o relatório por severidade + regra, com os alvos
  numa linha e até 2 dicas por regra (as infos viram uma contagem; `all: true`/`--all` lista tudo): bem menos texto num laço de
  correção. Cada grupo diz `(N novos, M inalterados)`.
- SDK: `lintWithMemory`, `lintScope`, `formatLintDelta` (`motionlabs/node`). A memória nunca derruba o lint: se não puder gravar, a
  próxima chamada só recomeça.

## `motion-spec.json`: o que o diretor pediu, conferido

Arquivo **opcional** na pasta do projeto (fora do `project.json`: o schema do projeto não muda; pode ser escrito antes de o
projeto existir). O lint lê `<pasta>/motion-spec.json` e confere cada item; item que falha vira um `warn` da regra `motion-spec`
(`path: motion-spec.json#<id>`), e o `review` lista um `motion-spec "<id>"` por item como `pass`, `fail` ou `unverified`.
Arquivo ilegível ou inválido: um único `error` com o caminho do campo (`checks[0].appearsBy.t: falta`). Até 50 itens; tempos em
**segundos do FILME** (não da cena). Camadas por **id ou nome** (sem diferenciar maiúsculas). Cada item leva `id?`, `why?` e
**exatamente uma** destas chaves:

```json
{
  "checks": [
    { "id": "logo-cedo", "why": "o briefing pede a marca nos primeiros 1,5 s",
      "appearsBy": { "layer": "Logo", "t": 1.5 } },
    { "id": "produto-antes-do-preco", "before": { "layer": "Celular", "other": "Preço" } },
    { "id": "titulo-no-quadro", "staysInFrame": { "layer": "Título", "start": 0, "end": 4 } },
    { "id": "sempre-algo-mexendo", "keepsMoving": { "start": 0, "end": 12, "maxStill": 1 } }
  ]
}
```

| chave | passa quando | fix quando falha |
|---|---|---|
| `appearsBy { layer, t }` | a camada está **em cena** até `t` | `pouse "X" até <t − folga> (folga …): start/delay menores ou entrada mais curta` |
| `before { layer, other }` | a camada entra antes da outra (com 1 quadro de folga); `other` nunca visível também passa | a mensagem dá o instante antes do qual ela deve entrar |
| `staysInFrame { layer, start?, end? }` | a caixa não sai do quadro (até 2 px é "dentro", até 8 px "toca a borda", acima falha); padrão: a janela em que a camada está ativa | traga para dentro em `<instante>`; se ela entra ou sai de propósito, limite com `start`/`end` |
| `keepsMoving { start, end, layer?, maxStill = 1 }` | nenhum vão sem movimento maior que `maxStill` s em `[start, end]` — da camada nomeada, ou do filme inteiro como o `pacing` o pesa | ponha um movimento perto do meio do vão |

**"Em cena"** (`onScreen`) = opacidade > 0,5 **e** pelo menos 50% da caixa dentro do quadro (texto: letras já entradas) — o mesmo
critério do `hook-missing`. `unverified` quando o JSON não mostra o que se pede: camada que só existe dentro de uma composição ou de um
componente, ou o conteúdo de um procedural (o que ele desenha não está no JSON); camada que não existe é `fail`, com "você quis
dizer". Um nome repetido em várias cenas vale para todas elas. Desligue a regra com
`rules: {"motion-spec": false}`. SDK: `checkMotionSpec(project, spec)` devolve `{ id, kind, state, detail, fix?, time? }[]`;
`parseMotionSpec(json)` valida o arquivo.

## `video_check`: o MP4 que saiu (todos os quadros)

MCP `video_check { dir? | file?, start?, end? }` · CLI `motionlabs check <mp4|pasta> [--dir pasta] [--start s --end s] [--json]` ·
SDK `checkVideo(file, { dir?, start?, end? })`. O `render_video` e o `motionlabs render` já o rodam no MP4 e acrescentam ao fim da
resposta só o **veredito**, a contagem e até 3 itens `fix` (as notas ficam em número: `video_check` lista tudo); `check: false` /
`--no-check` pulam. Só com ffmpeg, sem modelo de visão; menos de 1 s por segundo de vídeo, no máximo 120 s por chamada (`start`/`end`
em vídeo longo). **Veredito: `ok` · `note` (olhe, pode ser de propósito) · `fix` (corrija e exporte de novo).**

| verificação | limiar | nível |
|---|---|---|
| `vazio` | ≥ 99,5% dos pixels a ±6 níveis de cinza da mediana | `fix` se dura ≥ 0,3 s, senão `note` |
| `congelado` | imagem sem mudar por mais de 1,5 s | `fix`; colado ao fim do vídeo: `note` de 1,5 a 3,5 s, `fix` acima |
| `nada-novo` | janela de 2,5 s em que a imagem mal sai do lugar mas ainda mexe | `note`; `fix` se o trecho junta ≥ 4 s |
| `salto` | o quadro muda mais que o dobro do ritmo ao redor (e +3 níveis), fora de um corte de cena: pop de 1 quadro | `fix` se a mudança média ≥ 8 níveis; senão `note` (salto que não volta: `note`) |
| `jitter` | 3 ou mais saltos soltos em 0,5 s | `fix` se 3+ deles ≥ 8 níveis; senão `note` |
| `flicker` | o fundo parado pisca por um quadro | `note`; `fix` se ≥ 5× o ritmo ao redor |
| `av-offset` | som e imagem não começam/terminam juntos (≥ 1 quadro) | `note` |
| `loudness` | pico real > −1 dBTP; volume integrado fora de −20…−9 LUFS, ou a > 1,5 LU do `settings.loudness` | pico: `fix`; volume: `note` |
| `cortes` | 3 ou mais cortes de cena e todos secos | `note` |

- **Zona de transição:** com o projeto conhecido (`render_video`, `render`, ou `dir`), uma janela de **±0,6 s** em volta do início de
  cada cena é transição (whip, glitch e cobertura mexem na imagem de propósito). Um evento **inteiro dentro dela** — `jitter`,
  `salto`, e `vazio` só até **1,2 s** — sai só como `note` com "(transição)". Uma tela vazia que começa no corte e segue por
  segundos é defeito e continua `fix`.
- Com o projeto conhecido, `congelado` e `nada-novo` ficam em `note` (segurar um quadro é decisão de ritmo; o lint já cobre as
  pausas). Um MP4 solto (`file` sem `dir`) mantém o rigor total e avisa que não sabe onde ficam os cortes.
- **O que não rodou é dito:** `não rodaram: cortes (sem o projeto…); loudness (…); atual (o MP4 é mais velho que o project.json: rode
  render_video)`. MP4 mais velho que o projeto rebaixa o veredito para no mínimo `note`. Sem som no arquivo: `loudness` e
  `av-offset` não contam como "não rodou" (não há o que medir).

## `layer_measure`: onde está e como aparece

MCP `layer_measure { dir, layer, at }` · CLI `motionlabs measure <pasta> <camada> --at <t> [--json]` · SDK `measureLayer(project,
{ layer, at })` + `formatMeasure`. `layer` = id ou nome; `at` = tempo do **filme** (`"f72"`, `"b12"` valem). Calculado do modelo
com a mesma geometria do render (pais, câmera, 3D), sem pixels: caixa em px no quadro, % dentro do quadro, opacidade, rotação na
tela, cor, e para texto a fonte com o tamanho **na tela** (zoom da câmera e dos pais incluídos). Use para **provar** um número
antes de afirmá-lo ("o título está a 220 px da borda", "o texto vai a 38 px na tela"). Formato e limites em `projeto` (*Medir uma
camada*).

## Quadro uniforme e tira nos cortes

- **`uniform-frame`** (só no `review`): cada miniatura da folha que saiu quase de uma cor só (≥ 99,5% dos pixels a ±6 níveis) — buraco
  ou pico de cobertura. **warn** longe de um corte e do início (±0,2 s), **info** perto deles (fundo da transição, fade-in). É P0 no
  crítico (veja abaixo).
- O `render_stills` (e `motionlabs stills`) também diz, sem ser `review`: `Quadro quase uniforme (#hex) em 3.20, 3.30 s: buraco ou
  pico de cobertura? Confira; se for buraco, traga conteúdo para esse instante.` — `uniform: { time, color }[]` no SDK.
- **`cuts: true`** (MCP `render_stills`, CLI `stills --cuts`, SDK `renderStills(dir, { cuts: true })`): em vez de uma grade, uma
  **tira em volta de cada corte de cena**, de −0,3 s a +0,5 s a cada 0,1 s. Use no `project_review` e em todo corte com cobertura:
  é onde o espectador vê o buraco.

## Checagens: `pass` / `fail` / `unverified`

O fim do `review` traz `Checagens: 6 passaram, 1 falhou, 2 não rodaram — vídeo (sem MP4: render_video), motion-spec "logo-cedo"
(camada dentro de composição)`. **"Nenhum problema" só vale para o que rodou**: uma checagem que não pôde rodar é `unverified` e
vem listada com o motivo. Ordem: `lint`; um `motion-spec "<id>"` por item; `desenho` (camada que deu erro ao desenhar); `html` (só
com camada html); `quadro uniforme`; `pixels` (só com `pixels: true`); `vídeo` (o MP4 padrão `exports/<nome>.mp4`: ausente ou mais
velho que o projeto = não rodou, senão o `video_check`; `video: false` / `--no-video` pulam). As que falharam vêm numa linha
`Falharam:` antes. O `--json` do `review` traz `checks` e `memory`.

## Prioridades do crítico: P0 / P1 / P2

O fim do `review` (bloco do crítico) lista os mesmos achados como **tarefas**, sem mudar a nota:

```
Prioridades: P0 bloqueia 1 · P1 melhora 3 · P2 polimento 2
  P0 3.20s uniform-frame: … → …
```

| nível | o que entra | o que fazer |
|---|---|---|
| **P0 bloqueia** | todo `error` do lint; `warn` de `motion-spec` e de `uniform-frame`; sinal forte do crítico | corrija antes de qualquer outra coisa — não entregue |
| **P1 melhora** | os demais `warn`; sinais fracos do crítico | corrija nesta rodada |
| **P2 polimento** | `info` de `dead-zone`, `tween-pace`, `stagger-irregular`, `offscreen-most`, `text-scale`, `crossfade-only`, `off-style` | só com tempo; outras `info` não entram |

Sem repetição (mesmo `fix` no mesmo nível sai uma vez), ordenado por nível e depois por tempo; mostra até 6 de P0, 6 de P1 e 4 de
P2, com `(+N)` no resto. O agente **crítico** (`agents/motionlabs-critico.md`) grava a `CRITICA.md` neste formato e acrescenta a
tabela **Medido vs. olhado**: uma linha por afirmação que importa, com a ferramenta e o número, o quadro e o segundo olhados e
`concordam?` (`sim` / `não` / `não medido`). Discordância vira P0 ou P1 (o número manda; o olhar diz onde procurar), e o que não
foi medido nem olhado fica registrado como `não medido`. A **passada cega** (olhar a folha sem contexto, a pedido do orquestrador)
entra na tabela como `olhado (cego)`.
