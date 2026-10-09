/**
 * Loading `model` assets in the browser (preview and export): bytes → MeshData (GLB or OBJ+MTL) → decoded textures.
 * Files an OBJ/MTL names (mtllib, map_Kd) are found through the asset's `refs` (set by importAssets) or, failing
 * that, by original file name among the project's assets — so uploading the .obj, .mtl and images in any order works.
 */
import type { Asset, Project } from '../model/schema';
import { isGlb, parseGlb } from './model3d/glb';
import { decodedTexture, type DecodedTexture, type MeshData } from './model3d/mesh';
import { objMaterialLibs, parseObj } from './model3d/obj';

export interface LoadedModel {
  mesh: MeshData;
  /** by MeshData.textures index; null = could not be loaded (drawn with the base color) */
  textures: (DecodedTexture | null)[];
  /** non-fatal problems (a texture or .mtl that was not found) */
  warnings: string[];
}

const baseName = (name: string) => name.replace(/\\/g, '/').split('/').pop()!.toLowerCase();

/** the asset a model/material file names: its refs first, then the original file name */
export function resolveModelRef(project: Project, owners: Asset[], name: string, types: Asset['type'][]): Asset | null {
  const norm = name.replace(/\\/g, '/');
  for (const o of owners) {
    const id = o.refs?.[name] ?? o.refs?.[norm] ?? o.refs?.[baseName(norm)];
    const a = id ? project.assets.find((x) => x.id === id) : undefined;
    if (a && types.includes(a.type)) return a;
  }
  const b = baseName(norm);
  return project.assets.find((a) => types.includes(a.type) && a.originalName.toLowerCase() === b) ?? null;
}

/** what a model's pixels depend on besides its own bytes (OBJ: the materials and images it may reference) */
export function modelDepsKey(project: Project, asset: Asset): string {
  if (/\.glb$/i.test(asset.relativePath)) return '';
  return project.assets.filter((a) => a.type === 'material' || a.type === 'image').map((a) => `${a.id}:${a.hash}`).join(',') + JSON.stringify(asset.refs ?? {});
}

export async function loadModel(project: Project, asset: Asset, fetchBytes: (a: Asset) => Promise<Uint8Array>): Promise<LoadedModel> {
  const bytes = await fetchBytes(asset);
  const warnings: string[] = [];
  let mesh: MeshData;
  const owners: Asset[] = [asset];
  if (isGlb(bytes)) {
    mesh = parseGlb(bytes);
  } else {
    const text = new TextDecoder().decode(bytes);
    const mtl = new Map<string, string>();
    for (const lib of objMaterialLibs(text)) {
      const a = resolveModelRef(project, [asset], lib, ['material']);
      if (!a) {
        warnings.push(`material "${lib}" não encontrado (importe o .mtl junto com o .obj)`);
        continue;
      }
      owners.push(a);
      mtl.set(lib, new TextDecoder().decode(await fetchBytes(a)));
    }
    mesh = parseObj(text, (name) => mtl.get(name) ?? null);
  }
  const textures: (DecodedTexture | null)[] = [];
  for (const src of mesh.textures) {
    try {
      let blob: Blob;
      if (src.kind === 'embedded') blob = new Blob([src.bytes as Uint8Array<ArrayBuffer>], { type: src.mime });
      else {
        const a = resolveModelRef(project, owners, src.name, ['image']);
        if (!a) throw new Error(`textura "${src.name}" não encontrada (importe a imagem junto com o modelo)`);
        blob = new Blob([(await fetchBytes(a)) as Uint8Array<ArrayBuffer>]);
      }
      const { width, height, data } = await decodeImage(blob);
      textures.push(decodedTexture(width, height, data, src.wrapS, src.wrapT));
    } catch (e) {
      warnings.push((e as Error).message);
      textures.push(null);
    }
  }
  return { mesh, textures, warnings };
}

/** PNG/JPEG → RGBA bytes, without color management (the same bytes in every browser run) */
async function decodeImage(blob: Blob): Promise<{ width: number; height: number; data: Uint8ClampedArray }> {
  const bmp = await createImageBitmap(blob, { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  const c = document.createElement('canvas');
  c.width = bmp.width;
  c.height = bmp.height;
  const g = c.getContext('2d', { willReadFrequently: true })!; // CPU canvas: deterministic readback
  g.drawImage(bmp, 0, 0);
  bmp.close();
  return { width: c.width, height: c.height, data: g.getImageData(0, 0, c.width, c.height).data };
}
