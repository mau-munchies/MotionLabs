/** Validation of model files at import (Node and server): parses them and lists the files they reference. */
import { isGlb, parseGlb } from './glb';
import { objMaterialLibs, parseObj, mtlTextureNames } from './obj';

export interface ModelFileInfo {
  triangles: number;
  /** files referenced by name: an .obj's mtllib, an .mtl's map_Kd (empty for a self-contained .glb) */
  references: string[];
}

/** throws (with a readable message) when the file is not a model/material this engine can draw */
export function checkModelFile(bytes: Uint8Array, ext: string): ModelFileInfo {
  const e = ext.toLowerCase();
  if (e === '.mtl') return { triangles: 0, references: mtlTextureNames(new TextDecoder().decode(bytes)) };
  if (e === '.glb' || isGlb(bytes)) return { triangles: parseGlb(bytes).indices.length / 3, references: [] };
  const text = new TextDecoder().decode(bytes);
  return { triangles: parseObj(text).indices.length / 3, references: objMaterialLibs(text) };
}
