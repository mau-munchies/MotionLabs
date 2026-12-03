# Motionlabs — HTTP (sem MCP nem shell)

> Referência do guia para agentes. O núcleo (`docs/AGENT_GUIDE.md`, `motionlabs guide`, MCP `motion_guide`) traz o
> fluxo obrigatório, as regras de qualidade e o formato essencial — leia-o antes. Leia esta referência quando for não tiver MCP nem shell: a API HTTP do `motionlabs serve`.
> Abrir: `motionlabs guide http` · MCP `motion_guide { "ref": "http" }` · `docs/guide/http.md`.

## HTTP (para quem não tem MCP nem shell)

`npx motionlabs serve --port 5173` (só 127.0.0.1). JSON em `POST`, respostas JSON.
- `POST /api/project/open {dir}` → `{project}` · `POST /api/project/save {dir, project}`
- `POST /api/assets?dir=<pasta>&name=<arquivo>` (corpo binário) → registro do asset (adicione-o em `project.assets`)
- `POST /api/export {project, dir, outPath?}` → `{id}` · `GET /api/jobs/<id>` (progresso) · `GET /api/jobs/<id>/download`
- `GET /api/brands` → `{root, brands}` (kits em `<pasta de projetos>/_brands/<id>/`) · `GET /api/brands/<id>` → `{brand}`
- `POST /api/brands {brand}` → cria o kit (id repetido: 400) · `PUT /api/brands/<id> {brand}` → grava o kit inteiro (o id não muda)
- `POST /api/brands/<id>/files?name=<arquivo>` (corpo binário, até 50 MB) → `{name}` · `GET /api/brands/<id>/files/<arquivo>` → o arquivo do kit
- `POST /api/brands/<id>/apply {dir}` → aplica o kit ao projeto salvo → `{project}`
- O editor visual fica em `http://127.0.0.1:5173/` (Abrir → pasta `.motion`).

**Quando um humano for ajustar no editor** (vale dizer isso a ele ao entregar):
- **Duplo clique** numa camada `comp` abre a composição para editar por dentro (o mesmo vale para o que você criou com `comp()`).
- Selecionar camadas → **"Criar componente"** transforma a seleção num componente do projeto, com parâmetros para ajustar.
- Tudo o que você gerou (receitas, procedurais, componentes) vira camadas e keyframes comuns: dá para mexer em qualquer coisa.
