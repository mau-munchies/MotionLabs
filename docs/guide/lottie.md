# Motionlabs — Lottie (importar e exportar)

> Referência do guia para agentes. O núcleo (`docs/AGENT_GUIDE.md`, `motionlabs guide`, MCP `motion_guide`) traz o
> fluxo obrigatório, as regras de qualidade e o formato essencial — leia-o antes. Leia esta referência quando for importar uma animação Lottie ou exportar o projeto como Lottie.
> Abrir: `motionlabs guide lottie` · MCP `motion_guide { "ref": "lottie" }` · `docs/guide/lottie.md`.

## Lottie (importar e exportar)

**Exportar** (o caminho inverso da importação): `motionlabs lottie export <pasta> [saida.json | saida.lottie | saida.zip] [--scene N] [--no-background] [--no-embed]`
(`.lottie` = dotLottie, um zip com manifest + a animação; `.zip` = o JSON com `images/` e `fonts/` ao lado)
ou, no Node, `exportLottie(pasta, saida)` / `projectToLottie(project)` (este é puro e roda no navegador). A saída lista
**o que não mapeou** — leia antes de entregar o arquivo. Imagens embutidas vão reduzidas a 2× o tamanho desenhado;
JSON acima de 5 MB gera aviso. `--no-embed` copia imagens e fontes para `images/` e `fonts/` ao lado do JSON
(publique as pastas junto).

- **Exato:** camadas `vector` (formas, caminhos com morph de mesmo nº de vértices, preenchimento/contorno/gradientes,
  trim, cantos, pucker, twist, zig zag, repetidor, grupos), `shape`, `null`, imagem (embutida em base64), precomps
  (`comp` e componentes, com remapeamento de tempo/loop), transformações com keyframes e easing bezier
  (linear, ease*, cubicBezier, hold), trajetórias curvas (motionPath + auto-orient), parentesco, máscaras, track
  mattes, blend modes, blur/sombra/tint e a câmera (vira um null por valor de parallax).
- **Assado quadro a quadro** (exato nos quadros): expressões (wiggle, oscillate, loop, link…), easing `spring`,
  valores que combinam várias propriedades animadas e morphs com nº de vértices diferente.
- **Texto** vira camada de texto do Lottie com a **fonte embutida** (a do projeto, ou a Inter padrão) — o player
  desenha a fonte certa sem tê-la instalada (`--no-embed` desliga). Animação por letra/palavra (`animate`) e texto em
  caminho **não** são exportados; texto alinhado à esquerda/direita é posicionado por estimativa de largura.
- **Sem equivalente** (viram null ou somem, sempre avisados): procedurais, vídeo, cursor, glow, colorAdjust, echo,
  motion blur, trilha sonora. Twist e wiggle de vértices (que os players não têm) viram a geometria assada.
- Conferido no player de verdade (lottie-web, renderer SVG): formas, câmera/parallax, precomps, repetidor e texto
  saem iguais ao nosso render; efeitos de camada (blur, sombra) só aparecem no renderer SVG do lottie-web.
- Conferir: `node bin/motionlabs.mjs run scripts/lottie-roundtrip.ts <saida> <projeto.motion>…` exporta, importa de
  volta com o importador e compara os pixels (PSNR por quadro + folhas de contato original/volta);
  `scripts/lottie-player-check.ts <saida> svg <projeto.motion>…` toca o arquivo no lottie-web (precisa de rede) e
  compara com o nosso render.

**Importar:** `lottieToScene(arquivo.json | arquivo.lottie)` / `lottieToLayers` (Node) — formas, nulls, sólidos,
precomps, máscaras, mattes, efeitos simples e texto (1º documento de texto; fonte por nome).

**No editor:** arraste um `.json`/`.lottie` (ou Importar) → as camadas entram por cima da cena atual, ajustadas ao
quadro; o que não importou aparece no status. Exportar → **Lottie** (`.json` embutido, `.zip` com `images/` e
`fonts/`, ou `.lottie`), com a lista do que não mapeou antes do download.
