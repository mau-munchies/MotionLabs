import { Icon } from './Icon';
/**
 * Inspector for v1.1 "texto vivo": the text effect (typing with a caret, scramble, word swap) and rich-text runs
 * (`props.spans`: color/weight/italic per run, kept in sync with `content`). Everything edits the project in the store,
 * so the preview updates at once.
 */
import { useState } from 'react';
import { findLayer } from '../model/project';
import type { Layer, Project, TextAnimator, TextSpan } from '../model/schema';
import { swapEvery, swapTargets, typingRate } from '../model/textAnimatorLive';
import { useEditor } from '../state/store';
import { ColorField, NumberField, Section } from './ui';
import { effectOf, highlightWord, setEffect, setSpans, type Effect } from './textLive';
import { CONTENT } from './contentDefaults';

type Typing = NonNullable<TextAnimator['typing']>;
type Scramble = NonNullable<TextAnimator['scramble']>;
type Swap = NonNullable<TextAnimator['swap']>;

const begin = () => useEditor.getState().beginGesture();
const end = () => useEditor.getState().endGesture();
/** Changes made while dragging go into one undo step; typed changes merge by key. */
function change(key: string, fn: (p: Project) => void) {
  const s = useEditor.getState();
  if (s.gesture) s.live(fn);
  else s.commit(fn, key);
}
function onText(id: string, fn: (l: Extract<Layer, { type: 'text' }>) => void) {
  return (p: Project) => {
    const hit = findLayer(p, id);
    if (hit && hit.layer.type === 'text') fn(hit.layer);
  };
}

export function TextLiveSection({ layer }: { layer: Layer }) {
  const [word, setWord] = useState('');
  if (layer.type !== 'text') return null;
  const anim = layer.props.animator ?? null;
  const effect = effectOf(anim);
  const id = layer.id;
  const upd = (key: string, fn: (a: TextAnimator) => void) =>
    change(`${id}:live:${key}`, onText(id, (l) => l.props.animator && fn(l.props.animator)));
  const typing = (key: string, fn: (t: Typing) => void) => upd(key, (a) => a.typing && fn(a.typing));
  const scramble = (key: string, fn: (s: Scramble) => void) => upd(key, (a) => a.scramble && fn(a.scramble));
  const swap = (key: string, fn: (s: Swap) => void) => upd(key, (a) => a.swap && fn(a.swap));
  const spans = layer.props.spans ?? null;
  const span = (i: number, key: string, fn: (s: TextSpan) => void) =>
    change(`${id}:span:${i}:${key}`, onText(id, (l) => {
      if (!l.props.spans?.[i]) return;
      const next = l.props.spans.map((s) => ({ ...s }));
      fn(next[i]);
      setSpans(l, next);
    }));

  return (
    <Section title="Texto vivo">
      <p className="muted small-text">Digitação com cursor, embaralhar (decodificar) ou trocar a palavra — e trechos com cor e peso próprios na mesma camada.</p>
      <label className="field" title="Efeito do texto (combina com a entrada/saída e o seletor da Animação de texto)">
        <span className="field-label">Efeito</span>
        <select data-testid="live-effect" value={effect}
          onChange={(e) => useEditor.getState().commit(onText(id, (l) => setEffect(l, e.target.value as Effect)))}>
          <option value="none">Nenhum</option>
          <option value="typing">Digitação (com cursor)</option>
          <option value="scramble">Embaralhar (decodificar)</option>
          <option value="swap">Trocar palavra</option>
        </select>
      </label>

      {anim?.typing && (
        <>
          <div className="grid2">
            <NumberField label="Letras/s" testId="live-typing-cps" value={Math.round(typingRate(anim.typing, layer.props.content) * 10) / 10}
              min={1} max={120} step={1} onBegin={begin} onEnd={end} tooltip="Letras por segundo (espaços não gastam tempo)"
              onChange={(v) => typing('cps', (t) => { t.cps = v; delete t.duration; })} />
            <NumberField label="Atraso" suffix="s" testId="live-typing-delay" value={anim.typing.delay} min={0} step={0.05} onBegin={begin} onEnd={end}
              tooltip="Quando começa a digitar, desde o início da camada" onChange={(v) => typing('delay', (t) => void (t.delay = v))} />
          </div>
          <label className="field checkbox" title="Cursor depois da última letra: fixo enquanto digita, piscando antes e depois">
            <input type="checkbox" data-testid="live-typing-caret" checked={!!anim.typing.caret}
              onChange={(e) => typing('caret+', (t) => void (t.caret = e.target.checked ? { blink: 1 } : null))} />
            <span>Cursor</span>
          </label>
          {anim.typing.caret && (
            <div className="grid2">
              <ColorField label="Cor do cursor" value={anim.typing.caret.color ?? layer.props.color}
                onChange={(c) => typing('caret-color', (t) => void (t.caret && (t.caret.color = c)))} />
              <NumberField label="Piscar" suffix="s" testId="live-typing-blink" value={anim.typing.caret.blink} min={0} step={0.1} onBegin={begin} onEnd={end}
                tooltip="Período da piscada (0 = cursor fixo)" onChange={(v) => typing('blink', (t) => void (t.caret && (t.caret.blink = v)))} />
            </div>
          )}
        </>
      )}

      {anim?.scramble && (
        <>
          <div className="grid2">
            <NumberField label="Duração" suffix="s" testId="live-scramble-duration" value={anim.scramble.duration} min={0.05} step={0.05} onBegin={begin} onEnd={end}
              tooltip="Quanto tempo cada letra embaralha antes de assentar" onChange={(v) => scramble('duration', (s) => void (s.duration = v))} />
            <NumberField label="Intervalo" suffix="s" value={anim.scramble.stagger} min={0} step={0.01} onBegin={begin} onEnd={end}
              tooltip="Tempo entre uma letra e a próxima" onChange={(v) => scramble('stagger', (s) => void (s.stagger = v))} />
            <NumberField label="Trocas" value={anim.scramble.glyphs} min={1} max={60} step={1} precision={0} onBegin={begin} onEnd={end}
              tooltip="Quantos caracteres aleatórios cada letra mostra" onChange={(v) => scramble('glyphs', (s) => void (s.glyphs = Math.round(v)))} />
            <NumberField label="Atraso" suffix="s" value={anim.scramble.delay} min={0} step={0.05} onBegin={begin} onEnd={end}
              tooltip="Quando começa" onChange={(v) => scramble('delay', (s) => void (s.delay = v))} />
          </div>
          <label className="field" title="Os caracteres sorteados enquanto embaralha (minúsculas viram minúsculas)">
            <span className="field-label">Caracteres</span>
            <input data-testid="live-scramble-charset" value={anim.scramble.charset}
              onChange={(e) => e.target.value && scramble('charset', (s) => void (s.charset = e.target.value))} />
          </label>
          <label className="field checkbox" title="Todas começam embaralhadas e assentam uma a uma">
            <input type="checkbox" checked={anim.scramble.together} onChange={(e) => scramble('together', (s) => void (s.together = e.target.checked))} />
            <span>Todas juntas</span>
          </label>
          <label className="field checkbox">
            <input type="checkbox" checked={!!anim.scramble.color} onChange={(e) => scramble('color+', (s) => void (s.color = e.target.checked ? CONTENT.highlight : undefined))} />
            <span>Cor enquanto embaralha</span>
          </label>
          {anim.scramble.color && <ColorField label="Cor" value={anim.scramble.color} onChange={(c) => scramble('color', (s) => void (s.color = c))} />}
        </>
      )}

      {anim?.swap && (
        <>
          <label className="field" title="As palavras, uma por linha: o texto da camada vira a 1ª, depois a 2ª…">
            <span className="field-label">Palavras (uma por linha)</span>
            <textarea data-testid="live-swap-words" rows={3} value={swapTargets(anim.swap).join('\n')}
              onChange={(e) => swap('words', (s) => void (s.to = e.target.value.split('\n')))} />
          </label>
          <div className="grid2">
            <NumberField label="Começa em" suffix="s" testId="live-swap-at" value={anim.swap.at} min={0} step={0.05} onBegin={begin} onEnd={end}
              tooltip="Primeira troca, desde o início da camada" onChange={(v) => swap('at', (s) => void (s.at = v))} />
            <NumberField label="A cada" suffix="s" testId="live-swap-every" value={swapEvery(anim.swap)} min={0.1} step={0.05} onBegin={begin} onEnd={end}
              tooltip="Tempo entre uma troca e a próxima (com várias palavras)" onChange={(v) => swap('every', (s) => void (s.every = v))} />
            <NumberField label="Duração" suffix="s" value={anim.swap.duration} min={0.05} step={0.05} onBegin={begin} onEnd={end}
              tooltip="Duração da subida de cada letra" onChange={(v) => swap('duration', (s) => void (s.duration = v))} />
            <NumberField label="Intervalo" suffix="s" value={anim.swap.stagger} min={0} step={0.01} onBegin={begin} onEnd={end}
              tooltip="Tempo entre uma letra e a próxima" onChange={(v) => swap('stagger', (s) => void (s.stagger = v))} />
          </div>
          <label className="field checkbox">
            <input type="checkbox" checked={!!anim.swap.color} onChange={(e) => swap('color+', (s) => void (s.color = e.target.checked ? CONTENT.highlight : undefined))} />
            <span>Cor própria nas palavras novas</span>
          </label>
          {anim.swap.color && <ColorField label="Cor" value={anim.swap.color} onChange={(c) => swap('color', (s) => void (s.color = c))} />}
        </>
      )}

      <div className="subhead">Trechos (cor e peso por trecho)</div>
      <div className="grid2">
        <input data-testid="live-highlight-word" placeholder="palavra a destacar" value={word} onChange={(e) => setWord(e.target.value)} />
        <button className="small" data-testid="live-highlight-apply" disabled={!word || !layer.props.content.includes(word)}
          title="Divide o texto em trechos e pinta esta palavra"
          onClick={() => useEditor.getState().commit(onText(id, (l) => setSpans(l, highlightWord(l.props.content, word, CONTENT.highlight))))}>
          Destacar palavra
        </button>
      </div>
      {!spans ? (
        <button className="small" data-testid="live-spans-start" onClick={() => useEditor.getState().commit(onText(id, (l) => setSpans(l, [{ text: l.props.content }])))}>
          Dividir em trechos
        </button>
      ) : (
        <>
          {spans.map((s, i) => (
            <div key={i} data-testid={`live-span-${i}`} style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center', marginBottom: 6 }}>
              <input data-testid={`live-span-text-${i}`} style={{ flex: '1 1 160px', minWidth: 0 }} value={s.text} onChange={(e) => span(i, 'text', (x) => void (x.text = e.target.value))} />
              <label className="field checkbox" title="Cor própria neste trecho">
                <input type="checkbox" data-testid={`live-span-colored-${i}`} checked={!!s.color}
                  onChange={(e) => span(i, 'color+', (x) => void (x.color = e.target.checked ? CONTENT.highlight : undefined))} />
                <span>Cor</span>
              </label>
              {s.color && <ColorField label="" value={s.color} onChange={(c) => span(i, 'color', (x) => void (x.color = c))} />}
              <select data-testid={`live-span-weight-${i}`} value={s.weight ?? ''} title="Peso deste trecho"
                onChange={(e) => span(i, 'weight', (x) => void (x.weight = e.target.value ? Number(e.target.value) : undefined))}>
                <option value="">peso do texto</option>
                {[300, 400, 500, 600, 700, 800, 900].map((w) => <option key={w} value={w}>{w}</option>)}
              </select>
              <label className="field checkbox" title="Itálico">
                <input type="checkbox" checked={!!s.italic} onChange={(e) => span(i, 'italic', (x) => void (x.italic = e.target.checked || undefined))} />
                <span>Itálico</span>
              </label>
              <button className="small" title="Remover este trecho" onClick={() => useEditor.getState().commit(onText(id, (l) => setSpans(l, (l.props.spans ?? []).filter((_, j) => j !== i))))} aria-label="Remover este trecho"><Icon name="close" size={14} /></button>
            </div>
          ))}
          <div className="chips">
            <button className="small" data-testid="live-span-add" onClick={() => useEditor.getState().commit(onText(id, (l) => setSpans(l, [...(l.props.spans ?? []), { text: ' novo' }])))}>+ Trecho</button>
            <button className="small" data-testid="live-spans-remove" onClick={() => useEditor.getState().commit(onText(id, (l) => setSpans(l, null)))}>Remover trechos</button>
          </div>
        </>
      )}
    </Section>
  );
}
