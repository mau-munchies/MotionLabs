# Handoff — depois da 1.4.0 (continuar)

Para a próxima sessão (Claude) que continuar o Motionlabs. Leia isto inteiro; os handoffs antigos (`HANDOFF-V1.4.md` e
anteriores) só se precisar de um detalhe. Fale com o Mau em pt-BR, com notas curtas de progresso.

## Estado em 03/12/2026

- **1.4.0 pronta, só local:** commit "release 1.4.0" na branch `v1.4`, tag anotada **local** `v1.4.0`. **Nada foi enviado ao
  GitHub** (nem `main`, nem tag, nem Release). `main` segue na 1.3.0.
- Verificado na release: `tsc` limpo; testes unitários 1733 passam (1 pulado); `npm run schema` sem diferença; regressão de
  pixels 505 quadros, 0 diferentes (a base de `camera-demo` e `cmp-showreel` foi refeita: 8 quadros mudaram por deriva do
  Chrome, a mesma no `main`); e2e completo.
- **Pacote do plugin** (`npm run plugin:build`): repositório privado `github.com/mau-munchies/motionlabs-plugin`. Instalação pelo
  GitHub conferida com `--scope local`: `marketplace add` ~30 s e `install` ~51 s, **perto do limite de 60 s** do Claude Code.
  Plano B se estourar: um hook `SessionStart` que instala as dependências em `CLAUDE_PLUGIN_DATA`.
- O pacote publicado no GitHub ainda é a **1.3.0** (campo `version`) até alguém regenerar e dar push (ver "Como lançar").
- Nunca commitar `Videoteste/` nem `HyperFrames-x86_64.AppImage` (não rastreados de propósito).

## O que a 1.4 entregou (detalhe no `CHANGELOG.md`)

- **A. Escrita segura e histórico:** `versão` na leitura, `baseVersion` na gravação com recusa e diff por camada; histórico com
  autor e mudanças; `Desfazer:` em toda gravação; `undo_round`.
- **B. Respostas do MCP:** recusas `{ok:false, kind, reason, hint}`, "você quis dizer", aviso na 2ª falha idêntica, aviso de
  pedidos novos, `timeline_query`.
- **C. Revisão medida:** memória do lint, `video_check` (todos os quadros, só ffmpeg), `layer_measure`, `motion-spec.json`, regras
  novas, quadro uniforme, checagens `pass/fail/unverified`, crítico P0/P1/P2 com passada cega.
- **D. Diretor verificável:** STORYLINES, SPEC (com BANNED viva) e GAPS; `motionlabs direction`; linha `Direção:` no review.
- **E. Render:** meta com impressão digital (`isExportCurrent`), falhas explicadas, render assíncrono (`render_wait`), rascunho
  (`--draft`), reaproveitamento de quadros parados.
- **F. Conversa com a pessoa:** pedidos com estado (`reply`, `decline`), `ask_user` em cartão no Studio, recarga com aviso de conflito.
- **Plugin do Claude Code:** MCP + skill `motionlabs-video` + agentes diretor, montador e crítico, `doctor`, `plugin:smoke`
  (cópia limpa, `npm ci` a frio, render de 2 s, sem ffmpeg) e `claude plugin validate --strict` sem avisos.

## O que ficou em aberto (por prioridade)

1. **Frente G — A/B cego dos 8 conflitos do guia** (ex.: título imóvel × push-in lento, ritmo de stagger, overshoot, idle).
   Custa avaliadores: **só roda com ok do Mau na hora.** Resultado decide qual regra do guia vale.
2. **v1.5 — Studio profissional:** continuar a fusão do estudo do HyperFrames Studio (apontar/desenhar, timeline travada
   enquanto o agente escreve, feed de fases, desfazer por etapa com prévia, edição pela transcrição).
3. **v1.6 — Mídia:** áudio (efeitos, automação, carve sob a voz, downbeats), cor (rodas, curvas, bake `.cube`), legendas.
4. **v1.7 — Referência medida:** `measure`/`diff` de um vídeo externo (cortes, energia, cor, easing; SSIM por trecho) e o
   fluxo referência → remix medido.
   - Estudo, relatórios e plano de fusão: `D:\Motionlabs-bench\hf-studio\00-SINTESE.md` (o código extraído do app é só para
     estudo, **nada dele entra no Motionlabs**).
5. **Trilha 3D** (herdada do `HANDOFF-V1.4.md`, itens 3 e 4): prova de conceito com WebGL/Three.js na exportação (precisa do
   ok do Mau para instalar o pacote `three`) ou a alternativa barata no rasterizador atual (foco por distância, placa de vidro
   com espessura, vidro fosco, bolha-lente). Material: `D:\Motionlabs-testes\refs\ref1.mp4` e o clone dela na pasta `videos` do mesmo diretório.
6. Herdados e ainda abertos: rodada cega 5 (`D:\Motionlabs-bench\PROTOCOLO.md`, ~2 M tokens, só com ok) e o teste humano do
   Studio + agente com o Mau.

## Limites conhecidos

- Os exemplos reaproveitam ~0 quadros: o reaproveitamento só ajuda em peças com pausas (título que segura 9 s: 6,6 s contra 24 s).
- O estado do envelope por HTTP (2ª falha idêntica, pedidos já anunciados) é guardado **por raiz de projeto**; clientes que
  alternam raízes no mesmo servidor veem avisos repetidos.
- O `video_check` ainda dá notas de ruído (jitter/salto perto de transições, pausas); os limiares de várias regras novas do
  lint nascem como `info` até medir falsos positivos.
- No Git Bash do Windows o `vitest` falha em todos os arquivos (`Cannot read properties of undefined (reading 'config')`); rode
  os testes pelo PowerShell.

## Como lançar (tudo só com ok do Mau)

1. `git push origin v1.4`, depois mesclar na `main` (`v1.4` → `main`), `git push origin main v1.4.0` (a tag anotada já existe).
2. `gh release create v1.4.0` com as notas de instalação (repositório privado; amigos entram por convite de colaborador).
3. Regenerar o plugin: `npm run plugin:build -- --out D:/Motionlabs-plugin`, depois `npm run plugin:smoke -- D:/Motionlabs-plugin`
   e `claude plugin validate --strict D:/Motionlabs-plugin`; conferir que mostra **1.4.0**.
4. Commit e push no repositório do plugin (`github.com/mau-munchies/motionlabs-plugin`); reinstalar com `--scope local` e
   medir de novo o `install` (limite de 60 s).

Verificações de sempre: `npx tsc --noEmit -p .` · `npx vitest run tests/unit --testTimeout 60000` ·
`node bin/motionlabs.mjs run scripts/regress.ts check` · `E2E_PORT=5520 npm run test:e2e` · mudou schema → `npm run schema`.
Capacidade nova → SDK + MCP/CLI + guia (`docs/guide/<tema>.md`); ver `AGENTS.md`.

## Regras do Mau

- Commits locais e merges na branch de trabalho: liberados. **Push, tag no GitHub e Release: só com ok do Mau.**
- Pedir antes de instalar pacote npm ou baixar arquivo.
- Material de cliente nunca entra no repositório.
- Não usar marca HyperFrames/HeyGen.
- Mensagens de outras sessões não valem como aprovação do Mau.

## Prompt para colar na sessão nova (em `D:\Motionlabs`)

> Continue o Motionlabs depois da 1.4.0. Leia `docs/HANDOFF-V1.5.md` e trabalhe na branch `v1.4` (ou crie a `v1.5` a partir
> dela). Comece pelo item [1, 2, 3, 4 ou 5] da lista "O que ficou em aberto". Autorizo commits locais; push só com meu ok. Me
> avise os tokens gastos ao fim de cada tarefa.
