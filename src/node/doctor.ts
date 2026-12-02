/**
 * `motionlabs doctor` — confere o que o render precisa (Node, ffmpeg/ffprobe, um navegador) e diz o comando de
 * instalação de cada sistema. Nunca instala nada e nunca lança. Leve de propósito: o Playwright só é carregado
 * quando o navegador é testado.
 */
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { RENDER_CHROME_ARGS } from './chromeArgs';

export type DoctorId = 'node' | 'ffmpeg' | 'ffprobe' | 'browser';
export interface DoctorCheck {
  id: DoctorId;
  ok: boolean;
  found?: string;
  need: string;
  /** só quando `ok` é falso */
  install?: string;
}
export interface DoctorReport {
  ok: boolean;
  platform: NodeJS.Platform;
  checks: DoctorCheck[];
}

const REOPEN = '(depois feche e reabra o Claude Code ou o terminal)';
const MIN_NODE = [20, 11, 0] as const;

function playwrightInstall(): string {
  try {
    const dir = path.dirname(createRequire(import.meta.url).resolve('playwright/package.json'));
    return `node "${path.join(dir, 'cli.js')}" install --with-deps chromium`;
  } catch {
    return 'npx playwright install --with-deps chromium';
  }
}

/** O comando que instala `id` no sistema `platform` (win32 → winget, darwin → brew, o resto → apt). */
export function installHint(id: DoctorId, platform: NodeJS.Platform = process.platform): string {
  const win = platform === 'win32';
  const mac = platform === 'darwin';
  let cmd: string;
  switch (id) {
    case 'node':
      cmd = win
        ? 'winget install OpenJS.NodeJS.LTS'
        : mac
          ? 'brew install node'
          : 'sudo apt install nodejs npm  (precisa ≥ 20.11; se o apt trouxer versão velha, use nvm)';
      break;
    case 'ffmpeg':
    case 'ffprobe':
      cmd = win ? 'winget install --id Gyan.FFmpeg' : mac ? 'brew install ffmpeg' : 'sudo apt install ffmpeg';
      break;
    case 'browser':
      cmd = win ? 'winget install Google.Chrome' : mac ? 'brew install --cask google-chrome' : playwrightInstall();
      break;
  }
  return `${cmd} ${REOPEN}`;
}

type Run = (cmd: string, args: string[]) => { status: number | null; stdout: string };
export interface DoctorDeps {
  platform?: NodeJS.Platform;
  nodeVersion?: string;
  run?: Run;
  /** abre e fecha um navegador headless; devolve o nome do que abriu ou null */
  launchBrowser?: () => Promise<string | null>;
}

const defaultRun: Run = (cmd, args) => {
  try {
    const r = spawnSync(cmd, args, { encoding: 'utf8', timeout: 15000 });
    return { status: r.error ? null : r.status, stdout: r.stdout ?? '' };
  } catch {
    return { status: null, stdout: '' };
  }
};

async function defaultLaunchBrowser(): Promise<string | null> {
  let chromium: typeof import('playwright').chromium;
  try {
    chromium = (await import('playwright')).chromium;
  } catch {
    return null;
  }
  const tries: [Record<string, string>, string][] = [
    [{}, 'Chromium do Playwright'],
    [{ channel: 'chrome' }, 'Chrome'],
    [{ channel: 'msedge' }, 'Edge'],
  ];
  for (const [opts, name] of tries) {
    try {
      const b = await chromium.launch({ ...opts, args: RENDER_CHROME_ARGS });
      await b.close().catch(() => undefined);
      return name;
    } catch {
      /* próximo */
    }
  }
  return null;
}

function nodeOk(v: string): boolean {
  const p = v.split('.').map((n) => parseInt(n, 10) || 0);
  for (let i = 0; i < 3; i++) {
    if ((p[i] ?? 0) !== MIN_NODE[i]) return (p[i] ?? 0) > MIN_NODE[i];
  }
  return true;
}

export async function doctor(deps: DoctorDeps = {}): Promise<DoctorReport> {
  const platform = deps.platform ?? process.platform;
  const nodeVersion = deps.nodeVersion ?? process.versions.node;
  const run = deps.run ?? defaultRun;
  const checks: DoctorCheck[] = [];
  const add = (id: DoctorId, ok: boolean, need: string, found?: string) => {
    const c: DoctorCheck = { id, ok, need };
    if (found) c.found = found;
    if (!ok) c.install = installHint(id, platform);
    checks.push(c);
  };

  add('node', nodeOk(nodeVersion), 'Node 20.11 ou mais novo', nodeVersion);
  for (const id of ['ffmpeg', 'ffprobe'] as const) {
    let found: string | undefined;
    try {
      const r = run(id, ['-version']);
      if (r.status === 0) found = r.stdout.split(/\r?\n/)[0].trim() || id;
    } catch {
      /* ausente */
    }
    add(id, !!found, `${id} no PATH`, found);
  }
  let browser: string | null = null;
  try {
    browser = await (deps.launchBrowser ?? defaultLaunchBrowser)();
  } catch {
    browser = null;
  }
  add('browser', !!browser, 'Chrome, Edge ou o Chromium do Playwright', browser ?? undefined);

  return { ok: checks.every((c) => c.ok), platform, checks };
}

export function formatDoctor(r: DoctorReport): string {
  const lines = r.checks.map((c) =>
    c.ok ? `ok    ${c.id} ${c.found ?? ''}`.trimEnd() : `falta ${c.id} → ${c.install}`,
  );
  lines.push(r.ok ? 'Tudo pronto para renderizar.' : 'Instale o que falta, reabra o Claude Code e rode doctor de novo.');
  return lines.join('\n');
}

/** A linha que aponta o doctor, para as mensagens de erro de ffmpeg/navegador. */
export const DOCTOR_POINTER = 'Confira a máquina com: doctor (MCP) ou motionlabs doctor';
