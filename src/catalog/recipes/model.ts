/**
 * 3D model recipes (v1.1 item 4B): a product hero and a phone hero — a `model` layer (built-in shape or an imported
 * .glb/.obj; the phone with a LIVE screen) under a 3D camera that flies in and keeps drifting, the object turning slowly
 * until the last frame, a back light that cuts its silhouette, contact on the floor and the name below. Nothing to
 * assemble by hand.
 */
import { z } from 'zod';
import { hexToRgb } from '../../model/interpolate';
import { uid } from '../../model/project';
import { builtinMesh } from '../../render/model3d/builtin';
import { MODEL_SHAPES, type Comp, type ModelShape } from '../../model/schema';
import { comp as makeComp, ease, fx, kf, layer as L, textAnim, type LayerSpec } from '../../sdk';
import { E, color, fitHeadline, fitSize, minText, num, text, titleMin } from '../helpers';
import { RecipeRefusal, recipe, type RecipeContext } from '../types';

/** relative luminance 0..1 of a #hex color */
function luminance(hex: string): number {
  const [r, g, b] = hexToRgb(hex).map((v) => v / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

interface HeroText { title: string; subtitle: string; show: boolean; color: string }

/**
 * Where everything goes. The text block sits at the bottom (sized first); the object takes the space above it. Seen
 * through the 3D camera its front comes closer than its box (depth, dolly and the slow push, all at their largest on
 * the last frame): what comes forward while it turns is its footprint's half-diagonal — a thin phone little, a box's
 * corners a lot, an imported model the most — so the box is that much smaller than the space, and a gap of 3.5% of the
 * height stays above the name.
 */
function heroLayout(ctx: RecipeContext, txt: HeroText, shape: ModelShape | null, entryWanted: number) {
  const W = ctx.width, H = ctx.height, D = ctx.duration, tall = H > W;
  const min = minText(ctx);
  const hasText = txt.show && !!txt.title.trim();
  const maxW = W * 0.86;
  const want = Math.max(titleMin(ctx), Math.round((tall ? W : H) * (tall ? 0.1 : 0.11)));
  // one line at the biggest size that fits maxW, when that is still a headline (>= titleMin); otherwise a balanced
  // 2-line headline (shrinking a long name below the minimum would read weaker than two big lines)
  const oneLine = hasText ? fitSize(txt.title.trim(), want, maxW) : 0;
  const t = !hasText ? { text: '', size: 0 }
    : oneLine >= titleMin(ctx) ? { text: txt.title.trim(), size: oneLine } : fitHeadline(txt.title.trim(), want, maxW, undefined, titleMin(ctx));
  const lines = hasText ? t.text.split('\n').length : 0;
  const sub = hasText && txt.subtitle.trim() ? Math.max(min, Math.min(Math.round(t.size * 0.42), fitSize(txt.subtitle, Math.round(t.size * 0.42), maxW))) : 0;
  const textH = hasText ? t.size * 1.15 * lines + (sub ? sub * 1.7 : 0) : 0;
  const textTop = H * 0.92 - textH;
  const b = shape ? builtinMesh(shape) : null;
  const reach = b ? Math.hypot(b.max[0] - b.min[0], b.max[2] - b.min[2]) / Math.max(b.max[0] - b.min[0], b.max[1] - b.min[1]) : 1;
  const MAG = 1.12 + 0.18 * Math.min(1, reach);
  const top = H * 0.05, bottom = hasText ? textTop - H * 0.035 : H * 0.95;
  const boxH = Math.round((bottom - top) / MAG);
  const boxW = Math.round(Math.min(tall ? W * 0.82 : W * 0.5, boxH * 1.3));
  const cx = Math.round(W / 2), cy = Math.round((top + bottom) / 2);
  return {
    W, H, D, hasText, t, lines, sub, textTop, boxW, boxH, cx, cy,
    floor: cy + (boxH / 2) * MAG,
    entry: Math.min(entryWanted, Math.max(0.4, D * 0.45)),
    end: D - 0.02,
  };
}
type Layout = ReturnType<typeof heroLayout>;

/** background, the halo of the back light, and contact on the floor (a pool of light on a dark floor, a shadow on a light one) */
function heroStage(lay: Layout, o: { background: string; rimColor: string; floor: boolean }): LayerSpec[] {
  const { W, H, cx, cy, boxW, boxH, floor, entry } = lay;
  const out: LayerSpec[] = [
    L.rect({ name: 'Fundo', x: W / 2, y: H / 2, width: W, height: H, color: o.background, parallax: 0 }),
    // a far plane: the camera move gives it parallax
    L.ellipse({ name: 'Halo', x: cx, y: cy, width: boxW * 1.05, height: boxH * 0.9, color: o.rimColor, opacity: 0.16, z: 900,
      effects: [fx.blur({ radius: Math.round(boxW * 0.18) })], keys: { opacity: [kf(0.12, 0, E.out), kf(entry + 0.12, 0.16)] } }),
  ];
  if (o.floor) {
    // a 3D plane lying on the floor (not a 2D layer: a 2D layer between 3D ones would end their depth sorting), at 68° —
    // tipped toward the camera so its front half shows below the base and it never turns edge-on. A black shadow does not
    // read on a dark floor: there, a soft pool of the back light does (never both: the shadow carved the pool into a ring)
    const y = Math.round(floor + boxH * 0.02);
    out.push(luminance(o.background) < 0.25
      ? L.ellipse({ name: 'Brilho do chão', x: cx, y, rotationX: 68, width: boxW * 0.62, height: Math.round(boxW * 0.42), color: o.rimColor, opacity: 0.2,
        effects: [fx.blur({ radius: Math.round(boxW * 0.09) })], keys: { opacity: [kf(0.2, 0, E.out), kf(entry * 0.8 + 0.2, 0.2)] } })
      : L.ellipse({ name: 'Sombra', x: cx, y, rotationX: 68, width: boxW * 0.52, height: Math.round(boxW * 0.34), color: '#000000', opacity: 0.4,
        effects: [fx.blur({ radius: Math.round(boxW * 0.04) })], keys: { opacity: [kf(0.2, 0, E.out), kf(entry * 0.8 + 0.2, 0.4)] } }));
  }
  return out;
}

/** the 3D camera: arrives from far (dolly), then keeps drifting to the end. Its target is the frame center (project()
 * fills that in for layer.camera; a recipe sets it itself) */
function heroCamera(lay: Layout, orbit = 1): LayerSpec {
  const { W, H, entry, end } = lay;
  const cam = L.camera({ name: 'Câmera 3D', mode: '3d', fov: 40, x: W / 2, y: H / 2, keys: {
    dolly: [kf(0, -Math.round(W * 0.6), E.out), kf(entry, 0, ease.linear, { continuous: true }), kf(end, Math.round(W * 0.04))],
    orbitY: [kf(0, -18 * orbit, E.out), kf(entry, -6 * orbit, ease.linear, { continuous: true }), kf(end, 8 * orbit)],
    orbitX: [kf(0, 10, E.out), kf(entry, 4, ease.linear, { continuous: true }), kf(end, 2)],
  } }) as LayerSpec & { props: { centerX: number; centerY: number }; __center?: unknown };
  cam.props.centerX = W / 2;
  cam.props.centerY = H / 2;
  delete cam.__center;
  return cam;
}

/** the name (and support line) under the object, fixed on screen */
function heroText(lay: Layout, txt: HeroText): LayerSpec[] {
  if (!lay.hasText) return [];
  const { t, lines, sub, textTop, cx, entry } = lay;
  const ty = textTop + (t.size * 1.15 * lines) / 2;
  // a word caught half revealed reads as a defect: the name's letters all start within 0.2 s (a long name too), the
  // support line comes in by word
  const letters = t.text.replace(/\s/g, '').length;
  return [
    // hidden until the rise is under way: the first letter's top would otherwise peek out of the mask alone
    L.text(t.text, { name: 'Nome', x: cx, y: ty, size: t.size, weight: 800, color: txt.color, lineHeight: 1.1, parallax: 0,
      animate: textAnim.rise({ delay: entry * 0.6, stagger: Math.min(0.04, 0.2 / Math.max(1, letters - 1)) }), keys: { opacity: [kf(0, 0, E.hold), kf(entry * 0.6 + 0.12, 1)] } }),
    ...(sub ? [L.text(txt.subtitle, { name: 'Apoio', x: cx, y: textTop + t.size * 1.15 * lines + sub * 0.85, size: sub, weight: 500, color: txt.color, opacity: 0.75, parallax: 0,
      animate: textAnim.rise({ unit: 'word', delay: entry * 0.6 + 0.2, stagger: 0.06 }) })] : []),
  ];
}

/** key from the upper left, a soft fill, and a back light: the cut ("recorte") on the silhouette */
const heroLights = (rim: string) => [
  { id: 'key', azimuth: -60, elevation: 35, intensity: 1.15, color: '#FFF3E4' },
  { id: 'fill', azimuth: 65, elevation: 8, intensity: 0.3, color: '#DCE6FF' },
  { id: 'recorte', azimuth: 160, elevation: 25, intensity: 0.9, color: rim },
];

const checkAsset = (id: string, ctx: RecipeContext, who: string) => {
  if (id && ctx.hasAsset && !ctx.hasAsset(id)) throw new RecipeRefusal(`${who}: asset "${id}" não existe no projeto — importe o .glb/.obj (importAssets / asset_import) e use o id dele, ou deixe asset vazio para usar a forma pronta (shape)`);
  const kind = id ? ctx.assetType?.(id) : undefined;
  if (kind && kind !== 'model') throw new RecipeRefusal(`${who}: o asset "${id}" é ${kind}, não um modelo 3D — use o id de um .glb/.obj importado, ou deixe asset vazio para usar a forma pronta (shape)`);
};

// ---------- product-3d-hero ----------
const productHero = recipe({
  id: 'product-3d-hero', name: 'Produto 3D herói', category: 'cena',
  tags: ['3d', 'produto', 'modelo', 'glb', 'obj', 'girar', 'vitrine', 'turntable', 'herói', 'embalagem', 'frasco', 'lata', 'joia', 'packshot'], energy: 'média',
  description: 'O produto em 3D (uma forma pronta — frasco, lata, caixa, esfera, joia, anel, celular — ou o seu .glb/.obj) entra com a câmera 3D vindo de longe e gira devagar até o último quadro, com luz de recorte no contorno, sombra no chão e nome embaixo.',
  target: 'scene',
  params: z.object({
    asset: z.string().max(200).default('').describe('id de um asset de modelo 3D importado (.glb/.obj); vazio = a forma pronta de `shape`'),
    shape: z.enum(MODEL_SHAPES).default('frasco').describe('forma pronta quando não há asset'),
    productColor: color('#2E6F73', 'cor do corpo (forma pronta)'),
    accentColor: color('#E8B04A', 'cor do detalhe: tampa, aro, faixa, pedra (forma pronta)'),
    finish: z.enum(['brilhante', 'fosco', 'metal']).default('brilhante').describe('acabamento do corpo (forma pronta)'),
    rimColor: color('#9FE6E0', 'luz de recorte (contorno)'),
    background: color('#0E0D12', 'fundo'),
    title: text('Seu produto', 'nome embaixo do produto'),
    showTitle: z.boolean().default(true).describe('mostrar o nome (e o apoio) embaixo'),
    subtitle: z.string().max(80).default('').describe('apoio embaixo do nome (pode ficar vazio)'),
    textColor: color('#F4EDE0', 'cor do texto'),
    spin: num(150, 30, 720, 'quanto o produto gira até o fim (graus)'),
    tilt: num(10, -25, 30, 'inclinação (graus; + = visto de cima)'),
    entry: num(1.2, 0.4, 3, 'duração da entrada da câmera (s)'),
    shadow: z.boolean().default(true).describe('sombra de contato no chão'),
    reflection: z.boolean().default(false).describe('reflexo no chão (dobra o custo de render do modelo)'),
  }),
  apply: (p, ctx) => {
    const asset = p.asset.trim();
    checkAsset(asset, ctx, 'product-3d-hero');
    const txt = { title: p.title, subtitle: p.subtitle, show: p.showTitle, color: p.textColor };
    const lay = heroLayout(ctx, txt, asset ? null : p.shape, p.entry);
    const { cx, cy, boxW, boxH, floor, entry, end } = lay;
    const a0 = -p.spin / 2;
    const model = {
      x: cx, y: cy, width: boxW, height: boxH, rotationX: p.tilt,
      color: p.productColor, accentColor: p.accentColor, finish: p.finish,
      ambient: 0.4, skyColor: '#FFFFFF', groundColor: '#3A3530', rim: 0.55, rimColor: p.rimColor, rimPower: 2.5, lights: heroLights(p.rimColor),
    };
    const src = asset || { shape: p.shape };
    // the turn: quick while the camera arrives, then slow and steady to the last frame (never a still ending); the key
    // light travels a little: the highlight slides across the product
    const spinKeys = { rotationY: [kf(0, a0 - 70, E.out), kf(entry, a0, ease.linear, { continuous: true }), kf(end, a0 + p.spin)],
      'props.lights.key.azimuth': [kf(0, -75, ease.linear), kf(end, -35)] };
    const layers: LayerSpec[] = heroStage(lay, { background: p.background, rimColor: p.rimColor, floor: p.shadow });
    if (p.reflection)
      // the same model mirrored under the floor line, faint
      layers.push(L.model(src, { ...model, name: 'Reflexo', y: floor + (floor - cy), scaleY: -1, opacity: 0.16, keys: spinKeys }));
    layers.push(L.model(src, { ...model, name: 'Produto', keys: { ...spinKeys, scale: [kf(0, 0.88, E.out), kf(entry, 1, ease.linear, { continuous: true }), kf(end, 1.03)] } }));
    layers.push(heroCamera(lay), ...heroText(lay, txt));
    return {
      placement: 'bottom',
      layers,
      notes: `product-3d-hero: modelo numa caixa de ${boxW}×${boxH} px (fit contain) centrada em (${cx}, ${cy}); ${asset ? `asset ${asset}` : `forma pronta "${p.shape}"`}`
        + (p.reflection ? '; o reflexo desenha o modelo duas vezes (render mais lento)' : ''),
    };
  },
  preview: { duration: 4 },
});

// ---------- phone-3d-hero ----------
/** the example screen: a finance app (564×1204, the phone-frame screen size) that builds itself and keeps moving */
function exampleScreen(duration: number, accent: string): Comp {
  const SW = 564, SH = 1204;
  const ink = '#14213D';
  const bars = [0.42, 0.66, 0.5, 0.82, 0.6, 0.95];
  const rows: [string, string, string][] = [['Mercado', '− R$ 182', '#FF5A36'], ['Salário', '+ R$ 6.400', '#0A8266'], ['Academia', '− R$ 99', '#3A5FA8']];
  const D = Math.max(duration, 4);
  return makeComp('Tela do app (exemplo)', { width: SW, height: SH, duration: D, id: uid('cp') }, [
    L.rect({ name: 'Fundo', x: SW / 2, y: SH / 2, width: SW, height: SH, color: '#F4F5F8' }),
    // texts hold their left edge (anchor 'left'), the amounts their right edge: columns line up like a real app
    L.text('9:41', { name: 'Hora', x: 48, y: 46, size: 26, weight: 700, color: ink, anchor: 'left', align: 'left' }),
    L.text('Olá, Ana', { name: 'Saudação', x: 48, y: 140, size: 46, weight: 800, color: ink, anchor: 'left', align: 'left', animate: textAnim.rise({ delay: 0.1 }) }),
    L.ellipse({ name: 'Avatar', x: SW - 72, y: 140, width: 64, height: 64, color: accent, opacity: 0.85, keys: { scale: [kf(0.15, 0, E.out), kf(0.55, 1)] } }),
    L.rect({ name: 'Cartão', x: SW / 2, y: 300, width: SW - 64, height: 220, radius: 36, color: ink, keys: { y: [kf(0, 350, E.out), kf(0.6, 300)], opacity: [kf(0, 0, E.out), kf(0.4, 1)] } }),
    L.text('Saldo', { name: 'Saldo', x: 64, y: 240, size: 28, weight: 600, color: '#A9B4CC', anchor: 'left', align: 'left', keys: { opacity: [kf(0.25, 0, E.out), kf(0.6, 1)] } }),
    L.text('R$ 12.480', { name: 'Valor', x: 64, y: 310, size: 64, weight: 800, color: '#FFFFFF', anchor: 'left', align: 'left', animate: textAnim.rise({ delay: 0.35, stagger: 0.03 }) }),
    // grows from the left edge inside the card (anchorX 0: x is its left end)
    L.rect({ name: 'Faixa', x: 64, y: 375, width: SW - 128, height: 10, radius: 5, color: accent, anchorX: 0, keys: { scaleX: [kf(0.5, 0, E.out), kf(1.3, 1)] } }),
    ...bars.map((h, i) => L.rect({ name: `Barra ${i + 1}`, x: 82 + i * 80, y: 680, width: 46, height: 230 * h, radius: 12, color: i === bars.length - 1 ? accent : '#C9D2E6', anchorY: 1,
      // the bars grow in, then breathe a little until the end (the screen never freezes)
      keys: { scaleY: [kf(0.6 + i * 0.08, 0, E.out), kf(1.2 + i * 0.08, 1, ease.inOut), kf(D - 0.05, 0.9 + 0.1 * ((i * 7) % 3) / 2)] } })),
    ...rows.flatMap(([label, value, c], i) => {
      // the row slides in from the right with everything on it
      const t0 = 1.1 + i * 0.12, y = 760 + i * 104;
      const slide = (x: number) => ({ x: [kf(t0, x + 60, E.out), kf(t0 + 0.5, x)], opacity: [kf(t0, 0, E.out), kf(t0 + 0.4, 1)] });
      return [
        L.rect({ name: `Linha ${i + 1}`, x: SW / 2, y, width: SW - 64, height: 88, radius: 22, color: '#FFFFFF', keys: slide(SW / 2) }),
        L.ellipse({ name: `Ícone ${i + 1}`, x: 82, y, width: 44, height: 44, color: c, keys: slide(82) }),
        L.text(label, { name: `Rótulo ${i + 1}`, x: 122, y, size: 30, weight: 700, color: ink, anchor: 'left', align: 'left', keys: slide(122) }),
        L.text(value, { name: `Valor ${i + 1}`, x: SW - 56, y, size: 28, weight: 700, color: c, anchor: 'right', align: 'right', keys: slide(SW - 56) }),
      ];
    }),
    L.rect({ name: 'Barra de abas', x: SW / 2, y: SH - 70, width: SW, height: 140, color: '#FFFFFF' }),
    ...[0, 1, 2, 3].map((i) => L.ellipse({ name: `Aba ${i + 1}`, x: 92 + i * 127, y: SH - 82, width: 34, height: 34, color: i === 0 ? accent : '#C9D2E6' })),
  ]);
}

const phoneHero = recipe({
  id: 'phone-3d-hero', name: 'Celular 3D com a tela viva', category: 'cena',
  tags: ['3d', 'celular', 'app', 'tela', 'mockup', 'produto', 'girar', 'herói', 'smartphone', 'interface', 'demo'], energy: 'média',
  description: 'Um celular 3D de verdade (corpo arredondado, vidro, câmera traseira) entra com a câmera 3D e gira devagar mostrando a SUA tela animada — uma composição desenhada ao vivo na tela a cada quadro — com luz de recorte, brilho no chão e o nome embaixo.',
  target: 'scene',
  params: z.object({
    screen: z.string().max(200).default('').describe('id da composição mostrada na tela (564×1204 enche a tela; o tempo 0 dela é o início da cena, em loop); vazio = um app de exemplo'),
    bodyColor: color('#2B2F38', 'cor do corpo (traseira e laterais)'),
    frameColor: color('#C9CCD3', 'cor do metal: botões e bloco da câmera'),
    accent: color('#3EC5FF', 'cor de destaque do app de exemplo'),
    rimColor: color('#8FB8FF', 'luz de recorte (contorno)'),
    background: color('#0E1016', 'fundo'),
    title: text('Seu app', 'nome embaixo do celular'),
    showTitle: z.boolean().default(true).describe('mostrar o nome (e o apoio) embaixo'),
    subtitle: z.string().max(80).default('na palma da mão').describe('apoio embaixo do nome (pode ficar vazio)'),
    textColor: color('#F4F6FB', 'cor do texto'),
    turn: num(50, 0, 140, 'quanto o celular gira até o fim (graus; acima de ~140 a tela fica de perfil)'),
    tilt: num(6, -20, 25, 'inclinação (graus; + = visto de cima)'),
    entry: num(1.2, 0.4, 3, 'duração da entrada da câmera (s)'),
    floor: z.boolean().default(true).describe('brilho/sombra de contato no chão'),
  }),
  apply: (p, ctx) => {
    const txt = { title: p.title, subtitle: p.subtitle, show: p.showTitle, color: p.textColor };
    const lay = heroLayout(ctx, txt, 'celular', p.entry);
    const { cx, cy, boxW, boxH, entry, end, D } = lay as Layout & { D: number };
    const own = p.screen.trim();
    const comps = own ? [] : [exampleScreen(D, p.accent)];
    const screen = own || comps[0].id;
    const a0 = -p.turn / 2;
    const phone = L.model({ shape: 'celular' }, {
      name: 'Celular', x: cx, y: cy, width: boxW, height: boxH, rotationX: p.tilt, screen,
      color: p.bodyColor, accentColor: p.frameColor, finish: 'metal',
      ambient: 0.4, skyColor: '#FFFFFF', groundColor: '#30343C', rim: 0.6, rimColor: p.rimColor, rimPower: 2.5, lights: heroLights(p.rimColor),
      // the turn stays inside ±70° so the screen always reads: a quick swing while the camera arrives, then slow to the end
      keys: {
        rotationY: [kf(0, a0 - 35, E.out), kf(entry, a0, ease.linear, { continuous: true }), kf(end, a0 + p.turn)],
        'props.lights.key.azimuth': [kf(0, -75, ease.linear), kf(end, -40)],
        scale: [kf(0, 0.88, E.out), kf(entry, 1, ease.linear, { continuous: true }), kf(end, 1.03)],
      },
    });
    return {
      placement: 'bottom',
      comps,
      layers: [...heroStage(lay, { background: p.background, rimColor: p.rimColor, floor: p.floor }), phone, heroCamera(lay, 0.6), ...heroText(lay, txt)],
      notes: `phone-3d-hero: celular numa caixa de ${boxW}×${boxH} px centrada em (${cx}, ${cy}); tela = ${own ? `a composição ${own}` : `o app de exemplo (${screen}) — troque por sua composição 564×1204 em params.screen`}`,
    };
  },
  preview: { duration: 4 },
});

export const MODEL_RECIPES = [productHero, phoneHero];
