// motionlabs CLI — the same operations the MCP server exposes, for any agent that can run a shell.
import fs from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';
import {
  ConflictError,
  addSvgLayer,
  createProject,
  describeProject,
  importAssets,
  projectJsonSchema,
  readProject,
  writeProject,
  resolveProjectDir,
  validateProject,
  formatIssues,
} from '../src/node/io';
import { ComponentDefSchema } from '../src/model/schema';
import { refusalFromError } from '../mcp/reply';
import { projectVersion } from '../src/node/projectVersion';
// the render engine (Playwright + server) is imported only by the commands that render: the rest start in a fraction
import { engineWork, stopEngineIfLoaded } from '../src/node/engineState';
import { analyzeAsset } from '../src/audio/decode';
import { exportLottie } from '../src/node/lottieExport';
import { EXPORT_FORMATS, FORMAT_INFO, isExportFormat, type ExportFormat } from '../server/formats';
import { prepareVideoFrames } from '../src/node/video';
import { annotateEntry, dropIfUnchanged, formatHistory, listHistory, restoreHistory, snapshotBeforeWrite } from '../src/node/history';

const HELP = `motionlabs — motion design videos from project.json

Uso: motionlabs <comando> [opções]   (<comando> --help: o uso de um comando)
Tempos (--at, --delta, --duration, --times, --every): 2.4 · "f72" (frames) · "b12" (batidas) · "bar3" · "b12+f3"

  init <pasta.motion>            cria um projeto vazio (--style <id>: já no estilo pronto · --brand <id>: com o kit de marca)
      --name <nome> --aspect 16:9|9:16|1:1|4:5 --quality 1|2 --fps 30
      --background "#hex" --duration <s> --force
  validate <pasta|project.json>  valida o projeto (erros com caminho exato)
  lint <pasta>                   verificador de motion: easing, ritmo, leitura, enquadramento, contraste
      --pixels (também renderiza: pops de 1 frame, trechos congelados, flash no corte)
      --off regra1,regra2   --only regra1,regra2   --all (lista também as infos)   --group (agrupado por regra)
  history <pasta>                pontos de restauração (um por gravação de agente, últimos 20) · --restore <id> volta a um deles
  requests <pasta>               pedidos que o humano apontou no Studio (camada, região, ponto, trecho, vão, movimento; pendentes; --all também os feitos), com o PNG de cada um
      --wait [--timeout s]          espera chegar um pedido pendente (um agente de plantão roda isto em segundo plano)
      --done id1,id2 [--note texto]   marca como feito (o Studio mostra a nota)
      --reply id1,id2 --note texto     responde (o pedido passa a em andamento; a pessoa vê no Studio)
      --decline id1,id2 --reason motivo   recusa com motivo obrigatório
  questions <pasta>              cartões de pergunta ao humano no Studio (abertos; --all também os fechados), opções numeradas a partir de 1
      --answer <cartão> --pick 1,2      responde por ele (uma opção por pergunta, na ordem)
      --dismiss <cartão>                dispensa o cartão (o agente segue o caminho seguro)
  direction <pasta> [--delivery]  confere STORYLINES.md, SPEC.md (números, ritmo, BANNED) e, com --delivery, GAPS.md; código 1 se houver pontos
  selection <pasta>              o que o humano tem selecionado agora no Studio (cena, tempo, camadas)
  timeline <pasta>               o que está na tela: --at <t> ou --from <t> --to <t> (tempos do FILME) · --layer <id|nome>
                                 cada linha traz o tempo do filme, a cena + deslocamento local, o que anima e scenes[i].layers[j]
  measure <pasta> <camada>       caixa, cor e fonte de uma camada (id ou nome) em --at <t> (tempo do FILME), sem render: x0,y0 → x1,y1 no quadro,
                                 % dentro do quadro, opacidade, e para texto o tamanho na tela (com o zoom da câmera) · --json
  info <pasta>                   resumo: cenas, duração, assets (ids) e a versão do projeto (para --base-version)
  assets <pasta> <arquivos...>   importa imagens/SVG/fontes/áudio/vídeo, LUTs .cube e modelos 3D (.glb, .obj+.mtl); imprime os ids
      --family <nome> --weight <n>   (fontes)
  audio analyze <pasta> [asset]  BPM, 1º tempo e envelope de volume do áudio (grava <arquivo>.analysis.json)
      --set-beat                 também grava a grade de batidas em settings.beat
  audio music <pasta>            trilha sintetizada, sem licença (--style lofi|tech|corporate|trap|cinematic --bpm N --key "A minor"
                                 --seed N --duration s --volume v --no-add): WAV em assets/, clipe de música, settings.beat e marcadores
                                 · --drop-at scene:<id>|s (drop na revelação) --resolve-at scene:<id>|s (acorde final no CTA)
  audio sfx <pasta> <tipo>       efeito sintetizado (whoosh|swoosh|pop|click|riser|impact|ding; --at s --duration s
                                 --brightness 0-1 --pitch semitons --seed N --volume v): com --at, o pico cai em --at
  audio styles                   estilos de trilha e tipos de efeito, com BPM/duração padrão
  audio sfx-auto <pasta>         som que acompanha a imagem: whoosh em cada transição com cobertura, clique em cada
                                 clique de cursor (sfx com alignPeak; não duplica) · --dry-run · --cuts (também cortes secos)
                                 · --reveal scene:<id>|s (impacto suave na revelação) --reveal-style hit|riser-hit
  audio plan --style tech --duration 15   BPM, batida, compasso, drop e final da trilha ANTES do projeto (nada gravado;
                                 mesmas opções do audio music: --bpm --key --seed --drop-at s --resolve-at s)
  audio beat-cuts <pasta>        propõe levar os cortes de cena para a batida (settings.beat); --apply grava · --every beat|half|bar
                                 · --keep cta,3 (ids ou números: cenas que não mudam de duração); mostra a tabela de tempos novos
                                 · nunca encurta uma cena abaixo do tempo de leitura do texto dela (--ignore-reading desliga)
  procedural list [--dir <pasta>] [--all]      procedurais disponíveis (embutidos + do projeto) e parâmetros
  procedural test <arquivo.js|nome> [--params JSON] [--seed n] [--stills saida.png] [--dir <pasta>]
                                 compila, testa determinismo e (com --stills) renderiza uma folha de frames
  procedural add <pasta> <nome> <arquivo.js> [--place] [--force]   grava em project.procedurals (e cria camada)
  component list [--dir <pasta>] [--all]       componentes prontos e do projeto (tamanho, duração, parâmetros)
  component preview <nome|def.json> [--params JSON] [--duration s] [--stills saida.png] [--dir <pasta>]
  component add <pasta> <def.json> [--place] [--force]          grava em project.components (e cria instância)
  presets [pasta] [--width --height]  objetos prontos (animador de texto, easings, expressões, transições, composição) em JSON
  reframe <pasta> <9:16|16:9|1:1|4:5>   outro formato: fundos cobrem o quadro novo, conteúdo cabe na área segura; grava
      uma cópia <nome>-9x16.motion ao lado (--out <pasta> · --in-place reescreve o original · --force); mostra o lint
  variants <pasta> <tabela.csv|json>   o vídeo como modelo: uma pasta de projeto por linha da tabela (colunas = variáveis de
      project.variables, usadas como {{var.nome}}; coluna "nome" nomeia a linha; célula vazia = valor padrão), cada uma com o lint
      · --out <pasta> (padrão <nome>-variantes ao lado) · --force substitui · --render exporta um MP4 por linha
  brand <list|show|create|update|apply>   kits de marca reutilizáveis (_brands/<id>/: cores e fontes por papel sobre um
      estilo, logo/produto/fontes, tom, "nunca") — brand create <brand.json> · brand show <id> · brand update <id>
      <mudanças.json> · brand apply <pasta> <id> · --brands <pasta> (padrão: MOTION_BRANDS_DIR ou ./_brands)
  styles [id]                    estilos prontos (direção de arte): lista; com id, o estilo inteiro
      --stills saida.png [--aspect 9:16|1:1|16:9] [--every s]   folha do projeto-demo no estilo
  catalog [busca]                biblioteca de motion: receitas prontas (--category entrada|… --energy calma|média|intensa --all)
  apply <pasta> <id>             aplica uma receita e grava (--params '{"duration":0.5}' --scene N --layer <id> --at <s>)
      --base-version <v>   só grava se o projeto ainda está na versão lida (senão: Recusado (conflict), código 3)
      --dry-run   simula: mostra o resultado e o lint sem gravar nada
      apply <pasta> finish [--scene N]   o acabamento do estilo/marca (grão, papel, light leaks…) por cima das cenas
  edit <pasta> <operação>        edição de timeline e grava: split (--layer --at <s da cena>), delete (--layer [--no-ripple]),
                                 close_gap (--at <s> [--scene N]), slip (--layer --delta <s do clipe>),
                                 transition (--layer [--next <id>] --kind crossfade|dip|whip|cut [--duration s] [--color hex]),
                                 cut_on_beat (--layer [--next <id>] [--division 1|2|4])
                                 --base-version <v>: só grava se o projeto ainda está na versão lida (senão: Recusado, código 3)
  svg <pasta> <arquivo.svg>      importa o SVG como camada vetorial editável (centralizada no quadro)
      --fit 800x600 --scene 0 --x <px> --y <px> --name <nome>
  lottie export <pasta> [saida.json|.lottie|.zip]   exporta para Lottie; lista o que não mapeia
                                 .json = tudo embutido · .lottie = dotLottie · .zip = JSON + images/ + fonts/
      --scene N (só uma cena)  --no-background (sem o fundo)  --no-embed (imagens e fontes por nome, não embutidas)
  review <pasta> [saida.png]     UMA chamada para iterar: valida + lint (+ --pixels) + folha de contato (padrão a cada 0,5 s,
  storyboard <pasta> [saida.png]  grade de cenas, mapa de batidas e 4 stills-chave — confira ANTES do MP4
                                 até ~24 frames; grava <pasta>/review.png) — --every <s> | --times 0,1.5 --width 240 --all
                                 --off regra1,regra2 | --only regra1,regra2 (como no lint) · --group · --no-video (não confere o MP4)
  stills <pasta> [saida.png]     folha de frames para revisão visual
      --every <s> | --times 0,1.5,3 | --cuts (tira de -0,3 a +0,5 s em volta de cada corte)   --columns 6 --width 270
  render <pasta> [saida]         exporta o vídeo (padrão MP4 H.264, com a trilha de project.audio)
      --format mp4|webm-alpha|mov-alpha|png|gif   webm-alpha/mov-alpha = fundo transparente (overlays);
                                 png = sequência em .zip (ou pasta, se a saída não terminar em .zip; --transparent
                                 mantém o alfa); gif = otimizado (--fps 15 --width 480 por padrão)
      --concurrency <n>          páginas renderizando em paralelo (padrão: metade dos núcleos, até 4)
      --draft                    rascunho: metade da resolução e do fps, encode rápido, só mp4 (grava <nome>.draft.mp4 ao lado do final)
      --no-dedup                 desenha todos os quadros (diagnóstico: por padrão os quadros idênticos ao anterior são só repetidos)
      --no-check                 não roda o check no MP4 que saiu (por padrão o render termina com o resultado dele)
      --force                    renderiza mesmo se nada mudou desde o último render (por padrão ele só avisa que está atualizado)
  check <mp4|pasta>              confere TODOS os quadros do MP4 só com ffmpeg: tela vazia, imagem congelada, trecho sem nada novo,
                                 saltos, tremidas, fundo que pisca, som fora de lugar e volume — ok | note | fix, com o instante
      --dir <pasta>              (com um .mp4) o projeto: confere os cortes de cena e se o MP4 ainda vale
      --start <s> --end <s>      só esse trecho (até 120 s por chamada)
  run <script.ts|.js> [args]     roda um script do SDK (TypeScript sem instalar nada)
  schema [saida.json]            JSON Schema do project.json
  doctor [--json]                confere Node, ffmpeg/ffprobe e navegador e mostra o comando de instalação do seu
                                 sistema (não instala nada; código 1 se falta algo)
  guide [nome]                   imprime o guia para agentes: sem nome, o núcleo (leia inteiro); com nome, uma
                                 referência por tema (texto, composicao, camera-3d, modelo-3d, html, vetor, audio, catalogo, lint…;
                                 "guide lista" mostra todas)
  studio [--projects <pasta>] [--port 5173]   abre o editor visual
  setup [pasta]                  pluga o Motionlabs num projeto: .mcp.json, skill do Claude Code,
                                 .cursor/mcp.json, AGENTS.md, pasta videos/ e .gitignore
      --only claude,cursor,agents  --videos <pasta>  --dry-run
  connect                        mostra a config para Claude Desktop, Codex e outros clientes MCP
  mcp                            servidor MCP (stdio) para agentes
  mcp --http [--port 7420] [--host 0.0.0.0 --token X] [--root <pasta>]   MCP por HTTP para agentes remotos
  serve [--port 5173]            API HTTP + editor

Saída: texto legível; use --json para saída em JSON.`;

function out(json: boolean, human: string, data: unknown) {
  process.stdout.write(json ? JSON.stringify(data, null, 2) + '\n' : human + '\n');
}

async function main() {
  const [cmd, ...rest] = process.argv.slice(2);
  const { values: o, positionals: args } = parseArgs({
    // `run <script> …`: everything after the script path belongs to the script (its own flags pass through untouched)
    args: cmd === 'run' ? rest.slice(0, 1) : rest,
    allowPositionals: true,
    options: {
      help: { type: 'boolean', short: 'h', default: false },
      json: { type: 'boolean', default: false },
      wait: { type: 'boolean', default: false },
      timeout: { type: 'string' },
      'base-version': { type: 'string' },
      http: { type: 'boolean', default: false },
      host: { type: 'string' },
      token: { type: 'string' },
      root: { type: 'string' },
      'set-beat': { type: 'boolean', default: false },
      bpm: { type: 'string' },
      key: { type: 'string' },
      brightness: { type: 'string' },
      pitch: { type: 'string' },
      volume: { type: 'string' },
      'no-add': { type: 'boolean', default: false },
      apply: { type: 'boolean', default: false },
      cuts: { type: 'boolean', default: false },
      keep: { type: 'string' },
      'ignore-reading': { type: 'boolean', default: false },
      'drop-at': { type: 'string' },
      'resolve-at': { type: 'string' },
      reveal: { type: 'string' },
      restore: { type: 'string' },
      'reveal-style': { type: 'string' },
      'no-background': { type: 'boolean', default: false },
      'no-embed': { type: 'boolean', default: false },
      format: { type: 'string' },
      transparent: { type: 'boolean', default: false },
      concurrency: { type: 'string' },
      name: { type: 'string' },
      aspect: { type: 'string' },
      style: { type: 'string' },
      brand: { type: 'string' },
      brands: { type: 'string' },
      out: { type: 'string' },
      'in-place': { type: 'boolean', default: false },
      quality: { type: 'string' },
      fps: { type: 'string' },
      background: { type: 'string' },
      duration: { type: 'string' },
      force: { type: 'boolean', default: false },
      family: { type: 'string' },
      weight: { type: 'string' },
      every: { type: 'string' },
      times: { type: 'string' },
      columns: { type: 'string' },
      width: { type: 'string' },
      height: { type: 'string' },
      projects: { type: 'string' },
      port: { type: 'string' },
      only: { type: 'string' },
      videos: { type: 'string' },
      'dry-run': { type: 'boolean', default: false },
      pixels: { type: 'boolean', default: false },
      all: { type: 'boolean', default: false },
      group: { type: 'boolean', default: false },
      'no-video': { type: 'boolean', default: false },
      fit: { type: 'string' },
      category: { type: 'string' },
      seed: { type: 'string' },
      stills: { type: 'string' },
      dir: { type: 'string' },
      place: { type: 'boolean', default: false },
      energy: { type: 'string' },
      params: { type: 'string' },
      layer: { type: 'string' },
      at: { type: 'string' },
      from: { type: 'string' },
      to: { type: 'string' },
      scene: { type: 'string' },
      x: { type: 'string' },
      y: { type: 'string' },
      off: { type: 'string' },
      delta: { type: 'string' },
      kind: { type: 'string' },
      color: { type: 'string' },
      next: { type: 'string' },
      division: { type: 'string' },
      'no-ripple': { type: 'boolean', default: false },
      'no-check': { type: 'boolean', default: false },
      'no-dedup': { type: 'boolean', default: false },
      draft: { type: 'boolean', default: false },
      start: { type: 'string' },
      end: { type: 'string' },
      render: { type: 'boolean', default: false },
      done: { type: 'string' },
      note: { type: 'string' },
      reply: { type: 'string' },
      decline: { type: 'string' },
      reason: { type: 'string' },
      answer: { type: 'string' },
      pick: { type: 'string' },
      dismiss: { type: 'string' },
      delivery: { type: 'boolean', default: false },
    },
  });
  const json = !!o.json;
  const num = (v: string | undefined) => {
    if (v === undefined) return undefined;
    const n = Number(v);
    if (v.trim() === '' || !Number.isFinite(n)) throw new UsageError(`valor numérico inválido: "${v}"`);
    return n;
  };
  const need = (i: number, what: string) => {
    if (!args[i]) throw new UsageError(`faltou ${what}`);
    return args[i];
  };

  // `<command> --help` and `help <command>`: that command's usage (QA P3-72: `apply --help` was an unknown option)
  const topic = cmd === 'help' ? args[0] : o.help ? cmd : undefined;
  if (topic && topic !== 'help') {
    const usage = commandHelp(topic);
    if (!usage) throw new UsageError(`comando desconhecido: ${topic}`);
    console.log(`Uso:\n${usage}\n\nTodos os comandos: motionlabs help`);
    return;
  }

  // ponto de restauração antes dos comandos que alteram o project.json (motionlabs history <pasta> lista/volta)
  {
    const sub1 = args[0];
    const target =
      cmd === 'svg' || cmd === 'edit' || cmd === 'apply' || cmd === 'assets' ? args[0]
      : (cmd === 'procedural' && sub1 === 'add') || (cmd === 'component' && sub1 === 'add') || (cmd === 'brand' && sub1 === 'apply') ? args[1]
      : cmd === 'audio' && (sub1 === 'music' || sub1 === 'sfx' || sub1 === 'sfx-auto' || sub1 === 'beat-cuts') && !o['dry-run'] ? args[1]
      : undefined;
    if (target && !o.help && !o['dry-run']) {
      const id = snapshotBeforeWrite(target, `cli ${cmd}${sub1 && cmd !== 'svg' && cmd !== 'edit' && cmd !== 'apply' && cmd !== 'assets' ? ` ${sub1}` : ''}`, Date.now(), 'cli');
      // a command that failed or changed nothing leaves no restore point behind; otherwise it records what changed
      process.on('exit', () => { if (id && !dropIfUnchanged(target, id)) annotateEntry(target, id); });
    }
  }

  switch (cmd) {
    case undefined:
    case 'help':
    case '--help':
    case '-h':
      console.log(HELP);
      return;

    case 'init': {
      const dir = need(0, 'a pasta do projeto (ex.: videos/lancamento.motion)');
      const { dir: abs, project } = createProject(dir, {
        name: o.name,
        aspect: o.aspect as never,
        quality: num(o.quality),
        fps: num(o.fps),
        background: o.background,
        duration: num(o.duration),
        overwrite: o.force,
        style: o.style,
      });
      if (o.brand) {
        // the kit's files go into assets/, the brand is embedded in project.brand, the background comes from it
        const { applyBrand } = await import('../src/node/brand');
        applyBrand(abs, o.brand, { root: o.brands, background: true });
      }
      // with a style or brand: its finish (grain, paper, light leaks…) on top of scene 1, and say what was set
      if (o.brand || o.style) {
        const { addStyleFinish, styleLine } = await import('../src/node/styleFinish');
        const f = addStyleFinish(abs, [0]);
        const finishNote = f.added[0].layers.length
          ? `\nAcabamento do estilo na cena 1 (${f.added[0].layers.join(', ')}); em cenas novas: motionlabs apply ${dir} finish`
          : '';
        out(json, `Projeto criado em ${abs}\n${describeProject(f.project)}\n${styleLine(f.project)}${finishNote}`, { dir: abs, project: f.project, style: f.style.id, brand: f.project.settings.brand ?? null });
        return;
      }
      out(json, `Projeto criado em ${abs}\n${describeProject(project)}`, { dir: abs, project });
      return;
    }

    case 'brand': {
      // brand kits: <projects>/_brands/<id>/ (brand.json + files), reused across videos
      const sub = need(0, 'o subcomando (list, show, create, update, apply)');
      const B = await import('../src/node/brand');
      const readJson = (file: string) => {
        try {
          return { data: JSON.parse(fs.readFileSync(path.resolve(file), 'utf8')), from: path.dirname(path.resolve(file)) };
        } catch (e) {
          throw new UsageError(`não consegui ler ${file}: ${(e as Error).message}`);
        }
      };
      if (sub === 'list') {
        const list = B.listBrands(o.brands);
        out(json, B.formatBrandList(list, o.brands), list);
      } else if (sub === 'show') {
        const { brand, dir } = B.readBrand(need(1, 'o id da marca'), o.brands);
        out(json, `${B.formatBrand(brand)}\n\nKit: ${dir}`, brand);
      } else if (sub === 'create') {
        const { data, from } = readJson(need(1, 'o arquivo brand.json da definição (caminhos de arquivos relativos a ele)'));
        const { brand, dir } = B.createBrand(data, { root: o.brands, overwrite: o.force, from });
        out(json, `Kit criado em ${dir}\n\n${B.formatBrand(brand)}`, brand);
      } else if (sub === 'update') {
        const id = need(1, 'o id da marca');
        const { data, from } = readJson(need(2, 'o JSON com o que muda (fontes/paleta por papel, arquivos, tom, nunca)'));
        const { brand, dir } = B.updateBrand(id, data, { root: o.brands, from });
        out(json, `Kit atualizado em ${dir}\n\n${B.formatBrand(brand)}`, brand);
      } else if (sub === 'apply') {
        const dir = need(1, 'a pasta do projeto');
        const r = B.applyBrand(dir, need(2, 'o id da marca'), { root: o.brands });
        out(json, `Marca ${r.brand.name} aplicada em ${resolveProjectDir(dir)} (arquivos em assets/, project.brand embutido)`, { brand: r.brand.id, assets: r.assets });
      } else throw new UsageError(`subcomando desconhecido: brand ${sub} (use list, show, create, update, apply)`);
      return;
    }

    case 'reframe': {
      // another format: a copy next to the original (never over it without --in-place), then the lint of the result
      const dir = need(0, 'a pasta do projeto');
      const aspect = need(1, 'o formato (9:16, 16:9, 1:1 ou 4:5)');
      const { REFRAME_ASPECTS, formatReframe, reframeDir } = await import('../src/node/reframe');
      if (!(REFRAME_ASPECTS as string[]).includes(aspect)) throw new UsageError(`formato inválido: ${aspect} (use ${REFRAME_ASPECTS.join(', ')})`);
      const r = reframeDir(dir, aspect, { out: o.out, inPlace: o['in-place'], force: o.force });
      const { formatLint, lintProject } = await import('../src/node/lint');
      const issues = lintProject(r.project, { dir: r.dir });
      out(json, `${formatReframe(r)}\n\nLint do projeto reenquadrado:\n${formatLint(issues)}`, { dir: r.dir, from: r.from, to: r.to, report: r.report, issues });
      return;
    }

    case 'variants': {
      // the video as a template: one project folder per table row (CSV/JSON), each linted; --render exports an MP4 for each
      const dir = need(0, 'a pasta do projeto');
      const table = need(1, 'a tabela de variações (.csv ou .json)');
      const { formatVariants, makeVariants, readVariantTable } = await import('../src/node/variants');
      const r = makeVariants(dir, readVariantTable(path.resolve(table)), { outDir: o.out, force: o.force });
      const renders: { name: string; file?: string; error?: string }[] = [];
      if (o.render) {
        const { renderVideo } = await import('../src/node/engine');
        for (const v of r.variants) {
          if (v.error) continue;
          const target = path.join(v.dir, 'exports', `${path.basename(v.dir).replace(/\.motion$/, '')}.mp4`);
          try {
            const res = await renderVideo(v.dir, target, undefined, { format: 'mp4' });
            renders.push({ name: v.name, file: res.outPath });
          } catch (e) {
            renders.push({ name: v.name, error: (e as Error).message });
          }
        }
      }
      const tail = renders.map((x) => `  MP4 ${x.name}: ${x.file ?? `falhou — ${x.error}`}`).join('\n');
      out(json, formatVariants(r) + (tail ? `\n${tail}` : ''), { ...r, renders });
      if (r.variants.some((v) => v.error || v.issues.some((i) => i.severity === 'error')) || renders.some((x) => x.error)) process.exitCode = 1;
      return;
    }

    case 'styles': {
      // ready-made styles: the list, one style in full, or a contact sheet of its demo project
      const { formatStyle, formatStyleList, requireStyle, writeStyleSheet } = await import('../src/node/styles');
      const { STYLES, STYLE_IDS } = await import('../src/styles');
      if (!args[0]) {
        out(json, formatStyleList(), STYLE_IDS.map((id) => ({ id, name: STYLES[id].name, use: STYLES[id].use })));
        return;
      }
      let s;
      try {
        s = requireStyle(args[0]);
      } catch (e) {
        throw new UsageError((e as Error).message);
      }
      if (o.stills) {
        const aspect = (o.aspect ?? '9:16') as '9:16' | '1:1' | '16:9';
        if (!['9:16', '1:1', '16:9'].includes(aspect)) throw new UsageError('--aspect precisa ser 9:16, 1:1 ou 16:9');
        const r = await writeStyleSheet(s.id, o.stills, { aspect, every: num(o.every), width: num(o.width) });
        out(json, `${formatStyle(s)}\n\nFolha do projeto-demo: ${r.outPath} (${r.times.length} frames)`, { style: s, sheet: r.outPath, times: r.times });
        return;
      }
      out(json, formatStyle(s), s);
      return;
    }

    case 'validate': {
      const dir = resolveProjectDir(need(0, 'a pasta do projeto'));
      const file = path.join(dir, 'project.json');
      if (!fs.existsSync(file)) throw new Error(`project.json não encontrado em ${dir}`);
      let data: unknown;
      try {
        data = JSON.parse(fs.readFileSync(file, 'utf8'));
      } catch (e) {
        throw new Error(`project.json inválido (JSON): ${(e as Error).message}`);
      }
      const r = validateProject(data);
      if (r.ok) out(json, `OK — ${describeProject(r.project)}\nversão: ${projectVersion(dir)} (passe --base-version ao gravar)`, { ok: true });
      else {
        out(json, `INVÁLIDO (${file}):\n${formatIssues(r.issues)}`, { ok: false, issues: r.issues });
        process.exitCode = 1;
      }
      return;
    }

    case 'lint': {
      const dir = need(0, 'a pasta do projeto');
      const { finalizeIssues, formatLint, lintPixels, lintProject } = await import('../src/node/lint');
      const { formatLintDelta, formatLintGrouped, lintScope, lintWithMemory } = await import('../src/node/lintMemory');
      const rules = await lintRules(o);
      const project = readProject(dir);
      const abs = resolveProjectDir(dir);
      const issues = finalizeIssues(
        [...lintProject(project, { rules, dir: abs }), ...(o.pixels ? await lintPixels(dir, { rules }) : [])],
        { rules },
      );
      // lembra da chamada anterior (novos, inalterados, resolvidos); o --json continua a lista de problemas
      const memory = lintWithMemory(dir, project, issues, lintScope({ rules, pixels: !!o.pixels }), (p) => finalizeIssues(lintProject(p, { rules, dir: abs }), { rules }));
      out(json, `${o.group ? formatLintGrouped(project, issues, memory, o.all) : formatLint(issues, o.all)}\n${formatLintDelta(memory)}`, issues);
      if (issues.some((i) => i.severity === 'error')) process.exitCode = 1;
      return;
    }

    case 'timeline': {
      const dir = need(0, 'a pasta do projeto');
      if (o.at === undefined && (o.from === undefined || o.to === undefined)) throw new UsageError('passe --at <t> ou --from <t> --to <t>');
      const { timeArg } = await import('../src/node/timeArg');
      const { formatTimelineQuery, timelineQuery } = await import('../src/model/timelineQuery');
      const tp = readProject(dir);
      const q = o.at !== undefined ? { at: timeArg(o.at, tp, '--at'), layer: o.layer } : { from: timeArg(o.from, tp, '--from'), to: timeArg(o.to, tp, '--to'), layer: o.layer };
      const hits = timelineQuery(tp, q);
      out(json, formatTimelineQuery(hits, q), hits);
      return;
    }

    case 'measure': {
      const dir = need(0, 'a pasta do projeto');
      const layerArg = need(1, 'a camada (id ou nome)');
      if (o.at === undefined) throw new UsageError('passe --at <t> (tempo do FILME)');
      const { timeArg } = await import('../src/node/timeArg');
      const { formatMeasure, measureLayer } = await import('../src/node/measure');
      const mp = readProject(dir);
      const m = measureLayer(mp, { layer: layerArg, at: timeArg(o.at, mp, '--at')! });
      out(json, formatMeasure(m), m);
      return;
    }

    case 'requests': {
      const dir = need(0, 'a pasta do projeto');
      const { declineRequests, formatRequests, markRequestsDone, readRequests, replyRequests } = await import('../src/node/requests');
      const idList = (flag: string, v: string) => {
        const ids = v.split(',').map((x) => x.trim()).filter(Boolean);
        if (!ids.length) throw new UsageError(`${flag} precisa de ids separados por vírgula`);
        return ids;
      };
      if (o.reply !== undefined) {
        const ids = idList('--reply', o.reply);
        if (!o.note?.trim()) throw new UsageError('--reply precisa de --note "texto" (o que vai fazer, ou o que falta saber)');
        const r = replyRequests(dir, ids, o.note);
        out(json, `Respondidos (em andamento): ${r.replied.map((x) => x.id).join(', ') || 'nenhum'}${r.missing.length ? `
Ids desconhecidos: ${r.missing.join(', ')}` : ''}`, r);
        if (r.missing.length) process.exitCode = 1;
        return;
      }
      if (o.decline !== undefined) {
        const ids = idList('--decline', o.decline);
        if (!o.reason?.trim()) throw new UsageError('--decline precisa de --reason "motivo" (uma frase)');
        const r = declineRequests(dir, ids, o.reason);
        out(json, `Recusados: ${r.declined.map((x) => x.id).join(', ') || 'nenhum'}${r.missing.length ? `
Ids desconhecidos: ${r.missing.join(', ')}` : ''}`, r);
        if (r.missing.length) process.exitCode = 1;
        return;
      }
      if (o.done !== undefined) {
        const ids = o.done.split(',').map((x) => x.trim()).filter(Boolean);
        if (!ids.length) throw new UsageError('--done precisa de ids separados por vírgula');
        const r = markRequestsDone(dir, ids, o.note);
        out(json, `Marcados como feitos: ${r.done.map((x) => x.id).join(', ') || 'nenhum'}${r.missing.length ? `
Ids desconhecidos: ${r.missing.join(', ')}` : ''}`, r);
        if (r.missing.length) process.exitCode = 1;
        return;
      }
      // --wait: a session on duty — blocks until the human sends something (or --timeout s passes), then lists it
      if (o.wait) {
        const limit = o.timeout ? Number(o.timeout) * 1000 : Infinity;
        if (!(limit > 0)) throw new UsageError('--timeout precisa de segundos (> 0)');
        const t0 = Date.now();
        while (!readRequests(dir, { status: 'pendente' }).length) {
          if (Date.now() - t0 >= limit) {
            out(json, 'Nenhum pedido chegou no tempo de espera.', []);
            process.exitCode = 2;
            return;
          }
          await new Promise((r) => setTimeout(r, 1000));
        }
      }
      // sem --all: os novos e, à parte, os em andamento (já respondidos) só para contexto
      const list = readRequests(dir, o.all ? {} : { status: 'pendente' });
      const context = o.all ? [] : readRequests(dir, { status: 'em_andamento' });
      out(json, formatRequests(resolveProjectDir(dir), list, { context }), list);
      return;
    }

    case 'direction': {
      const dir = resolveProjectDir(need(0, 'a pasta do projeto'));
      const { checkDirection, formatDirection } = await import('../src/node/direction');
      const issues = checkDirection(dir, { delivery: !!o.delivery });
      out(json, formatDirection(issues), { issues });
      if (issues.length) process.exitCode = 1;
      return;
    }

    case 'questions': {
      const dir = need(0, 'a pasta do projeto');
      const { answerQuestion, dismissQuestion, formatQuestionList, readQuestions } = await import('../src/node/questions');
      if (o.answer !== undefined) {
        const card = readQuestions(dir).find((c) => c.id === o.answer);
        if (!card) throw new UsageError(`cartão desconhecido: ${o.answer}`);
        if (o.pick === undefined) throw new UsageError('--answer precisa de --pick 1,2 (uma opção por pergunta, na ordem; números como na lista)');
        const picks = o.pick.split(',').map((x) => x.trim());
        if (picks.length !== card.questions.length) throw new UsageError(`--pick precisa de ${card.questions.length} número(s), um por pergunta (recebi ${picks.length})`);
        const answers: Record<string, { option: number }> = {};
        card.questions.forEach((q, i) => {
          const n = Number(picks[i]);
          if (!/^\d+$/.test(picks[i]) || n < 1 || n > q.options.length) throw new UsageError(`pergunta ${i + 1}: --pick precisa de 1 a ${q.options.length} (recebi "${picks[i]}")`);
          answers[q.id] = { option: n - 1 };
        });
        let done;
        try {
          done = answerQuestion(dir, card.id, answers);
        } catch (e) {
          throw new UsageError((e as Error).message);
        }
        out(json, `Respondido: ${done.id} — ${card.questions.map((q, i) => `${i + 1}. ${done.answers?.[q.id]?.label}`).join(' · ')}`, done);
        return;
      }
      if (o.dismiss !== undefined) {
        let done;
        try {
          done = dismissQuestion(dir, o.dismiss);
        } catch (e) {
          throw new UsageError((e as Error).message);
        }
        out(json, `Dispensado: ${done.id}`, done);
        return;
      }
      const list = readQuestions(dir, o.all ? {} : { status: 'aberta' });
      out(json, formatQuestionList(list), list);
      return;
    }

    case 'selection': {
      const dir = need(0, 'a pasta do projeto');
      const { formatSelection, readSelection } = await import('../src/node/requests');
      const sel = readSelection(dir);
      out(json, formatSelection(sel), sel);
      return;
    }

    case 'svg': {
      const dir = need(0, 'a pasta do projeto');
      const file = need(1, 'o arquivo .svg');
      let fit: { width: number; height: number } | undefined;
      if (o.fit) {
        const m = o.fit.match(/^(\d+(?:\.\d+)?)x(\d+(?:\.\d+)?)$/i);
        if (!m) throw new UsageError('--fit precisa ser LARGURAxALTURA, ex.: --fit 800x600');
        fit = { width: Number(m[1]), height: Number(m[2]) };
      }
      const r = addSvgLayer(dir, file, { fit, scene: num(o.scene), x: num(o.x), y: num(o.y), name: o.name });
      out(json, `Camada vetorial "${r.layer.name}" (${r.layer.id}) adicionada à cena ${r.scene} em (${Math.round(r.layer.x)}, ${Math.round(r.layer.y)})`, {
        layer: r.layer,
        scene: r.scene,
      });
      return;
    }

    case 'procedural': {
      const sub = need(0, 'list | test | add');
      const proc = await import('../src/node/procedural');
      const jsonParams = (): Record<string, unknown> | undefined => {
        if (!o.params) return undefined;
        try {
          return JSON.parse(o.params);
        } catch (e) {
          throw new UsageError(`--params precisa ser JSON: ${(e as Error).message}`);
        }
      };
      if (sub === 'list') {
        const list = proc.listProcedurals(o.dir ? readProject(o.dir) : undefined);
        // default: every param on one compact line; --all (or one name) = one line per param with its label
        out(json, proc.formatProcedurals(list, o.all || !!args[1] ? true : 'compact'), list);
        return;
      }
      if (sub === 'test') {
        const target = need(1, 'o arquivo .js do procedural ou o nome de um existente');
        const isFile = fs.existsSync(target);
        if (!isFile && /\.(m?js|ts)$/i.test(target)) throw new Error(`arquivo não encontrado: ${path.resolve(target)}`);
        const r = await proc.testProcedural({
          ...(isFile ? { code: proc.readCode(target), name: path.basename(target).replace(/\.[^.]+$/, '') } : { name: target }),
          dir: o.dir, params: jsonParams(), seed: num(o.seed), stills: !!o.stills,
        });
        if (r.sheet && o.stills) fs.writeFileSync(o.stills, r.sheet);
        out(json, `${proc.formatTest(r)}${r.sheet ? `\nFolha de frames: ${path.resolve(o.stills!)}` : ''}`, { name: r.name, kind: r.kind, ...r.report });
        if (!r.report.ok) process.exitCode = 1;
        return;
      }
      if (sub === 'add') {
        const dir = need(1, 'a pasta do projeto');
        const name = need(2, 'o nome do procedural (ex.: marca.particulas)');
        const file = need(3, 'o arquivo .js com o código');
        if (!fs.existsSync(file)) throw new Error(`arquivo não encontrado: ${path.resolve(file)}`);
        const r = proc.addProcedural(dir, { name, code: fs.readFileSync(file, 'utf8') }, {
          replace: o.force, place: o.place ? { scene: num(o.scene), params: jsonParams(), seed: num(o.seed) } : undefined,
        });
        out(json, `Procedural "${name}" gravado${r.layer ? `; camada ${r.layer.id} criada` : ''}`, { name, layer: r.layer?.id ?? null });
        return;
      }
      throw new UsageError(`subcomando desconhecido: procedural ${sub} (use list, test ou add)`);
    }

    case 'component': {
      const sub = need(0, 'list | preview | add');
      const comp = await import('../src/node/component');
      const jsonArg = (v: string | undefined, what: string): Record<string, unknown> | undefined => {
        if (!v) return undefined;
        try {
          return JSON.parse(v);
        } catch (e) {
          throw new UsageError(`${what} precisa ser JSON: ${(e as Error).message}`);
        }
      };
      if (sub === 'list') {
        const list = comp.listComponents(o.dir ? readProject(o.dir) : undefined);
        out(json, comp.formatComponents(list, o.all ? true : 'compact'), list);
        return;
      }
      if (sub === 'preview') {
        const target = need(1, 'o nome do componente ou um arquivo .json com a definição');
        const isFile = fs.existsSync(target);
        if (!isFile && /\.json$/i.test(target)) throw new Error(`arquivo não encontrado: ${path.resolve(target)}`);
        if (o.duration !== undefined && !(num(o.duration)! > 0)) throw new Error('--duration precisa ser > 0');
        const r = await comp.previewComponent({
          ...(isFile ? { def: ComponentDefSchema.parse(JSON.parse(fs.readFileSync(target, 'utf8'))) } : { ref: target }),
          dir: o.dir, params: jsonArg(o.params, '--params'), duration: num(o.duration),
        });
        const file = path.resolve(o.stills ?? `${r.name.replace(/[^\w.-]+/g, '_')}-preview.png`);
        fs.writeFileSync(file, r.sheet);
        out(json, `Folha de frames: ${file} (${r.times.length} frames)`, { outPath: file, times: r.times });
        return;
      }
      if (sub === 'add') {
        const dir = need(1, 'a pasta do projeto');
        const file = need(2, 'o arquivo .json com a definição do componente');
        if (!fs.existsSync(file)) throw new Error(`arquivo não encontrado: ${path.resolve(file)}`);
        const def = ComponentDefSchema.parse(JSON.parse(fs.readFileSync(file, 'utf8')));
        const r = comp.addComponent(dir, def, { replace: o.force, place: o.place ? { scene: num(o.scene), params: jsonArg(o.params, '--params') } : undefined });
        out(json, `Componente "${def.name}" gravado${r.layer ? `; instância ${r.layer.id} criada` : ''}`, { name: def.name, layer: r.layer?.id ?? null });
        return;
      }
      throw new UsageError(`subcomando desconhecido: component ${sub} (use list, preview ou add)`);
    }

    case 'presets': {
      // the same objects as the MCP tool motion_presets, for the frame size of a project (or --width/--height)
      const { motionPresets } = await import('../mcp/presets');
      const size = args[0] ? readProject(args[0]).settings : { width: num(o.width) ?? 1080, height: num(o.height) ?? 1920 };
      const data = motionPresets(size.width, size.height);
      process.stdout.write(`${JSON.stringify(data, null, 2)}\n`);
      return;
    }

    case 'catalog': {
      const { formatSummaries, searchCatalog, CATEGORIES } = await import('../src/catalog');
      const category = o.category as never;
      if (o.category && !(CATEGORIES as readonly string[]).includes(o.category))
        throw new UsageError(`categoria desconhecida: ${o.category} (${CATEGORIES.join(', ')})`);
      const { withPreviews } = await import('../src/catalog/preview');
      const found = withPreviews(searchCatalog({ query: args.join(' '), category, energy: o.energy as never }));
      out(json, `${found.length} receita(s)\n${formatSummaries(found, o.all || found.length <= 3)}`, found);
      return;
    }

    case 'edit': {
      const dir = need(0, 'a pasta do projeto');
      const op = need(1, 'a operação (split, delete, close_gap, slip, transition, cut_on_beat)');
      const { EDIT_OPS, editProject } = await import('../src/node/edit');
      if (!(EDIT_OPS as readonly string[]).includes(op)) throw new UsageError(`operação desconhecida: ${op} (use ${EDIT_OPS.join(', ')})`);
      // times in the flexible notation: 2.4 / "f72" / "b12" / "bar3" / "b12+f3" (project fps and beat grid)
      const { timeArg } = await import('../src/node/timeArg');
      const p = readProject(dir);
      const r = editProject(dir, {
        op: op as (typeof EDIT_OPS)[number], layer: o.layer, at: timeArg(o.at, p, '--at'), scene: num(o.scene), ripple: !o['no-ripple'], delta: timeArg(o.delta, p, '--delta'),
        kind: o.kind as never, duration: timeArg(o.duration, p, '--duration'), color: o.color, next: o.next, division: num(o.division),
      }, { baseVersion: baseVersionArg(o['base-version']) });
      out(json, r.summary.join('\n'), { summary: r.summary });
      return;
    }

    case 'apply': {
      const dir = need(0, 'a pasta do projeto');
      const id = need(1, 'o id da receita (veja motionlabs catalog)');
      const { applyRecipe } = await import('../src/catalog');
      let params: unknown = {};
      if (o.params) {
        try {
          params = JSON.parse(o.params);
        } catch (e) {
          throw new UsageError(`--params precisa ser JSON: ${(e as Error).message}`);
        }
      }
      const project = readProject(dir);
      // "finish": the style's/brand's finish overlays (all scenes, or --scene N) — not a catalog recipe
      if (id === 'finish') {
        const { applyStyleFinish, styleLine } = await import('../src/node/styleFinish');
        const added = applyStyleFinish(project, o.scene !== undefined ? [num(o.scene)!] : undefined);
        if (!o['dry-run']) writeProject(dir, project, { baseVersion: baseVersionArg(o['base-version']) });
        out(json, `${o['dry-run'] ? 'Simulação (nada foi gravado): ' : ''}acabamento em ${added.length} cena(s): ${added.map((a) => `cena ${a.scene + 1} (${a.layers.join(', ') || 'nada no estilo'})`).join(' · ')}\n${styleLine(project)}`, { added });
        return;
      }
      const { timeArg } = await import('../src/node/timeArg');
      const r = applyRecipe(project, id, params, { scene: num(o.scene), layer: o.layer, at: timeArg(o.at, project, '--at') });
      // --dry-run: applied in memory only — the summary and the lint of the result, nothing written (QA P3-72)
      const dry = o['dry-run'];
      if (!dry) writeProject(dir, project, { baseVersion: baseVersionArg(o['base-version']) });
      const names = (ls: { id: string; name: string }[]) => ls.map((l) => `${l.name} (${l.id})`).join(', ');
      let lintText = '';
      let issues: unknown[] = [];
      if (dry) {
        const { formatLint, lintProject } = await import('../src/node/lint');
        const found = lintProject(project, { dir: resolveProjectDir(dir) });
        issues = found;
        lintText = `\n\nLint do resultado:\n${formatLint(found)}`;
      }
      out(
        json,
        [dry ? `Simulação (nada foi gravado): ${r.recipe.name} na cena ${r.scene}` : `${r.recipe.name} aplicada na cena ${r.scene}`,
          r.target && `camada animada: ${r.target.name} (${r.target.id})`,
          r.added.length && `camadas novas: ${names(r.added)}`, r.addedNext.length && `na próxima cena: ${names(r.addedNext)}`,
          ...r.notes.map((n) => `nota: ${n}`)].filter(Boolean).join('\n') + lintText,
        { recipe: r.recipe.id, scene: r.scene, target: r.target?.id ?? null, added: r.added.map((l) => l.id), addedNext: r.addedNext.map((l) => l.id), notes: r.notes,
          ...(dry ? { dryRun: true, issues } : {}) },
      );
      return;
    }

    case 'history': {
      const dir = need(0, 'a pasta do projeto');
      const restore = o.restore;
      if (restore) {
        // autor padrão (agente): quem usa a CLI são os agentes — um restore por aqui não pode bloquear o undo_round deles
        const r = restoreHistory(dir, restore);
        out(json, `Projeto devolvido ao estado de ${r.restored.at} (${r.restored.label}).${r.undoId ? ` Para refazer: motionlabs history ${dir} --restore ${r.undoId}` : ''}`, r);
      } else {
        const list = listHistory(dir);
        out(json, formatHistory(list), list);
      }
      return;
    }

    case 'info': {
      const infoDir = need(0, 'a pasta do projeto');
      const project = readProject(infoDir);
      out(json, `${describeProject(project)}\nversão: ${projectVersion(infoDir)} (passe --base-version ao gravar)`, project);
      return;
    }

    case 'assets': {
      const dir = need(0, 'a pasta do projeto');
      const files = args.slice(1);
      if (!files.length) throw new UsageError('informe os arquivos a importar');
      const assets = importAssets(dir, files, { fontFamily: o.family, fontWeight: num(o.weight) });
      // videos: extract the frame cache now, so the first render does not wait for it
      const frames = new Map((await prepareVideoFrames(resolveProjectDir(dir), assets)).map((r) => [r.asset.id, r]));
      const videoNote = (id: string) => {
        const r = frames.get(id);
        return !r ? '' : r.error ? `  (frames: ${r.error})` : `  ${r.frames} frames em cache`;
      };
      out(
        json,
        assets
          .map((a) => `${a.id}  ${a.type}  ${a.originalName}${a.width ? `  ${a.width}×${a.height}` : ''}${a.duration ? `  ${a.duration}s` : ''}${a.fps ? `  ${a.fps} fps${a.hasAudio ? ' com áudio' : ' sem áudio'}` : ''}${a.fontFamily ? `  família "${a.fontFamily}" peso ${a.fontWeight}` : ''}${videoNote(a.id)}`)
          .join('\n'),
        assets,
      );
      return;
    }

    case 'audio': {
      if (args[0] === 'sfx-auto' || args[0] === 'beat-cuts') {
        const gen = await import('../src/node/audioGen');
        const dir = resolveProjectDir(need(1, 'a pasta do projeto'));
        if (args[0] === 'sfx-auto') {
          const revealStyle = (o['reveal-style'] ?? 'hit') as 'hit' | 'riser-hit';
          if (!['hit', 'riser-hit'].includes(revealStyle)) throw new UsageError(`--reveal-style: use hit ou riser-hit (veio "${o['reveal-style']}")`);
          const r = gen.sfxForTransitions(dir, { dryRun: !!o['dry-run'], cuts: !!o.cuts, reveal: o.reveal, revealStyle });
          const line = (s: { kind: string; at: number; reason: string }) => `  ${s.at.toFixed(2)}s  ${s.kind.padEnd(7)} ${s.reason}`;
          const lines = [
            `${o['dry-run'] ? 'Simulação (nada foi gravado): ' : ''}${r.add.length} efeito(s) ${o['dry-run'] ? 'a pôr' : 'postos'} (sfx com alignPeak, volume baixo)`,
            ...r.add.map(line),
            ...(r.skipped.length ? [`${r.skipped.length} já tinham som (pulados):`, ...r.skipped.map(line)] : []),
            ...(!r.add.length && !r.skipped.length ? ['  nada a sonorizar: nenhuma transição com cobertura nem clique de cursor (use --cuts para cortes secos)'] : []),
          ];
          out(json, lines.join('\n'), r);
          return;
        }
        const every = (o.every ?? 'beat') as 'beat' | 'half' | 'bar';
        if (!['beat', 'half', 'bar'].includes(every)) throw new UsageError(`--every: use beat, half ou bar (veio "${o.every}")`);
        const keep = o.keep ? String(o.keep).split(',').map((k) => k.trim()).filter(Boolean) : undefined;
        const r = gen.beatCuts(dir, { apply: !!o.apply, every, keep, readingTime: !o['ignore-reading'] });
        const fmtS = (v: number) => v.toFixed(2);
        const lines = [
          `Grade: ${r.grid.bpm} BPM, 1º tempo ${r.grid.offset}s, passo ${r.grid.step}s (${every})`,
          ...(r.cuts.length ? r.cuts.map((c) => `  corte cena ${c.scene} → ${c.scene + 1}: ${c.from}s → ${c.to}s (${c.delta > 0 ? '+' : ''}${c.delta}s)`) : ['  todos os cortes já caem na grade (ou estão protegidos)']),
          ...r.durations.map((d) => `  cena ${d.scene}: ${d.from} → ${d.to} s${d.to < d.from ? ' (encurta: confira o tempo de leitura)' : ''}`),
          ...r.notes.map((n) => `  · ${n}`),
          r.cuts.length ? (r.applied ? 'Aplicado (project.json gravado). Tempos das cenas daqui em diante:' : 'Só a proposta: rode de novo com --apply para mudar os cortes. Tempos que as cenas teriam:') : '',
          ...(r.cuts.length ? ['  cena  id                início   duração', ...r.scenes.map((c) => `  ${String(c.scene).padStart(4)}  ${c.id.slice(0, 16).padEnd(16)}  ${fmtS(c.start).padStart(6)}s  ${fmtS(c.duration).padStart(6)}s${c.kept ? '  (protegida)' : c.changed ? '  *' : ''}`)] : []),
        ].filter(Boolean);
        out(json, lines.join('\n'), r);
        return;
      }
      if (args[0] === 'plan') {
        const gen = await import('../src/node/audioGen');
        const style = (o.style ?? 'tech') as (typeof gen.MUSIC_STYLES)[number];
        if (!gen.MUSIC_STYLES.includes(style)) throw new UsageError(`--style: use ${gen.MUSIC_STYLES.join(', ')} (veio "${o.style}")`);
        const duration = num(o.duration);
        if (duration === undefined) throw new UsageError('audio plan precisa de --duration <s> (a duração do vídeo)');
        const sec = (v: string | undefined, what: string) => (v === undefined ? undefined : Number.isFinite(Number(v)) ? Number(v) : (() => { throw new UsageError(`${what}: em segundos no plan (scene:<id> só no audio music, com o projeto gravado)`); })());
        const m = gen.musicPlan({ style, duration, bpm: num(o.bpm), key: o.key, seed: num(o.seed), dropAt: sec(o['drop-at'], '--drop-at'), resolveAt: sec(o['resolve-at'], '--resolve-at') });
        const r3 = (v: number) => Math.round(v * 1000) / 1000;
        const lines = [
          `Plano da trilha ${m.style} (nada gravado) · ${Number.isInteger(m.bpm) ? m.bpm : m.bpm.toFixed(2)} BPM · ${m.key} · ${m.duration} s`,
          `  batida ${r3(m.beat)} s · compasso ${r3(m.barSec)} s · 1º tempo ${m.offset} s${m.drop > 0 ? ` · drop em ${m.drop} s` : ''} · final em ${m.resolveAt} s`,
          `  cortes na batida: ${m.offset} + k × ${r3(m.beat)} s. Depois de gravar o projeto, rode audio music com as MESMAS opções.`,
        ];
        out(json, lines.join('\n'), m);
        return;
      }
      if (args[0] === 'styles' || args[0] === 'music' || args[0] === 'sfx') {
        const gen = await import('../src/node/audioGen');
        if (args[0] === 'styles') {
          const lines = [
            'Trilhas (motionlabs audio music <pasta> --style …):',
            ...gen.MUSIC_STYLES.map((s) => `  ${s.padEnd(10)} ${gen.STYLE_INFO[s].bpm[0]} BPM (${gen.STYLE_INFO[s].bpm[1]}–${gen.STYLE_INFO[s].bpm[2]}) · ${gen.STYLE_INFO[s].key} · ${gen.STYLE_INFO[s].what} — ${gen.STYLE_INFO[s].use}`),
            'Efeitos (motionlabs audio sfx <pasta> <tipo> --at s):',
            ...gen.SFX_KINDS.map((k) => `  ${k.padEnd(10)} ${gen.SFX_DURATIONS[k].def} s (${gen.SFX_DURATIONS[k].min}–${gen.SFX_DURATIONS[k].max}) · ${gen.SFX_DURATIONS[k].what}`),
          ];
          out(json, lines.join('\n'), { music: gen.MUSIC_STYLES.map((s) => ({ style: s, ...gen.STYLE_INFO[s] })), sfx: gen.SFX_KINDS.map((k) => ({ kind: k, ...gen.SFX_DURATIONS[k] })) });
          return;
        }
        const dir = resolveProjectDir(need(1, 'a pasta do projeto'));
        if (args[0] === 'music') {
          const style = (o.style ?? 'tech') as (typeof gen.MUSIC_STYLES)[number];
          if (!gen.MUSIC_STYLES.includes(style)) throw new UsageError(`--style: use ${gen.MUSIC_STYLES.join(', ')} (veio "${o.style}")`);
          const r = gen.musicAsset(dir, { style, bpm: num(o.bpm), key: o.key, seed: num(o.seed), duration: num(o.duration), volume: num(o.volume), add: !o['no-add'], dropAt: o['drop-at'], resolveAt: o['resolve-at'] });
          const m = r.music;
          const bpmTxt = Number.isInteger(m.bpm) ? String(m.bpm) : m.bpm.toFixed(2);
          const lines = [
            `Trilha ${m.style} · ${bpmTxt} BPM · ${m.key} · ${m.duration} s · semente ${m.seed} → ${r.asset.id}  ${r.asset.originalName}`,
            `  ${m.drop > 0 ? `intro 0–${m.drop}s · drop em ${m.drop}s · ` : ''}final (acorde de resolução) em ${m.resolveAt}s · ${m.lufs} LUFS · pico ${m.truePeakDb} dBTP`,
            r.clip ? `  no projeto: clipe ${r.clip.id} (música; trilhas geradas antes saíram), settings.beat = ${bpmTxt} BPM / 1º tempo ${m.offset}s, ${m.drop > 0 ? 'marcadores "drop" e "final"' : 'marcador "final" (curta demais para intro)'}` : '  só o asset (--no-add): use audioTrack(asset) no projeto',
          ];
          out(json, lines.join('\n'), r);
          return;
        }
        const kind = need(2, `o tipo de efeito (${gen.SFX_KINDS.join(', ')})`) as (typeof gen.SFX_KINDS)[number];
        if (!gen.SFX_KINDS.includes(kind)) throw new UsageError(`tipo de efeito desconhecido: ${kind} (use: ${gen.SFX_KINDS.join(', ')})`);
        const at = num(o.at);
        const r = gen.sfxAsset(dir, kind, { at, duration: num(o.duration), brightness: num(o.brightness), pitch: num(o.pitch), seed: num(o.seed), volume: num(o.volume) });
        const lines = [
          `Efeito ${kind} · ${Math.round(r.sfx.duration * 1000) / 1000} s · pico em ${Math.round(r.sfx.peakAt * 1000) / 1000} s do início → ${r.asset.id}  ${r.asset.originalName}`,
          r.clip ? `  no projeto: clipe sfx ${r.clip.id} com alignPeak — o pico cai em ${at}s` : "  só o asset (sem --at): audioTrack(asset, { role: 'sfx', start: t, alignPeak: true })",
        ];
        out(json, lines.join('\n'), r);
        return;
      }
      if (args[0] !== 'analyze') throw new UsageError(args[0] ? `subcomando desconhecido: audio ${args[0]} (use: audio analyze | music | sfx | styles)` : 'faltou o subcomando (analyze, music, sfx ou styles)');
      const dir = resolveProjectDir(need(1, 'a pasta do projeto'));
      const project = readProject(dir);
      const wanted = args[2];
      const audio = project.assets.filter((a) => a.type === 'audio');
      const list = audio.filter((a) => !wanted || a.id === wanted || a.originalName === wanted);
      if (!list.length) {
        if (!wanted) throw new Error('o projeto não tem assets de áudio (importe com: motionlabs assets <pasta> trilha.mp3)');
        throw new Error(`asset de áudio não encontrado: ${wanted}${audio.length ? ` (áudios do projeto: ${audio.map((a) => `${a.id} ${a.originalName}`).join(', ')})` : ' (o projeto não tem áudios)'}`);
      }
      // one unreadable file must not stop the others (unless it is the one asked for)
      const results: ({ asset: string; name: string } & ReturnType<typeof analyzeAsset>)[] = [];
      for (const a of list) {
        try {
          results.push({ asset: a.id, name: a.originalName, ...analyzeAsset(dir, a) });
        } catch (e) {
          if (wanted) throw e;
          console.error(`Aviso: ${a.id}  ${a.originalName}  pulado: ${(e as Error).message}`);
        }
      }
      if (!results.length) throw new Error('nenhum áudio do projeto pôde ser analisado');
      const lines = results.map((r) => {
        const a = r.analysis;
        const what = a.hasBeat ? `${a.bpm} BPM · 1º tempo ${a.offset}s · confiança ${a.confidence}` : `sem batida detectável (confiança ${a.confidence})`;
        return `${r.asset}  ${r.name}  ${what} · ${a.duration}s  → ${path.relative(process.cwd(), r.file)}`;
      });
      if (o['set-beat']) {
        const a = results.find((r) => r.analysis.hasBeat)?.analysis;
        if (a) {
          project.settings.beat = { bpm: a.bpm, offset: a.offset, beatsPerBar: a.beatsPerBar };
          writeProject(dir, project);
          lines.push(`settings.beat atualizado (${a.bpm} BPM)`);
        } else {
          lines.push('settings.beat NÃO alterado: nenhum áudio com batida detectável');
          process.exitCode = 2;
        }
      }
      out(
        json,
        lines.join('\n'),
        results.map((r) => ({ asset: r.asset, file: r.file, ...r.analysis, envelope: { rate: r.analysis.envelope.rate, length: r.analysis.envelope.values.length } })),
      );
      return;
    }

    case 'lottie': {
      if (args[0] !== 'export') throw new UsageError(args[0] ? `subcomando desconhecido: lottie ${args[0]} (use: lottie export)` : 'faltou o subcomando (export)');
      const dir = need(1, 'a pasta do projeto');
      const r = exportLottie(dir, args[2], { scene: num(o.scene), background: !o['no-background'], embedImages: !o['no-embed'] });
      const s = r.stats;
      const lines = [
        `Lottie: ${r.outPath} (${(r.bytes / 1024).toFixed(1)} KB · ${s.layers} camadas · ${s.precomps} precomps${s.baked ? ` · ${s.baked} propriedades assadas` : ''}${s.skipped ? ` · ${s.skipped} sem equivalente` : ''})`,
        ...(r.warnings.length ? ['O que não mapeou exatamente:', ...r.warnings.map((w) => `  - ${w}`)] : ['Tudo mapeou exatamente.']),
      ];
      out(json, lines.join('\n'), r);
      return;
    }

    case 'review': {
      // validate + lint (+ --pixels) + contact sheet in one engine session: the fast iteration step
      const dir = resolveProjectDir(need(0, 'a pasta do projeto'));
      const { formatReview, reviewProject } = await import('../src/node/review');
      const { timeArg, timesArg } = await import('../src/node/timeArg');
      const tp = readProject(dir);
      const r = await reviewProject(dir, {
        every: timeArg(o.every, tp, '--every'),
        times: timesArg(o.times, tp, '--times'),
        width: num(o.width),
        columns: num(o.columns),
        pixels: !!o.pixels,
        video: !o['no-video'],
        lint: { rules: await lintRules(o) },
      });
      let target: string | undefined;
      if (r.sheet) {
        target = path.resolve(args[1] ?? path.join(dir, 'review.png'));
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, r.sheet);
      }
      const { directionSummary } = await import('../src/node/direction');
      out(json, formatReview(r, target ? `Folha: ${target}` : undefined, o.all, o.group ? tp : undefined) + directionSummary(dir), { invalid: r.invalid, issues: r.issues, sheet: target ?? null, times: r.times, seconds: r.seconds, critique: r.critique ?? null, checks: r.checks, memory: r.memory ?? null });
      if (r.invalid.length || r.issues.some((i) => i.severity === 'error')) process.exitCode = 1;
      return;
    }

    case 'storyboard': {
      // the formal step before the MP4: scene grid, beat map and 4 key stills
      const dir = resolveProjectDir(need(0, 'a pasta do projeto'));
      const { formatStoryboard, storyboardProject } = await import('../src/node/storyboard');
      const r = await storyboardProject(dir, { width: num(o.width) });
      let target: string | undefined;
      if (r.sheet) {
        target = path.resolve(args[1] ?? path.join(dir, 'storyboard.png'));
        fs.mkdirSync(path.dirname(target), { recursive: true });
        fs.writeFileSync(target, r.sheet);
      }
      out(json, formatStoryboard(r, target ? `Stills: ${target}` : undefined), { scenes: r.scenes, beat: r.beat, times: r.times, sheet: target ?? null });
      return;
    }

    case 'stills': {
      const dir = need(0, 'a pasta do projeto');
      const target = args[1] ?? path.join(resolveProjectDir(dir), 'stills.png');
      const { writeStills } = await import('../src/node/engine');
      const { uniformNotes } = await import('../src/node/engineState');
      const { timeArg, timesArg } = await import('../src/node/timeArg');
      const tp = readProject(dir);
      const r = await writeStills(dir, target, {
        every: timeArg(o.every, tp, '--every'),
        times: timesArg(o.times, tp, '--times'),
        columns: num(o.columns),
        thumbWidth: num(o.width),
        cuts: o.cuts ? true : undefined,
      });
      out(
        json,
        [
          `Folha de frames: ${r.outPath} (${r.times.length} frames)`,
          ...uniformNotes(r.uniform),
        ].join('\n'),
        { outPath: r.outPath, times: r.times, uniform: r.uniform },
      );
      return;
    }

    case 'render': {
      const dir = resolveProjectDir(need(0, 'a pasta do projeto'));
      // a terminal gets a live counter; a pipe or log file gets one line every 10% (no wall of \r)
      const tty = process.stderr.isTTY;
      let lastStep = -1;
      const progress = (f: number, t: number, s: string) => {
        if (tty) return void process.stderr.write(`\r  ${s} ${f}/${t} frames   `);
        const step = Math.floor((f / Math.max(1, t)) * 10);
        if (step > lastStep) {
          lastStep = step;
          process.stderr.write(`  ${s} ${f}/${t} frames (${step * 10}%)\n`);
        }
      };
      // no --format: the output's extension decides (saida.mov → mov-alpha, .webm → webm-alpha, .gif → gif)
      const byExt = args[1] ? EXPORT_FORMATS.find((f) => FORMAT_INFO[f].ext === path.extname(args[1]).toLowerCase()) : undefined;
      const format = (o.format ?? byExt ?? 'mp4') as ExportFormat;
      if (!isExportFormat(format)) throw new UsageError(`formato desconhecido: ${o.format} (use ${EXPORT_FORMATS.join(', ')})`);
      if (args[1] && format !== 'png' && path.extname(args[1]).toLowerCase() !== FORMAT_INFO[format].ext) {
        console.error(`Aviso: o formato ${format} grava ${FORMAT_INFO[format].ext}, mas a saída termina em ${path.extname(args[1]) || '(sem extensão)'} — use --format ou ajuste a extensão.`);
      }
      // --draft: metade da resolução e do fps, encode rápido — só mp4, e por padrão grava ao lado do final (<nome>.draft.mp4)
      if (o.draft && format !== 'mp4') {
        console.error('Recusado: draft só sai em mp4');
        process.exitCode = 2;
        return;
      }
      const target = args[1] ?? path.join(dir, 'exports', `${path.basename(dir).replace(/\.motion$/, '')}${format === 'png' ? '-png' : o.draft ? '.draft' : ''}${FORMAT_INFO[format].ext}`);
      // nada mudou desde o último render deste arquivo: não abre navegador nem ffmpeg (--force refaz)
      const info = FORMAT_INFO[format];
      const gifOpts = format === 'gif' ? { gif: { fps: num(o.fps), width: num(o.width) } } : {};
      if (!o.force) {
        try {
          const { renderStatus } = await import('../src/node/renderMeta');
          const st = renderStatus(dir, path.resolve(target), {
            format, transparent: info.alpha === 'always' || (info.alpha === 'optional' && !!o.transparent), draft: !!o.draft, ...gifOpts,
          });
          if (st.state === 'current' && st.meta) {
            out(json, `Já está renderizado e atualizado: ${path.resolve(target)} (nada mudou desde o último render; --force refaz)`, { upToDate: true, outPath: path.resolve(target), ...st.meta });
            return;
          }
        } catch {
          /* project.json inválido ou meta ilegível: segue e o render diz o que houver */
        }
      }
      const { loudnessLine, renderVideo, reusedLine } = await import('../src/node/engine');
      const r = await renderVideo(dir, target, json ? undefined : progress, {
        concurrency: num(o.concurrency), format, transparent: !!o.transparent, dedup: !o['no-dedup'], draft: !!o.draft,
        ...gifOpts,
      });
      if (!json && tty) process.stderr.write('\n');
      if (!json) for (const w of r.warnings) console.error(`Aviso: ${w}`);
      const lufs = r.loudness ? `\n${loudnessLine(r.loudness)}` : '';
      // mp4: confere todos os quadros do arquivo que saiu (o mesmo do comando check); --no-check pula
      let checked: (Awaited<ReturnType<typeof import('../src/node/videoCheck').checkVideo>> | { error: string }) | undefined;
      let checkedText = '';
      if (format === 'mp4' && !o['no-check']) {
        const { checkVideo, formatVideoCheckBrief } = await import('../src/node/videoCheck');
        try {
          checked = await checkVideo(r.outPath, { dir });
          checkedText = `\n${formatVideoCheckBrief(checked)}`;
        } catch (e) {
          checked = { error: (e as Error).message };
          checkedText = `\nvideo_check: não rodou (${(e as Error).message.split('\n')[0]})`;
        }
      }
      out(json, `${FORMAT_INFO[format].label}: ${r.outPath} (${r.width}×${r.height}, ${r.durationSec}s, ${r.frames} frames, ${r.seconds.toFixed(1)}s)${lufs}${checkedText}${reusedLine(r) ? `\n${reusedLine(r)}` : ''}`, checked ? { ...r, check: checked } : r);
      return;
    }

    case 'check': {
      const arg = need(0, 'o MP4 ou a pasta do projeto');
      const abs = path.resolve(arg);
      const isDir = fs.existsSync(abs) && fs.statSync(abs).isDirectory();
      const dirArg = isDir || path.basename(abs) === 'project.json' ? resolveProjectDir(arg) : o.dir ? resolveProjectDir(o.dir) : undefined;
      // uma pasta: o MP4 padrão do render (exports/<nome>.mp4)
      const file = isDir || path.basename(abs) === 'project.json' ? path.join(dirArg!, 'exports', `${path.basename(dirArg!).replace(/\.motion$/, '')}.mp4`) : abs;
      if (!fs.existsSync(file)) throw new Error(`MP4 não encontrado: ${file} (rode motionlabs render antes)`);
      const { checkVideo, formatVideoCheck } = await import('../src/node/videoCheck');
      const r = await checkVideo(file, { dir: dirArg, start: num(o.start), end: num(o.end) });
      out(json, formatVideoCheck(r), r);
      return;
    }

    case 'run': {
      const script = need(0, 'o script (.ts ou .js)');
      const { pathToFileURL } = await import('node:url');
      // the script sees its own args as if it had been run directly
      process.argv = [process.argv[0], path.resolve(script), ...process.argv.slice(4)];
      // a .ts outside an ESM package would load as CommonJS (no top-level await): run it as .mts next to itself
      let file = path.resolve(script);
      let temp: string | null = null;
      if (/\.ts$/.test(file) && !nearestIsEsm(path.dirname(file))) {
        temp = file.replace(/\.ts$/, `.motionlabs-run-${process.pid}.mts`);
        fs.copyFileSync(file, temp);
        file = temp;
      }
      try {
        await import(pathToFileURL(file).href);
        // scripts that start renders without awaiting them (an async IIFE, .then chains): wait for the engine work
        while (engineWork.inflight > 0 || Date.now() - engineWork.lastEnded < 300) await new Promise((r) => setTimeout(r, 200));
      } finally {
        if (temp) fs.rmSync(temp, { force: true });
      }
      return;
    }

    case 'schema': {
      const schema = JSON.stringify(projectJsonSchema(), null, 2);
      if (args[0]) {
        fs.writeFileSync(args[0], schema);
        out(json, `JSON Schema salvo em ${path.resolve(args[0])}`, { outPath: path.resolve(args[0]) });
      } else process.stdout.write(schema + '\n');
      return;
    }

    case 'doctor': {
      const { doctor, formatDoctor } = await import('../src/node/doctor');
      const r = await doctor();
      out(json, formatDoctor(r), r);
      if (!r.ok) process.exitCode = 1;
      return;
    }

    case 'guide': {
      // no name: the core (read whole); a name: one of the references listed in the core's index
      const { readGuide, guideRefs } = await import('./paths');
      if (args[0] === 'lista') {
        out(json, `Referências do guia (motionlabs guide <nome>): ${guideRefs().join(', ')}`, { refs: guideRefs() });
        return;
      }
      process.stdout.write(readGuide(args[0]));
      return;
    }

    case 'studio':
    case 'serve': {
      if (o.projects) {
        process.env.MOTION_PROJECTS_DIR = path.resolve(o.projects);
        // renders from the editor land next to the projects (videos/exports), not inside the package
        process.env.MOTION_EXPORTS_DIR ??= path.join(path.resolve(o.projects), 'exports');
      }
      if (o.port) process.env.PORT = o.port;
      await import('../server/index');
      return;
    }

    case 'setup': {
      const { setup, externalSnippets } = await import('./setup');
      const changes = setup({
        root: args[0] ?? process.cwd(),
        targets: o.only ? (o.only.split(',') as never) : undefined,
        videosDir: o.videos,
        dryRun: o['dry-run'],
      });
      const human = [
        o['dry-run'] ? 'Simulação (nada foi gravado):' : 'Motionlabs plugado:',
        ...changes.map((c) => `  ${c.action.padEnd(9)} ${c.file}  — ${c.note}`),
        '',
        'Reinicie o agente (ou recarregue o MCP) para ele enxergar as ferramentas "motionlabs".',
        '',
        externalSnippets(),
      ].join('\n');
      out(json, human, changes);
      return;
    }

    case 'connect': {
      const { externalSnippets, mcpCommand } = await import('./setup');
      out(json, externalSnippets(), mcpCommand());
      return;
    }

    case 'mcp': {
      if (o.http) {
        // remote agents: MCP over HTTP, confined to --root, token required off localhost
        const { startMcpHttp } = await import('../mcp/http');
        await startMcpHttp({
          port: num(o.port) ?? 7420,
          host: o.host ?? '127.0.0.1',
          token: o.token ?? process.env.MOTIONLABS_TOKEN,
          root: path.resolve(o.root ?? process.env.MOTIONLABS_ROOT ?? process.cwd()),
        });
        return;
      }
      const { startMcpServer } = await import('../mcp/server');
      await startMcpServer();
      return;
    }

    default:
      throw new UsageError(`comando desconhecido: ${cmd}`);
  }
}

/** `--base-version <v>`: the 12-hex version read before editing; a malformed one is a usage error. */
function baseVersionArg(v: string | undefined): string | undefined {
  if (v !== undefined && !/^[0-9a-f]{12}$/.test(v)) throw new UsageError(`--base-version: esperava 12 caracteres hexadecimais (a versão de project_read), veio "${v}"`);
  return v;
}

/** Wrong arguments/syntax: the error is followed by the usage of that command (not the whole help). */
class UsageError extends Error {}

/** `--off a,b` / `--only a,b` → lint rule switches (shared by lint and review; unknown rule names are a usage error). */
async function lintRules(o: { off?: string; only?: string }): Promise<Record<string, boolean>> {
  const { LINT_RULES } = await import('../src/node/lint');
  const list = (v?: string) => (v ? v.split(',').map((s) => s.trim()).filter(Boolean) : []);
  const unknown = [...list(o.off), ...list(o.only)].filter((r) => !(LINT_RULES as readonly string[]).includes(r));
  if (unknown.length) throw new UsageError(`regra desconhecida: ${unknown.join(', ')} (regras: ${LINT_RULES.join(', ')})`);
  const rules: Record<string, boolean> = {};
  if (o.only) for (const r of LINT_RULES) rules[r] = list(o.only).includes(r);
  for (const r of list(o.off)) rules[r] = false;
  return rules;
}

/** The HELP lines of one command (its usage lines + indented option lines), or null when it is not a command. */
function commandHelp(cmd: string | undefined): string | null {
  if (!cmd) return null;
  const picked: string[] = [];
  let inside = false;
  for (const l of HELP.split('\n')) {
    const m = /^  (\S+)/.exec(l);
    if (m) inside = m[1] === cmd;
    else if (!/^ {3,}\S/.test(l)) inside = false;
    if (inside) picked.push(l);
  }
  return picked.length ? picked.join('\n') : null;
}

main()
  .then(async () => {
    const cmd = process.argv[2];
    if (cmd !== 'studio' && cmd !== 'serve' && cmd !== 'mcp') {
      await stopEngineIfLoaded();
      process.exit(process.exitCode ?? 0);
    }
  })
  .catch(async (e) => {
    if (e instanceof ConflictError) {
      // the project changed after --base-version: nothing was written (exit 3, apart from 1 = other errors)
      console.error(refusalFromError(e).content[0].text);
      await stopEngineIfLoaded().catch(() => undefined);
      process.exit(3);
    }
    if (e instanceof UsageError) {
      const usage = commandHelp(process.argv[2]);
      console.error(`Erro: ${e.message}\n\n${usage ? `Uso:\n${usage}\n\nTodos os comandos: motionlabs help` : HELP}`);
    } else console.error(`Erro: ${(e as Error).message}`);
    await stopEngineIfLoaded().catch(() => undefined);
    process.exit(1);
  });


/** Is the nearest package.json (from dir upwards) an ES module package? */
function nearestIsEsm(dir: string): boolean {
  for (let d = dir; ; d = path.dirname(d)) {
    const p = path.join(d, 'package.json');
    if (fs.existsSync(p)) {
      try {
        return JSON.parse(fs.readFileSync(p, 'utf8')).type === 'module';
      } catch {
        return false;
      }
    }
    if (path.dirname(d) === d) return false;
  }
}
