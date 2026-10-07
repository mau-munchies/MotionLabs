/**
 * Visual check of the Lottie importer on the real renderer: a hand-written Lottie (no downloads) with
 * shapes, operators, gradients, a repeater, parenting with anchors, masks, a track matte, an effect and a
 * precomp (→ comp layer) → lottieToScene → project. Also saves the Lottie JSON next to the project for reference.
 *   node bin/motionlabs.mjs run scripts/lottie-demo.ts [out-dir] [some.json]
 *   node bin/motionlabs.mjs stills projects/lottie-demo.motion <png> --every 0.25
 */
import fs from 'node:fs';
import path from 'node:path';
import { createProject, lottieToScene, project, writeProject } from '../src/node';

const dir = path.resolve(process.argv[2] ?? 'projects/lottie-demo.motion');
const external = process.argv[3];

const st = (k: unknown) => ({ a: 0, k });
const an = (...keys: object[]) => ({ a: 1, k: keys });
const OUT = { o: { x: [0.16], y: [1] }, i: { x: [0.3], y: [1] } };
const INOUT = { o: { x: [0.42], y: [0] }, i: { x: [0.58], y: [1] } };
const ks = (o: object = {}) => ({ p: st([0, 0, 0]), a: st([0, 0, 0]), s: st([100, 100, 100]), r: st(0), o: st(100), ...o });
const tr = (o: object = {}) => ({ ty: 'tr', p: st([0, 0]), a: st([0, 0]), s: st([100, 100]), r: st(0), o: st(100), ...o });
const color = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).concat(1);
const shape = (ind: number, nm: string, shapes: object[], o: object = {}) => ({ ty: 4, ind, nm, ip: 0, op: 90, st: 0, sr: 1, ks: ks(), shapes, ...o });
const poly = (pts: number[][]) => ({ i: pts.map(() => [0, 0]), o: pts.map(() => [0, 0]), v: pts, c: true });
const ellipseShape = (cx: number, cy: number, r: number) => {
  const k = 0.5522847498307936 * r;
  return { i: [[-k, 0], [0, -k], [k, 0], [0, k]], o: [[k, 0], [0, k], [-k, 0], [0, -k]], v: [[cx, cy - r], [cx + r, cy], [cx, cy + r], [cx - r, cy]], c: true };
};

const lottie = {
  v: '5.7.4', fr: 30, ip: 0, op: 90, w: 512, h: 512, nm: 'Lottie demo',
  assets: [
    {
      id: 'blinker',
      layers: [
        shape(1, 'blink', [
          { ty: 'gr', nm: 'dot', it: [
            { ty: 'el', nm: 'circle', p: st([0, 0]), s: st([46, 46]) },
            { ty: 'fl', nm: 'fill', c: st(color('#3A5FA8')), o: st(100), r: 1 },
            tr(),
          ] },
        ], { ks: ks({ p: st([50, 50, 0]), o: an({ t: 0, s: [0], ...INOUT }, { t: 15, s: [100], ...INOUT }, { t: 30, s: [0] }) }) }),
      ],
    },
  ],
  layers: [
    // top of the Lottie stack first
    { ty: 0, ind: 7, nm: 'precomp blink', refId: 'blinker', ip: 20, op: 90, st: 20, sr: 1, w: 100, h: 100, ks: ks({ p: st([215, 45, 0]), a: st([50, 50, 0]) }) },
    // same precomp, time-remapped: holds the bright frame, then plays it backwards
    { ty: 0, ind: 12, nm: 'precomp remap', refId: 'blinker', ip: 0, op: 90, st: 0, sr: 1, w: 100, h: 100, ks: ks({ p: st([297, 45, 0]), a: st([50, 50, 0]) }),
      tm: an({ t: 0, s: [0.5], h: 1 }, { t: 30, s: [0.5], ...INOUT }, { t: 75, s: [0] }) },
    // track matte: the star (td) is the source, the sliding gradient (tt=1) shows only inside it
    shape(9, 'matte star', [
      { ty: 'sr', nm: 'shape', sy: 1, p: st([0, 0]), pt: st(5), or: st(70), ir: st(32), os: st(0), is: st(0), r: st(0) },
      { ty: 'fl', nm: 'fill', c: st([1, 1, 1, 1]), o: st(100), r: 1 },
    ], { td: 1, ks: ks({ p: st([400, 390, 0]) }) }),
    shape(8, 'gradient (matted)', [
      { ty: 'rc', nm: 'band', p: st([0, 0]), s: st([420, 160]), r: st(0) },
      { ty: 'gf', nm: 'grad', t: 1, s: st([-210, 0]), e: st([210, 0]), o: st(100), r: 1, g: { p: 3, k: st([0, 0.23, 0.37, 0.66, 0.5, 0.91, 0.39, 0.23, 1, 0.98, 0.78, 0.32]) } },
    ], { tt: 1, ks: ks({ p: an({ t: 0, s: [330, 390, 0], ...INOUT }, { t: 45, s: [470, 390, 0], ...INOUT }, { t: 90, s: [330, 390, 0] }) }) }),
    // masks: stripes cut by an ellipse (add) minus a rectangle (subtract, fading out)
    shape(11, 'masked stripes', [
      { ty: 'gr', nm: 'stripe', it: [
        { ty: 'rc', nm: 'bar', p: st([0, 0]), s: st([18, 260]), r: st(0) },
        { ty: 'fl', nm: 'fill', c: st(color('#3A5FA8')), o: st(100), r: 1 },
        tr({ p: st([110, 390]), r: st(30) }),
      ] },
      { ty: 'rp', nm: 'bars', c: st(9), o: st(-4), m: 2, tr: { ty: 'tr', p: st([30, 0]), a: st([0, 0]), s: st([100, 100]), r: st(0), so: st(100), eo: st(100) } },
    ], {
      hasMask: true,
      masksProperties: [
        { nm: 'circle', mode: 'a', inv: false, o: st(100), x: st(0), pt: st(ellipseShape(110, 390, 75)) },
        // animated mask shape: a thin bar that morphs into a diamond hole and back (mask morph, vertex k → k)
        { nm: 'cut', mode: 's', inv: false, x: st(0), o: st(100),
          pt: an(
            { t: 0, s: [poly([[50, 380], [170, 380], [170, 400], [50, 400]])], ...INOUT },
            { t: 45, s: [poly([[110, 340], [160, 390], [110, 440], [60, 390]])], ...INOUT },
            { t: 90, s: [poly([[50, 380], [170, 380], [170, 400], [50, 400]])] },
          ) },
      ],
      ks: ks({ p: st([110, 390, 0]), a: st([110, 390, 0]) }),
    }),
    shape(6, 'morph', [
      { ty: 'gr', nm: 'shape', it: [
        { ty: 'sh', nm: 'outline', ks: an(
          { t: 10, s: [poly([[-50, -50], [50, -50], [50, 50], [-50, 50]])], ...OUT },
          { t: 40, s: [poly([[0, -70], [70, 0], [0, 70], [-70, 0]])], ...INOUT },
          { t: 70, s: [poly([[-50, -50], [50, -50], [50, 50], [-50, 50]])] },
        ) },
        { ty: 'st', nm: 'edge', c: st(color('#2F4C34')), o: st(100), w: st(8), lc: 2, lj: 2 },
        { ty: 'fl', nm: 'fill', c: an({ t: 10, s: color('#E8643A') }, { t: 70, s: color('#FBC751') }), o: st(100), r: 1 },
        tr(),
      ] },
    ], { ks: ks({ p: st([400, 120, 0]) }) }),
    shape(5, 'stars', [
      { ty: 'gr', nm: 'star', it: [
        { ty: 'sr', nm: 'shape', sy: 1, p: st([60, 0]), pt: st(5), or: st(26), ir: st(11), os: st(0), is: st(0), r: st(0) },
        { ty: 'rd', nm: 'round', r: st(4) },
        { ty: 'st', nm: 'edge', c: st(color('#2F4C34')), o: st(100), w: st(3), lc: 2, lj: 2 },
        { ty: 'fl', nm: 'fill', c: st(color('#FBC751')), o: st(100), r: 1 },
        tr(),
      ] },
      { ty: 'rp', nm: 'ring', c: st(6), o: st(0), m: 2, tr: { ty: 'tr', p: st([0, 0]), a: st([0, 0]), s: st([100, 100]), r: st(60), so: st(100), eo: st(25) } },
    ], {
      ks: ks({ p: st([120, 120, 0]), r: an({ t: 0, s: [0] }, { t: 90, s: [120] }) }),
      ef: [{ ty: 25, nm: 'Drop Shadow', mn: 'ADBE Drop Shadow', en: 1, ef: [{ v: st([0.18, 0.3, 0.2, 1]) }, { v: st(110) }, { v: st(150) }, { v: st(6) }, { v: st(10) }, { v: st(0) }] }],
    }),
    shape(4, 'ball', [
      { ty: 'gr', nm: 'ball', it: [
        { ty: 'el', nm: 'circle', p: st([0, -40]), s: st([80, 80]) },
        { ty: 'gf', nm: 'shade', t: 2, s: st([-14, -54]), e: st([30, -10]), o: st(100), r: 1, g: { p: 3, k: st([0, 1, 1, 1, 0.45, 0.98, 0.78, 0.32, 1, 0.91, 0.39, 0.23]) } },
        tr(),
      ] },
    ], {
      parent: 10,
      ks: ks({
        p: an({ t: 0, s: [0, -170, 0], o: { x: [0.5], y: [0] }, i: { x: [0.9], y: [0.6] } }, { t: 20, s: [0, 0, 0], ...OUT }, { t: 45, s: [0, -110, 0], o: { x: [0.5], y: [0] }, i: { x: [0.9], y: [0.6] } }, { t: 62, s: [0, 0, 0] }),
        s: an({ t: 18, s: [100, 100, 100] }, { t: 21, s: [125, 75, 100], ...OUT }, { t: 30, s: [100, 100, 100] }, { t: 60, s: [100, 100, 100] }, { t: 63, s: [118, 84, 100], ...OUT }, { t: 72, s: [100, 100, 100] }),
      }),
    }),
    { ty: 3, ind: 10, nm: 'floor ctrl', ip: 0, op: 90, st: 0, ks: ks({ p: st([256, 470, 0]), a: st([0, 30, 0]) }) },
    shape(3, 'spinner', [
      { ty: 'gr', nm: 'arc', it: [
        { ty: 'el', nm: 'circle', p: st([0, 0]), s: st([170, 170]) },
        { ty: 'tm', nm: 'trim', s: an({ t: 20, s: [0], ...INOUT }, { t: 60, s: [100] }), e: an({ t: 0, s: [0], ...INOUT }, { t: 40, s: [100] }), o: st(0), m: 1 },
        { ty: 'st', nm: 'stroke', c: st(color('#2F4C34')), o: st(100), w: st(18), lc: 2, lj: 2 },
        tr(),
      ] },
    ], { ks: ks({ p: st([256, 200, 0]), r: an({ t: 0, s: [0] }, { t: 90, s: [270] }) }) }),
    { ty: 1, ind: 1, nm: 'bg', sc: '#f5efe2', sw: 512, sh: 512, ip: 0, op: 90, st: 0, ks: ks() },
  ],
};

const json = external ? JSON.parse(fs.readFileSync(external, 'utf8')) : lottie;
createProject(dir, { name: 'Lottie demo', aspect: '1:1', overwrite: true });
const { scene, comps, warnings } = lottieToScene(json, { fit: { width: 1080, height: 1080 } });
const p = project({ name: 'Lottie demo', aspect: '1:1', background: '#ffffff', scenes: [scene], comps });
writeProject(dir, p);
fs.writeFileSync(path.join(dir, 'source.lottie.json'), JSON.stringify(json, null, 2));
console.log(`ok: ${dir} (${scene.duration}s, ${scene.layers.length} camadas, ${comps.length} comps)`);
for (const w of warnings) console.log(`  aviso: ${w}`);
