# Rascunho — crítico automático no `review` (antes do MP4)

> **Proposta, nada implementado.** O `review` hoje valida, roda o lint e devolve a folha de contato. A ideia é que ele
> também **estime a nota do avaliador às cegas** nos 9 critérios das ondas, aponte os 3 pontos mais fracos com uma
> correção concreta (receita/parâmetro) e mande o agente lapidar. Base: `docs/TESTE-COMPARATIVO.md` (ondas 1–3) e a
> "Direção de arte" do guia.

Os 9 critérios do avaliador: **1 gancho · 2 cena do produto/herói · 3 benefícios/features · 4 métrica/gráfico ·
5 transições · 6 CTA · 7 identidade visual · 8 acabamento · 9 aderência ao briefing.**

---

## 1. Rubrica 0–10 com âncoras observáveis

Cada critério tem três âncoras (6 = "ok, mas genérico", 8 = "profissional", 9 = "o vencedor da onda"). Os exemplos vêm
das ondas 1–3.

### 1. Gancho (0–2 s)
- **6:** frame 0 vazio ou só fundo, o título chega depois de ~0,6 s, tipografia pequena.
  - Onda 1: "tipografia pequena e pouco cinética (só Inter), quadros quase vazios".
- **8:** o herói já está entrando no frame 0 e o título fica legível em ≤ 0,8 s, em fonte display grande (≥ 9 % da
  altura). Fundo de cena inteira na cor-assinatura.
- **9:** além disso, a palavra de impacto tem um "golpe" (pop/glitch/escala), e a transição de saída nasce de um
  elemento do gancho.
  - Onda 3: "círculo saindo do gancho".

### 2. Cena do produto/herói
- **6:** o produto aparece parado, ou cortado na borda brigando com o texto.
  - Onda 2: "garrafa cortada".
- **8:** o produto entra com mola, tem sombra/brilho, flutua e o texto divide o quadro em terços.
- **9:** o produto vira elemento recorrente — encolhe e vira moldura, ou a câmera entra nele.
  - Onda 3: "zoom para dentro da tela do celular".

### 3. Benefícios/features
- **6:** cada benefício num cartão de fundo diferente, de layout igual mas cores trocadas: "slide deck".
  - Onda 3, e a nossa própria regra antiga do guia.
- **8:** um layout fixo, com o acento mudando (cor do ícone/número), e hierarquia em 3 níveis (pílula → palavra
  grande → apoio). Indicador de progresso.
- **9:** detalhe concreto em cada um (micro-interação na UI, estrelas entrando, cartão "novo pedido · cidade"), e um
  elemento que atravessa as cenas.

### 4. Métrica/gráfico
- **6:** barras crescendo sem referência.
  - Onda 3: "4 barras sem linha de base", nota 6,5.
- **8:** "antes" tracejado, a barra do resultado na cor-assinatura e o valor contando junto.
- **9:** além disso, uma linha de tendência e um selo de fecho ("+6h livres"); o contador desacelera no fim.
  - Os vencedores da onda 3.

### 5. Transições
- **6:** só crossfade/corte seco, ou cinco transições sem relação.
- **8:** variadas da mesma família, cobrindo ≤ 0,15 s (sem quadro vazio).
- **9:** nascem de algo na cena (ícone que vira círculo, barra que vira wipe).
  - Onda 3: o Motionlabs ficou em **1º com 8,5**.

### 6. CTA
- **6:** botão pequeno; o clique sem peso, ou que **troca o texto da chamada** (onda 3: "Agenda pronta ✓", nota 7);
  quadro vazio depois.
  - Onda 3: "quadro roxo vazio em ~12,75 s".
- **8:** botão grande, cursor visível antes; o clique afunda com ripple; a chamada e a marca ficam até o fim; onde
  baixar embaixo.
- **9:** além disso, uma confirmação **ao lado** (✓, brilho, burst) e a marca com assinatura de cor no último quadro.

### 7. Identidade visual
- **6:** Inter/Space Grotesk sozinhas, paleta "genérica" (roxo/creme), nenhum detalhe de marca.
  - Onda 3: 6,5 vs 9.
- **8:** fonte display com personalidade, cor-assinatura usada com coragem e 1–2 detalhes recorrentes.
- **9:** além disso, micro-rótulos mono, marquee com o nome e grade/textura de fundo — reconhecível em qualquer quadro.
  - O vencedor da onda 3.

### 8. Acabamento
- **6:** tons fora da paleta (onda 1), sombras/formas pesadas, nada de textura, movimentos lineares.
- **8:** easings com caráter (expoOut/mola), grão sutil e consistência de raios/espessuras.
- **9:** além disso, acabamento escolhido para o tom (papel/halftone no impresso, light leaks quentes no premium,
  glitch só nos golpes no tech) e nenhum "tempo morto".

### 9. Aderência ao briefing
- **6:** falta uma exigência (duração, CTA, mensagem), ou o tom foi trocado.
  - Onda 2: "promo de varejo" para uma marca premium.
- **8:** todas as exigências cumpridas no tom pedido.
- **9:** além disso, as mensagens na ordem do briefing, com o texto exato, e nada inventado.
  - Onda 3: o Motionlabs empatou com o 1º.

---

## 2. O que medir automaticamente vs. o que o agente julga olhando

### 2a. Sinais automáticos (project.json + lint, sem render)

| sinal | fonte | critérios | penaliza quando |
|---|---|---|---|
| `empty-frame` | lint (pixels) | 1, 5, 6 | algum quadro ≥ 90% fundo; peso dobrado se for o frame 0 ou um início de cena |
| primeiro texto legível | dados: `start` + animação do 1º texto display | 1 | > 0,8 s |
| título no gancho | `text-scale` / tamanho na tela | 1, 7 | display < 9% da altura |
| `pacing`, `long-hold`, `final-hold` | lint | 2, 8 | trecho parado > 1 s (> 1,5 s = forte) |
| `simultaneous-start` | lint | 3, 8 | tudo entra junto (sem stagger/hierarquia) |
| fundos por cena | dados: cor da camada de fundo de cada cena | 3, 7 | ≥ 3 cores de fundo diferentes em cenas de benefício ("slide deck") |
| fontes distintas | dados | 7 | display ∈ {Inter, Space Grotesk}, ou > 3 famílias |
| caixa alta em fonte arredondada | dados (texto `== toUpperCase`, família Unbounded…) | 7, 9 | aplicar a regra só nos estilos marcados como arredondados/suaves |
| tamanho da paleta | dados (cores únicas, normalizadas e agrupadas em ΔE < 8) | 7, 8 | > 6 cores, ou nenhuma cor com ≥ 20% da área num quadro (sem assinatura) |
| detalhes de marca | dados | 7 | nenhum entre: texto em JetBrains Mono pequeno, `ticker`, `grid.dots`/textura, mesma forma de card em ≥ 3 cenas |
| gráfico com referência | dados (`chart.bars`/`chart.line`) | 4 | há gráfico sem `baseline`, sem `highlight` ou sem `endLabel`/`trend` |
| contador | dados (`chart.counter`/keys) | 4 | contagem ≤ 1 s, ou easing linear até o fim |
| CTA troca o texto | dados: duas camadas de texto sobrepostas no botão, a 2ª substituindo a 1ª; `cta-button.confirm` ≠ vazio | 6 | a chamada some depois do clique |
| CTA no fim | dados | 6 | a última cena não tem botão/chamada visível até o último quadro, ou há `empty-frame` depois do clique |
| transições | dados: receitas/camadas de transição, tipos distintos | 5 | 0 transições (só cortes), 1 tipo repetido ≥ 4×, ou ≥ 5 tipos sem família comum |
| cobertura da transição | lint (pixels) | 5 | quadro de cor sólida > 0,15 s |
| `contrast`, `tiny-text`, `reading-time` | lint | 7, 9 | textos ilegíveis custam aderência (a mensagem não chega) |
| `linear-motion`, `overshoot`, `heavy-effects` | lint | 8 | |
| acabamento | dados (procedurais de acabamento, efeitos) | 8 | nenhum; ou glitch fora de golpes (> 2 golpes); ou light leaks > 0,8 |
| duração/formato | settings | 9 | fora do pedido (quando o briefing é passado ao review) |

### 2b. Perguntas que o agente responde olhando a folha de contato (o `review` as imprime)

1. **Gancho:** "No quadro 0 já existe algo que não é fundo? Em 0,8 s dá para ler a frase principal sem esforço?"
2. **Herói:** "O produto está inteiro e respirando, ou cortado na borda? O texto e o produto dividem o quadro?"
3. **Benefícios:** "Se eu tapar o texto, os quadros de benefício parecem a mesma família ou slides diferentes?"
4. **Métrica:** "Um espectador entende 'antes → depois' sem ler a legenda?"
5. **Transições:** "Cada transição nasce de algo da cena anterior? Alguma deixa um quadro de cor lisa?"
6. **CTA:** "No ÚLTIMO quadro, a chamada e a marca estão legíveis? O clique tem peso?"
7. **Identidade:** "Se eu cortar um quadro qualquer, dá para reconhecer a marca (fonte, cor, detalhe)?"
8. **Acabamento:** "Algo parece 'padrão de ferramenta' (sombra genérica, linear, cor fora da paleta)?"
9. **Aderência:** "Cada exigência do briefing aparece? Na ordem? No tom pedido?"

O agente responde **sim/não + 1 frase** por pergunta. O `review` combina essas respostas com os sinais automáticos
(abaixo).

### 2c. Como sair a nota estimada

**Nota base:** cada critério começa em **8** (o nível "profissional" da rubrica).

**Sinais automáticos:** cada sinal tem um peso por critério (a tabela 2a).
- Um sinal forte tira **1,5**; um fraco tira **0,5**; o mínimo é **5**.
- Quem tem "bônus de 9" soma **+0,5** (por exemplo: gráfico com baseline + trend + endLabel; transição nascendo de um
  elemento, quando detectável pela posição de início igual ao centro de uma camada da cena anterior).

**Respostas do agente:** um "não" numa pergunta do critério tira **1** (máximo 2 por critério), e um "sim" com detalhe
concreto vale **+0,5**.

**Total:** a média simples dos 9 (como o avaliador).

---

## 3. Formato de saída do `review`

**JSON** (`review --json` / MCP `project_review`):

```jsonc
{
  "estimate": 7.4,
  "criteria": {
    "hook":        { "score": 8.0, "signals": [], "questions": ["No quadro 0 já existe algo…"] },
    "hero":        { "score": 7.5, "signals": [{ "rule": "pacing", "at": 5.3, "msg": "parado 1.4 s" }] },
    "features":    { "score": 6.5, "signals": [{ "rule": "bg-per-scene", "msg": "3 fundos diferentes nas cenas 2–4" }] },
    "metric":      { "score": 6.5, "signals": [{ "rule": "chart-no-reference", "layer": "gráfico", "msg": "sem baseline/endLabel" }] },
    "transitions": { "score": 8.5, "signals": [] },
    "cta":         { "score": 7.0, "signals": [{ "rule": "cta-replaces-call", "layer": "botão", "msg": "o texto vira \"Pronto ✓\"" }] },
    "identity":    { "score": 6.5, "signals": [{ "rule": "generic-display", "msg": "display = Space Grotesk" }, { "rule": "no-brand-detail" }] },
    "finish":      { "score": 7.5, "signals": [] },
    "brief":       { "score": 8.0, "signals": [] }
  },
  "weakest": [
    { "criterion": "identity", "fix": "troque o display por Unbounded 900 (ou um estilo pronto: tech-ousado); adicione micro-rótulos JetBrains Mono e um ticker com o nome", "recipes": ["ticker-band"], "params": { "font": "Unbounded" } },
    { "criterion": "metric", "fix": "chart.bars: baseline: <antes>, baselineLabel: \"antes\", highlight: <última>, endLabel: \"+X\"", "params": { "baseline": 14, "endLabel": "+6h livres", "trend": true } },
    { "criterion": "features", "fix": "um fundo só para as cenas de benefício; mude só o acento (ícone/número)" }
  ],
  "next": "Faça mais 1 rodada nos 2 mais fracos (identity, metric) e rode review de novo."
}
```

**Texto** (CLI): uma linha por critério com a barra e a nota, e depois os 3 mais fracos com a correção.

```
Estimativa 7,4 / 10
  gancho 8,0 · herói 7,5 · benefícios 6,5 · métrica 6,5 · transições 8,5 · CTA 7,0 · identidade 6,5 · acabamento 7,5 · aderência 8,0
Mais fracos:
  1. identidade (6,5) — display Space Grotesk, nenhum detalhe de marca → Unbounded 900 + micro-rótulos mono + ticker-band
  2. métrica (6,5) — chart.bars sem referência → baseline/baselineLabel, highlight na última, endLabel "+X", trend
  3. benefícios (6,5) — 3 fundos diferentes nas cenas 2–4 → um fundo só; varie o acento
Próximo passo: mais 1 rodada em identidade e métrica, depois review de novo.
Perguntas para responder olhando a folha: (as 9 de 2b)
```

As correções apontam para **o que já existe**: receitas do catálogo, parâmetros (`chart.bars`, `cta-button`), estilos
prontos (`_rascunho-estilos.md`) e as regras do guia.

---

## 4. Como validar que o crítico prevê o avaliador

1. **Conjunto:** os 3 vídeos do Motionlabs (ondas 1–3) **e** os 6 dos concorrentes (os mesmos briefings). São 9 vídeos
   com nota às cegas.
   - O crítico automático só lê projetos Motionlabs.
   - Para os concorrentes, rode só a parte "olhando" (2b) e compare apenas os critérios visuais, ou reimplemente-os no
     editor (caro). Comece só com os 3 nossos.
2. **Notas por critério:**
   - A onda 3 já tem notas por critério do Motionlabs (transições 8,5 · identidade 6,5 · gráfico 6,5 · CTA 7).
   - Para as ondas 1–2 temos a geral (7,1 · 7,5) e as críticas. **Peça ao avaliador as notas por critério** das
     ondas 1–2 (ou reavalie às cegas com a rubrica acima). Sem isso, a validação fica só na nota geral.
3. **Métricas de acerto:**
   - **erro médio absoluto por critério ≤ 0,7**;
   - nota geral dentro de ±0,4 da nota às cegas;
   - **os 2 critérios mais fracos apontados batem com os 2 mais fracos do avaliador em ≥ 2 de 3 vídeos**
     (é o que importa para "lapidar o certo").
4. **Calibração:**
   - ajuste os pesos dos sinais (tabela 2a) e as âncoras;
   - para não decorar 3 vídeos, deixe o vídeo da onda 4 de fora como teste.
5. **Teste de utilidade (o que vale de verdade):** na onda 4, o agente do Motionlabs roda o `review` com o crítico e
   faz as rodadas indicadas. Compare:
   - a nota às cegas da onda 4 com a 7,5 das ondas 2–3;
   - quanto subiram os critérios apontados como fracos;
   - o tempo extra de agente que isso custou.

**Riscos:**
- o crítico premiar "checklist cumprido" em vez de bom design (por isso o peso alto das perguntas olhando);
- sinais automáticos que punem escolhas intencionais (permitir silenciar com uma nota no projeto, como o lint já faz);
- o agente "otimizar para o crítico" (mitigação: o crítico não revela pesos, só os 3 mais fracos e o que fazer).
