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
  gere de novo à vontade com outra semente/estilo); `settings.beat = { bpm, offset: 0 }` (grade exata, não estimada);
  `settings.loudness: -14` (se o projeto não tinha) e marcadores `"drop"` e `"final"`. `--no-add` só importa o asset.
- **Efeitos:** `motionlabs audio sfx <pasta> <tipo> --at <s> [--duration s] [--brightness 0–1] [--pitch semitons] [--seed N]`.
  Tipos: `whoosh` (passagem), `swoosh` (corte rápido), `pop` (algo aparece), `click` (toque/botão), `riser` (sobe até o
  drop/revelação), `impact` (pouso de logo, drop), `ding` (notificação). Com `--at`, entra como clipe `sfx` com
  `alignPeak`: **o pico cai em `--at`** — o riser termina ali, o whoosh passa por ali, impact/pop/click/ding atacam ali.
- **Sincronize com a trilha:** leia `settings.beat` e os marcadores; o drop e o acorde final são os momentos de
  impacto/revelação. Ex.: logo pousando no `final`, riser terminando no `drop`, whoosh em cada corte na batida.
- **Som que acompanha a imagem (automático):** `motionlabs audio sfx-auto <pasta>` põe um whoosh/swoosh em cada
  **transição com cobertura** (círculo, íris, barras… — o pico cai no corte) e um clique em cada **clique de cursor**
  (camadas `cursor` e cursores dentro de componentes, como `cta-button-click`), em volume baixo. Não duplica: onde já
  há um sfx (seu ou de uma rodada anterior) ele pula — rode de novo depois de mudar as cenas. `--dry-run` só lista;
  `--cuts` também põe um swoosh suave nos cortes secos. Rode **depois** de montar as cenas e as transições.
- **Cortes na batida:** `motionlabs audio beat-cuts <pasta>` propõe mover cada corte de cena para a batida mais perto
  de `settings.beat` (`--every beat|half|bar`); `--apply` grava. A duração do vídeo não muda (a última cena compensa),
  a cobertura e as saídas acompanham o corte e os sfx voltam para os seus momentos. Ordem boa:
  `audio music` → montar cenas → `audio beat-cuts --apply` → `audio sfx-auto`.
- **Node:** `musicAsset(pasta, { style, bpm, key, seed })` → `{ asset, clip, music: { bpm, drop, resolveAt, sections, lufs } }`;
  `sfxAsset(pasta, 'whoosh', { at: 4 })`; `sfxForTransitions(pasta)`, `beatCuts(pasta, { apply: true })`;
  puros (só amostras/planos): `generateMusic(…)`, `generateSfx(…)`, `planTransitionSfx(project)`, `planBeatCuts(project)`.
  **MCP:** `audio_generate { dir, kind: "music", style }`, `{ dir, kind: "sfx", sfx: "riser", at: 3.2 }`,
  `{ dir, kind: "sfx-auto" }` ou `{ dir, kind: "beat-cuts", apply: true }`.

```ts
import { musicAsset, sfxAsset } from 'motionlabs/node';
const { music } = musicAsset(dir, { style: 'tech', seed: 3 });           // 15 s, 124 BPM, drop/final marcados
sfxAsset(dir, 'riser', { at: music.drop });                               // a subida termina no drop
sfxAsset(dir, 'impact', { at: music.resolveAt, brightness: 0.3 });         // o logo pousa no acorde final
sfxAsset(dir, 'whoosh', { at: 4.4 });                                      // passagem no corte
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
