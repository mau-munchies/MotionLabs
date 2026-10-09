# Motionlabs — instruções para agentes que trabalham NESTE repositório

Motor de vídeo de motion design: `project.json` → MP4. Para *usar* o motor em outro projeto, veja `docs/INTEGRATION.md`.

- Mapa: `src/model` (schema zod, interpolação, easing, animador de texto — puro e testado), `src/render` (renderFrame em Canvas 2D,
  usado pelo preview e pelo export), `src/editor` (React), `src/render-page` (página headless do export/stills),
  `server` (Express + Vite middleware + exporter ffmpeg), `src/node` (I/O e engine), `src/sdk` (builders), `cli`, `mcp`.
- Regra central: a saída de `renderFrame` depende só de `(project, tempo)` — nada de `Date.now()`, random sem seed ou estado acumulado.
- Mudou o schema? Rode `npm run schema` (regenera `docs/project.schema.json`) e reinicie qualquer `motionlabs studio`/`mcp` aberto
  (servidores antigos descartam campos novos ao abrir projetos).
- Antes de concluir: `npm run typecheck`, `npm test`, `npm run test:e2e` (precisa de ffmpeg e Chrome/Edge).
- Novas capacidades para agentes entram em três lugares: SDK, ferramenta MCP/CLI quando fizer sentido, e o guia: o detalhe vai
  na referência do tema (`docs/guide/<tema>.md`); o núcleo (`docs/AGENT_GUIDE.md`, ≤ 15 mil tokens, lido inteiro) só ganha
  uma linha quando muda o fluxo ou uma regra de qualidade — mantenha o índice de referências em dia.
