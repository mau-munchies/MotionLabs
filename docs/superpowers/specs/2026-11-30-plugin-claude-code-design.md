# Plugin Motionlabs para Claude Code — design

Status: aguardando aprovação do Mau. Nada foi construído.

## Intenção
Compartilhar o Motionlabs com pessoas que usam o Claude Code, para que peçam um vídeo em linguagem natural e recebam
o MP4, sem clonar o repositório nem configurar o MCP à mão. Decidido pelo Mau: usar o motor para gerar vídeos; quem
vai receber tem o Claude; caminho escolhido: plugin (opção A).

## Objetivos
1. Instalar com dois comandos: adicionar o marketplace e instalar o plugin.
2. Levar junto o servidor MCP, a skill `motionlabs-video` e os agentes diretor, montador e crítico.
3. No primeiro uso, dizer o que falta na máquina (Node, ffmpeg, Chrome/Edge) e o comando para instalar.
4. Primeiro MP4 numa máquina limpa, só seguindo o README do plugin.

## Fora do escopo da v1
Studio visual, conector remoto, extensão `.mcpb`, loja pública da Anthropic e geração de mídia com chave paga de terceiros.

## Não pode acontecer
- Material ou nome de cliente (Miss Coco, Venna, Sber) no plugin.
- Instalar ffmpeg, navegador ou Node sozinho, sem a pessoa pedir.
- Agente sem ferramentas por causa de nome errado, ou plugin que só funciona na máquina do Mau.

## Abordagens consideradas
| | Custo | Por que sim / por que não |
|---|---|---|
| **A. Plugin do Claude Code (escolhida)** | pequeno a médio | Leva agentes e skill; sem servidor; atualiza pelo marketplace |
| B. Extensão do Claude Desktop | médio | Não leva os agentes; loja com regras contraditórias. Pode vir depois, com o mesmo servidor |
| C. Conector remoto | grande | Atende site e celular, mas exige servidor, contas e custo de render |

## Como é montado (minhas propostas)
1. **Repositório separado para distribuir** (`motionlabs-plugin`), gerado por um script a partir deste. Leva só o que
   roda: sem documentos internos, testes nem `projects/`. Assim o histórico do repositório privado não vaza. O repositório
   é marketplace e plugin ao mesmo tempo: `.claude-plugin/marketplace.json` e `.claude-plugin/plugin.json`.
2. **Começa privado, com convite.** Abrir ao público fica para depois, com licença escolhida.
3. **Servidor MCP:** `.mcp.json` chama `node ${CLAUDE_PLUGIN_ROOT}/bin/motionlabs.mjs mcp`. A CLI vai pré-compilada no
   pacote, porque o Claude Code instala as dependências com `--ignore-scripts` (o `prepare` não roda).
4. **Dependências npm:** o Claude Code instala sozinho quando há `package.json` + `package-lock.json`, com limite de 60 s.
   O pacote deve ter o mínimo de dependências. **Maior risco do projeto.** Primeira tarefa: medir em pasta limpa. Se passar
   do limite, instalar em `${CLAUDE_PLUGIN_DATA}` por um hook de início de sessão.
5. **Render sem compilar na máquina da pessoa:** `src/node/renderBundle.ts` importa o `vite` para compilar a página de
   render. Se der, o pacote leva essa página pronta e o `vite` sai das dependências.
6. **Nomes das ferramentas:** dentro do plugin viram `mcp__plugin_motionlabs_motionlabs__<ferramenta>`. O script de
   geração reescreve os `tools:` dos agentes e as menções na skill; os originais deste repositório não mudam.
7. **Checagem da máquina:** nova ferramenta MCP e comando `motionlabs doctor` (hoje não existe), que reporta Node, ffmpeg
   e navegador, com o comando de instalação por sistema. A skill chama isso antes do primeiro vídeo.
   Se o Node faltar, o servidor nem sobe: a skill e o README precisam cobrir esse caso.
8. **Limpeza:** remover do pacote as menções a concorrentes e clientes (por exemplo `agents/motionlabs-diretor.md`, linha
   14). Um teste do script falha se algum nome proibido aparecer.
9. **Versão:** `version` do plugin igual à do Motionlabs; mudou a versão, a pessoa atualiza.

## Critério de pronto
- `claude plugin validate --strict` sem erros.
- Instalação a partir do repositório em uma máquina ou usuário limpo do Windows (e macOS, se houver acesso), sem o
  checkout do Motionlabs.
- "Faça um vídeo de 10 s" gera um MP4 com os três agentes usando as ferramentas do plugin.
- Com ffmpeg ausente, a pessoa vê a orientação de instalação, e não um erro cru.
- Suíte atual do Motionlabs continua passando.

## Fatos de plugins usados aqui
Documentação oficial consultada em 30/11/2026: code.claude.com (manifest-reference, loading, marketplace-reference,
install, sub-agents, mcp) e claude.com/docs/plugins/platform-support.
- Agentes de plugin ignoram `hooks`, `mcpServers`, `permissionMode` e `initialPrompt`.
- Servidor local funciona no Claude Code (terminal, VS Code, aba Code do Desktop em sessão local) e no Cowork quando roda
  no computador da pessoa; não funciona no Chat.
- Não confirmado na documentação: limite de tamanho de plugin via git e autenticação por `GITHUB_TOKEN` em repositório
  privado (a documentação só cita as credenciais git do usuário).

## Fica para quem construir
Formato do script de geração, nomes de arquivos internos e quais dependências cabem cortar.
