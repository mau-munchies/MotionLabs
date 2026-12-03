// CSRF: o Studio só escuta no loopback, mas uma página de qualquer site aberta no navegador consegue mandar um POST
// "simples" (text/plain, sem preflight) para http://127.0.0.1:<porta>/api/... — o upload cru (assets, marcas) aceitava.
// Para métodos que gravam, recusa quando o navegador diz que o pedido veio de outro site (Sec-Fetch-Site: cross-site) ou
// quando há Origin e ela não é o próprio Studio. Sem Origin (CLI, MCP, scripts, testes) segue valendo.
import type { NextFunction, Request, Response } from 'express';

const SAFE = new Set(['GET', 'HEAD', 'OPTIONS']);
const LOOPBACK = ['127.0.0.1', 'localhost', '[::1]'];

export function crossSiteGuard(baseUrl: () => string) {
  return (req: Request, res: Response, next: NextFunction): void => {
    if (SAFE.has(req.method)) return next();
    const site = req.headers['sec-fetch-site'];
    const origin = req.headers.origin;
    let ok = site !== 'cross-site';
    if (ok && origin !== undefined) {
      const port = new URL(baseUrl()).port;
      ok = LOOPBACK.some((h) => origin.toLowerCase() === `http://${h}:${port}`);
    }
    if (ok) return next();
    res.status(403).type('text/plain').send('Pedido de outro site recusado');
  };
}
