# Motionlabs — Direção: storylines, SPEC numérica e GAPS

> Referência do guia para agentes. O núcleo (`docs/AGENT_GUIDE.md`, `motionlabs guide`, MCP `motion_guide`) traz o
> fluxo obrigatório, as regras de qualidade e o formato essencial — leia-o antes. Leia esta referência quando for começar um vídeo novo (escolher a história, fixar números e ritmo antes de montar) ou entregar um (dizer o que ficou de fora).
> Abrir: `motionlabs guide direcao` · MCP `motion_guide { "ref": "direcao" }` · `docs/guide/direcao.md`.

Os avaliadores às cegas puniram **decisões de direção** (ideia genérica, adjetivo que cada um entendeu de um jeito,
trecho parado) bem mais do que defeitos técnicos. Três arquivos na pasta do projeto (`videos/<slug>.motion/`) amarram isso;
nenhum entra no `project.json` nem no render. Ordem: `STORYLINES.md` → `CONCEITO.md` → `SPEC.md` (diretor) → montagem →
`GAPS.md` (montador). `motionlabs direction <pasta>` confere os três.

## STORYLINES.md — 3 histórias, uma ousada

Esboce **5 ou mais** linhas de história e descarte as que o produto não sustenta; ficam **3**. Cada uma tem **mundo**
(onde o produto vive), **dispositivo** (o truque visual ou narrativo) e **forma** (como aparece na tela). A **recomendada
vem primeiro** (a que pararia o scroll); **uma é a ousada** (a que você não escolheria primeiro, marcada `Ousada:` no
título). O arquivo termina em `Escolhida: N — motivo`.

```
# Storylines
## 1. Troco que volta (recomendada)
Mundo: o caixa da padaria às 7 h · Dispositivo: o troco que sumia volta como moedas que viram o saldo do app · Forma: plano fixo no balcão, câmera empurra para o celular
## 2. A conta que se desfaz
Mundo: a mesa do restaurante depois do jantar · Dispositivo: a comanda rasga e cada pedaço é um pagamento · Forma: tipografia sobre fundo liso, cortes na batida
## 3. Ousada: o app como previsão do tempo
Mundo: um telejornal de bairro · Dispositivo: o saldo é a temperatura do dia · Forma: apresentadora ilustrada, mapa que vira o gráfico
Descartadas: depoimento em tela dividida (o produto não tem rosto); linha do tempo de funcionalidades (lista, não história)
Escolhida: 1 — o dispositivo cabe nos 2 s do gancho e a prova é o próprio saldo
```

Quem escolhe: com o Studio aberto no projeto, o diretor pergunta por `ask_user` com as 3 opções e a recomendada marcada;
sem Studio, segue com a recomendada e o orquestrador mostra as 3 à pessoa. Escolhida outra, só `CONCEITO.md` e `SPEC.md`
se refazem. Checagem: exatamente 3 títulos `## `, um com "Ousada" e a linha `Escolhida:`.

## SPEC.md — o contrato com números

O `CONCEITO.md` diz **o que** o vídeo é; o `SPEC.md` diz **quanto**. Três seções:

```
# SPEC
## Números
- título do gancho: 0,4 s, out-expo, 96 px, #FFFFFF sobre #1B1B1F
- celular na cena do produto: 60 % da largura do quadro, entra em 0,6 s, inOutCubic
## Ritmo
| trecho (s) | o que muda |
|---|---|
| 0–1,5 | pergunta entra por palavra |
| 1,5–3 | resposta troca a pergunta; câmera empurra 4 % |
| 3–4,5 | celular sobe; saldo conta de 0 a R$ 1.240 |
## BANNED
- gancho parado depois de 0,5 s
- celular abaixo de 55 % da largura
- cobertura de transição nascendo sobre texto que fica
```

### Adjetivo → número

Toda linha de `## Números` e `## Ritmo` que traz um adjetivo da lista abaixo precisa de um número ao lado (o
`motionlabs direction` acusa a linha). Valores de partida; o diretor ajusta ao vídeo, **mas escreve o número**:

| em vez de… | escreva… |
|---|---|
| rápido | 0,3–0,5 s, `out-expo` |
| suave | 0,6–0,9 s, `inOutCubic` |
| lento | 1,0–1,6 s, `inOutCubic` (câmera: 3–6 s, deriva ≤ 6 % do quadro) |
| grande | ≥ 45 % da largura no 9:16 (celular/produto: 55–70 %); título ≥ 8 % da altura do quadro |
| pequeno | ≤ 20 % da largura; texto de apoio ≥ 3 % da altura (abaixo disso não se lê no celular) |
| sutil / leve / delicado | deslocamento ≤ 2 % do quadro, escala ≤ 4 %, 0,6–1,0 s |
| forte / marcante / impactante | escala 100 → 112 % em 0,25 s com `out-expo`, ou corte seco na batida; cor com contraste ≥ 4,5:1 |
| vibrante / premium / elegante | hex exato da paleta (2 cores + 1 acento + neutros) e a fonte pelo nome |
| moderno / clean / limpo / minimalista | ≤ 3 elementos por quadro, margem ≥ 6 % do quadro, 1 fonte de título + 1 de apoio |
| dinâmico / energético / fluido | uma mudança a cada 1–2 s (tabela `## Ritmo`); entradas defasadas em 0,05–0,1 s |

Nomes de easing do SPEC e o que são no motor: `out-expo` = `cubicBezier(0.16, 1, 0.3, 1)`; `inOutCubic` =
`cubicBezier(0.65, 0, 0.35, 1)`; `ease` genérico = `easeOut` (entrada) ou
`easeInOut` (movimento de ida e volta). O montador converte; o SPEC só precisa do nome que ele reconhece.

### Ritmo: algo muda a cada 1–2 s

A tabela `## Ritmo` cobre o vídeo **inteiro**, de 0 s até o fim, em trechos de **no máximo 2 s**; cada linha diz **o que
muda** (entrada, troca de palavra, contador que anda, câmera, corte), nunca "continua". Conferências:

- **no projeto**: o lint `pacing` (`src/node/lint.ts`) avisa quando ≥ 1,2 s da tela ficam parados — o movimento é pesado
  pela área; ícone pequeno e fim de contador não seguram o quadro (referência `lint`);
- **no vídeo**: a regra `dead-zone` (zona morta, severidade info) do lint (`project_lint`, mapa de animação) marca vãos sem evento
  novo; nos quadros, olhe cada trecho da tabela no tempo dela;
- **no SPEC**: `motionlabs direction` acusa trecho > 2 s e tabela que termina antes do fim do vídeo (±0,5 s).

### BANNED: a lista viva

`## BANNED` é o que este vídeo **não pode ter**, uma linha `- ` por item, com **3 ou mais** itens. O diretor começa
com os da tabela "O que derrubou a nota" (núcleo do guia) que valem para este vídeo. Depois a lista **cresce**:

1. o crítico grava em `CRITICA.md` a seção `## Para a BANNED` (o que puniu na rodada, uma linha cada, com o tempo);
2. o montador, no começo da rodada seguinte, **copia** essas linhas para a `## BANNED` do `SPEC.md` (o crítico não edita o SPEC);
3. antes de entregar, o montador **confere a BANNED item por item nos quadros**.

## GAPS.md — a entrega honesta

Na entrega o montador grava o que **faltou ou ficou aquém** do CONCEITO e do SPEC, sem enfeite:

```
# GAPS
| o que faltou | onde (cena/tempo) | por quê (motor, guia, ativo, tempo) | o que fiz no lugar |
|---|---|---|---|
| sombra projetada do celular | cena 2, 4,0–6,5 s | motor: camada `html` não projeta sombra | rect escuro a 25 % de opacidade, deslocado 12 px |
## Stand-ins
- fonte de apoio: Inter no lugar da fonte do briefing (arquivo não veio)
## Não conferido
- áudio: sem ffmpeg para ouvir o mix; só o plano de trilha foi conferido
```

Se **nada** faltou, o arquivo diz isso **e o que foi conferido** ("Nada faltou. BANNED conferida nos quadros de 0, 2, 4,5, 8
e 14 s; ritmo a cada 1,5 s"). Arquivo vazio, ou só com títulos, é recusado; "tudo certo" sem dizer o que se olhou é o
mesmo que vazio. O "por quê" nomeia a causa (motor, guia, ativo, tempo): é isso que vira correção no motor depois.

## `motionlabs direction <pasta> [--delivery]`

Confere `STORYLINES.md` e `SPEC.md` (e, com `--delivery`, `GAPS.md`) e imprime uma linha por ponto
(`- SPEC.md:6 adjetivo sem número: grande → troque o adjetivo por um número…`) ou `Direção em dia.`; código de saída 1 se houver
pontos; `--json` dá `{ issues }`. O `project_review`/`motionlabs review` acrescenta uma linha `Direção:` ao fim quando a
pasta tem `STORYLINES.md` ou `SPEC.md` (no plugin, é por ela que se confere). Regras: `storylines-missing|count|bold|choice`,
`spec-missing|section|vague|rhythm|banned`, `gaps-missing|empty`.
