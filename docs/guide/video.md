# Motionlabs — Vídeo como camada e edição

> Referência do guia para agentes. O núcleo (`docs/AGENT_GUIDE.md`, `motionlabs guide`, MCP `motion_guide`) traz o
> fluxo obrigatório, as regras de qualidade e o formato essencial — leia-o antes. Leia esta referência quando for usar clipes de vídeo, cortar/ripple/slip e transições entre clipes.
> Abrir: `motionlabs guide video` · MCP `motion_guide { "ref": "video" }` · `docs/guide/video.md`.

## Vídeo como camada (`video`)

Clipes de vídeo (MP4, MOV, M4V, WebM) entram como camada, com corte, velocidade, loop, time remap e o **áudio do clipe no MP4**.

1. **Importe**: `motionlabs assets <pasta> clipe.mp4` / `asset_import` / arrastar no editor. O asset traz `width`, `height`,
   `fps`, `duration` e `hasAudio` (ffprobe), e os frames são extraídos uma vez para `<pasta>/.cache/video/` (na fps do clipe).
2. **Camada**:
   ```jsonc
   { "id": "ly_v", "type": "video", "x": 540, "y": 960, /* …campos comuns */ "start": 0, "duration": 4,
     "props": { "assetId": "as_…", "width": 1080, "height": 608, "trimIn": 1.5, "playbackRate": 1, "loop": false,
                "volume": 1, "muted": false, "time": 0 } }
   ```
   SDK: `layer.video(asset, { width: 1080, trimIn: 1.5 })` (tamanho como `layer.image`, `cover` para preencher o quadro;
   sem `duration`, dura o que resta do clipe).
- Instante mostrado = `trimIn + tempo da camada × playbackRate` (frame `floor(t × fps)` do clipe); `loop` repete o trecho a
  partir de `trimIn`; depois do fim (sem loop) o último frame fica parado.
- **Time remap**: keyframes em `"props.time"` (segundos do clipe) mandam no instante — congelar, câmera lenta com easing, rever.
- **Áudio**: o do clipe vai para o MP4 com `volume` (e `atempo` quando `playbackRate` ≠ 1), alinhado ao início da camada.
  Com `loop`, o trecho do áudio se repete junto com a imagem. Fica de fora com `muted`, com time remap e em vídeos dentro de composições (o render e o lint avisam). Junta-se à trilha (`project.audio`).
- Tudo o que vale para camadas vale aqui: máscaras, mattes, efeitos, blend, câmera, parenting, motion blur.
- Vídeo em tela cheia: `layer.video(asset, { cover: { width: W, height: H }, x: W / 2, y: H / 2 })`; para um "card" de vídeo,
  combine com `mask.rect(…, { roundness })` e sombra.
- Exemplo: `projects/video-demo.motion`.

### Edição (cortar, ripple, slip, transições entre clipes)

Operações de NLE — as mesmas no editor, no SDK e no MCP/CLI (`timeline_edit` / `motionlabs edit <pasta> <op>`):

| operação | o que faz |
|---|---|
| `split` (`layer`, `at` em s da cena) | divide a camada em duas no instante; a 2ª continua **exatamente** de onde a 1ª parou: keyframes, trajetória e morphs cortados e re-temporizados; vídeo começa mais adiante no clipe (`trimIn + at × playbackRate`); comp/procedural continuam via time remap; texto: entrada fica na 1ª parte, saída na 2ª |
| `delete` (`layer`, `ripple` padrão true) | remove; com ripple o que vinha depois é puxado e a cena (e as camadas de cena inteira) encurta |
| `close_gap` (`at`) | fecha o vão vazio (sem clipe na tela, fundos à parte) em volta de `at` |
| `slip` (`layer`, `delta` s do clipe) | vídeo: muda o trecho mostrado (`trimIn`) sem mover a barra |
| `transition` (`layer` = clipe que sai, `next` opcional, `kind`, `duration`) | `crossfade` (o próximo sobrepõe o fim e aparece por cima), `dip` (escurece até `color` e o próximo nasce dela — camada de cor entre os dois), `whip` (sai voando, o próximo chega do outro lado, com motion blur), `cut` (encosta) |
| `cut_on_beat` (`layer`, `division`) | roll edit: leva o corte entre este clipe e o seguinte para a batida mais próxima (`settings.beat`); o próximo continua mostrando o mesmo conteúdo no mesmo instante |

SDK (antes do projeto existir):
```ts
scene('Edição', 9, sequence([
  layer.video(a, { cover: { width: W, height: H }, x: W / 2, y: H / 2, duration: 4 }),
  layer.video(b, { cover: { width: W, height: H }, x: W / 2, y: H / 2, trimIn: 6, duration: 3.5 }),
], { transition: 'crossfade', duration: 0.5 }));          // coloca um depois do outro com a transição
const [antes, depois] = split(layer.video(a, { width: W, duration: 6 }), 2.5);   // corta uma spec
```
Projeto já montado (ou `p = project(...)`): `splitInScene(scene, id, t)`, `deleteLayer(scene, id)`, `closeGap(scene, t)`,
`slipVideo(layer, delta, duração do clipe)`, `transition(scene, idA, idB, { kind })`, `cutOnBeat(scene, idA, idB, t => snapToBeat(t, grade))`.
Receitas de catálogo equivalentes (`motion_apply` com `layer` = clipe que sai): `clip-crossfade`, `dip-to-black`, `whip-cut`, `cut-on-beat`.

Editor: **Ctrl+Shift+D** divide a camada selecionada no cursor; seção **Edição** do inspetor (dividir, excluir com ripple, fechar vão,
transição para o próximo clipe); **Alt+arrastar** a barra de um vídeo na timeline = slip.
