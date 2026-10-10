/**
 * "Mergulho na tela": the camera dives into the phone's screen (phone-frame / phone-hand instance) and the next scene
 * starts with the same screen content filling the frame — a seamless cut.
 *
 *   pre-roll (0.4 s)  the instance settles: float → 0 and, with a hand, the thumb lifts off the screen to the side
 *   dive (duration)   a still copy of the device (motion blur on) scales/moves with expoIn until the screen fills the
 *                     frame; the bezel and the hand leave the frame by geometry. On top, the screen content itself
 *                     (the same comp at the same time, no blur) rides with it: always sharp
 *   next scene        the same comp fills the frame from the frame of the cut and settles with expoOut
 *
 * The original instance stays as it was until the dive (its timing, screen speed and entrance are untouched), then it
 * is hidden; it no longer plays its exit (`exit: false`).
 */
import { z } from 'zod';
import { BUILTIN_COMPONENTS } from '../../components/library';
import { componentTime } from '../../components/runtime';
import { valueAt } from '../../model/interpolate';
import type { Layer, Project, Scene } from '../../model/schema';
import { evaluatedLayer } from '../../model/interpolate';
import { apply } from '../../render/geometry';
import { PHONE_SCREEN, builtinMesh } from '../../render/model3d/builtin';
import { apply4, mul4, project3, projectPose, type Mat4 } from '../../render/space3d';
import { EditError, comp, ease, kf, layer, mask, project, scene, textAnim, type KeyMap, type LayerSpec } from '../../sdk';
import { num } from '../helpers';
import { aboveBackdrops } from '../placement';
import { recipe, type EditContext } from '../types';

/** the screen inside each phone component (component px; the device is centered in its 1080×1920 canvas) */
const SCREENS: Record<string, { w: number; h: number; radius: number }> = {
  'phone-frame': { w: 564, h: 1204, radius: 80 },
  'phone-hand': { w: 564, h: 1204, radius: 80 },
};
const PRE = 0.4;
/** the camera pill: 52 px below the device top (1240 px device centered in 1920), 170×46 */
const NOTCH = { y: 960 - 620 + 52, w: 170, h: 46 };

/** a layer spec as a placed Layer (ids, start/duration) */
const placed = (spec: LayerSpec, duration: number): Layer => scene('·', duration, [spec]).layers[0];


type DiveParams = { duration: number; comp?: string; settle: number; handoff: number };

/**
 * model space → layer space for the built-in phone, as render/modelLayer's modelFit (a model's box is its width × height
 * around the anchor; computed here without the text-measuring canvas, so it runs in Node too)
 */
function phoneFit(l: Extract<Layer, { type: 'model' }>): Mat4 {
  const { min, max } = builtinMesh('celular');
  const w = l.props.width;
  const h = l.props.height;
  const ex = Math.max(1e-9, max[0] - min[0]);
  const ey = Math.max(1e-9, max[1] - min[1]);
  const fit = l.props.fit ?? 'contain';
  const k = fit === 'none' ? 1 : fit === 'cover' ? Math.max(w / ex, h / ey) : Math.min(w / ex, h / ey);
  const c = [(min[0] + max[0]) / 2, (min[1] + max[1]) / 2, (min[2] + max[2]) / 2];
  const m = new Float64Array(16);
  m[0] = k; m[5] = -k; m[10] = -k; m[15] = 1;
  m[12] = -l.anchorX * w + w / 2 - k * c[0];
  m[13] = -l.anchorY * h + h / 2 + k * c[1];
  m[14] = k * c[2];
  return m;
}

/** the 4 frame-px corners of a 3D phone's screen (model layer, shape 'celular') at layer time lt — as the render projects it */
function phoneScreenQuad(l: Extract<Layer, { type: 'model' }>, lt: number, sc: Scene, settings: { width: number; height: number; perspective?: number }): [number, number][] {
  const { matrix, view, post } = projectPose(l, lt, sc, settings);
  const ev = evaluatedLayer(l, lt, { scene: sc }) as Extract<Layer, { type: 'model' }>;
  const mv = mul4(matrix, phoneFit(ev));
  const S = PHONE_SCREEN;
  return [[-S.w / 2, S.h / 2], [S.w / 2, S.h / 2], [S.w / 2, -S.h / 2], [-S.w / 2, -S.h / 2]].map(([x, y]) => {
    const [px, py] = project3(view, apply4(mv, x, y, 0.05));
    return post ? apply(post, px, py) : [px, py];
  });
}

/**
 * The dive into a 3D phone (layer.model shape 'celular' with a live screen, phone-3d-hero): the layer itself turns to
 * face the viewer and comes forward until its screen covers the frame at the cut — position and scale solved through
 * the scene's own projection (its 3D camera included) — while what is drawn over it fades; the next scene goes on with
 * the screen's composition filling the frame, as for the 2D phones.
 */
function diveModel(p: DiveParams, ctx: EditContext) {
  const A = ctx.target as Extract<Layer, { type: 'model' }>;
  const compId = p.comp || A.props.screen || '';
  if (A.props.assetId || A.props.shape !== 'celular' || !compId)
    throw new EditError('o mergulho num modelo 3D funciona no celular embutido com tela viva: layer.model({ shape: "celular" }, { screen: comp }) — a receita phone-3d-hero');
  if (!ctx.project.comps.some((c) => c.id === compId)) throw new EditError(`composição inexistente: ${compId}`);
  if (A.parent) throw new EditError('a camada não pode ter pai (parent): o mergulho calcula a posição no quadro');
  const next = ctx.project.scenes[ctx.sceneIndex + 1];
  if (!next) throw new EditError('o mergulho precisa de uma próxima cena: ela começa com a tela enchendo o quadro');
  const { width: W, height: H, perspective } = ctx.project.settings;
  const settings = { width: W, height: H, perspective };
  const s = ctx.scene;
  if (A.start + A.duration < s.duration - 1e-6) throw new EditError('o celular precisa ir até o fim da cena (o corte é o fim da cena)');
  const T = s.duration - A.start;
  const t0 = T - p.duration;
  if (t0 < 0.3) throw new EditError(`cena curta demais para o mergulho: o celular precisa de ${(0.3 + p.duration).toFixed(2)} s até o fim da cena`);
  // the scene's last frame: the screen covers the frame THERE (reached on the cut itself, the last frame still showed
  // the phone at ~70% and the cut jumped)
  const last = Math.max(t0 + 0.1, T - 1 / ctx.project.settings.fps);
  const ectx = { scene: s };
  const props = ['x', 'y', 'scale', 'rotationX', 'rotationY', 'rotation'] as const;
  type P = (typeof props)[number];
  const from = Object.fromEntries(props.map((k) => [k, Number(valueAt(A, k, t0, ectx))])) as Record<P, number>;
  // facing the viewer: the nearest whole turn of each rotation
  const face = (v: number) => Math.round(v / 360) * 360;
  // the layer at the cut with these values (its other keys kept: the camera, the lights, the screen)
  const posed = (v: Partial<Record<P, number>>) => {
    const L = structuredClone(A);
    for (const k of props) delete L.keyframes[k];
    Object.assign(L, { x: from.x, y: from.y, scale: from.scale, rotationX: face(from.rotationX), rotationY: face(from.rotationY), rotation: face(from.rotation) }, v);
    L.expressions = undefined;
    return L;
  };
  const measure = (x: number, y: number, k: number) => {
    const q = phoneScreenQuad(posed({ x, y, scale: k }), last, s, settings);
    const xs = q.map((c) => c[0]);
    const ys = q.map((c) => c[1]);
    return { cx: (Math.min(...xs) + Math.max(...xs)) / 2, cy: (Math.min(...ys) + Math.max(...ys)) / 2, w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
  };
  // solve: the screen centered on the frame, just covering it (2% over: no sliver of bezel at the edges)
  let x = from.x;
  let y = from.y;
  let k = Math.max(1e-3, from.scale);
  for (let it = 0; it < 40; it++) {
    const m = measure(x, y, k);
    if (!(m.w > 0 && m.h > 0)) break;
    const grow = Math.max(W / m.w, H / m.h) * 1.02;
    k *= Math.min(4, Math.max(0.25, grow));
    // the center: a finite-difference step on x and y
    const m1 = measure(x, y, k);
    const gx = (measure(x + 10, y, k).cx - m1.cx) / 10 || 1;
    const gy = (measure(x, y + 10, k).cy - m1.cy) / 10 || 1;
    x += (W / 2 - m1.cx) / gx;
    y += (H / 2 - m1.cy) / gy;
    if (Math.abs(grow - 1.02) < 1e-4 && Math.abs(W / 2 - m1.cx) < 0.5 && Math.abs(H / 2 - m1.cy) < 0.5) break;
  }
  const end = measure(x, y, k);
  if (!(end.w >= W - 1 && end.h >= H - 1))
    throw new EditError('não consegui fazer a tela do celular encher o quadro no corte (a câmera 3D está muito perto ou de lado?)');

  // 1) the phone dives: from its pose at t0 to the solved one at the cut (expoIn: it accelerates into the screen)
  const target: Record<P, number> = { x, y, scale: k, rotationX: face(from.rotationX), rotationY: face(from.rotationY), rotation: face(from.rotation) };
  for (const key of props) {
    const kept = (A.keyframes[key] ?? []).filter((f) => f.time < t0 - 1e-6);
    if (Math.abs(target[key] - from[key]) < 1e-9 && !A.keyframes[key]) continue;
    A.keyframes[key] = [...kept, kf(t0, from[key], ease.expoIn), kf(last, target[key])];
  }
  if (A.expressions) for (const key of props) delete A.expressions[key];
  // 2) what is drawn over the phone (its name, a glow) fades during the first half of the dive
  const i = s.layers.indexOf(A);
  const faded: string[] = [];
  for (const l of s.layers.slice(i + 1)) {
    if (l.type === 'camera' || l.type === 'null' || l.name.startsWith('Transição')) continue;
    const lt = A.start + t0 - l.start;
    if (lt >= l.duration || lt + p.duration < 0) continue;
    const a = Math.max(0, lt);
    const o = Number(valueAt(l, 'opacity', a, ectx));
    l.keyframes.opacity = [...(l.keyframes.opacity ?? []).filter((f) => f.time < a - 1e-6), kf(a, o, ease.inOut), kf(a + p.duration * 0.5, 0)];
    faded.push(l.name);
  }

  // 3) the next scene: the screen's composition filling the frame like the screen at the cut, from the frame of the
  // cut (the phone shows it in its own time, looping), for `handoff` s, then fading — as in the 2D dive
  const comp = ctx.project.comps.find((c) => c.id === compId)!;
  // the comp time the phone showed on the scene's last frame, one frame on (it loops: at exactly its length it would
  // show its first frame again — take the end instead)
  const lastShown = ((last % comp.duration) + comp.duration) % comp.duration;
  const cut = Math.min(comp.duration - 1 / ctx.project.settings.fps, lastShown + 1 / ctx.project.settings.fps);
  const nd = next.duration;
  const hd = Math.min(p.handoff, nd);
  const whole = hd >= nd - 1e-6;
  const fade = Math.min(0.3, hd * 0.6);
  const settle: KeyMap = {
    ...(p.settle > 0 ? { scale: [kf(0, 1, ease.expoOut), kf(Math.min(0.6, hd), 1 + p.settle)] } : {}),
    ...(whole ? {} : { opacity: [kf(hd - fade, 1, ease.inOut), kf(hd, 0)] }),
  };
  const N = placed(layer.comp(compId, { name: 'Tela (continua do mergulho)', x: W / 2, y: H / 2, width: end.w, height: end.h, timeRemap: [kf(0, cut), kf(hd, cut + hd)], loop: false, keys: settle }), hd);
  const ids = new Set(ctx.project.scenes.flatMap((x2) => x2.layers.map((l) => l.id)));
  let nid = `${A.id}_tela_cheia`;
  for (let n = 2; ids.has(nid); n++) nid = `${A.id}_tela_cheia${n}`;
  N.id = nid;
  next.layers.splice(aboveBackdrops(next, W, H), 0, N);
  return {
    added: [N],
    notes: [
      `mergulho de ${p.duration} s no celular 3D até o fim da cena: ele vira de frente e avança até a tela cobrir o quadro (escala ${k.toFixed(2)})${faded.length ? `; saem em fade por cima dele: ${faded.join(', ')}` : ''}`,
      `a cena seguinte começa com a composição ${compId} enchendo o quadro${whole ? ' (a cena inteira)' : ` por ${hd.toFixed(2)} s, saindo em fade — ponha o conteúdo da cena por baixo dela`}`,
    ],
  };
}

function dive(p: DiveParams, ctx: EditContext) {
  const A = ctx.target;
  if (A.type === 'model') return diveModel(p, ctx);
  if (A.type !== 'component' || !SCREENS[A.props.ref])
    throw new EditError('o mergulho na tela funciona numa instância de phone-frame ou phone-hand, ou no celular 3D (layer.model shape "celular", receita phone-3d-hero) — informe o id dela em layer');
  if (A.parent) throw new EditError('a instância não pode ter pai (parent): o mergulho calcula a posição no quadro');
  const next = ctx.project.scenes[ctx.sceneIndex + 1];
  if (!next) throw new EditError('o mergulho precisa de uma próxima cena: ela começa com a tela enchendo o quadro');
  const ref = A.props.ref;
  const mod = BUILTIN_COMPONENTS[ref];
  const sc = SCREENS[ref];
  const params = A.props.params as Record<string, unknown>;
  const compId = p.comp || String(params.screenComp ?? '');
  const asset = String(params.screen ?? '');
  if (!compId && !asset) throw new EditError('a instância precisa de uma tela: screenComp (composição) ou screen (imagem)');
  if (compId && !ctx.project.comps.some((c) => c.id === compId)) throw new EditError(`composição inexistente: ${compId}`);
  const { width: W, height: H, fps } = ctx.project.settings;
  const s = ctx.scene;
  if (A.start + A.duration < s.duration - 1e-6) throw new EditError('a instância precisa ir até o fim da cena (o corte é o fim da cena)');
  const T = s.duration - A.start; // the cut, in the instance's time
  const t0 = T - p.duration; // dive starts
  if (t0 - PRE < mod.protectIn)
    throw new EditError(`cena curta demais para o mergulho: a instância precisa de ${(mod.protectIn + PRE + p.duration).toFixed(2)} s até o fim da cena (entrada + preparo + mergulho)`);
  const f = A.props.width / mod.width;
  if (Math.abs(A.props.height / mod.height - f) > 0.01) throw new EditError('a instância precisa manter a proporção do componente (width/height)');
  const ectx = { scene: s };
  const at = (path: string) => Number(valueAt(A, path, t0, ectx));
  if (Math.abs(at('scaleX') - 1) > 1e-6 || Math.abs(at('scaleY') - 1) > 1e-6 || Math.abs(A.anchorX - 0.5) > 1e-6 || Math.abs(A.anchorY - 0.5) > 1e-6)
    throw new EditError('a instância precisa de âncora central e sem esticar (scaleX/scaleY = 1)');

  // 1) the instance: settles during the pre-roll, is hidden from the dive on, never plays its exit
  params.exit = false;
  const fl = Number(params.float ?? (mod.params.float as { default: number }).default);
  if (fl) A.keyframes['props.params.float'] = [kf(t0 - PRE, fl, ease.inOut), kf(t0, 0)];
  if (ref === 'phone-hand') A.keyframes['props.params.thumb'] = [kf(t0 - PRE, Number(params.thumb ?? (mod.params.thumb as { default: number }).default), ease.inOut), kf(t0, 0)];
  // the soft shadow fades out before the dive: with motion blur its gradient would band (8-bit sample accumulation)
  A.keyframes['props.params.shadow'] = [kf(t0 - PRE, Number(params.shadow ?? 1), ease.inOut), kf(t0, 0)];
  const op = at('opacity');
  A.keyframes.opacity = [...(A.keyframes.opacity ?? []).filter((k) => k.time < t0 - 1e-3), kf(t0 - 1e-3, op, ease.hold), kf(t0, 0)];

  // 2) the device copy that dives: still, no screen of its own (the screen layer covers it), motion blur on
  const fill = Math.max(W / (sc.w * f), H / (sc.h * f));
  const x0 = at('x');
  const y0 = at('y');
  const s0 = at('scale');
  const r0 = at('rotation');
  const ids = new Set(ctx.project.scenes.flatMap((x) => x.layers.map((l) => l.id)));
  const freeId = (base: string) => {
    let id = base;
    for (let k = 2; ids.has(id); k++) id = `${base}${k}`;
    ids.add(id);
    return id;
  };
  const B: Layer = {
    ...structuredClone(A),
    id: freeId(`${A.id}_mergulho`),
    name: `${A.name} · mergulho`,
    start: A.start + t0,
    duration: p.duration,
    x: x0, y: y0, scale: s0, rotation: r0, opacity: op,
    motionBlur: true,
    expressions: undefined,
    keyframes: {
      x: [kf(0, x0, ease.expoIn), kf(p.duration, W / 2)],
      y: [kf(0, y0, ease.expoIn), kf(p.duration, H / 2)],
      scale: [kf(0, s0, ease.expoIn), kf(p.duration, fill)],
      ...(Math.abs(r0) > 1e-6 ? { rotation: [kf(0, r0, ease.expoIn), kf(p.duration, 0)] } : {}),
    },
  } as Layer;
  (B as Extract<Layer, { type: 'component' }>).props.params = { ...params, still: true, exit: false, float: 0, shadow: 0, screenComp: '', screen: '', ...(ref === 'phone-hand' ? { thumb: 0 } : {}) };

  // 3) the screen content on top of the copy (parented: it rides the same zoom), at the time the instance showed it
  const sw = sc.w * f;
  const sh = sc.h * f;
  const frames = Math.ceil(p.duration * fps);
  // what the instance's screen shows at instance time t: the layer's own time (screenTime 'layer', default) or the
  // stretched component time ('component')
  const ct = (u: number) => (params.screenTime === 'component' ? Math.min(componentTime(mod, A.duration, t0 + u), mod.duration - 1 / fps) : t0 + u);
  const remap = Array.from({ length: frames + 1 }, (_, k) => Math.min(k / fps, p.duration)).map((u) => kf(u, ct(u)));
  const cut = ct(p.duration);
  const screenOpts = { name: 'Mergulho · tela', x: 0, y: 0, width: sw, height: sh, parent: B.id, masks: [mask.rect({ name: 'cantos', width: sw, height: sh, roundness: sc.radius * f })] };
  // past the comp's end the screen holds its last frame (a looping comp restarted: "+0" values mid-dive — a0)
  const O = placed(compId ? layer.comp(compId, { ...screenOpts, timeRemap: remap, loop: false }) : layer.image(asset, screenOpts), p.duration);
  O.id = freeId(`${A.id}_tela`);
  O.start = A.start + t0;
  O.duration = p.duration;

  // the camera notch sits on the screen: keep it on top of the screen layer
  const notch = placed(layer.rect({ name: 'Mergulho · câmera', x: 0, y: (-mod.height / 2 + NOTCH.y) * f, width: NOTCH.w * f, height: NOTCH.h * f, radius: (NOTCH.h / 2) * f,
    color: String(params.frame ?? (mod.params.frame as { default: string }).default), parent: B.id }), p.duration);
  notch.id = freeId(`${A.id}_camera`);
  notch.start = A.start + t0;
  notch.duration = p.duration;

  const i = s.layers.indexOf(A);
  s.layers.splice(i + 1, 0, B, O, notch);

  // 4) the next scene starts with the same content filling the frame, from the frame of the cut, settling (expoOut),
  // for `handoff` s and then fading into the scene's own content (a0: kept for the whole scene, it piled up under the
  // title and the chart); past the comp's end it holds its last frame instead of looping back to its first values.
  // It sits UNDER the next scene's layers (right above its background): what enters there is drawn over it, so it is
  // short and fades from early on (QA round 3: 0.8 s under a title and a calendar read as a pile-up)
  const nd = next.duration;
  const hd = Math.min(p.handoff, nd);
  const whole = hd >= nd - 1e-6;
  const fade = Math.min(0.3, hd * 0.6);
  const fullW = sw * fill;
  const fullH = sh * fill;
  const settle: KeyMap = {
    ...(p.settle > 0 ? { scale: [kf(0, 1, ease.expoOut), kf(Math.min(0.6, hd), 1 + p.settle)] } : {}),
    ...(whole ? {} : { opacity: [kf(hd - fade, 1, ease.inOut), kf(hd, 0)] }),
  };
  const N = placed(
    compId
      ? layer.comp(compId, { name: 'Tela (continua do mergulho)', x: W / 2, y: H / 2, width: fullW, height: fullH, timeRemap: [kf(0, cut), kf(hd, cut + hd)], loop: false, keys: settle })
      : layer.image(asset, { name: 'Tela (continua do mergulho)', x: W / 2, y: H / 2, width: fullW, height: fullH, keys: settle }),
    hd,
  );
  N.id = freeId(`${A.id}_tela_cheia`);
  next.layers.splice(aboveBackdrops(next, W, H), 0, N);

  return {
    added: [B, O, notch, N],
    notes: [
      `mergulho de ${p.duration} s até o fim da cena (preparo de ${PRE} s antes: ${ref === 'phone-hand' ? 'polegar sai da tela, ' : ''}flutuação para)`,
      `a tela cresce até ${fill.toFixed(2)}× e a cena seguinte começa com ${compId ? `a composição ${compId}` : 'a mesma imagem'} enchendo o quadro${whole ? ' (a cena inteira)' : ` por ${hd.toFixed(2)} s, saindo em fade — ponha o conteúdo da cena por baixo dela`}`,
    ],
  };
}

/** test scene for the catalog sheet/tests: a phone in a hand showing a small animated app screen, then an empty scene */
function previewBuild() {
  const SW = 564;
  const SH = 1204;
  const card = (i: number, label: string, color: string) => [
    layer.rect({ name: `Card ${i + 1}`, x: SW / 2, y: 420 + i * 230, width: SW - 64, height: 190, radius: 28, color: '#FFFFFF', keys: { opacity: [kf(0.2 + i * 0.25, 0, ease.out), kf(0.6 + i * 0.25, 1)] } }),
    layer.rect({ name: `Card ${i + 1} · cor`, x: 72, y: 420 + i * 230, width: 14, height: 120, radius: 7, color }),
    layer.text(label, { name: `Card ${i + 1} · texto`, x: SW / 2 + 12, y: 420 + i * 230, size: 60, weight: 700, color: '#14213D' }),
  ];
  const ui = comp('Tela do app', { width: SW, height: SH, duration: 6, id: 'cp_tela' }, [
    layer.rect({ name: 'Fundo', x: SW / 2, y: SH / 2, width: SW, height: SH, color: '#F4F5F8' }),
    layer.text('Hoje', { name: 'Título', x: SW / 2, y: 200, size: 96, weight: 800, color: '#14213D', animate: textAnim.rise({ delay: 0.1 }) }),
    ...card(0, 'Reunião', '#3A5FA8'),
    ...card(1, 'Foco', '#FF5A36'),
    ...card(2, 'Treino', '#0A8266'),
  ]);
  const p: Project = project({
    name: 'catalog · zoom-through-screen', aspect: '9:16', background: '#F4E9DC', comps: [ui],
    scenes: [
      scene('Celular', 3.6, [layer.component('phone-hand', { id: 'celular', name: 'Celular na mão', x: 540, y: 960, width: 1080, height: 1920, duration: 3.6, params: { screenComp: 'cp_tela' } })]),
      scene('Tela', 2, []),
    ],
  });
  return { project: p, layer: 'celular' };
}

const zoomThroughScreen = recipe({
  id: 'zoom-through-screen', name: 'Mergulho na tela', category: 'transicao', tags: ['transição', 'celular', 'tela', 'zoom', 'mergulho', 'app', 'mockup', 'duas partes', 'anúncio mobile'], energy: 'intensa',
  description: 'A câmera mergulha na tela do celular (phone-frame ou phone-hand): o aparelho e a mão saem do quadro, o conteúdo da tela fica nítido e a cena seguinte começa com ele enchendo o quadro, sem emenda. Precisa de uma cena seguinte; se posiciona no fim da cena (at é ignorado). A tela animada (screenComp) segue o tempo da camada — o da cena, com a instância no início dela — e continua contando na cena seguinte a partir do corte.',
  target: 'layer',
  accepts: ['component', 'model'],
  params: z.object({
    duration: num(0.7, 0.3, 2, 'duração do mergulho (s; termina no fim da cena)'),
    comp: z.string().optional().describe('composição que enche a próxima cena (padrão: a screenComp da instância)'),
    settle: num(0.04, 0, 0.15, 'quanto a tela ainda cresce no começo da próxima cena (fração; 0 = nada)'),
    handoff: num(0.35, 0.2, 60, 'quanto a tela cheia continua na próxima cena (s), saindo em fade nos últimos 60%; ela fica POR BAIXO das camadas da cena (logo acima do fundo): o que entra ali nesse tempo é desenhado por cima — comece as entradas ao fim dela. ≥ a duração da cena = a cena inteira, sem fade'),
  }),
  apply: () => ({}),
  edit: dive,
  preview: { duration: 5.6, window: [2.4, 4.2], build: previewBuild },
});

export const SCREEN_RECIPES = [zoomThroughScreen];
