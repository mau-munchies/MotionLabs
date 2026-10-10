import fs from 'node:fs';
import path from 'node:path';
import type { Express, NextFunction, Request, Response } from 'express';
import { critique } from '../src/node/critic';
import { lintProject } from '../src/node/lint';
import { parseProject } from '../src/model/schema';
import { HttpError } from './files';

/**
 * Revisão do projeto aberto no Studio (sem renderizar nada): lint + nota do crítico automático.
 *   POST /api/review → { project, dir? } → { issues, critique }
 * O projeto vem do editor (inclusive o que ainda não foi salvo); `dir` só deixa o lint ler os arquivos dos recursos.
 */
export function registerReviewRoutes(app: Express) {
  app.post('/api/review', (req: Request, res: Response, next: NextFunction) => {
    try {
      const body = (req.body ?? {}) as { project?: unknown; dir?: unknown };
      if (!body.project) throw new HttpError(400, 'Parâmetro ausente: project');
      const project = parseProject(body.project);
      const dir = typeof body.dir === 'string' && body.dir && fs.existsSync(body.dir) ? path.resolve(body.dir) : undefined;
      const issues = lintProject(project, { dir });
      res.json({ issues, critique: critique(project, issues) });
    } catch (e) {
      next(e);
    }
  });
}
