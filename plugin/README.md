# Motionlabs para o Claude Code

Plugin que dá ao Claude Code um motor de vídeo de motion design: você descreve o vídeo, um diretor, um montador e um
crítico trabalham em sequência, e sai um MP4 (anúncio, lançamento, Reels, teaser, tipografia animada). Versão {{version}}.

## Requisitos

- Node 20.11 ou mais novo
- ffmpeg (com ffprobe)
- Chrome ou Edge

## Instalar

O caminho normal é pelo GitHub: o Claude Code clona o repositório e roda o `npm ci` sozinho.

```
claude plugin marketplace add <dono>/motionlabs-plugin
claude plugin install motionlabs@motionlabs
```

Reabra o Claude Code depois de instalar.

> Ainda não testado de ponta a ponta: este caminho exige que o repositório do pacote exista no GitHub, e criá-lo depende
> do ok do responsável pelo projeto. O que foi testado é o pacote (`plugin:smoke`, `claude plugin validate --strict`) e a
> instalação a partir de uma pasta local, abaixo.

## Instalar de uma pasta local (teste)

Uma pasta de marketplace local é carregada no lugar, **sem** `npm ci`: o plugin instala, mas o servidor MCP não sobe por
faltar o `playwright`. Rode o `npm ci` na pasta antes (ele só baixa o que o `package-lock.json` lista):

```
cd <pasta-do-pacote> && npm ci --ignore-scripts
claude plugin marketplace add <pasta-do-pacote> --scope local
claude plugin install motionlabs@motionlabs --scope local
```

Sem o `npm ci`, o plugin avisa "faltam as dependências do plugin: rode npm ci --ignore-scripts em <pasta>"; o `doctor`
dá a mesma indicação (item `dependencies`). Para desfazer: `claude plugin uninstall motionlabs@motionlabs --scope local` e
`claude plugin marketplace remove motionlabs`.

## Primeiro vídeo

Peça: "faça um vídeo de 10 s sobre …" — ou use `/motionlabs:motionlabs-video`. Os vídeos ficam em
`videos/<nome>.motion` na pasta onde você abriu o Claude Code.

## Conferir a máquina (`doctor`)

Peça ao Claude: "rode o doctor do Motionlabs". Ele confere Node, ffmpeg e navegador e mostra, para o que faltar, o
comando de instalação do seu sistema. Nada é instalado sozinho. Fora do Claude: `node <pasta-do-plugin>/bin/motionlabs.mjs doctor`.

## Atualizar

```
claude plugin update motionlabs@motionlabs
```

## Problemas comuns

- **As ferramentas do Motionlabs não aparecem**: o servidor não subiu. Rode `node --version`; sem Node ou abaixo de
  20.11, instale (`winget install OpenJS.NodeJS.LTS`, `brew install node` ou `sudo apt install nodejs npm`) e reabra o
  Claude Code.
- **"faltam as dependências do plugin"**: a pasta do plugin não passou pelo `npm ci` (acontece ao instalar de uma pasta
  local). Rode `npm ci --ignore-scripts` nela e reabra o Claude Code.
- **Falta ffmpeg ou navegador**: rode o `doctor` e execute o comando que ele mostrar.
- **`run`, `studio`, `serve` e `setup`**: não existem no plugin; tudo passa pelas ferramentas MCP.

## Para quem mantém

Gerar e conferir o pacote (a partir do repositório do motor):

```
npm run plugin:build -- --out <pasta-do-pacote>
npm run plugin:smoke -- <pasta-do-pacote>
claude plugin validate --strict <pasta-do-pacote>
```

Publicar só depois de decidir publicar (a decisão é do responsável pelo projeto). O arquivo `.motionlabs-plugin-build`
(a marca que deixa o build limpar a pasta) fica no `.gitignore` do pacote e nunca entra num commit. O build preserva o
`.git` da pasta: se ele já tem commits de um build anterior, o build avisa — confira `git log` (ou apague a pasta
`.git` e comece de novo) antes de empurrar.

```
cd <pasta-do-pacote> && git init && git add -A && git commit -m "motionlabs {{version}}" && gh repo create <dono>/motionlabs-plugin --private --source . --push
```

Convidar alguém para o repositório privado:

```
gh api repos/<dono>/motionlabs-plugin/collaborators/<login> -X PUT
```
