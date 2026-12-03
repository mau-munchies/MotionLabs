// Brand Kit routes of the Studio server (server/brands.ts), typed. The editor stays browser-safe: Brand is a type-only import.
import type { Project } from '../model/schema';
import type { Brand } from '../styles/types';
import { req } from './api';

const send = (method: 'POST' | 'PUT', body: unknown): RequestInit => ({
  method,
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export const brandApi = {
  list: () => req<{ root: string; brands: Brand[] }>('/api/brands'),
  get: (id: string) => req<{ brand: Brand }>(`/api/brands/${encodeURIComponent(id)}`),
  create: (brand: Brand) => req<{ brand: Brand }>('/api/brands', send('POST', { brand })),
  /** writes the whole kit: a role left out of `brand` is removed */
  save: (brand: Brand) => req<{ brand: Brand }>(`/api/brands/${encodeURIComponent(brand.id)}`, send('PUT', { brand })),
  /** a logo or a font into the kit folder; resolves to the name the kit stores (the server may clean it) */
  upload: (id: string, file: File) =>
    req<{ name: string }>(`/api/brands/${encodeURIComponent(id)}/files?name=${encodeURIComponent(file.name)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: file,
    }),
  fileUrl: (id: string, name: string) => `/api/brands/${encodeURIComponent(id)}/files/${encodeURIComponent(name)}`,
  /** applies the kit to a saved project folder → the project as written to disk */
  apply: (id: string, dir: string) => req<{ project: Project }>(`/api/brands/${encodeURIComponent(id)}/apply`, send('POST', { dir })),
};

/** "Marca Ação 2" → "marca-acao-2": the kit id from the name the person typed (lowercase, no accents, hyphens, up to 41 characters) */
export function brandIdFromName(name: string): string {
  return name
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 41)
    .replace(/-+$/, '');
}

/** the kit as it is stored: no empty roles, lists or blank text, so "nothing set" means "from the base style" */
export function tidyBrand(brand: Brand): Brand {
  const out: Brand = JSON.parse(JSON.stringify(brand));
  const empty = (o: unknown) => !o || (Array.isArray(o) ? !o.length : typeof o === 'object' && !Object.keys(o as object).length);
  for (const k of ['palette', 'fonts', 'cta', 'chart'] as const) if (empty(out[k])) delete out[k];
  if (out.files) {
    for (const k of ['logo', 'logoOnDark'] as const) if (!out.files[k]) delete out.files[k];
    for (const k of ['product', 'fonts', 'extras'] as const) if (empty(out.files[k])) delete out.files[k];
    if (empty(out.files)) delete out.files;
  }
  if (!out.tone?.trim()) delete out.tone;
  if (out.never && !out.never.text.trim() && !out.never.rules.length) delete out.never;
  return out;
}
