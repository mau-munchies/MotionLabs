import { Icon } from './Icon';
import { dialog } from './ui/Dialog';
// Inspector sections for Phase 2: effects, masks, track matte, motion blur and precomps.
import { useMemo, useState } from 'react';
import { findLayer, layerDependencies, isAnimated, keyframeAtTime, precomposePlan, setAnimatedValue, toggleKeyframe, translateLayer, uid } from '../model/project';
import { layerCorners } from '../render/geometry';
import { valueAt } from '../model/interpolate';
import type { Effect, Layer, Mask, ParamSpec, Project, Scene } from '../model/schema';
import { BUILTIN_PROCEDURALS } from '../procedural/library';
import { resolveParams, resolveProcedural, type ProceduralModule } from '../procedural/runtime';
import { BUILTIN_COMPONENTS } from '../components/library';
import { ComponentDefDialog } from './ComponentDefDialog';
import { expandComponent, resolveComponent, type ComponentModule } from '../components/runtime';
import { useEditor } from '../state/store';
import { ColorField, EmptyState, NumberField, Section } from './ui';
import { CONTENT } from './contentDefaults';

function change(key: string, fn: (p: Project) => void) {
  const s = useEditor.getState();
  if (s.gesture) s.live(fn);
  else s.commit(fn, key);
}
const begin = () => useEditor.getState().beginGesture();
const end = () => useEditor.getState().endGesture();
const onLayer = (id: string, fn: (l: Layer, p: Project) => void) => (p: Project) => {
  const hit = findLayer(p, id);
  if (hit) fn(hit.layer, p);
};
const commitLayer = (id: string, fn: (l: Layer, p: Project) => void) => useEditor.getState().commit(onLayer(id, fn));

function Kf({ layer, path, localT }: { layer: Layer; path: string; localT: number }) {
  const fps = useEditor((s) => s.project.settings.fps);
  const here = !!keyframeAtTime(layer, path, localT, fps);
  return (
    <button className={`kf-toggle ${here ? 'here' : isAnimated(layer, path) ? 'animated' : ''}`} data-testid={`kf-toggle-${path}`}
      title={here ? 'Remover o keyframe neste instante' : 'Criar keyframe neste instante'}
      onClick={() => commitLayer(layer.id, (l) => toggleKeyframe(l, path, localT, fps))}>
      <Icon name="diamond" size={13} filled={here} />
    </button>
  );
}

function AnimField({ layer, path, localT, label, step = 1, min, max, suffix, tip }: { layer: Layer; path: string; localT: number; label: string; step?: number; min?: number; max?: number; suffix?: string; tip?: string }) {
  const fps = useEditor((s) => s.project.settings.fps);
  return (
    <div className="anim-field">
      <NumberField label={label} value={Number(valueAt(layer, path, localT))} step={step} min={min} max={max} suffix={suffix} precision={step < 1 ? 3 : 1}
        tooltip={tip ?? `${label} (animável)`} onBegin={begin} onEnd={end} testId={`field-${path}`}
        onChange={(v) => change(`${layer.id}:${path}`, onLayer(layer.id, (l) => setAnimatedValue(l, path, v, localT, fps)))} />
      <Kf layer={layer} path={path} localT={localT} />
    </div>
  );
}

function AnimColorField({ layer, path, localT, label }: { layer: Layer; path: string; localT: number; label: string }) {
  const fps = useEditor((s) => s.project.settings.fps);
  return (
    <div className="anim-field">
      <ColorField label={label} value={String(valueAt(layer, path, localT))}
        onChange={(c) => change(`${layer.id}:${path}`, onLayer(layer.id, (l) => setAnimatedValue(l, path, c, localT, fps)))} />
      <Kf layer={layer} path={path} localT={localT} />
    </div>
  );
}

function uniqueIn(list: { name: string }[], base: string) {
  let n = 1;
  while (list.some((x) => x.name === `${base}${n}`)) n++;
  return `${base}${n}`;
}

// ---------- effects ----------
const FX_LABEL: Record<Effect['type'], string> = {
  blur: 'Desfoque', dropShadow: 'Sombra', glow: 'Brilho (glow)', colorAdjust: 'Ajuste de cor', tint: 'Tingir', echo: 'Eco (rastro)', glitch: 'Glitch (RGB + fatias)', lut: 'LUT (.cube)',
  bloom: 'Bloom (luz)', edgeGlow: 'Borda luminosa (neon)', sheen: 'Faixa de luz (sheen)',
};
const NEW_FX: Record<Effect['type'], (name: string) => Effect> = {
  blur: (name) => ({ type: 'blur', name, radius: 12 }),
  dropShadow: (name) => ({ type: 'dropShadow', name, color: CONTENT.black, opacity: 0.5, angle: 135, distance: 16, softness: 24 }),
  glow: (name) => ({ type: 'glow', name, radius: 24, intensity: 1, color: null }),
  colorAdjust: (name) => ({ type: 'colorAdjust', name, brightness: 1, contrast: 1, saturation: 1, hue: 0 }),
  tint: (name) => ({ type: 'tint', name, color: CONTENT.white, amount: 1 }),
  echo: (name) => ({ type: 'echo', name, count: 5, delay: 0.05, decay: 0.6 }),
  glitch: (name) => ({ type: 'glitch', name, amount: 0.08, rgbSplit: 14, slices: 7, times: [], every: 1, start: 0.3, duration: 0.22, seed: 1 }),
  lut: (name) => ({ type: 'lut', name, assetId: '', amount: 1 }),
  bloom: (name) => ({ type: 'bloom', name, threshold: 0.6, intensity: 1, radius: 40, scales: 4, color: null }),
  edgeGlow: (name) => ({ type: 'edgeGlow', name, width: 12, color: CONTENT.glow, color2: null, angle: 0, intensity: 1, inner: 0.35, outer: 1 }),
  sheen: (name) => ({ type: 'sheen', name, angle: 20, width: 80, color: CONTENT.white, intensity: 0.8, progress: 0.5 }),
};
const FX_BASE: Record<Effect['type'], string> = { blur: 'desfoque', dropShadow: 'sombra', glow: 'brilho', colorAdjust: 'ajuste', tint: 'tinta', echo: 'eco', glitch: 'glitch', lut: 'lut', bloom: 'bloom', edgeGlow: 'neon', sheen: 'sheen' };

export function EffectsSection({ layer, localT }: { layer: Layer; localT: number }) {
  const [kind, setKind] = useState<Effect['type']>('dropShadow');
  // select the stable assets array and filter here (a selector returning a new array re-renders forever — P1-8)
  const allAssets = useEditor((s) => s.project.assets);
  const lutAssets = useMemo(() => allAssets.filter((a) => a.type === 'lut'), [allAssets]);
  if (layer.type === 'null') return null;
  const list = layer.effects ?? [];
  const edit = (name: string, fn: (e: Effect) => void) => commitLayer(layer.id, (l) => { const e = l.effects?.find((x) => x.name === name); if (e) fn(e); });
  return (
    <Section title="Efeitos" count={list.length} right={<button type="button" className="small" aria-label="Adicionar efeito" title="Adicionar efeito"><Icon name="plus" size={14} /></button>}>
      {list.length === 0 && <EmptyState size="sm" icon="sparkle" title="Nenhum efeito" help="Desfoque, brilho, sombra e mais — aplicados por cima da camada." />}
      {list.map((fx, i) => {
        const p = `effects.${fx.name}`;
        return (
          <div key={fx.name} className={`vector-item ${fx.hidden ? 'is-hidden' : ''}`} data-testid={`effect-${fx.name}`}>
            <div className="vector-item-head">
              <span className="vector-kind">{FX_LABEL[fx.type]}</span>
              <span className="grow ellipsis muted">{fx.name}</span>
              <button className="icon tiny" title="Subir" disabled={i === 0} onClick={() => commitLayer(layer.id, (l) => { const a = l.effects!; [a[i - 1], a[i]] = [a[i], a[i - 1]]; })} aria-label="Subir"><Icon name="up" size={14} /></button>
              <button className="icon tiny" title="Descer" disabled={i === list.length - 1} onClick={() => commitLayer(layer.id, (l) => { const a = l.effects!; [a[i + 1], a[i]] = [a[i], a[i + 1]]; })} aria-label="Descer"><Icon name="moveDown" size={14} /></button>
              <button className="icon tiny" title={fx.hidden ? 'Ativar' : 'Desativar'} onClick={() => edit(fx.name, (e) => void (e.hidden = !e.hidden))}><Icon name="circle" size={10} filled={!fx.hidden} /></button>
              <button className="icon tiny" title="Remover" onClick={() => commitLayer(layer.id, (l) => {
                l.effects = (l.effects ?? []).filter((x) => x.name !== fx.name);
                for (const k of Object.keys(l.keyframes)) if (k.startsWith(`${p}.`)) delete l.keyframes[k];
              })} aria-label="Remover"><Icon name="close" size={14} /></button>
            </div>
            <div className="vector-item-body">
              {fx.type === 'blur' && <AnimField layer={layer} localT={localT} path={`${p}.radius`} label="Raio" min={0} />}
              {fx.type === 'dropShadow' && (
                <>
                  <AnimColorField layer={layer} localT={localT} path={`${p}.color`} label="Cor" />
                  <AnimField layer={layer} localT={localT} path={`${p}.opacity`} label="Opacidade" step={0.01} min={0} max={1} />
                  <AnimField layer={layer} localT={localT} path={`${p}.angle`} label="Direção" suffix="°" tip="0° = para cima, 135° = para baixo e à direita" />
                  <AnimField layer={layer} localT={localT} path={`${p}.distance`} label="Distância" />
                  <AnimField layer={layer} localT={localT} path={`${p}.softness`} label="Suavidade" min={0} />
                </>
              )}
              {fx.type === 'glow' && (
                <>
                  <AnimField layer={layer} localT={localT} path={`${p}.radius`} label="Raio" min={0} />
                  <AnimField layer={layer} localT={localT} path={`${p}.intensity`} label="Intensidade" step={0.05} min={0} />
                  <label className="field checkbox"><input type="checkbox" checked={!!fx.color} onChange={(ev) => edit(fx.name, (e) => { if (e.type === 'glow') e.color = ev.target.checked ? CONTENT.white : null; })} /><span>Cor própria do brilho</span></label>
                  {fx.color && <AnimColorField layer={layer} localT={localT} path={`${p}.color`} label="Cor" />}
                </>
              )}
              {fx.type === 'bloom' && (
                <>
                  <AnimField layer={layer} localT={localT} path={`${p}.threshold`} label="Limiar" step={0.01} min={0} max={1} tip="Brilho (0–1) a partir do qual a luz transborda" />
                  <AnimField layer={layer} localT={localT} path={`${p}.intensity`} label="Intensidade" step={0.05} min={0} />
                  <AnimField layer={layer} localT={localT} path={`${p}.radius`} label="Raio" min={0} />
                  <NumberField label="Escalas" value={fx.scales} min={2} max={5} onChange={(v) => edit(fx.name, (e) => { if (e.type === 'bloom') e.scales = Math.max(2, Math.min(5, Math.round(v))); })} />
                  <label className="field checkbox"><input type="checkbox" checked={!!fx.color} onChange={(ev) => edit(fx.name, (e) => { if (e.type === 'bloom') e.color = ev.target.checked ? CONTENT.white : null; })} /><span>Tingir o bloom</span></label>
                  {fx.color && <AnimColorField layer={layer} localT={localT} path={`${p}.color`} label="Cor" />}
                </>
              )}
              {fx.type === 'edgeGlow' && (
                <>
                  <AnimColorField layer={layer} localT={localT} path={`${p}.color`} label="Cor" />
                  <label className="field checkbox"><input type="checkbox" checked={!!fx.color2} onChange={(ev) => edit(fx.name, (e) => { if (e.type === 'edgeGlow') e.color2 = ev.target.checked ? CONTENT.glow2 : null; })} /><span>Degradê (2ª cor)</span></label>
                  {fx.color2 && <AnimColorField layer={layer} localT={localT} path={`${p}.color2`} label="Cor 2" />}
                  {fx.color2 && <AnimField layer={layer} localT={localT} path={`${p}.angle`} label="Direção" suffix="°" tip="0° = da esquerda para a direita" />}
                  <AnimField layer={layer} localT={localT} path={`${p}.width`} label="Alcance" min={0} />
                  <AnimField layer={layer} localT={localT} path={`${p}.intensity`} label="Intensidade" step={0.05} min={0} />
                  <AnimField layer={layer} localT={localT} path={`${p}.outer`} label="Halo externo" step={0.05} min={0} max={2} />
                  <AnimField layer={layer} localT={localT} path={`${p}.inner`} label="Brilho interno" step={0.05} min={0} max={2} />
                </>
              )}
              {fx.type === 'sheen' && (
                <>
                  <AnimField layer={layer} localT={localT} path={`${p}.progress`} label="Progresso" step={0.01} min={0} max={1} tip="Anime de 0 a 1 para a faixa atravessar a camada" />
                  <AnimField layer={layer} localT={localT} path={`${p}.angle`} label="Direção" suffix="°" tip="0° = para a direita, 90° = para baixo" />
                  <AnimField layer={layer} localT={localT} path={`${p}.width`} label="Largura" min={0} />
                  <AnimColorField layer={layer} localT={localT} path={`${p}.color`} label="Cor" />
                  <AnimField layer={layer} localT={localT} path={`${p}.intensity`} label="Intensidade" step={0.05} min={0} />
                </>
              )}
              {fx.type === 'colorAdjust' && (
                <>
                  <AnimField layer={layer} localT={localT} path={`${p}.brightness`} label="Brilho" step={0.01} min={0} tip="1 = original" />
                  <AnimField layer={layer} localT={localT} path={`${p}.contrast`} label="Contraste" step={0.01} min={0} tip="1 = original" />
                  <AnimField layer={layer} localT={localT} path={`${p}.saturation`} label="Saturação" step={0.01} min={0} tip="0 = preto e branco, 1 = original" />
                  <AnimField layer={layer} localT={localT} path={`${p}.hue`} label="Matiz" suffix="°" />
                </>
              )}
              {fx.type === 'tint' && (
                <>
                  <AnimColorField layer={layer} localT={localT} path={`${p}.color`} label="Cor" />
                  <AnimField layer={layer} localT={localT} path={`${p}.amount`} label="Quantidade" step={0.01} min={0} max={1} />
                </>
              )}
              {fx.type === 'echo' && (
                <>
                  <AnimField layer={layer} localT={localT} path={`${p}.count`} label="Cópias" min={0} max={30} />
                  <AnimField layer={layer} localT={localT} path={`${p}.delay`} label="Atraso" suffix="s" step={0.01} />
                  <AnimField layer={layer} localT={localT} path={`${p}.decay`} label="Decaimento" step={0.01} min={0} max={1} tip="Quanto cada cópia some em relação à anterior" />
                </>
              )}
              {fx.type === 'glitch' && (
                <>
                  <AnimField layer={layer} localT={localT} path={`${p}.amount`} label="Deslocamento" step={0.01} min={0} max={1} tip="Fração da largura que as fatias andam no pico" />
                  <AnimField layer={layer} localT={localT} path={`${p}.rgbSplit`} label="Separação RGB" suffix="px" min={0} max={200} />
                  <NumberField label="Fatias" value={fx.slices} min={0} max={40} onChange={(v) => edit(fx.name, (e) => { if (e.type === 'glitch') e.slices = Math.round(v); })} />
                  <NumberField label="A cada" suffix="s" value={fx.every} min={0} step={0.1} onChange={(v) => edit(fx.name, (e) => { if (e.type === 'glitch') e.every = v; })} />
                  <NumberField label="Início" suffix="s" value={fx.start} step={0.1} onChange={(v) => edit(fx.name, (e) => { if (e.type === 'glitch') e.start = v; })} />
                  <NumberField label="Duração do golpe" suffix="s" value={fx.duration} min={0.02} max={5} step={0.02} onChange={(v) => edit(fx.name, (e) => { if (e.type === 'glitch') e.duration = v; })} />
                </>
              )}
              {fx.type === 'lut' && (
                <>
                  <label className="field">
                    <span>LUT</span>
                    <select value={fx.assetId} data-testid={`effect-lut-${fx.name}`} onChange={(ev) => edit(fx.name, (e) => { if (e.type === 'lut') e.assetId = ev.target.value; })}>
                      <option value="">{lutAssets.length ? '— escolha —' : 'importe um .cube'}</option>
                      {lutAssets.map((a) => <option key={a.id} value={a.id}>{a.originalName}</option>)}
                    </select>
                  </label>
                  <AnimField layer={layer} localT={localT} path={`${p}.amount`} label="Quantidade" step={0.01} min={0} max={1} />
                </>
              )}
            </div>
          </div>
        );
      })}
      <div className="row vector-add">
        <select value={kind} onChange={(e) => setKind(e.target.value as Effect['type'])} aria-label="Tipo de efeito">
          {(Object.keys(FX_LABEL) as Effect['type'][]).map((k) => <option key={k} value={k}>{FX_LABEL[k]}</option>)}
        </select>
        <button className="small" data-testid="add-effect" onClick={() => commitLayer(layer.id, (l) => {
          const fxs = l.effects ?? [];
          l.effects = [...fxs, NEW_FX[kind](uniqueIn(fxs, FX_BASE[kind]))];
        })}>+ Efeito</button>
      </div>
      <label className="field checkbox" title="Desfoca na direção do movimento (configure obturador e amostras em Projeto)">
        <input type="checkbox" data-testid="motion-blur" checked={!!layer.motionBlur} onChange={(e) => commitLayer(layer.id, (l) => void (l.motionBlur = e.target.checked))} />
        <span>Motion blur</span>
      </label>
    </Section>
  );
}

// ---------- masks + matte ----------
export function MasksSection({ layer, scene, localT }: { layer: Layer; scene: Scene; localT: number }) {
  if (layer.type === 'null') return null;
  const list = layer.masks ?? [];
  const edit = (name: string, fn: (m: Mask) => void) => commitLayer(layer.id, (l) => { const m = l.masks?.find((x) => x.name === name); if (m) fn(m); });
  const others = scene.layers.filter((l) => l.id !== layer.id);
  return (
    <Section title="Máscaras e matte" count={list.length} right={<button type="button" className="small" aria-label="Adicionar máscara" title="Adicionar máscara"><Icon name="plus" size={14} /></button>}>
      {list.length === 0 && <EmptyState size="sm" icon="layers" title="Nenhuma máscara" help="Recorte a camada com uma forma ou use outra camada como matte." />}
      {list.map((m) => {
        const p = `masks.${m.name}`;
        return (
          <div key={m.name} className={`vector-item ${m.hidden ? 'is-hidden' : ''}`} data-testid={`mask-${m.name}`}>
            <div className="vector-item-head">
              <span className="vector-kind">Máscara</span>
              <span className="grow ellipsis muted">{m.name}</span>
              <button className="icon tiny" title={m.hidden ? 'Ativar' : 'Desativar'} onClick={() => edit(m.name, (x) => void (x.hidden = !x.hidden))}><Icon name="circle" size={10} filled={!m.hidden} /></button>
              <button className="icon tiny" title="Remover" onClick={() => commitLayer(layer.id, (l) => {
                l.masks = (l.masks ?? []).filter((x) => x.name !== m.name);
                for (const k of Object.keys(l.keyframes)) if (k.startsWith(`${p}.`)) delete l.keyframes[k];
              })} aria-label="Remover"><Icon name="close" size={14} /></button>
            </div>
            <div className="vector-item-body">
              <div className="grid2">
                <label className="field"><span className="field-label">Forma</span>
                  <select value={m.shape} onChange={(e) => edit(m.name, (x) => void (x.shape = e.target.value as Mask['shape']))}>
                    <option value="rect">Retângulo</option><option value="ellipse">Elipse</option>{m.path && <option value="path">Caminho</option>}
                  </select>
                </label>
                <label className="field"><span className="field-label">Modo</span>
                  <select value={m.mode} onChange={(e) => edit(m.name, (x) => void (x.mode = e.target.value as Mask['mode']))}>
                    <option value="add">Somar</option><option value="subtract">Subtrair</option><option value="intersect">Interseção</option>
                  </select>
                </label>
              </div>
              <label className="field checkbox"><input type="checkbox" checked={m.inverted} onChange={(e) => edit(m.name, (x) => void (x.inverted = e.target.checked))} /><span>Inverter</span></label>
              <AnimField layer={layer} localT={localT} path={`${p}.x`} label="Centro X" tip="Em coordenadas da camada (0 = posição da camada)" />
              <AnimField layer={layer} localT={localT} path={`${p}.y`} label="Centro Y" />
              <AnimField layer={layer} localT={localT} path={`${p}.width`} label="Largura" min={0} tip="Anime de 0 até o tamanho para revelar" />
              <AnimField layer={layer} localT={localT} path={`${p}.height`} label="Altura" min={0} />
              <AnimField layer={layer} localT={localT} path={`${p}.roundness`} label="Cantos" min={0} />
              <AnimField layer={layer} localT={localT} path={`${p}.feather`} label="Suavizar borda" min={0} />
              <AnimField layer={layer} localT={localT} path={`${p}.opacity`} label="Opacidade" step={0.01} min={0} max={1} />
            </div>
          </div>
        );
      })}
      <button className="small" data-testid="add-mask" onClick={() => commitLayer(layer.id, (l) => {
        const ms = l.masks ?? [];
        l.masks = [...ms, { name: uniqueIn(ms, 'mascara'), mode: 'add', inverted: false, feather: 0, opacity: 1, shape: 'rect', x: 0, y: 0, width: 300, height: 200, roundness: 0 }];
      })}>+ Máscara</button>
      <div className="grid2" style={{ marginTop: 8 }}>
        <label className="field" title="Esta camada só aparece onde a camada escolhida existe (alpha) ou é clara (luma). Dica: oculte a camada fonte.">
          <span className="field-label">Track matte</span>
          <select value={layer.matte?.layer ?? ''} data-testid="matte-select" onChange={(e) => commitLayer(layer.id, (l) => {
            l.matte = e.target.value ? { layer: e.target.value, mode: l.matte?.mode ?? 'alpha' } : null;
          })}>
            <option value="">Nenhum</option>
            {others.map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
          </select>
        </label>
        {layer.matte && (
          <label className="field"><span className="field-label">Tipo</span>
            <select value={layer.matte.mode} onChange={(e) => commitLayer(layer.id, (l) => { if (l.matte) l.matte.mode = e.target.value as 'alpha'; })}>
              <option value="alpha">Alpha</option><option value="alphaInverted">Alpha invertido</option><option value="luma">Luma</option><option value="lumaInverted">Luma invertido</option>
            </select>
          </label>
        )}
      </div>
    </Section>
  );
}

// ---------- precomp ----------
export function CompSection({ layer, localT }: { layer: Layer; localT: number }) {
  const comps = useEditor((s) => s.project.comps);
  if (layer.type !== 'comp') return null;
  const comp = comps.find((c) => c.id === layer.props.compId);
  const remapped = isAnimated(layer, 'props.time');
  return (
    <Section title="Precomposição">
      <p className="muted small-text">{comp ? `${comp.name} · ${comp.width}×${comp.height} · ${comp.duration.toFixed(2)}s · ${comp.layers.length} camadas` : 'Composição ausente'}</p>
      {comp && (
        <button className="small" data-testid="open-comp" title="Edita as camadas de dentro da composição (duplo clique na camada também abre)"
          onClick={() => useEditor.getState().enterComp(comp.id)}>Abrir composição</button>
      )}
      <div className="grid2">
        <NumberField label="Largura" value={layer.props.width} min={1} precision={0} onBegin={begin} onEnd={end}
          onChange={(v) => change(`${layer.id}:cw`, onLayer(layer.id, (l) => void (l.type === 'comp' && (l.props.width = v))))} />
        <NumberField label="Altura" value={layer.props.height} min={1} precision={0} onBegin={begin} onEnd={end}
          onChange={(v) => change(`${layer.id}:ch`, onLayer(layer.id, (l) => void (l.type === 'comp' && (l.props.height = v))))} />
      </div>
      {!remapped && <AnimField layer={layer} localT={localT} path="props.speed" label="Velocidade" step={0.05} tip="1 = normal, 2 = dobro, 0.5 = câmera lenta" />}
      <AnimField layer={layer} localT={localT} path="props.time" label="Tempo (remap)" suffix="s" step={0.01}
        tip="Crie keyframes aqui para controlar qual instante da composição aparece (congelar, voltar, acelerar). Sem keyframes, ela toca sozinha." />
      <label className="field checkbox"><input type="checkbox" checked={layer.props.loop} onChange={(e) => commitLayer(layer.id, (l) => void (l.type === 'comp' && (l.props.loop = e.target.checked)))} /><span>Repetir em loop</span></label>
    </Section>
  );
}

/** Include only connected dependencies, leaving unrelated layers unselected. */
async function selectionWarning(title: string, problems: string[], scene: Scene, selected: string[]) {
  const ok = await dialog.confirm({ title, message: <><ul>{problems.map(p => <li key={p}>{p}</li>)}</ul><p>Inclua essas camadas na seleção ou remova a ligação.</p></>, confirmLabel: 'Selecionar as camadas que faltam' });
  if (!ok) return;
  const ids = new Set(selected);
  let changed = true;
  while (changed) {
    changed = false;
    for (const l of scene.layers) for (const dep of layerDependencies(l)) {
      if (!scene.layers.some(x => x.id === dep) || ids.has(l.id) === ids.has(dep)) continue;
      ids.add(l.id); ids.add(dep); changed = true;
    }
  }
  useEditor.getState().selectLayers([...ids]);
}

/** Moves the selected layers of the current scene into a new composition and replaces them with one comp layer. */
export async function precomposeSelection() {
  const s = useEditor.getState();
  const selected = s.selectedLayerIds;
  if (!selected.length) return;
  const current = s.project.scenes.find((sc) => sc.layers.some((l) => selected.includes(l.id)));
  if (!current) return;
  // parents come along; anything else crossing the boundary (links, mattes, outside children) blocks it
  const plan = precomposePlan(current, selected);
  if (plan.problems.length) {
    await selectionWarning('Não dá para precompor esta seleção', plan.problems, current, selected);
    return;
  }
  const ids = plan.ids;
  let newId = '';
  s.commit((p) => {
    const scene = p.scenes.find((sc) => sc.id === current.id);
    if (!scene) return;
    const picked = scene.layers.filter((l) => ids.includes(l.id));
    const firstIndex = scene.layers.findIndex((l) => ids.includes(l.id));
    const start = Math.min(...picked.map((l) => l.start));
    const end = Math.max(...picked.map((l) => l.start + l.duration));
    const { width, height } = p.settings;
    const compId = uid('comp');
    p.comps = [...(p.comps ?? []), {
      id: compId, name: `Precomp ${(p.comps?.length ?? 0) + 1}`, width, height, duration: Math.max(0.1, end - start),
      layers: picked.map((l) => ({ ...l, start: l.start - start, parent: l.parent && ids.includes(l.parent) ? l.parent : null })),
    }];
    const layer: Layer = {
      id: uid('ly'), name: `Precomp ${p.comps.length}`, visible: true, locked: false, start, duration: end - start,
      anchorX: 0.5, anchorY: 0.5, x: width / 2, y: height / 2, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {},
      type: 'comp', props: { compId, width, height, time: 0, speed: 1, loop: false },
    };
    newId = layer.id;
    scene.layers = scene.layers.filter((l) => !ids.includes(l.id));
    scene.layers.splice(Math.min(firstIndex, scene.layers.length), 0, layer);
  });
  if (newId) s.selectLayers([newId]);
}

// ---------- procedural ----------
/** One param of a procedural, by its spec: numbers and colors animate as "props.params.<name>". */
type ParamLayer = Extract<Layer, { type: 'procedural' | 'component' }>;

/** Keyframes/expressions on "props.params.<name>" for params the layer no longer has would point nowhere. */
function dropParamAnimation(l: Layer, keep: string[]) {
  const stale = (path: string) => path.startsWith('props.params.') && !keep.includes(path.slice('props.params.'.length).split('.')[0]);
  for (const k of Object.keys(l.keyframes)) if (stale(k)) delete l.keyframes[k];
  if (l.expressions) for (const k of Object.keys(l.expressions)) if (stale(k)) delete l.expressions[k];
}

function ParamField({ layer, name, spec, localT }: { layer: ParamLayer; name: string; spec: ParamSpec; localT: number }) {
  const assets = useEditor((s) => s.project.assets);
  const comps = useEditor((s) => s.project.comps);
  const path = `props.params.${name}`;
  const label = spec.label ?? name;
  const value = name in layer.props.params ? layer.props.params[name] : spec.default;
  const set = (v: unknown) => commitLayer(layer.id, (l) => void ((l.type === 'procedural' || l.type === 'component') && (l.props.params[name] = v)));
  // not written yet (agents may omit params): first edit writes it, then it is keyframeable
  if (!(name in layer.props.params) && (spec.type === 'number' || spec.type === 'color')) {
    return spec.type === 'number'
      ? <NumberField label={label} value={Number(value)} min={spec.min} max={spec.max} step={spec.step ?? 1} precision={spec.step && spec.step >= 1 ? 0 : 2} tooltip={`${label} (padrão)`} onChange={set} />
      : <ColorField label={label} value={String(value)} onChange={set} />;
  }
  switch (spec.type) {
    case 'number':
      return <AnimField layer={layer} localT={localT} path={path} label={label} step={spec.step ?? 1} min={spec.min} max={spec.max} />;
    case 'color':
      return <AnimColorField layer={layer} localT={localT} path={path} label={label} />;
    case 'boolean':
      return <label className="field checkbox"><input type="checkbox" checked={!!value} onChange={(e) => set(e.target.checked)} /><span>{label}</span></label>;
    case 'enum':
      return (
        <label className="field"><span className="field-label">{label}</span>
          <select value={String(value)} onChange={(e) => set(e.target.value)}>{spec.options.map((o) => <option key={o} value={o}>{o}</option>)}</select>
        </label>
      );
    case 'string':
      return <label className="field"><span className="field-label">{label}</span><input value={String(value)} onChange={(e) => set(e.target.value)} /></label>;
    case 'asset':
      return (
        <label className="field" title="Imagem usada neste espaço (importe em Recursos)"><span className="field-label">{label}</span>
          <select value={String(value)} onChange={(e) => set(e.target.value)}>
            <option value="">— nenhuma —</option>
            {assets.filter((a) => a.type !== 'font' && a.type !== 'audio').map((a) => <option key={a.id} value={a.id}>{a.originalName}</option>)}
          </select>
        </label>
      );
    case 'comp':
      return (
        <label className="field" title="Composição do projeto mostrada neste espaço"><span className="field-label">{label}</span>
          <select value={String(value)} onChange={(e) => set(e.target.value)}>
            <option value="">— nenhuma —</option>
            {comps.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
          </select>
        </label>
      );
    case 'numbers':
    case 'colors':
      return (
        <label className="field" title="Separe por vírgulas">
          <span className="field-label">{label}</span>
          <input defaultValue={(value as unknown[]).join(', ')} key={(value as unknown[]).join(',')}
            onBlur={(e) => {
              const parts = e.target.value.split(',').map((x) => x.trim()).filter(Boolean);
              set(spec.type === 'numbers' ? parts.map(Number).filter((n) => Number.isFinite(n)) : parts);
            }} />
        </label>
      );
  }
}

export function ProceduralSection({ layer, localT }: { layer: Layer; localT: number }) {
  const project = useEditor((s) => s.project);
  if (layer.type !== 'procedural') return null;
  const p = layer.props;
  let mod: ProceduralModule | null = null;
  let error = '';
  try {
    mod = resolveProcedural(project, p.fn);
    if (!mod) error = `Procedural desconhecido: ${p.fn}`;
  } catch (e) {
    error = (e as Error).message;
  }
  const own = project.procedurals ?? [];
  const pick = (fn: string) =>
    commitLayer(layer.id, (l, proj) => {
      if (l.type !== 'procedural') return;
      l.props.fn = fn;
      const mod = resolveProcedural(proj, fn);
      l.props.params = resolveParams(mod?.params, {});
      dropParamAnimation(l, Object.keys(mod?.params ?? {}));
      if (l.name === p.fn) l.name = fn; // still named after its function: follow it
    });
  return (
    <Section title="Procedural">
      <label className="field" title="Qual desenho por código esta camada usa">
        <span className="field-label">Função</span>
        <select value={p.fn} onChange={(e) => pick(e.target.value)} data-testid="procedural-fn">
          {!mod && <option value={p.fn}>{p.fn} (ausente)</option>}
          <optgroup label="Biblioteca">
            {Object.keys(BUILTIN_PROCEDURALS).sort().map((n) => <option key={n} value={n}>{n}</option>)}
          </optgroup>
          {own.length > 0 && (
            <optgroup label="Do projeto">
              {own.map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}
            </optgroup>
          )}
        </select>
      </label>
      {error ? <p className="error-text small-text">{error}</p> : mod?.description && <p className="muted small-text">{mod.description}</p>}
      <div className="grid2">
        <NumberField label="Semente" value={p.seed} step={1} precision={0} tooltip="Muda a aleatoriedade (mesma semente = mesmo resultado sempre)"
          onChange={(v) => commitLayer(layer.id, (l) => void (l.type === 'procedural' && (l.props.seed = Math.round(v))))} />
        <button className="ghost" title="Sortear outra semente" data-testid="procedural-reseed"
          onClick={() => commitLayer(layer.id, (l) => void (l.type === 'procedural' && (l.props.seed = (l.props.seed * 48271 + 11) % 99991)))}>Nova semente</button>
        <NumberField label="Largura" value={p.width} min={1} precision={0} onBegin={begin} onEnd={end}
          onChange={(v) => change(`${layer.id}:pw`, onLayer(layer.id, (l) => void (l.type === 'procedural' && (l.props.width = v))))} />
        <NumberField label="Altura" value={p.height} min={1} precision={0} onBegin={begin} onEnd={end}
          onChange={(v) => change(`${layer.id}:ph`, onLayer(layer.id, (l) => void (l.type === 'procedural' && (l.props.height = v))))} />
      </div>
      {mod && Object.entries(mod.params ?? {}).map(([name, spec]) => <ParamField key={`${p.fn}:${name}`} layer={layer} name={name} spec={spec} localT={localT} />)}
      {!isAnimated(layer, 'props.time') && <AnimField layer={layer} localT={localT} path="props.speed" label="Velocidade" step={0.05} tip="Velocidade do tempo que o código vê (1 = normal)" />}
      <AnimField layer={layer} localT={localT} path="props.time" label="Tempo (remap)" suffix="s" step={0.01}
        tip="Crie keyframes para controlar o instante que o código desenha (congelar, voltar). Sem keyframes, segue o tempo da camada." />
      <label className="field checkbox"><input type="checkbox" checked={p.clip} onChange={(e) => commitLayer(layer.id, (l) => void (l.type === 'procedural' && (l.props.clip = e.target.checked)))} /><span>Recortar na área</span></label>
    </Section>
  );
}

// ---------- component ----------
export function ComponentSection({ layer, localT }: { layer: Layer; localT: number }) {
  const project = useEditor((s) => s.project);
  const [editing, setEditing] = useState(false);
  if (layer.type !== 'component') return null;
  const p = layer.props;
  let mod: ComponentModule | null = null;
  let error = '';
  try {
    mod = resolveComponent(project, p.ref);
    if (!mod) error = `Componente desconhecido: ${p.ref}`;
    else expandComponent(mod, p.ref, p.params);
  } catch (e) {
    error = (e as Error).message;
  }
  const own = project.components ?? [];
  const pick = (ref: string) =>
    commitLayer(layer.id, (l, proj) => {
      if (l.type !== 'component') return;
      const m = resolveComponent(proj, ref);
      l.props.ref = ref;
      l.props.params = resolveParams(m?.params, {});
      dropParamAnimation(l, Object.keys(m?.params ?? {}));
      if (m) {
        l.props.width = m.width;
        l.props.height = m.height;
      }
      if (l.name === p.ref) l.name = ref;
    });
  return (
    <Section title="Componente">
      <label className="field" title="Qual componente esta camada mostra">
        <span className="field-label">Componente</span>
        <select value={p.ref} onChange={(e) => pick(e.target.value)} data-testid="component-ref">
          {!mod && <option value={p.ref}>{p.ref} (ausente)</option>}
          <optgroup label="Biblioteca">
            {Object.keys(BUILTIN_COMPONENTS).sort().map((n) => <option key={n} value={n}>{n}</option>)}
          </optgroup>
          {own.length > 0 && (
            <optgroup label="Do projeto">
              {own.map((d) => <option key={d.name} value={d.name}>{d.name}</option>)}
            </optgroup>
          )}
        </select>
      </label>
      {error ? <p className="error-text small-text">{error}</p> : mod?.description && <p className="muted small-text">{mod.description}</p>}
      {own.some((d) => d.name === p.ref) && (
        <button className="small" data-testid="edit-component-def" title="Nome, duração, proteção de entrada/saída, tamanho e parâmetros deste componente do projeto"
          onClick={() => setEditing(true)}>Editar definição</button>
      )}
      {editing && <ComponentDefDialog name={p.ref} onClose={() => setEditing(false)} />}
      {mod && (
        <p className="muted small-text">
          {mod.width}×{mod.height} · {mod.duration.toFixed(1)}s · esticar a camada só estica o meio (entrada {mod.protectIn.toFixed(1)}s e saída {mod.protectOut.toFixed(1)}s mantêm o ritmo)
        </p>
      )}
      {mod && Object.entries(mod.params).map(([name, spec]) => <ParamField key={`${p.ref}:${name}`} layer={layer} name={name} spec={spec} localT={localT} />)}
      <div className="grid2">
        <NumberField label="Largura" value={p.width} min={1} precision={0} onBegin={begin} onEnd={end}
          onChange={(v) => change(`${layer.id}:cw`, onLayer(layer.id, (l) => void (l.type === 'component' && (l.props.width = v))))} />
        <NumberField label="Altura" value={p.height} min={1} precision={0} onBegin={begin} onEnd={end}
          onChange={(v) => change(`${layer.id}:ch`, onLayer(layer.id, (l) => void (l.type === 'component' && (l.props.height = v))))} />
      </div>
    </Section>
  );
}

/**
 * Turns the selection into a project component: texts and static colors become typed params (`texto1`, `cor1`…),
 * the layers become its template and one instance replaces them (same frame size, so nothing moves).
 */
export async function componentFromSelection() {
  const s = useEditor.getState();
  const selected = s.selectedLayerIds;
  if (!selected.length) return;
  const current = s.project.scenes.find((sc) => sc.layers.some((l) => selected.includes(l.id)));
  if (!current) return;
  const plan = precomposePlan(current, selected);
  if (plan.problems.length) {
    await selectionWarning('Não dá para criar um componente com esta seleção', plan.problems, current, selected);
    return;
  }
  const taken = new Set([...Object.keys(BUILTIN_COMPONENTS), ...(s.project.components ?? []).map((c) => c.name)]);
  const asked = await dialog.prompt({ title: 'Nome do componente', initialValue: 'meu-componente', message: 'Comece com uma letra; use letras, números, ponto ou hífen.', validate: value => !/^[a-zA-Z][a-zA-Z0-9.-]*$/.test(value) ? 'Use letras, números, ponto ou hífen, começando com uma letra.' : taken.has(value) ? 'Este nome já está em uso.' : undefined });
  if (asked === null) return;
  const name = asked;
  const ids = plan.ids;
  let newId = '';
  s.commit((p) => {
    const scene = p.scenes.find((sc) => sc.id === current.id);
    if (!scene) return;
    const picked = scene.layers.filter((l) => ids.includes(l.id));
    const firstIndex = scene.layers.findIndex((l) => ids.includes(l.id));
    const start = Math.min(...picked.map((l) => l.start));
    const end = Math.max(...picked.map((l) => l.start + l.duration));
    // a tight canvas around everything the selection paints over its whole life (sampled), plus a margin, so the
    // component is reusable anywhere; the camera is left out (it is a view, not content)
    const noCam: Scene = { ...current, layers: current.layers.filter((l) => l.type !== 'camera') };
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const l of current.layers.filter((l) => ids.includes(l.id) && l.type !== 'null' && l.type !== 'camera')) {
      for (let i = 0; i <= 12; i++) {
        for (const [x, y] of layerCorners(l, (l.duration * i) / 12, { scene: noCam })) {
          x0 = Math.min(x0, x); y0 = Math.min(y0, y); x1 = Math.max(x1, x); y1 = Math.max(y1, y);
        }
      }
    }
    const PAD = 24;
    if (!Number.isFinite(x0)) [x0, y0, x1, y1] = [0, 0, p.settings.width, p.settings.height];
    const bx = Math.floor(x0 - PAD);
    const by = Math.floor(y0 - PAD);
    const width = Math.max(2, Math.ceil(x1 + PAD) - bx);
    const height = Math.max(2, Math.ceil(y1 + PAD) - by);
    const params: Record<string, ParamSpec> = {};
    const colorParam = new Map<string, string>();
    const colorRef = (c: string) => {
      const key = c.toLowerCase();
      if (!colorParam.has(key)) {
        const id = `cor${colorParam.size + 1}`;
        colorParam.set(key, id);
        params[id] = { type: 'color', default: c, label: `Cor ${colorParam.size}` };
      }
      return `{{params.${colorParam.get(key)}}}`;
    };
    let texts = 0;
    const template = picked.map((src) => {
      const l = JSON.parse(JSON.stringify(src)) as Layer;
      l.start -= start;
      if (l.parent && !ids.includes(l.parent)) l.parent = null;
      // into the component's own coordinates (children follow their parent)
      if (!l.parent) translateLayer(l, -bx, -by);
      const props = l.props as Record<string, unknown>;
      if (l.type === 'text') {
        const id = `texto${++texts}`;
        params[id] = { type: 'string', default: l.props.content, label: l.name };
        props.content = `{{params.${id}}}`;
      }
      // static colors only: animated ones keep their keyframes
      for (const key of ['color', 'strokeColor']) {
        const v = props[key];
        const animated = l.keyframes[key === 'color' ? 'color' : `props.${key}`]?.length || l.keyframes[`props.${key}`]?.length;
        if (typeof v === 'string' && /^#[0-9a-f]{3,8}$/i.test(v) && !animated) props[key] = colorRef(v);
      }
      if (l.type === 'vector') {
        const walk = (items: unknown[]) => {
          for (const it of items as Record<string, unknown>[]) {
            if ((it.type === 'fill' || it.type === 'stroke') && typeof it.color === 'string' && /^#[0-9a-f]{3,8}$/i.test(it.color)) it.color = colorRef(it.color);
            if (Array.isArray(it.items)) walk(it.items);
          }
        };
        walk(l.props.items as unknown[]);
      }
      return l as unknown as Record<string, unknown>;
    });
    p.components = [...(p.components ?? []), {
      name, description: `Criado a partir de ${picked.length} camada(s)`, params, width, height,
      duration: Math.max(0.1, end - start), protectIn: 0, protectOut: 0, layers: template,
    }];
    const instance: Layer = {
      id: uid('ly'), name, visible: true, locked: false, start, duration: end - start,
      anchorX: 0.5, anchorY: 0.5, x: bx + width / 2, y: by + height / 2, scale: 1, scaleX: 1, scaleY: 1, rotation: 0, opacity: 1, keyframes: {},
      type: 'component',
      props: { ref: name, params: Object.fromEntries(Object.entries(params).map(([k, v]) => [k, v.default])), width, height },
    };
    newId = instance.id;
    scene.layers = scene.layers.filter((l) => !ids.includes(l.id));
    scene.layers.splice(Math.min(firstIndex, scene.layers.length), 0, instance);
  });
  if (newId) s.selectLayers([newId]);
}
