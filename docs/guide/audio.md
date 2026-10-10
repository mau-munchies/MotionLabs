# Motionlabs — Áudio e batida

> Referência do guia para agentes. O núcleo (`docs/AGENT_GUIDE.md`, `motionlabs guide`, MCP `motion_guide`) traz o
> fluxo obrigatório, as regras de qualidade e o formato essencial — leia-o antes. Leia esta referência quando for trilha, voz, efeitos sonoros, ducking, loudness e grade de batidas (BPM, cortes na batida).
> Abrir: `motionlabs guide audio` · MCP `motion_guide { "ref": "audio" }` · `docs/guide/audio.md`.

## Trilha e efeitos sintetizados (sem licença)

Sem arquivo de música? O motor **sintetiza** trilha e efeitos: sem download, sem licença de terceiros, determinístico
(mesma semente = mesmo arquivo). Não entregue vídeo mudo, nem use `synthBeat` (é só para testes).

- **Trilha:** `motionlabs audio music <pasta> --style tech [--bpm 124] [--key "A minor"] [--seed 3] [--duration s]`
  (padrão: a duração do projeto). Estilos (`motionlabs audio styles` lista BPM/tonalidade/uso):
  `lofi` (82, calmo, depoimento) · `tech` (124, SaaS/app) · `corporate` (108, institucional) · `trap` (140, moda/esporte/hype)
  · `cinematic` (90, tenso → resolve; trailer, revelação). Estrutura: intro de 1–2 compassos, **drop** (com riser antes),
  e um **acorde final na tônica** numa batida ≥ 1,1 s antes do fim, com a cauda soando até o último quadro. −14 LUFS, pico ≤ −1 dBTP.
- **O que entra no projeto:** o WAV em `assets/` (`trilha-…wav`); um clipe `role: "music"` (substitui a trilha gerada antes —
  gere de novo à vontade com outra semente/estilo); `settings.beat = { bpm, offset }` (grade exata, não estimada);
  `settings.loudness: -14` (se o projeto não tinha) e marcadores `"drop"` e `"final"`. `--no-add` só importa o asset.
- **Efeitos:** `motionlabs audio sfx <pasta> <tipo> --at <s> [--duration s] [--brightness 0–1] [--pitch semitons] [--seed N]`.
  Tipos: `whoosh` (passagem), `swoosh` (corte rápido), `pop` (algo aparece), `click` (toque/botão), `riser` (sobe até o
  drop/revelação), `impact` (pouso de logo, drop), `ding` (notificação). Com `--at`, entra como clipe `sfx` com
  `alignPeak`: **o pico cai em `--at`** — o riser termina ali, o whoosh passa por ali, impact/pop/click/ding atacam ali.
- **A batida que bate com a imagem:** `--drop-at scene:<id>` põe o **drop** (crash + groove inteiro) no início da cena
  da revelação do produto, e `--resolve-at scene:<id>` põe o **acorde final** no início da cena de CTA (também aceitam
  segundos, o nome da cena ou o número dela a partir de 1). A grade se desloca para um compasso começar no drop (antes
  dele, uma anacruse curta); com os dois, o BPM se ajusta dentro da faixa do estilo para caber um número inteiro de
  batidas entre eles, com compassos inteiros quando dá (ex.: revelação em 2,6 s e CTA em 8,6 s → tech a 120 BPM).
  `settings.beat.offset` guarda o deslocamento. O ataque cai no segundo pedido (±1 quadro, medido). Use isso para
  qualquer vídeo de produto: `motionlabs audio music <pasta> --style tech --drop-at scene:produto --resolve-at scene:cta`.
- **Sincronize com a trilha:** leia `settings.beat` e os marcadores; o drop e o acorde final são os momentos de
  impacto/revelação. Ex.: logo pousando no `final`, riser terminando no `drop`, whoosh em cada corte na batida.
- **Som que acompanha a imagem (automático):** `motionlabs audio sfx-auto <pasta>` põe um whoosh/swoosh em cada
  **transição com cobertura** (círculo, íris, barras… — o pico cai no corte) e um clique em cada **clique de cursor**
  (camadas `cursor` e cursores dentro de componentes, como `cta-button-click`), em volume baixo. Não duplica: onde já
  há um sfx (seu ou de uma rodada anterior) ele pula — rode de novo depois de mudar as cenas. `--dry-run` só lista;
  `--cuts` também põe um swoosh suave nos cortes secos. `--reveal scene:<id>` acrescenta um **impacto suave** na
  revelação do produto, por cima do whoosh daquele corte (`--reveal-style riser-hit`: uma subida que culmina no
  impacto; se a trilha já tem o drop ali, prefira só `hit`). Rode **depois** de montar as cenas e as transições.
- **Cortes na batida:** `motionlabs audio beat-cuts <pasta>` propõe mover cada corte de cena para a batida mais perto
  de `settings.beat` (`--every beat|half|bar`); `--apply` grava. **Ele muda a duração das cenas** (o total do vídeo não
  muda): a cobertura e as saídas acompanham o corte e os sfx voltam para os seus momentos. Ele **nunca encurta uma cena
  abaixo do tempo de leitura** do maior texto dela (a conta do lint: 0,4 s + 0,05 s por letra) — nem a cena que compensa:
  o corte vai para a outra batida vizinha, ou fica (`--ignore-reading` desliga). `--keep cta,3` (ids, nomes ou números a
  partir de 1) é para a exceção — uma cena que não pode mudar nada: ela não muda de duração, e quem compensa é a última
  cena não protegida. A saída (e o retorno `scenes`) traz a **tabela de
  início/duração novos** de cada cena — use esses tempos, não precisa reler o projeto. Cortes que já caem na grade
  (os do `--drop-at`/`--resolve-at`) ficam onde estão. **Rode beat-cuts ANTES do review final.**
- **O BPM antes do projeto:** `musicPlan({ style, duration, bpm?, key?, seed?, dropAt?, resolveAt? })` (Node; CLI
  `motionlabs audio plan --style tech --duration 15`; MCP `{ kind: "plan", duration }`) não gera nem grava nada e devolve
  `{ bpm, beat, barSec, offset, drop, resolveAt, sections }` — **os mesmos** que o `musicAsset` vai usar com as mesmas
  opções. Dimensione as cenas em batidas/compassos com ele (nada de `60/124` à mão). Com `dropAt`/`resolveAt`, passe ao
  plano os segundos que as cenas terão (o `'scene:<id>'` do musicAsset resolve para esses mesmos segundos).
- **Ordem boa:** `musicPlan` → montar as cenas com `beat`/`barSec` → `writeProject` → `musicAsset` (mesmas opções) →
  `beatCuts({ apply: true })` → `sfxForTransitions` → review. Na CLI: `audio plan` → montar → `audio music` (mesmas
  opções) → `audio beat-cuts --apply` → `audio sfx-auto` → review.
- **Node:** `musicAsset(pasta, { style, bpm, key, seed, dropAt, resolveAt })` → `{ asset, clip, music: { bpm, offset, drop,
  resolveAt, sections, lufs } }` (`dropAt`/`resolveAt`: segundos ou `'scene:<id>'`); `sfxAsset(pasta, 'whoosh', { at: 4 })`;
  `sfxForTransitions(pasta, { reveal: 'scene:produto', revealStyle: 'hit' })`; `beatCuts(pasta, { apply: true, keep: ['cta'] })`
  → `{ cuts, durations, scenes: [{ scene, id, name, start, duration, changed, kept }], notes }`;
  puros (só amostras/planos): `musicPlan(…)`, `generateMusic(…)`, `generateSfx(…)`, `planTransitionSfx(project)`, `planBeatCuts(project)`.
  **MCP:** `audio_generate { dir, kind: "music", style, dropAt: "scene:produto", resolveAt: "scene:cta" }`,
  `{ dir, kind: "sfx", sfx: "riser", at: 3.2 }`, `{ dir, kind: "sfx-auto", reveal: "scene:produto" }` ou
  `{ dir, kind: "beat-cuts", apply: true, keep: ["cta"] }`.

```ts
import { beatCuts, musicAsset, musicPlan, sfxAsset, sfxForTransitions, writeProject } from 'motionlabs/node';
import { project, scene } from 'motionlabs/sdk';
const music = { style: 'tech', dropAt: 2 * 1.935, resolveAt: 6 * 1.935 } as const;  // revelação e CTA nos compassos 2 e 6
const plan = musicPlan({ ...music, duration: 15 });                         // bpm ≈ 124, beat ≈ 0,484 s, barSec ≈ 1,935 s
const bar = plan.barSec;
writeProject(dir, project({ name: 'pauta', aspect: '9:16', scenes: [
  scene('Gancho', 2 * bar, [/* … */]), scene('Produto', 4 * bar, [/* … */]), scene('CTA', 15 - 6 * bar, [/* … */]),
] }));
musicAsset(dir, music);                                                     // a mesma grade do plano; drop e final nos cortes
const { scenes } = beatCuts(dir, { apply: true });                          // tempos novos de cada cena (respeita a leitura)
sfxForTransitions(dir, { reveal: plan.drop });                              // whooshes + impacto suave na revelação
sfxAsset(dir, 'ding', { at: scenes[2].start + 1.2 });                       // um som num tempo da tabela nova
```

## Áudio e batida (trilha sonora, grade de BPM)

**Referência completa da SDK** (todas as funções, opções e exemplos): [`docs/SDK.md`](SDK.md).

1. **Importe a trilha** (MP3, WAV, M4A, AAC, OGG, FLAC): `motionlabs assets <pasta> trilha.mp3` (ou arraste no editor).
   Na importação o Motionlabs mede a duração e analisa o áudio: **BPM, 1º tempo e envelope de volume** ficam em
   `assets/<arquivo>.analysis.json`. Refaça ou grave a grade no projeto com `motionlabs audio analyze <pasta> --set-beat`.
   Confira `hasBeat`: com `false` (silêncio, drone, trecho curto — menos de ~4 batidas) **não existe grade**; `bpm`/`offset`
   são só um palpite e `--set-beat` não grava nada. `confidence` (0–1) mede quantos ataques caem na grade e quantas batidas
   têm ataque; abaixo de 0,3 = sem batida. Arquivo que não é áudio de verdade é recusado na importação.
2. **Coloque na trilha do projeto** — `project.audio` (tocada no editor e mixada no MP4):
   ```jsonc
   "audio": [{ "id": "au1", "assetId": "as_…", "start": 0, "offset": 0, "volume": 1, "fadeIn": 0.5, "fadeOut": 1 }],
   "settings": { …, "beat": { "bpm": 124, "offset": 0.3, "beatsPerBar": 4 } },
   "markers": [{ "id": "m1", "time": 8.0, "label": "drop" }]
   ```
   `start` = segundo do vídeo onde começa; `offset` = corta o início do arquivo; `duration` opcional. Sem `project.audio` o MP4 sai sem áudio.
3. **Sincronize com a batida.** A batida *n* cai em `offset + n × 60/bpm` segundos (tempo do projeto). No SDK:
   ```ts
   const grid = { bpm: 124, offset: 0.3, beatsPerBar: 4 };
   layer.text('DROP', { x: 540, y: 960, start: beat(16, grid) });                    // entra na 16ª batida
   layer.text('BOOM', { x: 540, y: 960, keys: beatPulse(grid, { to: 8, peak: 1.15 }) }); // pulsa em cada batida
   // particles.burst é UMA explosão no início da camada → uma camada por batida:
   onBeats(grid, { to: 8, every: 2, nudge: -1 / 30 }).map((t) =>
     layer.procedural('particles.burst', { x: 540, y: 960, width: 1080, height: 1080, start: t, duration: 1.2 }));
   // ondas de áudio com o volume real: envelopeValues(analysis, { from: 0, duration: 4 }) → params.values do audio.waveform
   ```
   Keyframes são relativos ao início da camada: em camadas que não começam em 0, passe `layerStart` para `onBeats`/`beatPulse`.
   *Dica de ritmo:* cortes e impactos 1 frame **antes** da batida (`nudge: -1/30`) parecem mais "no tempo".
4. **No editor**: a trilha toca junto com o playhead; a linha do tempo mostra as batidas (compassos mais fortes) e o
   botão **♩ BPM** liga o ímã — keyframes e camadas grudam na batida quando chegam perto.
5. **Mixagem** (no MP4; o editor toca volume animado e ducking também):
   ```jsonc
   "audio": [
     { "id": "mus", "assetId": "as_musica", "role": "music", "volume": 0.9,
       "keyframes": { "volume": [{ "id": "k1", "time": 0, "value": 0.2, "easing": { "type": "linear" } }, { "id": "k2", "time": 2, "value": 1 }] } },
     { "id": "loc", "assetId": "as_locucao", "role": "voice", "start": 1.5 },
     { "id": "whoosh", "assetId": "as_whoosh", "role": "sfx", "start": 4.0, "alignPeak": true }
   ],
   "audioMix": { "ducking": { "amount": -10, "attack": 0.08, "release": 0.35 } },
   "settings": { …, "loudness": -14 }
   ```
   - `role`: `music` (padrão), `voice`, `sfx`. Com `audioMix.ducking`, a **música abaixa** `amount` dB (padrão −10)
     enquanto qualquer `voice`/`sfx` **soa** — começa a descer `attack` s antes e volta em `release` s depois. A janela é
     o trecho do arquivo que soa de verdade (RMS da análise do áudio ≥ −20 dB do pico): um whoosh com cauda silenciosa
     abaixa a música só em volta do som. Sem análise possível, vale o clipe inteiro. O preview do editor usa o clipe
     inteiro (só o MP4 recorta).
   - `keyframes.volume`: volume animado (ganho linear, mesmo easing das camadas) em **segundos do clipe** (0 = quando ele
     começa a tocar); substitui `volume`. Fades (`fadeIn`/`fadeOut`) continuam valendo por cima.
   - `alignPeak: true` (sfx): o **momento mais alto** do som cai exatamente em `start` (o whoosh/impacto no corte) — usa a
     análise do áudio (`motionlabs audio analyze`; sem ela o export analisa na hora).
   - `settings.loudness: -14`: normaliza o áudio exportado para −14 LUFS (Reels/YouTube; −16 podcast) em duas passadas
     (loudnorm); o render imprime `Loudness: alvo −14 LUFS · mixagem X → arquivo Y`.
   - SDK: `audioTrack(asset, { role: 'voice', start: 1.5 })`, `audioTrack(m, { keys: { volume: [kf(0, 0.2), kf(2, 1)] } })`,
     `audioTrack(w, { role: 'sfx', start: 4, alignPeak: true })`, `project({ …, audioMix: { ducking: {} }, loudness: -14 })`.
