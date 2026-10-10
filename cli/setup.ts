// `motionlabs setup`: wires Motionlabs into an existing project for AI agents.
import fs from 'node:fs';
import path from 'node:path';
import { PACKAGE_ROOT } from './paths';

export type AgentTarget = 'claude' | 'cursor' | 'agents';

export interface SetupOptions {
  /** project root to configure (default: cwd) */
  root: string;
  /** which integrations to write (default: all) */
  targets?: AgentTarget[];
  /** folder for video projects, relative to root */
  videosDir?: string;
  dryRun?: boolean;
}

export interface SetupChange {
  file: string;
  action: 'created' | 'updated' | 'unchanged';
  note: string;
}

const MARK_START = '<!-- motionlabs:start -->';
const MARK_END = '<!-- motionlabs:end -->';

/** Command an agent host should run to start the MCP server for this machine. */
export function mcpCommand(): { command: string; args: string[] } {
  return { command: 'node', args: [path.join(PACKAGE_ROOT, 'bin', 'motionlabs.mjs'), 'mcp'] };
}

function agentsSection(videosDir: string) {
  return `${MARK_START}
## Vídeos (Motionlabs)

Este projeto cria vídeos de motion design com **Motionlabs** (project.json → MP4).
- Projetos de vídeo ficam em \`${videosDir}/<nome>.motion/\` (project.json + assets/). Renders vão para \`exports/\` dentro de cada pasta.
- Ferramentas: MCP \`motionlabs\` (preferido) ou CLI \`npx motionlabs help\`. SDK: \`motionlabs/sdk\` e \`motionlabs/node\`.
- Antes de criar um vídeo, leia o núcleo do guia inteiro: \`npx motionlabs guide\` (ou a ferramenta MCP \`motion_guide\`);
  referências por tema quando precisar: \`npx motionlabs guide <nome>\` / \`motion_guide { ref: "<nome>" }\`.
- Sempre revise frames (\`npx motionlabs stills <pasta>\` / \`render_stills\`) antes de exportar.
- Editor visual para humanos: \`npx motionlabs studio --projects ${videosDir}\`.
${MARK_END}
`;
}

function upsertSection(file: string, section: string, dry: boolean): SetupChange {
  const exists = fs.existsSync(file);
  const cur = exists ? fs.readFileSync(file, 'utf8') : '';
  let next: string;
  if (cur.includes(MARK_START) && cur.includes(MARK_END)) {
    next = cur.replace(new RegExp(`${MARK_START}[\\s\\S]*?${MARK_END}\\n?`), section);
  } else {
    next = (cur ? cur.replace(/\s*$/, '\n\n') : '') + section;
  }
  if (next === cur) return { file, action: 'unchanged', note: 'seção Motionlabs já atualizada' };
  if (!dry) fs.writeFileSync(file, next);
  return { file, action: exists ? 'updated' : 'created', note: 'seção Motionlabs' };
}

function upsertMcpJson(file: string, dry: boolean): SetupChange {
  const exists = fs.existsSync(file);
  let data: { mcpServers?: Record<string, unknown> } = {};
  if (exists) {
    try {
      data = JSON.parse(fs.readFileSync(file, 'utf8'));
    } catch {
      return { file, action: 'unchanged', note: 'JSON inválido — não alterado; adicione o servidor manualmente' };
    }
  }
  const entry = mcpCommand();
  const before = JSON.stringify(data.mcpServers?.motionlabs);
  data.mcpServers = { ...(data.mcpServers ?? {}), motionlabs: entry };
  if (before === JSON.stringify(entry)) return { file, action: 'unchanged', note: 'servidor MCP motionlabs já configurado' };
  if (!dry) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(data, null, 2) + '\n');
  }
  return { file, action: exists ? 'updated' : 'created', note: 'servidor MCP "motionlabs"' };
}

/** copies one packaged file into the project (only when the content differs) */
function copyPackaged(src: string, dst: string, note: string, dry: boolean): SetupChange {
  const content = fs.readFileSync(src, 'utf8');
  const exists = fs.existsSync(dst);
  if (exists && fs.readFileSync(dst, 'utf8') === content) return { file: dst, action: 'unchanged', note: `${note} já instalado` };
  if (!dry) {
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.writeFileSync(dst, content);
  }
  return { file: dst, action: exists ? 'updated' : 'created', note };
}

function copySkill(root: string, dry: boolean): SetupChange {
  const src = path.join(PACKAGE_ROOT, 'skills', 'motionlabs-video', 'SKILL.md');
  return copyPackaged(src, path.join(root, '.claude', 'skills', 'motionlabs-video', 'SKILL.md'), 'skill motionlabs-video (Claude Code)', dry);
}

/** the specialist subagents the skill orchestrates: director → builder → visual critic (agents/*.md in the package) */
export const AGENT_FILES = ['motionlabs-diretor.md', 'motionlabs-montador.md', 'motionlabs-critico.md'];

function copyAgents(root: string, dry: boolean): SetupChange[] {
  return AGENT_FILES.map((f) =>
    copyPackaged(path.join(PACKAGE_ROOT, 'agents', f), path.join(root, '.claude', 'agents', f), `subagente ${f.replace(/\.md$/, '')} (Claude Code)`, dry),
  );
}

function ensureVideosDir(root: string, videosDir: string, dry: boolean): SetupChange[] {
  const out: SetupChange[] = [];
  const dir = path.join(root, videosDir);
  if (!fs.existsSync(dir)) {
    if (!dry) fs.mkdirSync(dir, { recursive: true });
    out.push({ file: dir, action: 'created', note: 'pasta dos projetos de vídeo' });
  }
  const gi = path.join(root, '.gitignore');
  const line = `${videosDir.replace(/\\/g, '/')}/**/exports/`;
  const cur = fs.existsSync(gi) ? fs.readFileSync(gi, 'utf8') : '';
  if (!cur.split(/\r?\n/).includes(line)) {
    if (!dry) fs.writeFileSync(gi, (cur ? cur.replace(/\s*$/, '\n') : '') + `# Motionlabs renders\n${line}\n`);
    out.push({ file: gi, action: cur ? 'updated' : 'created', note: `ignora MP4 renderizados (${line})` });
  }
  return out;
}

export function setup(opts: SetupOptions): SetupChange[] {
  const root = path.resolve(opts.root);
  const targets = new Set(opts.targets?.length ? opts.targets : (['claude', 'cursor', 'agents'] as AgentTarget[]));
  const videosDir = opts.videosDir ?? 'videos';
  const dry = !!opts.dryRun;
  const changes: SetupChange[] = [...ensureVideosDir(root, videosDir, dry)];
  if (targets.has('claude')) {
    changes.push(upsertMcpJson(path.join(root, '.mcp.json'), dry));
    changes.push(copySkill(root, dry));
    changes.push(...copyAgents(root, dry));
    const claudeMd = path.join(root, 'CLAUDE.md');
    if (fs.existsSync(claudeMd)) changes.push(upsertSection(claudeMd, agentsSection(videosDir), dry));
  }
  if (targets.has('cursor')) changes.push(upsertMcpJson(path.join(root, '.cursor', 'mcp.json'), dry));
  if (targets.has('agents')) changes.push(upsertSection(path.join(root, 'AGENTS.md'), agentsSection(videosDir), dry));
  return changes;
}

/** Config snippets for hosts whose config lives outside the project (printed, never written). */
export function externalSnippets(): string {
  const { command, args } = mcpCommand();
  const json = JSON.stringify({ mcpServers: { motionlabs: { command, args } } }, null, 2);
  const toml = `[mcp_servers.motionlabs]\ncommand = "${command}"\nargs = [${args.map((a) => JSON.stringify(a)).join(', ')}]`;
  return [
    'Claude Code (global, todos os projetos):',
    `  claude mcp add motionlabs -s user -- ${command} "${args[0]}" mcp`,
    '',
    'Claude Desktop (claude_desktop_config.json) / Windsurf / outros clientes MCP:',
    json.replace(/^/gm, '  '),
    '',
    'OpenAI Codex (~/.codex/config.toml):',
    toml.replace(/^/gm, '  '),
  ].join('\n');
}
