# Rascunho — estilos prontos (presets de direção de arte)

> **Proposta, nada implementado** (aguardando aprovação do Mau). Objetivo: o agente escolhe um estilo em vez de começar
> do zero — fontes, paleta, detalhes de marca, família de transições, ritmo, acabamento, CTA e gráfico já decididos.
> Base: avaliações às cegas das ondas 1–3 (`docs/TESTE-COMPARATIVO.md`) e "Direção de arte" do guia. Os vencedores
> tinham sempre: **fonte display com personalidade**, **cor-assinatura usada com coragem** (fundo de cena inteira no
> gancho ou no CTA), **2–3 detalhes de marca recorrentes** (micro-rótulos mono, marquee, grade/textura, formato de card),
> **gráfico com referência** e **CTA que confirma sem apagar a chamada**. Perderam pontos: Inter/Space Grotesk sozinhas
> ("SaaS genérico"), CAIXA ALTA em fonte arredondada, fundos alternados a cada cena ("slide deck"), quadro vazio,
> confirmação que troca o texto do botão.

Fontes disponíveis (embutidas): Inter, Anton, Bebas Neue, Archivo Black, Oswald, Space Grotesk, Playfair Display,
DM Serif Display, Unbounded, JetBrains Mono. Transições nossas (catálogo/SDK): `circle-cover`, `iris`, `bar-cover`,
`stripes-cover`, `flood-contract`, `push`, `whip`, `zoom-through`, `match-cut`, `blinds`, `clock-wipe`, `shape-morph`,
`doors`, `dip-to-black`, `whip-cut`, `cut-on-beat`, `starfield-warp`; acabamento: `texture.grain`, `light.leaks`,
`fx.glitch` (+ efeito `fx.glitch` / receita `glitch-hit`), `texture.paper`, `texture.halftone-overlay`,
`bg.gradient-noise`.

---

## 1. `tech-ousado` — Tech ousado

- **Quando:** SaaS, apps, IA, dev tools, fintech jovem, lançamento de produto digital. Tom confiante, rápido, "novo".
- **Tipografia:**
  - Display **Unbounded 900**, caixa baixa ou mista (não tudo em caixa alta), tracking −2%; números também em Unbounded.
  - Apoio **Inter 500**, tracking 0.
  - Micro-rótulos **JetBrains Mono 700 CAIXA ALTA**, tracking +8%, pequenos (≈ 0,5 em do apoio).
- **Paleta:**

  | papel | cor |
  |---|---|
  | fundo | `#0B0F1A` (noite) |
  | tinta | `#F4F6FB` |
  | **assinatura** | `#B6FF3B` (lima ácido) |
  | acento | `#7C5CFF` (violeta) |
  | neutro | `#2A3142` |

  Fundo de cena inteira na assinatura: **gancho e CTA** (com tinta `#0B0F1A`); o meio fica no fundo noite.
- **Detalhes de marca:**
  - micro-rótulos mono ("V2.0 · BETA", "RESULTADO MÉDIO");
  - faixa **marquee** com o nome do produto (componente `ticker`) cruzando 1–2 cenas;
  - **grade de fundo** sutil (`grid.dots`, opacidade 0,15);
  - cards escuros com borda de 1 px `#2A3142` e raio 28.
- **Transições:** família "círculo/pixel".
  - `circle-cover` ou `iris` nascendo de um elemento (ícone, ponto do cursor);
  - `zoom-through` para dentro da UI;
  - golpes `glitch-hit` só na palavra de impacto (no máximo 2 no vídeo).
- **Ritmo:**
  - entrada 0,35–0,45 s `expoOut`;
  - letras `textAnim.rise` stagger 0,03;
  - saída 0,25 s `expoIn`;
  - cenas de 1,5–2,5 s.
- **Acabamento:**
  - `texture.grain` overlay 0,25;
  - `fx.glitch` só nos 2 golpes;
  - sem light leaks.
- **CTA:**
  - pílula grande na assinatura com tinta noite, cursor visível antes;
  - clique com afundar + ripple + burst;
  - **"Teste grátis" continua escrito**, com um ✓ ao lado;
  - lojas/URL em mono embaixo.
- **Métrica/gráfico:**
  - `chart.bars` com barras neutras;
  - **última na assinatura** (`highlight`, `highlightColor`);
  - `baseline` tracejada "ANTES" (rótulo mono);
  - `trend: true` em violeta;
  - `endLabel` "+6h livres" (selo lima).
  - Contadores em Unbounded com a unidade em mono.
- **Nunca:** Inter ou Space Grotesk sozinhas como display (é exatamente o "genérico" da onda 3).

## 2. `premium-suave` — Premium suave

- **Quando:** beleza, skincare, joias, hotelaria, gastronomia autoral, bem-estar. Tom calmo, caro, respirado.
- **Tipografia:**
  - Display **DM Serif Display 400** ou **Playfair Display 700**, caixa mista (nunca tudo em caixa alta), tracking −1%.
  - Apoio **Inter 400**, entrelinha generosa (1,4).
  - Rótulos Inter 500 com tracking +12%, pequenos.
- **Paleta:**

  | papel | cor |
  |---|---|
  | fundo | `#F7F2EA` (creme) |
  | tinta | `#2B2622` |
  | **assinatura** | `#24443A` (verde profundo) |
  | acento | `#B08A5A` (bronze) |
  | neutro | `#E9DDCB` |

  Fundo de cena inteira na assinatura **só no fechamento** (marca + CTA em creme sobre verde).
- **Detalhes de marca:**
  - muito espaço em branco (herói em ⅓ do quadro);
  - filetes finos (1–2 px) em bronze emoldurando;
  - números e preços em serifa;
  - produto flutuando com sombra suave (receita `product-hero`).
- **Transições:** família "suave".
  - `flood-contract`, `dip-to-black` (curto), `push` lento, `shape-morph`;
  - nada de chicote nem glitch.
- **Ritmo:**
  - entrada 0,7–0,9 s `expoOut`;
  - palavras `textAnim.words` stagger 0,08;
  - saída 0,4 s fade;
  - cenas de 2,5–3,5 s, com push-in lento contínuo.
- **Acabamento:**
  - `texture.paper` multiply 0,6;
  - `light.leaks` quentes screen 0,3;
  - `texture.grain` soft-light 0,15.
- **CTA:**
  - pílula com contorno fino em tinta e texto em serifa ("Descubra a coleção");
  - pressão leve, brilho discreto (sem burst);
  - marca e chamada legíveis até o fim.
- **Métrica/gráfico:**
  - `chart.line` fino na assinatura sobre creme, com área suave;
  - número grande em serifa ("98% aprovam") com rótulo pequeno.
- **Nunca:** caixa alta gritada, formas escuras pesadas ou cara de "promo de varejo" (as críticas da onda 2).

## 3. `varejo-energetico` — Varejo energético

- **Quando:** ofertas, delivery, Black Friday, lojas, promoções relâmpago, apps de cupom. Tom urgente, alegre, alto.
- **Tipografia:**
  - Display **Anton 400** ou **Archivo Black 400** em **CAIXA ALTA** (fontes condensadas/pesadas aguentam), tracking +2%.
  - Apoio **Inter 700**.
  - Preços: Anton com centavos menores.
- **Paleta:**

  | papel | cor |
  |---|---|
  | fundo | `#FFE14D` (amarelo) |
  | tinta | `#111111` |
  | **assinatura** | `#FF3B30` (vermelho) |
  | acento | `#1E5BFF` (azul) |
  | neutro | `#FFFFFF` |

  Fundo de cena inteira: amarelo no geral, **vermelho no gancho e no CTA**. Não alterne as cores a cada cena.
- **Detalhes de marca:**
  - selo estourado com o preço (`sticker-badge`, girado −8°);
  - faixa marquee "OFERTA · SÓ HOJE";
  - listras diagonais;
  - preço antigo riscado ao lado do novo.
- **Transições:** família "impacto".
  - `stripes-cover`, `whip`, `bar-cover`;
  - saídas com `punch-out`;
  - cortes na batida (`cut-on-beat`) se houver trilha.
- **Ritmo:**
  - entrada 0,2–0,3 s `textAnim.pop` (backOut), stagger 0,02;
  - saída 0,15 s;
  - cenas de 1–1,5 s.
- **Acabamento:**
  - `texture.halftone-overlay` multiply 0,12 (cara de encarte impresso);
  - sem grão, sem light leaks.
- **CTA:**
  - botão vermelho enorme com texto branco "PEÇA JÁ";
  - cursor, clique com squash + burst + confete;
  - o preço continua na tela;
  - onde comprar embaixo.
- **Métrica/gráfico:**
  - contador do desconto ("−40%") com bounce;
  - preço "de/por";
  - gráfico raramente — se tiver, `chart.bars` com `endLabel` "ECONOMIA".
- **Nunca:** usar este estilo para marca premium/suave (é o "varejo" que derrubou a onda 2), nem mais de 3 cores fortes.

## 4. `editorial-elegante` — Editorial elegante

- **Quando:** mídia, jornalismo, livros, moda, cultura, relatórios, marcas com voz autoral. Tom inteligente, contrastado.
- **Tipografia:**
  - Display **Playfair Display 900** grande, caixa mista, tracking −2%.
  - Citações em **DM Serif Display**.
  - Rótulos **Inter 600 CAIXA ALTA** pequenos, tracking +14%.
  - Numeração "01 —" em Inter.
- **Paleta:**

  | papel | cor |
  |---|---|
  | fundo | `#111111` |
  | tinta | `#F2EFE9` |
  | **assinatura** | `#C8102E` (vermelho editorial) |
  | acento | `#D9CBB3` (papel) |
  | neutro | `#3A3A3A` |

  Fundo de cena inteira na assinatura no **título de abertura** e numa citação-chave.
- **Detalhes de marca:**
  - filetes horizontais finos e seções numeradas ("01 — O problema");
  - aspas gigantes em serifa;
  - fotos recortadas em retângulos com faixas (letterbox) e legenda pequena.
- **Transições:** família "máscara".
  - revelações por máscara (receita `rise-mask`), `blinds` finos, `bar-cover` horizontal, `match-cut` por forma.
- **Ritmo:**
  - entrada 0,5–0,6 s `expoOut`;
  - linhas reveladas uma a uma (stagger 0,12);
  - saída 0,3 s;
  - cenas de 2–3 s.
- **Acabamento:**
  - `texture.grain` overlay 0,2;
  - `texture.halftone-overlay` multiply 0,1 em fotos.
- **CTA:**
  - estilo "link": texto sublinhado "Leia a reportagem →" com a seta desenhando (`v.arrow` + draw);
  - assinatura do veículo grande em serifa.
- **Métrica/gráfico:**
  - número grande em Playfair com uma linha de base fina;
  - `chart.bars` em neutro com a barra de destaque na assinatura;
  - `baselineLabel` em caixa alta pequena.
- **Nunca:** cantos arredondados fofos, cores pastel ou animações saltitantes — quebram o tom.

## 5. `ludico-jovem` — Lúdico jovem

- **Quando:** produtos para Gen Z, jogos, educação divertida, bebidas, snacks, apps sociais. Tom brincalhão, quente.
- **Tipografia:**
  - Display **Unbounded 700/900** em **caixa baixa** (arredondada não grita), tracking −1%.
  - Apoio **Inter 600**.
  - Rótulos em pílulas coloridas.
- **Paleta:**

  | papel | cor |
  |---|---|
  | fundo | `#FFF4E0` (creme quente) |
  | tinta | `#1D1B4C` (anil) |
  | **assinatura** | `#FF6FB5` (rosa) |
  | acentos | `#4CD3A5` (menta), `#FFC83D` (amarelo) |

  Fundo de cena inteira em rosa no gancho e no CTA.
- **Detalhes de marca:**
  - stickers girados com contorno grosso;
  - rabiscos/squiggles (`v.path` suave + `lineDraw`);
  - formas `shape.blob` respirando atrás;
  - sombra deslocada sólida nos cards (neo-brutal: sombra `#1D1B4C` 8 px para baixo/direita).
- **Transições:** família "formas".
  - `circle-cover`, `shape-morph`, `iris` saindo de um sticker;
  - saídas com pop.
- **Ritmo:**
  - entrada com mola (`ease.bouncy`) 0,5 s;
  - letras `textAnim.pop` stagger 0,04;
  - saída 0,25 s;
  - cenas de 1,5–2 s.
- **Acabamento:**
  - `particles.confetti` nos momentos de conquista;
  - grão leve (soft-light 0,1) opcional;
  - sem glitch.
- **CTA:**
  - pílula gorda com sombra deslocada;
  - clique com squash e confete;
  - texto "bora jogar" fica;
  - ícones de loja embaixo.
- **Métrica/gráfico:**
  - contador com bounce no final;
  - `chart.bars` com barras arredondadas (`radius` alto) em cores alternadas da paleta;
  - `endLabel` como sticker.
- **Nunca:** CAIXA ALTA numa fonte arredondada (a crítica da Fredoka na onda 2) ou cinza corporativo.

## 6. `minimal-corporativo` — Minimal corporativo

- **Quando:** B2B, consultorias, bancos, saúde, RH, relatórios de resultado, institucional. Tom claro, confiável, sóbrio.
- **Tipografia:**
  - Display **Inter 800** grande (aqui a neutralidade é o ponto), caixa mista, tracking −2%.
  - Números em Inter 800 tabular.
  - Micro-rótulos **JetBrains Mono 500** em caixa alta pequena (é o detalhe que tira o "genérico").
- **Paleta:**

  | papel | cor |
  |---|---|
  | fundo | `#FFFFFF` |
  | tinta | `#0F172A` |
  | **assinatura** | `#2563EB` (azul) |
  | acento | `#10B981` (verde, para resultado positivo) |
  | neutro | `#E2E8F0` |

  Fundo de cena inteira em azul **só no CTA**.
- **Detalhes de marca:**
  - grade de linhas finas ao fundo (opacidade 0,08);
  - passos numerados com barra de progresso (3 traços);
  - ícones de linha (`v.*` com stroke 6) no mesmo peso;
  - cards brancos com sombra curta.
- **Transições:** família "UI".
  - `push` lateral, `bar-cover` (wipe na assinatura) e `zoom-through` para dentro de um card/tela.
- **Ritmo:**
  - entrada 0,4 s `expoOut`;
  - stagger 0,05;
  - saída 0,3 s `expoIn`;
  - cenas de 2–2,5 s.
- **Acabamento:** nenhum, ou `texture.grain` soft-light 0,08. Sem light leaks nem glitch.
- **CTA:**
  - botão azul sólido "Fale com um especialista", cursor;
  - clique com afundar + ✓ verde **ao lado** (o texto do botão não muda);
  - URL embaixo.
- **Métrica/gráfico:**
  - `chart.bars` em neutro, última barra azul;
  - `baseline` tracejada "antes" e `trend: true`;
  - `endLabel` verde "+32%";
  - legenda mono "FONTE: RELATÓRIO 2026".
- **Nunca:** mais de uma cor forte além da assinatura, ou efeitos de "festa" (glitch, light leaks, confete).

---

## Proposta de API (para discutir)

**Dados:**
- `src/styles/` (browser-safe), com um registro `STYLES: Record<StyleId, Style>`.
- O formato de cada estilo:

  ```ts
  interface Style {
    id: 'tech-ousado' | …; name: string; use: string;
    fonts: { display: { family; weight; caps: boolean; tracking }, support: {...}, label: {...} };
    palette: { background; ink; signature; accent; neutral; fullScene: ('hook' | 'cta' | 'closing')[] };
    timing: { enter: number; exit: number; stagger: number; easing: Easing; sceneLength: [min, max] };
    transitions: RecipeId[];
    finish: { fn: string; blend: BlendMode; opacity: number; params: object }[];
    details: string[];
    cta: { component: 'cta-button'; params: object };
    chart: { params: object };
    never: string;
  }
  ```

**SDK:**
- `project({ style: 'tech-ousado', … })` grava `settings.style` (campo opcional no schema).
- Os builders recebem os padrões do estilo. A ordem de precedência é: **opção explícita > estilo > padrão do motor**.
  - `layer.text` sem `font` usa o apoio;
  - os helpers por papel `style.title(texto, o)`, `style.body()`, `style.label()` usam display, apoio e rótulo;
  - `style.palette`, `style.finish({ width, height })` devolve as camadas de acabamento, e `style.transition(i)` a
    próxima transição da família, para variar sem sair dela.
- Também `useStyle('tech-ousado')` para quem não usa `project()` ainda.

**Catálogo:**
- As receitas aceitam `style` e pegam cores e fontes dele quando os parâmetros não vêm.
- `cta-button` e `chart.bars` recebem `ctaParams` / `chartParams` do estilo.

**CLI e MCP:**
- `motionlabs styles [id]`: lista os estilos ou mostra um com amostra; `--stills` gera um quadro de cada.
- MCP `style_list` / `style_get {id}`, e `project_create {style}`.

**Editor:**
- Seletor "Estilo" nas configurações do projeto.
- Camadas novas nascem com fontes e cores do estilo.

**Lint:**
- Regra `off-style` (info): fonte ou cor fora do estilo escolhido.
- Regra `style-never` (warn): o "nunca" verificável.
  - Exemplos: CAIXA ALTA em fonte arredondada no `ludico-jovem`; glitch no `premium-suave`.

**Guia:** uma tabela "escolha um estilo" no topo da Direção de arte, com 1 linha por estilo e o comando para ver.

**Fora do escopo desta proposta:** estilos de marca do usuário (`defineStyle({...})` guardado em `project.styles`),
que viria depois, com a mesma forma.
