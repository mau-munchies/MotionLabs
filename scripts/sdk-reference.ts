/**
 * Generates docs/SDK.md from the SDK sources (signatures, JSDoc, option interfaces) + scripts/sdk-examples.ts.
 *   node bin/motionlabs.mjs run scripts/sdk-reference.ts          → writes docs/SDK.md
 * tests/unit/sdk-reference.test.ts fails when an export has no description/example or SDK.md is stale.
 *
 * A small source scanner (strings, templates, comments and regex literals aware) is enough for our code style;
 * TS 7 ships no JS compiler API.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILES = ['src/sdk/index.ts', 'src/sdk/vector.ts', 'src/sdk/fx.ts', 'src/sdk/procedural.ts', 'src/sdk/components.ts', 'src/sdk/audio.ts', 'src/sdk/edit.ts', 'src/model/timelineQuery.ts', 'src/sdk/style.ts', 'src/sdk/mesh.ts', 'src/styles/brand.ts', 'src/sdk/icons.ts'];

export interface RefEntry {
  /** "layer.text", "scene", "v.ring" */
  name: string;
  group: string;
  doc: string;
  signature: string;
  example?: string;
}

export interface RefInterface {
  name: string;
  extends?: string;
  doc: string;
  props: { name: string; type: string; doc: string; optional: boolean }[];
}

// ---------- scanner ----------

/** Index just past the code token starting at i when it is a string/template/comment/regex; else -1. */
function skipLiteral(src: string, i: number, prevSig: string): number {
  const c = src[i];
  const n = src[i + 1];
  if (c === '/' && n === '/') return src.indexOf('\n', i) === -1 ? src.length : src.indexOf('\n', i);
  if (c === '/' && n === '*') {
    const e = src.indexOf('*/', i + 2);
    return e < 0 ? src.length : e + 2;
  }
  if (c === '"' || c === "'") {
    let j = i + 1;
    while (j < src.length && src[j] !== c) j += src[j] === '\\' ? 2 : 1;
    return j + 1;
  }
  if (c === '`') {
    let j = i + 1;
    while (j < src.length && src[j] !== '`') {
      if (src[j] === '\\') j += 2;
      else if (src[j] === '$' && src[j + 1] === '{') j = matchClose(src, j + 1) + 1;
      else j++;
    }
    return j + 1;
  }
  if (c === '/' && /[(,=:[!&|?{};+\-*%<>~^]$|^$/.test(prevSig)) {
    // regex literal
    let j = i + 1;
    let cls = false;
    while (j < src.length) {
      const d = src[j];
      if (d === '\\') j += 2;
      else {
        if (d === '[') cls = true;
        else if (d === ']') cls = false;
        else if (d === '/' && !cls) break;
        else if (d === '\n') return -1;
        j++;
      }
    }
    return j + 1;
  }
  return -1;
}

/** Index of the bracket closing the one at `open` (any of ( [ {), skipping literals. */
function matchClose(src: string, open: number): number {
  const pairs: Record<string, string> = { '(': ')', '[': ']', '{': '}' };
  const stack: string[] = [];
  let prev = '';
  for (let i = open; i < src.length; i++) {
    const skip = skipLiteral(src, i, prev);
    if (skip > 0) {
      i = Math.max(skip - 1, i);
      continue;
    }
    const c = src[i];
    if (pairs[c]) stack.push(pairs[c]);
    else if (c === ')' || c === ']' || c === '}') {
      stack.pop();
      if (!stack.length) return i;
    }
    if (!/\s/.test(c)) prev = c;
  }
  return src.length - 1;
}

/** Index of the '{' that opens a body: the first one at depth 0 (from `from`) that ends its line. */
function bodyBrace(src: string, from: number, limit = src.length): number {
  let j = from;
  let p = ')';
  while (j < limit) {
    const sk = skipLiteral(src, j, p);
    if (sk > 0) {
      j = Math.max(sk, j + 1);
      continue;
    }
    const c = src[j];
    if (c === ';' || c === '=') return -1; // overload / arrow, no body
    if (c === '{' && /^[ \t]*(\r?\n|\/\/)/.test(src.slice(j + 1, j + 40))) return j;
    if ('([{'.includes(c)) {
      j = matchClose(src, j) + 1;
      continue;
    }
    if (c === '<') {
      // generic arguments in a return type
      let d = 0;
      while (j < limit) {
        if (src[j] === '<') d++;
        else if (src[j] === '>') {
          d--;
          if (!d) break;
        }
        j++;
      }
    }
    if (!/\s/.test(c)) p = c;
    j++;
  }
  return -1;
}

/** JSDoc block ending right before `pos` (only whitespace between), as plain text. */
function docBefore(src: string, pos: number): string {
  const before = src.slice(0, pos).replace(/[ \t]*$/, '');
  const m = /\/\*\*((?:(?!\*\/)[\s\S])*)\*\/\s*$/.exec(before);
  if (!m) return '';
  return m[1]
    .split('\n')
    .map((l) => l.replace(/^\s*\*\s?/, '').trimEnd())
    .join('\n')
    .trim();
}

const oneLine = (s: string) => s.replace(/\s+/g, ' ').replace(/\(\s+/g, '(').replace(/\s+\)/g, ')').replace(/,\s*\)/g, ')').trim();

/** Members of an object literal body (between its braces): name → { doc, signature }. */
function objectMembers(src: string, open: number, close: number): { name: string; doc: string; signature: string }[] {
  const out: { name: string; doc: string; signature: string }[] = [];
  let i = open + 1;
  let prev = '{';
  while (i < close) {
    const skip = skipLiteral(src, i, prev);
    if (skip > 0 && !(src[i] === '/' && src[i + 1] === '*' && src[i + 2] === '*')) {
      i = Math.max(skip, i + 1);
      continue;
    }
    if (src[i] === '/' && src[i + 1] === '*') {
      const endC = src.indexOf('*/', i + 2);
      i = endC < 0 ? close : endC + 2;
      continue;
    }
    const m = /^(?:async\s+)?([A-Za-z_$][\w$]*)\s*(?:<[^>()]*>\s*)?(\(|:|,|\n|\})/.exec(src.slice(i, i + 200));
    if (m && /[\s{,]/.test(src[i - 1] ?? ' ')) {
      const name = m[1];
      const doc = docBefore(src, i);
      let sig = '';
      let end: number;
      if (m[2] === '(') {
        // method: name(params): Ret { body }
        const pClose = matchClose(src, i + m[0].length - 1);
        const j = bodyBrace(src, pClose + 1, close);
        sig = oneLine(src.slice(i, j < 0 ? i + 200 : j));
        end = j < 0 ? i + m[0].length : matchClose(src, j) + 1;
      } else if (m[2] === ':') {
        // property: value (arrow function or plain value) up to the comma at depth 0
        let j = i + m[0].length;
        let p = ':';
        while (j < close) {
          const sk = skipLiteral(src, j, p);
          if (sk > 0) {
            j = Math.max(sk, j + 1);
            continue;
          }
          if ('([{'.includes(src[j])) {
            j = matchClose(src, j) + 1;
            p = ')';
            continue;
          }
          if (src[j] === '<' && /[\w$]/.test(src[j - 1] ?? '')) {
            // generic arguments (Record<string, X>): commas inside do not end the value
            let d = 0;
            for (; j < close; j++) {
              if (src[j] === '<') d++;
              else if (src[j] === '>' && src[j - 1] !== '=') {
                d--;
                if (!d) break;
              }
            }
            j++;
            continue;
          }
          if (src[j] === ',') break;
          if (!/\s/.test(src[j])) p = src[j];
          j++;
        }
        const value = src.slice(i + m[0].length, j).trim();
        const arrow = /^(\([\s\S]*?\)(?:\s*:\s*[\s\S]*?)?)\s*=>/.exec(value);
        sig = oneLine(arrow ? `${name}${arrow[1]}` : `${name}: ${value.split('\n')[0]}`);
        end = j + 1;
      } else {
        // shorthand property
        sig = name;
        end = i + name.length + 1;
      }
      out.push({ name, doc, signature: sig.length > 400 ? sig.slice(0, 400) + '…' : sig });
      i = end;
      prev = ',';
      continue;
    }
    if (!/\s/.test(src[i])) prev = src[i];
    i++;
  }
  return out;
}

/** Top-level exported functions/objects and interfaces of one file. */
export function scanFile(file: string) {
  const src = fs.readFileSync(path.join(ROOT, file), 'utf8');
  const entries: RefEntry[] = [];
  const interfaces: RefInterface[] = [];
  const group = path.basename(file, '.ts') === 'index' ? 'sdk' : path.basename(file, '.ts');
  // functions: overloads (ending in ';') replace the implementation signature
  const fnRe = /^export (async )?function ([\w$]+)/gm;
  const seen = new Map<string, { entry: RefEntry; overloads: string[] }>();
  let m: RegExpExecArray | null;
  while ((m = fnRe.exec(src))) {
    const start = m.index;
    const pOpen = src.indexOf('(', start);
    const pClose = matchClose(src, pOpen);
    const brace = bodyBrace(src, pClose + 1);
    const semi = src.indexOf(';', pClose);
    const isOverload = brace < 0 || (semi > 0 && semi < brace && !src.slice(pClose, semi).includes('{'));
    const sig = (m[1] ? 'async ' : '') + oneLine(src.slice(start + `export ${m[1] ?? ''}function `.length, isOverload ? semi : brace));
    const doc = docBefore(src, start);
    const name = m[2];
    const cur = seen.get(name);
    if (cur) {
      if (isOverload) cur.overloads.push(sig);
      if (!cur.entry.doc && doc) cur.entry.doc = doc;
      continue;
    }
    const entry: RefEntry = { name, group, doc, signature: sig };
    seen.set(name, { entry, overloads: isOverload ? [sig] : [] });
    entries.push(entry);
  }
  for (const { entry, overloads } of seen.values()) if (overloads.length) entry.signature = overloads.join('\n');
  // exported objects
  const objRe = /^export const ([\w$]+)(?::[^=]+)?\s*=\s*(Object\.assign\()?/gm;
  while ((m = objRe.exec(src))) {
    const brace = src.indexOf('{', m.index + m[0].length - 1);
    const lineEnd = src.indexOf('\n', m.index);
    const doc = docBefore(src, m.index);
    if (m[2]) {
      // Object.assign(fn, { members })
      const callOpen = m.index + m[0].length - 1;
      const body = src.slice(callOpen + 1, matchClose(src, callOpen));
      const arrow = /^\s*(\([\s\S]*?\)(?:\s*:\s*[^=]+)?)\s*=>/.exec(body);
      entries.push({ name: m[1], group, doc, signature: oneLine(`${m[1]}${arrow ? arrow[1] : '(…)'}`) });
      const inner = src.indexOf('{', callOpen + 1 + body.indexOf(',\n'));
      for (const mem of objectMembers(src, inner, matchClose(src, inner))) entries.push({ name: `${m[1]}.${mem.name}`, group, doc: mem.doc, signature: `${m[1]}.${mem.signature}` });
      continue;
    }
    if (brace < 0 || brace > lineEnd) continue; // not an object literal export
    const close = matchClose(src, brace);
    entries.push({ name: m[1], group, doc, signature: `${m[1]}` });
    for (const mem of objectMembers(src, brace, close)) entries.push({ name: `${m[1]}.${mem.name}`, group, doc: mem.doc, signature: `${m[1]}.${mem.signature}` });
  }
  // interfaces
  const ifRe = /^export interface ([\w$]+)(?:\s+extends\s+([\w$<>, ]+))?\s*\{/gm;
  while ((m = ifRe.exec(src))) {
    const open = src.indexOf('{', m.index);
    const close = matchClose(src, open);
    const body = src.slice(open + 1, close);
    const props: RefInterface['props'] = [];
    const propRe = /^\s*([\w$]+)(\?)?:\s*([^;]+);/gm;
    let pm: RegExpExecArray | null;
    while ((pm = propRe.exec(body))) {
      const depthOk = !/[{(]/.test(body.slice(0, pm.index).split('').reduce((acc, ch) => (ch === '{' || ch === '(' ? acc + ch : ch === '}' || ch === ')' ? acc.slice(0, -1) : acc), ''));
      if (!depthOk) continue;
      props.push({ name: pm[1], optional: !!pm[2], type: oneLine(pm[3]), doc: docBefore(body, pm.index + pm[0].indexOf(pm[1])).replace(/\n/g, ' ') });
    }
    interfaces.push({ name: m[1], extends: m[2]?.trim(), doc: docBefore(src, m.index), props });
  }
  return { entries, interfaces };
}

// ---------- examples (real code in scripts/sdk-examples.ts) ----------

export function readExamples(rel = 'scripts/sdk-examples.ts', marker = 'export const EXAMPLES'): Map<string, string> {
  const file = path.join(ROOT, rel);
  const src = fs.readFileSync(file, 'utf8');
  const start = src.indexOf(marker);
  const open = src.indexOf('{', src.indexOf('=', start));
  const close = matchClose(src, open);
  const out = new Map<string, string>();
  const re = /\n {2}'([^']+)':\s*(?:async\s*)?\(\)\s*=>\s*/g;
  re.lastIndex = open;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src)) && m.index < close) {
    let j = m.index + m[0].length;
    let body: string;
    if (src[j] === '{') {
      const end = matchClose(src, j);
      body = src
        .slice(j + 1, end)
        .split('\n')
        .map((l) => l.replace(/^ {4}/, ''))
        .join('\n')
        .trim()
        .replace(/^return /m, '');
      j = end;
    } else {
      // single expression up to the comma at depth 0
      let k = j;
      let p = '>';
      let tail = '';
      while (k < close) {
        const sk = skipLiteral(src, k, p);
        if (sk > 0) {
          k = Math.max(sk, k + 1);
          continue;
        }
        if ('([{'.includes(src[k])) {
          k = matchClose(src, k) + 1;
          p = ')';
          continue;
        }
        // end of the entry: a comma that ends the line, optionally followed by a // comment (kept in the example)
        const end = src[k] === ',' ? /^,[ \t]*(\/\/[^\n]*)?\r?\n/.exec(src.slice(k, k + 400)) : null;
        if (end) {
          tail = end[1] ? ` ${end[1]}` : '';
          break;
        }
        if (!/\s/.test(src[k])) p = src[k];
        k++;
      }
      body = src.slice(j, k).trim() + tail;
    }
    out.set(m[1], body);
  }
  return out;
}

// ---------- markdown ----------

const GROUP_TITLES: Record<string, string> = {
  sdk: 'Projeto, cenas e camadas',
  vector: 'Formas vetoriais (`v.*`)',
  fx: 'Efeitos e máscaras (`fx.*`, `mask.*`)',
  procedural: 'Procedurais',
  components: 'Componentes',
  audio: 'Áudio e batida',
  edit: 'Edição (cortes, sequências, transições)',
  timelineQuery: 'Consulta da timeline (o que está na tela)',
  node: 'Node (`motionlabs/node`): arquivos, assets, render, Lottie e catálogo',
};

/**
 * The Node functions agents use (motionlabs/node re-exports the whole SDK too): name → file that defines it.
 * Their examples live in scripts/sdk-node-examples.ts (type-checked; not executed — they touch files and the engine).
 */
export const NODE_API: Record<string, string> = {
  createProject: 'src/node/io.ts', importAssets: 'src/node/io.ts', importSvgString: 'src/node/io.ts', importGlb: 'src/node/io.ts', readProject: 'src/node/io.ts',
  writeProject: 'src/node/io.ts', validateProject: 'src/node/io.ts', resolveProjectDir: 'src/node/io.ts',
  renderStills: 'src/node/engine.ts', writeStills: 'src/node/engine.ts', renderVideo: 'src/node/engine.ts', stopEngine: 'src/node/engine.ts',
  renderStatus: 'src/node/renderMeta.ts', renderFingerprint: 'src/node/renderMeta.ts',
  vectorLayerFromSvg: 'src/node/svgImport.ts', svgToVectorItems: 'src/node/svgImport.ts',
  lottieToScene: 'src/node/lottieImport.ts', lottieToLayers: 'src/node/lottieImport.ts',
  exportLottie: 'src/node/lottieExport.ts', projectToLottie: 'src/export/lottie.ts',
  analyzeAsset: 'src/audio/decode.ts', readAnalysis: 'src/audio/decode.ts', synthBeat: 'src/audio/synth.ts', encodeWav: 'src/audio/analyze.ts',
  musicAsset: 'src/node/audioGen.ts', sfxAsset: 'src/node/audioGen.ts', beatCuts: 'src/node/audioGen.ts', sfxForTransitions: 'src/node/audioGen.ts',
  applyRecipe: 'src/catalog/index.ts', searchCatalog: 'src/catalog/index.ts', getRecipe: 'src/catalog/index.ts',
  reframeDir: 'src/node/reframe.ts', reframeProject: 'src/model/reframe.ts',
  checkVideo: 'src/node/videoCheck.ts', measureLayer: 'src/node/measure.ts', checkMotionSpec: 'src/node/lint.ts', lintWithMemory: 'src/node/lintMemory.ts',
  createBrand: 'src/node/brand.ts', applyBrand: 'src/node/brand.ts', listBrands: 'src/node/brand.ts', readBrand: 'src/node/brand.ts', updateBrand: 'src/node/brand.ts',
};

/** Exports that are internal plumbing (documented as such, no example required). */
export const INTERNAL = new Set(['finalizeVector', 'finalizeNamed', 'closestName', 'componentCycle']);

/** Descriptions for members whose source has no JSDoc (kept here to avoid touching shared files). */
export const FALLBACK_DOCS: Record<string, string> = {
  parseTime: 'time in seconds from a flexible spec: 2.4 / "2.4s" / "f72" (frames) / "b12" (beats) / "bar3" and sums like "b12+f3" — needs { fps } (and { bpm, offset, beatsPerBar } for beats); see timeline()',
  ease: 'Easing curves for keyframes (the easing of a keyframe shapes the segment towards the NEXT one).',
  'ease.linear': 'constant speed',
  'ease.in': 'starts slow, ends fast',
  'ease.out': 'starts fast, ends slow',
  'ease.inOut': 'slow at both ends',
  'ease.bezier': 'custom cubic-bezier curve (same numbers as CSS cubic-bezier)',
  layer: 'Layer builders. Every builder takes the common LayerOptions (x, y, start, duration, keys, parent, effects, masks…) plus its own.',
  'layer.text': 'text layer; `size`/`weight`/`font`/`color` (not fontSize/fontWeight); `animate` takes a textAnim preset',
  'layer.rect': 'solid rectangle (`radius` = corner radius, `stroke`/`strokeWidth` = outline)',
  'layer.ellipse': 'solid ellipse',
  'layer.image': 'image from an imported asset (keeps the aspect ratio when only width or height is given; `cover` fills a box)',
  'layer.cursor': 'animated mouse cursor following `points` with click ripples at `clicks`',
  motion: 'Layer motion recipes: each returns keyframes (a KeyMap) — pass them in `keys`, combine with mergeKeys.',
  'motion.fadeOut': 'fade out starting at `at`',
  'path.smooth': 'same as path(), with Catmull-Rom tangents so the curve passes softly through every point',
  svg: 'Generated SVG strings (import with importSvgString from motionlabs/node, then layer.image).',
  v: 'Vector items for layer.vector: geometry, paints, operators and ready-made animated helpers. Items run top to bottom; a later paint is drawn on top.',
  'v.ellipse': 'ellipse centered on (x, y)',
  'v.circle': 'circle of `radius` centered on (x, y)',
  'v.star': 'star with `points` tips (outer/inner radius)',
  'v.polygon': 'regular polygon with `points` sides',
  'v.stroke': 'outline paint (color or gradient); default cap/join round',
  'v.radialGradient': 'radial gradient centered on (cx, cy) with radius r, local coordinates',
  'v.roundCorners': 'rounds sharp corners of the paths above it',
  'v.zigZag': 'zig-zag ridges along the paths above it (`smooth` = waves)',
  fx: 'Layer effects (pass in `effects: [...]`); animate fields with keys "effects.<name>.<field>".',
  mask: 'Layer masks (pass in `masks: [...]`), in the layer local space; animate with "masks.<name>.<field>".',
  'mask.ellipse': 'ellipse mask centered on (x, y)',
  // Node API (source files without JSDoc)
  createProject: 'Creates a project folder (project.json + assets/) with name, aspect, quality, fps, background; `overwrite` replaces an existing one.',
  readProject: 'Reads and validates project.json (folder or file); throws with the same path-precise messages as `motionlabs validate`.',
  writeProject: 'Validates and writes a project (from project()) into the folder; assets referenced must have been imported there.',
  validateProject: 'Validates project data without touching files: `{ ok: true, project }` or `{ ok: false, issues: [{ path, message }] }`.',
  renderStills: 'Renders frames with the same renderFrame as the export and returns a labelled contact sheet: `renderStills(dir, opts?)` → `{ sheet (PNG Buffer), times, width, height, uniform }` (`uniform`: thumbnails that came out one flat colour, `{ time, color }[]`). Options: `times` (seconds, explicit), `every` (one frame every N s, default 0.5; at most 200 frames) or `cuts` (a strip −0.3 s…+0.5 s every 0.1 s around each cut), `columns` (default 6), `thumbWidth` (px per thumbnail, default 270).',
  writeStills: 'renderStills + writes the contact sheet PNG to `outPng` — review it before rendering the video. `writeStills(dir, outPng, { times | every, columns, thumbWidth })` (same options as renderStills); returns the result plus `outPath`.',
  renderVideo: 'Renders the video: `renderVideo(dir, outPath, onProgress?, opts?)`. `onProgress(frame, total, state)` is called while it renders. Options: `format` — `mp4` (default: H.264 + the soundtrack of project.audio), `webm-alpha` (VP9 with transparency), `mov-alpha` (ProRes 4444 with alpha), `png` (sequence in a .zip, or a folder when outPath does not end in .zip) or `gif`; `transparent` (png only: keep the alpha); `gif: { fps (default 15), width (default 480) }`; `concurrency` (parallel render pages; default half the CPU cores, at most 4); `draft: true` (mp4 only: half the resolution and frame rate, fast encode — a preview to check pacing; write it to `<name>.draft.mp4`, never over the final file); `dedup: false` (draw every frame: by default frames identical to the previous one — static stretches decided from the project, without looking at pixels — are written again, and the result says how many in `reused`). In Node the format comes from `format`, not from the extension (the CLI deduces it: .mov → mov-alpha). Returns `{ outPath, frames, durationSec, width, height, seconds, reused, sourceFrames, warnings, loudness? }`. A failed render throws `RenderError` (`.failure.code`, `.phrase`, `.action`: disk_full, file_locked, stalled…); every render writes its meta to `<project>/.motionlabs/renders/`, which `renderStatus` reads. Time (measured on a 4-core machine, default concurrency): ~0.2 s per frame for a 1080×1920 project with text/vectors/HTML/3D, ~0.4 s with bloom/heavy blur, up to ~0.7 s for long HTML + 3D + motion blur projects — a 15 s 9:16 video takes ~1.5–5 min; check `seconds` / `frames` on yours. Call `stopEngine()` at the end of the script.',
  renderStatus: 'Is this video already rendered and up to date? `renderStatus(dir, outPath, { format, transparent?, gif?, draft? })` → `{ state, fingerprint, meta }`. `state` is `current` (the file exists and nothing changed since), `stale` (the project or an asset changed), `gone` (the file disappeared or was replaced), `failed`, `rendering` (a render is in progress, or was interrupted) or `none`. Reads the meta every render leaves in `<project>/.motionlabs/renders/`; no browser, instant. Skip `renderVideo` when it says `current`.',
  renderFingerprint: 'The 16-hex fingerprint of what a render would produce: `renderFingerprint(dir, { format, transparent?, gif?, draft? })`. It changes when the project, an asset on disk, the options or the engine change — the same value `renderStatus` compares with the one stored by the last render.',
  stopEngine: 'Closes the headless engine (browser + server). Call it at the end of a script that rendered, or Node keeps running.',
  musicAsset: 'Synthesized soundtrack, license-free and deterministic: `musicAsset(dir, { style, bpm?, key?, seed?, duration? })` writes the WAV into assets/ and ADDS it to the saved project.json (a `role: "music"` clip replacing an earlier generated one, `settings.beat` with the exact grid, `settings.loudness: -14` if unset, markers "drop"/"final"); `add: false` only imports. Styles: lofi, tech, corporate, trap, cinematic. Returns `{ asset, clip, music: { bpm, drop, resolveAt, sections, lufs } }`. It reads and rewrites project.json: call it AFTER writeProject (a later writeProject of an older project object drops the soundtrack).',
  sfxAsset: 'A synthesized sound effect: `sfxAsset(dir, kind, { at?, duration?, brightness?, pitch?, seed?, volume? })` — kinds whoosh, swoosh, pop, click, riser, impact, ding. With `at`, it is added to the saved project as an sfx clip with alignPeak (its loudest moment lands on `at`). Out-of-range values are refused, not clamped: a duration outside the range of its kind, brightness outside 0–1, pitch beyond ±24 semitones, `at` past the end of the video. Call it AFTER writeProject, like musicAsset.',
  beatCuts: 'Moves the scene cuts onto `settings.beat` (set it first, e.g. with musicAsset): `beatCuts(dir, { apply: true, every?: "beat" | "half" | "bar" })`; the total duration stays the same. Without `apply` it only returns the plan (`cuts`, and `durations: [{ scene, from, to }]` for the scenes whose length changes — a shorter scene may need its reading times checked). Works on the saved project: after writeProject and musicAsset, before sfxForTransitions; if the script keeps editing the project object, readProject it again afterwards.',
  sfxForTransitions: 'Sound that follows the picture: a whoosh/swoosh on every transition with a cover and a click on every cursor click, without duplicating clips already there (`dryRun: true` only plans). Works on the saved project — the guide\'s order is musicAsset → beatCuts({ apply: true }) → sfxForTransitions.',
  synthBeat: 'Generates a synthetic groove (kick/hat/bass/pad) at `bpm` — mono samples for tests and demos (encode with encodeWav).',
  checkVideo: 'Checks every frame of an exported MP4 with ffmpeg only (no vision model): `checkVideo(file, { dir?, start?, end? })` → `{ tier: "ok" | "note" | "fix", events: [{ check, tier, at, end?, message, fix }], ran, skipped, loudness?, duration, frames, seconds }`. Checks: vazio (flat-colour frame), congelado (image still > 1.5 s), nada-novo (2.5 s that barely change), salto (1-frame pop outside a cut), jitter (3+ jumps in 0.5 s), flicker, av-offset and loudness (only with sound), cortes (all cuts dry). With `dir` (the project folder) it knows the scene cuts: events fully inside ±0.6 s of a scene start (vazio only up to 1.2 s) drop to "note (transição)", freezes stay "note", and an MP4 older than project.json is flagged. Without `dir` it is strict and says it does not know the cuts. `start`/`end` (s) limit long videos (up to 120 s per call). Throws a pt-BR message when ffmpeg is missing. `formatVideoCheck(result)` prints it; render_video already runs it.',
  measureLayer: 'Where a layer is at one film time, from the model and the render\'s own geometry (parents, scene camera, 3D projection), no pixels and no render: `measureLayer(project, { layer, at })` → `{ scene, layerId, layerName, type, at, localTime, active, box: { x0, y0, x1, y1, w, h, cx, cy }, inside (0–1 of the box in frame), opacity, rotation, color?, font?: { family, weight, size, screenSize, measured } }`. `layer` is an id or a name; `at` is in film seconds. `font.screenSize` is the size after camera zoom and parents; `measured: false` = the font is not bundled and the width is a 0.58 em guess. Throws (pt-BR) when the layer is only in other scenes ("está nas cenas 1, 3"), does not exist (with a suggestion) or only lives inside a composition. `formatMeasure(m)` prints one line.',
  checkMotionSpec: 'Checks the director\'s `motion-spec.json` against a project: `checkMotionSpec(project, spec)` → `[{ id, kind, state: "pass" | "fail" | "unverified", detail, fix?, time? }]`. `spec` is `{ checks: [...] }`, each item with one of `appearsBy { layer, t }`, `before { layer, other }`, `staysInFrame { layer, start?, end? }` or `keepsMoving { start, end, layer?, maxStill? }` (film seconds; layers by id or name; "on screen" = opacity > 0.5 and at least 50% of the box in frame). "unverified" = what the JSON cannot show (a layer inside a composition or component, what a procedural draws). Read and validate the file with `parseMotionSpec(JSON.parse(text))`; lintProject already reads `<dir>/motion-spec.json` and turns failures into the `motion-spec` rule.',
  lintWithMemory: 'Compares a lint run with the previous one of the same tool and saves the new state in `<dir>/.motionlabs/lint-last.json` (`"review"` → review-last.json): `lintWithMemory(dir, project, issues, scope, lint, tool = "lint")` → `{ previous: "none" | "other-scope" | "unreadable" | "ok", added, unchanged, resolved: [{ rule, count, targets }], round: { added, before } | null }`. `scope = lintScope({ rules, pixels })` — a different scope means no comparison; `lint(project)` re-runs the lint on the project as it was at the start of the agent\'s last round (project_history) to say how many warnings the round added. Never throws. `formatLintDelta(delta)` prints "Desde a última checagem: …" + "RESOLVED rule: n [targets]"; `formatLintGrouped` prints the report grouped by rule. Used by project_lint, project_review and the CLI.',
  getRecipe: 'One catalog recipe by id (or undefined): description, category, params with defaults.',
};

export function buildReference(exported?: Record<string, unknown>): { markdown: string; entries: RefEntry[]; interfaces: RefInterface[] } {
  let entries: RefEntry[] = [];
  const interfaces: RefInterface[] = [];
  for (const f of FILES) {
    const r = scanFile(f);
    entries.push(...r.entries);
    interfaces.push(...r.interfaces);
  }
  // aliases imported into index.ts ("import { procedural as proceduralLayer }") → copy the real signature
  const idx = fs.readFileSync(path.join(ROOT, 'src/sdk/index.ts'), 'utf8');
  for (const am of idx.matchAll(/import \{ ([\w$]+) as ([\w$]+) \} from/g)) {
    const real = entries.find((e) => e.name === am[1]);
    for (const e of entries)
      if (real && e.signature.endsWith(`: ${am[2]}`)) {
        e.signature = real.signature.replace(new RegExp(`^${am[1]}`), e.name);
        if (!e.doc) e.doc = real.doc;
      }
  }
  // only what the SDK really exports (top level), members of exported objects, de-duplicated
  if (exported) entries = entries.filter((e) => e.name.split('.')[0] in exported);
  const byName = new Map<string, RefEntry>();
  for (const e of entries) if (!byName.has(e.name)) byName.set(e.name, e);
  entries = [...byName.values()];
  for (const e of entries) if (!e.doc && FALLBACK_DOCS[e.name]) e.doc = FALLBACK_DOCS[e.name];
  const examples = readExamples();
  for (const e of entries) e.example = examples.get(e.name);
  // Node section: the curated functions, scanned from their own files, with their option interfaces
  const nodeExamples = readExamples('scripts/sdk-node-examples.ts', 'export const NODE_EXAMPLES');
  const nodeFiles = [...new Set(Object.values(NODE_API))];
  const nodeScans = nodeFiles.map((f) => scanFile(f));
  for (const [name, file] of Object.entries(NODE_API)) {
    const found = nodeScans[nodeFiles.indexOf(file)].entries.find((e) => e.name === name);
    // the curated text (FALLBACK_DOCS) wins over a terse JSDoc: e.g. renderVideo/renderStills list their options there
    entries.push({ name, group: 'node', doc: FALLBACK_DOCS[name] || found?.doc || '', signature: found?.signature ?? name, example: nodeExamples.get(name) });
  }
  const known = new Set(interfaces.map((i) => i.name));
  const nodeSigs = entries.filter((e) => e.group === 'node').map((e) => e.signature).join('\n');
  for (const s of nodeScans) for (const i of s.interfaces) if (!known.has(i.name) && new RegExp(`\\b${i.name}\\b`).test(nodeSigs)) {
    interfaces.push(i);
    known.add(i.name);
  }
  const ifaceByName = new Map(interfaces.map((i) => [i.name, i]));
  const L: string[] = [];
  L.push('# Referência da SDK (motionlabs/sdk · motionlabs/node)');
  L.push('');
  L.push('> Gerado a partir do código por `node bin/motionlabs.mjs run scripts/sdk-reference.ts` — não edite à mão.');
  L.push('> Os exemplos vêm de `scripts/sdk-examples.ts` e são executados pelos testes (os de Node, de `scripts/sdk-node-examples.ts`, são checados pelo tsc).');
  L.push('');
  L.push('```ts');
  L.push("import { project, scene, layer, v, kf, ease, motion, textAnim, fx, mask, beat, audioTrack } from 'motionlabs/sdk';");
  L.push("// em Node (arquivos, render): import { createProject, writeProject, renderVideo, ... } from 'motionlabs/node';");
  L.push('```');
  L.push('');
  L.push('**Convenções:** pixels para posição/tamanho, segundos para tempo, graus para rotação. As opções usam nomes curtos');
  L.push('(`size`, `weight`, `color`, `radius`, `keys`) — diferentes dos campos do project.json (`fontSize`, `fontWeight`, `cornerRadius`,');
  L.push('`keyframes`). **Opção desconhecida gera erro** com sugestão (ex.: `"fontSize" → você quis dizer "size"?`).');
  L.push('Keyframes ficam na camada e o tempo é relativo ao início dela; a cena define o início das camadas.');
  L.push('');
  const groups = [...new Set(entries.map((e) => e.group))];
  L.push('## Índice');
  for (const g of groups) {
    L.push(`- **${GROUP_TITLES[g] ?? g}**: ${entries.filter((e) => e.group === g && !e.name.includes('.')).map((e) => `[\`${e.name}\`](#${anchor(e.name)})`).join(' · ')}`);
  }
  L.push(`- **Opções**: ${interfaces.filter((i) => /Options$|Definition$|Transform$/.test(i.name)).map((i) => `[\`${i.name}\`](#${anchor(i.name)})`).join(' · ')}`);
  L.push('');
  for (const g of groups) {
    L.push(`## ${GROUP_TITLES[g] ?? g}`);
    L.push('');
    for (const e of entries.filter((x) => x.group === g)) {
      L.push(`### ${e.name}`);
      if (INTERNAL.has(e.name)) L.push('*Uso interno (o SDK chama por você).*');
      if (e.doc) L.push(e.doc.replace(/\n(?=\S)/g, ' ').replace(/ {2,}/g, ' '));
      if (e.signature !== e.name) {
        L.push('```ts');
        L.push(e.signature);
        L.push('```');
      }
      const opts = [...new Set((e.signature.match(/\b[A-Z]\w*(Options|Definition)\b/g) ?? []))].filter((n) => ifaceByName.has(n));
      if (opts.length) L.push(`Opções: ${opts.map((n) => `[\`${n}\`](#${anchor(n)})`).join(', ')}`);
      if (e.example) {
        L.push('```ts');
        L.push(e.example);
        L.push('```');
      }
      L.push('');
    }
  }
  L.push('## Opções');
  L.push('');
  for (const i of interfaces) {
    L.push(`### ${i.name}`);
    if (i.doc) L.push(i.doc.replace(/\n(?=\S)/g, ' '));
    if (i.extends) L.push(`Inclui também tudo de ${i.extends.split(',').map((x) => (ifaceByName.has(x.trim()) ? `[\`${x.trim()}\`](#${anchor(x.trim())})` : `\`${x.trim()}\``)).join(', ')}.`);
    if (i.props.length) {
      L.push('');
      L.push('| opção | tipo | descrição |');
      L.push('|---|---|---|');
      for (const p of i.props) L.push(`| \`${p.name}${p.optional ? '?' : ''}\` | \`${p.type.replace(/\|/g, '\\|')}\` | ${p.doc.replace(/\|/g, '\\|')} |`);
    }
    L.push('');
  }
  return { markdown: L.join('\n') + '\n', entries, interfaces };
}

function anchor(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]+/g, '');
}

// CLI: write docs/SDK.md
if (process.argv[1] && /sdk-reference\.ts$/.test(process.argv[1])) {
  const sdk = await import('../src/sdk');
  const { markdown, entries } = buildReference(sdk as Record<string, unknown>);
  fs.writeFileSync(path.join(ROOT, 'docs/SDK.md'), markdown);
  const missing = entries.filter((e) => !INTERNAL.has(e.name) && (!e.doc || !e.example));
  console.log(`docs/SDK.md: ${entries.length} entradas${missing.length ? ` · faltando descrição/exemplo: ${missing.map((e) => e.name).join(', ')}` : ''}`);
}
