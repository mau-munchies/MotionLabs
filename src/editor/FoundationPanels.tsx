import { Icon } from './Icon';
// Inspector sections for the foundation features: hierarchy & blend, motion path, expressions.
import { convertToMotionPath, findLayer, snapToFrame, uid } from '../model/project';
import { animatablePaths, propKind } from '../model/props';
import { BLEND_MODES, type BlendMode, type Expression, type Layer, type Project, type Scene } from '../model/schema';
import { useEditor } from '../state/store';
import { propLabel } from './Timeline';
import { EmptyState, NumberField, Section } from './ui';

function change(key: string, fn: (p: Project) => void) {
  const s = useEditor.getState();
  if (s.gesture) s.live(fn);
  else s.commit(fn, key);
}
const begin = () => useEditor.getState().beginGesture();
const end = () => useEditor.getState().endGesture();
const onLayer = (id: string, fn: (l: Layer) => void) => (p: Project) => {
  const hit = findLayer(p, id);
  if (hit) fn(hit.layer);
};

const BLEND_LABEL: Record<BlendMode, string> = {
  normal: 'Normal', multiply: 'Multiplicar', screen: 'Tela (screen)', overlay: 'Sobrepor (overlay)', darken: 'Escurecer',
  lighten: 'Clarear', 'color-dodge': 'Subexposição de cor', 'color-burn': 'Superexposição de cor', 'hard-light': 'Luz forte',
  'soft-light': 'Luz suave', difference: 'Diferença', exclusion: 'Exclusão', hue: 'Matiz', saturation: 'Saturação',
  color: 'Cor', luminosity: 'Luminosidade', add: 'Adicionar (brilho)',
};

/** Layers that may be this layer's parent: same scene, not itself, not one of its descendants. */
function parentCandidates(scene: Scene, layer: Layer): Layer[] {
  const isDescendant = (candidate: Layer): boolean => {
    let cur: Layer | undefined = candidate;
    for (let i = 0; cur && i < 32; i++) {
      if (cur.parent === layer.id) return true;
      cur = scene.layers.find((l) => l.id === cur!.parent);
    }
    return false;
  };
  return scene.layers.filter((l) => l.id !== layer.id && !isDescendant(l));
}

export function HierarchyFields({ layer, scene }: { layer: Layer; scene: Scene }) {
  const set = (key: string, fn: (l: Layer) => void) => change(`${layer.id}:${key}`, onLayer(layer.id, fn));
  return (
    <div className="grid2 hierarchy">
      <label className="field" title="A camada passa a seguir a posição, rotação e escala do pai (a opacidade não é herdada). Use uma camada Null como controle.">
        <span className="field-label">Pai</span>
        <select value={layer.parent ?? ''} data-testid="parent-select" onChange={(e) => set('parent', (l) => void (l.parent = e.target.value || null))}>
          <option value="">Nenhum</option>
          {parentCandidates(scene, layer).map((l) => (
            <option key={l.id} value={l.id}>{l.name}</option>
          ))}
        </select>
      </label>
      {layer.parent && <NumberField label="Atraso" suffix="s" testId="parent-lag" value={layer.lag ?? 0} min={0} step={0.01} precision={3}
        tooltip="Segue a transformação do pai com este atraso. A animação própria e a câmera mantêm o tempo atual."
        onBegin={begin} onEnd={end} onChange={v => set('lag', l => void (l.lag = v))} />}
      <label className="field" title="Como as cores desta camada se misturam com o que está atrás">
        <span className="field-label">Mistura</span>
        <select value={layer.blendMode ?? 'normal'} onChange={(e) => set('blend', (l) => void (l.blendMode = e.target.value as BlendMode))}>
          {BLEND_MODES.map((b) => (
            <option key={b} value={b}>{BLEND_LABEL[b]}</option>
          ))}
        </select>
      </label>
    </div>
  );
}

export function MotionPathSection({ layer, localT }: { layer: Layer; localT: number }) {
  const fps = useEditor((s) => s.project.settings.fps);
  const mp = layer.motionPath;
  if (layer.type === 'cursor') return null;
  const commit = (fn: (l: Layer) => void) => useEditor.getState().commit(onLayer(layer.id, fn));
  const set = (key: string, fn: (l: Layer) => void) => change(`${layer.id}:mp:${key}`, onLayer(layer.id, fn));
  return (
    <Section title="Trajetória" right={mp ? <button className="small" onClick={() => commit((l) => void (l.motionPath = null))} title="Voltar para posição X/Y comum">Remover</button> : undefined}>
      {!mp ? (
        <>
          <p className="muted small-text">Movimento em curva, como no After Effects: a camada segue um caminho bezier, com velocidade constante na curva.</p>
          <button className="small" data-testid="make-motion-path" onClick={() => commit((l) => convertToMotionPath(l, fps))}>Criar trajetória a partir da posição</button>
        </>
      ) : (
        <>
          <label className="field checkbox" title="Gira a camada para apontar na direção do movimento (somado à rotação)">
            <input type="checkbox" checked={mp.autoOrient} onChange={(e) => set('orient', (l) => void (l.motionPath && (l.motionPath.autoOrient = e.target.checked)))} />
            <span>Orientar pela trajetória</span>
          </label>
          <p className="muted small-text">Arraste os pontos e as alças no canvas. Cada ponto é um instante.</p>
          {mp.points.map((q, i) => (
            <div key={q.id} className="point-row">
              <span className="idx">{i + 1}</span>
              <NumberField label="t" suffix="s" value={q.time} min={0} step={1 / fps} precision={2} onBegin={begin} onEnd={end}
                tooltip="Quando a camada passa por este ponto (relativo ao início da camada)"
                onChange={(v) => set(`t${q.id}`, (l) => { const p = l.motionPath?.points.find((x) => x.id === q.id); if (p) p.time = snapToFrame(v, fps); })} />
              <NumberField label="x" value={q.x} precision={0} onBegin={begin} onEnd={end}
                onChange={(v) => set(`x${q.id}`, (l) => { const p = l.motionPath?.points.find((x) => x.id === q.id); if (p) p.x = v; })} />
              <NumberField label="y" value={q.y} precision={0} onBegin={begin} onEnd={end}
                onChange={(v) => set(`y${q.id}`, (l) => { const p = l.motionPath?.points.find((x) => x.id === q.id); if (p) p.y = v; })} />
              <button className="icon" title="Remover ponto" disabled={mp.points.length <= 1}
                onClick={() => commit((l) => { if (l.motionPath) l.motionPath.points = l.motionPath.points.filter((x) => x.id !== q.id); })} aria-label="Remover ponto"><Icon name="close" size={14} /></button>
            </div>
          ))}
          <button className="small" title="Adiciona um ponto no instante atual, deslocado da posição atual"
            onClick={() => commit((l) => {
              if (!l.motionPath) return;
              const t = snapToFrame(Math.max(0, localT), fps);
              if (l.motionPath.points.some((p) => Math.abs(p.time - t) < 0.5 / fps)) return;
              const last = l.motionPath.points[l.motionPath.points.length - 1];
              l.motionPath.points.push({ id: uid('mp'), time: t, x: last.x + 120, y: last.y, inX: -60, inY: 0, outX: 60, outY: 0, easing: { type: 'easeInOut' } });
            })}>
            + Ponto no playhead
          </button>
        </>
      )}
    </Section>
  );
}

const EXPR_LABEL: Record<Expression['type'], string> = {
  wiggle: 'Wiggle (tremor aleatório)',
  oscillate: 'Oscilar (vai e vem)',
  loop: 'Repetir keyframes',
  link: 'Seguir outra camada',
  posterize: 'Posterizar (stop-motion)',
};

function defaultExpression(type: Expression['type'], scene: Scene, layer: Layer): Expression {
  switch (type) {
    case 'wiggle':
      return { type, freq: 2, amp: 20, seed: 1, octaves: 1 };
    case 'oscillate':
      return { type, freq: 1, amp: 20, phase: 0, wave: 'sine' };
    case 'loop':
      return { type, mode: 'cycle' };
    case 'link':
      return { type, layer: scene.layers.find((l) => l.id !== layer.id)?.id ?? '', prop: 'x', mult: 1, add: 0, delay: 0.1 };
    case 'posterize':
      return { type, fps: 8 };
  }
}

function asList(e: Expression | Expression[] | undefined): Expression[] {
  return e ? (Array.isArray(e) ? e : [e]) : [];
}

export function ExpressionsSection({ layer, scene }: { layer: Layer; scene: Scene }) {
  const entries = Object.entries(layer.expressions ?? {}).flatMap(([path, e]) => asList(e).map((ex, i) => ({ path, ex, i })));
  const paths = animatablePaths(layer).filter((p) => propKind(layer, p) === 'number');
  const commit = (fn: (l: Layer) => void) => useEditor.getState().commit(onLayer(layer.id, fn));
  const update = (path: string, i: number, patch: Partial<Expression>) =>
    change(`${layer.id}:expr:${path}:${i}`, onLayer(layer.id, (l) => {
      const list = asList(l.expressions?.[path]);
      if (!list[i]) return;
      list[i] = { ...list[i], ...patch } as Expression;
      l.expressions = { ...(l.expressions ?? {}), [path]: list };
    }));
  const remove = (path: string, i: number) =>
    commit((l) => {
      const list = asList(l.expressions?.[path]).filter((_, j) => j !== i);
      const next = { ...(l.expressions ?? {}) };
      if (list.length) next[path] = list;
      else delete next[path];
      l.expressions = next;
    });
  const add = (path: string, type: Expression['type']) =>
    commit((l) => {
      const list = asList(l.expressions?.[path]);
      l.expressions = { ...(l.expressions ?? {}), [path]: [...list, defaultExpression(type, scene, l)] };
    });

  return (
    <Section title="Expressões" count={entries.length} right={<button type="button" className="small" aria-label="Adicionar expressão" title="Adicionar expressão"><Icon name="plus" size={14} /></button>}>
      {entries.length === 0 && <EmptyState size="sm" icon="sparkle" title="Nenhuma expressão" help="Movimento procedural e determinístico, sem keyframes. Mesma semente, mesmo resultado." />}
      {entries.map(({ path, ex, i }) => (
        <div key={`${path}-${i}`} className="expression-card" data-testid={`expr-${path}-${ex.type}`}>
          <div className="row">
            <strong className="grow">{propLabel(path)} · {EXPR_LABEL[ex.type]}</strong>
            <button className="icon" title="Remover expressão" onClick={() => remove(path, i)} aria-label="Remover expressão"><Icon name="close" size={14} /></button>
          </div>
          <div className="grid2">
            {ex.type === 'wiggle' && (
              <>
                <NumberField label="Frequência" suffix="/s" value={ex.freq} min={0.01} step={0.1} onBegin={begin} onEnd={end} onChange={(v) => update(path, i, { freq: v })} tooltip="Quantas mudanças por segundo" />
                <NumberField label="Amplitude" value={ex.amp} step={1} onBegin={begin} onEnd={end} onChange={(v) => update(path, i, { amp: v })} tooltip="Quanto o valor varia para cada lado" />
                <NumberField label="Semente" value={ex.seed} step={1} precision={0} onChange={(v) => update(path, i, { seed: Math.round(v) })} tooltip="Outra semente = outro movimento" />
                <NumberField label="Detalhe" value={ex.octaves} min={1} max={6} step={1} precision={0} onChange={(v) => update(path, i, { octaves: Math.round(v) })} tooltip="Camadas de ruído (1 = suave, 4 = nervoso)" />
              </>
            )}
            {ex.type === 'oscillate' && (
              <>
                <NumberField label="Frequência" suffix="/s" value={ex.freq} min={0.01} step={0.1} onBegin={begin} onEnd={end} onChange={(v) => update(path, i, { freq: v })} tooltip="Ciclos por segundo" />
                <NumberField label="Amplitude" value={ex.amp} step={1} onBegin={begin} onEnd={end} onChange={(v) => update(path, i, { amp: v })} tooltip="Quanto vai para cada lado" />
                <NumberField label="Fase" value={ex.phase} step={0.05} onBegin={begin} onEnd={end} onChange={(v) => update(path, i, { phase: v })} tooltip="Deslocamento no ciclo (0–1). Use fases diferentes em camadas vizinhas." />
                <label className="field"><span className="field-label">Onda</span>
                  <select value={ex.wave} onChange={(e) => update(path, i, { wave: e.target.value as 'sine' })}>
                    <option value="sine">Senoide</option><option value="triangle">Triângulo</option><option value="square">Quadrada</option><option value="saw">Dente de serra</option>
                  </select>
                </label>
              </>
            )}
            {ex.type === 'loop' && (
              <label className="field" title="O que acontece depois do último keyframe"><span className="field-label">Modo</span>
                <select value={ex.mode} onChange={(e) => update(path, i, { mode: e.target.value as 'cycle' })}>
                  <option value="cycle">Ciclo (recomeça)</option><option value="pingpong">Vai e volta</option><option value="offset">Continua somando</option>
                </select>
              </label>
            )}
            {ex.type === 'posterize' && (
              <NumberField label="Quadros/s" value={ex.fps} min={1} step={1} precision={0} onChange={(v) => update(path, i, { fps: v })} tooltip="Atualiza o movimento só nesta taxa (efeito stop-motion)" />
            )}
            {ex.type === 'link' && (
              <>
                <label className="field"><span className="field-label">Camada</span>
                  <select value={ex.layer} onChange={(e) => update(path, i, { layer: e.target.value })}>
                    {scene.layers.filter((l) => l.id !== layer.id).map((l) => <option key={l.id} value={l.id}>{l.name}</option>)}
                  </select>
                </label>
                <label className="field"><span className="field-label">Propriedade</span>
                  <select value={ex.prop} onChange={(e) => update(path, i, { prop: e.target.value })}>
                    {(() => { const other = scene.layers.find((l) => l.id === ex.layer); return other ? animatablePaths(other).filter((p) => propKind(other, p) === 'number') : []; })().map((p) => <option key={p} value={p}>{propLabel(p)}</option>)}
                  </select>
                </label>
                <NumberField label="Multiplicar" value={ex.mult} step={0.05} onBegin={begin} onEnd={end} onChange={(v) => update(path, i, { mult: v })} tooltip="Valor seguido × este número" />
                <NumberField label="Somar" value={ex.add} step={1} onBegin={begin} onEnd={end} onChange={(v) => update(path, i, { add: v })} tooltip="Somado depois de multiplicar" />
                <NumberField label="Atraso" suffix="s" value={ex.delay} step={0.01} onBegin={begin} onEnd={end} onChange={(v) => update(path, i, { delay: v })} tooltip="Segue com este atraso (efeito de rastro/follow-through)" />
              </>
            )}
          </div>
        </div>
      ))}
      <AddExpression paths={paths} onAdd={add} />
    </Section>
  );
}

function AddExpression({ paths, onAdd }: { paths: string[]; onAdd: (path: string, type: Expression['type']) => void }) {
  return (
    <form
      className="row"
      onSubmit={(e) => {
        e.preventDefault();
        const f = new FormData(e.currentTarget);
        onAdd(String(f.get('path')), f.get('type') as Expression['type']);
      }}
    >
      <select name="path" defaultValue="rotation" aria-label="Propriedade">
        {paths.map((p) => <option key={p} value={p}>{propLabel(p)}</option>)}
      </select>
      <select name="type" defaultValue="wiggle" aria-label="Tipo de expressão">
        {(Object.keys(EXPR_LABEL) as Expression['type'][]).map((t) => <option key={t} value={t}>{EXPR_LABEL[t]}</option>)}
      </select>
      <button className="small" type="submit" data-testid="add-expression">+ Expressão</button>
    </form>
  );
}
