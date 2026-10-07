# Changelog

## 1.0.0 — 2026-10-07

Primeira versão completa: motor de motion design determinístico (`project.json` → MP4) para agentes de IA e pessoas,
com editor visual, SDK, CLI e MCP. Roda 100% local.

### Motor
- Render determinístico: a saída de `renderFrame` depende só de `(projeto, tempo)` (CPU raster, sem relógio, sem random
  sem semente); o mesmo projeto renderizado duas vezes dá frames idênticos. Regressão de pixels em 16 projetos / 466
  frames (`scripts/regress.ts`).
- Camadas: texto, forma, vetor estilo After Effects (trim, repeater, morph, operadores, caminhos), imagem, SVG, vídeo,
  cursor (seta, ponto ou toque — a ponta do dedo que aperta em cada toque, para vídeos de celular), null (parenting),
  câmera 2D com paralaxe, composição (precomp com time remap), procedural (código JS em
  sandbox com orçamento de tempo) e componente (elemento animado com parâmetros, protectIn/Out).
- Animação: keyframes com bezier/mola/hold, expressões (`wiggle`, `oscillate`, `loop`, `link`…), trajetória curva com
  auto-orient, animador de texto por letra/palavra/linha com seletor de faixa, texto em caminho.
- Texto: 10 fontes OFL embutidas (8 de display), fontes variáveis (peso intermediário e animado), `fit` que encolhe o
  texto até caber na largura medindo com as métricas reais da fonte; `fontFamily` no jeito CSS é normalizado.
- Composição: efeitos (desfoque, sombra, brilho, ajuste de cor, tingir, eco, glitch, LUT), máscaras, track mattes,
  blend modes, motion blur acumulado em Float32, gradação do vídeo inteiro (exposição, contraste, saturação,
  temperatura, LUT `.cube`).
- Reenquadramento: `reframeProject` leva o projeto a outro formato (fundos cobrem o quadro novo, conteúdo na área
  segura, blocos lado a lado ↔ empilhados).
- Saídas: MP4 H.264 com áudio, WebM/MOV com alfa, GIF, sequência PNG, Lottie (JSON, `.zip`, `.lottie`); 4K e 60 fps.
  Importa Lottie e SVG como camadas editáveis.

### Editor
- Preview com a mesma rasterização do export (resolução reduzida durante o play, quadro idêntico parado), timeline
  com cenas/camadas/keyframes, editor de curvas, abrir composição, multi-seleção, copiar/colar keyframes.
- Painéis de efeitos, máscaras, procedural, componente, cor do vídeo (gradação/LUT), estilo pronto e "ao trocar o
  formato" (reenquadrar); edição de clipes (dividir, ripple, fechar vão, slip, transições entre clipes).
- Trilha sonora tocando com o playhead (volume animado e ducking), grade de batidas com ímã.
- Temas claro/escuro, telas estreitas, novo projeto a partir de 15 modelos prontos.

### Agentes (SDK, CLI, MCP)
- SDK `motionlabs/sdk` (builders, easings, animações de texto, transições, efeitos, vetores, procedurais, componentes,
  áudio, edição, estilos) e `motionlabs/node` (arquivos, assets, render, Lottie, catálogo, reenquadramento); referência
  gerada do código em `docs/SDK.md`.
- CLI `motionlabs`: `init` (com `--style` / `--brand`), `assets`, `validate`, `lint`, `review`, `info`, `stills`, `render`, `run`,
  `catalog`, `apply`, `edit`, `component`, `procedural`, `audio`, `svg`, `lottie`, `presets`, `styles`, `brand`, `reframe`, `storyboard`,
  `schema`, `guide`, `studio`, `serve`, `mcp`, `setup`, `connect`. A CLI roda pré-compilada (~1 s por comando) e se
  reconstrói sozinha na primeira chamada depois de uma mudança nas fontes; o engine só carrega quando o comando renderiza;
  `<comando> --help` mostra o uso de cada um. Tempos nas opções e nas ferramentas aceitam segundos, frames (`f72`),
  batidas (`b12`), compassos (`bar3`) e somas (`b12+f3`).
- MCP (stdio; HTTP com token e pasta confinada): 32 ferramentas — ciclo do projeto, assets, lint, `project_review`
  (validar + lint + crítico + folha de contato numa chamada), `project_storyboard` (grade de cenas, mapa de batidas e
  4 stills-chave antes do MP4), stills, vídeo, catálogo, edição de timeline,
  procedurais, componentes, vetor a partir de SVG, presets, schema, estilos (`style_list`/`style_get`), kits de marca
  (`brand_kit_create/get/list/update/apply`) e `project_reframe`.
- `motionlabs setup` pluga o motor num projeto (MCP, skill do Claude Code, Cursor, `AGENTS.md`); guia para agentes em
  `docs/AGENT_GUIDE.md` (fluxo, qualidade para Reels, direção de arte, estilos, lint).

### Biblioteca
- 137 receitas de motion no catálogo (cenas inteiras, transições, textos, ênfases, câmera, dados, UI), com prévia;
  receitas de cena seguram o ritmo em qualquer duração e com textos longos (push no grupo); transições de cinema como
  a íris (fecha num círculo sobre um ponto e abre na cena seguinte) e o mergulho na tela do celular.
- 21 componentes (celular com/sem mão — a tela animada segue o tempo da camada, sem esticar —, notificação, depoimento, CTA com clique, contadores, contagem regressiva,
  gráficos…), 28 procedurais (partículas, gráficos com linha de base/tendência/selo, texturas, light leaks, glitch…).
- 6 estilos prontos de direção de arte (tech ousado, premium suave, varejo energético, editorial elegante, lúdico
  jovem, minimal corporativo): fontes por papel, paleta, ritmo, transições, acabamento e o que nunca fazer — seguidos
  pelas receitas e pelo SDK.
- Kits de marca: a marca do cliente (cores e fontes por papel sobre um estilo, logo/produto/fontes, tom e "nunca")
  salva uma vez em `_brands/<id>/` e aplicada a cada vídeo — os arquivos vão para `assets/` e a marca fica embutida no
  projeto; receitas, SDK e lint seguem a marca (explícito > marca > estilo > motor).
- 15 projetos prontos (modelos 9:16, 16:9 e 1:1).

### Áudio e vídeo
- Trilha com fades, volume por keyframes, papéis música/voz/sfx com ducking (a música abaixa só onde a voz/sfx soa,
  pela análise do áudio), pico do sfx alinhado ao início do clipe, normalização −14 LUFS em duas passadas (o render
  informa o loudness antes/depois).
- Grade de batidas com detecção de BPM e helpers de sincronia (`beat`, `onBeats`, `beatPulse`).
- Vídeo como camada (trim, velocidade, loop, áudio do clipe na mixagem) com cache de quadros.

### Qualidade (lint, review, crítico)
- `lint` de motion: easing, overshoot, entradas simultâneas, ritmo (`pacing` ponderado pela área que muda, calibrado
  nas pausas apontadas pelos avaliadores), quadro quase vazio, primeiro quadro só com fundo (`empty-first-frame`),
  lacuna depois de transição (`transition-gap`), título pequeno, texto ilegível (com micro-rótulos e texto de interface
  como info), contraste (inclusive sobre fundos procedurais), tempo de leitura (aperto de botão não conta como
  movimento; cards em sequência viram info), texto fora do quadro medido com a fonte real, fonte indisponível, keyframes de volume
  fora do clipe, componente com parte do que desenha fora do quadro (`out-of-frame`), regras do estilo/marca
  (`off-style`, `style-never`, logo numa cor proibida) e lint por pixels (pops, quadros congelados, flashes).
- `review`: validar + lint + crítico automático + folha de contato (com os quadros em volta de cada corte) numa
  subida do motor.
- Crítico automático calibrado nas 4 rodadas da avaliação às cegas.

### Conhecidos (abertos na 1.0.0)
- `transition-gap` não pega o "vazio" que é composição e não tempo (ex.: produto sozinho sem mensagem por ~0,15 s logo
  depois de uma cobertura): a folha do `review` mostra os cortes para o agente julgar.
- O preview do editor não alinha o pico do sfx (`alignPeak`) nem recorta o ducking pela região ativa — isso só vale
  no MP4; o volume do preview é limitado a 1 (o export aplica o ganho inteiro).
- Texto pequeno dentro de uma tela de dispositivo é reconhecido pelo `screenComp` ou pelo nome do comp; uma tela com
  outro nome ainda dá aviso de texto ilegível.
- Editor (P3-8): na caneta, desfazer volta um vértice por vez (decisão de UX em aberto).
- `chart.bars`: a linha tracejada de referência passa por trás de um valor quando cruza a barra (falta abrir um vão
  atrás dos valores).
- `phone-frame` / `phone-hand`: quando a instância dura mais que a animação da tela, a tela volta ao início (loop) em
  vez de segurar o último quadro.
- `testimonial-rich` em 9:16: nome longo + cargo de ~60 caracteres deixa o cargo abaixo do tamanho mínimo (o lint
  avisa `tiny-text`); encurte o cargo. Em 1:1, as aspas grandes podem dar um falso `text-out-of-frame` (a caixa estimada
  do glifo passa da borda sem o desenho passar).
- 16:9: o título do `product-hero` (96 px) fica pequeno ao lado do produto; a URL do `cta-final` sai em 28 px, no
  limite do legível no celular.
- `cursor-click`: rótulos de ~50 caracteres em 9:16 ficam um pouco abaixo do mínimo mesmo em 2 linhas.
- Lint de texto fora do quadro com câmera: avalia o fim do repouso de cada texto (o pior caso de push/zoom), não cada
  quadro; câmeras rápidas (whip pan) não são avaliadas no meio do movimento, de propósito.
- O componente `logo-sting` não aplica a fonte da marca na frase interna (não tem parâmetro de fonte).

### Notas
- O MCP da 1.0.0 é local (stdio, `npx motionlabs mcp`).
- Docker (Dockerfile + MCP HTTP remoto): experimental, a imagem não foi testada nesta versão.
- Comparativo com Remotion e HyperFrames (4 ondas + revalidação às cegas com 2 avaliadores por briefing), métricas e
  determinismo dos três: `docs/TESTE-COMPARATIVO.md`. Clientes reais usados nos testes ficam fora do repositório.
