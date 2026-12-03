/**
 * Brand kits (PLANO-V2 P8): a client's brand saved once and reused across videos — fonts and colors by role over a
 * ready-made style, logo/product/font files, tone and a "never" list. A kit is a folder `_brands/<id>/` (brand.json +
 * its files). Applying it to a project copies the files into the project's assets/ and EMBEDS the brand in
 * `project.brand` (with the asset ids), so the project stays self-contained; `settings.brand` keeps the kit id.
 * Root of the kits: `root` option > MOTION_BRANDS_DIR > `<MOTION_PROJECTS_DIR>/_brands` > `projects/_brands` or
 * `videos/_brands` when that folder exists here > `./_brands`. In this repo that is `projects/_brands`, which git
 * ignores: client kits never go into the repository.
 */
import fs from 'node:fs';
import path from 'node:path';
import type { Brand } from '../styles';
import { defineBrand } from '../styles/brand';
import { importAssets, ProjectError, readProject, writeProject, type ImportFile } from './io';
import { asSetup } from './projectReplace';

/** a kit as stored in brand.json (files relative to the kit folder) */
export type BrandKit = Brand;
type BrandFiles = NonNullable<Brand['files']>;

export function brandsRoot(root?: string): string {
  if (root) return path.resolve(root);
  if (process.env.MOTION_BRANDS_DIR) return path.resolve(process.env.MOTION_BRANDS_DIR);
  if (process.env.MOTION_PROJECTS_DIR) return path.resolve(process.env.MOTION_PROJECTS_DIR, '_brands');
  // the project folder of this place: projects/ (this repo, ignored by git) or videos/ (what `motionlabs setup` creates)
  const here = ['projects', 'videos'].map((d) => path.resolve(d)).find((d) => fs.existsSync(d));
  return path.join(here ?? process.cwd(), '_brands');
}

const ID = /^[a-z0-9][a-z0-9-]{0,40}$/;
export function brandDir(id: string, root?: string): string {
  if (!ID.test(id)) throw new ProjectError(`id de marca inválido: "${id}" (minúsculas, números e hífen, ex.: minha-marca)`);
  return path.join(brandsRoot(root), id);
}

/** every kit under the root (folders with a brand.json), by id */
export function listBrands(root?: string): BrandKit[] {
  const r = brandsRoot(root);
  if (!fs.existsSync(r)) return [];
  return fs
    .readdirSync(r, { withFileTypes: true })
    .filter((e) => e.isDirectory() && fs.existsSync(path.join(r, e.name, 'brand.json')))
    .map((e) => readBrand(e.name, root).brand)
    .sort((a, b) => a.id.localeCompare(b.id));
}

/** a kit by id (or the path of a brand.json / kit folder) */
export function readBrand(idOrPath: string, root?: string): { brand: BrandKit; dir: string } {
  const asPath = path.resolve(idOrPath);
  const dir = fs.existsSync(path.join(asPath, 'brand.json')) ? asPath : asPath.endsWith('brand.json') && fs.existsSync(asPath) ? path.dirname(asPath) : brandDir(idOrPath, root);
  const file = path.join(dir, 'brand.json');
  if (!fs.existsSync(file)) throw new ProjectError(`marca inexistente: ${idOrPath} (kits em ${brandsRoot(root)}: ${listIds(root).join(', ') || 'nenhum'})`);
  return { brand: JSON.parse(fs.readFileSync(file, 'utf8')) as BrandKit, dir };
}

const listIds = (root?: string) => {
  const r = brandsRoot(root);
  return fs.existsSync(r) ? fs.readdirSync(r).filter((d) => fs.existsSync(path.join(r, d, 'brand.json'))) : [];
};

/** copies `src` (relative to `from`) into the kit folder, keeping the name (a clash gets a suffix); returns the kit-relative name */
function copyIn(kit: string, from: string, src: string): string {
  const abs = path.resolve(from, src);
  if (!fs.existsSync(abs)) throw new ProjectError(`arquivo da marca não encontrado: ${abs}`);
  if (path.dirname(abs) === kit) return path.basename(abs);
  let name = path.basename(abs);
  for (let i = 2; fs.existsSync(path.join(kit, name)) && fs.readFileSync(path.join(kit, name)).compare(fs.readFileSync(abs)) !== 0; i++)
    name = `${path.basename(abs, path.extname(abs))}-${i}${path.extname(abs)}`;
  fs.copyFileSync(abs, path.join(kit, name));
  return name;
}

function copyFiles(kit: string, from: string, f: BrandFiles | undefined): BrandFiles | undefined {
  if (!f) return undefined;
  return {
    ...(f.logo ? { logo: copyIn(kit, from, f.logo) } : {}),
    ...(f.logoOnDark ? { logoOnDark: copyIn(kit, from, f.logoOnDark) } : {}),
    ...(f.product?.length ? { product: f.product.map((p) => copyIn(kit, from, p)) } : {}),
    ...(f.fonts?.length ? { fonts: f.fonts.map((x) => ({ ...x, file: copyIn(kit, from, x.file) })) } : {}),
    ...(f.extras?.length ? { extras: f.extras.map((p) => copyIn(kit, from, p)) } : {}),
  };
}

/**
 * Creates (or with `overwrite` replaces) a kit from a definition whose file paths are relative to `from` (default: the
 * current folder — or the folder of the definition file). The files are copied into the kit.
 */
export function createBrand(def: BrandKit, o: { root?: string; overwrite?: boolean; from?: string } = {}): { brand: BrandKit; dir: string } {
  def = defineBrand(def); // readable errors for a broken definition (and the base filled)
  const dir = brandDir(def.id, o.root);
  if (fs.existsSync(path.join(dir, 'brand.json')) && !o.overwrite) throw new ProjectError(`a marca ${def.id} já existe em ${dir} (use brand_kit_update, ou overwrite)`);
  fs.mkdirSync(dir, { recursive: true });
  const brand: BrandKit = { ...def, files: copyFiles(dir, o.from ?? process.cwd(), def.files) };
  fs.writeFileSync(path.join(dir, 'brand.json'), JSON.stringify(brand, null, 2) + '\n');
  return { brand, dir };
}

/** merges `patch` into a kit: fonts/palette by role, files replaced (and copied in), the rest replaced */
export function updateBrand(id: string, patch: Partial<BrandKit>, o: { root?: string; from?: string } = {}): { brand: BrandKit; dir: string } {
  const { brand, dir } = readBrand(id, o.root);
  const next: BrandKit = {
    ...brand,
    ...patch,
    id: brand.id,
    fonts: { ...brand.fonts, ...patch.fonts },
    palette: { ...brand.palette, ...patch.palette },
    ...(patch.never ? { never: patch.never } : {}),
    files: { ...brand.files, ...copyFiles(dir, o.from ?? process.cwd(), patch.files) },
  } as BrandKit;
  defineBrand(next);
  fs.writeFileSync(path.join(dir, 'brand.json'), JSON.stringify(next, null, 2) + '\n');
  return { brand: next, dir };
}

/** extensions a kit can hold: images (logo, product, extras) and fonts */
export const BRAND_FILE_EXT = /\.(png|jpe?g|webp|svg|ttf|otf|woff2?)$/i;

/**
 * Stores a file sent by the Studio into the kit folder (never outside it). The name is cleaned like asset imports
 * (basename, `[\w.\- ]`, spaces to `-`); the same name with the same content is reused, with different content it gets
 * a `-2`, `-3`… suffix. The kit must exist. Returns the name relative to the kit.
 */
export function storeBrandFile(id: string, name: string, data: Buffer, root?: string): string {
  const dir = brandDir(id, root);
  if (!fs.existsSync(path.join(dir, 'brand.json'))) throw new ProjectError(`marca inexistente: ${id} (kits em ${brandsRoot(root)}: ${listIds(root).join(', ') || 'nenhum'})`);
  const base = path.basename(name.replace(/\\/g, '/'));
  if (!BRAND_FILE_EXT.test(base)) throw new ProjectError(`Formato não suportado no kit: ${base} (imagens PNG/JPG/WebP/SVG e fontes TTF/OTF/WOFF/WOFF2)`);
  const clean = base.normalize('NFKD').replace(/[^\w.\- ]+/g, '').trim().replace(/\s+/g, '-');
  const ext = path.extname(clean);
  const stem = path.basename(clean, ext).replace(/^\.+/, '').slice(0, 80) || 'arquivo';
  let out = `${stem}${ext}`;
  for (let i = 2; fs.existsSync(path.join(dir, out)); i++) {
    if (fs.readFileSync(path.join(dir, out)).equals(data)) return out;
    out = `${stem}-${i}${ext}`;
  }
  fs.writeFileSync(path.join(dir, out), data);
  return out;
}

/**
 * Applies a kit to a project: imports its files into assets/ (fonts as font assets with their family/weight) and embeds
 * the brand in project.brand with the asset ids; settings.brand = the kit id. `background`: also set the project
 * background from the brand palette (for a new project).
 */
export function applyBrand(projectDir: string, idOrPath: string, o: { root?: string; background?: boolean } = {}) {
  const { brand, dir } = readBrand(idOrPath, o.root);
  const f = brand.files ?? {};
  const at = (rel: string) => path.join(dir, rel);
  const one = (rel?: string) => (rel ? importAssets(projectDir, [at(rel)])[0].id : undefined);
  const fonts: ImportFile[] = (f.fonts ?? []).map((x) => ({ file: at(x.file), fontFamily: x.family, fontWeight: x.weight }));
  if (fonts.length) importAssets(projectDir, fonts);
  const assets = {
    ...(f.logo ? { logo: one(f.logo) } : {}),
    ...(f.logoOnDark ? { logoOnDark: one(f.logoOnDark) } : {}),
    ...(f.product?.length ? { product: importAssets(projectDir, f.product.map(at)).map((a) => a.id) } : {}),
  };
  if (f.extras?.length) importAssets(projectDir, f.extras.map(at));
  const project = readProject(projectDir);
  const { files: _files, ...embedded } = brand;
  void _files;
  project.brand = { ...embedded, assets };
  project.settings.brand = brand.id;
  if (o.background && brand.palette?.background) project.settings.background = brand.palette.background;
  // setup, like importAssets: after createProject(overwrite) the new project is not saved yet
  asSetup(() => writeProject(projectDir, project));
  return { brand, project, assets };
}

/** one line per kit */
export function formatBrandList(brands: BrandKit[], root?: string): string {
  if (!brands.length) return `Nenhum kit de marca em ${brandsRoot(root)} — crie com motionlabs brand create <brand.json> (ou brand_kit_create).`;
  return [
    ...brands.map((b) => `${b.id.padEnd(18)} ${b.name}${b.base ? ` · base ${b.base}` : ''}${b.tone ? ` — ${b.tone.slice(0, 70)}` : ''}`),
    '',
    `Kits em ${brandsRoot(root)} · detalhe: motionlabs brand show <id> · aplicar: init --brand <id> / brand apply <pasta> <id>`,
  ].join('\n');
}

/** a kit in full: base, fonts and colors by role (what the brand overrides), files, tone, never */
export function formatBrand(b: BrandKit): string {
  const fonts = Object.entries(b.fonts ?? {}).map(([role, f]) => `  ${({ display: 'título', support: 'apoio', label: 'rótulo' } as Record<string, string>)[role] ?? role}: ${f!.family} ${f!.weight}${f!.caps ? ' · CAIXA ALTA' : ''}`);
  const palette = Object.entries(b.palette ?? {}).map(([k, v]) => `${k} ${v}`).join(' · ');
  const f = b.files ?? {};
  return [
    `${b.name} (${b.id})${b.base ? ` — sobre o estilo ${b.base}` : ' — sobre o estilo minimal-corporativo (padrão)'}`,
    ...(b.tone ? [`Tom: ${b.tone}`] : []),
    '',
    'Fontes (o que a marca define; o resto vem do estilo base):',
    ...(fonts.length ? fonts : ['  —']),
    `Paleta: ${palette || '— (a do estilo base)'}`,
    `Arquivos: ${[f.logo && `logo ${f.logo}`, f.logoOnDark && `logo no escuro ${f.logoOnDark}`, f.product?.length && `produto ${f.product.join(', ')}`,
      f.fonts?.length && `fontes ${f.fonts.map((x) => `${x.family} ${x.weight}`).join(', ')}`, f.extras?.length && `extras ${f.extras.join(', ')}`].filter(Boolean).join(' · ') || '—'}`,
    ...(b.never ? ['', `Nunca: ${b.never.text}`] : []),
  ].join('\n');
}
