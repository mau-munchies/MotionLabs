# Teste comparativo — Motionlabs × Remotion × HyperFrames

Critério de "superar" combinado com o Mau (PLANO-V2): **o mesmo agente** produz **os mesmos vídeos** nas três
ferramentas, em **9:16**, partindo do mesmo briefing, e comparamos o resultado e o caminho até ele.

## Regras
- Mesmo modelo, mesmo briefing (texto abaixo, copiado igual), mesmos assets, sessão nova por ferramenta.
- O agente só conhece a ferramenta pela documentação dela (Motionlabs: `docs/AGENT_GUIDE.md` + MCP/CLI;
  Remotion: docs oficiais + template; HyperFrames: docs oficiais + template).
- Teto: 90 min de relógio ou 40 iterações por vídeo. Sem ajuda humana no meio.
- Saída: MP4 1080×1920, 30 fps, H.264. Guardar projeto, MP4, log da sessão.
- **Pendente:** instalar Remotion e HyperFrames (pacotes npm/CLI) só com OK do Mau.

## Os 4 vídeos
1. **Showreel viral (prompt-motion)** — 12 s. "Um showreel de motion design de 12 s para Reels que prenda nos
   2 primeiros segundos: tipografia cinética grande, transições rápidas entre 5 cenas (forma que vira outra forma,
   máscara, zoom), partículas no beat, paleta de 2 cores + 1 acento, termina com a palavra MOTION se montando."
2. **Lançamento Miss Coco** — 15 s. Assets: garrafa oficial e logo (Figma m8tMTqq6VhtPbgPYW2AT6R). "Lançamento da
   nova água de coco Miss Coco: gancho com a garrafa entrando, 3 benefícios em texto cinético, prova social
   (+12.480 pedidos), CTA 'Peça já' com clique. Tom: tropical, leve, premium."
3. **Lançamento SaaS** — 15 s. "Lançamento de um app de agenda com IA: problema (agenda caótica) → produto (tela no
   celular com UI que se transforma) → 3 features com ícones → métrica em gráfico → CTA."
4. **Lançamento de app (mobile)** — 15 s. "App de finanças pessoais: mão segurando o celular, notificação chegando,
   gráfico de economia crescendo, depoimento com estrelas, contagem regressiva para o lançamento."

## O que medir (por vídeo e ferramenta)
| Métrica | Como |
|---|---|
| Tempo até o 1º render válido | relógio da sessão |
| Iterações até o final | nº de renders/edições |
| Erros que travaram o agente | log (mensagens que ele não soube resolver) |
| Qualidade visual (0–10) | 3 avaliadores às cegas: ritmo, tipografia, transições, acabamento, aderência ao briefing |
| Determinismo | renderizar 2× e comparar hashes |
| Tempo de render | segundos para 15 s de vídeo |
| Editabilidade humana | dá para ajustar no editor visual sem código? (sim/parcial/não) |
| Tamanho do "código" | linhas de código ou de JSON escritas pelo agente |
| Custo | tokens da sessão |

## Execução no Motionlabs (pode começar antes do OK)
Rodar cada briefing numa sessão nova de agente, só com o guia e as ferramentas MCP/CLI, e registrar aqui as métricas
e os atritos (o que o agente errou por culpa da documentação ou da ferramenta). Os atritos viram correções antes do
teste final.

## Dry runs no Motionlabs (agente novo, só a documentação)

| Vídeo | 1º render válido | Até o MP4 | Iterações | Render (MP4) | Nota (autoavaliação) | Leu código? |
|---|---|---|---|---|---|---|
| 1. Showreel 12 s | ~12 min | ~12 min | 4 builds, 4 folhas | 81 s | 7/10 | não |
| 3. SaaS "Pauta" 15 s | ~7 min | ~26 min | 5 builds, 6 folhas | 182 s (máquina 100% ocupada) | 7/10 | não |

Atritos que viraram correções:
- Dry run 1: referência da SDK gerada do código (`docs/SDK.md`), opções desconhecidas lançam erro com sugestão, câmera 2D,
  `scatter` no texto, guia (máscaras, texto v2), falsos positivos do lint.
- Dry run 2 (em andamento): funções node no SDK.md, `layer.camera`, tipos do seletor de texto, `applyRecipe` no SDK,
  bug do `cta-button`, `phone-frame` com composição animada na tela, rótulos no `chart.bars`, lint de texto
  secundário e dentro de comps, parâmetros no `component/procedural list`.

## Execução do teste (aprovado pelo Mau em 06/10)
- Bancada fora do repositório: `D:\Motionlabs-bench` — `remotion/` (create-video 4.0.533 + skills oficiais em
  `remotion-skills/`), `hyperframes/` (hyperframes@0.8.137 init; skills do usuário em `~/.claude/skills`),
  `assets/misscoco/` (assets oficiais iguais para as 3), `BRIEFS.md`, `PROTOCOLO.md` (regras e REPORT.md fixo),
  `runs/<briefing>/<ferramenta>/` (uma pasta por execução), `measure.mjs` (dev2: conformidade, tempo, determinismo por
  hash de frames decodificados, folhas e lado a lado às cegas).
- Ondas: um briefing por vez, as 3 ferramentas em paralelo (mesma carga de máquina). Onda 1: showreel.

## Resultados — Onda 1 (showreel, 12 s) — 3 agentes em paralelo, mesma carga de máquina
| Ferramenta | Tempo total do agente | 1º render válido | Iterações | Render final | Linhas escritas | Tokens | Editável sem código | Autoavaliação |
|---|---|---|---|---|---|---|---|---|
| Motionlabs | 33 min | 16 min | 5 | 213 s | ~215 (SDK) | 172k | sim (projeto abre no editor) | 7 |
| Remotion | 55 min | 17 min | 4 | 302 s | ~990 (TSX) | 196k | parcial | 7,5 |
| HyperFrames | 51 min | 14 min | 4 | 379 s | ~560 (HTML/GSAP) | 185k | parcial | 7 |
Todos conformes (1080×1920, 30 fps, H.264, 12,0 s). Áudio: Motionlabs e Remotion geraram batida sintética; HyperFrames sem
áudio. Atritos do Motionlabs nesta onda (corrigidos antes da onda 2): `run` sem top-level await, `motionlabs/sdk` fora
do repo e render em IIFE encerrado em silêncio. Avaliação às cegas: pendente.
**Avaliação às cegas da onda 1** (avaliador sênior de motion, sem saber as ferramentas; chave revelada depois):
Remotion **8,4** · HyperFrames **7,9** · Motionlabs **7,1**. Pontos fracos apontados no Motionlabs: tipografia pequena e
pouco cinética (só Inter), trecho parado de ~2,5 s, quadros quase vazios, um tom fora da paleta. Causas e ações (depois da
onda 2): fontes display OFL embutidas (aprovado pelo Mau), checklist de qualidade para Reels no guia, lint de ritmo
(trechos parados, quadros vazios, título pequeno) em vez de empurrar textos a ficarem mais tempo.

## Resultados — Onda 2 (misscoco, 15 s, assets oficiais iguais para as 3)
| Ferramenta | Tempo total | 1º render válido | Iterações | Render final | Linhas | Tokens | Editável sem código | Autoavaliação | **Às cegas** |
|---|---|---|---|---|---|---|---|---|---|
| Motionlabs | 41 min | 15 min | 6 | 240 s | ~150 (SDK) | 180k | sim | 8 | **7,5** |
| Remotion | 54 min | 18 min | 7 | 429 s | ~860 (TSX) | 136k | parcial | 7,5 | **8,4** |
| HyperFrames | 51 min | 16 min | 3 | 651 s | ~600 (HTML/GSAP) | 170k | parcial | 7,5 | **8,6** |
Críticas ao Motionlabs (às cegas): benefícios fracos, CAIXA ALTA que tira a suavidade da Fredoka, números apagados
brigando com a garrafa cortada, quadro quase vazio em 4,8 s, CTA com o clique mais fraco, folhagens escuras pesadas
("promo de varejo", não premium). Os vencedores: identidade de cor por cena, hierarquia (pílula → número → texto),
prova social rica em detalhe, CTA que muda de estado.

**Leitura das ondas 1–2:** o Motionlabs é o mais rápido (agente 33–41 min vs 51–55; render 213–240 s vs 302–651 s),
o que menos código exige (150–215 linhas vs 560–990) e o único editável no editor visual; mas fica em 3º na qualidade
às cegas. Causa principal: as skills do Remotion/HyperFrames trazem muita orientação de direção de arte; o nosso guia
ensinava a API e quase nada de decisão de design. **Mudanças antes da onda 3:** 9 fontes display OFL embutidas;
seções "Qualidade para Reels" (checklist de 10 itens com a regra de lint de cada um) e "Direção de arte" (9 decisões
premiadas pelos avaliadores) no topo do guia; `review` (validar + lint + folha numa subida); lint de ritmo
(`pacing`, `empty-frame`, `text-scale`); procedurais de acabamento (grão, light leaks, glitch); receitas de cena
corrigidas (push-in, sem trechos parados).

## Resultados — Onda 3 (saas "Pauta", 15 s, sem assets — cada um cria a identidade)
| Ferramenta | Tempo total | 1º render válido | Iterações | Render final | Linhas | Tokens | Editável sem código | Autoavaliação | **Às cegas** |
|---|---|---|---|---|---|---|---|---|---|
| Motionlabs | 35 min | 15 min | 6 | 307 s | ~250 (SDK) | 191k | sim | 8 | **7,5** |
| Remotion | 46 min | 14 min | 5 | 395 s | ~1020 (TSX) | 137k | parcial | 7 | **7,8** |
| HyperFrames | 78 min | 11 min | 5 | ~600 s | ~480 (HTML/GSAP) | 199k | parcial | 7,5 | **8,0** |
Todos conformes (1080×1920, 30 fps, H.264, 15,0 s), nenhum com áudio. Distância para o 1º: onda 1 −1,3 · onda 2 −1,1 ·
**onda 3 −0,5**. Por critério, o Motionlabs ficou em 1º em **transições** (8,5: círculo saindo do gancho, zoom para
dentro da tela do celular, ícone que vira círculo, barra que vira wipe) e empatou em aderência; perdeu em **identidade
visual** (6,5 vs 9: roxo/creme + Space Grotesk/Inter "genérico"; o vencedor tinha fonte display arredondada pesada,
micro-rótulos mono, marquee e grade de fundo), **gráfico** (6,5: 4 barras sem linha de base; os outros tinham "antes da
Pauta" tracejado, linha de tendência, rótulo "+6h livres") e **CTA** (7: o botão virou "Agenda pronta ✓" depois do
clique — a chamada some — e um quadro roxo vazio em ~12,75 s). Features em cartões de fundo alternado pareceram
"slide deck". Duas dessas críticas vieram **do nosso próprio guia** (item 2: "cada benefício ganha sua cor de fundo";
item 5: "o clique muda o texto do botão") — corrigidos antes da onda 4.
Atritos relatados pelos concorrentes: Remotion — `@remotion/transitions`/`fonts` ausentes apesar da skill mandar usar,
~2,5–4,5 min por lote de stills, "Target closed" assustador; HyperFrames — init em paisagem, skills de ~250 KB com
roteador que exige entrevista/aprovação humana, lint empurrando sub-composições, auditoria de layout tratando o caos
proposital como erro, `immediateRender` do GSAP, render ~1 fps.

## Resultados — Onda 4 (app "Cofrinho", 15 s, sem assets) — guia corrigido depois da onda 3, src congelado
| Ferramenta | Tempo total | 1º render válido | Iterações | Render final | Linhas | Tokens | Editável sem código | Autoavaliação | **Às cegas** |
|---|---|---|---|---|---|---|---|---|---|
| Motionlabs | **30 min** | 11 min | 6 | 252 s | ~300 (SDK) | 208k | sim | 7,5 | **8,0 (1º)** |
| HyperFrames | 128 min | 13 min | 6 | 407 s | ~600 (HTML/GSAP) | 174k | parcial | 7 | **7,6** |
| Remotion | 112 min | 12 min | 3 | 5268 s* | ~1200 (TSX) | 127k | parcial | 7 | **7,5** |
Todos conformes (1080×1920, 30 fps, H.264, 15,0 s); só o Motionlabs com áudio (batida sintética). *Render sob
sobrecarga de processos órfãos na máquina (4 núcleos; ~4,6 núcleos tomados por sobras: Chrome do Playwright desde
02:03, 2 webServers de e2e, um studio e um python parados) — o rascunho da mesma composição levou 450 s. A carga
pesou para os 3 igualmente, mais para quem renderizou mais.
**Primeira vitória do Motionlabs na qualidade às cegas.** Por critério: 1º em **identidade visual** (8,5: display
larga + rótulos mono + creme/rosa/marinho, a crítica da onda 3 virou o ponto forte), **gráfico** (8,5: barras em
sequência, contador, última barra rosa com "meta batida!" e linha de base tracejada "sem o Cofrinho" — o
`chart.bars` com `baseline` novo), **final** (8,5: contagem flip em tempo real + CTA com clique e ✓ mantendo a chamada)
e **aderência** (9, empatado). Pontos fracos: **transições** (6,5 — saída do título brusca em 2,0 s, o push para dentro
da tela vira um retângulo escuro e a mão some em 4,3–4,8 s) e dois trechos parados (6,5–7,75 s e 9,5–11,1 s) que o lint
`pacing` não pegou; depoimento (7) menos rico que o do Remotion (estrelas grandes, citação palavra a palavra com
marca-texto, contador da lista de espera).
Atritos do agente Motionlabs (fila pós-onda no HANDOFF): `review --off` ignorado; `endLabel`/`baselineLabel` do
chart.bars minúsculos; `countdown` com ritmo fixo; `motion.popIn` sobrescreve o `scale` estático; assinatura de
`importSvgString` × exemplo no SDK.md; falta "mão segurando celular".

## Placar das 4 ondas (avaliação às cegas, avaliador sênior de motion; uma avaliação por onda)
| Onda | Motionlabs | Remotion | HyperFrames | Distância do Motionlabs ao 1º |
|---|---|---|---|---|
| 1 showreel | 7,1 | **8,4** | 7,9 | −1,3 |
| 2 misscoco | 7,5 | 8,4 | **8,6** | −1,1 |
| 3 saas | 7,5 | 7,8 | **8,0** | −0,5 |
| 4 app | **8,0** | 7,5 | 7,6 | **+0,4** |
| média | 7,5 | 8,0 | 8,0 | — |
A curva do Motionlabs subiu a cada onda conforme o guia ganhou direção de arte (fontes display, checklist de Reels,
direção de arte, correções de itens do próprio guia, gráfico com referência, CTA que mantém a chamada). Com um
avaliador por onda, diferenças ≤ 0,5 estão perto do ruído; a tendência (−1,3 → +0,4) não.

## Conclusão (06/10, depois das 4 ondas)
| Média das 4 ondas | Motionlabs | Remotion | HyperFrames |
|---|---|---|---|
| Tempo do agente | **35 min** | 67 min | 77 min |
| Render final (15 s) | **253 s** | 412 s (mediana; 5268 s na onda 4 sob sobrecarga) | 509 s |
| Linhas escritas | **~230** | ~1020 | ~560 |
| Tokens | 188k | **149k** | 182k |
| Editável sem código | **sim (4/4)** | parcial | parcial |
| Áudio no vídeo | 2/4 | 1/4 | 0/4 |
| Às cegas (média) | 7,5 | 8,0 | 8,0 |
| Às cegas (onda 4) | **8,0** | 7,5 | 7,6 |

**Leitura honesta.** O Motionlabs já supera os dois em **velocidade do agente** (≈ 2× mais rápido), **render**,
**quantidade de código** (4,4× menos que Remotion) e **editabilidade humana** (o único que abre num editor visual com
camadas e keyframes). Na **qualidade às cegas** começou 1,3 ponto atrás e terminou **0,4 à frente** na última onda —
a média das 4 ainda é menor (7,5 × 8,0) porque as duas primeiras ondas foram antes das mudanças de direção de arte. Um
avaliador por onda: diferenças ≤ 0,5 são ruído; a tendência não é. O Remotion gastou menos tokens (o agente escreve
código direto, sem consultar catálogo/lint/review).
**O que fez a diferença** (em ordem de impacto observado): direção de arte no guia (fontes display embutidas,
checklist de Reels, 12 decisões de direção de arte, e corrigir as que o próprio guia ensinava errado); `review`
(validar + lint + folha numa subida); recursos que os avaliadores premiaram (gráfico com referência, CTA que mantém a
chamada, contador, glitch nos golpes).
**Ainda fraco:** transições de "mergulho" (zoom para dentro da tela) e trechos parados que o lint não pega; mão/celular
desenhados à mão (componente `phone-hand` a caminho). A variação de ±1 nível entre renders achada nesta conclusão foi
corrigida (ver Determinismo).
**Recomendação:** (1) implementar os **estilos prontos** (`docs/_rascunho-estilos.md`) e o **crítico automático** no
`review` (`docs/_rascunho-critico.md`) — atacam diretamente identidade e polimento, os critérios em que ainda perdemos;
(2) ~~fechar o bug de determinismo~~ feito (0/450);
(3) repetir 2 briefings com 2 avaliadores às cegas cada, depois de (1), para confirmar a vantagem fora do ruído.

## Determinismo (re-render do mesmo projeto, hash dos frames decodificados)
- Motionlabs, motor congelado da onda 4: showreel e misscoco **idênticos**; saas 175/450 iguais (motor mudou desde a
  onda 3 — esperado); **app 346/450 iguais com o mesmo motor** → confirmado em PNG sem compressão: 63 frames com 1–8
  pixels a ±1 nível nas bordas dos glifos do contador "4,9" e das aspas (8,07–11,33 s). Bug real, invisível a olho nu,
  **Causa achada (dev3, bisseção):** o `toImage` de `src/procedural/library/pixels.ts` (usado por `texture.grain` e
  os demais procedurais de pixels) criava um OffscreenCanvas **acelerado na GPU** — o único do caminho de render; a mera
  existência dele altera a rasterização dos glifos no canvas de CPU e varia entre execuções. Correção:
  `willReadFrequently: true` (cena reduzida: 0/105 frames diferentes em 2 renders), teste de guarda que falha se surgir
  `getContext('2d')` sem a opção no caminho de render, o caso entra no regress, e `--disable-accelerated-2d-canvas` no
  Chromium do motor/export como rede de segurança.
  **Confirmado no caso real:** `cofrinho.motion` completo renderizado 2× em PNG com a correção → **0/450 frames
  diferentes** (antes 63/450). Regress agora com 15 projetos / 453 frames, incluindo um com `texture.grain`.
- **Remotion / HyperFrames** (QA, 06/10 21:34–21:59; igualdade exata dos frames decodificados + PSNR final × re-render):
  | | Remotion | HyperFrames |
  |---|---|---|
  | showreel | 215/360 iguais · mín 25,8 dB (visível) | 313/360 · mín 57,9 dB |
  | misscoco | **idêntico** | 171/450 · mín 54,0 dB |
  | saas | 368/450 · mín 48,7 dB | 23/450 · mín 49,3 dB (ruído leve no vídeo todo) |
  | app | 262/450 · mín 38,8 dB (levemente perceptível) | 220/450 · mín 49,1 dB |
  Só 1 de 8 re-renders dos concorrentes repete bit a bit; a maioria das diferenças é ruído invisível (≥ 48 dB), mas
  showreel e app do Remotion mudam de forma perceptível em algum frame. Motionlabs, depois da correção do canvas na GPU:
  idêntico bit a bit (regress 16 projetos / 466 frames, e o caso real 0/450).

## Revalidação v1 (07/10 madrugada) — agentes novos com a ferramenta completa (estilos, crítico, reenquadro…)
Refeitos saas e app pelo Motionlabs (agente novo, só a documentação; ~24 min cada, 1º render 9–11 min) e comparados
às cegas com os vídeos do Remotion/HyperFrames das ondas 3–4, **2 avaliadores independentes por briefing** (um motion
designer sênior, um diretor de criação de anúncios).
| | Motionlabs | Remotion | HyperFrames |
|---|---|---|---|
| saas — avaliador 1 | **8,7 (1º)** | 7,1 | 7,8 |
| saas — avaliador 2 | **8,0 (1º)** | 6,8 | 7,0 |
| app — avaliador 1 | 6,5 (3º) | 7,0 | **7,5** |
| app — avaliador 2 | 7,0 (2º) | **8,0** | 6,5 |
| **média das 4** | **7,55** | 7,2 | 7,2 |
**Leitura honesta.** No saas o Motionlabs ganhou com folga nos dois avaliadores (onda 3 tinha dado 7,5): gancho
"CAOS" legível no frame 0 com glitch, features com um tempo cada, gráfico com "antes da Pauta", identidade
lima/violeta ("pagaria para rodar como está, trocando o mouse por um toque"). No app ficou atrás (a onda 4 tinha dado
8,0): melhor identidade e melhor depoimento dos três, mas o gancho não mostra mão+celular antes de 2,2 s (o briefing
pede), números que se contradizem entre cenas (R$ 2.480 no saldo × R$ 4.820 no gráfico), banner de notificação colado
na borda de cima, **cursor de mouse num anúncio de celular** (também no saas) e a contagem esmaecendo no último quadro.
A meta de ≥ 8,5 fora do ruído **não** foi atingida: a média melhorou (7,55, a maior das três), mas a variação entre
execuções do agente é grande (8,35 × 6,75 no mesmo dia, com a mesma documentação).
**Ações:** cursor "toque" por padrão em 9:16 e íris sem quadro morto (dev3); `exit: false` no cta-button/countdown e
tempo da screenComp em tempo de cena (dev3); guia: coerência de números entre cenas, o que o briefing pede no gancho
entra no gancho, último quadro completo (eu).

## Revalidação v1.1 (09/10) — agentes novos com as features da v1.1, mesmos avaliadores e critérios
Refeitos saas e app pelo Motionlabs v1.1 (agente novo, só a documentação; saas 16 min / 6 iterações, app 21 min /
9 iterações) e comparados às cegas com os MESMOS vídeos do Remotion/HyperFrames das ondas 3–4 (os da v1), 2 avaliadores
independentes por briefing, prompts e critérios da v1 palavra por palavra. Ordem embaralhada com semente nova
(745661849); lado a lado sem metadados. Material e chave em `D:\Motionlabs-bench\results-v11\`.
| | Motionlabs | Remotion | HyperFrames |
|---|---|---|---|
| saas — avaliador 1 (motion designer) | **8,3 (1º)** | 7,3 | 7,9 |
| saas — avaliador 2 (diretor de criação) | **8,0 (1º)** | 7,4 | 7,2 |
| app — avaliador 1 | **8,0 (1º)** | 7,8 | 7,3 |
| app — avaliador 2 | **7,6 (1º)** | 7,3 | 7,1 |
| **média das 4** | **7,98** | 7,45 | 7,38 |
| v1 (07/10), para comparar | 7,55 | 7,2 | 7,2 |

**Leitura.** 1º lugar nos 4 rankings (na v1 foram 2 de 4) e a variação caiu: 7,6–8,3 contra 6,5–8,7 na v1. A média
subiu 0,43; os vídeos dos concorrentes são os mesmos da v1 e subiram ~0,2 (ruído de avaliador). A meta ≥ 8,5 ainda não.
Elogios recorrentes: identidade (Unbounded + lima/violeta no saas; rosa/creme e mascote no app), transições motivadas
(círculo que nasce do "ó", íris saindo da barra do gráfico, mergulho na tela), o gráfico do saas e a notificação/depoimento
do app. Defeitos citados, que viram tarefas: no saas, celular pequeno demais na cena de produto (~1/3 da largura),
quadros pegos no meio do embaralhamento de texto (scramble) parecem quebrados, um quadro quase vazio em ~10,3 s e o
toque na borda do botão; no app, cabeçalho "oi, Ana" cortado no topo e rótulo "sem o app" truncado (dentro de camada
HTML — o lint não vê), quadro rosa vazio em ~10 s, final quase parado por ~3,5–5 s e persona trocada ("Ana" no app ×
"Marina" no depoimento).
**Ressalva da v1:** o `side-by-side.mp4` do app-v1 levava a tag de metadado `comment=Made with Remotion` (A = Remotion),
visível no banner do ffmpeg que os avaliadores rodaram; não dá para saber se influenciou as notas do Remotion no app-v1
(7,0 e 8,0). Corrigido na v1.1 (`-map_metadata -1`).


## Rodada cega 2 da v1.1 (v1.1b, 09/10 noite) — motor 6c271e5, mesmos avaliadores/critérios e vídeos dos concorrentes
Criadores novos com o guia em duas camadas, o modelo `examples/lancamento-app-v11.ts` e "review até crítico ≥ 8,5"; avaliação
às cegas com semente nova (1587474413). Material em `D:\Motionlabs-bench\results-v11b\` (AVALIACAO.md).
| | Motionlabs | Remotion | HyperFrames |
|---|---|---|---|
| saas — avaliador 1 | 8,0 (2º) | 7,5 | **8,2** |
| saas — avaliador 2 | **8,0 (1º)** | 6,8 | 7,3 |
| app — avaliador 1 | 7,0 (3º) | **7,6** | 7,3 |
| app — avaliador 2 | 7,0 (2º) | **8,0** | 6,0 |
| **média das 4** | **7,50** | 7,48 | 7,20 |
| v1.1 (manhã) | 7,98 | 7,45 | 7,38 |

**Leitura honesta.** Caiu 0,48 em relação à manhã; os concorrentes (mesmos vídeos) variaram +0,03 / −0,18, então não é ruído
de avaliador. O saas segurou 8,0/8,0 (identidade, gráfico e o melhor CTA). O app caiu para 7,0/7,0 por defeitos VISÍVEIS que
vieram de receitas/componentes, não do agente: `circleOpen` encolhendo um disco por cima da cena nova ("mancha rosa"), círculo
de cobertura nascendo dentro de um card ("disco branco furando o card"), contagem regressiva congelada em "01" no fim,
notificação translúcida, polegar do phone-hand cobrindo valores, contador "+0" visível, quadro de cor lisa no pico da
cobertura. No saas: gancho quase parado depois de 0,5 s, palavras pela metade na digitação, mão ilustrada "de banco".
**O crítico deu 8,7/8,6 nesses vídeos**: ele só vê o que o lint vê e superestimou ~1 ponto; a autoavaliação dos criadores
(7,5/7,5) foi mais certeira. Ações: corrigir as receitas/componentes acima, regras de lint para gancho parado e efeito de
digitação longo, e o crítico deixa de prometer acima de 8 sem conferência visual.

## Rodada cega 3 da v1.1 (v1.1c, 09/10 ~23h40) — motor 385a81b (correções da rodada 2)
Mesmo protocolo; critério de parada novo (crítico `ready` + conferência visual). Material: `D:\Motionlabs-bench\results-v11c\`.
| | Motionlabs | Remotion | HyperFrames |
|---|---|---|---|
| saas — avaliador 1 | 7,2 (3º) | **7,9** | 7,6 |
| saas — avaliador 2 | 7,5 (2º) | 7,0 | **8,0** |
| app — avaliador 1 | **7,7 (1º)** | 7,3 | 6,9 |
| app — avaliador 2 | **7,8 (1º)** | 7,4 | 7,0 |
| **média das 4** | **7,55** | 7,40 | 7,38 |
| rodada 2 | 7,50 | 7,48 | 7,20 |

**Leitura honesta.** Média praticamente igual à rodada 2, 1º lugar na média, mas longe da meta. As correções funcionaram
onde miravam: o app saiu de 7,0/7,0 para 7,7/7,8 (1º nos dois) — nenhum dos defeitos da rodada 2 voltou. O saas caiu de
8,0/8,0 para 7,2/7,5: outro agente, outras escolhas, e defeitos NOVOS que nenhuma regra pega ainda (rótulo do gráfico
colidindo, botão estourando o quadro no overshoot, toque caindo fora do botão, quadro vazio depois do mergulho com handoff
curto, texto-fantasma em crossfade, mão "clip-art"). A variação entre execuções do agente (±0,5) ainda é maior que o
ganho de cada rodada de correções. Para 9: fechar as classes de defeito de forma sistemática (regras por pixels), direção
criativa no guia (o que os avaliadores elogiaram: corte que liga gancho e produto, pergunta → resposta, payoff) e trocar a
mão ilustrada pelo celular 3D como padrão do herói.

## Rodada cega 4 (v1.1d, 10/10 ~11h50) — criador = agente especialista (diretor → montador → crítico visual)
Mesmo protocolo e avaliadores; motor da88b23 (worktree congelado). Material: `D:\Motionlabs-bench\results-v11d\`.
| | Motionlabs | Remotion | HyperFrames |
|---|---|---|---|
| saas — avaliador 1 | **8,7 (1º)** | 7,5 | 7,8 |
| saas — avaliador 2 | **8,5 (1º)** | 6,5 | 8,0 |
| app — avaliador 1 | 7,2 (3º) | **8,0** | 7,6 |
| app — avaliador 2 | 7,2 (2º) | **7,6** | 6,9 |
| **média das 4** | **7,90** | 7,40 | 7,58 |
| rodada 3 (agente único) | 7,55 | 7,40 | 7,38 |

**Leitura.** +0,35 sobre a rodada 3 e a melhor média desde a manhã da v1.1 (7,98). O saas deu o maior par de notas de
todas as rodadas (8,7/8,5, 1º nos dois): a ideia do diretor e as transições "de autor" foram exatamente o que os dois
avaliadores elogiaram. O app ficou em 7,2/7,2: identidade e copy premiadas, mas estático no depoimento e no final, mão
crua e tela vazia. O crítico interno acertou o saas (8,4 × 8,6) e superestimou o app (8,4 × 7,2): ele não pesou o
suficiente "trechos parados" e a mão. Custo ~6,5× tokens e ~4× tempo do agente único. Próximo: calibrar o crítico
(movimento contínuo e preenchimento do quadro como bloqueio), deixar o diretor proibir trechos parados > 1 s, e a mão
pedida no briefing — já ajustado no prompt do diretor.
