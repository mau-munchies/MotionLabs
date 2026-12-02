// Examples for docs/SDK.md: real code — type-checked by tsc and executed by tests/unit/sdk-reference.test.ts.
// Keep each one short (1–4 lines) and focused on the call it documents.
import {
  applyFinish, audioTrack, parseTime, timeline, bar, beat, beatPulse, comp, defineComponent, defineProcedural, ease, envelopeValues, expr, frameSize, fx, kf, layer,
  coversOnTop, defineBrand, icon, isCover, mask, mergeKeys, mesh, encodePng, motion, onBeats, path, project, scene, snapToBeat, style, svg, textAnim, transitions, v, type Asset,
  EditError, closeGap, formatTimelineQuery, timelineQuery, cutOnBeat, deleteLayer, freeId, nextClip, sequence, slipVideo, split, splitInScene, splitLayer, transition, variable, vref,
} from '../src/sdk';

const photo: Asset = { id: 'as_foto', originalName: 'foto.jpg', relativePath: 'assets/foto.jpg', type: 'image', hash: 'h', width: 1600, height: 1200 };
const song: Asset = { id: 'as_trilha', originalName: 'trilha.mp3', relativePath: 'assets/trilha.mp3', type: 'audio', hash: 'h2', duration: 30 };
const clip: Asset = { id: 'as_clipe', originalName: 'clipe.mp4', relativePath: 'assets/clipe.mp4', type: 'video', hash: 'h3', width: 1920, height: 1080, fps: 30, duration: 12, hasAudio: true };
const model: Asset = { id: 'as_joia', originalName: 'joia.glb', relativePath: 'assets/joia.glb', type: 'model', hash: 'h4', triangles: 12_000 };
const grid = { bpm: 124, offset: 0.3, beatsPerBar: 4 };
const W = 1080;
const H = 1920;
/** a scene with two clips back to back (a: 0–3 s, b: 3–6 s), as the editor/MCP see it */
const cuts = () => project({ name: 'edição', aspect: '9:16', assets: [clip], scenes: [scene('Edição', 6, [
  layer.video(clip, { id: 'a', width: W, duration: 3 }), layer.video(clip, { id: 'b', width: W, start: 3, duration: 3, trimIn: 5 }),
])] }).scenes[0];

/** two scenes for timelineQuery: a title that fades in, then a logo */
const cuts2 = () => project({ name: 'consulta', aspect: '9:16', scenes: [
  scene('Abre', 2, [layer.text('Título', { id: 'titulo', x: 540, y: 960, keys: { opacity: [kf(0.2, 0), kf(0.8, 1)] } })]),
  scene('Fim', 3, [layer.text('Logo', { id: 'logo', x: 540, y: 960, start: 1 })]),
] });

export const EXAMPLES: Record<string, () => unknown> = {
  // ---------- project, scenes, keyframes ----------
  'project': () =>
    project({ name: 'Lançamento', aspect: '9:16', background: '#14213D', scenes: [scene('Abertura', 3, [layer.text('Olá', { x: 540, y: 960 })])] }),
  'vref': () => vref('preco'), // "{{var.preco}}"
  'variable': () =>
    project({ name: 'Anúncio', aspect: '9:16', variables: [variable('preco', { type: 'text', value: 'R$ 49,90', label: 'Preço' })],
      scenes: [scene('Oferta', 3, [layer.text(`Só ${vref('preco')}`, { x: 540, y: 960 })])] }),
  'scene': () => scene('Abertura', 3, [layer.rect({ x: 540, y: 960, width: W, height: H, color: '#14213D' }), layer.text('Olá', { x: 540, y: 960 })]),
  'coversOnTop': () => {
    const sc = scene('A', 3, [layer.rect({ x: 540, y: 960, width: W, height: H, color: '#F5F1E8' }), transitions.circle({ color: '#14213D', width: W, height: H })]);
    sc.layers.push(...scene('', 3, [layer.text('pus depois', { x: 540, y: 960 })]).layers); // pushed by hand after the transition
    return coversOnTop(sc); // the circle is on top again
  },
  'isCover': () => {
    const sc = scene('A', 3, [layer.text('Olá', { x: 540, y: 960 }), transitions.circle({ color: '#14213D', width: W, height: H })]);
    return sc.layers.map((l) => isCover(l, sc)); // [false, true]
  },
  'comp': () => {
    const badge = comp('Selo', { width: 400, height: 400, duration: 2 }, [layer.ellipse({ x: 200, y: 200, width: 380, height: 380, color: '#FBC751' })]);
    return layer.comp(badge, { x: 540, y: 400 }); // list it in project({ comps: [badge] })
  },
  'frameSize': () => frameSize('9:16'), // { width: 1080, height: 1920 }
  'defineBrand': () => {
    // a brand kit over a ready-made style (normally loaded from _brands/<id>/brand.json by the CLI/MCP)
    const marca = defineBrand({ id: 'minha-marca', name: 'Minha Marca', base: 'ludico-jovem', palette: { background: '#FFF6E5', ink: '#2B1D0E', signature: '#E4572E' } });
    const s = style(marca);
    return project({ name: 'Marca', aspect: '9:16', brand: marca, scenes: [scene('Abertura', 3, [s.title('Suco de verdade', { x: 540, y: 860 })])] });
  },
  'style': () => {
    const s = style('tech-ousado');
    return project({ name: 'Estilo', aspect: '9:16', style: 'tech-ousado', scenes: [scene('Abertura', 3, [s.label('V2.0 · beta', { x: 540, y: 700 }), s.title('Chegou', { x: 540, y: 860 }), ...s.finish({ width: W, height: H })])] });
  },
  'applyFinish': () => {
    const p = project({ name: 'Reels', aspect: '9:16', style: 'tech-ousado', scenes: [scene('Abertura', 3, []), scene('Oferta', 4, [])] });
    applyFinish(p); // the style's grain on top of every scene (applyFinish(p, [1]) = only the 2nd); then writeProject
    return p;
  },
  'kf': () => layer.text('Oi', { x: 540, y: 960, keys: { opacity: [kf(0, 0, ease.expoOut), kf(0.5, 1)],
    x: [kf(0, 200, ease.out), kf(0.6, 540, ease.linear, { continuous: true }), kf(1.2, 900)] } }), // passes 540 without stopping
  'timeline': () => { const T = timeline({ fps: 30, bpm: 120 }); return layer.text('NA BATIDA', { x: 540, y: 960, start: T.t('b4'), keys: { scale: [T.kf('f0', 0.8, ease.out), T.kf('b1', 1)] } }); },
  'parseTime': () => layer.rect({ x: 540, y: 960, start: parseTime('f45', { fps: 30 }), width: 200, height: 200 }),
  'mergeKeys': () => layer.text('Oi', { x: 540, y: 960, keys: mergeKeys(motion.fadeIn(0.2), motion.slideIn(540, 960, 0, 80, 0.2)) }),

  // ---------- easing ----------
  'ease.linear': () => kf(0, 0, ease.linear),
  'ease.in': () => kf(0, 0, ease.in),
  'ease.out': () => kf(0, 0, ease.out),
  'ease.inOut': () => kf(0, 0, ease.inOut),
  'ease.expoOut': () => ({ x: [kf(0, -300, ease.expoOut), kf(0.6, 540)] }),
  'ease.expoIn': () => ({ y: [kf(2, 960, ease.expoIn), kf(2.4, 2300)] }),
  'ease.backOut': () => ({ scale: [kf(0, 0.6, ease.backOut), kf(0.5, 1)] }),
  'ease.bezier': () => kf(0, 0, ease.bezier(0.2, 0.8, 0.2, 1)),
  'ease.spring': () => ({ scale: [kf(0, 0, ease.spring(180, 14)), kf(0.8, 1)] }),
  'ease.bouncy': () => ({ scale: [kf(0, 0, ease.bouncy), kf(0.7, 1)] }),
  'ease.soft': () => ({ y: [kf(0, 1100, ease.soft), kf(0.8, 960)] }),
  'ease.hold': () => ({ opacity: [kf(0, 1, ease.hold), kf(0.5, 0, ease.hold), kf(1, 1)] }), // blink
  'ease.back': () => ({ scale: [kf(0, 0.5, ease.back(3)), kf(0.5, 1)] }), // ~20 % past, then back
  'ease.elastic': () => ({ rotation: [kf(0, -20, ease.elastic(1.4, 0.25)), kf(0.9, 0)] }),
  'ease.bounce': () => ({ y: [kf(0, 200, ease.bounce(3, 0.45)), kf(0.9, 960)] }), // drops and bounces on the floor

  // ---------- expressions ----------
  'expr.wiggle': () => layer.text('?', { x: 540, y: 960, expressions: { rotation: expr.wiggle(2, 6) } }),
  'expr.oscillate': () => layer.ellipse({ x: 540, y: 960, width: 80, height: 80, expressions: { y: expr.oscillate(0.5, 30) } }),
  'expr.loop': () => layer.rect({ x: 540, y: 960, width: 80, height: 80, keys: motion.spin(1, 90), expressions: { rotation: expr.loop('offset') } }),
  'expr.link': () => layer.text('sombra', { x: 560, y: 980, expressions: { x: expr.link('titulo', 'x', { add: 20, delay: 0.05 }) } }),
  'expr.posterize': () => layer.text('stop', { x: 540, y: 960, keys: motion.float(960, 3), expressions: { y: expr.posterize(8) } }),

  // ---------- motion paths ----------
  'path': () => layer.ellipse({ width: 60, height: 60, motionPath: path([{ time: 0, x: 100, y: 1600 }, { time: 1.5, x: 980, y: 300, inX: -300 }]) }),
  'path.smooth': () => layer.ellipse({ width: 60, height: 60, motionPath: path.smooth([{ time: 0, x: 100, y: 1600 }, { time: 1, x: 540, y: 700 }, { time: 2, x: 980, y: 1200 }], { autoOrient: true }) }),

  // ---------- layers ----------
  'layer.text': () => layer.text('VERÃO\n2026', { x: 540, y: 900, size: 160, weight: 800, color: '#FFF4E0', lineHeight: 0.95, animate: textAnim.rise() }),
  'layer.rect': () => layer.rect({ x: 540, y: 1500, width: 600, height: 140, radius: 70, color: '#FF7A45', stroke: '#fff', strokeWidth: 4 }),
  'layer.ellipse': () => layer.ellipse({ x: 540, y: 960, width: 300, height: 300, color: '#7BDCB5', keys: motion.popIn(0.2) }),
  'layer.image': () => layer.image(photo, { x: 540, y: 960, cover: { width: W, height: H }, keys: motion.kenBurns(540, 960, 4) }),
  'layer.cursor': () => layer.cursor({ points: [{ time: 0, x: 900, y: 1500 }, { time: 0.8, x: 540, y: 1000 }], clicks: [1], size: 70 }),
  'layer.vector': () => layer.vector([v.ring(110, { width: 16, color: '#FBC751', draw: { at: 0.2 } })], { x: 540, y: 600 }),
  'layer.html': () => layer.html('<strong>{{progress:0}}%</strong>', {
    width: 360, height: 160, x: 540, y: 960,
    css: '.ml-html{background:#14213D;color:white;font:700 64px Inter;padding:32px}',
    vars: { progress: 0 }, keys: { 'props.vars.progress': [kf(0, 0), kf(2, 100)] },
  }),
  'layer.null': () => {
    const ctrl = layer.null({ id: 'grupo', x: 540, y: 960, keys: motion.float(960, 4) });
    return [ctrl, layer.text('A', { x: -100, y: 0, parent: ctrl }), layer.text('B', { x: 100, y: 0, parent: ctrl })];
  },
  'layer.camera': () => [
    // the 3D camera orbits and moves toward its target; the HUD stays fixed, the background moves less
    layer.camera({ mode: '3d', fov: 40, keys: { orbitY: [kf(0, -15, ease.inOut), kf(3, 15)], dolly: [kf(0, 0), kf(3, 180)] }, motionBlur: true }),
    layer.rect({ x: 540, y: 960, width: 1400, height: 2400, color: '#14213D', parallax: 0.4 }),
    layer.text('PERTO', { x: 540, y: 960, size: 160, weight: 900 }),
    layer.text('ao vivo', { x: 540, y: 1780, size: 40, parallax: 0 }),
  ],
  'layer.model': () => layer.model(model, { x: 540, y: 900, size: 800, rim: 0.4, keys: { rotationY: [kf(0, -30), kf(4, 150)], 'props.lights.key.intensity': [kf(0, 0.4), kf(1, 1.2)] } }),
  // ---------- 3D models in code (mesh) ----------
  'mesh.box': () => mesh.part(mesh.box(1, 1, 1), { color: '#B07A46', roughness: 0.8 }),
  'mesh.sphere': () => mesh.part(mesh.sphere(0.5, 48, 24), { color: '#3A5FA8', roughness: 0.2 }),
  'mesh.cylinder': () => mesh.part(mesh.cylinder(0.3, 0.3, 1, 64), { color: '#E8B04A', metallic: 1 }),
  'mesh.torus': () => mesh.part(mesh.torus(0.5, 0.15), { color: '#C28A0A', metallic: 1, roughness: 0.35 }),
  'mesh.torusKnot': () => mesh.torusKnot(0.5, 0.15, 2, 3, 1000, 25), // 50k triangles
  'mesh.lathe': () => mesh.lathe([[0, -1], [0.6, -1], [0.62, 0.3], [0.2, 0.6], [0.17, 0.75], [0, 0.75]], 96), // a bottle
  'mesh.transform': () => mesh.transform(mesh.cylinder(0.24, 0.24, 0.4), { translate: [0, 0.95, 0], rotate: [0, 0, 0], scale: 1 }),
  'mesh.merge': () => mesh.merge(mesh.box(1, 0.1, 1), mesh.transform(mesh.sphere(0.3), { translate: [0, 0.35, 0] })),
  // ---------- icons (vector, drawn in code — never emoji) ----------
  'icon.names': () => icon.names.length,
  'icon.layer': () => icon.layer('arrow-right', { x: 540, y: 1400, size: 72, color: '#14161C' }),
  'icon.items': () => layer.vector([v.circle(60), v.fill('#3A5FA8'), ...icon.items('check', { size: 64, color: '#ffffff' })], { x: 540, y: 960 }),
  'icon.svg': () => icon.svg('bell', { size: 32, color: '#ffffff' }),
  'icon.bolt': () => icon.bolt({ x: 540, y: 960, size: 96, color: '#FBC751', style: 'solid' }),
  'icon.check': () => icon.check({ x: 540, y: 960, size: 96, color: '#FBC751' }),
  'icon.x': () => icon.x({ x: 540, y: 960, size: 96, color: '#FBC751' }),
  'icon.plus': () => icon.plus({ x: 540, y: 960, size: 96, color: '#FBC751' }),
  'icon.minus': () => icon.minus({ x: 540, y: 960, size: 96, color: '#FBC751' }),
  'icon.star': () => icon.star({ x: 540, y: 960, size: 96, color: '#FBC751', style: 'solid' }),
  'icon.heart': () => icon.heart({ x: 540, y: 960, size: 96, color: '#FBC751', style: 'solid' }),
  'icon.arrowRight': () => icon.arrowRight({ x: 540, y: 960, size: 96, color: '#FBC751' }),
  'icon.arrowLeft': () => icon.arrowLeft({ x: 540, y: 960, size: 96, color: '#FBC751' }),
  'icon.arrowUp': () => icon.arrowUp({ x: 540, y: 960, size: 96, color: '#FBC751' }),
  'icon.arrowDown': () => icon.arrowDown({ x: 540, y: 960, size: 96, color: '#FBC751' }),
  'icon.chevronRight': () => icon.chevronRight({ x: 540, y: 960, size: 96, color: '#FBC751' }),
  'icon.play': () => icon.play({ x: 540, y: 960, size: 96, color: '#FBC751', style: 'solid' }),
  'icon.pause': () => icon.pause({ x: 540, y: 960, size: 96, color: '#FBC751' }),
  'icon.bell': () => icon.bell({ x: 540, y: 960, size: 96, color: '#FBC751', style: 'solid' }),
  'icon.lock': () => icon.lock({ x: 540, y: 960, size: 96, color: '#FBC751' }),
  'icon.clock': () => icon.clock({ x: 540, y: 960, size: 96, color: '#FBC751' }),
  'icon.chartUp': () => icon.chartUp({ x: 540, y: 960, size: 96, color: '#FBC751' }),
  'icon.sparkle': () => icon.sparkle({ x: 540, y: 960, size: 96, color: '#FBC751', style: 'solid' }),
  'icon.wifi': () => icon.wifi({ x: 540, y: 960, size: 96, color: '#FBC751' }),
  'icon.battery': () => icon.battery({ x: 540, y: 960, size: 96, color: '#FBC751' }),
  'icon.signal': () => icon.signal({ x: 540, y: 960, size: 96, color: '#FBC751' }),
  'icon.search': () => icon.search({ x: 540, y: 960, size: 96, color: '#FBC751' }),
  'icon.user': () => icon.user({ x: 540, y: 960, size: 96, color: '#FBC751', style: 'solid' }),
  'icon.home': () => icon.home({ x: 540, y: 960, size: 96, color: '#FBC751' }),
  'icon.mail': () => icon.mail({ x: 540, y: 960, size: 96, color: '#FBC751' }),
  'icon.calendar': () => icon.calendar({ x: 540, y: 960, size: 96, color: '#FBC751' }),
  'icon.cart': () => icon.cart({ x: 540, y: 960, size: 96, color: '#FBC751' }),
  'icon.download': () => icon.download({ x: 540, y: 960, size: 96, color: '#FBC751' }),
  'mesh.texture': () => mesh.texture(256, 256, (u, v) => ((Math.floor(u * 8) + Math.floor(v * 8)) % 2 ? [240, 240, 240] : [30, 30, 30])),
  'mesh.part': () => mesh.part(mesh.box(), { color: '#ffffff', texture: mesh.texture(64, 64, (u) => [u * 255, 120, 60]) }),
  'mesh.toGlb': () => mesh.toGlb([mesh.part(mesh.sphere(), { color: '#3A5FA8' })]), // Uint8Array — fs.writeFileSync('bola.glb', …)
  'mesh.triangles': () => mesh.triangles(mesh.torusKnot()),
  'encodePng': () => encodePng(2, 1, [255, 0, 0, 255, 0, 0, 255, 255]), // a red and a blue pixel
  'layer.video': () => layer.video(clip, { x: 540, y: 960, cover: { width: W, height: H }, trimIn: 2, rate: 1, volume: 0.6 }),
  'layer.comp': () => layer.comp('cp_selo', { x: 540, y: 400, width: 400, height: 400, speed: 0.5, loop: true }),
  'layer.procedural': () => layer.procedural('particles.confetti', { x: 540, y: 960, width: W, height: H, params: { mode: 'cannons' } }),
  'layer.component': () => layer.component('lower-third', { x: 540, y: 1500, params: { name: 'Ana Souza', role: 'Designer' } }),

  // ---------- text animation ----------
  'textAnim.rise': () => layer.text('Novidade', { x: 540, y: 960, animate: textAnim.rise({ delay: 0.2, out: textAnim.exitUp() }) }),
  'textAnim.words': () => layer.text('Três palavras certas', { x: 540, y: 960, animate: textAnim.words({ stagger: 0.12 }) }),
  'textAnim.pop': () => layer.text('UAU', { x: 540, y: 960, size: 200, animate: textAnim.pop() }),
  'textAnim.drop': () => layer.text('CAIU', { x: 540, y: 960, animate: textAnim.drop() }),
  'textAnim.center': () => layer.text('foco', { x: 540, y: 960, animate: textAnim.center() }),
  'textAnim.typewriter': () =>
    layer.text('npm install motionlabs', { x: 120, y: 960, size: 56, font: 'JetBrains Mono', anchor: 'left', animate: textAnim.typewriter({ cps: 14, delay: 0.3, caret: { color: '#FBC751' } }) }),
  'textAnim.scramble': () => layer.text('DECODING', { x: 540, y: 960, size: 120, animate: textAnim.scramble({ duration: 0.7, stagger: 0.05, color: '#FBC751' }) }),
  'textAnim.swap': () => layer.text('antes', { x: 540, y: 960, size: 140, animate: textAnim.swap('depois', 1.5) }),
  'textAnim.selector': () =>
    layer.text('destaque varrendo', { x: 540, y: 960, size: 90, weight: 800,
      animate: textAnim.rise({ selector: textAnim.selector({ end: 25, shape: 'smooth', color: '#FBC751', scale: 1.15 }) }),
      keys: { 'props.animator.selector.offset': [kf(0.8, -30, ease.inOut), kf(2.8, 100)] } }),
  'textAnim.highlight': () =>
    layer.text('karaokê', { x: 540, y: 960, size: 120, weight: 900, color: '#ffffff55',
      animate: textAnim.highlight({ start: 0, end: 0, color: '#ffffff', opacity: 1 }),
      keys: { 'props.animator.selector.end': [kf(0, 0, ease.linear), kf(2, 100)] } }),
  'textAnim.exitUp': () => textAnim.rise({ out: textAnim.exitUp({ delay: 2 }) }),
  'textAnim.exitFade': () => textAnim.words({ out: textAnim.exitFade() }),

  // ---------- motion recipes (keyframe maps) ----------
  'motion.fadeIn': () => layer.text('Oi', { x: 540, y: 960, keys: motion.fadeIn(0.3, 0.5) }),
  'motion.fadeOut': () => layer.text('Tchau', { x: 540, y: 960, keys: motion.fadeOut(2.5) }),
  'motion.slideIn': () => layer.text('Entra', { x: 540, y: 960, keys: motion.slideIn(540, 960, 0, 120, 0.1) }),
  'motion.popIn': () => layer.ellipse({ x: 540, y: 960, width: 200, height: 200, keys: motion.popIn(0.2, 0.6, -40) }),
  'motion.growX': () => layer.rect({ x: 240, y: 1200, width: 600, height: 20, anchorX: 0, keys: motion.growX(0.4) }),
  'motion.kenBurns': () => layer.image(photo, { x: 540, y: 960, cover: { width: W, height: H }, keys: motion.kenBurns(540, 960, 5, 1.15) }),
  'motion.float': () => layer.text('☁', { x: 540, y: 600, size: 120, keys: motion.float(600, 4) }),
  'motion.spin': () => layer.vector([v.star(8, 80, 40), v.fill('#FBC751')], { x: 540, y: 960, keys: motion.spin(4, 180) }),
  'motion.squash': () => layer.ellipse({ x: 540, y: 1500, width: 120, height: 120, anchorY: 1, keys: mergeKeys({ y: [kf(0, 600, ease.expoIn), kf(0.5, 1500)] }, motion.squash(0.5)) }),
  'motion.scrollX': () => layer.image(photo, { x: 540, y: 1800, width: 2160, keys: motion.scrollX(540, 4, -540) }),

  // ---------- transitions ----------
  'transitions.circle': () => scene('A', 3, [layer.text('cena A', { x: 540, y: 960 }), transitions.circle({ color: '#14213D', width: W, height: H })]),
  'transitions.circleOpen': () => scene('B', 3, [layer.rect({ x: 540, y: 960, width: W, height: H, color: '#F5F1E8' }), transitions.circleOpen({ color: '#14213D', width: W, height: H, cx: 860, cy: 400 })]), // A ended with transitions.circle({ color: '#14213D', width: W, height: H, … })
  'transitions.bar': () => transitions.bar({ color: '#FFF4E0', width: W, height: H, from: 'left' }),
  'transitions.stripes': () => transitions.stripes({ colors: ['#FBC751', '#FF7A45', '#14213D'], width: W, height: H }),
  'transitions.panel': () => transitions.panel(photo, { width: W, height: H }), // usually an asset made from svg.wavePanel

  // ---------- generated SVGs ----------
  'svg.waveStrip': () => svg.waveStrip('#7BDCB5', { amplitude: 40 }), // importSvgString(dir, 'onda', svgText) in motionlabs/node
  'svg.wavePanel': () => svg.wavePanel('#14213D'),
  'svg.starburst': () => svg.starburst('#FF7A45', { points: 18 }),

  // ---------- vector (v.*) ----------
  'v.shape': () => v.morph([{ time: 0, shape: v.shape.circle(80) }, { time: 1, shape: v.shape.rect(160, 160, 20) }]),
  'v.rect': () => layer.vector([v.rect(300, 120, { roundness: 24 }), v.fill('#FF7A45')], { x: 540, y: 960 }),
  'v.ellipse': () => layer.vector([v.ellipse(300, 160), v.fill('#7BDCB5')], { x: 540, y: 960 }),
  'v.circle': () => layer.vector([v.circle(90, { x: -100 }), v.circle(90, { x: 100 }), v.fill('#FBC751')], { x: 540, y: 960 }),
  'v.polystar': () => layer.vector([v.polystar({ points: 6, outerRadius: 120, innerRadius: 70, outerRoundness: 30 }), v.fill('#3A5FA8')], { x: 540, y: 960 }),
  'v.star': () => layer.vector([v.star(5, 120, 50), v.fill('#FBC751')], { x: 540, y: 960 }),
  'v.polygon': () => layer.vector([v.polygon(6, 120, { roundness: 20 }), v.stroke('#fff', 8)], { x: 540, y: 960 }),
  'v.path': () => layer.vector([v.path([[-200, 0], [-60, -80], [60, 80], [200, 0]], { smooth: 1 }), v.stroke('#7BDCB5', 10)], { x: 540, y: 960 }),
  'v.morph': () => layer.vector([v.morph([{ time: 0, shape: v.shape.circle(90) }, { time: 1, shape: v.shape.star(5, 120, 50), easing: ease.backOut }]), v.fill('#FF7A45')], { x: 540, y: 960 }),
  'v.group': () => layer.vector([v.group('selo', [v.star(8, 100, 70), v.fill('#FBC751')], { rotation: 15, scale: 0.8 })], { x: 540, y: 960, keys: { 'props.items.selo.rotation': [kf(0, 0), kf(4, 90)] } }),
  'v.fill': () => layer.vector([v.circle(120), v.fill(v.radialGradient(['#ffffff', '#FBC751', '#FF7A45']))], { x: 540, y: 960 }),
  'v.stroke': () => layer.vector([v.circle(120), v.stroke('#ffffff', 6, { dash: [20, 12], cap: 'round' })], { x: 540, y: 960 }),
  'v.linearGradient': () => v.fill(v.linearGradient(['#FBC751', '#FF7A45'], { x1: -150, y1: 0, x2: 150, y2: 0 })),
  'v.radialGradient': () => v.fill(v.radialGradient([[0, '#ffffff'], [1, '#3A5FA8']], { cx: -30, cy: -30, r: 160 })),
  'v.trim': () => layer.vector([v.circle(120), v.trim({ name: 'anel', end: 0 }), v.stroke('#FBC751', 14)], { x: 540, y: 960, keys: { 'props.items.anel.end': [kf(0.2, 0, ease.expoOut), kf(1.2, 100)] } }),
  'v.repeater': () => layer.vector([v.rect(80, 24, { x: 100, roundness: 12 }), v.fill('#7BDCB5'), v.repeater(12, { rotation: 30, endOpacity: 0.2 })], { x: 540, y: 960 }),
  'v.roundCorners': () => layer.vector([v.polygon(3, 160), v.roundCorners(24), v.fill('#FF7A45')], { x: 540, y: 960 }),
  'v.puckerBloat': () => layer.vector([v.polygon(5, 140), v.puckerBloat(40), v.fill('#3A5FA8')], { x: 540, y: 960 }),
  'v.twist': () => layer.vector([v.star(6, 160, 60), v.twist(120), v.fill('#FBC751')], { x: 540, y: 960 }),
  'v.zigZag': () => layer.vector([v.circle(140), v.zigZag(10, 6, { smooth: true }), v.stroke('#7BDCB5', 5)], { x: 540, y: 960 }),
  'v.wiggle': () => layer.vector([v.circle(150), v.wiggle(14, { speed: 2, seed: 3 }), v.fill('#FF7A45')], { x: 540, y: 960 }),
  'v.animate': () => layer.vector([v.circle(80), v.animate(v.fill('#ffffff', { name: 'cor' }), { color: [kf(0, '#ffffff'), kf(1, '#FBC751')] })], { x: 540, y: 960 }),
  'v.lineDraw': () => layer.vector([v.lineDraw([[-300, 100], [-100, -100], [100, 100], [300, -100]], { color: '#FBC751', width: 12, at: 0.2, duration: 1.2 })], { x: 540, y: 960 }),
  'v.ring': () => layer.vector([v.ring(120, { width: 18, color: '#7BDCB5', progress: 75, draw: { at: 0.3, duration: 1 } })], { x: 540, y: 960 }),
  'v.check': () => layer.vector([v.ring(110, { draw: true }), v.check(120, { color: '#FF7A45', draw: { at: 0.7 } })], { x: 540, y: 960 }),
  'v.arrow': () => layer.vector([v.arrow([-200, 120], [200, -80], { bend: 0.3, width: 10, color: '#3A5FA8', draw: true })], { x: 540, y: 960 }),
  'v.burst': () => layer.vector([v.burst({ rays: 12, radius: 60, length: 70, color: '#FBC751', draw: { at: beat(4, grid) } })], { x: 540, y: 960 }),
  'v.keysOf': () => v.keysOf([v.ring(80, { name: 'anel', draw: true })]), // the keyframes layer.vector would add

  // ---------- effects & masks ----------
  'fx.blur': () => layer.text('foco', { x: 540, y: 960, effects: [fx.blur(20, { name: 'desfoque' })], keys: { 'effects.desfoque.radius': [kf(0, 20), kf(0.6, 0)] } }),
  'fx.dropShadow': () => layer.rect({ x: 540, y: 960, width: 500, height: 300, radius: 30, effects: [fx.dropShadow({ distance: 24, softness: 40, opacity: 0.4 })] }),
  'fx.glow': () => layer.text('NEON', { x: 540, y: 960, color: '#7BDCB5', effects: [fx.glow({ radius: 30, intensity: 1.2 })] }),
  'fx.bloom': () => layer.ellipse({ x: 540, y: 960, width: 300, height: 300, color: '#FF6A10', effects: [fx.bloom({ threshold: 0.2, intensity: 2, radius: 160, scales: 5 })] }),
  'fx.edgeGlow': () => layer.rect({ x: 540, y: 960, width: 700, height: 300, radius: 60, color: '#11131A', effects: [fx.edgeGlow({ color: '#3EC5FF', color2: '#8E6CFF', width: 30 })] }),
  'fx.sheen': () => layer.text('Chegou', { x: 540, y: 960, size: 160, color: '#8FA2FF', effects: [fx.sheen({ at: 0.8, duration: 0.9, width: 160 })] }),
  'fx.colorAdjust': () => layer.image(photo, { x: 540, y: 960, width: 900, effects: [fx.colorAdjust({ saturation: 0, contrast: 1.2 })] }),
  'fx.tint': () => layer.image(photo, { x: 540, y: 960, width: 900, effects: [fx.tint('#3A5FA8', 0.6)] }),
  'fx.echo': () => layer.ellipse({ x: 540, y: 960, width: 120, height: 120, keys: motion.slideIn(540, 960, -400, 0), effects: [fx.echo({ count: 5 })] }),
  'fx.glitch': () => layer.text('ERRO 404', { x: 540, y: 960, size: 200, font: 'Anton', effects: [fx.glitch({ times: [0.5, 1.4], duration: 0.24 })] }),
  'fx.lut': () => layer.image(photo, { x: 540, y: 960, width: 900, effects: [fx.lut('as_lut_quente', 0.8)] }),
  'mask.rect': () => layer.image(photo, { x: 540, y: 960, width: 900, masks: [mask.rect({ name: 'janela', width: 0, height: 600, roundness: 30 })], keys: { 'masks.janela.width': [kf(0, 0, ease.expoOut), kf(0.8, 900)] } }),
  'mask.ellipse': () => layer.image(photo, { x: 540, y: 960, width: 900, masks: [mask.ellipse({ width: 600, height: 600, feather: 20 })] }),
  'mask.path': () => mask.path({ vertices: [[0, -200], [200, 200], [-200, 200]], inTangents: [[0, 0], [0, 0], [0, 0]], outTangents: [[0, 0], [0, 0], [0, 0]], closed: true }),
  'mask.morph': () => mask.morph([{ time: 0, path: v.shape.circle(20) }, { time: 1, path: v.shape.rect(900, 1600, 40) }], { name: 'revela', morph: 'auto' }),

  // ---------- procedurals & components ----------
  'defineProcedural': () =>
    defineProcedural('meu.pulso', {
      params: { color: { type: 'color', default: '#FBC751' } },
      code: (ctx, a) => { ctx.fillStyle = a.params.color; ctx.beginPath(); ctx.arc(a.w / 2, a.h / 2, 40 + 30 * a.wave('sine', a.t), 0, a.TAU); ctx.fill(); },
    }), // then project({ procedurals: [def] }) and layer.procedural(def, { width, height })
  'defineComponent': () =>
    defineComponent('meu.selo', {
      width: 400, height: 140, duration: 2, protectIn: 0.5, protectOut: 0.4,
      params: { text: { type: 'string', default: 'NOVO' } },
      layers: [layer.rect({ x: 200, y: 70, width: 380, height: 120, radius: 60, color: '#FBC751' }), layer.text('{{params.text}}', { x: 200, y: 70, size: 64, color: '#14213D' })],
    }), // then project({ components: [def] }) and layer.component(def, { params: { text: 'OFERTA' } })

  // ---------- audio & beat ----------
  'audioTrack': () => project({ name: 'com trilha', assets: [song], audio: [audioTrack(song, { fadeIn: 0.5, fadeOut: 1, volume: 0.8 })], scenes: [scene('A', 3, [layer.text('♪')])] }),
  'beat': () => layer.text('DROP', { x: 540, y: 960, start: beat(16, grid) }), // starts exactly on the 16th beat
  'bar': () => scene('Refrão', bar(4, grid) - bar(0, grid), [layer.text('4 compassos')]),
  'snapToBeat': () => snapToBeat(2.07, grid), // nearest beat → 2.235

  // ---------- editing (NLE): the same operations as the editor and MCP timeline_edit ----------
  'sequence': () => scene('Edição', 7, sequence([layer.video(clip, { width: W, duration: 4 }), layer.video(clip, { width: W, trimIn: 6, duration: 3.5 })], { transition: 'crossfade', duration: 0.5 })),
  'split': () => split(layer.video(clip, { width: W, duration: 6 }), 2.5), // [0–2.5 s, 2.5–6 s] — the 2nd starts 2.5 s later in the clip
  'splitLayer': () => splitLayer(cuts().layers[0], 1.2).second, // layer seconds; keyframes, motion path and morphs are cut exactly
  'splitInScene': () => splitInScene(cuts(), 'a', 1.2), // scene seconds; the 2nd part goes right above the 1st, with a free id
  'deleteLayer': () => deleteLayer(cuts(), 'a', { ripple: true }), // b moves to 0 s and the scene gets 3 s shorter
  'timelineQuery': () => timelineQuery(cuts2(), { from: 0.5, to: 1.5 }), // layers on screen, film time and scene-local time apart
  'formatTimelineQuery': () => formatTimelineQuery(timelineQuery(cuts2(), { at: 1 }), { at: 1 }), // one line per layer, or "nada na tela nesse trecho"
  'closeGap': () => { const s = cuts(); s.layers[1].start = 4; return closeGap(s, 3.5); }, // gap 3–4 s closed
  'slipVideo': () => slipVideo(cuts().layers[1], -2, clip.duration), // same bar, trimIn 5 → 3
  'transition': () => transition(cuts(), 'a', 'b', { kind: 'dip', duration: 0.6, width: W, height: H }),
  'cutOnBeat': () => cutOnBeat(cuts(), 'a', 'b', (t) => snapToBeat(t, grid)), // the cut moves to the nearest beat (roll edit)
  'nextClip': () => nextClip(cuts(), cuts().layers[0]).id, // 'b'
  'freeId': () => freeId('ly_a', ['ly_a', 'ly_a_2']), // 'ly_a_3'
  'EditError': () => { try { splitLayer(cuts().layers[0], 9); } catch (e) { return e instanceof EditError; } },
  'onBeats': () => onBeats(grid, { to: 4, every: 2, nudge: -1 / 30 }).map((t) => layer.vector([v.burst({ draw: true })], { x: 540, y: 960, start: t, duration: 0.8 })),
  'beatPulse': () => layer.text('BOOM', { x: 540, y: 960, keys: beatPulse(grid, { to: 8, peak: 1.15 }) }),
  'envelopeValues': () =>
    layer.procedural('audio.waveform', { x: 540, y: 1500, width: 900, height: 200, params: { values: envelopeValues({ envelope: { rate: 60, values: [0, 0.5, 1, 0.4] } }, { duration: 3 }) } }),
};
