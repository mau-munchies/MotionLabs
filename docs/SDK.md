# Referência da SDK (motionlabs/sdk · motionlabs/node)

> Gerado a partir do código por `node bin/motionlabs.mjs run scripts/sdk-reference.ts` — não edite à mão.
> Os exemplos vêm de `scripts/sdk-examples.ts` e são executados pelos testes (os de Node, de `scripts/sdk-node-examples.ts`, são checados pelo tsc).

```ts
import { project, scene, layer, v, kf, ease, motion, textAnim, fx, mask, beat, audioTrack } from 'motionlabs/sdk';
// em Node (arquivos, render): import { createProject, writeProject, renderVideo, ... } from 'motionlabs/node';
```

**Convenções:** pixels para posição/tamanho, segundos para tempo, graus para rotação. As opções usam nomes curtos
(`size`, `weight`, `color`, `radius`, `keys`) — diferentes dos campos do project.json (`fontSize`, `fontWeight`, `cornerRadius`,
`keyframes`). **Opção desconhecida gera erro** com sugestão (ex.: `"fontSize" → você quis dizer "size"?`).
Keyframes ficam na camada e o tempo é relativo ao início dela; a cena define o início das camadas.

## Índice
- **Projeto, cenas e camadas**: [`kf`](#kf) · [`parseTime`](#parsetime) · [`timeline`](#timeline) · [`mergeKeys`](#mergekeys) · [`scene`](#scene) · [`isCover`](#iscover) · [`coversOnTop`](#coversontop) · [`comp`](#comp) · [`variable`](#variable) · [`vref`](#vref) · [`frameSize`](#framesize) · [`project`](#project) · [`ease`](#ease) · [`expr`](#expr) · [`path`](#path) · [`layer`](#layer) · [`textAnim`](#textanim) · [`motion`](#motion) · [`transitions`](#transitions) · [`svg`](#svg)
- **Formas vetoriais (`v.*`)**: [`finalizeVector`](#finalizevector) · [`v`](#v)
- **Efeitos e máscaras (`fx.*`, `mask.*`)**: [`finalizeNamed`](#finalizenamed) · [`fx`](#fx) · [`mask`](#mask)
- **Procedurais**: [`defineProcedural`](#defineprocedural)
- **Componentes**: [`defineComponent`](#definecomponent)
- **Áudio e batida**: [`beat`](#beat) · [`bar`](#bar) · [`snapToBeat`](#snaptobeat) · [`onBeats`](#onbeats) · [`beatPulse`](#beatpulse) · [`audioTrack`](#audiotrack) · [`envelopeValues`](#envelopevalues)
- **Edição (cortes, sequências, transições)**: [`splitLayer`](#splitlayer) · [`freeId`](#freeid) · [`splitInScene`](#splitinscene) · [`deleteLayer`](#deletelayer) · [`closeGap`](#closegap) · [`slipVideo`](#slipvideo) · [`transition`](#transition) · [`cutOnBeat`](#cutonbeat) · [`split`](#split) · [`sequence`](#sequence) · [`nextClip`](#nextclip) · [`EditError`](#editerror)
- **Consulta da timeline (o que está na tela)**: [`timelineQuery`](#timelinequery) · [`formatTimelineQuery`](#formattimelinequery)
- **style**: [`style`](#style) · [`applyFinish`](#applyfinish)
- **mesh**: [`encodePng`](#encodepng) · [`mesh`](#mesh)
- **brand**: [`defineBrand`](#definebrand)
- **icons**: [`icon`](#icon)
- **Node (`motionlabs/node`): arquivos, assets, render, Lottie e catálogo**: [`createProject`](#createproject) · [`importAssets`](#importassets) · [`importSvgString`](#importsvgstring) · [`importGlb`](#importglb) · [`readProject`](#readproject) · [`writeProject`](#writeproject) · [`validateProject`](#validateproject) · [`resolveProjectDir`](#resolveprojectdir) · [`renderStills`](#renderstills) · [`writeStills`](#writestills) · [`renderVideo`](#rendervideo) · [`stopEngine`](#stopengine) · [`renderStatus`](#renderstatus) · [`renderFingerprint`](#renderfingerprint) · [`vectorLayerFromSvg`](#vectorlayerfromsvg) · [`svgToVectorItems`](#svgtovectoritems) · [`lottieToScene`](#lottietoscene) · [`lottieToLayers`](#lottietolayers) · [`exportLottie`](#exportlottie) · [`projectToLottie`](#projecttolottie) · [`analyzeAsset`](#analyzeasset) · [`readAnalysis`](#readanalysis) · [`synthBeat`](#synthbeat) · [`encodeWav`](#encodewav) · [`musicAsset`](#musicasset) · [`sfxAsset`](#sfxasset) · [`beatCuts`](#beatcuts) · [`sfxForTransitions`](#sfxfortransitions) · [`applyRecipe`](#applyrecipe) · [`searchCatalog`](#searchcatalog) · [`getRecipe`](#getrecipe) · [`reframeDir`](#reframedir) · [`reframeProject`](#reframeproject) · [`checkVideo`](#checkvideo) · [`measureLayer`](#measurelayer) · [`checkMotionSpec`](#checkmotionspec) · [`lintWithMemory`](#lintwithmemory) · [`createBrand`](#createbrand) · [`applyBrand`](#applybrand) · [`listBrands`](#listbrands) · [`readBrand`](#readbrand) · [`updateBrand`](#updatebrand)
- **Opções**: [`LayerOptions`](#layeroptions) · [`TextOptions`](#textoptions) · [`ShapeOptions`](#shapeoptions) · [`ImageOptions`](#imageoptions) · [`CursorOptions`](#cursoroptions) · [`CameraOptions`](#cameraoptions) · [`NullOptions`](#nulloptions) · [`HtmlOptions`](#htmloptions) · [`ModelOptions`](#modeloptions) · [`VideoOptions`](#videooptions) · [`CompLayerOptions`](#complayeroptions) · [`ProjectOptions`](#projectoptions) · [`DrawOptions`](#drawoptions) · [`GroupTransform`](#grouptransform) · [`ProceduralLayerOptions`](#procedurallayeroptions) · [`ProceduralDefinition`](#proceduraldefinition) · [`ComponentLayerOptions`](#componentlayeroptions) · [`ComponentDefinition`](#componentdefinition) · [`OnBeatsOptions`](#onbeatsoptions) · [`BeatPulseOptions`](#beatpulseoptions) · [`AudioTrackOptions`](#audiotrackoptions) · [`SplitOptions`](#splitoptions) · [`TransitionOptions`](#transitionoptions) · [`SequenceOptions`](#sequenceoptions) · [`StyleTextOptions`](#styletextoptions) · [`IconOptions`](#iconoptions) · [`CreateOptions`](#createoptions) · [`ImportOptions`](#importoptions) · [`SvgImportOptions`](#svgimportoptions) · [`LottieImportOptions`](#lottieimportoptions) · [`LottieExportOptions`](#lottieexportoptions) · [`BeatSynthOptions`](#beatsynthoptions) · [`AnalyzeOptions`](#analyzeoptions) · [`SfxAssetOptions`](#sfxassetoptions) · [`ApplyOptions`](#applyoptions) · [`ReframeDirOptions`](#reframediroptions) · [`ReframeOptions`](#reframeoptions)

## Projeto, cenas e camadas

### kf
A keyframe. `{ continuous: true }` makes the curve pass through it without stopping (the speed arriving = the speed leaving, AE "continuous"), e.g. a path x: [kf(0, 0, ease.out), kf(0.5, 300, ease.linear, { continuous: true }), kf(1, 900)].
```ts
kf(time: number, value: number | string, easing: Easing = ease.linear, o: { continuous?: boolean } = {}): Keyframe
```
```ts
layer.text('Oi', { x: 540, y: 960, keys: { opacity: [kf(0, 0, ease.expoOut), kf(0.5, 1)],
    x: [kf(0, 200, ease.out), kf(0.6, 540, ease.linear, { continuous: true }), kf(1.2, 900)] } }) // passes 540 without stopping
```

### parseTime
Time in seconds from a flexible spec: 2.4 / "2.4s" / "f72" (frames) / "b12" (beats) / "bar3", and sums like "b12+f3". Needs { fps } — and { bpm, offset, beatsPerBar } for beats/bars (settings.beat). See timeline().
```ts
parseTime(spec: TimeSpec, base: TimeBase): number
```
```ts
layer.rect({ x: 540, y: 960, start: parseTime('f45', { fps: 30 }), width: 200, height: 200 })
```

### timeline
Flexible time notation: think in frames or beats. `const T = timeline({ fps: 30, bpm: 120 })`, then `T.t('f72')` → 2.4 s, `T.t('b12')` → beat 12, `T.t('bar2+f3')`, and `T.kf('b4', 1, ease.out)` — a keyframe at beat 4. Use the same fps/beat you pass to project() (beat offset / beatsPerBar as in settings.beat).
```ts
timeline(base: TimeBase): { t: (spec: TimeSpec) => number; kf: (spec: TimeSpec, value: number | string, easing?: Easing) => Keyframe }
```
```ts
const T = timeline({ fps: 30, bpm: 120 }); return layer.text('NA BATIDA', { x: 540, y: 960, start: T.t('b4'), keys: { scale: [T.kf('f0', 0.8, ease.out), T.kf('b1', 1)] } });
```

### mergeKeys
Merges keyframe maps (later maps win on equal property + time).
```ts
mergeKeys(...maps: (KeyMap | undefined | null | false)[]): KeyMap
```
```ts
layer.text('Oi', { x: 540, y: 960, keys: mergeKeys(motion.fadeIn(0.2), motion.slideIn(540, 960, 0, 80, 0.2)) })
```

### scene
A scene; layers are listed back-to-front (the last one is drawn on top).
```ts
scene(name: string, duration: number, layers: LayerArg[]): Scene
scene(o: { name: string; duration: number; layers: LayerArg[] }): Scene
```
```ts
scene('Abertura', 3, [layer.rect({ x: 540, y: 960, width: W, height: H, color: '#14213D' }), layer.text('Olá', { x: 540, y: 960 })])
```

### isCover
A transition cover in a scene: a `transitions.*` layer ("Transição · …"), or what the transition recipes draw — a short (≤ 1 s) animated shape, vector, image or procedural that ends with the scene (it closes it) or starts with it (the second half, opening the next one).
```ts
isCover(l: Layer, sc: Pick<Scene, 'duration'>): boolean
```
```ts
const sc = scene('A', 3, [layer.text('Olá', { x: 540, y: 960 }), transitions.circle({ color: '#14213D', width: W, height: H })]);
sc.layers.map((l) => isCover(l, sc)); // [false, true]
```

### coversOnTop
Puts the scene's transition covers back on top of everything, in their order (the rest keeps its order too): call it after pushing layers by hand into a scene that already has its transition — `p.scenes.forEach(coversOnTop)` for the whole project. `applyRecipe` does it for you. Returns the same scene.
```ts
coversOnTop(sc: Scene): Scene
```
```ts
const sc = scene('A', 3, [layer.rect({ x: 540, y: 960, width: W, height: H, color: '#F5F1E8' }), transitions.circle({ color: '#14213D', width: W, height: H })]);
sc.layers.push(...scene('', 3, [layer.text('pus depois', { x: 540, y: 960 })]).layers); // pushed by hand after the transition
coversOnTop(sc); // the circle is on top again
```

### comp
A reusable composition (precomp) with its own canvas and timeline: layers use its coordinates ((0,0) = top-left of the comp) and its time. Draw it with `layer.comp(c)` and list it in `project({ comps })`.
```ts
comp(name: string, o: { width: number; height: number; duration: number; id?: string }, layers: LayerArg[]): Comp
```
```ts
const badge = comp('Selo', { width: 400, height: 400, duration: 2 }, [layer.ellipse({ x: 200, y: 200, width: 380, height: 380, color: '#FBC751' })]);
layer.comp(badge, { x: 540, y: 400 }); // list it in project({ comps: [badge] })
```

### variable
Declares a variable: `variable('preco', { type: 'text', value: 'R$ 49', label: 'Preço' })`. Use it in `project({ variables: [...] })`.
```ts
variable(name: string, def: Variable): VariableDecl
```
```ts
project({ name: 'Anúncio', aspect: '9:16', variables: [variable('preco', { type: 'text', value: 'R$ 49,90', label: 'Preço' })],
      scenes: [scene('Oferta', 3, [layer.text(`Só ${vref('preco')}`, { x: 540, y: 960 })])] })
```

### vref
"{{var.preco}}" — the reference to a variable, to write in a text, html, color or asset id.
```ts
vref(name: string): string
```
```ts
vref('preco') // "{{var.preco}}"
```

### frameSize
Frame size for an aspect ratio (1080-based).
```ts
frameSize(aspect: Exclude<Aspect, 'custom'> = '16:9', quality = 1): { width: number; height: number }
```
```ts
frameSize('9:16') // { width: 1080, height: 1920 }
```

### project
Assembles and validates a project (throws with readable paths if something is wrong).
```ts
project(o: ProjectOptions): Project
```
Opções: [`ProjectOptions`](#projectoptions)
```ts
project({ name: 'Lançamento', aspect: '9:16', background: '#14213D', scenes: [scene('Abertura', 3, [layer.text('Olá', { x: 540, y: 960 })])] })
```

### ease
Easing curves for keyframes (the easing of a keyframe shapes the segment towards the NEXT one).

### ease.linear
constant speed
```ts
ease.linear: { type: 'linear' } as Easing
```
```ts
kf(0, 0, ease.linear)
```

### ease.in
starts slow, ends fast
```ts
ease.in: { type: 'easeIn' } as Easing
```
```ts
kf(0, 0, ease.in)
```

### ease.out
starts fast, ends slow
```ts
ease.out: { type: 'easeOut' } as Easing
```
```ts
kf(0, 0, ease.out)
```

### ease.inOut
slow at both ends
```ts
ease.inOut: { type: 'easeInOut' } as Easing
```
```ts
kf(0, 0, ease.inOut)
```

### ease.expoOut
fast start, long soft landing — the default "motion design" curve
```ts
ease.expoOut: { type: 'cubicBezier', x1: 0.16, y1: 1, x2: 0.3, y2: 1 } as Easing
```
```ts
({ x: [kf(0, -300, ease.expoOut), kf(0.6, 540)] })
```

### ease.expoIn
slow start, fast exit — good for things leaving the frame
```ts
ease.expoIn: { type: 'cubicBezier', x1: 0.7, y1: 0, x2: 0.84, y2: 0 } as Easing
```
```ts
({ y: [kf(2, 960, ease.expoIn), kf(2.4, 2300)] })
```

### ease.backOut
overshoots a little and settles
```ts
ease.backOut: { type: 'cubicBezier', x1: 0.34, y1: 1.56, x2: 0.64, y2: 1 } as Easing
```
```ts
({ scale: [kf(0, 0.6, ease.backOut), kf(0.5, 1)] })
```

### ease.bezier
custom cubic-bezier curve (same numbers as CSS cubic-bezier)
```ts
ease.bezier(x1: number, y1: number, x2: number, y2: number): Easing
```
```ts
kf(0, 0, ease.bezier(0.2, 0.8, 0.2, 1))
```

### ease.spring
physical spring (stretched to fit between the two keyframes)
```ts
ease.spring(stiffness = 170, damping = 20, mass = 1): Easing
```
```ts
({ scale: [kf(0, 0, ease.spring(180, 14)), kf(0.8, 1)] })
```

### ease.bouncy
lively spring with visible bounce
```ts
ease.bouncy: { type: 'spring', stiffness: 200, damping: 12, mass: 1 } as Easing
```
```ts
({ scale: [kf(0, 0, ease.bouncy), kf(0.7, 1)] })
```

### ease.soft
calm spring, almost no bounce
```ts
ease.soft: { type: 'spring', stiffness: 170, damping: 22, mass: 1 } as Easing
```
```ts
({ y: [kf(0, 1100, ease.soft), kf(0.8, 960)] })
```

### ease.hold
keeps the value until the next keyframe, then jumps (stop-motion, blinking, counters)
```ts
ease.hold: { type: 'hold' } as Easing
```
```ts
({ opacity: [kf(0, 1, ease.hold), kf(0.5, 0, ease.hold), kf(1, 1)] }) // blink
```

### ease.back
passes the target and comes back once; overshoot 1.70158 ≈ 10 % past it, 3 ≈ 20 %
```ts
ease.back(overshoot = 1.70158): Easing
```
```ts
({ scale: [kf(0, 0.5, ease.back(3)), kf(0.5, 1)] }) // ~20 % past, then back
```

### ease.elastic
wobbles around the target and settles; amplitude ≥ 1, period in fractions of the segment (0.3 = lively)
```ts
ease.elastic(amplitude = 1, period = 0.3): Easing
```
```ts
({ rotation: [kf(0, -20, ease.elastic(1.4, 0.25)), kf(0.9, 0)] })
```

### ease.bounce
falls onto the target and bounces `bounces` times (restitution 0..1 = height kept per bounce)
```ts
ease.bounce(bounces = 3, restitution = 0.5): Easing
```
```ts
({ y: [kf(0, 200, ease.bounce(3, 0.45)), kf(0.9, 960)] }) // drops and bounces on the floor
```

### expr
Expression generators (pure, seeded). Attach with `expressions: { y: expr.wiggle(2, 20) }` or a list per path. Order on a property: posterize/loop change the time, link replaces the base value, wiggle/oscillate add on top.

### expr.wiggle
smooth random drift of about ±`amp` around the value, ~`freq` changes per second
```ts
expr.wiggle(freq: number, amp: number, seed = 1, octaves = 1): Expression
```
```ts
layer.text('?', { x: 540, y: 960, expressions: { rotation: expr.wiggle(2, 6) } })
```

### expr.oscillate
periodic motion of ±`amp` at `freq` cycles per second; `phase` in cycles (0..1)
```ts
expr.oscillate(freq: number, amp: number, phase = 0, wave: 'sine' | 'triangle' | 'square' | 'saw' = 'sine'): Expression
```
```ts
layer.ellipse({ x: 540, y: 960, width: 80, height: 80, expressions: { y: expr.oscillate(0.5, 30) } })
```

### expr.loop
repeats the keyframes after the last one: cycle (restart), pingpong (back and forth), offset (keeps accumulating)
```ts
expr.loop(mode: 'cycle' | 'pingpong' | 'offset' = 'cycle'): Expression
```
```ts
layer.rect({ x: 540, y: 960, width: 80, height: 80, keys: motion.spin(1, 90), expressions: { rotation: expr.loop('offset') } })
```

### expr.link
value = `prop` of another layer of the same scene (at time − delay) × mult + add
```ts
expr.link(layer: LayerRef, prop: string, o: { mult?: number; add?: number; delay?: number } = {}): Expression
```
```ts
layer.text('sombra', { x: 560, y: 980, expressions: { x: expr.link('titulo', 'x', { add: 20, delay: 0.05 }) } })
```

### expr.posterize
steps the animation at `fps` frames per second (stop-motion feel)
```ts
expr.posterize(fps: number): Expression
```
```ts
layer.text('stop', { x: 540, y: 960, keys: motion.float(960, 3), expressions: { y: expr.posterize(8) } })
```

### path
Curved position over time (replaces x/y). `path(points)` uses the tangents you give; `path.smooth(points)` computes Catmull-Rom tangents so the curve passes softly through every point. `autoOrient` rotates the layer to follow the direction of travel (added to its rotation).
```ts
path(points: PathPoint[], o: { autoOrient?: boolean } = {}): MotionPath
```
```ts
layer.ellipse({ width: 60, height: 60, motionPath: path([{ time: 0, x: 100, y: 1600 }, { time: 1.5, x: 980, y: 300, inX: -300 }]) })
```

### path.smooth
same as path(), with Catmull-Rom tangents so the curve passes softly through every point
```ts
path.smooth(points: PathPoint[], o: { autoOrient?: boolean } = {}): MotionPath
```
```ts
layer.ellipse({ width: 60, height: 60, motionPath: path.smooth([{ time: 0, x: 100, y: 1600 }, { time: 1, x: 540, y: 700 }, { time: 2, x: 980, y: 1200 }], { autoOrient: true }) })
```

### layer
Layer builders. Every builder takes the common LayerOptions (x, y, start, duration, keys, parent, effects, masks…) plus its own.

### layer.text
Text. Rich text: pass runs instead of a string — `layer.text(['Made for the way you ', { text: 'think', color: '#FBC751', italic: true }], …)` — each with its color/weight/italic, flowing on the same line ("\n" breaks anywhere).
```ts
layer.text(text: string | (string | TextSpan)[], o: TextOptions = {}): LayerSpec
```
Opções: [`TextOptions`](#textoptions)
```ts
layer.text('VERÃO\n2026', { x: 540, y: 900, size: 160, weight: 800, color: '#FFF4E0', lineHeight: 0.95, animate: textAnim.rise() })
```

### layer.rect
solid rectangle (`radius` = corner radius, `stroke`/`strokeWidth` = outline)
```ts
layer.rect(o: ShapeOptions): LayerSpec
```
Opções: [`ShapeOptions`](#shapeoptions)
```ts
layer.rect({ x: 540, y: 1500, width: 600, height: 140, radius: 70, color: '#FF7A45', stroke: '#fff', strokeWidth: 4 })
```

### layer.ellipse
solid ellipse
```ts
layer.ellipse(o: ShapeOptions): LayerSpec
```
Opções: [`ShapeOptions`](#shapeoptions)
```ts
layer.ellipse({ x: 540, y: 960, width: 300, height: 300, color: '#7BDCB5', keys: motion.popIn(0.2) })
```

### layer.image
image from an imported asset (keeps the aspect ratio when only width or height is given; `cover` fills a box)
```ts
layer.image(asset: Asset | string, o: ImageOptions = {}): LayerSpec
```
Opções: [`ImageOptions`](#imageoptions)
```ts
layer.image(photo, { x: 540, y: 960, cover: { width: W, height: H }, keys: motion.kenBurns(540, 960, 4) })
```

### layer.cursor
animated mouse cursor following `points` with click ripples at `clicks`
```ts
layer.cursor(o: CursorOptions): LayerSpec
```
Opções: [`CursorOptions`](#cursoroptions)
```ts
layer.cursor({ points: [{ time: 0, x: 900, y: 1500 }, { time: 0.8, x: 540, y: 1000 }], clicks: [1], size: 70 })
```

### layer.vector
Vector shapes (AE shape layer) built with `v.*`; (0,0) of the items is the layer position. Animations attached to items (v.animate, v.lineDraw, draw options…) become layer keyframes; `o.keys` is merged on top.
```ts
layer.vector(items: VectorItem[], o: LayerOptions = {}): LayerSpec
```
Opções: [`LayerOptions`](#layeroptions)
```ts
layer.vector([v.ring(110, { width: 16, color: '#FBC751', draw: { at: 0.2 } })], { x: 540, y: 600 })
```

### layer.camera
Scene camera (2D by default): every layer of the scene moves with it by its `parallax`. `x`/`y` = the point of the world at the frame center (default: the frame center, so a new camera changes nothing — filled in by project()); `zoom` (2 = 2×, keyframe it as "scale"), `rotation` rolls the view, `motionBlur` blurs whip pans and fast zooms. With mode: '3d' (or fov/orbitX/orbitY/dolly), x/y/z is the orbit target. fov is horizontal degrees (default 40), orbitX/orbitY rotate around it, and positive dolly moves toward it in px (negative moves away). Animate using keys.fov/orbitX/orbitY/dolly; JSON paths are props.fov/props.orbitX/props.orbitY/props.dolly. Parallax 0 stays fixed. The rest eye distance is project.perspective (or its width-based default); dolly stops 1 px before the target. The first visible camera of the scene that is active at a time wins.
```ts
layer.camera(o: CameraOptions = {}): LayerSpec
```
Opções: [`CameraOptions`](#cameraoptions)
```ts
[
    // the 3D camera orbits and moves toward its target; the HUD stays fixed, the background moves less
    layer.camera({ mode: '3d', fov: 40, keys: { orbitY: [kf(0, -15, ease.inOut), kf(3, 15)], dolly: [kf(0, 0), kf(3, 180)] }, motionBlur: true }),
    layer.rect({ x: 540, y: 960, width: 1400, height: 2400, color: '#14213D', parallax: 0.4 }),
    layer.text('PERTO', { x: 540, y: 960, size: 160, weight: 900 }),
    layer.text('ao vivo', { x: 540, y: 1780, size: 40, parallax: 0 }),
  ]
```

### layer.html
HTML/CSS as a layer — interface mockups, dashboards, code editors, cards — drawn by the browser, deterministic. Animate it with `vars` (CSS custom properties / {{name}}) and the usual transform keys; `{{asset:<id>}}` inserts an image asset; the project's font assets (and bundled fonts named in the CSS) work inside.
```ts
layer.html(markup: string, o: HtmlOptions): LayerSpec
```
Opções: [`HtmlOptions`](#htmloptions)
```ts
layer.html('<strong>{{progress:0}}%</strong>', {
    width: 360, height: 160, x: 540, y: 960,
    css: '.ml-html{background:#14213D;color:white;font:700 64px Inter;padding:32px}',
    vars: { progress: 0 }, keys: { 'props.vars.progress': [kf(0, 0), kf(2, 100)] },
  })
```

### layer.model
A 3D model (asset of type "model": a .glb, or an .obj with its .mtl and textures, imported with importAssets; make one with `mesh.*` + `mesh.toGlb`) — or a built-in shape without any file: `layer.model({ shape: 'frasco' }, { color, accentColor, finish })` (frasco, lata, caixa, esfera, joia, anel, celular). A `celular` shows a composition live on its screen: `screen: comp`. Always 3D: turn it with rotationX/rotationY/rotation (keys too), move it in depth with z; it goes through parents, the 3D camera and depth sorting like 3D planes. Drawn by the CPU rasterizer: identical pixels in preview and export.
```ts
layer.model(asset: Asset | string | { shape: ModelShape }, o: ModelOptions = {}): LayerSpec
```
Opções: [`ModelOptions`](#modeloptions)
```ts
layer.model(model, { x: 540, y: 900, size: 800, rim: 0.4, keys: { rotationY: [kf(0, -30), kf(4, 150)], 'props.lights.key.intensity': [kf(0, 0.4), kf(1, 1.2)] } })
```

### layer.null
invisible controller: parent other layers to it (`parent: ctrl`) and animate it to move them together
```ts
layer.null(o: NullOptions = {}): LayerSpec
```
Opções: [`NullOptions`](#nulloptions)
```ts
const ctrl = layer.null({ id: 'grupo', x: 540, y: 960, keys: motion.float(960, 4) });
[ctrl, layer.text('A', { x: -100, y: 0, parent: ctrl }), layer.text('B', { x: 100, y: 0, parent: ctrl })];
```

### layer.comp
Draws a composition (from `comp(...)`, listed in `project({ comps })`) as one layer. It plays from 0 at `speed` and loops; `timeRemap` (keyframes of comp time) takes over playback.
```ts
layer.comp(c: Comp | string, o: CompLayerOptions = {}): LayerSpec
```
Opções: [`CompLayerOptions`](#complayeroptions)
```ts
layer.comp('cp_selo', { x: 540, y: 400, width: 400, height: 400, speed: 0.5, loop: true })
```

### layer.video
A video clip (asset of type "video": .mp4/.mov/.webm imported with importAssets). Sized like layer.image (width and/or height, or `cover`); plays from `trimIn` at `rate`; without `duration` it lasts until the clip ends. `timeRemap` (keyframes of source time, s) takes over playback (freeze, slow-mo, reverse — its audio is not mixed).
```ts
layer.video(asset: Asset | string, o: VideoOptions = {}): LayerSpec
```
Opções: [`VideoOptions`](#videooptions)
```ts
layer.video(clip, { x: 540, y: 960, cover: { width: W, height: H }, trimIn: 2, rate: 1, volume: 0.6 })
```

### layer.procedural
code that draws or generates as a pure function of (time, params, seed): built-in name or defineProcedural (see ./procedural)
```ts
layer.procedural(fn: string | ProceduralDef, o: ProceduralLayerOptions): LayerSpec
```
Opções: [`ProceduralLayerOptions`](#procedurallayeroptions)
```ts
layer.procedural('particles.confetti', { x: 540, y: 960, width: W, height: H, params: { mode: 'cannons' } })
```

### layer.component
instance of a parametrized component: built-in name or defineComponent (see ./components)
```ts
layer.component(ref: string | ComponentDef, o: ComponentLayerOptions = {}): LayerSpec
```
Opções: [`ComponentLayerOptions`](#componentlayeroptions)
```ts
layer.component('lower-third', { x: 540, y: 1500, params: { name: 'Ana Souza', role: 'Designer' } })
```

### textAnim
Letter/word/line animations. x/y offsets are in LINE HEIGHTS (1 = one line), so they work at any font size. Each preset takes phase overrides ({ delay, duration, stagger, easing, ... }) plus { unit, order, clip, out }.

### textAnim.rise
letters rise out of an invisible mask (the classic kinetic-type reveal). In layer.text, a text over 8 characters rises by WORD (no half-drawn words on screen); pass `unit: 'letter'` to keep letters
```ts
textAnim.rise(o: PhaseOpts & AnimOpts = {})
```
```ts
layer.text('Novidade', { x: 540, y: 960, animate: textAnim.rise({ delay: 0.2, out: textAnim.exitUp() }) })
```

### textAnim.words
words slide up through the mask
```ts
textAnim.words(o: PhaseOpts & AnimOpts = {})
```
```ts
layer.text('Três palavras certas', { x: 540, y: 960, animate: textAnim.words({ stagger: 0.12 }) })
```

### textAnim.pop
letters pop from zero with a bouncy spring (by WORD for a text over 8 characters, like rise; `unit: 'letter'` keeps letters)
```ts
textAnim.pop(o: PhaseOpts & AnimOpts = {})
```
```ts
layer.text('UAU', { x: 540, y: 960, size: 200, animate: textAnim.pop() })
```

### textAnim.drop
letters fall from above, spinning, in random order
```ts
textAnim.drop(o: PhaseOpts & AnimOpts = {})
```
```ts
layer.text('CAIU', { x: 540, y: 960, animate: textAnim.drop() })
```

### textAnim.center
letters scale up from the middle outwards
```ts
textAnim.center(o: PhaseOpts & AnimOpts = {})
```
```ts
layer.text('foco', { x: 540, y: 960, animate: textAnim.center() })
```

### textAnim.typewriter
Typing: characters appear in order at `cps` per second (or spread over `duration` s; `stagger` = seconds per character, the old option) after `delay`; spaces cost no time. `caret: true` (or { color, width, blink }) draws a text cursor after the last typed character — solid while typing, blinking (`blink` s period, 0 = steady) before and after. Ex.: `textAnim.typewriter({ cps: 14, delay: 0.4, caret: { color: '#FBC751' } })`.
```ts
textAnim.typewriter(o: { cps?: number; duration?: number; stagger?: number; delay?: number; caret?: boolean | TypingCaret | null } & Omit<AnimOpts, 'unit' | 'order' | 'clip'> = {}): TextAnimator
```
```ts
layer.text('npm install motionlabs', { x: 120, y: 960, size: 56, font: 'JetBrains Mono', anchor: 'left', animate: textAnim.typewriter({ cps: 14, delay: 0.3, caret: { color: '#FBC751' } }) })
```

### textAnim.scramble
Scramble (decode): each letter cycles through `glyphs` random characters of `charset` for `duration` s, then settles — a wave (`stagger` s between letters, in `order`), or `together: true`: all start scrambled and settle one by one. Seeded (`seed`): the same frames on every render. `color` tints the letters while they scramble.
```ts
textAnim.scramble(o: ScrambleInput & Omit<AnimOpts, 'clip'> = {}): TextAnimator
```
```ts
layer.text('DECODING', { x: 540, y: 960, size: 120, animate: textAnim.scramble({ duration: 0.7, stagger: 0.05, color: '#FBC751' }) })
```

### textAnim.swap
Swap the text for `to` at `at` s (layer time), letter by letter: the old letters rise out, the new ones rise in (through a mask; `clip: false` = rise + fade). The new text keeps the old one's alignment edge. On an entrance: `textAnim.rise({ swap: { to: 'depois', at: 1.6 } })`.
```ts
textAnim.swap(to: string | string[], at: number, o: Omit<SwapInput, 'to' | 'at'> & Omit<AnimOpts, 'swap'> = {}): TextAnimator
```
```ts
layer.text('antes', { x: 540, y: 960, size: 140, animate: textAnim.swap('depois', 1.5) })
```

### textAnim.selector
Range selector (AE text animator): a window over the units (start/end/offset in % of the text) that applies x/y/scale/rotation/opacity/blur/spread/color with a strength set by `shape`. Keyframe "props.animator.selector.offset" (or start/end) to sweep a highlight, a wave or a reveal. Alone: `animate: { unit: 'letter', order: 'forward', seed: 1, clip: false, in: null, out: null, selector: textAnim.selector({...}) }`, or on top of a preset: `textAnim.rise({ selector: { end: 30, color: '#FBC751' } })`.
```ts
textAnim.selector(o: TextSelectorInput = {})
```
```ts
layer.text('destaque varrendo', { x: 540, y: 960, size: 90, weight: 800,
      animate: textAnim.rise({ selector: textAnim.selector({ end: 25, shape: 'smooth', color: '#FBC751', scale: 1.15 }) }),
      keys: { 'props.animator.selector.offset': [kf(0.8, -30, ease.inOut), kf(2.8, 100)] } })
```

### textAnim.highlight
only a selector, no in/out phases (text is static apart from what the selector does)
```ts
textAnim.highlight(selector: TextSelectorInput, o: Pick<AnimOpts, 'unit' | 'order' | 'seed'> = {}): TextAnimator
```
```ts
layer.text('karaokê', { x: 540, y: 960, size: 120, weight: 900, color: '#ffffff55',
      animate: textAnim.highlight({ start: 0, end: 0, color: '#ffffff', opacity: 1 }),
      keys: { 'props.animator.selector.end': [kf(0, 0, ease.linear), kf(2, 100)] } })
```

### textAnim.exitUp
an OUT phase: units leave upward through the mask. Use as `textAnim.rise({ out: textAnim.exitUp() })`
```ts
textAnim.exitUp(o: PhaseOpts = {}): TextAnimPhase
```
```ts
textAnim.rise({ out: textAnim.exitUp({ delay: 2 }) })
```

### textAnim.exitFade
an OUT phase: units fade and shrink
```ts
textAnim.exitFade(o: PhaseOpts = {}): TextAnimPhase
```
```ts
textAnim.words({ out: textAnim.exitFade() })
```

### motion
Layer motion recipes: each returns keyframes (a KeyMap) — pass them in `keys`, combine with mergeKeys.

### motion.fadeIn
fade in starting at `at`
```ts
motion.fadeIn(at = 0, dur = 0.4, e = ease.expoOut): KeyMap
```
```ts
layer.text('Oi', { x: 540, y: 960, keys: motion.fadeIn(0.3, 0.5) })
```

### motion.fadeOut
fade out starting at `at`
```ts
motion.fadeOut(at: number, dur = 0.3, e = ease.expoIn): KeyMap
```
```ts
layer.text('Tchau', { x: 540, y: 960, keys: motion.fadeOut(2.5) })
```

### motion.slideIn
move from (x+dx, y+dy) to (x, y)
```ts
motion.slideIn(x: number, y: number, dx: number, dy: number, at = 0, dur = 0.6, e = ease.expoOut): KeyMap
```
```ts
layer.text('Entra', { x: 540, y: 960, keys: motion.slideIn(540, 960, 0, 120, 0.1) })
```

### motion.popIn
Scale from 0 to `scale` (default 1) with a bouncy spring, optionally spinning in. Scale keyframes replace the layer's static `scale`: for a layer sized with `scale: 0.5`, pass it — `motion.popIn(0.2, 0.6, 0, ease.bouncy, 0.5)` or `motion.popIn({ at: 0.2, scale: 0.5 })` — or it pops to 1 (QA wave 4).
```ts
motion.popIn(at: number | { at?: number; dur?: number; spin?: number; ease?: Easing; scale?: number } = 0, dur = 0.6, spin = 0, e: Easing = ease.bouncy, scale = 1): KeyMap
```
```ts
layer.ellipse({ x: 540, y: 960, width: 200, height: 200, keys: motion.popIn(0.2, 0.6, -40) })
```

### motion.growX
grow along X from 0 (set anchorX: 0 on the layer to grow from the left)
```ts
motion.growX(at = 0, dur = 0.45, e = ease.expoOut): KeyMap
```
```ts
layer.rect({ x: 240, y: 1200, width: 600, height: 20, anchorX: 0, keys: motion.growX(0.4) })
```

### motion.kenBurns
slow zoom + drift for photos
```ts
motion.kenBurns(x: number, y: number, dur: number, zoom = 1.12, driftX = 0, driftY = -30): KeyMap
```
```ts
layer.image(photo, { x: 540, y: 960, cover: { width: W, height: H }, keys: motion.kenBurns(540, 960, 5, 1.15) })
```

### motion.float
gentle up/down float (loops twice over `dur`)
```ts
motion.float(y: number, dur: number, amp = 18): KeyMap
```
```ts
layer.text('☁', { x: 540, y: 600, size: 120, keys: motion.float(600, 4) })
```

### motion.spin
continuous spin
```ts
motion.spin(dur: number, degrees = 90, from = 0): KeyMap
```
```ts
layer.vector([v.star(8, 80, 40), v.fill('#FBC751')], { x: 540, y: 960, keys: motion.spin(4, 180) })
```

### motion.squash
squash on impact at `at` (pair with a drop that lands at `at`)
```ts
motion.squash(at: number, amount = 0.12): KeyMap
```
```ts
layer.ellipse({ x: 540, y: 1500, width: 120, height: 120, anchorY: 1, keys: mergeKeys({ y: [kf(0, 600, ease.expoIn), kf(0.5, 1500)] }, motion.squash(0.5)) })
```

### motion.scrollX
horizontal scroll (marquees, waves)
```ts
motion.scrollX(x: number, dur: number, distance: number): KeyMap
```
```ts
layer.image(photo, { x: 540, y: 1800, width: 2160, keys: motion.scrollX(540, 4, -540) })
```

### transitions
Scenes cut hard; a transition is a layer that covers the frame at the end of scene A, and scene B starts with a background of the same color. These helpers return that cover layer.

### transitions.circle
circle grows from (cx, cy) until it covers the frame — by default from the middle of the bottom edge (a dome rising from outside the content; QA round 3: born in the middle, it grew over the title). Start it from an object (a button, an icon) or from the background — never from inside a card or a phone screen: a disc of another color growing in a card reads as a hole punched in it (QA blind round 2: "disco branco furando o card"). It casts a soft shadow by default (`shadow: false` turns it off), so while it is small it reads as a shape coming forward, not a hole; `ring` adds a border in a contrasting color (`ringWidth` px, default 1.5% of the short side) for when it must start inside a card.
```ts
transitions.circle(o: { color: string; width: number; height: number; cx?: number; cy?: number; length?: number; shadow?: boolean; ring?: string; ringWidth?: number }): LayerSpec
```
```ts
scene('A', 3, [layer.text('cena A', { x: 540, y: 960 }), transitions.circle({ color: '#14213D', width: W, height: H })])
```

### transitions.circleOpen
the other half, at the start of the next scene: an iris — the cover color over the whole frame with a round HOLE at (cx, cy) — by default the middle of the bottom edge, like `circle` — that grows (expoOut) until it clears the farthest corner, revealing the new scene from that point out. On the first frame the hole is already open (~12% of the short side), so only the previous scene's last frame is solid color: no flat frame held on the cut (QA blind round 2: a disc shrinking OVER the new scene read as a pink blot, and two solid frames at the peak as a dead frame). Start the scene with this; `circle` closes the previous one.
```ts
transitions.circleOpen(o: { color: string; width: number; height: number; cx?: number; cy?: number; length?: number }): LayerSpec
```
```ts
scene('B', 3, [layer.rect({ x: 540, y: 960, width: W, height: H, color: '#F5F1E8' }), transitions.circleOpen({ color: '#14213D', width: W, height: H, cx: 860, cy: 400 })]) // A ended with transitions.circle({ color: '#14213D', width: W, height: H, … })
```

### transitions.bar
panel with rounded leading edge rises from the bottom (or slides from a side)
```ts
transitions.bar(o: { color: string; width: number; height: number; from?: 'bottom' | 'top' | 'left' | 'right'; length?: number; radius?: number }): LayerSpec
```
```ts
transitions.bar({ color: '#FFF4E0', width: W, height: H, from: 'left' })
```

### transitions.stripes
three diagonal stripes sweep across; the last color ends covering the frame
```ts
transitions.stripes(o: { colors: [string, string, string]; width: number; height: number; length?: number; angle?: number }): LayerSpec[]
```
```ts
transitions.stripes({ colors: ['#FBC751', '#FF7A45', '#14213D'], width: W, height: H })
```

### transitions.panel
An image (e.g. the wavy panel of svg.wavePanel) rises from below and covers the frame in the LAST `length` s of the scene (fromEnd), drifting slightly left. `width`/`height` = the FRAME size. Sizing: `fit: 'cover'` (default) scales the image (keeping its aspect) to at least 2× the frame width × 1.3× its height, so any asset works (2160×2400 for a 1080×1920 frame is drawn as is); `fit: 'native'` draws it at the asset's own size. It starts with its top edge just below the frame and ends with it 50 px above the frame top.
```ts
transitions.panel(asset: Asset, o: { width: number; height: number; length?: number; fit?: 'cover' | 'native' }): LayerSpec
```
```ts
transitions.panel(photo, { width: W, height: H }) // usually an asset made from svg.wavePanel
```

### svg
Generated SVG strings (import with importSvgString from motionlabs/node, then layer.image).

### svg.waveStrip
seamless wave strip: shifting x by `period` loops perfectly
```ts
svg.waveStrip(color: string, o: { width?: number; height?: number; period?: number; amplitude?: number } = {})
```
```ts
svg.waveStrip('#7BDCB5', { amplitude: 40 }) // importSvgString(dir, 'onda', svgText) in motionlabs/node
```

### svg.wavePanel
tall panel with a wavy top edge, for transitions.panel
```ts
svg.wavePanel(color: string, o: { width?: number; height?: number; period?: number; amplitude?: number } = {})
```
```ts
svg.wavePanel('#14213D')
```

### svg.starburst
sticker / badge burst
```ts
svg.starburst(color: string, o: { points?: number; size?: number; depth?: number } = {})
```
```ts
svg.starburst('#FF7A45', { points: 18 })
```

## Formas vetoriais (`v.*`)

### finalizeVector
*Uso interno (o SDK chama por você).*
Fills in automatic names (unique per group), checks explicit ones and collects attached animations as layer keyframe paths. Used by `layer.vector`; returns fresh copies.
```ts
finalizeVector(items: VectorItem[]): { items: VectorItem[]; keys: Record<string, Keyframe[]> }
```

### v
Vector items for layer.vector: geometry, paints, operators and ready-made animated helpers. Items run top to bottom; a later paint is drawn on top.

### v.shape
raw bezier shapes: v.shape.circle(80), v.shape.rect(160, 160, 24) … (for morph keys)
```ts
v.morph([{ time: 0, shape: v.shape.circle(80) }, { time: 1, shape: v.shape.rect(160, 160, 20) }])
```

### v.rect
rectangle centered on (x, y); width × height = its FULL size (not half); `roundness` = corner radius in px
```ts
v.rect(width: number, height: number, o: Named & At & { roundness?: number } = {}): Item<'rect'>
```
```ts
layer.vector([v.rect(300, 120, { roundness: 24 }), v.fill('#FF7A45')], { x: 540, y: 960 })
```

### v.ellipse
ellipse centered on (x, y); width × height = its full DIAMETERS (v.circle takes a radius)
```ts
v.ellipse(width: number, height = width, o: Named & At = {}): Item<'ellipse'>
```
```ts
layer.vector([v.ellipse(300, 160), v.fill('#7BDCB5')], { x: 540, y: 960 })
```

### v.circle
circle centered on (x, y) — RADIUS (diameter = 2 × radius)
```ts
v.circle(radius: number, o: Named & At = {}): Item<'ellipse'>
```
```ts
layer.vector([v.circle(90, { x: -100 }), v.circle(90, { x: 100 }), v.fill('#FBC751')], { x: 540, y: 960 })
```

### v.polystar
AE polystar; roundness in %, rotation in degrees (0 = first point up)
```ts
v.polystar(o: Named & At & { star?: boolean; points?: number; outerRadius?: number; innerRadius?: number; outerRoundness?: number; innerRoundness?: number; rotation?: number } = {}): Item<'polystar'>
```
```ts
layer.vector([v.polystar({ points: 6, outerRadius: 120, innerRadius: 70, outerRoundness: 30 }), v.fill('#3A5FA8')], { x: 540, y: 960 })
```

### v.star
star with `points` tips (outer/inner radius)
```ts
v.star(points = 5, outerRadius = 100, innerRadius = outerRadius / 2, o: Named & At & { outerRoundness?: number; innerRoundness?: number; rotation?: number } = {})
```
```ts
layer.vector([v.star(5, 120, 50), v.fill('#FBC751')], { x: 540, y: 960 })
```

### v.polygon
regular polygon with `points` sides
```ts
v.polygon(points: number, radius: number, o: Named & At & { roundness?: number; rotation?: number } = {})
```
```ts
layer.vector([v.polygon(6, 120, { roundness: 20 }), v.stroke('#fff', 8)], { x: 540, y: 960 })
```

### v.path
free bezier path(s); a list of [x,y] points becomes a polyline (`smooth: 1` = curve through the points)
```ts
v.path(shape: BezierPath | BezierPath[] | Vec2[], o: Named & { closed?: boolean; smooth?: number } = {}): Item<'path'>
```
```ts
layer.vector([v.path([[-200, 0], [-60, -80], [60, 80], [200, 0]], { smooth: 1 }), v.stroke('#7BDCB5', 10)], { x: 540, y: 960 })
```

### v.morph
path that morphs between shapes over time (easing = towards the next key; default easeInOut)
```ts
v.morph(keys: { time: number; shape: BezierPath | BezierPath[] | Vec2[]; easing?: Easing }[], o: Named & { closed?: boolean; smooth?: number } = {}): Item<'path'>
```
```ts
layer.vector([v.morph([{ time: 0, shape: v.shape.circle(90) }, { time: 1, shape: v.shape.star(5, 120, 50), easing: ease.backOut }]), v.fill('#FF7A45')], { x: 540, y: 960 })
```

### v.group
group with its own transform; anchor is the pivot for scale/rotation (local coordinates)
```ts
v.group(name: string | undefined, items: VectorItem[], t: GroupTransform = {}): Item<'group'>
```
```ts
layer.vector([v.group('selo', [v.star(8, 100, 70), v.fill('#FBC751')], { rotation: 15, scale: 0.8 })], { x: 540, y: 960, keys: { 'props.items.selo.rotation': [kf(0, 0), kf(4, 90)] } })
```

### v.fill
solid color or a gradient from v.linearGradient / v.radialGradient
```ts
v.fill(paint: string | Gradient = '#ffffff', o: Named & { opacity?: number; rule?: 'nonzero' | 'evenodd' } = {}): Item<'fill'>
```
```ts
layer.vector([v.circle(120), v.fill(v.radialGradient(['#ffffff', '#FBC751', '#FF7A45']))], { x: 540, y: 960 })
```

### v.stroke
outline paint (color or gradient); default cap/join round
```ts
v.stroke(paint: string | Gradient = '#ffffff', width = 4, o: Named & { opacity?: number; cap?: 'butt' | 'round' | 'square'; join?: 'miter' | 'round' | 'bevel'; miterLimit?: number; dash?: number[]; dashOffset?: number } = {}): Item<'stroke'>
```
```ts
layer.vector([v.circle(120), v.stroke('#ffffff', 6, { dash: [20, 12], cap: 'round' })], { x: 540, y: 960 })
```

### v.linearGradient
linear gradient from (x1,y1) to (x2,y2), local coordinates (default: horizontal, −100 → 100)
```ts
v.linearGradient(s: StopsInput, o: { x1?: number; y1?: number; x2?: number; y2?: number } = {}): Gradient
```
```ts
v.fill(v.linearGradient(['#FBC751', '#FF7A45'], { x1: -150, y1: 0, x2: 150, y2: 0 }))
```

### v.radialGradient
radial gradient centered on (cx, cy) with radius r, local coordinates
```ts
v.radialGradient(s: StopsInput, o: { cx?: number; cy?: number; r?: number } = {}): Gradient
```
```ts
v.fill(v.radialGradient([[0, '#ffffff'], [1, '#3A5FA8']], { cx: -30, cy: -30, r: 160 }))
```

### v.trim
start/end in %, offset in degrees; individual = all paths above as one continuous length
```ts
v.trim(o: Named & { start?: number; end?: number; offset?: number; mode?: 'simultaneous' | 'individual' } = {}): Item<'trim'>
```
```ts
layer.vector([v.circle(120), v.trim({ name: 'anel', end: 0 }), v.stroke('#FBC751', 14)], { x: 540, y: 960, keys: { 'props.items.anel.end': [kf(0.2, 0, ease.expoOut), kf(1.2, 100)] } })
```

### v.repeater
copies everything above it; copy k gets the step transform k times; scale is a factor (1 = 100%)
```ts
v.repeater(copies: number, o: Named & { offset?: number; x?: number; y?: number; anchorX?: number; anchorY?: number; scale?: number; rotation?: number; startOpacity?: number; endOpacity?: number; composite?: 'below' | 'above'; } = {}): Item<'repeater'>
```
```ts
layer.vector([v.rect(80, 24, { x: 100, roundness: 12 }), v.fill('#7BDCB5'), v.repeater(12, { rotation: 30, endOpacity: 0.2 })], { x: 540, y: 960 })
```

### v.roundCorners
rounds sharp corners of the paths above it
```ts
v.roundCorners(radius: number, o: Named = {}): Item<'roundCorners'>
```
```ts
layer.vector([v.polygon(3, 160), v.roundCorners(24), v.fill('#FF7A45')], { x: 540, y: 960 })
```

### v.puckerBloat
+ bloat / − pucker, in %
```ts
v.puckerBloat(amount: number, o: Named = {}): Item<'puckerBloat'>
```
```ts
layer.vector([v.polygon(5, 140), v.puckerBloat(40), v.fill('#3A5FA8')], { x: 540, y: 960 })
```

### v.twist
degrees at the center (cx, cy), fading to 0 at the outermost point
```ts
v.twist(angle: number, o: Named & { cx?: number; cy?: number } = {}): Item<'twist'>
```
```ts
layer.vector([v.star(6, 160, 60), v.twist(120), v.fill('#FBC751')], { x: 540, y: 960 })
```

### v.zigZag
zig-zag ridges along the paths above it (`smooth` = waves)
```ts
v.zigZag(size: number, ridges: number, o: Named & { smooth?: boolean } = {}): Item<'zigZag'>
```
```ts
layer.vector([v.circle(140), v.zigZag(10, 6, { smooth: true }), v.stroke('#7BDCB5', 5)], { x: 540, y: 960 })
```

### v.wiggle
seeded wobble of the vertices: ±size px, `speed` wiggles per second, `detail` extra points per segment
```ts
v.wiggle(size: number, o: Named & { speed?: number; detail?: number; correlation?: number; seed?: number; smooth?: boolean } = {}): Item<'wiggle'>
```
```ts
layer.vector([v.circle(150), v.wiggle(14, { speed: 2, seed: 3 }), v.fill('#FF7A45')], { x: 540, y: 960 })
```

### v.animate
Attaches keyframes to an item by RELATIVE path ("end", "color", "items.dot.width"); `layer.vector` turns them into layer keyframes ("props.items.<names…>.end"). Returns the same item.
 v.animate(v.trim({ name: 'reveal' }), { end: [kf(0, 0, ease.expoOut), kf(1, 100)] })
```ts
v.animate<T extends VectorItem>(item: T, keys: ItemKeys): T
```
```ts
layer.vector([v.circle(80), v.animate(v.fill('#ffffff', { name: 'cor' }), { color: [kf(0, '#ffffff'), kf(1, '#FBC751')] })], { x: 540, y: 960 })
```

### v.lineDraw
strokes any geometry and draws it on with an animated trim (`draw` defaults: at 0, 0.8 s, expoOut, 0 → 100%)
```ts
v.lineDraw(geometry: Geometry, o: Named & DrawOptions & { color?: string | Gradient; width?: number; cap?: 'butt' | 'round' | 'square'; join?: 'miter' | 'round' | 'bevel'; mode?: 'simultaneous' | 'individual'; x?: number; y?: number } = {}): Item<'group'>
```
Opções: [`DrawOptions`](#drawoptions)
```ts
layer.vector([v.lineDraw([[-300, 100], [-100, -100], [100, 100], [300, -100]], { color: '#FBC751', width: 12, at: 0.2, duration: 1.2 })], { x: 540, y: 960 })
```

### v.ring
circular stroke centered on (x, y). `radius` = RADIUS of the stroke's center line (the ring spans 2 × radius + width); `width` = stroke thickness, centered on that line; `progress` (%) = how much of it is drawn (starts at the top, clockwise)
```ts
v.ring(radius: number, o: Named & At & { width?: number; color?: string | Gradient; progress?: number; offset?: number; cap?: 'butt' | 'round' | 'square'; draw?: DrawOptions | true } = {}): Item<'group'>
```
Opções: [`DrawOptions`](#drawoptions)
```ts
layer.vector([v.ring(120, { width: 18, color: '#7BDCB5', progress: 75, draw: { at: 0.3, duration: 1 } })], { x: 540, y: 960 })
```

### v.check
✓ mark of about `size` px (full width), centered on (x, y)
```ts
v.check(size = 120, o: Named & At & { width?: number; color?: string | Gradient; draw?: DrawOptions | true } = {}): Item<'group'>
```
Opções: [`DrawOptions`](#drawoptions)
```ts
layer.vector([v.ring(110, { draw: true }), v.check(120, { color: '#FF7A45', draw: { at: 0.7 } })], { x: 540, y: 960 })
```

### v.arrow
arrow from → to; `bend` curves the shaft (fraction of its length, + = to the left of travel)
```ts
v.arrow(from: Vec2, to: Vec2, o: Named & { width?: number; color?: string | Gradient; head?: number; bend?: number; draw?: DrawOptions | true } = {}): Item<'group'>
```
Opções: [`DrawOptions`](#drawoptions)
```ts
layer.vector([v.arrow([-200, 120], [200, -80], { bend: 0.3, width: 10, color: '#3A5FA8', draw: true })], { x: 540, y: 960 })
```

### v.burst
Radial burst of `rays` strokes (repeater): rays start at `radius` (from the center) and are `length` px long. With `draw`, rays shoot outward and vanish (trim end leads, trim start follows).
```ts
v.burst(o: Named & At & { rays?: number; radius?: number; length?: number; width?: number; color?: string | Gradient; draw?: DrawOptions | true } = {}): Item<'group'>
```
Opções: [`DrawOptions`](#drawoptions)
```ts
layer.vector([v.burst({ rays: 12, radius: 60, length: 70, color: '#FBC751', draw: { at: beat(4, grid) } })], { x: 540, y: 960 })
```

### v.keysOf
layer keyframes produced by the animations attached to these items (what `layer.vector` merges in)
```ts
v.keysOf(items: VectorItem[]): Record<string, Keyframe[]>
```
```ts
v.keysOf([v.ring(80, { name: 'anel', draw: true })]) // the keyframes layer.vector would add
```

## Efeitos e máscaras (`fx.*`, `mask.*`)

### finalizeNamed
*Uso interno (o SDK chama por você).*
Fills in automatic names (unique per list), checks explicit ones and returns the attached keyframes as layer paths ("effects.<name>.<field>"). Returns fresh copies.
```ts
finalizeNamed<T extends { name: string }>(list: T[], group: 'effects' | 'masks'): { list: T[]; keys: Record<string, Keyframe[]> }
```

### fx
Layer effects (pass in `effects: [...]`); animate fields with keys "effects.<name>.<field>".

### fx.blur
gaussian blur of the whole layer, `radius` in px (depth of field, focus pulls). Positional `fx.blur(12, { name })` or object `fx.blur({ radius: 12, name, keys })` — same result.
```ts
fx.blur(radius: number | (Opts<Fx<'blur'>>) = 10, o: Named = {}): Effect
```
```ts
layer.text('foco', { x: 540, y: 960, effects: [fx.blur(20, { name: 'desfoque' })], keys: { 'effects.desfoque.radius': [kf(0, 20), kf(0.6, 0)] } })
```

### fx.dropShadow
soft shadow; angle in degrees (135 = down-right), distance and softness in px
```ts
fx.dropShadow(o: Opts<Fx<'dropShadow'>> = {}): Effect
```
```ts
layer.rect({ x: 540, y: 960, width: 500, height: 300, radius: 30, effects: [fx.dropShadow({ distance: 24, softness: 40, opacity: 0.4 })] })
```

### fx.glow
soft light around the layer (blurred copy added on top); `color` recolors the glow
```ts
fx.glow(o: Opts<Fx<'glow'>> = {}): Effect
```
```ts
layer.text('NEON', { x: 540, y: 960, color: '#7BDCB5', effects: [fx.glow({ radius: 30, intensity: 1.2 })] })
```

### fx.colorAdjust
brightness/contrast/saturation are factors (1 = unchanged), hue in degrees
```ts
fx.colorAdjust(o: Opts<Fx<'colorAdjust'>> = {}): Effect
```
```ts
layer.image(photo, { x: 540, y: 960, width: 900, effects: [fx.colorAdjust({ saturation: 0, contrast: 1.2 })] })
```

### fx.tint
recolors the layer keeping its alpha (amount 0..1). Positional `fx.tint('#FF5A36', 0.6)` or object `fx.tint({ color: '#FF5A36', amount: 0.6, name, keys })`.
```ts
fx.tint(color: string | (Opts<Fx<'tint'>>), amount = 1, o: Named = {}): Effect
```
```ts
layer.image(photo, { x: 540, y: 960, width: 900, effects: [fx.tint('#3A5FA8', 0.6)] })
```

### fx.echo
trails: `count` copies at earlier times (`delay` s apart), each `decay` × as opaque as the previous
```ts
fx.echo(o: Opts<Fx<'echo'>> = {}): Effect
```
```ts
layer.ellipse({ x: 540, y: 960, width: 120, height: 120, keys: motion.slideIn(540, 960, -400, 0), effects: [fx.echo({ count: 5 })] })
```

### fx.lut
this layer through a `.cube` 3D LUT (asset id from importAssets), mixed by `amount`. For the whole frame use `project({ grade: { lut } })`. `fx.lut('as_ab12', 0.8)` or `fx.lut({ assetId, amount, name, keys })`.
```ts
fx.lut(assetId: string | (Opts<Fx<'lut'>>), amount = 1, o: Named = {}): Effect
```
```ts
layer.image(photo, { x: 540, y: 960, width: 900, effects: [fx.lut('as_lut_quente', 0.8)] })
```

### fx.glitch
digital glitch: RGB split + shifted slices in short hits at `times` (or `every` s from `start`), each `duration` s. With no hits configured it is a constant soft chromatic aberration. `fx.glitch({ times: [0.4, 1.2] })`
```ts
fx.glitch(o: Opts<Fx<'glitch'>> = {}): Effect
```
```ts
layer.text('ERRO 404', { x: 540, y: 960, size: 200, font: 'Anton', effects: [fx.glitch({ times: [0.5, 1.4], duration: 0.24 })] })
```

### fx.bloom
light bloom in linear light: what is brighter than `threshold` (0..1) bleeds light at `scales` levels (2–5) up to `radius` px; `color` tints it. Bright parts glow without clipping to flat white — use it instead of stacking blurred circles. `fx.bloom({ threshold: 0.5, intensity: 1.4, radius: 80 })`
```ts
fx.bloom(o: Opts<Fx<'bloom'>> = {}): Effect
```
```ts
layer.ellipse({ x: 540, y: 960, width: 300, height: 300, color: '#FF6A10', effects: [fx.bloom({ threshold: 0.2, intensity: 2, radius: 160, scales: 5 })] })
```

### fx.edgeGlow
luminous edge from the layer's alpha (neon panels, glowing outlines of shapes, text, images): a crisp rim plus an outer halo and an inner wash reaching `width` px; `color2` makes it a gradient along `angle`. `fx.edgeGlow({ color: '#7CF7FF', color2: '#B06CFF', width: 18 })`
```ts
fx.edgeGlow(o: Opts<Fx<'edgeGlow'>> = {}): Effect
```
```ts
layer.rect({ x: 540, y: 960, width: 700, height: 300, radius: 60, color: '#11131A', effects: [fx.edgeGlow({ color: '#3EC5FF', color2: '#8E6CFF', width: 30 })] })
```

### fx.sheen
a band of light sweeping across the layer (cut by its alpha): animate `progress` 0 → 1. With `at`/`duration` the sweep keyframes are made for you: `fx.sheen({ at: 1.2, duration: 0.8 })` (title shine, CTA gleam)
```ts
fx.sheen(o: Opts<Fx<'sheen'>> & { at?: number; duration?: number } = {}): Effect
```
```ts
layer.text('Chegou', { x: 540, y: 960, size: 160, color: '#8FA2FF', effects: [fx.sheen({ at: 0.8, duration: 0.9, width: 160 })] })
```

### mask
Layer masks (pass in `masks: [...]`), in the layer local space; animate with "masks.<name>.<field>".

### mask.rect
rectangle (roundness = corner radius) — animate "masks.<name>.width" for a wipe/reveal
```ts
mask.rect(o: MaskOptions = {}): Mask
```
```ts
layer.image(photo, { x: 540, y: 960, width: 900, masks: [mask.rect({ name: 'janela', width: 0, height: 600, roundness: 30 })], keys: { 'masks.janela.width': [kf(0, 0, ease.expoOut), kf(0.8, 900)] } })
```

### mask.ellipse
ellipse mask centered on (x, y)
```ts
mask.ellipse(o: MaskOptions = {}): Mask
```
```ts
layer.image(photo, { x: 540, y: 960, width: 900, masks: [mask.ellipse({ width: 600, height: 600, feather: 20 })] })
```

### mask.path
free bezier path (vertices + tangents relative to each vertex), local coordinates
```ts
mask.path(path: BezierPathData, o: MaskOptions = {}): Mask
```
```ts
mask.path({ vertices: [[0, -200], [200, 200], [-200, 200]], inTangents: [[0, 0], [0, 0], [0, 0]], outTangents: [[0, 0], [0, 0], [0, 0]], closed: true })
```

### mask.morph
path mask that morphs between shapes over time (wipes/reveals by shape); `easing` shapes the move towards the NEXT key (default easeInOut). morph: 'auto' (arc-length, any pair) or 'index' (vertex k → k, like After Effects).
```ts
mask.morph(shapes: { time: number; path: BezierPathData; easing?: Easing }[], o: MaskOptions & { morph?: 'auto' | 'index' } = {}): Mask
```
```ts
mask.morph([{ time: 0, path: v.shape.circle(20) }, { time: 1, path: v.shape.rect(900, 1600, 40) }], { name: 'revela', morph: 'auto' })
```

## Procedurais

### defineProcedural
Defines a project procedural (goes into `project({ procedurals })`). The code is compiled and run through the determinism check right away, so mistakes (Math.random, Date, state kept between frames, outside variables) fail here with a readable message instead of at render time.
```ts
defineProcedural(name: string, def: ProceduralDefinition): ProceduralDef
```
Opções: [`ProceduralDefinition`](#proceduraldefinition)
```ts
defineProcedural('meu.pulso', {
      params: { color: { type: 'color', default: '#FBC751' } },
      code: (ctx, a) => { ctx.fillStyle = a.params.color; ctx.beginPath(); ctx.arc(a.w / 2, a.h / 2, 40 + 30 * a.wave('sine', a.t), 0, a.TAU); ctx.fill(); },
    }) // then project({ procedurals: [def] }) and layer.procedural(def, { width, height })
```

## Componentes

### defineComponent
Defines a project component (goes into `project({ components })`). Checks right away that every placeholder is a declared param and that the component expands into valid layers with the default params.
```ts
defineComponent(name: string, def: ComponentDefinition): ComponentDef
```
Opções: [`ComponentDefinition`](#componentdefinition)
```ts
defineComponent('meu.selo', {
      width: 400, height: 140, duration: 2, protectIn: 0.5, protectOut: 0.4,
      params: { text: { type: 'string', default: 'NOVO' } },
      layers: [layer.rect({ x: 200, y: 70, width: 380, height: 120, radius: 60, color: '#FBC751' }), layer.text('{{params.text}}', { x: 200, y: 70, size: 64, color: '#14213D' })],
    }) // then project({ components: [def] }) and layer.component(def, { params: { text: 'OFERTA' } })
```

## Áudio e batida

### beat
Time (s) of beat `n` (fractions allowed: 0.5 = the off-beat).
```ts
beat(n: number, grid: BeatGrid): number
```
```ts
layer.text('DROP', { x: 540, y: 960, start: beat(16, grid) }) // starts exactly on the 16th beat
```

### bar
Time (s) of the first beat of bar `n` (bar 0 = beat 0).
```ts
bar(n: number, grid: BeatGrid): number
```
```ts
scene('Refrão', bar(4, grid) - bar(0, grid), [layer.text('4 compassos')])
```

### snapToBeat
Nearest beat time to `t` (s) — snap anything to the grid. `division` 2 = eighths, 4 = sixteenths.
```ts
snapToBeat(t: number, grid: BeatGrid, division = 1): number
```
```ts
snapToBeat(2.07, grid) // nearest beat → 2.235
```

### onBeats
Beat times between `from` and `to`, ready for keyframes.
```ts
onBeats(grid: BeatGrid, o: OnBeatsOptions): number[]
```
Opções: [`OnBeatsOptions`](#onbeatsoptions)
```ts
onBeats(grid, { to: 4, every: 2, nudge: -1 / 30 }).map((t) => layer.vector([v.burst({ draw: true })], { x: 540, y: 960, start: t, duration: 0.8 }))
```

### beatPulse
Keyframes that hit `peak` on each beat and fall back to `base` (pulse, bounce, flash on opacity…).
```ts
beatPulse(grid: BeatGrid, o: BeatPulseOptions): Record<string, Keyframe[]>
```
Opções: [`BeatPulseOptions`](#beatpulseoptions)
```ts
layer.text('BOOM', { x: 540, y: 960, keys: beatPulse(grid, { to: 8, peak: 1.15 }) })
```

### audioTrack
A soundtrack clip for `project({ audio: [...] })`.
```ts
audioTrack(asset: Asset | string, o: AudioTrackOptions = {}): AudioClip
```
Opções: [`AudioTrackOptions`](#audiotrackoptions)
```ts
project({ name: 'com trilha', assets: [song], audio: [audioTrack(song, { fadeIn: 0.5, fadeOut: 1, volume: 0.8 })], scenes: [scene('A', 3, [layer.text('♪')])] })
```

### envelopeValues
Loudness values for the `audio.waveform` procedural (its `values` param), cut from an analysis envelope: the window [from, from + duration) of the audio, resampled to `rate` values per second.
```ts
envelopeValues(analysis: { envelope: { rate: number; values: number[] } }, o: { from?: number; duration: number; rate?: number }): number[]
```
```ts
layer.procedural('audio.waveform', { x: 540, y: 1500, width: 900, height: 200, params: { values: envelopeValues({ envelope: { rate: 60, values: [0, 0.5, 1, 0.4] } }, { duration: 3 }) } })
```

## Edição (cortes, sequências, transições)

### splitLayer
Splits a layer at layer time `at` into two consecutive layers. The second part continues exactly where the first stops: keyframes, motion path, mask/vector morphs and cursor points are cut and re-timed; a video's second part starts later in the clip (trimIn + at × playbackRate); comps and procedurals continue via a time remap.
```ts
splitLayer(layer: Layer, at: number, o: SplitOptions = {}): { first: Layer; second: Layer } & EditResult
```
Opções: [`SplitOptions`](#splitoptions)
```ts
splitLayer(cuts().layers[0], 1.2).second // layer seconds; keyframes, motion path and morphs are cut exactly
```

### freeId
A layer id not used in `taken` ("<base>_2", "<base>_3"…).
```ts
freeId(base: string, taken: Iterable<string>): string
```
```ts
freeId('ly_a', ['ly_a', 'ly_a_2']) // 'ly_a_3'
```

### splitInScene
Splits layer `id` of a scene at SCENE time `t`, inserting the second part right above the first.
```ts
splitInScene(scene: Scene, id: string, t: number, o: { id?: string; keyId?: (old: string) => string } = {}): { first: Layer; second: Layer } & EditResult
```
```ts
splitInScene(cuts(), 'a', 1.2) // scene seconds; the 2nd part goes right above the 1st, with a free id
```

### deleteLayer
Deletes a layer; with `ripple` (default), the clips that start after it move back by its duration (and with `shrinkScene`, default true, the scene gets that much shorter), like an NLE ripple delete.
```ts
deleteLayer(scene: Scene, id: string, o: { ripple?: boolean; shrinkScene?: boolean } = {}): EditResult
```
```ts
deleteLayer(cuts(), 'a', { ripple: true }) // b moves to 0 s and the scene gets 3 s shorter
```

### closeGap
Closes the empty stretch (no clip on screen, backgrounds aside) around SCENE time `t`: everything after it moves back. Returns the gap that was closed.
```ts
closeGap(scene: Scene, t: number, o: { shrinkScene?: boolean } = {}): EditResult & { gap: [number, number] }
```
```ts
const s = cuts(); s.layers[1].start = 4; return closeGap(s, 3.5);
```

### slipVideo
Slip (NLE): moves the clip's content inside the same bar — the layer keeps its place and length, `trimIn` changes by `delta` source seconds (clamped so the clip still covers the bar when `clipDuration` is known).
```ts
slipVideo(layer: Layer, delta: number, clipDuration?: number): Layer
```
```ts
slipVideo(cuts().layers[1], -2, clip.duration) // same bar, trimIn 5 → 3
```

### transition
Transition from clip `a` into clip `b` of the same scene (b follows a): - cut: b starts exactly where a ends; - crossfade: b overlaps the end of a by `duration` and fades in above it (a stays opaque underneath); - dip: a fades to `color` and b fades in from it (a full-frame color layer between them); - whip: a leaves sideways (expoIn) and b arrives from the other side (expoOut), with motion blur. Moves b (never a) and returns notes.
```ts
transition(scene: Scene, aId: string, bId: string, o: TransitionOptions = {}): EditResult & { dip?: Layer }
```
Opções: [`TransitionOptions`](#transitionoptions)
```ts
transition(cuts(), 'a', 'b', { kind: 'dip', duration: 0.6, width: W, height: H })
```

### cutOnBeat
Cut on the beat (roll edit): moves the cut between `a` and the clip that follows it to the nearest beat — a ends there, b starts there, and a video b keeps showing the same content at the same moment (trimIn follows). `snap` maps a scene time to the beat (e.g. t => snapToBeat(t, grid) with scene start taken into account).
```ts
cutOnBeat(scene: Scene, aId: string, bId: string, snap: (sceneTime: number) => number): EditResult & { cut: number }
```
```ts
cutOnBeat(cuts(), 'a', 'b', (t) => snapToBeat(t, grid)) // the cut moves to the nearest beat (roll edit)
```

### split
SDK split: two consecutive specs (the second continues exactly where the first stops). Needs `duration`.
```ts
split<T extends Spec>(spec: T, at: number): [T, T]
```
```ts
split(layer.video(clip, { width: W, duration: 6 }), 2.5) // [0–2.5 s, 2.5–6 s] — the 2nd starts 2.5 s later in the clip
```

### sequence
Places clips one after another (each needs `duration`) with a transition between consecutive clips: `scene('Edição', 9, sequence([layer.video(a, {...}), layer.video(b, {...})], { transition: 'crossfade' }))`. Crossfades overlap the clips (the total gets shorter); dips add a color layer under each cut.
```ts
sequence<T extends Spec>(clips: T[], o: SequenceOptions = {}): T[]
```
Opções: [`SequenceOptions`](#sequenceoptions)
```ts
scene('Edição', 7, sequence([layer.video(clip, { width: W, duration: 4 }), layer.video(clip, { width: W, trimIn: 6, duration: 3.5 })], { transition: 'crossfade', duration: 0.5 }))
```

### nextClip
The clip that follows `a` in its scene: `next` when given, else the layer (not a full-scene background) that starts soonest after a.
```ts
nextClip(scene: Scene, a: Layer, next?: string): Layer
```
```ts
nextClip(cuts(), cuts().layers[0]).id // 'b'
```

### EditError
Thrown by the edit operations with a message for the agent/user (cut outside the layer, no gap, unknown id…).
```ts
try { splitLayer(cuts().layers[0], 9); } catch (e) { return e instanceof EditError; }
```

## Consulta da timeline (o que está na tela)

### timelineQuery
What is on screen at `at`, or anywhere between `from` and `to` (seconds of the film): one hit per visible layer, scene by scene, back to front, with film time (`filmStart`/`filmEnd`) and scene-local time (`localStart`) apart, and the props whose keyframes cross the window (`animating`, in film seconds). `layer` (id or name) keeps only that layer; an unknown one throws with a "você quis dizer" suggestion. Times rounded to 3 places.
```ts
timelineQuery(project: Project, q: TimelineQuery): QueryHit[]
```
```ts
timelineQuery(cuts2(), { from: 0.5, to: 1.5 }) // layers on screen, film time and scene-local time apart
```

### formatTimelineQuery
The hits as text, one line per layer (`1.200–3.000 s (cena 2 "Abre" +0.200) "Título" text · animando x 1.2–1.8 · scenes[1].layers[3]`), or `nada na tela nesse trecho`.
```ts
formatTimelineQuery(hits: QueryHit[], _q?: TimelineQuery): string
```
```ts
formatTimelineQuery(timelineQuery(cuts2(), { at: 1 }), { at: 1 }) // one line per layer, or "nada na tela nesse trecho"
```

## style

### style
A ready-made style's kit (tech-ousado, premium-suave, varejo-energetico, editorial-elegante, ludico-jovem, minimal-corporativo): title/body/label in its role fonts and colors, its finish overlays and the transitions of its family (`transition(i)`); `kit.style` has the whole definition (palette, timing, cta and chart params, "never"). Explicit options always win. Pair it with `project({ style })` so recipes take the same style.
```ts
style(id: StyleId | string | Brand): StyleKit
```
```ts
const s = style('tech-ousado');
project({ name: 'Estilo', aspect: '9:16', style: 'tech-ousado', scenes: [scene('Abertura', 3, [s.label('V2.0 · beta', { x: 540, y: 700 }), s.title('Chegou', { x: 540, y: 860 }), ...s.finish({ width: W, height: H })])] });
```

### applyFinish
The finish of the project's style or brand (grain, paper, light leaks… — what `motionlabs apply <pasta> finish` and motion_apply { id: "finish" } add) on top of the given scenes (default: all) of a project() already built, before writeProject. The overlays cover each whole scene, above every layer; run it after the scenes are complete. Idempotent: the scene's previous "Acabamento · …" layers are replaced, never doubled. Returns what each scene got. Throws when the project has neither `style` nor `brand`.
```ts
applyFinish(project: Project, scenes?: number[]): { scene: number; layers: string[] }[]
```
```ts
const p = project({ name: 'Reels', aspect: '9:16', style: 'tech-ousado', scenes: [scene('Abertura', 3, []), scene('Oferta', 4, [])] });
applyFinish(p); // the style's grain on top of every scene (applyFinish(p, [1]) = only the 2nd); then writeProject
p;
```

## mesh

### encodePng
RGBA bytes → a PNG file (bytes), e.g. textures for OBJ/MTL models written in code
```ts
encodePng(width: number, height: number, rgba: ArrayLike<number>): Uint8Array
```
```ts
encodePng(2, 1, [255, 0, 0, 255, 0, 0, 255, 255]) // a red and a blue pixel
```

### mesh
3D models made in code for `layer.model`: primitives, transforms, procedural textures and the .glb writer.

### mesh.box
box of width × height × depth (model units), centered, with uvs per face
```ts
mesh.part(mesh.box(1, 1, 1), { color: '#B07A46', roughness: 0.8 })
```

### mesh.sphere
UV sphere of radius r (segments around, rings top to bottom)
```ts
mesh.part(mesh.sphere(0.5, 48, 24), { color: '#3A5FA8', roughness: 0.2 })
```

### mesh.cylinder
cylinder or cone (radius top, radius bottom, height, segments, caps) along +y
```ts
mesh.part(mesh.cylinder(0.3, 0.3, 1, 64), { color: '#E8B04A', metallic: 1 })
```

### mesh.torus
ring of radius `radius` and tube radius `tube` in the xz plane
```ts
mesh.part(mesh.torus(0.5, 0.15), { color: '#C28A0A', metallic: 1, roughness: 0.35 })
```

### mesh.torusKnot
(p, q) torus knot — segments × sides × 2 triangles (1000 × 25 = 50k)
```ts
mesh.torusKnot(0.5, 0.15, 2, 3, 1000, 25) // 50k triangles
```

### mesh.lathe
surface of revolution around +y from a profile of [radius, y] points, bottom to top (bottles, vases, cups)
```ts
mesh.lathe([[0, -1], [0.6, -1], [0.62, 0.3], [0.2, 0.6], [0.17, 0.75], [0, 0.75]], 96) // a bottle
```

### mesh.transform
a copy scaled, rotated (degrees, x → y → z) and translated
```ts
mesh.transform(mesh.cylinder(0.24, 0.24, 0.4), { translate: [0, 0.95, 0], rotate: [0, 0, 0], scale: 1 })
```

### mesh.merge
several geometries as one (same material)
```ts
mesh.merge(mesh.box(1, 0.1, 1), mesh.transform(mesh.sphere(0.3), { translate: [0, 0.35, 0] }))
```

### mesh.texture
procedural texture: fn(u, v) → [r, g, b] or [r, g, b, a] bytes, v = 0 at the top
```ts
mesh.texture(256, 256, (u, v) => ((Math.floor(u * 8) + Math.floor(v * 8)) % 2 ? [240, 240, 240] : [30, 30, 30]))
```

### mesh.part
one part of a model: a geometry and its material
```ts
mesh.part(geometry: Geometry, material: MaterialSpec = {}): MeshPartSpec
```
```ts
mesh.part(mesh.box(), { color: '#ffffff', texture: mesh.texture(64, 64, (u) => [u * 255, 120, 60]) })
```

### mesh.toGlb
the parts as a .glb file (bytes): write it and import it with importAssets
```ts
mesh.toGlb([mesh.part(mesh.sphere(), { color: '#3A5FA8' })]) // Uint8Array — fs.writeFileSync('bola.glb', …)
```

### mesh.triangles
triangles of a geometry
```ts
mesh.triangles(g: Geometry)
```
```ts
mesh.triangles(mesh.torusKnot())
```

## brand

### defineBrand
Validates a brand kit (as written in brand.json or by an agent) and fills the defaults: throws a readable error listing every problem. The base defaults to minimal-corporativo; a font given for one role only also sets the roles left out (a brand usually has one family).
```ts
defineBrand(o: unknown): Brand
```
```ts
// a brand kit over a ready-made style (normally loaded from _brands/<id>/brand.json by the CLI/MCP)
const marca = defineBrand({ id: 'minha-marca', name: 'Minha Marca', base: 'ludico-jovem', palette: { background: '#FFF6E5', ink: '#2B1D0E', signature: '#E4572E' } });
const s = style(marca);
project({ name: 'Marca', aspect: '9:16', brand: marca, scenes: [scene('Abertura', 3, [s.title('Suco de verdade', { x: 540, y: 860 })])] });
```

## icons

### icon
`icon.bolt({...})`, `icon.arrowRight({...})`, or `icon.layer('arrow-right', {...})`; plus `icon.items`, `icon.svg`, `icon.names`

### icon.names
os nomes dos ícones (para `icon.layer(nome)`, `icon.items`, `icon.svg`)
```ts
icon.names: ICON_NAMES
```
```ts
icon.names.length
```

### icon.layer
camada vector do ícone `name` centrada em (x, y): size (px, padrão 96), color, stroke (grade de 24; padrão 2), style line|solid + opções de camada
```ts
icon.layer: iconLayer
```
```ts
icon.layer('arrow-right', { x: 540, y: 1400, size: 72, color: '#14161C' })
```

### icon.items
os itens vetoriais do ícone (grupos v.*), centrados em (0,0) — para compor dentro de outro layer.vector
```ts
layer.vector([v.circle(60), v.fill('#3A5FA8'), ...icon.items('check', { size: 64, color: '#ffffff' })], { x: 540, y: 960 })
```

### icon.svg
o ícone como string <svg> (viewBox 0 0 24 24; size, color, stroke, style) — para camadas html
```ts
icon.svg('bell', { size: 32, color: '#ffffff' })
```

### icon.bolt
ícone raio (energia, rapidez) — camada vector; mesmas opções de icon.layer
```ts
icon.bolt(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.bolt({ x: 540, y: 960, size: 96, color: '#FBC751', style: 'solid' })
```

### icon.check
ícone visto (feito, aprovado) — camada vector; mesmas opções de icon.layer
```ts
icon.check(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.check({ x: 540, y: 960, size: 96, color: '#FBC751' })
```

### icon.x
ícone xis (fechar, erro) — camada vector; mesmas opções de icon.layer
```ts
icon.x(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.x({ x: 540, y: 960, size: 96, color: '#FBC751' })
```

### icon.plus
ícone mais (adicionar) — camada vector; mesmas opções de icon.layer
```ts
icon.plus(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.plus({ x: 540, y: 960, size: 96, color: '#FBC751' })
```

### icon.minus
ícone menos (remover) — camada vector; mesmas opções de icon.layer
```ts
icon.minus(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.minus({ x: 540, y: 960, size: 96, color: '#FBC751' })
```

### icon.star
ícone estrela (avaliação, destaque) — camada vector; mesmas opções de icon.layer
```ts
icon.star(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.star({ x: 540, y: 960, size: 96, color: '#FBC751', style: 'solid' })
```

### icon.heart
ícone coração (curtir, favorito) — camada vector; mesmas opções de icon.layer
```ts
icon.heart(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.heart({ x: 540, y: 960, size: 96, color: '#FBC751', style: 'solid' })
```

### icon.arrowRight
ícone seta para a direita (avançar, CTA) — camada vector; mesmas opções de icon.layer
```ts
icon.arrowRight(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.arrowRight({ x: 540, y: 960, size: 96, color: '#FBC751' })
```

### icon.arrowLeft
ícone seta para a esquerda (voltar) — camada vector; mesmas opções de icon.layer
```ts
icon.arrowLeft(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.arrowLeft({ x: 540, y: 960, size: 96, color: '#FBC751' })
```

### icon.arrowUp
ícone seta para cima (subir, crescer) — camada vector; mesmas opções de icon.layer
```ts
icon.arrowUp(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.arrowUp({ x: 540, y: 960, size: 96, color: '#FBC751' })
```

### icon.arrowDown
ícone seta para baixo (baixar, cair) — camada vector; mesmas opções de icon.layer
```ts
icon.arrowDown(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.arrowDown({ x: 540, y: 960, size: 96, color: '#FBC751' })
```

### icon.chevronRight
ícone chevron (próximo, lista) — camada vector; mesmas opções de icon.layer
```ts
icon.chevronRight(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.chevronRight({ x: 540, y: 960, size: 96, color: '#FBC751' })
```

### icon.play
ícone play (vídeo, começar) — camada vector; mesmas opções de icon.layer
```ts
icon.play(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.play({ x: 540, y: 960, size: 96, color: '#FBC751', style: 'solid' })
```

### icon.pause
ícone pausa — camada vector; mesmas opções de icon.layer
```ts
icon.pause(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.pause({ x: 540, y: 960, size: 96, color: '#FBC751' })
```

### icon.bell
ícone sino (notificação) — camada vector; mesmas opções de icon.layer
```ts
icon.bell(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.bell({ x: 540, y: 960, size: 96, color: '#FBC751', style: 'solid' })
```

### icon.lock
ícone cadeado (segurança, privacidade) — camada vector; mesmas opções de icon.layer
```ts
icon.lock(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.lock({ x: 540, y: 960, size: 96, color: '#FBC751' })
```

### icon.clock
ícone relógio (tempo, agenda) — camada vector; mesmas opções de icon.layer
```ts
icon.clock(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.clock({ x: 540, y: 960, size: 96, color: '#FBC751' })
```

### icon.chartUp
ícone gráfico subindo (crescimento, métrica) — camada vector; mesmas opções de icon.layer
```ts
icon.chartUp(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.chartUp({ x: 540, y: 960, size: 96, color: '#FBC751' })
```

### icon.sparkle
ícone brilho (IA, novidade) — camada vector; mesmas opções de icon.layer
```ts
icon.sparkle(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.sparkle({ x: 540, y: 960, size: 96, color: '#FBC751', style: 'solid' })
```

### icon.wifi
ícone wi-fi (status bar, conexão) — camada vector; mesmas opções de icon.layer
```ts
icon.wifi(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.wifi({ x: 540, y: 960, size: 96, color: '#FBC751' })
```

### icon.battery
ícone bateria (status bar) — camada vector; mesmas opções de icon.layer
```ts
icon.battery(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.battery({ x: 540, y: 960, size: 96, color: '#FBC751' })
```

### icon.signal
ícone sinal de celular (status bar) — camada vector; mesmas opções de icon.layer
```ts
icon.signal(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.signal({ x: 540, y: 960, size: 96, color: '#FBC751' })
```

### icon.search
ícone lupa (busca) — camada vector; mesmas opções de icon.layer
```ts
icon.search(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.search({ x: 540, y: 960, size: 96, color: '#FBC751' })
```

### icon.user
ícone pessoa (perfil, conta) — camada vector; mesmas opções de icon.layer
```ts
icon.user(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.user({ x: 540, y: 960, size: 96, color: '#FBC751', style: 'solid' })
```

### icon.home
ícone casa (início) — camada vector; mesmas opções de icon.layer
```ts
icon.home(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.home({ x: 540, y: 960, size: 96, color: '#FBC751' })
```

### icon.mail
ícone envelope (e-mail, mensagem) — camada vector; mesmas opções de icon.layer
```ts
icon.mail(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.mail({ x: 540, y: 960, size: 96, color: '#FBC751' })
```

### icon.calendar
ícone calendário (data, agenda) — camada vector; mesmas opções de icon.layer
```ts
icon.calendar(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.calendar({ x: 540, y: 960, size: 96, color: '#FBC751' })
```

### icon.cart
ícone carrinho (compra) — camada vector; mesmas opções de icon.layer
```ts
icon.cart(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.cart({ x: 540, y: 960, size: 96, color: '#FBC751' })
```

### icon.download
ícone download (baixar, instalar) — camada vector; mesmas opções de icon.layer
```ts
icon.download(o?: IconOptions): LayerSpec
```
Opções: [`IconOptions`](#iconoptions)
```ts
icon.download({ x: 540, y: 960, size: 96, color: '#FBC751' })
```

## Node (`motionlabs/node`): arquivos, assets, render, Lottie e catálogo

### createProject
Creates a project folder (project.json + assets/) with name, aspect, quality, fps, background; `overwrite` replaces an existing one.
```ts
createProject(dir: string, opts: CreateOptions = {}): { dir: string; project: Project }
```
Opções: [`CreateOptions`](#createoptions)
```ts
createProject(dir, { name: 'Lançamento', aspect: '9:16' }) // pasta com project.json + assets/
```

### importAssets
Copies files into `<dir>/assets/` (bytes unchanged, content-addressed) and adds them to project.json. Importing the same content twice returns the existing asset. Fonts: `opts.fontFamily/fontWeight` apply to all the fonts of the call; to give each file its own, pass `{ file, fontFamily, fontWeight }` entries, e.g. importAssets(dir, [{ file: 'Marca-Regular.ttf', fontFamily: 'Marca', fontWeight: 400 }, { file: 'Marca-Bold.ttf', fontFamily: 'Marca', fontWeight: 700 }]).
```ts
importAssets(dirOrFile: string, files: (string | ImportFile)[], opts: ImportOptions = {}): Asset[]
```
Opções: [`ImportOptions`](#importoptions)
```ts
const [logo, song] = importAssets(dir, ['marca/logo.png', 'audio/trilha.mp3']); // copia para assets/, devolve os Asset
project({ name: 'Lançamento', aspect: '9:16', assets: [logo, song], scenes: [scene('Logo', 3, [layer.image(logo, { x: 540, y: 960, width: 600 })])] });
```

### importSvgString
Writes an SVG string as an asset (handy for generated shapes: waves, stickers, icons).
```ts
importSvgString(dirOrFile: string, name: string, svg: string): Asset
```
```ts
importSvgString(dir, 'circulo', '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle cx="50" cy="50" r="40"/></svg>')
```

### importGlb
Writes GLB bytes (e.g. `mesh.toGlb([...])` from the SDK) as a model asset — for 3D models made in code.
 const [joia] = [importGlb(dir, 'joia', mesh.toGlb([mesh.part(mesh.torusKnot(), { color: '#E8B04A', metallic: 1 })]))];
```ts
importGlb(dirOrFile: string, name: string, glb: Uint8Array): Asset
```
```ts
importGlb(dir, 'joia', mesh.toGlb([mesh.part(mesh.torusKnot(), { color: '#E8B04A', metallic: 1, roughness: 0.3 })]))
```

### readProject
Reads and validates project.json (folder or file); throws with the same path-precise messages as `motionlabs validate`.
```ts
readProject(dirOrFile: string): Project
```
```ts
readProject(dir).scenes.map((s) => s.name)
```

### writeProject
Validates and writes a project (from project()) into the folder; assets referenced must have been imported there.
```ts
writeProject(dirOrFile: string, data: unknown, opts: { baseVersion?: string } = {}): Project
```
```ts
writeProject(dir, project({ name: 'Lançamento', aspect: '9:16', scenes: [scene('Abertura', 3, [layer.text('Olá', { x: 540, y: 960 })])] }))
```

### validateProject
Validates project data without touching files: `{ ok: true, project }` or `{ ok: false, issues: [{ path, message }] }`.
```ts
validateProject(data: unknown): { ok: true; project: Project } | { ok: false; issues: ValidationIssue[] }
```
```ts
const r = validateProject(JSON.parse('{"version":1}'));
r.ok ? r.project : r.issues.map((i) => `${i.path}: ${i.message}`); // os mesmos erros de `motionlabs validate`
```

### resolveProjectDir
Accepts a `.motion` folder or a path to its project.json.
```ts
resolveProjectDir(p: string): string
```
```ts
resolveProjectDir('videos/lancamento.motion/project.json') // aceita a pasta ou o project.json
```

### renderStills
Renders frames with the same renderFrame as the export and returns a labelled contact sheet: `renderStills(dir, opts?)` → `{ sheet (PNG Buffer), times, width, height, uniform }` (`uniform`: thumbnails that came out one flat colour, `{ time, color }[]`). Options: `times` (seconds, explicit), `every` (one frame every N s, default 0.5; at most 200 frames) or `cuts` (a strip −0.3 s…+0.5 s every 0.1 s around each cut), `columns` (default 6), `thumbWidth` (px per thumbnail, default 270).
```ts
renderStills(...args: Parameters<typeof renderStillsImpl>): ReturnType<typeof renderStillsImpl>
```
```ts
(await renderStills(dir, { every: 0.5 })).sheet // PNG (Buffer) da folha de quadros
```

### writeStills
renderStills + writes the contact sheet PNG to `outPng` — review it before rendering the video. `writeStills(dir, outPng, { times | every, columns, thumbWidth })` (same options as renderStills); returns the result plus `outPath`.
```ts
async writeStills(dirOrFile: string, outPng: string, opts: StillsOptions = {})
```
```ts
writeStills(dir, 'revisao.png', { times: [0, 1.5, 3] })
```

### renderVideo
Renders the video: `renderVideo(dir, outPath, onProgress?, opts?)`. `onProgress(frame, total, state)` is called while it renders. Options: `format` — `mp4` (default: H.264 + the soundtrack of project.audio), `webm-alpha` (VP9 with transparency), `mov-alpha` (ProRes 4444 with alpha), `png` (sequence in a .zip, or a folder when outPath does not end in .zip) or `gif`; `transparent` (png only: keep the alpha); `gif: { fps (default 15), width (default 480) }`; `concurrency` (parallel render pages; default half the CPU cores, at most 4); `draft: true` (mp4 only: half the resolution and frame rate, fast encode — a preview to check pacing; write it to `<name>.draft.mp4`, never over the final file); `dedup: false` (draw every frame: by default frames identical to the previous one — static stretches decided from the project, without looking at pixels — are written again, and the result says how many in `reused`). In Node the format comes from `format`, not from the extension (the CLI deduces it: .mov → mov-alpha). Returns `{ outPath, frames, durationSec, width, height, seconds, reused, sourceFrames, warnings, loudness? }`. A failed render throws `RenderError` (`.failure.code`, `.phrase`, `.action`: disk_full, file_locked, stalled…); every render writes its meta to `<project>/.motionlabs/renders/`, which `renderStatus` reads. Time (measured on a 4-core machine, default concurrency): ~0.2 s per frame for a 1080×1920 project with text/vectors/HTML/3D, ~0.4 s with bloom/heavy blur, up to ~0.7 s for long HTML + 3D + motion blur projects — a 15 s 9:16 video takes ~1.5–5 min; check `seconds` / `frames` on yours. Call `stopEngine()` at the end of the script.
```ts
renderVideo(...args: Parameters<typeof renderVideoImpl>): ReturnType<typeof renderVideoImpl>
```
```ts
const r = await renderVideo(dir, 'saida.mp4', (f, total) => process.stdout.write(`\r${f}/${total}`), { concurrency: 2 });
for (const w of r.warnings) console.warn(w); // ex.: trilha que ficou de fora do mix
await stopEngine(); // fecha o navegador do motor (senão o script não termina)
r.outPath;
```

### stopEngine
Closes the headless engine (browser + server). Call it at the end of a script that rendered, or Node keeps running.
```ts
async stopEngine()
```
```ts
stopEngine()
```

### renderStatus
Is this video already rendered and up to date? `renderStatus(dir, outPath, { format, transparent?, gif?, draft? })` → `{ state, fingerprint, meta }`. `state` is `current` (the file exists and nothing changed since), `stale` (the project or an asset changed), `gone` (the file disappeared or was replaced), `failed`, `rendering` (a render is in progress, or was interrupted) or `none`. Reads the meta every render leaves in `<project>/.motionlabs/renders/`; no browser, instant. Skip `renderVideo` when it says `current`.
```ts
renderStatus(dir: string, out: string, opts: RenderOpts): { state: RenderState; fingerprint: string; meta: RenderMeta | null }
```
```ts
const { state, meta } = renderStatus(dir, 'exports/lancamento.mp4', { format: 'mp4' });
state === 'current' ? `já renderizado: ${meta?.out}` : `renderize (${state})`; // current | stale | gone | failed | rendering | none
```

### renderFingerprint
The 16-hex fingerprint of what a render would produce: `renderFingerprint(dir, { format, transparent?, gif?, draft? })`. It changes when the project, an asset on disk, the options or the engine change — the same value `renderStatus` compares with the one stored by the last render.
```ts
renderFingerprint(dir: string, opts: RenderOpts): string
```
```ts
renderFingerprint(dir, { format: 'mp4' }) // muda quando o projeto, um asset, as opções ou o motor mudam
```

### vectorLayerFromSvg
A ready vector layer from an SVG file path or SVG text. Import options (`fit`, `center`, `draw`) and layer options (x, y, keys, …) go in the same object; the name defaults to the file name.
```ts
vectorLayerFromSvg(fileOrText: string, o: SvgImportOptions & LayerOptions = {}): LayerSpec
```
Opções: [`SvgImportOptions`](#svgimportoptions), [`LayerOptions`](#layeroptions)
```ts
layer.vector(svgToVectorItems('<svg viewBox="0 0 10 10"><rect width="10" height="10"/></svg>'), { x: 540, y: 960 })
```

### svgToVectorItems
Converts an SVG document to vector items: one group per visible shape (document order = paint order) holding `path` + `fill`/`stroke`. Colors become #rrggbb / #rrggbbaa, linear and radial gradients from <defs> are resolved, the viewBox is applied (1 unit = 1 px of the SVG's width/height) and, by default, the frame center lands on (0,0).
```ts
svgToVectorItems(svg: string, o: SvgImportOptions = {}): VectorItem[]
```
Opções: [`SvgImportOptions`](#svgimportoptions)
```ts
vectorLayerFromSvg('marca/icone.svg', { x: 540, y: 960, fit: { width: 400, height: 400 } })
```

### lottieToScene
A whole scene from a Lottie file (same options; `name` defaults to the file's `nm`).
```ts
lottieToScene(input: unknown, opts: LottieImportOptions & { name?: string } = {}): { scene: Scene; comps: Comp[]; warnings: string[] }
```
Opções: [`LottieImportOptions`](#lottieimportoptions)
```ts
const { scene: s, comps, warnings } = lottieToScene('animacoes/loader.json', { fit: { width: 1080, height: 1920 } });
console.warn(warnings.join('\n'));
project({ name: 'Do Lottie', aspect: '9:16', comps, scenes: [s] });
```

### lottieToLayers
Converts a Lottie animation (object, JSON text or file path) into layers + compositions. Shape layers → `vector` (paint order converted: in Lottie the paint listed first is in front, here a later paint is on top), solids → vector rect, nulls → `null`, precomps → `comp` layers (with time remap; `flattenPrecomps` inlines them instead), masks, track mattes and simple effects (Gaussian Blur, Drop Shadow, Fill, Tint), parenting kept, keyframes → keyframes by path with per-segment cubicBezier/hold easing, frames → seconds.
```ts
lottieToLayers(input: unknown, opts: LottieImportOptions = {}): LottieImport
```
Opções: [`LottieImportOptions`](#lottieimportoptions)
```ts
lottieToLayers('animacoes/icone.json', { fit: { width: 300, height: 300 }, center: [540, 600] }).layers
```

### exportLottie
Writes the Lottie of a project folder. The output extension picks the package: `.json` (images and fonts embedded as data URIs, unless `embedImages: false` → copied to images/ and fonts/ next to it), `.lottie` (dotLottie: zip with manifest + the embedded JSON) or `.zip` (the JSON + images/ + fonts/ as separate files). Default: exports/<name>.json.
```ts
exportLottie(dirOrFile: string, outPath?: string, opts: LottieFileOptions = {}): LottieFileResult
```
```ts
const r = exportLottie(dir, 'exports/lancamento.json'); // imagens e fontes embutidas
r.warnings; // o que não mapeou exatamente (assado, aproximado ou sem equivalente)
```

### projectToLottie
Converts a project (all scenes in sequence, or one) into a Lottie animation.
```ts
projectToLottie(project: Project, opts: LottieExportOptions = {}): LottieExport
```
Opções: [`LottieExportOptions`](#lottieexportoptions)
```ts
projectToLottie(readProject(dir), { background: false }).json // puro (também no navegador)
```

### analyzeAsset
Analyzes an audio asset and writes the JSON next to it. Returns the analysis and the file path.
```ts
analyzeAsset(projectDir: string, asset: Asset, o: AnalyzeOptions = {}): { analysis: AudioAnalysis; file: string }
```
Opções: [`AnalyzeOptions`](#analyzeoptions)
```ts
const [song] = importAssets(dir, ['audio/trilha.mp3']);
const { analysis } = analyzeAsset(dir, song);
analysis.hasBeat ? { bpm: analysis.bpm, offset: analysis.offset, beatsPerBar: analysis.beatsPerBar } : null;
```

### readAnalysis
The saved analysis of an asset, or null when it was never analyzed.
```ts
readAnalysis(projectDir: string, asset: Pick<Asset, 'relativePath'>): AudioAnalysis | null
```
```ts
readAnalysis(dir, readProject(dir).assets.find((a) => a.type === 'audio')!)?.envelope
```

### synthBeat
Generates a synthetic groove (kick/hat/bass/pad) at `bpm` — mono samples for tests and demos (encode with encodeWav).
```ts
synthBeat(o: BeatSynthOptions = {}): { samples: Float32Array; sampleRate: number }
```
Opções: [`BeatSynthOptions`](#beatsynthoptions)
```ts
synthBeat({ bpm: 124, seconds: 8, offset: 0.3 }) // { samples, sampleRate } — um groove de teste
```

### encodeWav
16-bit PCM WAV bytes from mono samples in [-1, 1] (for tests, demos and generated sounds).
```ts
encodeWav(samples: Float32Array, sampleRate: number): Uint8Array
```
```ts
const { samples, sampleRate } = synthBeat({ bpm: 120, seconds: 4 });
encodeWav(samples, sampleRate); // bytes de um .wav (grave com fs.writeFileSync e importe)
```

### musicAsset
Synthesized soundtrack, license-free and deterministic: `musicAsset(dir, { style, bpm?, key?, seed?, duration? })` writes the WAV into assets/ and ADDS it to the saved project.json (a `role: "music"` clip replacing an earlier generated one, `settings.beat` with the exact grid, `settings.loudness: -14` if unset, markers "drop"/"final"); `add: false` only imports. Styles: lofi, tech, corporate, trap, cinematic. Returns `{ asset, clip, music: { bpm, drop, resolveAt, sections, lufs } }`. It reads and rewrites project.json: call it AFTER writeProject (a later writeProject of an older project object drops the soundtrack).
```ts
musicAsset(dirOrFile: string, o: MusicAssetOptions = {}): MusicAssetResult
```
```ts
musicAsset(dir, { style: 'tech', seed: 3 }).music // { bpm: 124, drop, resolveAt, … } + clip, beat grid, markers
```

### sfxAsset
A synthesized sound effect: `sfxAsset(dir, kind, { at?, duration?, brightness?, pitch?, seed?, volume? })` — kinds whoosh, swoosh, pop, click, riser, impact, ding. With `at`, it is added to the saved project as an sfx clip with alignPeak (its loudest moment lands on `at`). Out-of-range values are refused, not clamped: a duration outside the range of its kind, brightness outside 0–1, pitch beyond ±24 semitones, `at` past the end of the video. Call it AFTER writeProject, like musicAsset.
```ts
sfxAsset(dirOrFile: string, kind: SfxKind, o: SfxAssetOptions = {}): SfxAssetResult
```
Opções: [`SfxAssetOptions`](#sfxassetoptions)
```ts
sfxAsset(dir, 'impact', { at: 13.5, brightness: 0.3 }) // one more: the logo lands on the final chord
```

### beatCuts
Moves the scene cuts onto `settings.beat` (set it first, e.g. with musicAsset): `beatCuts(dir, { apply: true, every?: "beat" | "half" | "bar" })`; the total duration stays the same. Without `apply` it only returns the plan (`cuts`, and `durations: [{ scene, from, to }]` for the scenes whose length changes — a shorter scene may need its reading times checked). Works on the saved project: after writeProject and musicAsset, before sfxForTransitions; if the script keeps editing the project object, readProject it again afterwards.
```ts
beatCuts(dirOrFile: string, o: BeatCutOptions & { apply?: boolean } = {}): BeatCutsResult
```
```ts
beatCuts(dir, { apply: true }).cuts // scene cuts moved onto the beat (same total duration)
```

### sfxForTransitions
Sound that follows the picture: a whoosh/swoosh on every transition with a cover and a click on every cursor click, without duplicating clips already there (`dryRun: true` only plans). Works on the saved project — the guide's order is musicAsset → beatCuts({ apply: true }) → sfxForTransitions.
```ts
sfxForTransitions(dirOrFile: string, o: TransitionSfxOptions = {}): TransitionSfxResult
```
```ts
sfxForTransitions(dir).add.length // whooshes on the covers, clicks on the touches
```

### applyRecipe
Applies a recipe to a project in place. Throws RecipeError with a readable message for unknown ids, bad params or a missing/unsupported target layer. Validate/save with writeProject afterwards.
```ts
applyRecipe(project: Project, id: string, rawParams: unknown = {}, o: ApplyOptions = {}): ApplyResult
```
Opções: [`ApplyOptions`](#applyoptions)
```ts
// receitas do catálogo no próprio script (rodar de novo recria tudo; `motionlabs apply` no arquivo salvo se perderia)
const p = project({ name: 'Lançamento', aspect: '9:16', scenes: [scene('Abertura', 3, [layer.text('NOVO', { id: 'titulo', x: 540, y: 960, size: 160 })])] });
applyRecipe(p, 'rise-mask', {}, { layer: 'titulo' });
writeProject(dir, p);
```

### searchCatalog
Recipes matching every word of `query` (accents ignored), best first: a word found in the id, name, tags or category counts 3, in the description 1. Optionally filtered by category/energy.
```ts
searchCatalog(o: { query?: string; category?: Category; energy?: Energy } = {}): RecipeSummary[]
```
```ts
searchCatalog({ query: 'glitch', category: 'entrada' }).map((r) => r.id)
```

### getRecipe
One catalog recipe by id (or undefined): description, category, params with defaults.
```ts
getRecipe(id: string): Recipe | undefined
```
```ts
getRecipe('rise-mask')?.description
```

### reframeDir
Reframes the project in `dirOrFile` to `aspect` and writes it (see the module comment).
```ts
reframeDir(dirOrFile: string, aspect: string, o: ReframeDirOptions = {}): ReframeResult
```
Opções: [`ReframeDirOptions`](#reframediroptions)
```ts
reframeDir(dir, '16:9').report.scenes.map((s) => `${s.scene}: escala ${s.scale}`)
```

### reframeProject
Reframes a project to width × height in place (see the module comment).
```ts
reframeProject(p: Project, width: number, height: number, opts: ReframeOptions = {}): ReframeReport
```
Opções: [`ReframeOptions`](#reframeoptions)
```ts
const p = readProject(dir);
const report = reframeProject(p, 1080, 1080); // in memory: fundos cobrem o quadro novo, conteúdo na área segura
{ project: p, report };
```

### checkVideo
Checks every frame of an exported MP4 with ffmpeg only (no vision model): `checkVideo(file, { dir?, start?, end? })` → `{ tier: "ok" | "note" | "fix", events: [{ check, tier, at, end?, message, fix }], ran, skipped, loudness?, duration, frames, seconds }`. Checks: vazio (flat-colour frame), congelado (image still > 1.5 s), nada-novo (2.5 s that barely change), salto (1-frame pop outside a cut), jitter (3+ jumps in 0.5 s), flicker, av-offset and loudness (only with sound), cortes (all cuts dry). With `dir` (the project folder) it knows the scene cuts: events fully inside ±0.6 s of a scene start (vazio only up to 1.2 s) drop to "note (transição)", freezes stay "note", and an MP4 older than project.json is flagged. Without `dir` it is strict and says it does not know the cuts. `start`/`end` (s) limit long videos (up to 120 s per call). Throws a pt-BR message when ffmpeg is missing. `formatVideoCheck(result)` prints it; render_video already runs it.
```ts
async checkVideo(file: string, o: { dir?: string; start?: number; end?: number } = {}): Promise<VideoCheckResult>
```
```ts
const r = await checkVideo(`${dir}/exports/lancamento.mp4`, { dir }); // dir: knows the cuts and whether the MP4 is stale
r.tier === 'fix' ? r.events.filter((e) => e.tier === 'fix').map((e) => `${e.at}s ${e.check}: ${e.fix}`) : formatVideoCheck(r);
```

### measureLayer
Where a layer is at one film time, from the model and the render's own geometry (parents, scene camera, 3D projection), no pixels and no render: `measureLayer(project, { layer, at })` → `{ scene, layerId, layerName, type, at, localTime, active, box: { x0, y0, x1, y1, w, h, cx, cy }, inside (0–1 of the box in frame), opacity, rotation, color?, font?: { family, weight, size, screenSize, measured } }`. `layer` is an id or a name; `at` is in film seconds. `font.screenSize` is the size after camera zoom and parents; `measured: false` = the font is not bundled and the width is a 0.58 em guess. Throws (pt-BR) when the layer is only in other scenes ("está nas cenas 1, 3"), does not exist (with a suggestion) or only lives inside a composition. `formatMeasure(m)` prints one line.
```ts
measureLayer(project: Project, q: { layer: string; at: number }): LayerMeasure
```
```ts
const m = measureLayer(readProject(dir), { layer: 'Título', at: 1.5 });
{ line: formatMeasure(m), inFrame: m.inside, screenFont: m.font?.screenSize };
```

### checkMotionSpec
Checks the director's `motion-spec.json` against a project: `checkMotionSpec(project, spec)` → `[{ id, kind, state: "pass" | "fail" | "unverified", detail, fix?, time? }]`. `spec` is `{ checks: [...] }`, each item with one of `appearsBy { layer, t }`, `before { layer, other }`, `staysInFrame { layer, start?, end? }` or `keepsMoving { start, end, layer?, maxStill? }` (film seconds; layers by id or name; "on screen" = opacity > 0.5 and at least 50% of the box in frame). "unverified" = what the JSON cannot show (a layer inside a composition or component, what a procedural draws). Read and validate the file with `parseMotionSpec(JSON.parse(text))`; lintProject already reads `<dir>/motion-spec.json` and turns failures into the `motion-spec` rule.
```ts
checkMotionSpec(project: Project, spec: MotionSpec, thresholds?: Partial<LintThresholds>): SpecResult[]
```
```ts
const parsed = parseMotionSpec({ checks: [{ id: 'logo-cedo', appearsBy: { layer: 'Logo', t: 1.5 } }, { keepsMoving: { start: 0, end: 10, maxStill: 1 } }] });
'spec' in parsed ? checkMotionSpec(readProject(dir), parsed.spec).map((r) => `${r.id}: ${r.state} — ${r.detail}`) : parsed.error;
```

### lintWithMemory
Compares a lint run with the previous one of the same tool and saves the new state in `<dir>/.motionlabs/lint-last.json` (`"review"` → review-last.json): `lintWithMemory(dir, project, issues, scope, lint, tool = "lint")` → `{ previous: "none" | "other-scope" | "unreadable" | "ok", added, unchanged, resolved: [{ rule, count, targets }], round: { added, before } | null }`. `scope = lintScope({ rules, pixels })` — a different scope means no comparison; `lint(project)` re-runs the lint on the project as it was at the start of the agent's last round (project_history) to say how many warnings the round added. Never throws. `formatLintDelta(delta)` prints "Desde a última checagem: …" + "RESOLVED rule: n [targets]"; `formatLintGrouped` prints the report grouped by rule. Used by project_lint, project_review and the CLI.
```ts
lintWithMemory(dir: string, project: Project, issues: LintIssue[], scope: string, lint: (p: Project) => LintIssue[], tool: LintTool = 'lint'): LintDelta
```
```ts
const p = readProject(dir);
const lint = (x: typeof p) => finalizeIssues(lintProject(x, { dir }), {});
const issues = lint(p);
formatLintDelta(lintWithMemory(dir, p, issues, lintScope({}), lint));
```

### createBrand
Creates (or with `overwrite` replaces) a kit from a definition whose file paths are relative to `from` (default: the current folder — or the folder of the definition file). The files are copied into the kit.
```ts
createBrand(def: BrandKit, o: { root?: string; overwrite?: boolean; from?: string } = {}): { brand: BrandKit; dir: string }
```
```ts
createBrand({ id: 'minha-marca', name: 'Minha Marca', base: 'premium-suave', palette: { signature: '#2F4C34', accent: '#FBC751' },
    files: { logo: 'marca/logo.svg' }, tone: 'Leve e simpática.' }, { from: '.' })
```

### applyBrand
Applies a kit to a project: imports its files into assets/ (fonts as font assets with their family/weight) and embeds the brand in project.brand with the asset ids; settings.brand = the kit id. `background`: also set the project background from the brand palette (for a new project).
```ts
applyBrand(projectDir: string, idOrPath: string, o: { root?: string; background?: boolean } = {})
```
```ts
applyBrand(dir, 'minha-marca', { background: true }).assets.logo // logo/produto/fontes em assets/ + project.brand
```

### listBrands
every kit under the root (folders with a brand.json), by id
```ts
listBrands(root?: string): BrandKit[]
```
```ts
listBrands().map((b) => `${b.id}: ${b.name}`)
```

### readBrand
a kit by id (or the path of a brand.json / kit folder)
```ts
readBrand(idOrPath: string, root?: string): { brand: BrandKit; dir: string }
```
```ts
readBrand('minha-marca').brand.palette
```

### updateBrand
merges `patch` into a kit: fonts/palette by role, files replaced (and copied in), the rest replaced
```ts
updateBrand(id: string, patch: Partial<BrandKit>, o: { root?: string; from?: string } = {}): { brand: BrandKit; dir: string }
```
```ts
updateBrand('minha-marca', { palette: { accent: '#B7C26A' } }).brand.palette // mescla por papel
```

## Opções

### PathPoint

| opção | tipo | descrição |
|---|---|---|
| `time` | `number` | seconds, relative to the layer start |
| `x` | `number` |  |
| `y` | `number` |  |
| `inX?` | `number` | bezier tangents relative to the point, in px (default 0 = straight segments) |
| `inY?` | `number` |  |
| `outX?` | `number` |  |
| `outY?` | `number` |  |
| `easing?` | `Easing` | speed along the segment towards the NEXT point (default easeInOut) |

### LayerOptions

| opção | tipo | descrição |
|---|---|---|
| `id?` | `string` | explicit id, so other layers can reference it (parent, expr.link); default: generated |
| `name?` | `string` |  |
| `x?` | `number` |  |
| `y?` | `number` |  |
| `start?` | `number` | seconds from the scene start (default 0) |
| `duration?` | `number` | seconds (default: until the scene ends) |
| `fromEnd?` | `number` | place the layer so it ENDS this many seconds before the scene ends (useful for transitions) |
| `anchorX?` | `number` |  |
| `anchorY?` | `number` |  |
| `scale?` | `number` |  |
| `scaleX?` | `number` |  |
| `scaleY?` | `number` |  |
| `rotation?` | `number` |  |
| `rotationX?` | `number` | 3D tilt (degrees) around the horizontal axis — positive values bring the top edge closer (the bottom goes away). Makes the layer a 3D plane |
| `rotationY?` | `number` | 3D turn (degrees) around the vertical axis — positive values bring the right edge closer (the left goes away) |
| `z?` | `number` | depth in px: + farther (smaller, toward the center), − closer. Perspective: project({ perspective }) |
| `opacity?` | `number` |  |
| `visible?` | `boolean` |  |
| `locked?` | `boolean` |  |
| `keys?` | `KeyMap` |  |
| `parent?` | `LayerRef` | layer of the same scene whose position/rotation/scale this one inherits (opacity is not inherited) |
| `lag?` | `number` | Follow the parent pose this many seconds late (>= 0); own animation and camera stay current. |
| `blend?` | `BlendMode` | how the layer mixes with what is behind it |
| `expressions?` | `Record<string, Expression \| Expression[]>` | expressions by property path, e.g. { rotation: expr.wiggle(1, 8), y: [expr.loop(), expr.oscillate(0.5, 10)] } |
| `motionPath?` | `MotionPath` | curved trajectory (see `path` / `path.smooth`); replaces x/y |
| `effects?` | `Effect[]` | effects applied in order (see `fx.*`); animate with "effects.<name>.<field>" |
| `masks?` | `Mask[]` | masks in the layer's local space (see `mask.*`); animate with "masks.<name>.<field>" |
| `matte?` | `{ layer: LayerRef` | track matte: show this layer only where `layer` (same scene) is opaque (alpha) or bright (luma) |
| `motionBlur?` | `boolean` | blur along the movement (settings.shutterAngle / motionBlurSamples) |
| `parallax?` | `number` | how much the scene camera (layer.camera) moves this layer: 1 = fully (default), 0 = fixed on screen (HUD, captions), 0.3 = far background, 1.5 = foreground |

### TextOptions
Inclui também tudo de [`LayerOptions`](#layeroptions).

| opção | tipo | descrição |
|---|---|---|
| `size?` | `number` | font size in px (the line height follows: lineHeight × size) |
| `font?` | `string` | font family. Bundled (no import needed): Inter, Anton, Bebas Neue, Archivo Black, Oswald, Space Grotesk, Playfair Display, DM Serif Display, Unbounded, JetBrains Mono — or the family of a font imported with importAssets. A weight the family does not have snaps to the nearest one it has. |
| `weight?` | `number` | 100–900 (Anton/Bebas Neue/Archivo Black/DM Serif Display only have 400) |
| `color?` | `string` |  |
| `lineHeight?` | `number` |  |
| `letterSpacing?` | `number` |  |
| `align?` | `'left' \| 'center' \| 'right'` |  |
| `animate?` | `TextAnimatorInput \| TextAnimator \| null` | letter / word / line animation (see textAnim). A hand-written animator may leave defaulted fields out: unit "letter", order "forward", seed 1, clip false, no in/out; a phase written in part rests at x/y 0, scale 1, rotation 0 and starts/ends at opacity 0 (delay 0, duration 0.5, stagger 0.03, easing expoOut in / expoIn out). Only the exit: `animate: { out: textAnim.exitUp() }` or `animate: { unit: 'word', out: { y: -1, duration: 0.4 } }` |
| `onPath?` | `{ path: BezierPathData` | text on a path (letters on the curve, rotated to it): `path` in the layer's local space ((0,0) = layer position), e.g. v.shape.circle(300) or v.shape.points([...], { smooth: 1 }); `offset` (px, animatable as "props.onPath.offset") |
| `fit?` | `true \| { width?: number` | keep it inside a width: the size shrinks (never grows) until the longest line fits, measured with the font's real widths — `true` = 90% of the frame (or comp) width, `{ width, minSize }` for your own. Use it for names/titles that may get longer (a client's brand): the text keeps fitting when it changes. |
| `box?` | `'line' \| 'ink'` | what x/y (through anchorX/anchorY) hold: 'line' (default) = the advance box; 'ink' = the painted glyphs, so anchor: 'left' puts the first letter's ink exactly on x and the vertical center is what you see |
| `anchor?` | `'left' \| 'center' \| 'right'` | horizontal anchor shortcut: 'left' = x is the text's left edge (anchorX 0), 'right' = its right edge (1) |

### ShapeOptions
Inclui também tudo de [`LayerOptions`](#layeroptions).

| opção | tipo | descrição |
|---|---|---|
| `width` | `number` | width in px (the box is centered on x/y with the default anchors); animate with "props.width" |
| `height` | `number` | height in px; animate with "props.height" |
| `color?` | `string` | fill color, hex (#RRGGBB or #RRGGBBAA; default white); animate with "color" |
| `radius?` | `number` | corner radius in px (rect only; height / 2 = pill); default 0 |
| `stroke?` | `string` | outline color, hex (drawn only with strokeWidth > 0; default white) |
| `strokeWidth?` | `number` | outline width in px, centered on the edge (half falls outside the box); default 0 = no outline |

### ImageOptions
Inclui também tudo de [`LayerOptions`](#layeroptions).

| opção | tipo | descrição |
|---|---|---|
| `width?` | `number` | drawn size; give one of width/height to keep the asset's aspect ratio (needs an Asset object) |
| `height?` | `number` |  |
| `cover?` | `{ width: number` | cover the given box (e.g. full frame) keeping the aspect ratio |

### CursorOptions
Inclui também tudo de [`LayerOptions`](#layeroptions).

| opção | tipo | descrição |
|---|---|---|
| `points` | `{ time: number` | The path, times local to the layer. The cursor is visible from the layer's `start`, resting on the first point until its time: to have it appear when it starts moving, set `start` to that moment (points from 0) or fade it in (`keys: motion.fadeIn(firstPointTime - 0.2, 0.2)`). |
| `clicks?` | `number[]` |  |
| `size?` | `number` |  |
| `color?` | `string` |  |
| `rippleColor?` | `string` |  |
| `style?` | `'arrow' \| 'dot' \| 'touch'` |  |
| `smoothing?` | `boolean` |  |

### CameraOptions
Inclui também tudo de [`LayerOptions`](#layeroptions).

| opção | tipo | descrição |
|---|---|---|
| `mode?` | `'2d' \| '3d'` | 2D by default; supplying a 3D option/key enables 3D unless mode is explicit. |
| `fov?` | `number` | Horizontal field of view in degrees (1..179; default 40). |
| `orbitX?` | `number` | Orbit around x/y/z, degrees. |
| `orbitY?` | `number` |  |
| `dolly?` | `number` | Pixels toward the target; negative moves away. |
| `zoom?` | `number` | zoom factor (2 = 2× closer); animate with keys.zoom (or keys.scale) |

### NullOptions
Inclui também tudo de [`LayerOptions`](#layeroptions).

| opção | tipo | descrição |
|---|---|---|
| `size?` | `number` | size of the invisible handle shown in the editor, px |

### HtmlOptions
Inclui também tudo de [`LayerOptions`](#layeroptions).

| opção | tipo | descrição |
|---|---|---|
| `width` | `number` | box in px (CSS px = layer px) |
| `height` | `number` |  |
| `css?` | `string` | styles for the markup (no scripts; CSS animations/transitions are switched off — animate with vars) |
| `vars?` | `Record<string, number \| string>` | animatable values: each reaches the markup as a CSS custom property (`var(--progress)`) and as `{{progress}}` text; keyframe them with keys: { 'props.vars.progress': [kf(0, 0), kf(1, 100)] } |

### ModelOptions
Inclui também tudo de [`LayerOptions`](#layeroptions).

| opção | tipo | descrição |
|---|---|---|
| `width?` | `number` | the box the model is fitted into, px (default: a square of `size`) |
| `height?` | `number` |  |
| `size?` | `number` | square box side when width/height are not given (default 600) |
| `fit?` | `'contain' \| 'cover' \| 'none'` | contain (default: the whole model fits the box), cover (fills it), none (1 model unit = 1 px) |
| `ambient?` | `number` | hemispheric ambient light: strength (default 0.45), color from above and from below |
| `skyColor?` | `string` |  |
| `groundColor?` | `string` |  |
| `lights?` | `{ id?: string` | directional lights (max 4; default a warm key from the upper left and a cool fill from the right). azimuth: where the light comes from, 0 = the camera side, 90 = right, −90 = left; elevation: 90 = above. Animate with keys: { 'props.lights.key.intensity': [...] } (ids default to key, fill, light3, light4) |
| `rim?` | `number` | edge light at grazing angles: strength (default 0.25), color, falloff exponent (default 3) |
| `rimColor?` | `string` |  |
| `rimPower?` | `number` |  |
| `specular?` | `number` | highlight strength (default 1) and overall light multiplier (default 1) |
| `exposure?` | `number` |  |
| `cull?` | `boolean` | hide faces seen from behind (default true) |
| `flatShading?` | `boolean` | facets instead of smooth shading |
| `color?` | `string` | built-in shapes (layer.model({ shape: 'frasco' })): body color, accent color (cap, lid, band, stone), finish |
| `accentColor?` | `string` |  |
| `finish?` | `'brilhante' \| 'fosco' \| 'metal'` |  |
| `screen?` | `Comp \| string` | shape 'celular': the composition shown LIVE on the screen (564×1204 fills it; its time 0 = the layer start, looping), rendered every frame at the size the screen shows. List it in project({ comps }) |

### VideoOptions
Inclui também tudo de [`ImageOptions`](#imageoptions).

| opção | tipo | descrição |
|---|---|---|
| `trimIn?` | `number` | seconds skipped at the start of the clip (default 0) |
| `rate?` | `number` | playback rate (default 1; 0.5 = slow motion) |
| `loop?` | `boolean` | repeat the trimmed clip (default false) |
| `volume?` | `number` | gain of the clip's audio in the export (default 1) |
| `muted?` | `boolean` | leave the clip's audio out of the export |
| `timeRemap?` | `Keyframe[]` | time remap: keyframes of the source time in seconds (freeze, slow-mo, reverse); its audio is not mixed |

### CompLayerOptions
Inclui também tudo de [`LayerOptions`](#layeroptions).

| opção | tipo | descrição |
|---|---|---|
| `width?` | `number` | drawn size (default: the composition size) |
| `height?` | `number` |  |
| `speed?` | `number` | playback speed (default 1); ignored while time is remapped |
| `loop?` | `boolean` | repeat after the composition ends (default true) |
| `timeRemap?` | `Keyframe[]` | time remap: keyframes of the composition time in seconds, e.g. [kf(0, 0), kf(1, 2, ease.inOut)] (freeze, slow-mo, reverse) |

### ProjectOptions

| opção | tipo | descrição |
|---|---|---|
| `name` | `string` |  |
| `aspect?` | `Exclude<Aspect, 'custom'>` |  |
| `quality?` | `number` | 1 = 1080-based, 2 = 4K |
| `width?` | `number` |  |
| `height?` | `number` |  |
| `fps?` | `number` |  |
| `background?` | `string` |  |
| `scenes` | `Scene[]` |  |
| `assets?` | `Asset[]` |  |
| `comps?` | `Comp[]` | compositions drawn by `layer.comp` (see `comp`) |
| `procedurals?` | `ProceduralDef[]` | procedurals defined for this project (see `defineProcedural`) |
| `components?` | `ComponentDef[]` | components defined for this project (see `defineComponent`) |
| `audio?` | `AudioClip[]` | soundtrack clips (see `audioTrack`) — played in the editor and mixed into the MP4 |
| `beat?` | `{ bpm: number` | beat grid (see `beat`, `onBeats`, `beatPulse`); `motionlabs audio analyze --set-beat` finds it |
| `markers?` | `{ time: number` | named points in project time |
| `style?` | `string` | ready-made style (src/styles: tech-ousado, premium-suave, varejo-energetico, editorial-elegante, ludico-jovem, minimal-corporativo): saved in settings.style; the background follows it when not given, recipes applied to the project take its colors and fonts for the params you leave out, and `style(id)` gives title/body/label helpers |
| `brand?` | `Brand & { assets?: BrandAssets }` | brand kit (`defineBrand({...})` or a brand.json): its fonts, colors and "never" over its base style, embedded in project.brand. `assets` maps its logo/product to asset ids in `assets` (recipes then fill `logo`/the product on their own). Precedence: explicit > brand > style > engine — with both, the brand wins over `style`. |
| `shutterAngle?` | `number` |  |
| `autoMotionBlur?` | `boolean` | motion blur only on the layers moving fast in each frame (settings.autoMotionBlur) |
| `perspective?` | `number` | focal length (px) for 3D layers (rotationX/rotationY/z): smaller = stronger perspective; default ≈ 1.39 × width |
| `motionBlurSamples?` | `number` |  |
| `grade?` | `{ exposure?: number` | color grade of the whole frame: `{ exposure, contrast, saturation, temperature, lut, lutAmount }` — `lut` is the id of an imported `.cube` asset (importAssets / `motionlabs assets <pasta> filme.cube`). See "Gradação de cor" in the guide. |
| `audioMix?` | `{ ducking?: { amount?: number` | soundtrack mix: `ducking` lowers the music (audioTrack role "music") while voice/sfx clips play — `{ ducking: {} }` uses −10 dB, attack 0.08 s, release 0.35 s; `{ ducking: { amount: -14 } }` goes deeper |
| `loudness?` | `number \| null` | loudness target of the exported audio in LUFS (e.g. −14 for Reels/YouTube; two-pass loudnorm). Default: as mixed |
| `hook?` | `{ mustShow: string[]` | what the briefing asks to see in the hook: layer names (or ids) that must be whole on screen by `by` s (default 1.5) — the lint rule hook-missing checks it. Ex.: `hook: { mustShow: ['Celular na mão', 'Título'] }` |
| `variables?` | `VariableDecl[] \| Record<string, Variable>` | variables (o vídeo como modelo): `variables: [variable('preco', { type: 'text', value: 'R$ 49' })]` (ou um objeto nome → definição); use `vref('preco')` ("{{var.preco}}") em textos, html e props em string (cor, id de asset, fonte). Ver guide variaveis. |

### VariableDecl
A declared variable (what `variable(name, def)` returns): `ref` is the placeholder to write in layers.
Inclui também tudo de `Variable`.

| opção | tipo | descrição |
|---|---|---|
| `name` | `string` |  |
| `ref` | `string` | "{{var.<name>}}" |

### DrawOptions

| opção | tipo | descrição |
|---|---|---|
| `at?` | `number` | start time, s relative to the layer (default 0) |
| `duration?` | `number` | default 0.8 s |
| `easing?` | `Easing` | default expoOut |
| `from?` | `number` | trim end at the start of the animation, % (default 0) |
| `to?` | `number` | trim end at the end of the animation, % (default 100) |

### GroupTransform
Inclui também tudo de [`Named`](#named).

| opção | tipo | descrição |
|---|---|---|
| `x?` | `number` |  |
| `y?` | `number` |  |
| `anchorX?` | `number` |  |
| `anchorY?` | `number` |  |
| `scale?` | `number` |  |
| `scaleX?` | `number` |  |
| `scaleY?` | `number` |  |
| `rotation?` | `number` | degrees |
| `opacity?` | `number` |  |

### Named
Common options: explicit name, hidden, and keyframes by field ({ radius: [kf(0, 40), kf(0.6, 0)] }).

| opção | tipo | descrição |
|---|---|---|
| `name?` | `string` |  |
| `hidden?` | `boolean` |  |
| `keys?` | `Record<string, Keyframe[]>` |  |

### ProceduralLayerOptions
Inclui também tudo de [`LayerOptions`](#layeroptions).

| opção | tipo | descrição |
|---|---|---|
| `width` | `number` | drawing area (the code draws in 0..width × 0..height, centered on the layer position) |
| `height` | `number` |  |
| `params?` | `Record<string, unknown>` | parameter values; missing ones take the procedural's defaults. Animate numbers/colors with "props.params.<name>" |
| `seed?` | `number` | random seed (default 1): same seed, same result |
| `clip?` | `boolean` | clip drawing to the area (default false) |
| `speed?` | `number` | time speed (default 1); ignored while `timeRemap` is set |
| `timeRemap?` | `Keyframe[]` | time remap: keyframes of the procedural time in seconds (freeze, slow motion, reverse) |

### ProceduralDefinition

| opção | tipo | descrição |
|---|---|---|
| `description?` | `string` |  |
| `params?` | `Record<string, ParamSpec>` |  |
| `code` | `string \| DrawFn \| { draw?: DrawFn` | The code: a JS source string (an expression evaluating to { draw } / { generate }), a function (= draw), or an object with `draw(ctx, a)` / `generate(a)` methods. Functions are serialized with toString(), so they must not use variables from outside (pass values through params). |

### ComponentLayerOptions
Inclui também tudo de [`LayerOptions`](#layeroptions).

| opção | tipo | descrição |
|---|---|---|
| `params?` | `Record<string, unknown>` | parameter values (missing ones take the defaults); animate numbers/colors with "props.params.<name>" |
| `width?` | `number` | drawn size (default: the component's own size) |
| `height?` | `number` |  |

### ComponentDefinition

| opção | tipo | descrição |
|---|---|---|
| `description?` | `string` |  |
| `params?` | `Record<string, ParamSpec>` |  |
| `width` | `number` | design size (px) and duration (s) |
| `height` | `number` |  |
| `duration` | `number` |  |
| `protectIn?` | `number` | seconds at the start/end that keep their timing when an instance is stretched (entrances/exits) |
| `protectOut?` | `number` |  |
| `layers` | `(LayerSpec \| Record<string, unknown>)[]` | layers in component coordinates ((0,0) = top-left) and time; strings may hold "{{params.x}}" |

### BeatGrid

| opção | tipo | descrição |
|---|---|---|
| `bpm` | `number` |  |
| `offset?` | `number` | seconds of beat 0 |
| `beatsPerBar?` | `number` |  |

### OnBeatsOptions

| opção | tipo | descrição |
|---|---|---|
| `from?` | `number` | project seconds (default 0) |
| `to` | `number` | project seconds (required) |
| `every?` | `number` | every N beats (default 1; 0.5 = eighths; beatsPerBar = once per bar) |
| `only?` | `number[]` | only these beats inside the bar, 0-based (e.g. [0, 2] = beats 1 and 3) |
| `nudge?` | `number` | seconds added to every time (negative = anticipate, a classic "hit a frame early") |
| `layerStart?` | `number` | subtract the layer start so the times can be used as keyframe times |

### BeatPulseOptions
Inclui também tudo de [`OnBeatsOptions`](#onbeatsoptions).

| opção | tipo | descrição |
|---|---|---|
| `base?` | `number` | resting value (default 1 — e.g. scale) |
| `peak?` | `number` | value on the beat (default 1.12) |
| `decay?` | `number` | seconds to fall back to `base` (default 40% of a beat) |
| `prop?` | `string` | property path the keys are for (default "scale") |

### AudioTrackOptions

| opção | tipo | descrição |
|---|---|---|
| `start?` | `number` | project second where it starts (default 0) |
| `offset?` | `number` | trim: seconds skipped at the beginning of the file |
| `duration?` | `number` | seconds to play (default: until the file or the project ends) |
| `volume?` | `number` | linear gain (1 = original) |
| `fadeIn?` | `number` |  |
| `fadeOut?` | `number` |  |
| `role?` | `'music' \| 'voice' \| 'sfx'` | for the mix: "music" (default) ducks under "voice" and "sfx" when project({ audioMix: { ducking: {} } }) |
| `keys?` | `{ volume?: Keyframe[] }` | animated volume, in seconds of the clip (0 = when it starts playing): `keys: { volume: [kf(0, 0.2), kf(3, 1)] }` — same keyframes/easing as layers; replaces `volume` |
| `alignPeak?` | `boolean` | sfx: play it so its loudest moment lands exactly on `start` (a whoosh/hit on the cut) |

### EditResult

| opção | tipo | descrição |
|---|---|---|
| `notes` | `string[]` |  |

### SplitOptions

| opção | tipo | descrição |
|---|---|---|
| `id?` | `string` | id of the second part (default: "<id>_2"; scene/project helpers pick a free one) |
| `keyId?` | `(old: string) => string` | new ids for the keyframes/points copied into the second part (default: "<id>_2") |

### TransitionOptions

| opção | tipo | descrição |
|---|---|---|
| `kind?` | `ClipTransition` |  |
| `duration?` | `number` | seconds (default 0.5; whip 0.4) |
| `color?` | `string` | dip: color of the dip (default black) |
| `width?` | `number` | frame size (dip covers the frame; whip travels one frame width) |
| `height?` | `number` |  |
| `dipId?` | `string` | id of the dip layer (default: generated) |

### SequenceOptions

| opção | tipo | descrição |
|---|---|---|
| `start?` | `number` | start of the first clip (scene seconds, default 0) |
| `transition?` | `ClipTransition` | how each clip enters the next (default 'cut') |
| `duration?` | `number` | transition length (s) |
| `color?` | `string` | dip color |
| `width?` | `number` | frame size (dip / whip) |
| `height?` | `number` |  |

### QueryHit

| opção | tipo | descrição |
|---|---|---|
| `scene` | `number` |  |
| `sceneName` | `string` |  |
| `layerId` | `string` |  |
| `layerName` | `string` |  |
| `type` | `string` |  |
| `filmStart` | `number` | segundos do filme em que a camada entra e sai (cortada pelo fim da cena) |
| `filmEnd` | `number` |  |
| `localStart` | `number` | segundos dentro da cena em que a camada entra |
| `animating` | `{ prop: string` | props com keyframes cujo intervalo [primeiro, último] cruza a janela pedida, em segundos do filme |
| `path` | `string` |  |

### TimelineQuery

| opção | tipo | descrição |
|---|---|---|
| `at?` | `number` |  |
| `from?` | `number` |  |
| `to?` | `number` |  |
| `layer?` | `string` |  |

### StyleTextOptions
Options of the kit's text helpers: every layer.text option, plus the letter case.
Inclui também tudo de [`TextOptions`](#textoptions).

| opção | tipo | descrição |
|---|---|---|
| `caps?` | `boolean` | capitals: the style's choice by default (its label font is often in caps); `false` keeps the text as written, `true` forces caps. In caps, words written in mixed case that start in lower case (iOS, iPhone, eBay, macOS) stay as written |

### StyleKit

| opção | tipo | descrição |
|---|---|---|
| `id` | `StyleId` |  |
| `style` | `Style` |  |
| `palette` | `Style['palette']` |  |

### MaterialSpec

| opção | tipo | descrição |
|---|---|---|
| `name?` | `string` |  |
| `color?` | `string` | base color (sRGB, like every color of the project) |
| `opacity?` | `number` |  |
| `metallic?` | `number` |  |
| `roughness?` | `number` |  |
| `emissive?` | `string` |  |
| `doubleSided?` | `boolean` |  |
| `texture?` | `MeshTexture` |  |

### MeshPartSpec

| opção | tipo | descrição |
|---|---|---|
| `geometry` | `Geometry` |  |
| `material` | `MaterialSpec` |  |

### IconOptions
Inclui também tudo de [`LayerOptions`](#layeroptions).

| opção | tipo | descrição |
|---|---|---|
| `size?` | `number` | drawn size in px (the 24 px grid scaled; default 96) |
| `color?` | `string` |  |
| `stroke?` | `number` | stroke width in grid units (default 2 = 2 px at 24 px) |
| `style?` | `'line' \| 'solid'` | line (default) or solid |

### ValidationIssue

| opção | tipo | descrição |
|---|---|---|
| `path` | `string` |  |
| `message` | `string` |  |

### CreateOptions

| opção | tipo | descrição |
|---|---|---|
| `name?` | `string` |  |
| `aspect?` | `Exclude<Aspect, 'custom'>` |  |
| `quality?` | `number` | multiplier on the 1080-based size: 1 = 1080p, 2 = 4K |
| `width?` | `number` |  |
| `height?` | `number` |  |
| `fps?` | `number` |  |
| `background?` | `string` |  |
| `duration?` | `number` |  |
| `overwrite?` | `boolean` | replace a project already there. The previous project.json stays aside until writeProject saves the new one: if the script fails or is stopped (Ctrl+C) before that — a recipe refused, an invalid project — it comes back instead of the empty project (kept meanwhile in .project.previous.json) |
| `style?` | `string` | a ready-made style id (`motionlabs styles`): sets settings.style and the style's background |

### ImportOptions

| opção | tipo | descrição |
|---|---|---|
| `fontFamily?` | `string` | font family name to register (fonts only) — applies to EVERY font of the call; per file: pass { file, fontFamily } |
| `fontWeight?` | `number` | font weight (fonts only) — applies to every font of the call; per file: { file, fontWeight }. Default: from the file name |

### ImportFile
One file to import, with its own font family/weight (a family's Regular and Bold in one call).

| opção | tipo | descrição |
|---|---|---|
| `file` | `string` |  |
| `fontFamily?` | `string` |  |
| `fontWeight?` | `number` |  |

### RenderOpts

| opção | tipo | descrição |
|---|---|---|
| `format` | `ExportFormat` |  |
| `transparent?` | `boolean` |  |
| `gif?` | `{ fps?: number` |  |
| `draft?` | `boolean` |  |

### RenderMeta

| opção | tipo | descrição |
|---|---|---|
| `version` | `1` |  |
| `id` | `string` |  |
| `out` | `string` |  |
| `status` | `'rendering' \| 'done' \| 'error'` |  |
| `fingerprint` | `string` |  |
| `opts` | `RenderOpts` |  |
| `width` | `number` |  |
| `height` | `number` |  |
| `fps` | `number` |  |
| `durationSec` | `number` |  |
| `frames` | `number` |  |
| `reused?` | `boolean` |  |
| `startedAt` | `number` |  |
| `finishedAt?` | `number` |  |
| `seconds?` | `number` |  |
| `bytes?` | `number \| null` |  |
| `failure?` | `{ code: string` |  |

### SvgImportOptions

| opção | tipo | descrição |
|---|---|---|
| `fit?` | `{ width: number` | scale uniformly so the SVG frame fits inside this box (px) |
| `center?` | `boolean` | put the center of the SVG frame at (0,0), so the layer position is the center (default true) |
| `draw?` | `DrawOptions & { width?: number` | "Draws itself": an outline traced with an individual trim (all shapes as one line, in document order), then the original paints fade in and the outline fades out. Defaults: at 0, duration 1.6 s, easing easeInOut, width 3 px, color = first fill, fillDuration 0.5 s. |

### LottieImportOptions

| opção | tipo | descrição |
|---|---|---|
| `fit?` | `{ width: number` | scale the composition uniformly to fit this box (px) |
| `center?` | `boolean \| [number, number]` | where the composition center goes: a point, or true = center of the `fit` box. Without fit/center the composition maps 1:1 with its top-left at (0,0). |
| `fps?` | `number` | frame rate when the file has no `fr` (default 30) |
| `idPrefix?` | `string` | prefix for generated layer ids (default "lt") |
| `flattenPrecomps?` | `boolean` | old behaviour: precomps become a null + their layers inline (no clipping, no time remap) instead of `comp` layers |

### LottieImport

| opção | tipo | descrição |
|---|---|---|
| `layers` | `LayerSpec[]` | back to front, ready for `scene(name, duration, layers)` |
| `comps` | `Comp[]` | precompositions drawn by the `comp` layers — pass them to `project({ comps })` |
| `warnings` | `string[]` | what was ignored or approximated (one line each) |
| `duration` | `number` | seconds |
| `width` | `number` |  |
| `height` | `number` |  |
| `fps` | `number` |  |

### LottieFileResult

| opção | tipo | descrição |
|---|---|---|
| `outPath` | `string` |  |
| `bytes` | `number` |  |
| `warnings` | `string[]` |  |
| `stats` | `{ layers: number` |  |

### LottieExportOptions

| opção | tipo | descrição |
|---|---|---|
| `scene?` | `number` | export only this scene (index); default: every scene, one after the other |
| `background?` | `boolean` | add the project background as a solid at the bottom (default true) |
| `embedImage?` | `(asset: Asset, drawn: { width: number` | image asset → data URI, given the size it is drawn at (node: read and downscale the file; browser: fetch it) |
| `linkImage?` | `(asset: Asset, drawn: { width: number` | not embedded: the image's path relative to the JSON (node copies it there — reduced like embedImage — e.g. "images/logo.png") |
| `fontFile?` | `(family: string, weight: number) => string \| null` | font file as a data URI (or URL) for a family/weight; embedded so players draw the right font without it installed. Without it the player needs the font. |
| `measureText?` | `(text: string, font: { family: string` | width of a text line in px (canvas measureText); without it left/right-aligned text is placed approximately |

### LottieExport

| opção | tipo | descrição |
|---|---|---|
| `json` | `J` |  |
| `warnings` | `string[]` | what was approximated, baked or left out (one line each) |
| `stats` | `{ layers: number` | counts for reports |

### BeatSynthOptions

| opção | tipo | descrição |
|---|---|---|
| `bpm?` | `number` |  |
| `seconds?` | `number` |  |
| `offset?` | `number` | first beat (s) |
| `sampleRate?` | `number` |  |
| `beatsPerBar?` | `number` |  |
| `seed?` | `number` |  |

### AudioAnalysis
Audio analysis on mono PCM samples (pure and deterministic — no I/O): loudness envelope, onset strength, tempo (BPM) and beat phase. Decoding lives in ./decode.ts (ffmpeg).
 Tempo: autocorrelation of the onset envelope gives a coarse period; a comb search over a fine BPM grid and every phase then refines it, which is what makes ±0.5 BPM possible with a 5 ms hop.

| opção | tipo | descrição |
|---|---|---|
| `version` | `1` |  |
| `duration` | `number` | seconds |
| `sampleRate` | `number` |  |
| `bpm` | `number` |  |
| `offset` | `number` | seconds of the first beat (0 ≤ offset < 60/bpm) |
| `beatsPerBar` | `number` |  |
| `confidence` | `number` | 0..1: share of the onsets that sit on the grid × share of the grid's beats that have an onset |
| `hasBeat` | `boolean` | false = no detectable beat (silence, drones, too short…): bpm/offset are only a guess — never use them as a grid |
| `envelope` | `{ rate: number` | loudness (RMS) envelope normalized to 0..1, sampled `rate` times per second |
| `peak` | `number` | peak sample amplitude (0..1) |

### AnalyzeOptions

| opção | tipo | descrição |
|---|---|---|
| `envelopeRate?` | `number` | envelope samples per second (default 60) |
| `minBpm?` | `number` | tempo search range (default 60–200) |
| `maxBpm?` | `number` |  |
| `beatsPerBar?` | `number` |  |

### MusicAssetResult

| opção | tipo | descrição |
|---|---|---|
| `asset` | `Asset` |  |
| `clip` | `AudioClip \| null` |  |
| `music` | `Omit<MusicResult, 'left' \| 'right'>` |  |

### SfxAssetOptions
Inclui também tudo de `SfxOptions`.

| opção | tipo | descrição |
|---|---|---|
| `at?` | `number` | project second where the sound lands (its loudest moment, via alignPeak); omit to only import the asset |
| `volume?` | `number` | clip volume (default 0.8) |

### SfxAssetResult

| opção | tipo | descrição |
|---|---|---|
| `asset` | `Asset` |  |
| `clip` | `AudioClip \| null` |  |
| `sfx` | `Omit<SfxResult, 'left' \| 'right'>` |  |

### TransitionSfxResult
Inclui também tudo de `AutoSfxPlan`.

| opção | tipo | descrição |
|---|---|---|
| `clips` | `AudioClip[]` | the clips added (same order as `add`); empty on a dry run |

### BeatCutsResult
Inclui também tudo de `BeatCutPlan`.

| opção | tipo | descrição |
|---|---|---|
| `applied` | `boolean` |  |

### RecipeSummary

| opção | tipo | descrição |
|---|---|---|
| `id` | `string` |  |
| `name` | `string` |  |
| `category` | `Category` |  |
| `energy` | `Energy` |  |
| `target` | `'scene' \| 'layer'` |  |
| `accepts?` | `string[]` |  |
| `requires?` | `string[]` | layer types the target layer must have ("layer" recipes that only work on some types, e.g. ['vector']) |
| `description` | `string` |  |
| `tags` | `string[]` |  |
| `params` | `ParamInfo[]` |  |
| `preview?` | `string` | animated preview (WebP, ~2 s, 270 px) when it has been generated — filled in node-side by withPreviews |

### ApplyOptions

| opção | tipo | descrição |
|---|---|---|
| `scene?` | `number` | scene index (default: the scene of `layer`, else 0) |
| `layer?` | `string` | target layer id (required by "layer" recipes) |
| `at?` | `number` | start time: scene seconds for new layers, layer seconds for animations |
| `style?` | `string` | a ready-made style (src/styles) for the params not given — default: the project's brand (project.brand), else its settings.style. Giving one here overrides the brand's look (its logo/product still fill their params). |

### ApplyResult

| opção | tipo | descrição |
|---|---|---|
| `recipe` | `Recipe` |  |
| `scene` | `number` |  |
| `added` | `Layer[]` | layers added to the scene (and to the next scene, for two-part transitions) |
| `addedNext` | `Layer[]` |  |
| `target?` | `Layer` |  |
| `notes` | `string[]` |  |

### ReframeDirOptions
Inclui também tudo de [`ReframeOptions`](#reframeoptions).

| opção | tipo | descrição |
|---|---|---|
| `out?` | `string` | folder of the reframed copy (default: `<name>-<w>x<h ratio>.motion` next to the original) |
| `inPlace?` | `boolean` | write over the original project instead of a copy |
| `force?` | `boolean` | replace an existing project at `out` |

### ReframeResult

| opção | tipo | descrição |
|---|---|---|
| `dir` | `string` | the folder written |
| `project` | `Project` |  |
| `report` | `ReframeReport` |  |
| `from` | `{ width: number` | size before → after |
| `to` | `{ width: number` |  |

### ReframeOptions

| opção | tipo | descrição |
|---|---|---|
| `safe?` | `number` | fraction of the new frame the content may use (default 0.9 = 5% margin each side) |
| `maxScale?` | `number` | cap for growing the content (16:9 → 9:16 shrinks; 9:16 → 16:9 would grow) — default 1.25 |

### ReframeReport

| opção | tipo | descrição |
|---|---|---|
| `scenes` | `{ scene: string` |  |

### VideoCheckResult

| opção | tipo | descrição |
|---|---|---|
| `file` | `string` |  |
| `duration` | `number` | segundos analisados |
| `frames` | `number` |  |
| `seconds` | `number` | quanto levou a análise |
| `tier` | `Tier` |  |
| `events` | `VideoEvent[]` |  |
| `ran` | `VideoCheckName[]` |  |
| `skipped` | `{ check: VideoCheckName \| 'atual'` |  |
| `loudness?` | `{ lufs: number \| null` |  |

### LayerMeasure

| opção | tipo | descrição |
|---|---|---|
| `scene` | `number` | índice da cena (0 = primeira) |
| `sceneName` | `string` |  |
| `layerId` | `string` |  |
| `layerName` | `string` |  |
| `type` | `string` |  |
| `at` | `number` | segundos do filme |
| `localTime` | `number` | segundos dentro da cena (at − início da cena) |
| `active` | `boolean` | a camada está no ar nesse instante (visível e dentro da sua janela) |
| `box` | `{ x0: number` | a caixa no quadro, em px (já com pais, câmera e projeção 3D) |
| `inside` | `number` | fração da caixa que está dentro do quadro (0 a 1) |
| `opacity` | `number` |  |
| `rotation` | `number` | graus, na tela (pais e câmera incluídos) |
| `color?` | `string` |  |
| `font?` | `{ family: string` |  |

### LintIssue

| opção | tipo | descrição |
|---|---|---|
| `rule` | `LintRule` |  |
| `severity` | `Severity` |  |
| `path` | `string` | where: `scenes[1].layers[3]`, optionally followed by the property (`.keyframes["x"]`) |
| `layer?` | `string` | layer name, for humans |
| `time?` | `number` | project time in seconds |
| `message` | `string` |  |
| `fix` | `string` | concrete suggestion |

### LintThresholds

| opção | tipo | descrição |
|---|---|---|
| `overshoot` | `number` | overshoot above this fraction of the change is reported as info (0.02 = 2%) |
| `overshootWarn` | `number` | …and as a warning above this one (pops from zero stay info). The guide's lively spring 200/12/1 is ~23%. |
| `simultaneous` | `number` | this many layers starting to move on the same frame of a scene |
| `longHold` | `number` | seconds without any visual change (outside the final hold) |
| `finalHold` | `number` | seconds of stillness wanted at the end of the video |
| `readBase` | `number` | reading time = readBase + readPerChar × characters |
| `readPerChar` | `number` |  |
| `readSlack` | `number` | shortfalls up to this many seconds are tolerated |
| `safeMargin` | `number` | safe-area margin, fraction of each frame dimension |
| `cornerZone` | `number` | corner zone, fraction of each frame dimension |
| `tinyPortrait` | `number` | minimum font size as a fraction of the frame height: portrait / landscape-or-square |
| `tinyLandscape` | `number` |  |
| `contrast` | `number` | minimum WCAG contrast ratio for text |
| `charWidth` | `number` | text width estimate for fonts that are not bundled (bundled ones are measured): average glyph width / font size |
| `heavyBlur` | `number` | blur-like radius (px) considered heavy on a large layer |
| `largeLayer` | `number` | "large layer": fraction of the frame area |
| `motionBlurLayers` | `number` | this many motion-blurred layers (at 8+ samples) is a heavy render |
| `pacingSalience` | `number` | pacing: below this salience (≈ fraction of the frame changing) the frame reads as still |

### LintDelta

| opção | tipo | descrição |
|---|---|---|
| `previous` | `'none' \| 'other-scope' \| 'unreadable' \| 'ok'` |  |
| `added` | `string[]` |  |
| `unchanged` | `string[]` |  |
| `resolved` | `{ rule: string` |  |
| `round` | `{ added: number` |  |

