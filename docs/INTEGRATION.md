# Plugar o Motionlabs em qualquer projeto e qualquer agente

## 1. Instalar no projeto (uma vez)

```bash
# dentro do projeto que vai produzir vídeos
npm i -D "file:D:/Motionlabs"          # ou: npm i -D git+https://<seu-repo>/motionlabs.git
npx motionlabs setup                    # pluga tudo (veja abaixo) — pode rodar de novo, é idempotente
```

Requisitos da máquina: Node 20.11+, ffmpeg no PATH, Chrome/Edge instalado (ou `npx playwright install chromium`).

`motionlabs setup` faz, no projeto:

| Arquivo | Para |
|---|---|
| `.mcp.json` | Claude Code (escopo do projeto) — servidor MCP `motionlabs` |
| `.claude/skills/motionlabs-video/SKILL.md` | Claude Code — skill que dispara em pedidos de vídeo |
| `.cursor/mcp.json` | Cursor |
| `AGENTS.md` (+ `CLAUDE.md` se existir) | instruções para qualquer agente (Codex, Copilot, Aider, Gemini CLI, Claude…) |
| `videos/` + `.gitignore` | onde ficam os projetos `.motion`; MP4 renderizados não vão pro git |

Opções: `--only claude,cursor,agents`, `--videos <pasta>`, `--dry-run`.

## 2. Por agente

| Agente | Como ele usa |
|---|---|
| **Claude Code** | `.mcp.json` + skill (via `setup`). Global: `claude mcp add motionlabs -s user -- node "<caminho>/bin/motionlabs.mjs" mcp` |
| **Claude Desktop / Windsurf / outros MCP** | cole o JSON de `npx motionlabs connect` no arquivo de config do cliente |
| **Cursor** | `.cursor/mcp.json` (via `setup`) |
| **OpenAI Codex** | `~/.codex/config.toml` com o bloco de `npx motionlabs connect`; lê o `AGENTS.md` |
| **Qualquer agente com shell** | CLI: `npx motionlabs help` + `AGENTS.md` |
| **Agentes seus (código)** | SDK: `motionlabs/sdk` + `motionlabs/node` (rodar com `npx motionlabs run script.ts`) |
| **Serviços remotos / outras linguagens** | `npx motionlabs serve` (HTTP em 127.0.0.1) ou gere JSON pelo `npx motionlabs schema` |

## 3. Superfícies

### MCP (`npx motionlabs mcp`, stdio)

| Ferramenta | Faz |
|---|---|
| `motion_guide` | núcleo do guia (fluxo, qualidade, formato essencial, receitas, QA, índice); `{ ref }` abre uma referência por tema (`docs/guide/*.md`) |
| `project_schema` / `motion_presets` | JSON Schema; objetos prontos (animações de texto, easings, transições) |
| `project_create` · `project_read` · `project_write` · `project_validate` | ciclo do `project.json` (gravação valida e devolve erros com caminho) |
| `asset_import` · `asset_generate` | importar imagens/SVG/fontes; gerar onda, painel ondulado, selo |
| `style_list` · `style_get` | estilos prontos de direção de arte (escolha um antes de montar; `project_create { style }`) |
| `brand_kit_create` · `brand_kit_get` · `brand_kit_list` · `brand_kit_update` · `brand_kit_apply` | kit de marca do cliente (cores, fontes, logo, produto, tom, "nunca"), reusado em todos os vídeos (`project_create { brand }`) |
| `project_lint` · `project_review` | lint de motion; `review` = validar + lint + crítico automático + folha de contato numa chamada |
| `project_storyboard` | grade de cenas, mapa de batidas e 4 stills-chave — confira com o briefing antes do MP4 |
| `motion_catalog_search` · `motion_apply` | biblioteca de motion (receitas com prévia) aplicada no projeto |
| `timeline_edit` | edição: dividir, excluir com ripple, fechar vão, slip, transições entre clipes |
| `procedural_list` · `procedural_test` · `procedural_add` | camadas desenhadas por código (teste de determinismo antes de gravar) |
| `component_list` · `component_preview` · `component_add` | componentes animados com parâmetros |
| `vector_from_svg` | SVG → camada vetorial editável |
| `project_reframe` | outro formato (9:16, 16:9, 1:1, 4:5) numa cópia, conteúdo na área segura |
| `render_stills` | **devolve uma imagem** com frames rotulados — o agente revisa o próprio vídeo |
| `render_video` | MP4 H.264 (ou WebM/MOV com alfa, GIF, PNG) com o relatório de loudness |
| prompt `video_from_brief` | roteiro de trabalho a partir de um briefing |

### CLI

```bash
npx motionlabs init videos/lancamento.motion --aspect 9:16 --background "#F3EBD5"
npx motionlabs assets videos/lancamento.motion marca/logo.svg fotos/produto.png fontes/Marca-Bold.ttf
npx motionlabs run scripts/lancamento.ts          # script do SDK
npx motionlabs validate videos/lancamento.motion
npx motionlabs stills videos/lancamento.motion --every 0.25
npx motionlabs render videos/lancamento.motion
npx motionlabs studio --projects videos            # editor visual para humanos
```

Todos os comandos aceitam `--json` para saída legível por máquina.

### SDK (TypeScript)

```ts
import { createProject, importAssets, writeProject, renderStills, renderVideo,
         project, scene, layer, kf, ease, textAnim, motion, mergeKeys, transitions, svg, frameSize } from 'motionlabs/node';

const dir = 'videos/teaser.motion';
const { width: W, height: H } = frameSize('9:16');
createProject(dir, { aspect: '9:16', overwrite: true });
const [logo] = importAssets(dir, ['marca/logo.svg']);

writeProject(dir, project({
  name: 'Teaser', aspect: '9:16', background: '#111', assets: [logo],
  scenes: [
    scene('Abertura', 2, [
      layer.text('NOVO\nSABOR', { x: W / 2, y: 900, size: 200, color: '#fff', animate: textAnim.rise({ out: textAnim.exitUp() }) }),
      transitions.circle({ color: '#FF7A45', width: W, height: H }),
    ]),
    scene('Logo', 2, [
      layer.rect({ x: W / 2, y: H / 2, width: W, height: H, color: '#FF7A45' }),
      layer.image(logo, { x: W / 2, y: 900, width: 420, keys: motion.popIn(0.1) }),
    ]),
  ],
}));
await renderVideo(dir, 'videos/teaser.mp4');
```

`motionlabs/node` reexporta todo o `motionlabs/sdk` e adiciona arquivos e render: num script Node, importe tudo dele
(como acima). `motionlabs/sdk` é a parte pura (builders; roda até no navegador) — use-o só onde não há Node.
Exemplo completo: [`examples/launch-teaser.ts`](../examples/launch-teaser.ts).

### HTTP

`npx motionlabs serve --port 5173` — endpoints em [guide/http.md](guide/http.md).

### Qualquer linguagem

`docs/project.schema.json` (ou `npx motionlabs schema`) é o contrato. Gere o JSON em Python, Go, etc., grave em
`<pasta>.motion/project.json` e use a CLI para validar, revisar e renderizar.

## 4. Agentes e projetos em outra máquina (MCP por HTTP, Docker)

Quando o agente não roda no computador que tem os projetos (um servidor, um container, outro computador), use o
MCP por HTTP. São as mesmas ferramentas do MCP local.

```bash
# no computador/servidor que vai renderizar
MOTIONLABS_TOKEN=<segredo> node bin/motionlabs.mjs mcp --http --host 0.0.0.0 --port 7420 --root ./videos
```

- Endpoint: `POST http://<host>:7420/mcp` (MCP Streamable HTTP, sem sessão) com `Authorization: Bearer <segredo>`.
- **Fora do localhost o token é obrigatório**: sem ele, o servidor não sobe.
- **Tudo fica dentro de `--root`**. Caminhos relativos (`dir: "lancamento.motion"`) resolvem nessa pasta, e
  caminhos que saem dela são recusados.
- Os vídeos e as folhas renderizados são baixados por `GET /files/<caminho dentro do root>`, com o mesmo token.
  As ferramentas de stills já devolvem a imagem na resposta.
- Prévias do catálogo de motion: `GET /catalog/<id>.webp` (o `motion_catalog_search` mostra o id).
- Saúde: `GET /health`.

Cliente MCP (exemplo de config para clientes que aceitam HTTP):

```json
{ "mcpServers": { "motionlabs": { "type": "http", "url": "https://seu-servidor:7420/mcp",
  "headers": { "Authorization": "Bearer <segredo>" } } } }
```

Claude Code: `claude mcp add --transport http motionlabs https://seu-servidor:7420/mcp --header "Authorization: Bearer <segredo>"`.

### Docker

```bash
docker build -t motionlabs .
docker run -p 7420:7420 -e MOTIONLABS_TOKEN=<segredo> -v "$PWD/videos:/work" motionlabs
```

A imagem traz Node, Chromium (Playwright) e ffmpeg, e sobe o MCP por HTTP com `--root /work`. Coloque um proxy
com HTTPS na frente se for expor na internet.
