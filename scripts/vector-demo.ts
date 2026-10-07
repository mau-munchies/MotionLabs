/**
 * Visual check for src/vector: writes an SVG contact sheet of primitives, operators,
 * morphs and SVG import, drawn from the same commands the renderer will use.
 *   npx tsx scripts/vector-demo.ts out.svg [some-figma-export.svg]
 */
import { readFileSync, writeFileSync } from 'node:fs';
import {
  ellipse,
  fromPoints,
  interpolatePaths,
  parsePathData,
  parseSvg,
  polystar,
  puckerBloat,
  rect,
  repeater,
  roundCorners,
  toSvgPathData,
  trimPaths,
  twist,
  wigglePaths,
  zigZag,
  bbox,
  transformPaths,
  compose,
  translation,
  scaling,
  type BezierPath,
} from '../src/vector';

const [out = 'vector-demo.svg', importFile] = process.argv.slice(2);
const CELL = 260;
const COLS = 4;
const INK = '#2F4C34';
const ACCENT = '#C28A0A';

interface Cell {
  title: string;
  body: string;
}
const cells: Cell[] = [];
const fill = (p: BezierPath[], color = INK, extra = '') => `<path d="${toSvgPathData(p)}" fill="${color}" ${extra}/>`;
const stroke = (p: BezierPath[], color = INK, w = 4, extra = '') =>
  `<path d="${toSvgPathData(p)}" fill="none" stroke="${color}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" ${extra}/>`;
const ghost = (p: BezierPath[]) => stroke(p, '#bbb', 1, 'stroke-dasharray="3 3"');
const at = (p: BezierPath[], x: number, y: number) => transformPaths(p, translation(x, y));
const star = polystar({ type: 'star', points: 5, outerRadius: 90, innerRadius: 38 });

cells.push({
  title: 'rect · ellipse · star · polygon',
  body: [
    fill(at([rect(80, 60, 14)], -55, -50)),
    fill(at([ellipse(80, 60)], 55, -50), ACCENT),
    fill(at([polystar({ type: 'star', points: 6, outerRadius: 45, innerRadius: 22, innerRoundness: 40 })], -55, 55), ACCENT),
    fill(at([polystar({ type: 'polygon', points: 6, outerRadius: 45, outerRoundness: 30 })], 55, 55)),
  ].join(''),
});

const circle = ellipse(180, 180);
cells.push({
  title: 'trim 10–70% offset 30°',
  body: ghost([circle]) + stroke(trimPaths([circle], { start: 10, end: 70, offset: 30 }), ACCENT, 10),
});

const lines = [0, 1, 2].map((i) => fromPoints([[-90, -60 + i * 60], [90, -60 + i * 60]]));
cells.push({
  title: 'trim 0–60% simultaneous vs individual',
  body:
    ghost(lines) +
    stroke(at(trimPaths(lines.slice(0, 1), { end: 60 }), 0, 0), ACCENT, 8) +
    stroke(trimPaths(lines.slice(1), { end: 60, mode: 'individual' }), INK, 8),
});

cells.push({ title: 'round corners 20', body: ghost([star]) + fill(roundCorners([star], 20)) });
cells.push({
  title: 'pucker −40 · bloat +40',
  body:
    fill(at(puckerBloat([polystar({ type: 'polygon', points: 5, outerRadius: 55 })], -40), -60, 0), ACCENT) +
    fill(at(puckerBloat([polystar({ type: 'polygon', points: 5, outerRadius: 55 })], 40), 60, 0)),
});
cells.push({ title: 'twist 120°', body: ghost([star]) + fill(twist([star], { angle: 120 })) });
cells.push({
  title: 'zig zag (corner / smooth)',
  body:
    stroke(zigZag([ellipse(120, 120, [0, -25])], { size: 8, ridges: 5 }), INK, 3) +
    stroke(zigZag([fromPoints([[-100, 90], [100, 90]])], { size: 12, ridges: 9, points: 'smooth' }), ACCENT, 3),
});
cells.push({
  title: 'wiggle paths (t = 0, .5, 1)',
  body: [0, 0.5, 1]
    .map((t, i) => stroke(wigglePaths([ellipse(170, 170)], { size: 18, detail: 3, seed: 4, time: t }), [INK, ACCENT, '#3A5FA8'][i], 3))
    .join(''),
});
cells.push({
  title: 'repeater ×10 rot 36° scale .92',
  body: repeater([rect(70, 24, 12, [55, 0])], {
    copies: 10,
    transform: { rotation: 36, scale: 0.92 },
    startOpacity: 1,
    endOpacity: 0.15,
  })
    .map((c) => fill(c.paths, INK, `opacity="${c.opacity.toFixed(3)}"`))
    .join(''),
});

const rr = rect(150, 150, 30);
const disc = ellipse(140, 140);
const check = fromPoints([[-60, 5], [-20, 45], [65, -45]]);
const morphRow = (a: BezierPath, b: BezierPath, y: number, strokeOnly: boolean) =>
  [0, 0.25, 0.5, 0.75, 1]
    .map((t, i) => {
      const p = transformPaths([interpolatePaths(a, b, t)], compose(translation(-100 + i * 50, y), scaling(0.28)));
      return strokeOnly ? stroke(p, ACCENT, 3) : fill(p, INK);
    })
    .join('');
cells.push({ title: 'morph rounded rect → circle → check', body: morphRow(rr, disc, -40, false) + morphRow(disc, check, 50, true) });

cells.push({
  title: 'svg d: arcs + quadratics',
  body: stroke(
    at(parsePathData('M-80 40 a40 40 0 0 1 80 0 a40 40 0 0 0 80 0 M-80 -40 q 40 -60 80 0 t 80 0'), 0, 0),
    INK,
    4,
  ),
});

if (importFile) {
  const doc = parseSvg(readFileSync(importFile, 'utf8'));
  const all = doc.shapes.flatMap((s) => s.paths);
  const b = bbox(all)!;
  const k = 200 / Math.max(b.width, b.height);
  const m = compose(scaling(k), translation(-b.x - b.width / 2, -b.y - b.height / 2));
  cells.push({
    title: `import ${importFile.split(/[\\/]/).pop()} (${doc.shapes.length})`,
    body: doc.shapes.map((s) => fill(transformPaths(s.paths, m), s.fill ?? 'none', `fill-rule="${s.fillRule}"`)).join(''),
  });
  cells.push({
    title: 'import → trim 0–65% individual',
    body: stroke(trimPaths(transformPaths(all, m), { end: 65, mode: 'individual' }), ACCENT, 2),
  });
}

const rows = Math.ceil(cells.length / COLS);
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${COLS * CELL}" height="${rows * CELL}" viewBox="0 0 ${COLS * CELL} ${rows * CELL}">
<rect width="100%" height="100%" fill="#FAF9F5"/>
${cells
  .map((c, i) => {
    const x = (i % COLS) * CELL;
    const y = Math.floor(i / COLS) * CELL;
    return `<g transform="translate(${x} ${y})"><rect x="4" y="4" width="${CELL - 8}" height="${CELL - 8}" rx="10" fill="#fff" stroke="#e6e2d8"/>
<text x="14" y="24" font-family="Inter, Arial, sans-serif" font-size="12" fill="#555">${c.title}</text>
<g transform="translate(${CELL / 2} ${CELL / 2 + 12})">${c.body}</g></g>`;
  })
  .join('\n')}
</svg>`;
writeFileSync(out, svg);
console.log(`wrote ${out} (${cells.length} cells)`);
