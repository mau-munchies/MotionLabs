# Motionlabs para o Claude Code

Plugin que dá ao Claude Code um motor de vídeo de motion design: você descreve o vídeo, um diretor, um montador e um
crítico trabalham em sequência, e sai um MP4 (anúncio, lançamento, Reels, teaser, tipografia animada). Versão {{version}}.

## Requisitos

- Node 20.11 ou mais novo
- ffmpeg (com ffprobe)
- Chrome ou Edge

## Instalar

```
claude plugin marketplace add <dono>/motionlabs-plugin
claude plugin install motionlabs@motionlabs
```

Reabra o Claude Code depois de instalar.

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
- **Falta ffmpeg ou navegador**: rode o `doctor` e execute o comando que ele mostrar.
- **`run`, `studio`, `serve` e `setup`**: não existem no plugin; tudo passa pelas ferramentas MCP.

## Para quem mantém

Gerar e conferir o pacote (a partir do repositório do motor):

```
npm run plugin:build -- --out <pasta-do-pacote>
npm run plugin:smoke -- <pasta-do-pacote>
claude plugin validate --strict <pasta-do-pacote>
```

Publicar só depois de decidir publicar (a decisão é do responsável pelo projeto):

```
cd <pasta-do-pacote> && git init && git add -A && git commit -m "motionlabs {{version}}" && gh repo create <dono>/motionlabs-plugin --private --source . --push
```

Convidar alguém para o repositório privado:

```
gh api repos/<dono>/motionlabs-plugin/collaborators/<login> -X PUT
```
