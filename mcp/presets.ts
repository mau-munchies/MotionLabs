/** Ready-to-paste objects for project.json (motion_presets in MCP, `motionlabs presets` in the CLI). */
import { BLEND_MODES } from '../src/model/schema';
import { comp, ease, expr, fx, kf, layer, mask, path as motionPath, textAnim, transitions } from '../src/sdk';

/** Ready-to-paste compositing examples (effects, masks, mattes, motion blur, precomps) for a frame size. */
function compositingPresets(width: number, height: number) {
  const cx = width / 2;
  const cy = height / 2;
  const badge = comp('Selo girando', { id: 'selo', width: 400, height: 400, duration: 2 }, [
    layer.ellipse({ x: 200, y: 200, width: 360, height: 360, color: '#C28A0A', keys: { rotation: [kf(0, 0), kf(2, 360)] } }),
    layer.text('NOVO', { x: 200, y: 200, size: 90, color: '#211C17' }),
  ]);
  return {
    note:
      'effects/masks são listas com nomes únicos por camada; anime campos com keyframes["effects.<nome>.<campo>"] e ' +
      '["masks.<nome>.<campo>"]. Máscaras usam coordenadas locais da camada ((0,0) = posição da camada). Copie as camadas inteiras.',
    effects: {
      cardShadow: layer.rect({ name: 'Card com sombra', x: cx, y: cy, width: 640, height: 400, radius: 32, color: '#FAF9F5', duration: 2,
        effects: [fx.dropShadow({ name: 'sombra', opacity: 0.22, angle: 90, distance: 18, softness: 40 })] }),
      neonGlow: layer.text('NEON', { name: 'Neon', x: cx, y: cy, size: 160, color: '#39FF14', duration: 2,
        effects: [fx.glow({ name: 'brilho', radius: 24, intensity: 1.4 })],
        keys: { 'effects.brilho.intensity': [kf(0, 0.6, ease.inOut), kf(0.5, 1.6, ease.inOut), kf(1, 0.6)] },
        expressions: { 'effects.brilho.intensity': expr.loop('pingpong') } }),
      depthBlurPull: layer.rect({ name: 'Fundo desfocando', x: cx, y: cy, width: 600, height: 600, color: '#3A5FA8', duration: 2,
        effects: [fx.blur(24, { name: 'foco', keys: { radius: [kf(0, 24, ease.expoOut), kf(0.8, 0)] } })] }),
      colorGrade: fx.colorAdjust({ name: 'grade', saturation: 0.8, contrast: 1.1, brightness: 1.05 }),
      echoTrail: fx.echo({ name: 'rastro', count: 5, delay: 0.04, decay: 0.55 }),
      // v1.1 light (linear light, CPU): neon edge, bloom of what is bright, a sheen sweeping a title
      neonPanel: layer.rect({ name: 'Painel neon', x: cx, y: cy, width: 720, height: 260, radius: 56, color: '#11131A', duration: 2,
        effects: [fx.edgeGlow({ name: 'neon', color: '#3EC5FF', color2: '#8E6CFF', width: 32, intensity: 1.1 })],
        keys: { 'effects.neon.intensity': [kf(0, 0, ease.expoOut), kf(0.6, 1.1)] } }),
      bloomOnClick: layer.ellipse({ name: 'Luz que acende', x: cx, y: cy, width: 260, height: 260, color: '#FF6A10', duration: 2,
        effects: [fx.bloom({ name: 'luz', threshold: 0.2, intensity: 0, radius: 160, scales: 5 })],
        keys: { 'effects.luz.intensity': [kf(0.3, 0, ease.out), kf(0.7, 2.2), kf(1.6, 1.4)] } }),
      titleSheen: layer.text('Brilho', { name: 'Título com sheen', x: cx, y: cy, size: 160, weight: 800, color: '#8FA2FF', duration: 2,
        effects: [fx.sheen({ name: 'faixa', at: 0.6, duration: 0.8, width: 160, intensity: 1.2 })] }),
    },
    maskReveal: layer.text('Revelação', { name: 'Texto revelado', x: cx, y: cy, size: 140, duration: 2,
      masks: [mask.rect({ name: 'janela', x: 0, y: 0, width: 0, height: 260, feather: 12,
        keys: { width: [kf(0, 0, ease.expoOut), kf(0.7, width)] } })] }),
    textMatteOverPhoto: {
      note: 'a foto só aparece dentro das letras. A camada fonte (texto) fica visible: false; troque assetId pelo id do seu asset.',
      layers: [
        layer.text('VERÃO', { id: 'titulo', name: 'Texto (matte)', x: cx, y: cy, size: Math.round(width * 0.24), weight: 800, visible: false, duration: 2 }),
        layer.image('as_SUA_FOTO', { name: 'Foto dentro do texto', x: cx, y: cy, width, height, duration: 2,
          matte: { layer: 'titulo', mode: 'alpha' }, keys: { scale: [kf(0, 1.15, ease.inOut), kf(2, 1)] } }),
      ],
    },
    motionBlur: {
      note: 'liga por camada; qualidade em settings.shutterAngle (180 = cinema) e settings.motionBlurSamples (8). Use só no que se move rápido.',
      layer: layer.rect({ name: 'Whip', x: cx, y: cy, width: 300, height: 300, radius: 40, color: '#B4552F', duration: 1, motionBlur: true,
        keys: { x: [kf(0, -300, ease.expoOut), kf(0.45, cx)] } }),
    },
    precomp: {
      note: 'coloque a comp em project.comps e desenhe com uma camada "comp". Sem keyframes em props.time ela toca em loop; com props.time você remapeia o tempo (congelar, câmera lenta, reverso).',
      comp: badge,
      loopingLayer: layer.comp(badge, { name: 'Selo em loop', x: width * 0.8, y: height * 0.2, duration: 4 }),
      timeRemapped: layer.comp(badge, { name: 'Selo câmera lenta', x: cx, y: cy, duration: 4,
        timeRemap: [kf(0, 0, ease.inOut), kf(4, 1)] }),
    },
  };
}

/** Everything motion_presets returns, laid out for a width × height frame. */
export function motionPresets(width: number, height: number) {
  return   {
    easing: ease,
    textAnimator: {
      rise: textAnim.rise(),
      risePlusExit: textAnim.rise({ out: textAnim.exitUp() }),
      words: textAnim.words(),
      pop: textAnim.pop(),
      drop: textAnim.drop(),
      center: textAnim.center(),
      typewriter: textAnim.typewriter(),
    },
    transitionLayers: {
      note: 'coloque como ÚLTIMA camada da cena que sai; a próxima cena começa com fundo da mesma cor. start = duração da cena − duração da camada.',
      circle: transitions.circle({ color: '#2F4C34', width, height }),
      bar: transitions.bar({ color: '#2F4C34', width, height }),
    },
    expressions: {
      note:
        'Valor de layer.expressions (caminho → expressão ou lista). Ordem: posterize/loop mudam o tempo, link substitui o valor base, ' +
        'wiggle/oscillate somam por cima. Valem para qualquer caminho numérico ("x", "rotation", "props.width"…).',
      handheld: { x: expr.wiggle(1.2, 8, 1, 2), y: expr.wiggle(1.2, 8, 2, 2), rotation: expr.wiggle(0.8, 1.5, 3) },
      float: { y: expr.oscillate(0.5, 18) },
      pulse: { scale: expr.oscillate(1.5, 0.05) },
      spinForever: { note: 'keyframes rotation 0→90 em 1 s + loop offset = gira sem parar', rotation: expr.loop('offset') },
      bounceBackAndForth: { x: expr.loop('pingpong') },
      stopMotion: { rotation: [expr.posterize(8), expr.wiggle(2, 4)] },
      follower: {
        note: 'segue a camada "lider" com atraso (mesma cena); use ids explícitos',
        x: expr.link('lider', 'x', { delay: 0.12 }),
        y: expr.link('lider', 'y', { delay: 0.12 }),
      },
      holdBlink: {
        note: 'easing hold: segura o valor até o próximo keyframe (pisca, contador, stop-motion). Vai em keyframes, não em expressions.',
        keyframes: { opacity: [kf(0, 1, ease.hold), kf(0.25, 0, ease.hold), kf(0.5, 1, ease.hold), kf(0.75, 0, ease.hold), kf(1, 1)] },
        expressions: { opacity: expr.loop('cycle') },
      },
    },
    motionPath: {
      note:
        'layer.motionPath: posição em curva (substitui x/y — não use keyframes x/y junto). Tangentes inX/inY/outX/outY em px relativos ao ponto; ' +
        'easing de cada ponto = velocidade até o próximo. autoOrient gira a camada na direção do movimento (somado a rotation).',
      swoop: motionPath.smooth(
        [
          { time: 0, x: width * 0.1, y: height * 0.8 },
          { time: 0.8, x: width * 0.5, y: height * 0.35 },
          { time: 1.6, x: width * 0.9, y: height * 0.6 },
        ],
        { autoOrient: true },
      ),
    },
    parenting: {
      note:
        'O filho herda posição, rotação e escala do pai (não a opacidade). x/y do filho ficam NO ESPAÇO DO PAI: (0,0) = ponto de ancoragem do pai. ' +
        'Mesma cena; sem ciclos. Anime o null para mover o grupo inteiro.',
      layers: [
        layer.null({ id: 'grupo', name: 'Controle', x: width / 2, y: height / 2, start: 0, duration: 2,
          keys: { rotation: [kf(0, -8, ease.expoOut), kf(0.8, 0)], scale: [kf(0, 0.6, ease.bouncy), kf(0.7, 1)] } }),
        layer.ellipse({ id: 'lua', parent: 'grupo', x: -width * 0.2, y: 0, width: 160, height: 160, color: '#F2C14E', start: 0, duration: 2 }),
        layer.rect({ id: 'cartao', parent: 'grupo', x: width * 0.15, y: 0, width: 320, height: 200, radius: 28, color: '#3A5FA8',
          blend: 'multiply', start: 0, duration: 2 }),
      ],
    },
    blendModes: `layer.blendMode: ${BLEND_MODES.join(' ')}`,
    compositing: compositingPresets(width, height),
  };
}
