import fs from 'node:fs';
import path from 'node:path';
import express, { type Express, type NextFunction, type Request, type Response } from 'express';
import { applyBrand, BRAND_FILE_EXT, brandDir, brandsRoot, createBrand, listBrands, readBrand, storeBrandFile, type BrandKit } from '../src/node/brand';
import { ProjectError } from '../src/node/io';
import { defineBrand } from '../src/styles/brand';
import { HttpError, isReadOnlyTemplate, readProject, resolveInside } from './files';
import { markOwnWrite } from './watch';

/** a kit holds logos and fonts, not footage: far below the 1 GB of asset imports */
const BRAND_FILE_LIMIT = '50mb';

type Handler = (req: Request, res: Response) => unknown | Promise<unknown>;
const h = (fn: Handler) => (req: Request, res: Response, next: NextFunction) => {
  Promise.resolve(fn(req, res)).catch(next);
};

/** the module's readable messages (ProjectError) are the 400 body */
const guarded = <T>(fn: () => T): T => {
  try {
    return fn();
  } catch (e) {
    if (e instanceof ProjectError) throw new HttpError(400, e.message);
    throw e;
  }
};

/** the folder of an existing kit — the id is validated first, so no path ever leaves `_brands/` */
function kitDir(id: unknown): string {
  const dir = guarded(() => brandDir(String(id)));
  if (!fs.existsSync(path.join(dir, 'brand.json'))) throw new HttpError(400, `marca inexistente: ${String(id)} (kits em ${brandsRoot()})`);
  return dir;
}

/** the brand of a request body: an object, whose file references are plain names of files already inside the kit */
function bodyBrand(body: unknown): BrandKit {
  const brand = (body as { brand?: unknown } | undefined)?.brand;
  if (!brand || typeof brand !== 'object' || Array.isArray(brand)) throw new HttpError(400, 'Parâmetro ausente: brand');
  guarded(() => brandDir(String((brand as BrandKit).id))); // the id rule first: its message says what is allowed
  const f = (brand as BrandKit).files;
  if (f !== undefined && (typeof f !== 'object' || f === null)) throw new HttpError(400, 'brand.files inválido');
  for (const k of ['product', 'fonts', 'extras'] as const)
    if (f?.[k] !== undefined && !Array.isArray(f[k])) throw new HttpError(400, `brand.files.${k} precisa ser uma lista`);
  const refs = [f?.logo, f?.logoOnDark, ...(f?.product ?? []), ...(f?.fonts ?? []).map((x) => x?.file), ...(f?.extras ?? [])];
  for (const r of refs) {
    if (r === undefined) continue;
    // a plain name with a kit extension (never brand.json, never a path)
    if (typeof r !== 'string' || !r || r !== path.basename(r) || r.includes('\\') || !BRAND_FILE_EXT.test(r))
      throw new HttpError(400, `Arquivo da marca inválido: ${JSON.stringify(r)} (envie o arquivo para o kit e use só o nome, de imagem ou fonte)`);
  }
  try {
    defineBrand(brand as BrandKit); // readable message for a broken definition
  } catch (e) {
    throw new HttpError(400, (e as Error).message);
  }
  return brand as BrandKit;
}

/**
 * Brand Kit do Studio (finas, sobre src/node/brand.ts; kits em `_brands/<id>/`):
 *   GET  /api/brands                    → { root, brands }
 *   GET  /api/brands/:id                → { brand }
 *   POST /api/brands {brand}            → cria o kit → { brand }  (id repetido → 400)
 *   PUT  /api/brands/:id {brand}        → grava o kit inteiro (papéis apagados somem) → { brand }
 *   POST /api/brands/:id/files?name=    → corpo binário → { name }  (imagens e fontes; até 50 MB)
 *   GET  /api/brands/:id/files/:name    → o arquivo do kit
 *   POST /api/brands/:id/apply {dir}    → aplica ao projeto salvo → { project }
 */
export function registerBrandRoutes(app: Express) {
  const raw = express.raw({ type: '*/*', limit: BRAND_FILE_LIMIT });

  app.get('/api/brands', h((_req, res) => {
    res.json({ root: brandsRoot(), brands: guarded(() => listBrands()) });
  }));

  app.get('/api/brands/:id', h((req, res) => {
    kitDir(req.params.id);
    res.json({ brand: guarded(() => readBrand(brandDir(String(req.params.id))).brand) });
  }));

  app.post('/api/brands', h((req, res) => {
    const brand = bodyBrand(req.body);
    const dir = guarded(() => brandDir(String(brand.id)));
    res.json({ brand: guarded(() => createBrand(brand, { from: dir }).brand) });
  }));

  app.put('/api/brands/:id', h((req, res) => {
    const dir = kitDir(req.params.id);
    const brand = bodyBrand(req.body);
    if (brand.id !== req.params.id) throw new HttpError(400, `O id do kit não pode mudar (${String(req.params.id)} ≠ ${String(brand.id)})`);
    res.json({ brand: guarded(() => createBrand(brand, { overwrite: true, from: dir }).brand) });
  }));

  app.post('/api/brands/:id/files', raw, h((req, res) => {
    kitDir(req.params.id);
    const name = req.query.name;
    if (typeof name !== 'string' || !name) throw new HttpError(400, 'Parâmetro ausente: name');
    if (!Buffer.isBuffer(req.body) || !req.body.length) throw new HttpError(400, 'Arquivo vazio');
    res.json({ name: guarded(() => storeBrandFile(String(req.params.id), name, req.body as Buffer)) });
  }));

  app.get('/api/brands/:id/files/:name', h((req, res) => {
    const file = resolveInside(kitDir(req.params.id), String(req.params.name));
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) throw new HttpError(404, 'Arquivo não encontrado no kit');
    // an SVG opened on its own must not run scripts in the Studio's origin
    res.set({ 'Content-Security-Policy': 'sandbox', 'X-Content-Type-Options': 'nosniff' });
    res.sendFile(file);
  }));

  app.post('/api/brands/:id/apply', h((req, res) => {
    const kit = kitDir(req.params.id);
    const given = req.body?.dir;
    if (typeof given !== 'string' || !given) throw new HttpError(400, 'Parâmetro ausente: dir');
    const dir = path.resolve(given);
    if (!fs.existsSync(path.join(dir, 'project.json'))) throw new HttpError(400, 'Salve o projeto antes (a pasta não tem project.json)');
    if (isReadOnlyTemplate(dir)) throw new HttpError(400, 'Modelos prontos são somente leitura: salve uma cópia (Salvar como) antes de importar arquivos');
    guarded(() => applyBrand(dir, kit));
    markOwnWrite(dir); // o Studio já recebe o projeto na resposta: o vigia não trata como mudança de fora
    res.json({ project: readProject(dir) });
  }));
}
