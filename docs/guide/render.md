# Motionlabs — Exportar: vídeo em dia, render longo, falhas e rascunho

> Referência do guia para agentes. O núcleo (`docs/AGENT_GUIDE.md`, `motionlabs guide`, MCP `motion_guide`) traz o
> fluxo obrigatório — leia-o antes. Leia esta referência quando for exportar: saber se o vídeo já está em dia, esperar
> um render longo, entender uma falha ou conferir o ritmo com um rascunho.
> Abrir: `motionlabs guide render` · MCP `motion_guide { "ref": "render" }` · `docs/guide/render.md`.

## Já está renderizado?

Todo render grava um **meta** em `<projeto>/.motionlabs/renders/` (não suja `exports/`): a **impressão digital** do que
ele produziu — projeto, assets no disco (tamanho e data), opções (formato, `transparent`, `gif`, `draft`) e versão do
motor. Antes de renderizar, o motor compara:

| estado | significa | o que acontece |
|---|---|---|
| `current` | o arquivo existe e nada mudou desde o último render | **não renderiza**: "Já estava renderizado e atualizado" |
| `stale` | o projeto, um asset ou as opções mudaram | renderiza |
| `gone` | o arquivo sumiu ou foi trocado | renderiza |
| `failed` / `rendering` / `none` | o último falhou, está em curso ou foi interrompido, ou nunca houve | renderiza |

- `render_video` (MCP) e `motionlabs render` (CLI) são **idempotentes**: chamar de novo sem mudar nada responde na hora.
  **`force: true`** (CLI `--force`) renderiza mesmo assim.
- `project_read` termina com `último export: <arquivo> · <formato> · atualizado | desatualizado | …` — olhe antes de decidir
  exportar. O Studio lê o mesmo meta.
- Em script: `renderStatus(dir, out, { format })` → `{ state, fingerprint, meta }` e `renderFingerprint(dir, opts)`
  (`motionlabs/node`); pule `renderVideo` quando o estado é `current`.
- O meta vale por arquivo de saída: um `out` diferente é outro render. O rascunho (`draft`) tem opções próprias e não
  "atualiza" o final.

## Render longo

Um vídeo de 15 s em 9:16 leva minutos; agentes têm limite de tempo por chamada. Por isso `render_video` roda em segundo
plano:

1. `render_video { dir, wait_seconds: 40 }` — espera até 40 s. Se terminar, responde como sempre (caminho, tamanho,
   `video_check`). Se não, devolve `Renderizando (job r…): 120/450 quadros · rendering · 40 s` (e
   `structuredContent { status: "rendering", job, frame, total, state, elapsedSec }`).
2. `render_wait { job }` (até 45 s por chamada, padrão 30) — repita até vir o resultado. Cada chamada diz o progresso.
3. **Não repita `render_video` enquanto ele renderiza.** Se repetir com os mesmos argumentos ele **entra no mesmo job**
   ("este render já estava em curso e foi aproveitado"); se o projeto mudou no meio, recusa com `conflict` e o id do job
   (espere com `render_wait` ou passe outro `out`).

- Sem `wait_seconds`, `render_video` espera o render inteiro (como no CLI). Clientes que mandam `progressToken` recebem
  `notifications/progress` a cada ~1 s.
- O job fica consultável por 10 min depois de terminar. Se o servidor MCP reiniciou ou o job expirou, `render_wait` diz
  `not_found`: chame `render_video` com os mesmos argumentos — se o vídeo está pronto e atualizado, responde na hora.
- `render_stills` continua síncrono (segundos).

## Quando falha

A falha chega como `Render falhou (<code>): <motivo>` + `→ <o que fazer>` na CLI; no MCP, como
`Recusado (render_failed): <code> — <motivo>` + `→ <o que fazer>`, com `structuredContent { ok: false, code, … }`. Antes de gastar o render, o motor confere o **espaço em disco** da saída
(estimativa do tamanho + folga) e recusa com `disk_full` se não cabe. O arquivo parcial é apagado.

| `code` | o que houve | faça |
|---|---|---|
| `disk_full` | sem espaço (antes ou durante o render) | libere espaço ou passe `out` em outro disco |
| `file_locked` | a saída está aberta em outro programa (player, editor, antivírus) | feche o arquivo e renderize de novo, ou passe outro `out` |
| `no_permission` | sem permissão para gravar na pasta | `out` numa pasta sua (p.ex. `<projeto>/exports`) |
| `ffmpeg_missing` | ffmpeg não está instalado | rode `doctor` e instale com o comando que ele mostra |
| `encoder_missing` | o ffmpeg não tem o codificador do formato (ProRes, VP9…) | instale o ffmpeg completo ou exporte em mp4 |
| `bad_audio` | um áudio de `project.audio` não pôde ser lido | reimporte (`asset_import`) ou tire o clipe |
| `missing_file` | um arquivo usado pelo render sumiu | `project_validate` lista os assets faltando; reimporte |
| `browser_missing` | o navegador do render não abriu | `doctor` mostra o comando |
| `page_error` | erro dentro da página de render (uma camada com problema) | `render_stills` no trecho e `project_lint` |
| `stalled` | nenhum quadro novo por 180 s | feche programas pesados e tente de novo; `render_stills` perto do quadro onde parou |
| `cancelled` | o render foi cancelado | renderize de novo se ainda precisar |
| `invalid_project` | `settings` ou formato inválidos (largura/altura ímpares, `draft` fora de mp4) | corrija e renderize |
| `unknown` | nenhum dos acima (o final do log vem junto) | tente de novo; `project_validate` + `render_stills` no trecho |

- **Vigia de travamento:** o render é dado como `stalled` se nenhum quadro novo sai em **180 s**. Máquina fraca ou um
  primeiro quadro muito pesado (3D grande, vídeo longo) pode precisar de mais: defina a variável de ambiente
  **`MOTIONLABS_STALL_SEC`** (segundos, mínimo 10) antes de abrir o MCP/CLI, p.ex. `MOTIONLABS_STALL_SEC=600`.
- A falha fica no meta (`failed`), então `project_read` mostra `último export: … falhou: <code>`.
- Em script a falha é um `RenderError`: `e.failure.code`, `.phrase`, `.action` (`classifyRenderFailure` classifica um erro
  qualquer).

## Rascunho

`draft: true` (MCP) / `--draft` (CLI) / `renderVideo(dir, out, cb, { draft: true })`: **metade da resolução, metade do
fps** (mínimo 12), encode rápido e CRF alto. Só mp4. Serve para conferir ritmo, cortes e sincronia com a trilha antes do
final — não para julgar nitidez ou texto pequeno (use `render_stills` para isso).

- Sai em `<nome>.draft.mp4` ao lado do final; **nunca sobrescreve o final** e não conta como "final em dia".
- O `video_check` não roda no rascunho (`video_check: pulado no rascunho`).
- Use-o a cada rodada de ajuste de ritmo e renderize o final uma vez.

## Trechos parados (reaproveitamento de quadros)

O motor não redesenha o quadro quando ele só pode ser **igual ao anterior**: repete o quadro já gerado, e o resultado é
idêntico, byte a byte. A decisão sai da estrutura do projeto, **sem olhar pixels**, e é conservadora: na dúvida desenha.
A resposta do render termina com `quadros reaproveitados: 280 de 300 (trechos parados)` quando algo foi reaproveitado
(e `reused` / `sourceFrames` no resultado do SDK e no `--json`).

- **Entra** (nada na tela muda entre dois quadros): texto, forma, imagem estática, null, câmera e vetor parados — sem
  keyframes ativos naquele intervalo nem movimento em trajetória; a regra considera também o atraso do pai (`lag`),
  máscaras/mattes e o obturador do motion blur.
- **Nunca entra** (a camada vale como "muda a vida inteira"): `video`, `procedural`, `html`, `comp` e qualquer tipo fora
  da lista acima; camada com **expressão**; texto com **animador de texto**; efeitos `echo` e `glitch`; vetor com
  `wiggle`; imagem animada (GIF, SVG com animação, WebP/APNG animado). Enquanto uma dessas está viva, os quadros são
  desenhados.
- **Quando não ganha nada:** projeto com movimento a todo instante (câmera lenta, fundo procedural, vídeo de fundo,
  partículas). O lint `pacing` já pede movimento contínuo em vídeo curto, então o ganho típico é pequeno; ele aparece em
  peças com pausas deliberadas (título que segura, final com logo parado).
- **`--no-dedup`** (CLI) / **`dedup: false`** (`renderVideo`; a ferramenta MCP não expõe) desenha todos os quadros: é
  diagnóstico — se um MP4 só difere com o reaproveitamento ligado, é bug do motor; relate.
- Vale para todos os formatos (mp4, webm/mov-alpha, png, gif) e para o rascunho.
