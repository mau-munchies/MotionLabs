/**
 * 3D model recipes (v1.1 item 4B): a product hero — a `model` layer (built-in shape or an imported .glb/.obj) under a 3D
 * camera that flies in and keeps drifting, the product turning slowly until the last frame, a back light that cuts its
 * silhouette, a contact shadow (and an optional floor reflection). Nothing to assemble by hand.
 */
import { z } from 'zod';
import { MODEL_SHAPES } from '../../model/schema';
import { ease, fx, kf, layer as L, textAnim, type LayerSpec } from '../../sdk';
import { E, color, fitHeadline, fitSize, minText, num, text, textSize, titleMin } from '../helpers';
import { RecipeRefusal, recipe } from '../types';

const productHero = recipe({
  id: 'product-3d-hero', name: 'Produto 3D herói', category: 'cena',
  tags: ['3d', 'produto', 'modelo', 'glb', 'obj', 'girar', 'vitrine', 'turntable', 'herói', 'embalagem', 'frasco', 'lata', 'joia', 'packshot'], energy: 'média',
  description: 'O produto em 3D (uma forma pronta — frasco, lata, caixa, esfera, joia, anel — ou o seu .glb/.obj) entra com a câmera 3D vindo de longe e gira devagar até o último quadro, com luz de recorte no contorno, sombra no chão e nome embaixo.',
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
    const W = ctx.width;
    const H = ctx.height;
    const D = ctx.duration;
    const tall = H > W;
    const asset = p.asset.trim();
    if (asset && ctx.hasAsset && !ctx.hasAsset(asset)) throw new RecipeRefusal(`product-3d-hero: asset "${asset}" não existe no projeto — importe o .glb/.obj (importAssets / asset_import) e use o id dele, ou deixe asset vazio para usar a forma pronta (shape)`);
    const kind = asset ? ctx.assetType?.(asset) : undefined;
    if (kind && kind !== 'model') throw new RecipeRefusal(`product-3d-hero: o asset "${asset}" é ${kind}, não um modelo 3D — use o id de um .glb/.obj importado, ou deixe asset vazio para usar a forma pronta (shape)`);
    const min = minText(ctx);
    const hasText = p.showTitle && !!p.title.trim();
    // the product's box: most of a tall frame's width (≥ 45% for any of the shapes), the left of a wide one when there is text
    // the text block at the bottom (sized first: the product takes the space above it)
    const maxW = W * 0.86;
    const want = Math.max(titleMin(ctx), Math.round((tall ? W : H) * (tall ? 0.1 : 0.11)));
    // one line when it fits at the wanted size (a balanced 2-line headline would eat the product's height)
    const t = !hasText ? { text: '', size: 0 }
      : textSize(p.title.trim(), want).width <= maxW ? { text: p.title.trim(), size: want } : fitHeadline(p.title.trim(), want, maxW, undefined, titleMin(ctx));
    const lines = hasText ? t.text.split('\n').length : 0;
    const sub = hasText && p.subtitle.trim() ? Math.max(min, Math.min(Math.round(t.size * 0.42), fitSize(p.subtitle, Math.round(t.size * 0.42), maxW))) : 0;
    const textH = hasText ? t.size * 1.15 * lines + (sub ? sub * 1.7 : 0) : 0;
    const textTop = H * 0.92 - textH;
    // the product: the space above the text. Seen through the 3D camera its front comes closer than its box (depth,
    // dolly and the slow push, all at their largest on the last frame): up to ~30% bigger on screen, so the box is that
    // much smaller than the space it may fill, and a gap of 3.5% of the height stays above the name
    const MAG = 1.3;
    const top = H * 0.05, bottom = hasText ? textTop - H * 0.035 : H * 0.95;
    const boxH = Math.round((bottom - top) / MAG);
    const boxW = Math.round(Math.min(tall ? W * 0.82 : W * 0.5, boxH * 1.3));
    const cx = Math.round(W / 2);
    const cy = Math.round((top + bottom) / 2);
    const floor = cy + (boxH / 2) * MAG;
    const entry = Math.min(p.entry, Math.max(0.4, D * 0.45));
    const end = D - 0.02;
    const a0 = -p.spin / 2;
    const model = {
      x: cx, y: cy, width: boxW, height: boxH, rotationX: p.tilt,
      color: p.productColor, accentColor: p.accentColor, finish: p.finish,
      ambient: 0.4, skyColor: '#FFFFFF', groundColor: '#3A3530', rim: 0.55, rimColor: p.rimColor, rimPower: 2.5,
      // key from the upper left, a soft fill, and a back light: the cut ("recorte") on the silhouette
      lights: [
        { id: 'key', azimuth: -60, elevation: 35, intensity: 1.15, color: '#FFF3E4' },
        { id: 'fill', azimuth: 65, elevation: 8, intensity: 0.3, color: '#DCE6FF' },
        { id: 'recorte', azimuth: 160, elevation: 25, intensity: 0.9, color: p.rimColor },
      ],
    };
    const src = asset || { shape: p.shape };
    // the turn: a little while the camera arrives (it never crosses ±90° there with the defaults), then slow and steady
    // to the last frame (never a still ending)
    const spinKeys = { rotationY: [kf(0, a0 - 12, E.out), kf(entry, a0, ease.linear, { continuous: true }), kf(end, a0 + p.spin)],
      // the key light travels a little: the highlight slides across the product
      'props.lights.key.azimuth': [kf(0, -75, ease.linear), kf(end, -35)] };
    const layers: LayerSpec[] = [
      L.rect({ name: 'Fundo', x: W / 2, y: H / 2, width: W, height: H, color: p.background, parallax: 0 }),
      // a soft halo of the back light behind the product (a far plane: the camera move gives it parallax)
      L.ellipse({ name: 'Halo', x: cx, y: cy, width: boxW * 1.05, height: boxH * 0.9, color: p.rimColor, opacity: 0.16, z: 900,
        effects: [fx.blur({ radius: Math.round(boxW * 0.18) })], keys: { opacity: [kf(0.12, 0, E.out), kf(entry + 0.12, 0.16)] } }),
    ];
    if (p.shadow) {
      // on a dark floor a black shadow barely reads: a faint glow of the back light on the floor under it does
      layers.push(L.ellipse({ name: 'Brilho do chão', x: cx, y: Math.round(floor + boxH * 0.02), rotationX: 68, width: boxW * 1.05, height: Math.round(boxW * 0.7), color: p.rimColor, opacity: 0.13,
        effects: [fx.blur({ radius: Math.round(boxW * 0.12) })], keys: { opacity: [kf(0.16, 0, E.out), kf(entry * 0.8 + 0.16, 0.13)] } }));
      // a 3D plane lying on the floor (not a 2D layer: a 2D layer between 3D ones would end their depth sorting);
      // 68°, not 90°: tipped toward the camera so its front half shows below the product's base and it never turns
      // edge-on while the camera orbits
      layers.push(L.ellipse({ name: 'Sombra', x: cx, y: Math.round(floor + boxH * 0.02), rotationX: 68, width: boxW * 0.62, height: Math.round(boxW * 0.42), color: '#000000', opacity: 0.55,
        effects: [fx.blur({ radius: Math.round(boxW * 0.045) })], keys: { opacity: [kf(0.2, 0, E.out), kf(entry * 0.8 + 0.2, 0.55)] } }));
    }
    if (p.reflection)
      // the same model mirrored under the floor line, faint
      layers.push(L.model(src, { ...model, name: 'Reflexo', y: floor + (floor - cy), scaleY: -1, opacity: 0.16, keys: spinKeys }));
    layers.push(L.model(src, { ...model, name: 'Produto', keys: { ...spinKeys, scale: [kf(0, 0.88, E.out), kf(entry, 1, ease.linear, { continuous: true }), kf(end, 1.03)] } }));
    // the camera: arrives from far (dolly), then keeps orbiting slowly to the end. Its target is the frame center
    // (project() fills that in for layer.camera; a recipe sets it itself)
    const cam = L.camera({ name: 'Câmera 3D', mode: '3d', fov: 40, x: W / 2, y: H / 2, keys: {
      dolly: [kf(0, -Math.round(W * 0.6), E.out), kf(entry, 0, ease.linear, { continuous: true }), kf(end, Math.round(W * 0.04))],
      orbitY: [kf(0, -18, E.out), kf(entry, -6, ease.linear, { continuous: true }), kf(end, 8)],
      orbitX: [kf(0, 10, E.out), kf(entry, 4, ease.linear, { continuous: true }), kf(end, 2)],
    } }) as LayerSpec & { props: { centerX: number; centerY: number }; __center?: unknown };
    cam.props.centerX = W / 2;
    cam.props.centerY = H / 2;
    delete cam.__center;
    layers.push(cam);
    if (hasText) {
      const ty = textTop + (t.size * 1.15 * lines) / 2;
      // hidden until the rise is under way: the first letter's top would otherwise peek out of the mask alone
      layers.push(L.text(t.text, { name: 'Nome', x: cx, y: ty, size: t.size, weight: 800, color: p.textColor, lineHeight: 1.1, parallax: 0,
        animate: textAnim.rise({ delay: entry * 0.6, stagger: 0.04 }), keys: { opacity: [kf(0, 0, E.hold), kf(entry * 0.6 + 0.12, 1)] } }));
      if (sub)
        layers.push(L.text(p.subtitle, { name: 'Apoio', x: cx, y: textTop + t.size * 1.15 * lines + sub * 0.85, size: sub, weight: 500, color: p.textColor, opacity: 0.75, parallax: 0,
          animate: textAnim.rise({ delay: entry * 0.6 + 0.2 }) }));
    }
    return {
      placement: 'bottom',
      layers,
      notes: `product-3d-hero: modelo numa caixa de ${boxW}×${boxH} px (fit contain) centrada em (${cx}, ${cy}); ${asset ? `asset ${asset}` : `forma pronta "${p.shape}"`}`
        + (p.reflection ? '; o reflexo desenha o modelo duas vezes (render mais lento)' : ''),
    };
  },
  preview: { duration: 4 },
});

export const MODEL_RECIPES = [productHero];
