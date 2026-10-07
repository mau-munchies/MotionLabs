/**
 * MCP over HTTP (Streamable HTTP, stateless): the same tools as the stdio server, for agents that do not run on
 * the machine that has the projects (a server, a container, another computer).
 *
 * Security: off localhost a Bearer token is mandatory; every path argument must resolve inside `root` (relative
 * paths resolve against it); rendered files are downloaded from GET /files/<path inside root> with the same token.
 */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import express, { type NextFunction, type Request, type Response } from 'express';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import { buildMcpServer } from './server';
import { stopEngine } from '../src/node/engine';

export interface McpHttpOptions {
  port: number;
  host: string;
  /** required unless host is loopback */
  token?: string;
  /** folder agents may read/write; everything else is refused */
  root: string;
}

const LOOPBACK = new Set(['127.0.0.1', 'localhost', '::1']);
/** argument names that carry file system paths */
const PATH_KEY = /^(dir|path|file|out|outPath|output|src|source|lottie|asset|assetPath|to|from)$/i;
/** argument names that carry lists of paths */
const PATHS_KEY = /^(files|paths)$/i;

/** Real path of the deepest existing ancestor + the rest (symlinks/junctions resolved where they exist). */
function realish(p: string): string {
  let cur = p;
  const rest: string[] = [];
  while (!fs.existsSync(cur)) {
    const up = path.dirname(cur);
    if (up === cur) return p;
    rest.unshift(path.basename(cur));
    cur = up;
  }
  return path.join(fs.realpathSync.native(cur), ...rest);
}

/**
 * Resolves p against root and reports whether it stays inside — also through symlinks/junctions that live in root
 * and point elsewhere (both sides compared by real path).
 */
export function insideRoot(root: string, p: string): { ok: boolean; abs: string } {
  const abs = path.resolve(root, p);
  const inside = (a: string, b: string) => {
    const rel = path.relative(a, b);
    return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel));
  };
  return { ok: inside(root, abs) && inside(realish(root), realish(abs)), abs };
}

/** Rewrites path arguments of a tools/call to absolute paths inside root; returns the offending one, if any. */
export function confineArgs(root: string, args: unknown): string | null {
  if (!args || typeof args !== 'object') return null;
  for (const [k, v] of Object.entries(args as Record<string, unknown>)) {
    if (typeof v === 'string' && PATH_KEY.test(k)) {
      // a relative output goes next to the project (like the default), not at the root
      const projectDir = typeof (args as Record<string, unknown>).dir === 'string' ? ((args as Record<string, unknown>).dir as string) : null;
      const relTo = /^(out|outPath|output)$/i.test(k) && projectDir && !path.isAbsolute(v) ? path.resolve(root, projectDir) : root;
      const r = insideRoot(root, path.resolve(relTo, v));
      if (!r.ok) return `${k}: "${v}" fica fora da pasta permitida (${root})`;
      (args as Record<string, unknown>)[k] = r.abs;
    } else if (Array.isArray(v) && PATHS_KEY.test(k)) {
      const out: unknown[] = [];
      for (const item of v) {
        if (typeof item !== 'string') return `${k}: esperado lista de caminhos`;
        const r = insideRoot(root, item);
        if (!r.ok) return `${k}: "${item}" fica fora da pasta permitida (${root})`;
        out.push(r.abs);
      }
      (args as Record<string, unknown>)[k] = out;
    } else if (v && typeof v === 'object' && !Array.isArray(v) && k !== 'project' && k !== 'def' && k !== 'params') {
      const bad = confineArgs(root, v);
      if (bad) return bad;
    }
  }
  return null;
}

function safeEqual(a: string, b: string) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

export function buildMcpHttpApp(o: Omit<McpHttpOptions, 'port' | 'host'> & { requireToken: boolean; allowedHosts?: string[] }) {
  const root = path.resolve(o.root);
  const app = express();
  app.disable('x-powered-by');
  // without a token (localhost only), refuse other Host names: a web page using DNS rebinding would otherwise be
  // "same origin" with this server and could drive it from the user's browser
  if (o.allowedHosts?.length) {
    const allowed = new Set(o.allowedHosts.map((h) => h.toLowerCase()));
    app.use((req, res, next) => {
      if (allowed.has(String(req.headers.host ?? '').toLowerCase())) return next();
      res.status(403).json({ error: 'Host não permitido' });
    });
  }
  app.use(express.json({ limit: '64mb' }));

  const auth = (req: Request, res: Response, next: NextFunction) => {
    if (!o.requireToken && !o.token) return next();
    const h = req.headers.authorization ?? '';
    const got = h.startsWith('Bearer ') ? h.slice(7) : '';
    if (!o.token || !got || !safeEqual(got, o.token)) {
      res.status(401).json({ error: 'token ausente ou inválido (Authorization: Bearer <token>)' });
      return;
    }
    next();
  };

  // no paths here: /health answers without a token
  app.get('/health', (_req, res) => res.json({ ok: true }));

  app.post('/mcp', auth, async (req, res) => {
    const body = req.body as { method?: string; params?: { arguments?: unknown } } | undefined;
    if (body?.method === 'tools/call') {
      const bad = confineArgs(root, body.params?.arguments);
      if (bad) {
        res.status(200).json({ jsonrpc: '2.0', id: (req.body as { id?: unknown }).id ?? null, result: { isError: true, content: [{ type: 'text', text: `Recusado: ${bad}` }] } });
        return;
      }
    }
    // stateless: one server + transport per request
    const server = buildMcpServer({ http: { root } });
    const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    try {
      await server.connect(transport);
      await transport.handleRequest(req, res, req.body);
    } catch (e) {
      if (!res.headersSent) res.status(500).json({ jsonrpc: '2.0', id: null, error: { code: -32603, message: (e as Error).message } });
    }
  });
  // stateless server: no server-initiated streams or sessions
  app.get('/mcp', (_req, res) => res.status(405).json({ error: 'use POST /mcp' }));
  app.delete('/mcp', (_req, res) => res.status(405).json({ error: 'sem sessões (servidor sem estado)' }));

  // catalog previews (generated in the repo, outside root): read-only, by file name only
  const catalogDir = path.resolve(import.meta.dirname, '..', 'examples', 'out', 'catalog');
  app.get('/catalog/:file', auth, (req, res) => {
    const file = String(req.params.file);
    const abs = path.join(catalogDir, file);
    if (!/^[\w.-]+\.(webp|png|gif|mp4)$/.test(file) || !fs.existsSync(abs)) {
      res.status(404).json({ error: 'prévia não encontrada' });
      return;
    }
    res.sendFile(abs);
  });

  // download renders / stills / project files from inside root
  app.get('/files/*rest', auth, (req, res) => {
    const r = insideRoot(root, decodeURIComponent(req.path.slice('/files/'.length)));
    if (!r.ok || !fs.existsSync(r.abs) || !fs.statSync(r.abs).isFile()) {
      res.status(404).json({ error: 'arquivo não encontrado dentro da pasta permitida' });
      return;
    }
    res.sendFile(r.abs);
  });
  return app;
}

export async function startMcpHttp(o: McpHttpOptions) {
  const loopback = LOOPBACK.has(o.host);
  if (!loopback && !o.token) {
    throw new Error(`para escutar em ${o.host} (fora do localhost) é obrigatório um token: --token <segredo> ou MOTIONLABS_TOKEN`);
  }
  fs.mkdirSync(o.root, { recursive: true });
  const allowedHosts = loopback && !o.token ? ['127.0.0.1', 'localhost', '[::1]'].map((h) => `${h}:${o.port}`) : undefined;
  const app = buildMcpHttpApp({ root: o.root, token: o.token, requireToken: !loopback, allowedHosts });
  await new Promise<void>((resolve) => {
    const srv = app.listen(o.port, o.host, () => resolve());
    const shutdown = async () => {
      srv.close();
      await stopEngine().catch(() => undefined);
      process.exit(0);
    };
    process.on('SIGINT', shutdown);
    process.on('SIGTERM', shutdown);
  });
  process.stderr.write(
    `Motionlabs MCP (HTTP) em http://${o.host}:${o.port}/mcp\n` +
      `  pasta permitida: ${path.resolve(o.root)}\n` +
      `  ${o.token ? 'token: exigido (Authorization: Bearer …)' : 'sem token (só localhost)'}\n` +
      `  arquivos: GET /files/<caminho dentro da pasta>\n`,
  );
}
