// Gera o pacote distribuível do plugin do Claude Code (marketplace + plugin) numa pasta FORA deste repositório.
//   npm run plugin:build -- --out <pasta>        (padrão: ../Motionlabs-plugin)
// O pacote não leva código-fonte: leva a CLI e o MCP já compilados (dist/cli), a página de render (dist/render), o
// runner de procedurais, o guia do agente, a skill e os agentes (com os nomes das ferramentas do plugin).
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
// @ts-expect-error plain .mjs without types
import { bundleCli } from '../bin/cli-build.mjs';
import { buildMcpServer } from '../mcp/server';
import { buildRenderPage } from '../src/node/renderBundle';
import { buildProceduralRunner } from '../src/node/proceduralCheck';

const ROOT = path.resolve(import.meta.dirname, '..');
export const PLUGIN = 'motionlabs';
export const SERVER = 'motionlabs';
export const TOOL_PREFIX = `mcp__plugin_${PLUGIN}_${SERVER}__`;

const DESCRIPTION = 'Motor de vídeo de motion design para o Claude Code: um diretor, um montador e um crítico levam o briefing até o MP4.';
const KEYWORDS = ['video', 'motion-design', 'animacao', 'mp4', 'mcp'];

/** nomes das ferramentas do servidor MCP (`listTools` por transporte em memória) */
export async function mcpToolNames(): Promise<string[]> {
  const server = buildMcpServer();
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'build-plugin', version: '1.0.0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  try {
    return (await client.listTools()).tools.map((t) => t.name);
  } finally {
    await client.close();
  }
}

/** `mcp__motionlabs__<x>` → `mcp__plugin_motionlabs_motionlabs__<x>`; ferramenta que o servidor não tem derruba o build */
export function rewriteAgentTools(md: string, known: Set<string>): string {
  return md.replace(/mcp__motionlabs__(\w+)/g, (_all, x: string) => {
    if (!known.has(x)) throw new Error(`agente pede ferramenta inexistente: ${x}`);
    return TOOL_PREFIX + x;
  });
}

/** cada regra casa exatamente uma vez; senão o build quebra (o texto original mudou e a regra precisa de revisão) */
export function applyRewrites(file: string, md: string, rules: [from: string | RegExp, to: string][]): string {
  let out = md;
  for (const [from, to] of rules) {
    const n = typeof from === 'string' ? out.split(from).length - 1 : [...out.matchAll(new RegExp(from.source, from.flags.includes('g') ? from.flags : `${from.flags}g`))].length;
    if (n !== 1) throw new Error(`${file}: a regra ${String(from)} casou ${n} vez(es), esperava 1 (o texto original mudou?)`);
    out = out.replace(from, () => to);
  }
  return out;
}

/** o que nos agentes do repositório não vale no plugin (sem CLI por npx) */
export const TEXT_REWRITES: Record<string, [string | RegExp, string][]> = {
  'motionlabs-diretor.md': [
    [/ contra Remotion e \w+(?=,)/, ''],
    ['(MCP `motion_guide`, ou `npx motionlabs guide`)', '(`motion_guide`)'],
  ],
  'motionlabs-critico.md': [
    ['`npx motionlabs stills <pasta> <scratch>/geral.png --every 0.25`', '`render_stills` com `every: 0.25`'],
    ['Rode `npx motionlabs review <pasta>`', 'Rode `project_review`'],
  ],
};

/** só hashes: os nomes não ficam em arquivo nenhum do repositório */
export const FORBIDDEN_WORDS: { sha256: string; prefixLen?: number }[] = [
  { sha256: '7a4fe812407a369f32d3b42283a86b96aa0c734fd5a60438ed6ed58e5a695217' },
  { sha256: 'cdb3390c4459e96f53175a272d3a94fcd327bf1333154add3b18757a0ac54030' },
  { sha256: '4199648a2a1ebbd3cc30ff4fb12cc3a18f14ed41394da8e5e1ba83f972d5fd2e', prefixLen: 4 },
  { sha256: '790bc4bd0bbdad00bf16865b0464ff01fcab7411f37f2447be01c71e614a7b87' },
  { sha256: '5ffdc8c7e252fc2893c10408d011555bcf5ebc17ecad8ac6d5c317466401af7e' },
];

const hashCache = new Map<string, string>();
const sha256 = (s: string) => {
  let h = hashCache.get(s);
  if (h === undefined) {
    h = createHash('sha256').update(s).digest('hex');
    hashCache.set(s, h);
  }
  return h;
};

/**
 * Índices (em `words`) das entradas que o texto contém: compara o hash de cada palavra (`[a-z0-9]+`, minúsculas, sem
 * acento), de cada par de palavras vizinhas juntado e, com `prefixLen`, dos primeiros caracteres de cada palavra.
 */
export function wordHits(text: string, words: { sha256: string; prefixLen?: number }[] = FORBIDDEN_WORDS): number[] {
  const toks = text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().match(/[a-z0-9]+/g) ?? [];
  const wanted = new Map<string, number[]>();
  words.forEach((w, i) => wanted.set(w.sha256, [...(wanted.get(w.sha256) ?? []), i]));
  const hit = new Set<number>();
  const test = (s: string, idx?: number) => {
    for (const i of wanted.get(sha256(s)) ?? []) if (idx === undefined ? true : words[i].prefixLen === idx) hit.add(i);
  };
  const prefixLens = [...new Set(words.map((w) => w.prefixLen).filter((n): n is number => !!n))];
  for (let k = 0; k < toks.length; k++) {
    test(toks[k]);
    if (k + 1 < toks.length) test(toks[k] + toks[k + 1]);
    for (const n of prefixLens) if (toks[k].length > n) test(toks[k].slice(0, n), n);
  }
  return [...hit].sort((a, b) => a - b);
}

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
function pathForms(p: string): RegExp[] {
  if (p.length < 4) return []; // "C:\" ou "/" casariam com tudo
  const fwd = p.replace(/\\/g, '/');
  return [...new Set([p, p.replace(/\\/g, '\\\\'), fwd])].map((f) => new RegExp(esc(f), 'i'));
}
/** caminhos da máquina de quem gera: letra de unidade com barra invertida, <unidade>:/users|motionlabs, home e cwd */
export const MACHINE_PATHS: RegExp[] = [/\b[a-z]:\\/i, /\b[a-z]:\/(users|motionlabs)/i, ...pathForms(os.homedir()), ...pathForms(process.cwd())];

const TEXT_EXT = new Set(['.md', '.json', '.mjs', '.js', '.css', '.html', '.txt', '.yml']);

function walkText(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))) {
    if (e.name === 'node_modules' || e.name === '.git') continue;
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walkText(p, out);
    else if (TEXT_EXT.has(path.extname(e.name).toLowerCase())) out.push(p);
  }
  return out;
}

/** nomes proibidos (por hash) e caminhos da máquina nos arquivos de texto de `dir`; `match` de nome nunca mostra o nome */
export function scanForbidden(dir: string, words: { sha256: string; prefixLen?: number }[] = FORBIDDEN_WORDS): { file: string; line: number; match: string }[] {
  const hits: { file: string; line: number; match: string }[] = [];
  for (const file of walkText(dir)) {
    const lines = fs.readFileSync(file, 'utf8').split(/\r?\n/);
    lines.forEach((text, i) => {
      for (const re of MACHINE_PATHS) {
        const m = re.exec(text);
        if (m) {
          hits.push({ file, line: i + 1, match: text.slice(Math.max(0, m.index - 10), m.index + m[0].length + 20).trim() });
          break;
        }
      }
      if (text.length && wordHits(text, words).length) hits.push({ file, line: i + 1, match: 'nome proibido' });
    });
  }
  return hits;
}

function listFiles(dir: string, out: string[] = []): string[] {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) {
      if (e.name !== '.git') listFiles(p, out); // o .git do repositório do pacote não conta
    } else out.push(p);
  }
  return out;
}

const read = (...p: string[]) => fs.readFileSync(path.join(ROOT, ...p), 'utf8');
function put(out: string, rel: string, content: string | Buffer) {
  const to = path.join(out, rel);
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.writeFileSync(to, content);
}
const putJson = (out: string, rel: string, v: unknown) => put(out, rel, `${JSON.stringify(v, null, 2)}\n`);

/**
 * O vite junta a config do repositório (que tem as duas páginas) com a entrada pedida, então sai o editor junto:
 * tira index.html e os arquivos `main-*`, desde que nenhum outro arquivo da página de render dependa deles.
 */
function pruneEditor(dir: string) {
  const assets = path.join(dir, 'assets');
  const mains = fs.readdirSync(assets).filter((f) => /^main-/.test(f));
  const others = fs.readdirSync(assets).filter((f) => !mains.includes(f) && /\.(js|css)$/.test(f));
  const text = [path.join(dir, 'render.html'), ...others.map((f) => path.join(assets, f))].map((f) => fs.readFileSync(f, 'utf8')).join('\n');
  if (mains.some((f) => text.includes(f))) return; // alguém usa: deixa como está
  for (const f of mains) fs.rmSync(path.join(assets, f));
  fs.rmSync(path.join(dir, 'index.html'), { force: true });
}

/** arquivo que o próprio script grava em `out`: só uma pasta com ele (ou vazia) pode ser limpa */
export const BUILD_MARKER = '.motionlabs-plugin-build';

/**
 * Recusa (sem apagar nada) uma pasta de saída que seja a raiz do repositório, contenha o repositório, fique dentro
 * dele, seja raiz de unidade, ou já tenha conteúdo sem a marca deste script. Vazia/inexistente (ou só com `.git`) passa.
 */
export function assertSafeOut(out: string, root: string = ROOT) {
  out = path.resolve(out);
  const rel = path.relative(out, root);
  const contemRepo = !rel.startsWith('..') && !path.isAbsolute(rel); // out contém (ou é) a raiz do repositório
  const rootRel = path.relative(root, out);
  const dentroDoRepo = !rootRel.startsWith('..') && !path.isAbsolute(rootRel); // out está dentro do repositório
  if (contemRepo || dentroDoRepo || path.parse(out).root === out)
    throw new Error(`recuso gerar o pacote em ${out}: a pasta é (ou contém, ou fica dentro de) o repositório do motor. Nada foi apagado.`);
  if (!fs.existsSync(out)) return;
  if (!fs.statSync(out).isDirectory()) throw new Error(`recuso gerar o pacote em ${out}: não é uma pasta. Nada foi apagado.`);
  const names = fs.readdirSync(out).filter((n) => n !== '.git');
  if (names.length && !names.includes(BUILD_MARKER))
    throw new Error(`recuso limpar ${out}: a pasta não está vazia e não tem a marca ${BUILD_MARKER} de um build anterior deste script. Nada foi apagado. Use uma pasta vazia ou nova.`);
}

/** apaga tudo em `out` menos `.git` (só depois de `assertSafeOut`) */
function clean(out: string) {
  fs.mkdirSync(out, { recursive: true });
  for (const name of fs.readdirSync(out)) if (name !== '.git') fs.rmSync(path.join(out, name), { recursive: true, force: true });
}

export async function buildPlugin(opts: { out: string; skipRender?: boolean }): Promise<{ out: string; version: string; files: number }> {
  const out = path.resolve(opts.out);
  assertSafeOut(out);
  const version: string = JSON.parse(read('package.json')).version;
  const known = new Set(await mcpToolNames());
  clean(out);
  put(out, BUILD_MARKER, `gerado por scripts/build-plugin.ts; só uma pasta com este arquivo (ou vazia) é limpa por um novo build
`);

  putJson(out, '.claude-plugin/plugin.json', { name: PLUGIN, version, description: DESCRIPTION, author: { name: 'Motionlabs' }, keywords: KEYWORDS });
  putJson(out, '.claude-plugin/marketplace.json', {
    name: PLUGIN,
    owner: { name: 'Motionlabs' },
    metadata: { description: DESCRIPTION },
    plugins: [{ name: PLUGIN, source: './', description: DESCRIPTION, version }],
  });
  putJson(out, '.mcp.json', {
    mcpServers: {
      [SERVER]: {
        command: 'node',
        args: ['${CLAUDE_PLUGIN_ROOT}/bin/motionlabs.mjs', 'mcp'],
        env: { MOTIONLABS_PROC_CACHE: '${CLAUDE_PLUGIN_DATA}/proc-cache' },
      },
    },
  });

  // código compilado: nada do repositório vai como fonte
  put(out, 'bin/motionlabs.mjs', read('plugin', 'launcher.mjs'));
  await bundleCli(path.join(out, 'dist', 'cli'), { bundleDeps: true });
  buildProceduralRunner(path.join(out, 'dist', 'procedural-runner.mjs'));
  if (!opts.skipRender) {
    const dir = path.join(out, 'dist', 'render');
    await buildRenderPage(dir, ['render']);
    pruneEditor(dir);
  }

  // as únicas leituras de docs em runtime (cli/paths.ts)
  put(out, 'docs/AGENT_GUIDE.md', read('docs', 'AGENT_GUIDE.md'));
  for (const f of fs.readdirSync(path.join(ROOT, 'docs', 'guide')).filter((n) => n.endsWith('.md')).sort()) put(out, `docs/guide/${f}`, read('docs', 'guide', f));

  put(out, 'skills/motionlabs-video/SKILL.md', read('plugin', 'skills', 'motionlabs-video', 'SKILL.md'));
  for (const a of ['motionlabs-diretor', 'motionlabs-critico']) {
    const file = `${a}.md`;
    put(out, `agents/${file}`, rewriteAgentTools(applyRewrites(file, read('agents', file), TEXT_REWRITES[file]), known));
  }
  put(out, 'agents/motionlabs-montador.md', read('plugin', 'agents', 'motionlabs-montador.md'));

  // instalação a frio só do que não dá para embutir (playwright); a versão acompanha a do Motionlabs
  const pkg = JSON.parse(read('plugin', 'package.json'));
  const lock = JSON.parse(read('plugin', 'package-lock.json'));
  pkg.version = version;
  lock.version = version;
  lock.packages[''].version = version;
  putJson(out, 'package.json', pkg);
  putJson(out, 'package-lock.json', lock);

  put(out, 'README.md', read('plugin', 'README.md').replaceAll('{{version}}', version));
  put(out, '.gitignore', 'node_modules/\n');

  const found = scanForbidden(out);
  if (found.length) {
    const list = found.slice(0, 30).map((h) => `  ${path.relative(out, h.file)}:${h.line}  ${h.match}`);
    throw new Error(`o pacote tem ${found.length} achado(s) proibido(s):\n${list.join('\n')}${found.length > 30 ? '\n  …' : ''}`);
  }
  return { out, version, files: listFiles(out).length };
}

function sizeOf(dir: string): number {
  return listFiles(dir).reduce((n, f) => n + fs.statSync(f).size, 0);
}

async function main() {
  const args = process.argv.slice(2);
  const i = args.indexOf('--out');
  const out = i >= 0 && args[i + 1] ? path.resolve(args[i + 1]) : path.resolve(ROOT, '..', 'Motionlabs-plugin');
  const r = await buildPlugin({ out });
  console.log(`Pacote: ${r.out}\nVersão: ${r.version}\nArquivos: ${r.files}\nTamanho: ${(sizeOf(r.out) / 1048576).toFixed(1)} MB`);
}

// top-level await: `motionlabs run` encerra o processo assim que o import volta, então o build tem de terminar antes
if (process.argv[1] && /build-plugin\.ts$/.test(process.argv[1])) {
  await main().catch((e) => {
    console.error(e instanceof Error ? e.message : e);
    process.exit(1);
  });
}
