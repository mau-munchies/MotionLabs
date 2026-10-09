// QA release v1.1 — modelos 3D de teste (camada model, c1): cubo .obj + .mtl (faces de cores diferentes), pirâmide .glb
// mínima (glTF 2.0 binário, baseColorFactor) e um .glb corrompido. Uso: node scripts/qa/v11-make-models.mjs <pasta>
import { mkdirSync, writeFileSync } from 'node:fs';
const OUT = process.argv[2] || 'exports/qa-v11-release/models';
mkdirSync(OUT, { recursive: true });

// cubo OBJ: 6 faces, 3 materiais
const v = [[-1, -1, -1], [1, -1, -1], [1, 1, -1], [-1, 1, -1], [-1, -1, 1], [1, -1, 1], [1, 1, 1], [-1, 1, 1]];
const faces = [['vermelho', [1, 2, 3, 4]], ['vermelho', [5, 8, 7, 6]], ['verde', [1, 5, 6, 2]], ['verde', [4, 3, 7, 8]], ['azul', [1, 4, 8, 5]], ['azul', [2, 6, 7, 3]]];
let obj = 'mtllib cubo.mtl\no Cubo\n' + v.map((p) => `v ${p.join(' ')}`).join('\n') + '\n';
for (const [m, f] of faces) obj += `usemtl ${m}\nf ${[...f].reverse().join(' ')}\n`; // anti-horário visto de fora: normais para fora
writeFileSync(`${OUT}/cubo.obj`, obj);
writeFileSync(`${OUT}/cubo.mtl`, 'newmtl vermelho\nKd 0.9 0.2 0.15\nnewmtl verde\nKd 0.2 0.8 0.35\nnewmtl azul\nKd 0.2 0.4 0.95\n');

// pirâmide GLB
const pos = new Float32Array([0, 1, 0, -1, -1, 1, 1, -1, 1, 1, -1, -1, -1, -1, -1]);
const idx = new Uint16Array([0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1, 1, 4, 3, 1, 3, 2]);
const posBytes = Buffer.from(pos.buffer);
const idxBytes = Buffer.from(idx.buffer);
const bin = Buffer.concat([posBytes, idxBytes, Buffer.alloc((4 - ((posBytes.length + idxBytes.length) % 4)) % 4)]);
const gltf = {
  asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
  meshes: [{ primitives: [{ attributes: { POSITION: 0 }, indices: 1, material: 0 }] }],
  materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 0.78, 0.27, 1], metallicFactor: 0, roughnessFactor: 0.5 } }],
  buffers: [{ byteLength: bin.length }],
  bufferViews: [{ buffer: 0, byteOffset: 0, byteLength: posBytes.length }, { buffer: 0, byteOffset: posBytes.length, byteLength: idxBytes.length }],
  accessors: [
    { bufferView: 0, componentType: 5126, count: 5, type: 'VEC3', min: [-1, -1, -1], max: [1, 1, 1] },
    { bufferView: 1, componentType: 5123, count: idx.length, type: 'SCALAR' },
  ],
};
let json = Buffer.from(JSON.stringify(gltf));
json = Buffer.concat([json, Buffer.alloc((4 - (json.length % 4)) % 4, 0x20)]);
const header = Buffer.alloc(12); header.writeUInt32LE(0x46546c67, 0); header.writeUInt32LE(2, 4); header.writeUInt32LE(12 + 8 + json.length + 8 + bin.length, 8);
const chunk = (type, data) => { const h = Buffer.alloc(8); h.writeUInt32LE(data.length, 0); h.writeUInt32LE(type, 4); return Buffer.concat([h, data]); };
writeFileSync(`${OUT}/piramide.glb`, Buffer.concat([header, chunk(0x4e4f534a, json), chunk(0x004e4942, bin)]));
writeFileSync(`${OUT}/quebrado.glb`, Buffer.from('glTF isto não é um glb de verdade'));
writeFileSync(`${OUT}/sem-mtl.obj`, 'mtllib nao-existe.mtl\nv 0 0 0\nv 1 0 0\nv 0 1 0\nusemtl x\nf 1 2 3\n');
console.log(`modelos em ${OUT}`);
