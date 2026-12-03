import { useEffect, useState } from 'react';
import { askAboutLayer } from './agentRequests';
import {
  applyPreset,
  applyStagger,
  clearPreset,
  DEFAULT_PRESET,
  findLayer,
  isAnimated,
  keyframeAtTime,
  layerLocalTime,
  setAnimatedValue,
  snapToFrame,
  toggleKeyframe,
  uid,
  type StaggerOrder,
} from '../model/project';
import { valueAt } from '../model/interpolate';
import { MODEL_SHAPES } from '../model/schema';
import type { Keyframe, Layer, PresetConfig, Project, Scene, TextAnimator, TextAnimPhase, TextProps, TextSelector } from '../model/schema';
import { ANIMATOR_PRESETS, DEFAULT_OUT } from '../model/textAnimator';
import { assets } from '../render/assets';
import { cursorPosition } from '../render/geometry';
import { useEditor } from '../state/store';
import { pickFiles, relinkAsset, ASSET_ACCEPT, duplicateSelection } from './actions';
import { EasingEditor } from './EasingEditor';
import { useAssetsVersion } from './hooks';
import { propLabel } from './Timeline';
import { ExpressionsSection, HierarchyFields, MotionPathSection } from './FoundationPanels';
import { VectorSection } from './VectorPanel';
import { GraphEditor } from './GraphEditor';
import { CompSection, ComponentSection, EffectsSection, MasksSection, ProceduralSection, componentFromSelection, precomposeSelection } from './CompositingPanels';
import { ColorField, EmptyState, NumberField, Section } from './ui';
import { SectionScope, revealSection } from './ui/Section';
import { Tabs } from './ui/Tabs';
import { Menu } from './ui/Menu';
import { Button } from './ui/Button';
import { IconButton } from './ui/IconButton';
import { useKeyLabel } from './shortcutPrefs';
import { textSummary, transformSummary } from './sectionSummary';
import { EditPanel } from './EditPanel';
import { bundledFont } from '../render/bundledFonts';
import { fontFamilies } from './fontFamilies';
import { Icon, type IconName } from './Icon';
import { TextLiveSection } from './TextLivePanel';
import { CONTENT } from './contentDefaults';
import { TextVariableNote } from './VariablesDialog';
import { gestureBlocker, startGestureRecording, useGestureRec } from './GestureRecorder';

/** Changes made while dragging go into one undo step; typed changes merge by key. */
function change(key: string, fn: (p: Project) => void) {
  const s = useEditor.getState();
  if (s.gesture) s.live(fn);
  else s.commit(fn, key);
}
const begin = () => useEditor.getState().beginGesture();
const end = () => useEditor.getState().endGesture();

/** "Gravar movimento": 3-2-1 e o arraste no palco, tocando o projeto, vira keyframes de x/y (GestureRecorder) */
function RecordGestureButton({ layer }: { layer: Layer }) {
  const busy = useGestureRec((s) => s.phase !== 'idle');
  const blocker = gestureBlocker(layer);
  return (
    <button type="button" className="record-gesture" data-testid="record-gesture" disabled={!!blocker || busy}
      title={blocker ?? 'Conta 3-2-1, toca o projeto a partir da agulha e grava o seu arraste no palco como keyframes de X e Y. Um Ctrl+Z desfaz tudo; Esc cancela.'}
      onClick={() => startGestureRecording(layer.id)}>
      <Icon name="circle" size={14} filled />
      Gravar movimento
    </button>
  );
}

export function onLayer(id: string, fn: (l: Layer, p: Project) => void) {
  return (p: Project) => {
    const hit = findLayer(p, id);
    if (hit) fn(hit.layer, p);
  };
}

function KfToggle({ layer, prop, localT }: { layer: Layer; prop: string; localT: number }) {
  const fps = useEditor((s) => s.project.settings.fps);
  const animated = isAnimated(layer, prop);
  const here = !!keyframeAtTime(layer, prop, localT, fps);
  return (
    <button
      className={`kf-toggle ${here ? 'here' : animated ? 'animated' : ''}`}
      data-testid={`kf-toggle-${prop}`}
      title={
        here
          ? 'Remover o keyframe neste instante'
          : animated
            ? 'Adicionar keyframe neste instante (a propriedade já está animada)'
            : 'Animar esta propriedade: cria um keyframe no instante atual. Depois mova o playhead e mude o valor.'
      }
      onClick={() => useEditor.getState().commit(onLayer(layer.id, (l) => toggleKeyframe(l, prop, localT, fps)))}
    >
      <Icon name="diamond" size={13} filled={here} />
    </button>
  );
}

function AnimNumber(props: { layer: Layer; prop: string; localT: number; label: string; step?: number; min?: number; max?: number; precision?: number; tooltip: string; suffix?: string; scene?: Scene }) {
  const { layer, prop, localT } = props;
  const fps = useEditor((s) => s.project.settings.fps);
  const v = valueAt(layer, prop, localT, { scene: props.scene }) as number;
  return (
    <div className="anim-field">
      <NumberField
        label={props.label}
        value={v}
        step={props.step}
        min={props.min}
        max={props.max}
        precision={props.precision}
        tooltip={props.tooltip}
        suffix={props.suffix}
        testId={`prop-${prop}`}
        animated={isAnimated(layer, prop)}
        onBegin={begin}
        onEnd={end}
        onChange={(nv) => change(`${layer.id}:${prop}`, onLayer(layer.id, (l) => setAnimatedValue(l, prop, nv, localT, fps)))}
      />
      <KfToggle layer={layer} prop={prop} localT={localT} />
    </div>
  );
}

function AnimColor({ layer, localT, label, prop = 'color' }: { layer: Layer; localT: number; label: string; prop?: string }) {
  const fps = useEditor((s) => s.project.settings.fps);
  const v = String(valueAt(layer, prop, localT));
  return (
    <div className="anim-field">
      <ColorField
        label={label}
        value={v}
        tooltip="Cor (animável)"
        onChange={(c) => change(`${layer.id}:${prop}`, onLayer(layer.id, (l) => setAnimatedValue(l, prop, c, localT, fps)))}
      />
      <KfToggle layer={layer} prop={prop} localT={localT} />
    </div>
  );
}

function PresetEditor({ layer, side }: { layer: Layer; side: 'in' | 'out' }) {
  const fps = useEditor((s) => s.project.settings.fps);
  const current = side === 'in' ? layer.presetIn : layer.presetOut;
  const [cfg, setCfg] = useState<PresetConfig>(current ?? { ...DEFAULT_PRESET, easing: side === 'in' ? { type: 'easeOut' } : { type: 'easeIn' } });
  const set = (patch: Partial<PresetConfig>) => setCfg({ ...cfg, ...patch });
  const dirLabel = side === 'in' ? { left: 'vem da esquerda', right: 'vem da direita', up: 'vem de cima', down: 'vem de baixo' } : { left: 'sai pela esquerda', right: 'sai pela direita', up: 'sai por cima', down: 'sai por baixo' };

  return (
    <div className="preset">
      <div className="row">
        <select value={cfg.kind} onChange={(e) => set({ kind: e.target.value as PresetConfig['kind'] })} title="Tipo de animação">
          <option value="fade">Fade (opacidade)</option>
          <option value="slide">Slide (desliza + fade)</option>
          <option value="scale">Scale (cresce + fade)</option>
        </select>
        {cfg.kind === 'slide' && (
          <select value={cfg.direction} onChange={(e) => set({ direction: e.target.value as PresetConfig['direction'] })}>
            {(['left', 'right', 'up', 'down'] as const).map((d) => (
              <option key={d} value={d}>{dirLabel[d]}</option>
            ))}
          </select>
        )}
      </div>
      <div className="grid2">
        {cfg.kind !== 'fade' && (
          <NumberField label={cfg.kind === 'slide' ? 'Distância' : 'Escala inicial'} suffix={cfg.kind === 'slide' ? 'px' : '%'} value={cfg.distance} step={1} precision={0}
            onChange={(v) => set({ distance: v })} tooltip={cfg.kind === 'slide' ? 'Quantos pixels o elemento percorre' : 'Tamanho no início (entrada) ou no fim (saída), em % do tamanho normal'} />
        )}
        <NumberField label="Atraso" suffix="s" value={cfg.delay} min={0} step={0.05} onChange={(v) => set({ delay: v })}
          tooltip={side === 'in' ? 'Tempo depois do início da camada até a animação começar' : 'Tempo entre o fim da animação e o fim da camada'} />
        <NumberField label="Duração" suffix="s" value={cfg.duration} min={0.05} step={0.05} onChange={(v) => set({ duration: v })} tooltip="Quanto tempo a animação leva" />
      </div>
      <EasingEditor value={cfg.easing} onChange={(e) => set({ easing: e })} />
      <div className="row">
        <button
          className="primary small"
          data-testid={`apply-preset-${side}`}
          title="Gera keyframes normais e editáveis. Aplicar de novo substitui os keyframes gerados antes."
          onClick={() => useEditor.getState().commit(onLayer(layer.id, (l) => applyPreset(l, side, cfg, fps)))}
        >
          {current ? 'Reaplicar' : 'Aplicar'}
        </button>
        {current && (
          <button className="small" onClick={() => useEditor.getState().commit(onLayer(layer.id, (l) => clearPreset(l, side)))}>
            Remover
          </button>
        )}
      </div>
    </div>
  );
}

function PhaseEditor({ phase, onChange, side }: { phase: TextAnimPhase; onChange: (p: TextAnimPhase) => void; side: 'in' | 'out' }) {
  const set = (patch: Partial<TextAnimPhase>) => onChange({ ...phase, ...patch });
  const from = side === 'in' ? 'De' : 'Para';
  return (
    <>
      <div className="grid2">
        <NumberField label="Atraso" suffix="s" value={phase.delay} min={0} step={0.05} onBegin={begin} onEnd={end} onChange={(v) => set({ delay: v })}
          tooltip={side === 'in' ? 'Espera depois do início da camada' : 'Termina este tempo antes do fim da camada'} />
        <NumberField label="Duração" suffix="s" value={phase.duration} min={0.01} step={0.05} onBegin={begin} onEnd={end} onChange={(v) => set({ duration: v })}
          tooltip="Quanto tempo cada letra/palavra leva para chegar" />
        <NumberField label="Intervalo" suffix="s" value={phase.stagger} min={0} step={0.005} precision={3} onBegin={begin} onEnd={end} onChange={(v) => set({ stagger: v })}
          tooltip="Tempo entre uma letra/palavra e a próxima" />
        <NumberField label={`${from} opac.`} value={phase.opacity} min={0} max={1} step={0.05} onBegin={begin} onEnd={end} onChange={(v) => set({ opacity: v })}
          tooltip="Opacidade no começo (entrada) ou no fim (saída)" />
        <NumberField label={`${from} X`} value={phase.x} step={0.05} onBegin={begin} onEnd={end} onChange={(v) => set({ x: v })}
          tooltip="Deslocamento horizontal, em alturas de linha (1 = uma linha)" />
        <NumberField label={`${from} Y`} value={phase.y} step={0.05} onBegin={begin} onEnd={end} onChange={(v) => set({ y: v })}
          tooltip="Deslocamento vertical, em alturas de linha. Positivo = vem de baixo." />
        <NumberField label={`${from} escala`} value={phase.scale} min={0} step={0.05} onBegin={begin} onEnd={end} onChange={(v) => set({ scale: v })}
          tooltip="Escala de cada letra no começo (entrada) ou no fim (saída)" />
        <NumberField label={`${from} giro`} suffix="°" value={phase.rotation} step={1} precision={0} onBegin={begin} onEnd={end} onChange={(v) => set({ rotation: v })}
          tooltip="Rotação de cada letra" />
        <NumberField label={`${from} desfoque`} suffix="em" value={phase.blur ?? 0} min={0} step={0.05} onBegin={begin} onEnd={end} onChange={(v) => set({ blur: v || undefined })}
          tooltip="Desfoque de cada unidade, em fração do tamanho da fonte (0,3 = bem desfocado)" />
        <NumberField label={`${from} espaçamento`} value={phase.spread ?? 0} step={0.05} onBegin={begin} onEnd={end} onChange={(v) => set({ spread: v || undefined })}
          tooltip="Afasta as unidades do centro da linha (tracking): 1 = o dobro da distância, negativo = juntas" />
        <NumberField label="Espalhar X" value={phase.scatter?.x ?? 0} step={0.1} onBegin={begin} onEnd={end} onChange={(v) => set({ scatter: { ...phase.scatter, x: v || undefined } })}
          tooltip="Deslocamento aleatório extra por unidade (±, em alturas de linha): cada letra vem de um lugar diferente" />
        <NumberField label="Espalhar Y" value={phase.scatter?.y ?? 0} step={0.1} onBegin={begin} onEnd={end} onChange={(v) => set({ scatter: { ...phase.scatter, y: v || undefined } })}
          tooltip="Deslocamento vertical aleatório por unidade (±, em alturas de linha)" />
        <NumberField label="Espalhar giro" suffix="°" value={phase.scatter?.rotation ?? 0} step={5} precision={0} onBegin={begin} onEnd={end} onChange={(v) => set({ scatter: { ...phase.scatter, rotation: v || undefined } })}
          tooltip="Giro aleatório por unidade (±, em graus)" />
      </div>
      <label className="field checkbox" title={`As unidades ${side === 'in' ? 'começam' : 'terminam'} nesta cor e passam para a cor do texto`}>
        <input type="checkbox" checked={!!phase.color} onChange={(e) => set({ color: e.target.checked ? CONTENT.highlight : undefined })} />
        <span>{side === 'in' ? 'Começar' : 'Terminar'} em outra cor</span>
      </label>
      {phase.color && <ColorField label="Cor" value={phase.color} onChange={(c) => set({ color: c })} />}
      <EasingEditor value={phase.easing} onBegin={begin} onEnd={end} onChange={(e) => set({ easing: e })} />
    </>
  );
}

const EXPO_OUT_EASING = { type: 'cubicBezier' as const, x1: 0.16, y1: 1, x2: 0.3, y2: 1 };

const K = 0.5522847498307936;
/** Ready-made curves for text on a path, sized to the text (local space, (0,0) = layer position). */
function pathPreset(kind: 'arc' | 'wave' | 'circle', size: number): NonNullable<TextProps['onPath']>['path'] {
  if (kind === 'circle') {
    const r = size;
    return { vertices: [[0, -r], [r, 0], [0, r], [-r, 0]], inTangents: [[-r * K, 0], [0, -r * K], [r * K, 0], [0, r * K]], outTangents: [[r * K, 0], [0, r * K], [-r * K, 0], [0, -r * K]], closed: true };
  }
  if (kind === 'wave') {
    const w = size * 2.4;
    const a = size * 0.6;
    return {
      vertices: [[-w, 0], [-w / 2, 0], [0, 0], [w / 2, 0], [w, 0]],
      inTangents: [[0, 0], [-w / 4, -a], [-w / 4, a], [-w / 4, -a], [-w / 4, a]],
      outTangents: [[w / 4, -a], [w / 4, a], [w / 4, -a], [w / 4, a], [0, 0]],
      closed: false,
    };
  }
  const w = size * 1.8;
  return { vertices: [[-w, size * 0.4], [0, -size * 0.5], [w, size * 0.4]], inTangents: [[0, 0], [-w * 0.6, 0], [0, 0]], outTangents: [[0, 0], [w * 0.6, 0], [0, 0]], closed: false };
}

/** Text on a path: pick a curve, then slide the text along it (keyframeable offset). */
function TextPathSection({ layer, localT }: { layer: Layer; localT: number }) {
  if (layer.type !== 'text') return null;
  const op = layer.props.onPath ?? null;
  const set = (key: string, fn: (l: Layer) => void) => change(`${layer.id}:${key}`, onLayer(layer.id, fn));
  const setPath = (kind: 'arc' | 'wave' | 'circle' | null) =>
    useEditor.getState().commit(onLayer(layer.id, (l) => {
      if (l.type !== 'text') return;
      if (!kind) {
        l.props.onPath = null;
        for (const k of Object.keys(l.keyframes)) if (k.startsWith('props.onPath.')) delete l.keyframes[k];
        return;
      }
      const size = Math.max(120, l.props.fontSize * Math.max(2, l.props.content.length / 5));
      l.props.onPath = { path: pathPreset(kind, size), offset: 0, align: kind === 'circle' ? 'start' : 'center', baselineShift: 0 };
    }));
  return (
    <Section title="Texto em caminho">
      <p className="muted small-text">As letras seguem uma curva. Anime o Deslocamento para o texto correr por ela.</p>
      <div className="chips">
        <button className="small" data-testid="textpath-arc" onClick={() => setPath('arc')}>Arco</button>
        <button className="small" data-testid="textpath-wave" onClick={() => setPath('wave')}>Onda</button>
        <button className="small" data-testid="textpath-circle" onClick={() => setPath('circle')}>Círculo</button>
        {op && <button className="small" onClick={() => setPath(null)}>Reto (sem caminho)</button>}
      </div>
      {op && (
        <>
          <AnimNumber layer={layer} prop="props.onPath.offset" localT={localT} label="Deslocamento" suffix="px" step={1} tooltip="Distância ao longo do caminho, a partir do ponto de alinhamento" />
          <div className="grid2">
            <label className="field" title="De onde o texto parte: início, meio ou fim do caminho">
              <span className="field-label">Alinhar</span>
              <select value={op.align} onChange={(e) => set('tp-align', (l) => void (l.type === 'text' && l.props.onPath && (l.props.onPath.align = e.target.value as 'start' | 'center' | 'end')))}>
                <option value="start">Início</option>
                <option value="center">Meio</option>
                <option value="end">Fim</option>
              </select>
            </label>
            <NumberField label="Distância da curva" value={op.baselineShift} step={1} precision={0} onBegin={begin} onEnd={end}
              tooltip="Afasta as letras da curva (positivo = para cima)"
              onChange={(v) => set('tp-shift', (l) => void (l.type === 'text' && l.props.onPath && (l.props.onPath.baselineShift = v)))} />
          </div>
        </>
      )}
    </Section>
  );
}

/** AE-style range selector: a window over the text whose start/end/offset can be keyframed. */
function SelectorEditor({ layer, sel, localT, update }: { layer: Layer; sel: TextSelector; localT: number; update: (key: string, fn: (s: TextSelector) => void) => void }) {
  return (
    <>
      <p className="muted small-text">Uma janela sobre o texto (em %): o que estiver dentro recebe os valores abaixo. Anime o deslocamento para varrer o texto (onda, destaque, karaokê).</p>
      <div className="grid2">
        <AnimNumber layer={layer} prop="props.animator.selector.start" localT={localT} label="Início" suffix="%" step={1} tooltip="Começo da janela, em % do texto" />
        <AnimNumber layer={layer} prop="props.animator.selector.end" localT={localT} label="Fim" suffix="%" step={1} tooltip="Fim da janela, em % do texto" />
        <AnimNumber layer={layer} prop="props.animator.selector.offset" localT={localT} label="Deslocamento" suffix="%" step={1} tooltip="Move a janela inteira: de −100 a 100 ela atravessa o texto" />
        <AnimNumber layer={layer} prop="props.animator.selector.amount" localT={localT} label="Força" step={0.05} min={0} max={1} tooltip="Intensidade geral (0 a 1)" />
      </div>
      <label className="field" title="Como a força se distribui dentro da janela">
        <span className="field-label">Forma</span>
        <select value={sel.shape} data-testid="selector-shape" onChange={(e) => update('sel-shape', (x) => void (x.shape = e.target.value as TextSelector['shape']))}>
          <option value="square">Quadrada (liga dentro)</option>
          <option value="rampUp">Rampa subindo</option>
          <option value="rampDown">Rampa descendo</option>
          <option value="triangle">Triângulo</option>
          <option value="round">Redonda</option>
          <option value="smooth">Suave (sino)</option>
        </select>
      </label>
      <div className="grid2">
        <NumberField label="X" value={sel.x} step={0.05} onBegin={begin} onEnd={end} onChange={(v) => update('sel-x', (x) => void (x.x = v))} tooltip="Deslocamento horizontal, em alturas de linha" />
        <NumberField label="Y" value={sel.y} step={0.05} onBegin={begin} onEnd={end} onChange={(v) => update('sel-y', (x) => void (x.y = v))} tooltip="Deslocamento vertical, em alturas de linha (negativo = sobe)" />
        <NumberField label="Escala" value={sel.scale} min={0} step={0.05} onBegin={begin} onEnd={end} onChange={(v) => update('sel-scale', (x) => void (x.scale = v))} tooltip="Escala das unidades selecionadas" />
        <NumberField label="Giro" suffix="°" value={sel.rotation} step={1} precision={0} onBegin={begin} onEnd={end} onChange={(v) => update('sel-rot', (x) => void (x.rotation = v))} tooltip="Rotação das unidades selecionadas" />
        <NumberField label="Opacidade" value={sel.opacity} min={0} max={1} step={0.05} onBegin={begin} onEnd={end} onChange={(v) => update('sel-op', (x) => void (x.opacity = v))} tooltip="Opacidade das unidades selecionadas" />
        <NumberField label="Desfoque" suffix="em" value={sel.blur} min={0} step={0.05} onBegin={begin} onEnd={end} onChange={(v) => update('sel-blur', (x) => void (x.blur = v))} tooltip="Desfoque, em fração do tamanho da fonte" />
      </div>
      <label className="field checkbox">
        <input type="checkbox" checked={!!sel.color} onChange={(e) => update('sel-color+', (x) => void (x.color = e.target.checked ? CONTENT.highlight : undefined))} />
        <span>Trocar a cor</span>
      </label>
      {sel.color && <ColorField label="Cor" value={sel.color} onChange={(c) => update('sel-color', (x) => void (x.color = c))} />}
    </>
  );
}

const NEW_SELECTOR: TextSelector = { start: 0, end: 30, offset: -30, shape: 'smooth', amount: 1, x: 0, y: -0.4, scale: 1.2, rotation: 0, opacity: 1, blur: 0, spread: 0, color: CONTENT.highlight };

function TextAnimatorSection({ layer, localT }: { layer: Layer; localT: number }) {
  if (layer.type !== 'text') return null;
  const anim = layer.props.animator ?? null;
  const update = (key: string, fn: (a: TextAnimator) => void) =>
    change(`${layer.id}:anim:${key}`, onLayer(layer.id, (l) => {
      if (l.type === 'text' && l.props.animator) fn(l.props.animator);
    }));
  const setAnimator = (a: TextAnimator | null) =>
    useEditor.getState().commit(onLayer(layer.id, (l) => {
      if (l.type === 'text') l.props.animator = a ? JSON.parse(JSON.stringify(a)) : null;
    }));
  const removeButton = anim ? (
    <button className="small" onClick={() => setAnimator(null)} title="Remover a animação de texto">Remover</button>
  ) : undefined;

  return (
    <Section title="Animação de texto" right={removeButton}>
      <p className="muted small-text">Anima letra por letra, palavra por palavra ou linha por linha.</p>
      <div className="chips">
        {Object.entries(ANIMATOR_PRESETS).map(([key, p]) => (
          <button key={key} className="small" data-testid={`anim-preset-${key}`} onClick={() => setAnimator({ ...p.animator, out: anim?.out ?? null })}>
            {p.label}
          </button>
        ))}
      </div>
      {!anim && (
        <button className="small" data-testid="anim-selector-only" title="Só um seletor de faixa (sem entrada/saída): onda, destaque, karaokê"
          onClick={() => setAnimator({ unit: 'letter', order: 'forward', seed: 1, clip: false, in: null, out: null, selector: { ...NEW_SELECTOR } })}>
          + Seletor (onda/destaque)
        </button>
      )}
      {anim && (
        <>
          <div className="grid2">
            <label className="field" title="O que anima separadamente">
              <span className="field-label">Unidade</span>
              <select value={anim.unit} onChange={(e) => update('unit', (a) => void (a.unit = e.target.value as TextAnimator['unit']))}>
                <option value="letter">Letra</option>
                <option value="word">Palavra</option>
                <option value="line">Linha</option>
              </select>
            </label>
            <label className="field" title="Em que ordem as unidades entram">
              <span className="field-label">Ordem</span>
              <select value={anim.order} onChange={(e) => update('order', (a) => void (a.order = e.target.value as TextAnimator['order']))}>
                <option value="forward">Normal</option>
                <option value="reverse">Reversa</option>
                <option value="center">Do centro</option>
                <option value="edges">Das pontas</option>
                <option value="random">Aleatória</option>
              </select>
            </label>
          </div>
          <label className="field checkbox" title="Cada linha vira uma janela: as letras surgem de dentro dela, como se saíssem de uma máscara">
            <input type="checkbox" checked={anim.clip} onChange={(e) => update('clip', (a) => void (a.clip = e.target.checked))} />
            <span>Máscara por linha</span>
          </label>
          {anim.order === 'random' && (
            <NumberField label="Semente" value={anim.seed} step={1} precision={0} onChange={(v) => update('seed', (a) => void (a.seed = v))} tooltip="Mesma semente = mesma ordem" />
          )}
          <div className="subhead">Entrada</div>
          {anim.in ? (
            <PhaseEditor side="in" phase={anim.in} onChange={(p) => update('in', (a) => void (a.in = p))} />
          ) : (
            <button className="small" onClick={() => update('in+', (a) => void (a.in = { ...DEFAULT_OUT, y: 1.1, easing: EXPO_OUT_EASING }))}>+ Entrada</button>
          )}
          <div className="subhead">Saída</div>
          {anim.out ? (
            <>
              <PhaseEditor side="out" phase={anim.out} onChange={(p) => update('out', (a) => void (a.out = p))} />
              <button className="small" onClick={() => update('out-', (a) => void (a.out = null))}>Remover saída</button>
            </>
          ) : (
            <button className="small" data-testid="anim-add-out" onClick={() => update('out+', (a) => void (a.out = { ...DEFAULT_OUT }))}>+ Saída</button>
          )}
          <div className="subhead">Seletor (faixa)</div>
          {anim.selector ? (
            <>
              <SelectorEditor layer={layer} sel={anim.selector} localT={localT} update={(key, fn) => update(key, (a) => a.selector && fn(a.selector))} />
              <button className="small" onClick={() => update('sel-', (a) => void (a.selector = null))}>Remover seletor</button>
            </>
          ) : (
            <button className="small" data-testid="anim-add-selector" onClick={() => update('sel+', (a) => void (a.selector = { ...NEW_SELECTOR }))}>+ Seletor</button>
          )}
        </>
      )}
    </Section>
  );
}

function StaggerPanel({ ids }: { ids: string[] }) {
  const fps = useEditor((s) => s.project.settings.fps);
  const [order, setOrder] = useState<StaggerOrder>('forward');
  const [interval, setInterval] = useState(0.1);
  const [seed, setSeed] = useState(1);
  return (
    <Section title={`${ids.length} camadas selecionadas`}>
      <p className="muted small-text">Stagger: desloca o início de cada camada para que entrem uma depois da outra.</p>
      <label className="field">
        <span className="field-label">Ordem</span>
        <select value={order} onChange={(e) => setOrder(e.target.value as StaggerOrder)}>
          <option value="forward">De cima para baixo</option>
          <option value="reverse">De baixo para cima</option>
          <option value="random">Aleatória (com semente)</option>
        </select>
      </label>
      <NumberField label="Intervalo" suffix="s" value={interval} step={0.01} min={0} onChange={setInterval} tooltip="Tempo entre o início de uma camada e o da próxima" />
      {order === 'random' && <NumberField label="Semente" value={seed} step={1} precision={0} onChange={setSeed} tooltip="Mesma semente = mesma ordem sempre" />}
      <button
        className="primary small"
        onClick={() =>
          useEditor.getState().commit((p) => {
            const scene = p.scenes.find((sc) => sc.layers.some((l) => ids.includes(l.id)));
            if (!scene) return;
            // panel order = top-most first
            const layers = [...scene.layers].reverse().filter((l) => ids.includes(l.id));
            applyStagger(layers, order, interval, seed, fps);
          })
        }
      >
        Aplicar stagger
      </button>
    </Section>
  );
}

/** Several keyframes selected: one easing for all of them (and how to move/copy them). */
function MultiKeyframeSection() {
  const refs = useEditor((s) => s.selectedKeyframes);
  const project = useEditor((s) => s.project);
  const first = refs.map((r) => findLayer(project, r.layerId)?.layer.keyframes[r.prop]?.find((k) => k.id === r.id)).find(Boolean);
  if (!first) return null;
  const setAll = (fn: (k: Keyframe) => void) =>
    change('kf:multi:easing', (p) => {
      for (const r of refs) {
        const k = findLayer(p, r.layerId)?.layer.keyframes[r.prop]?.find((x) => x.id === r.id);
        if (k) fn(k);
      }
    });
  return (
    <Section title={`${refs.length} keyframes`} right={<button className="small" onClick={() => useEditor.getState().selectKeyframe(null)} aria-label="Fechar"><Icon name="close" size={14} /></button>}>
      <p className="muted small-text">Arraste qualquer um na linha do tempo para mover o grupo. Ctrl+C / Ctrl+V copia e cola no tempo atual (na camada selecionada). Delete apaga todos.</p>
      <EasingEditor value={first.easing} onBegin={begin} onEnd={end} onChange={(e) => setAll((k) => void (k.easing = JSON.parse(JSON.stringify(e))))} />
    </Section>
  );
}

function KeyframeSection() {
  const [graph, setGraph] = useState(false);
  const ref = useEditor((s) => s.selectedKeyframe);
  const many = useEditor((s) => s.selectedKeyframes.length > 1);
  const project = useEditor((s) => s.project);
  if (many) return <MultiKeyframeSection />;
  if (!ref) return null;
  const hit = findLayer(project, ref.layerId);
  const kf = hit?.layer.keyframes[ref.prop]?.find((k) => k.id === ref.id);
  if (!hit || !kf) return null;
  const list = hit.layer.keyframes[ref.prop]!;
  const isLast = list[list.length - 1].id === kf.id;
  const upd = (key: string, fn: (k: Keyframe) => void) =>
    change(`kf:${kf.id}:${key}`, onLayer(ref.layerId, (l) => {
      const k = l.keyframes[ref.prop]?.find((x) => x.id === ref.id);
      if (k) fn(k);
    }));
  const fps = project.settings.fps;
  return (
    <Section title={`Keyframe · ${propLabel(ref.prop)}`} right={
      <>
        {typeof kf.value === 'number' && list.length >= 2 && (
          <button className="small" data-testid="open-graph" title="Editor de gráfico: curva do valor e alças de velocidade (como no After Effects)" onClick={() => setGraph(true)}>Gráfico</button>
        )}
        <button className="small" onClick={() => useEditor.getState().selectKeyframe(null)} aria-label="Fechar"><Icon name="close" size={14} /></button>
      </>
    }>
      {graph && <GraphEditor layerId={ref.layerId} prop={ref.prop} onClose={() => setGraph(false)} />}
      <NumberField label="Tempo" suffix="s" value={hit.scene.start + hit.layer.start + kf.time} step={1 / fps} precision={3} min={0}
        tooltip="Momento do keyframe (tempo do vídeo)" onBegin={begin} onEnd={end}
        onChange={(v) => upd('time', (k) => void (k.time = Math.max(0, snapToFrame(v - hit.scene.start - hit.layer.start, fps))))} />
      {typeof kf.value === 'number' ? (
        <NumberField label="Valor" value={kf.value} step={ref.prop === 'opacity' || ref.prop === 'scale' ? 0.01 : 1} tooltip="Valor da propriedade neste keyframe"
          onBegin={begin} onEnd={end} onChange={(v) => upd('value', (k) => void (k.value = v))} />
      ) : (
        <ColorField label="Valor" value={kf.value} onChange={(v) => upd('value', (k) => void (k.value = v))} />
      )}
      {typeof kf.value === 'number' && (
        <label className="field checkbox" title="Contínuo: a curva passa por este keyframe sem parar — a velocidade que chega é a que sai (como o auto-bezier/continuous do After Effects). Numa mola, ela sai já em movimento.">
          <input type="checkbox" data-testid="kf-continuous" checked={!!kf.continuous}
            onChange={(e) => upd('continuous', (k) => {
              if (e.target.checked) k.continuous = true;
              else delete k.continuous;
            })} />
          <span>Passar sem parar (contínuo)</span>
        </label>
      )}
      {isLast ? (
        <p className="muted small-text">Último keyframe: a curva vale para o trecho até o próximo keyframe, e este não tem próximo.</p>
      ) : (
        <EasingEditor value={kf.easing} onBegin={begin} onEnd={end} onChange={(e) => upd('easing', (k) => void (k.easing = e))} />
      )}
    </Section>
  );
}

const ICON: Record<Layer['type'], IconName> = { text: 'text', shape: 'rect', image: 'image', cursor: 'cursor', null: 'diamond', vector: 'circle', comp: 'film', procedural: 'sparkle', component: 'layers', camera: 'camera', video: 'play', html: 'layers', model: 'cube' };
const KIND: Record<Layer['type'], string> = { text: 'Texto', shape: 'Forma', image: 'Imagem', cursor: 'Cursor', null: 'Null · controle', vector: 'Vetor', comp: 'Composição', procedural: 'Procedural', component: 'Componente', camera: 'Câmera', video: 'Vídeo', html: 'HTML', model: 'Modelo 3D' };
const ANIM_SECTIONS = ['Animação de entrada', 'Animação de saída', 'Animação de texto', 'Trajetória', 'Expressões'];

/** the head of the Inspector: the segmented tabs (or, with no tabs, the name) and, for one layer, the ⋯ menu with its layer-level actions */
function InspectorHead({ children }: { children?: React.ReactNode }) {
  return <div className="panel-head">{children ?? <span className="panel-name">Inspector</span>}</div>;
}

function InspectorMenu({ layer }: { layer: Layer }) {
  const only = () => useEditor.getState().selectLayers([layer.id]);
  return (
    <Menu compact label="Mais opções da camada" testId="layer-menu" className="insp-menu" items={[
      { label: 'Duplicar', icon: 'copy', testId: 'layer-menu-duplicate', onSelect: () => { only(); duplicateSelection(); } },
      { label: 'Precompor', icon: 'layers', testId: 'layer-menu-precompose', onSelect: () => { only(); void precomposeSelection(); } },
      { label: 'Criar componente', icon: 'component', testId: 'layer-menu-component', onSelect: () => { only(); void componentFromSelection(); } },
      { label: 'Pedir ao agente sobre esta camada', icon: 'comment', testId: 'layer-menu-ask-agent', onSelect: () => { void askAboutLayer(layer.id); } },
      { separator: true },
      { label: 'Excluir', icon: 'trash', danger: true, testId: 'layer-menu-delete', onSelect: () => useEditor.getState().commit((p) => { const hit = findLayer(p, layer.id); if (hit) hit.scene.layers = hit.scene.layers.filter((l) => l.id !== layer.id); }) },
    ]} />
  );
}

const sec1 = (n: number) => n.toFixed(1).replace('.', ',');

/** Layer identity under the head: type icon (32 px), name, type and time span, and the button that clears the selection. */
function InspectorIdentity({ layer }: { layer: Layer }) {
  const kind = layer.type === 'model' ? `${KIND.model} · ${layer.props.assetId ? 'arquivo' : 'forma pronta'}` : KIND[layer.type];
  return (
    <div className="insp-id" data-testid="layer-identity">
      <span className="tile"><Icon name={ICON[layer.type]} size={17} /></span>
      <div><b>{layer.name}</b><span className="kind">{kind} · {sec1(layer.start)}–{sec1(layer.start + layer.duration)} s</span></div>
      <IconButton icon="close" aria-label="Limpar seleção" data-testid="inspector-clear" className="insp-clear" onClick={() => useEditor.getState().selectLayers([])} />
    </div>
  );
}

/** the fixed foot: asks the agent about the selected layer (the same request as the ⋯ menu and the A key) */
function InspectorAsk({ layer }: { layer: Layer }) {
  const key = useKeyLabel('ask-agent');
  return (
    <div className="insp-foot">
      <Button pill className="insp-ask" data-testid="inspector-ask" onClick={() => { void askAboutLayer(layer.id); }}>
        <Icon name="comment" size={14} /><span className="insp-ask-label">Perguntar ao agente sobre a {layer.name}</span>{key && <kbd aria-hidden="true">{key}</kbd>}
      </Button>
    </div>
  );
}

export function PropertiesPanel() {
  const project = useEditor((s) => s.project);
  const time = useEditor((s) => s.time);
  const selected = useEditor((s) => s.selectedLayerIds);
  useAssetsVersion();
  const [tab, setTab] = useState('design');
  // an action that targets a section opens it (and switches to its tab)
  useEffect(() => {
    const on = (e: Event) => setTab(ANIM_SECTIONS.includes((e as CustomEvent<string>).detail) ? 'anim' : 'design');
    window.addEventListener('inspector-reveal', on);
    return () => window.removeEventListener('inspector-reveal', on);
  }, []);
  const fps = project.settings.fps;

  if (selected.length > 1) {
    return (
      <div className="props">
        <InspectorHead />
        <div className="props-body">
        <Section title="Precompor">
          <p className="muted small-text">Agrupa as camadas selecionadas numa composição reutilizável (com loop, velocidade e time remap).</p>
          <button className="small" data-testid="precompose" onClick={() => precomposeSelection()}>Precompor seleção</button>
          <button className="small" data-testid="make-component" title="Vira um componente reutilizável: textos e cores viram parâmetros editáveis" onClick={() => componentFromSelection()}>Criar componente</button>
        </Section>
        <StaggerPanel ids={selected} />
        </div>
      </div>
    );
  }
  const hit = selected.length === 1 ? findLayer(project, selected[0]) : null;
  if (!hit) {
    return (
      <div className="props">
        <InspectorHead />
        <div className="props-body">
        <KeyframeSection />
        <Section title="Composição">
          <div className="composition-summary"><div className="format-preview"><span style={{ aspectRatio: `${project.settings.width}/${project.settings.height}` }} /></div><strong>{project.settings.aspect === 'custom' ? 'Personalizado' : project.settings.aspect}</strong><span>{project.settings.width} × {project.settings.height} px</span><div className="composition-stats"><span><b>{project.settings.fps}</b> fps</span><span><b>{project.settings.durationSec.toFixed(1)}</b> segundos</span></div></div>
        </Section>
        <EmptyState icon="cursor" title="Nada selecionado" help="Clique numa camada no palco ou na lista. Shift soma à seleção." />
        <div className="motion-tip"><Icon name="diamond" size={17} /><div><strong>Seu primeiro keyframe</strong><p>Clique no losango ao lado de uma propriedade. Avance no tempo e mude o valor para criar movimento.</p></div></div>
        </div>
      </div>
    );
  }
  const { layer, scene } = hit;
  const localT = layerLocalTime(scene, layer, time);
  const set = (key: string, fn: (l: Layer) => void) => change(`${layer.id}:${key}`, onLayer(layer.id, fn));
  // fonts bundled with the engine first (they render the same in the editor and the export), then system ones and imports
  const families = fontFamilies(project);

  return (
    <div className="props" data-testid="properties">
      <SectionScope.Provider value={layer.type}>
      <Tabs label="Inspector" value={tab} onChange={setTab} layout={(rail, panels) => (<>
        <InspectorHead>{rail}<InspectorMenu layer={layer} /></InspectorHead>
        <InspectorIdentity layer={layer} />
        <div className="props-body">
          <SectionScope.Provider value={null}><KeyframeSection /></SectionScope.Provider>
          {panels}
        </div>
        <InspectorAsk layer={layer} />
      </>)} items={[
        { value: 'design', label: 'Design', testId: 'inspector-tab-design', content: (<>
      <Section title="Camada">
        <label className="field">
          <span className="field-label">Nome</span>
          <input value={layer.name} onChange={(e) => set('name', (l) => void (l.name = e.target.value))} />
        </label>
        <div className="grid2">
          <NumberField label="Início" suffix="s" value={layer.start} min={0} step={1 / fps} precision={3} onBegin={begin} onEnd={end}
            tooltip="Quando a camada aparece, contado a partir do início da cena" onChange={(v) => set('start', (l) => void (l.start = snapToFrame(v, fps)))} />
          <NumberField label="Duração" suffix="s" value={layer.duration} min={1 / fps} step={1 / fps} precision={3} onBegin={begin} onEnd={end}
            tooltip="Por quanto tempo a camada fica visível" onChange={(v) => set('duration', (l) => void (l.duration = Math.max(1 / fps, snapToFrame(v, fps))))} />
        </div>
        <HierarchyFields layer={layer} scene={scene} />
      </Section>

      <EditPanel layer={layer} scene={scene} />

      <Section title="Transformação" summary={transformSummary({ x: valueAt(layer, 'x', localT, { scene }) as number, y: valueAt(layer, 'y', localT, { scene }) as number, rotation: valueAt(layer, 'rotation', localT, { scene }) as number })}>
        {!(layer.type === 'cursor' && layer.props.points.length > 0) && !layer.motionPath?.points.length && (
          <>
            <AnimNumber layer={layer} scene={scene} prop="x" localT={localT} label="X" tooltip="Posição horizontal do ponto de ancoragem, em pixels (relativa ao pai, se houver)" />
            <AnimNumber layer={layer} scene={scene} prop="y" localT={localT} label="Y" tooltip="Posição vertical do ponto de ancoragem, em pixels (relativa ao pai, se houver)" />
          </>
        )}
        <AnimNumber layer={layer} prop="scale" localT={localT} label="Escala" step={0.01} min={0} precision={3} tooltip="1 = tamanho normal, 2 = dobro" />
        <AnimNumber layer={layer} prop="scaleX" localT={localT} label="Esticar X" step={0.01} min={0} precision={3} tooltip="Estica só na horizontal (1 = normal). Bom para barras que crescem e squash & stretch." />
        <AnimNumber layer={layer} prop="scaleY" localT={localT} label="Esticar Y" step={0.01} min={0} precision={3} tooltip="Estica só na vertical (1 = normal)" />
        <AnimNumber layer={layer} prop="rotation" localT={localT} label="Rotação" suffix="°" step={1} precision={1} tooltip="Giro em graus, em torno do ponto de ancoragem" />
        <AnimNumber layer={layer} prop="opacity" localT={localT} label="Opacidade" step={0.01} min={0} max={1} tooltip="0 = invisível, 1 = totalmente visível" />
        {layer.type !== 'cursor' && layer.type !== 'null' && layer.type !== 'camera' && (
          <>
            <AnimNumber layer={layer} prop="anchorX" localT={localT} label="Âncora X" step={0.01} precision={3}
              tooltip="Ponto em torno do qual a camada gira e escala. 0 = borda esquerda, 0.5 = centro, 1 = borda direita" />
            <AnimNumber layer={layer} prop="anchorY" localT={localT} label="Âncora Y" step={0.01} precision={3}
              tooltip="0 = topo, 0.5 = centro, 1 = base" />
          </>
        )}
        <RecordGestureButton layer={layer} />
      </Section>

      {layer.type !== 'camera' && (
        <Section title="Plano 3D">
          <AnimNumber layer={layer} scene={scene} prop="rotationX" localT={localT} label="Rotação X" suffix="°" step={1} precision={1} tooltip="Inclina o plano em torno do eixo horizontal" />
          <AnimNumber layer={layer} scene={scene} prop="rotationY" localT={localT} label="Rotação Y" suffix="°" step={1} precision={1} tooltip="Gira o plano em torno do eixo vertical" />
          <AnimNumber layer={layer} scene={scene} prop="z" localT={localT} label="Profundidade" suffix="px" tooltip="Positivo afasta; negativo aproxima. Num null, move também os filhos." />
        </Section>
      )}

      <VectorSection layer={layer} localT={localT} />
      <CompSection layer={layer} localT={localT} />
      <ProceduralSection layer={layer} localT={localT} />
      <ComponentSection layer={layer} localT={localT} />
      <EffectsSection layer={layer} localT={localT} />
      <MasksSection layer={layer} scene={scene} localT={localT} />

      {layer.type === 'camera' && (
        <Section title="Câmera">
          <p className="muted small-text">Não aparece no vídeo. A posição é o ponto mostrado no centro do quadro: mova para fazer pan, use Escala para zoom (2 = 2×) e Rotação para inclinar a cena. Camadas seguem a câmera conforme a Paralaxe delas.</p>
          <label className="field checkbox">
            <input type="checkbox" data-testid="camera-3d" checked={layer.props.mode === '3d'} onChange={(e) => set('camera-mode', (l) => {
              if (l.type !== 'camera') return;
              l.props.mode = e.target.checked ? '3d' : '2d';
              l.props.fov ??= 40; l.props.orbitX ??= 0; l.props.orbitY ??= 0; l.props.dolly ??= 0;
            })} />
            <span>Câmera 3D</span>
          </label>
          {layer.props.mode === '3d' && <>
            <p className="muted small-text">X/Y e Alvo Z definem o ponto observado. Órbita gira ao redor dele; dolly positivo aproxima. Camadas com paralaxe zero ficam fixas na tela.</p>
            <AnimNumber layer={layer} scene={scene} prop="props.orbitX" localT={localT} label="Órbita X" suffix="°" precision={1} tooltip="Órbita vertical ao redor do ponto observado" />
            <AnimNumber layer={layer} scene={scene} prop="props.orbitY" localT={localT} label="Órbita Y" suffix="°" precision={1} tooltip="Órbita horizontal ao redor do ponto observado" />
            <AnimNumber layer={layer} scene={scene} prop="props.dolly" localT={localT} label="Dolly" suffix="px" tooltip="Positivo aproxima a câmera do alvo; negativo afasta. A distância mínima do alvo é 1 px." />
            <AnimNumber layer={layer} scene={scene} prop="props.fov" localT={localT} label="Campo de visão" suffix="°" min={1} max={179} precision={1} tooltip="Campo de visão horizontal: menor amplia a imagem, maior abre o enquadramento" />
            <AnimNumber layer={layer} scene={scene} prop="z" localT={localT} label="Alvo Z" suffix="px" tooltip="Profundidade do ponto observado pela câmera" />
          </>}
          <label className="field checkbox" title="Desfoque de movimento em todas as camadas que seguem a câmera: chicotadas (whip pan) e zooms rápidos ficam com rastro, como numa câmera real">
            <input type="checkbox" data-testid="camera-blur" checked={!!layer.props.motionBlur}
              onChange={(e) => set('camblur', (l) => void (l.type === 'camera' && (l.props.motionBlur = e.target.checked || undefined)))} />
            <span>Desfoque de movimento da câmera</span>
          </label>
        </Section>
      )}
      {layer.type !== 'camera' && (
        <Section title="Câmera">
          <NumberField label="Paralaxe" value={layer.parallax ?? 1} step={0.05} onBegin={begin} onEnd={end}
            tooltip="Quanto a câmera da cena move esta camada: 1 = normal, 0 = fixa na tela (legendas, logo), 0.3 = fundo distante, 1.5 = primeiro plano"
            onChange={(v) => set('parallax', (l) => void (l.parallax = v === 1 ? undefined : v))} />
        </Section>
      )}
      {layer.type === 'null' && (
        <Section title="Null (controle)">
          <p className="muted small-text">Não aparece no vídeo. Defina-o como “Pai” de outras camadas para movê-las, girá-las e escalá-las juntas.</p>
          <NumberField label="Tamanho" value={layer.props.size} min={10} precision={0} onBegin={begin} onEnd={end} tooltip="Tamanho do marcador no editor"
            onChange={(v) => set('nsize', (l) => void (l.type === 'null' && (l.props.size = v)))} />
        </Section>
      )}

      {layer.type === 'text' && (
        <Section title="Texto" summary={textSummary(layer.props.fontFamily, valueAt(layer, 'props.fontSize', localT) as number)}>
          <textarea
            data-testid="text-content"
            value={layer.props.content}
            rows={3}
            onChange={(e) => set('content', (l) => {
              if (l.type !== 'text') return;
              l.props.content = e.target.value;
              // runs no longer matching the text would be ignored by the renderer: drop them (Texto vivo → Trechos)
              if (l.props.spans && l.props.spans.map((s) => s.text).join('') !== l.props.content) l.props.spans = null;
            })}
          />
          <TextVariableNote layerId={layer.id} layerName={layer.name} content={layer.props.content} />
          <label className="field" title="Fonte. Importe TTF/OTF/WOFF2 para usar fontes próprias.">
            <span className="field-label">Fonte</span>
            <select value={layer.props.fontFamily} onChange={(e) => set('font', (l) => void (l.type === 'text' && (l.props.fontFamily = e.target.value)))}>
              {(families.includes(layer.props.fontFamily) ? families : [layer.props.fontFamily, ...families]).map((f) => (
                <option key={f} value={f} title={bundledFont(f)?.use}>{bundledFont(f) ? `${f} (incluída)` : f}</option>
              ))}
            </select>
          </label>
          <div className="grid2">
            <AnimNumber layer={layer} prop="props.fontSize" localT={localT} label="Tamanho" suffix="px" min={1} step={1} precision={0} tooltip="Tamanho da fonte em pixels do vídeo (animável)" />
            <AnimNumber layer={layer} prop="props.fontWeight" localT={localT} label="Peso" min={100} max={900} step={50} precision={0}
              tooltip="Espessura da fonte (100–900, animável). Inter, Oswald, Space Grotesk, Playfair, Unbounded e JetBrains Mono têm versão variável: qualquer peso e transição suave; as outras usam o peso mais próximo que têm." />
            <AnimNumber layer={layer} prop="props.lineHeight" localT={localT} label="Entrelinha" min={0.5} step={0.05} tooltip="Espaço entre linhas (1 = justo, 1.5 = arejado)" />
            <AnimNumber layer={layer} prop="props.letterSpacing" localT={localT} label="Espaçamento" suffix="px" step={0.5} precision={1} tooltip="Espaço extra entre letras (animável: ótimo para títulos que 'respiram')" />
          </div>
          <div className="field">
            <span className="field-label">Alinhamento</span>
            <div className="seg">
              {(['left', 'center', 'right'] as const).map((a) => (
                <button key={a} className={layer.props.align === a ? 'on' : ''} title={{ left: 'Esquerda', center: 'Centro', right: 'Direita' }[a]}
                  onClick={() => set('align', (l) => void (l.type === 'text' && (l.props.align = a)))}>
                  <Icon name={a === 'left' ? 'alignLeft' : a === 'right' ? 'alignRight' : 'alignCenter'} size={16} />
                </button>
              ))}
            </div>
          </div>
          <AnimColor layer={layer} localT={localT} label="Cor" />
        </Section>
      )}

      {layer.type === 'text' && <TextPathSection layer={layer} localT={localT} />}
      {layer.type === 'text' && <TextLiveSection layer={layer} />}

      {layer.type === 'shape' && (
        <Section title="Forma">
          <div className="seg">
            {(['rect', 'ellipse'] as const).map((s) => (
              <button key={s} className={layer.props.shape === s ? 'on' : ''} onClick={() => set('shape', (l) => void (l.type === 'shape' && (l.props.shape = s)))}>
                {s === 'rect' ? 'Retângulo' : 'Elipse'}
              </button>
            ))}
          </div>
          <div className="grid2">
            <AnimNumber layer={layer} prop="props.width" localT={localT} label="Largura" min={1} precision={0} tooltip="Largura em pixels (animável: botões que viram pílulas, barras)" />
            <AnimNumber layer={layer} prop="props.height" localT={localT} label="Altura" min={1} precision={0} tooltip="Altura em pixels (animável)" />
            {layer.props.shape === 'rect' && (
              <AnimNumber layer={layer} prop="props.cornerRadius" localT={localT} label="Cantos" min={0} precision={0} tooltip="Raio dos cantos (animável: quadrado → círculo)" />
            )}
            <AnimNumber layer={layer} prop="props.strokeWidth" localT={localT} label="Contorno" suffix="px" min={0} precision={1} tooltip="Espessura da borda (0 = sem borda)" />
          </div>
          <AnimColor layer={layer} localT={localT} label="Preenchimento" />
          {layer.props.strokeWidth > 0 && (
            <AnimColor layer={layer} localT={localT} label="Cor da borda" prop="props.strokeColor" />
          )}
        </Section>
      )}

      {(layer.type === 'image' || layer.type === 'video') && (() => {
        const asset = project.assets.find((a) => a.id === (layer.props as { assetId: string }).assetId);
        const missing = assets.isMissing(layer.props.assetId);
        return (
          <Section title={layer.type === 'video' ? 'Vídeo' : 'Imagem'}>
            <p className="muted small-text ellipsis">{asset?.originalName ?? 'asset removido'}</p>
            {missing && asset && (
              <div className="error">
                Arquivo não encontrado.{' '}
                <button className="small" onClick={async () => {
                  const [f] = await pickFiles(ASSET_ACCEPT, false);
                  if (f) await relinkAsset(asset.id, f);
                }}>Relink</button>
              </div>
            )}
            <div className="grid2">
              <NumberField label="Largura" value={layer.props.width} min={1} precision={0} onBegin={begin} onEnd={end} tooltip="Largura desenhada em pixels"
                onChange={(v) => set('w', (l) => {
                  if (l.type !== 'image' && l.type !== 'video') return;
                  const ratio = l.props.height / l.props.width;
                  l.props.width = v;
                  l.props.height = Math.max(1, Math.round(v * ratio));
                })} />
              <NumberField label="Altura" value={layer.props.height} min={1} precision={0} onBegin={begin} onEnd={end} tooltip="Altura desenhada em pixels"
                onChange={(v) => set('h', (l) => {
                  if (l.type !== 'image' && l.type !== 'video') return;
                  const ratio = l.props.width / l.props.height;
                  l.props.height = v;
                  l.props.width = Math.max(1, Math.round(v * ratio));
                })} />
            </div>
            {asset?.width && (
              <button className="small" title="Voltar para o tamanho em pixels do arquivo original"
                onClick={() => set('orig', (l) => void ((l.type === 'image' || l.type === 'video') && Object.assign(l.props, { width: asset.width, height: asset.height })))}>
                Tamanho original ({asset.width}×{asset.height})
              </button>
            )}
          </Section>
        );
      })()}

      {layer.type === 'model' && (() => {
        const asset = project.assets.find((a) => a.id === layer.props.assetId);
        const failed = assets.models.get(layer.props.assetId);
        const onM = (key: string, fn: (p: Extract<Layer, { type: 'model' }>['props']) => void) => set(key, (l) => void (l.type === 'model' && fn(l.props)));
        const LIGHT_NAMES: Record<string, string> = { key: 'Luz principal', fill: 'Luz de preenchimento' };
        return (
          <Section title="Modelo 3D">
            <p className="muted small-text ellipsis">
              {!layer.props.assetId ? `forma pronta: ${layer.props.shape ?? '—'}` : asset?.originalName ?? 'asset removido'}{asset?.triangles ? ` · ${asset.triangles.toLocaleString('pt-BR')} triângulos` : ''}
            </p>
            {failed?.status === 'missing' && <div className="error" data-testid="model-error">{failed.error ?? 'Não foi possível carregar o modelo.'}</div>}
            {!layer.props.assetId && (
              <>
                <label className="field" title="Forma pronta, sem arquivo">
                  <span className="field-label">Forma</span>
                  <select value={layer.props.shape ?? ''} data-testid="model-shape" onChange={(e) => onM('model-shape', (p) => void (p.shape = e.target.value as NonNullable<typeof p.shape>))}>
                    {MODEL_SHAPES.map((sh) => <option key={sh} value={sh}>{sh}</option>)}
                  </select>
                </label>
                <AnimColor layer={layer} localT={localT} label="Cor do corpo" prop="props.color" />
                <AnimColor layer={layer} localT={localT} label="Cor do detalhe" prop="props.accentColor" />
                <label className="field" title="Acabamento do corpo">
                  <span className="field-label">Acabamento</span>
                  <select value={layer.props.finish} data-testid="model-finish" onChange={(e) => onM('model-finish', (p) => void (p.finish = e.target.value as typeof p.finish))}>
                    <option value="brilhante">Brilhante</option>
                    <option value="fosco">Fosco</option>
                    <option value="metal">Metal</option>
                  </select>
                </label>
              </>
            )}
            <p className="muted small-text">Sempre 3D: gire com Rotação X/Y/Z e afaste com Z (acima). As luzes ficam paradas no mundo enquanto o modelo gira.</p>
            <div className="grid2">
              <AnimNumber layer={layer} prop="props.width" localT={localT} label="Largura" min={1} precision={0} tooltip="Largura da caixa onde o modelo é encaixado (px)" />
              <AnimNumber layer={layer} prop="props.height" localT={localT} label="Altura" min={1} precision={0} tooltip="Altura da caixa onde o modelo é encaixado (px)" />
            </div>
            <label className="field" title="Como o modelo entra na caixa: inteiro (conter), preenchendo (cobrir) ou 1 unidade = 1 px (nenhum)">
              <span className="field-label">Encaixe</span>
              <select value={layer.props.fit} data-testid="model-fit" onChange={(e) => onM('model-fit', (p) => void (p.fit = e.target.value as typeof p.fit))}>
                <option value="contain">Conter (inteiro)</option>
                <option value="cover">Cobrir</option>
                <option value="none">Nenhum (1 unidade = 1 px)</option>
              </select>
            </label>
            <div className="grid2">
              <AnimNumber layer={layer} prop="props.ambient" localT={localT} label="Ambiente" min={0} step={0.05} precision={2} tooltip="Intensidade da luz ambiente (céu de cima, chão de baixo)" />
              <AnimNumber layer={layer} prop="props.exposure" localT={localT} label="Exposição" min={0} step={0.05} precision={2} tooltip="Multiplica toda a luz (1 = normal)" />
            </div>
            <AnimColor layer={layer} localT={localT} label="Céu" prop="props.skyColor" />
            <AnimColor layer={layer} localT={localT} label="Chão" prop="props.groundColor" />
            {layer.props.lights.map((l, i) => (
              <div key={l.id} className="subsection" data-testid={`model-light-${l.id}`}>
                <p className="small-text"><strong>{LIGHT_NAMES[l.id] ?? `Luz ${i + 1}`}</strong></p>
                <div className="grid2">
                  <AnimNumber layer={layer} prop={`props.lights.${l.id}.intensity`} localT={localT} label="Intensidade" min={0} step={0.05} precision={2} tooltip="Força da luz (0 = apagada)" />
                  <AnimNumber layer={layer} prop={`props.lights.${l.id}.azimuth`} localT={localT} label="Direção" suffix="°" precision={0} tooltip="De onde vem a luz: 0 = do lado da câmera, 90 = da direita, −90 = da esquerda, 180 = de trás" />
                  <AnimNumber layer={layer} prop={`props.lights.${l.id}.elevation`} localT={localT} label="Altura" suffix="°" precision={0} tooltip="90 = de cima, 0 = na altura do modelo, negativo = de baixo" />
                </div>
                <AnimColor layer={layer} localT={localT} label="Cor" prop={`props.lights.${l.id}.color`} />
              </div>
            ))}
            <div className="grid2">
              <AnimNumber layer={layer} prop="props.rim" localT={localT} label="Contorno" min={0} step={0.05} precision={2} tooltip="Luz de contorno (rim) nas bordas do modelo" />
              <AnimNumber layer={layer} prop="props.specular" localT={localT} label="Reflexo" min={0} step={0.05} precision={2} tooltip="Força dos reflexos especulares (1 = conforme o material)" />
            </div>
            <AnimColor layer={layer} localT={localT} label="Cor do contorno" prop="props.rimColor" />
            <label className="field checkbox" title="Esconde as faces vistas por trás (materiais de dupla face sempre mostram os dois lados)">
              <input type="checkbox" data-testid="model-cull" checked={layer.props.cull} onChange={(e) => onM('model-cull', (p) => void (p.cull = e.target.checked))} />
              <span>Esconder faces de trás</span>
            </label>
            <label className="field checkbox" title="Facetas planas em vez de sombreamento suave">
              <input type="checkbox" data-testid="model-flat" checked={layer.props.flatShading} onChange={(e) => onM('model-flat', (p) => void (p.flatShading = e.target.checked))} />
              <span>Facetado</span>
            </label>
          </Section>
        );
      })()}

      {layer.type === 'video' && (() => {
        const asset = project.assets.find((a) => a.id === layer.props.assetId);
        const onV = (key: string, fn: (p: Extract<Layer, { type: 'video' }>['props']) => void) => set(key, (l) => void (l.type === 'video' && fn(l.props)));
        const remapped = Boolean(layer.keyframes['props.time']?.length);
        return (
          <Section title="Reprodução">
            {asset && <p className="muted small-text">{asset.fps} fps · {asset.duration} s · {asset.hasAudio ? 'com áudio' : 'sem áudio'}</p>}
            <div className="grid2">
              <NumberField label="Início (trim)" value={layer.props.trimIn} min={0} max={asset?.duration} step={0.1} precision={2} suffix="s" onBegin={begin} onEnd={end}
                tooltip="Segundos pulados no começo do clipe" testId="video-trim" onChange={(v) => onV('trim', (p) => void (p.trimIn = v))} />
              <NumberField label="Velocidade" value={layer.props.playbackRate} min={0.1} max={8} step={0.05} precision={2} suffix="×" onBegin={begin} onEnd={end}
                tooltip="1 = normal, 0.5 = câmera lenta" onChange={(v) => onV('rate', (p) => void (p.playbackRate = v))} />
            </div>
            <NumberField label="Volume do áudio" value={layer.props.volume} min={0} max={4} step={0.05} precision={2} onBegin={begin} onEnd={end}
              tooltip="Ganho do áudio do clipe no MP4 (1 = original)" onChange={(v) => onV('vol', (p) => void (p.volume = v))} />
            <label className="field checkbox"><input type="checkbox" checked={layer.props.loop} onChange={(e) => onV('loop', (p) => void (p.loop = e.target.checked))} /><span>Repetir em loop</span></label>
            <label className="field checkbox"><input type="checkbox" checked={layer.props.muted} onChange={(e) => onV('mute', (p) => void (p.muted = e.target.checked))} /><span>Sem o áudio do clipe no MP4</span></label>
            {asset?.duration ? (
              <button className="small" title="Faz a camada durar o que resta do clipe (depois do trim, na velocidade atual)"
                onClick={() => set('fit', (l) => void (l.type === 'video' && (l.duration = Math.max(0.1, Math.round(((asset.duration! - l.props.trimIn) / l.props.playbackRate) * 1000) / 1000))))}>
                Duração = clipe
              </button>
            ) : null}
            {remapped && <p className="muted small-text">Tempo remapeado (props.time): mostra esse instante do clipe; o áudio dele não vai para o MP4.</p>}
          </Section>
        );
      })()}

      {layer.type === 'cursor' && (
        <Section title="Cursor">
          <div className="seg">
            {(['arrow', 'dot', 'touch'] as const).map((s) => (
              <button key={s} className={layer.props.style === s ? 'on' : ''} onClick={() => set('cstyle', (l) => void (l.type === 'cursor' && (l.props.style = s)))}>
                {s === 'arrow' ? 'Seta' : 'Ponto (toque)'}
              </button>
            ))}
          </div>
          <NumberField label="Tamanho" suffix="px" value={layer.props.size} min={4} precision={0} onBegin={begin} onEnd={end} tooltip="Altura do cursor em pixels"
            onChange={(v) => set('csize', (l) => void (l.type === 'cursor' && (l.props.size = v)))} />
          <AnimColor layer={layer} localT={localT} label="Cor" />
          <ColorField label="Cor do clique" value={layer.props.rippleColor} tooltip="Cor da onda que aparece em cada clique"
            onChange={(v) => set('ripple', (l) => void (l.type === 'cursor' && (l.props.rippleColor = v)))} />
          <label className="field checkbox" title="Curva a trajetória entre os pontos em vez de ir em linha reta">
            <input type="checkbox" checked={layer.props.smoothing} onChange={(e) => set('smooth', (l) => void (l.type === 'cursor' && (l.props.smoothing = e.target.checked)))} />
            <span>Suavizar trajetória</span>
          </label>

          <div className="subhead">Trajetória <span className="muted small-text">(arraste os pontos no preview)</span></div>
          {layer.props.points.map((q, i) => (
            <div key={q.id} className="point-row">
              <span className="idx">{i + 1}</span>
              <NumberField label="t" suffix="s" value={q.time} min={0} step={1 / fps} precision={2} onBegin={begin} onEnd={end} tooltip="Quando o cursor chega aqui (relativo ao início da camada)"
                onChange={(v) => set(`pt${q.id}t`, (l) => { if (l.type === 'cursor') { const p = l.props.points.find((x) => x.id === q.id); if (p) p.time = snapToFrame(v, fps); } })} />
              <NumberField label="x" value={q.x} precision={0} onBegin={begin} onEnd={end} onChange={(v) => set(`pt${q.id}x`, (l) => { if (l.type === 'cursor') { const p = l.props.points.find((x) => x.id === q.id); if (p) p.x = v; } })} />
              <NumberField label="y" value={q.y} precision={0} onBegin={begin} onEnd={end} onChange={(v) => set(`pt${q.id}y`, (l) => { if (l.type === 'cursor') { const p = l.props.points.find((x) => x.id === q.id); if (p) p.y = v; } })} />
              <button className="icon" title="Remover ponto" onClick={() => useEditor.getState().commit(onLayer(layer.id, (l) => { if (l.type === 'cursor') l.props.points = l.props.points.filter((x) => x.id !== q.id); }))} aria-label="Remover ponto"><Icon name="close" size={14} /></button>
            </div>
          ))}
          <button className="small" title="Cria um ponto no instante atual, na posição atual do cursor; depois arraste-o no preview"
            onClick={() => useEditor.getState().commit(onLayer(layer.id, (l) => {
              if (l.type !== 'cursor') return;
              const [x, y] = cursorPosition(l.props, localT, [l.x, l.y]);
              const t = snapToFrame(Math.max(0, localT), fps);
              const existing = l.props.points.find((p) => Math.abs(p.time - t) < 0.5 / fps);
              if (existing) return;
              l.props.points.push({ id: uid('pt'), time: t, x: Math.round(x + 40), y: Math.round(y + 40) });
            }))}>
            + Ponto no playhead
          </button>

          <div className="subhead">Cliques</div>
          {layer.props.clicks.map((c) => (
            <div key={c.id} className="point-row">
              <NumberField label="t" suffix="s" value={c.time} min={0} step={1 / fps} precision={2} onBegin={begin} onEnd={end} tooltip="Momento do clique (relativo ao início da camada)"
                onChange={(v) => set(`ck${c.id}`, (l) => { if (l.type === 'cursor') { const x = l.props.clicks.find((k) => k.id === c.id); if (x) x.time = snapToFrame(v, fps); } })} />
              <button className="icon" title="Remover clique" onClick={() => useEditor.getState().commit(onLayer(layer.id, (l) => { if (l.type === 'cursor') l.props.clicks = l.props.clicks.filter((x) => x.id !== c.id); }))} aria-label="Remover clique"><Icon name="close" size={14} /></button>
            </div>
          ))}
          <button className="small" title="Adiciona um clique (com onda) no instante atual"
            onClick={() => useEditor.getState().commit(onLayer(layer.id, (l) => {
              if (l.type === 'cursor') l.props.clicks.push({ id: uid('ck'), time: snapToFrame(Math.max(0, localT), fps) });
            }))}>
            + Clique no playhead
          </button>
        </Section>
      )}

        </>) },
        { value: 'anim', label: 'Animação', testId: 'inspector-tab-anim', content: (<>
          <Section title="Animação de entrada">
            <PresetEditor key={`${layer.id}-in`} layer={layer} side="in" />
          </Section>
          <Section title="Animação de saída">
            <PresetEditor key={`${layer.id}-out`} layer={layer} side="out" />
          </Section>
          {layer.type === 'text' && <TextAnimatorSection layer={layer} localT={localT} />}
          <MotionPathSection layer={layer} localT={localT} />
          <ExpressionsSection layer={layer} scene={scene} />
        </>) },
      ]} />
      </SectionScope.Provider>
    </div>
  );
}
