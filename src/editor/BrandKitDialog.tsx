// v1.5 C9: the Brand Kit screen — a large dialog with the kits, an editor of the fields a kit already has (palette roles, cta,
// chart, fonts, logos, tone, "never"), and four samples drawn with renderFrame from small projects built from the kit
// (brandSamples). Nothing is written until "Salvar kit"; "Aplicar ao projeto" saves the kit and applies it to the open project.
import { useEffect, useRef, useState } from 'react';
import { BrandSchema } from '../model/schema';
import { ensureFonts } from '../render/assets';
import { renderFrame } from '../render/renderFrame';
import { isEditLocked, notifyLocked, useEditor } from '../state/store';
import { STYLES } from '../styles';
import { DEFAULT_BRAND_BASE } from '../styles/brand';
import { STYLE_IDS, type Brand, type StyleFont } from '../styles/types';
import { fontFamilyFromName, saveProject } from './actions';
import { api } from './api';
import { brandApi, brandIdFromName, tidyBrand } from './brandApi';
import { registerKitFonts } from './brandFonts';
import { brandSamples, SAMPLE_LABELS, type SampleKind } from './brandSamples';
import { fontFamilies } from './fontFamilies';
import { Modal } from './ui';
import { Button } from './ui/Button';
import { hex6Of } from './ui/ColorField';
import { dialog } from './ui/Dialog';
import { toast } from './ui/Toast';

/** window event that opens the screen (the top bar button and the "Brand Kit…" action fire it; SurfacesHost mounts it) */
export const BRAND_KIT_EVENT = 'motionlabs:brand-kit';
export const openBrandKit = (): void => { window.dispatchEvent(new Event(BRAND_KIT_EVENT)); };

type Palette = NonNullable<Brand['palette']>;
type Role = 'display' | 'support' | 'label';

const PALETTE_ROLES: { role: keyof Palette; label: string }[] = [
  { role: 'background', label: 'Fundo' },
  { role: 'ink', label: 'Texto' },
  { role: 'signature', label: 'Assinatura' },
  { role: 'onSignature', label: 'Texto sobre a assinatura' },
  { role: 'accent', label: 'Destaque' },
  { role: 'accent2', label: 'Destaque 2' },
  { role: 'neutral', label: 'Neutro' },
];
const FONT_ROLES: { role: Role; label: string }[] = [
  { role: 'display', label: 'Títulos' },
  { role: 'support', label: 'Apoio' },
  { role: 'label', label: 'Rótulos' },
];
const WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900];
const SAMPLE_KINDS: SampleKind[] = ['title', 'lower-third', 'caption', 'end-card'];
const SAMPLE_W = 320, SAMPLE_H = 180;
const RULES_HINT = 'Regras que o lint confere (JSON): caps-font, display-font, procedural, effect, max-colors, logo-color.';

const message = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** a color of the kit: the swatch shows the base style's color until the kit sets its own; "limpar" goes back to the base */
function ColorRow({ label, testId, value, fallback, onChange }: { label: string; testId: string; value: string | undefined; fallback: string | undefined; onChange: (v: string | undefined) => void }) {
  return (
    <div className="brand-row">
      <span className="field-label">{label}</span>
      <input type="color" data-testid={testId} aria-label={label} value={hex6Of(value ?? fallback ?? '')} onChange={(e) => onChange(e.target.value)} />
      <span className="brand-hint">{value ?? 'do estilo base'}</span>
      {value && <Button size="sm" variant="ghost" data-testid={`${testId}-clear`} aria-label={`Limpar ${label}`} onClick={() => onChange(undefined)}>limpar</Button>}
    </div>
  );
}

/** a button that opens a hidden file input; the chosen file goes to `onFile` */
function FilePick({ label, accept, testId, disabled, onFile }: { label: string; accept: string; testId: string; disabled?: boolean; onFile: (f: File) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <Button size="sm" icon="upload" disabled={disabled} onClick={() => ref.current?.click()}>{label}</Button>
      <input ref={ref} type="file" hidden accept={accept} data-testid={testId} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) onFile(f); }} />
    </>
  );
}

export function BrandKitDialog({ onClose }: { onClose: () => void }) {
  const project = useEditor((s) => s.project);
  const [kits, setKits] = useState<Brand[] | null>(null);
  const [draft, setDraft] = useState<Brand | null>(null);
  const [baseline, setBaseline] = useState('');
  const [rulesText, setRulesText] = useState('[]');
  const [rulesError, setRulesError] = useState('');
  const [error, setError] = useState('');
  const [sampleError, setSampleError] = useState('');
  const [busy, setBusy] = useState(false);
  const canvases = useRef(new Map<string, HTMLCanvasElement>());
  const drawSeq = useRef(0);
  const openId = useRef<string | null>(null); // id of the kit in the editor right now (async work compares against it)
  const working = useRef(false); // an apply is in flight: a second click must not start another

  const open = (kit: Brand) => {
    openId.current = kit.id;
    setDraft(kit);
    setBaseline(JSON.stringify(tidyBrand(kit)));
    setRulesText(JSON.stringify(kit.never?.rules ?? [], null, 2));
    setRulesError('');
    setError('');
  };
  const changed = !!draft && JSON.stringify(tidyBrand(draft)) !== baseline;
  const edit = (fn: (b: Brand) => void) => setDraft((d) => { if (!d) return d; const c: Brand = structuredClone(d); fn(c); return c; });
  const confirmDiscard = async () => !changed || dialog.confirm({ title: 'Descartar as alterações do kit?', message: 'Há alterações que ainda não foram salvas.', confirmLabel: 'Descartar', destructive: true });

  // the kits; the one the open project came from (settings.brand) is chosen first
  useEffect(() => {
    let alive = true;
    brandApi.list().then(({ brands }) => {
      if (!alive) return;
      setKits(brands);
      const wanted = useEditor.getState().project.settings.brand;
      const first = brands.find((b) => b.id === wanted) ?? brands[0];
      if (first) open(first);
    }, (e) => { if (alive) { setKits([]); setError(`Não foi possível ler os kits: ${message(e)}`); } });
    return () => { alive = false; };
  }, []);

  // the samples: redrawn 150 ms after the last change of the form, once the kit's fonts are in
  useEffect(() => {
    if (!draft) return;
    const seq = ++drawSeq.current;
    const timer = setTimeout(async () => {
      let samples: ReturnType<typeof brandSamples>;
      try {
        samples = brandSamples(tidyBrand(draft));
        setSampleError('');
      } catch (e) {
        setSampleError(`Não foi possível desenhar as amostras: ${message(e)}`); // a half-typed value must not crash the screen
        return;
      }
      await registerKitFonts(draft); // waits for the kit's fonts (a font that fails keeps its fallback)
      await Promise.all(samples.map((s) => ensureFonts(s.project))).catch(() => undefined);
      if (seq !== drawSeq.current) return; // a newer change is on its way
      try {
        for (const { kind, project: p } of samples) {
          const canvas = canvases.current.get(kind);
          const ctx = canvas?.getContext('2d');
          if (!canvas || !ctx) continue;
          ctx.clearRect(0, 0, canvas.width, canvas.height);
          renderFrame(p, 0, ctx, canvas.width / p.settings.width);
        }
      } catch (e) {
        setSampleError(`Não foi possível desenhar as amostras: ${message(e)}`);
      }
    }, 150);
    return () => clearTimeout(timer);
  }, [draft]);

  const close = async () => { if (await confirmDiscard()) onClose(); };

  const select = async (kit: Brand) => {
    if (kit.id === draft?.id || !(await confirmDiscard())) return;
    open(kit);
  };

  const createKit = async () => {
    if (!(await confirmDiscard())) return;
    const name = await dialog.prompt({
      title: 'Novo kit de marca', label: 'Nome da marca', confirmLabel: 'Criar',
      validate: (v) => (!v ? 'Digite o nome da marca.' : !brandIdFromName(v) ? 'Use letras ou números no nome.' : kits?.some((k) => k.id === brandIdFromName(v)) ? 'Já existe um kit com esse nome.' : undefined),
    });
    if (!name) return;
    try {
      const { brand } = await brandApi.create({ id: brandIdFromName(name), name });
      setKits((k) => [...(k ?? []), brand].sort((a, b) => a.id.localeCompare(b.id)));
      open(brand);
    } catch (e) {
      toast(`Não foi possível criar o kit: ${message(e)}`, 'error');
    }
  };

  const base = draft ? STYLES[draft.base ?? DEFAULT_BRAND_BASE] : STYLES[DEFAULT_BRAND_BASE];

  const setRules = (text: string) => {
    setRulesText(text);
    let rules: unknown;
    try { rules = JSON.parse(text); } catch (e) { setRulesError(`JSON inválido: ${message(e)}`); return; }
    const checked = BrandSchema.shape.never.safeParse({ text: '', rules: Array.isArray(rules) ? rules : null });
    if (!checked.success) { setRulesError(`Regras inválidas: ${checked.error.issues.map((i) => `${i.path.slice(1).join('.') || 'lista'}: ${i.message}`).join('; ')}`); return; }
    setRulesError('');
    edit((b) => { b.never = { text: b.never?.text ?? '', rules: checked.data!.rules }; });
  };

  const upload = async (file: File, put: (b: Brand, name: string) => void) => {
    if (!draft) return;
    const id = draft.id;
    setBusy(true);
    setError('');
    try {
      const { name } = await brandApi.upload(id, file);
      if (openId.current !== id) return; // the user switched kits while the file was going up: it belongs to the other kit
      edit((b) => put(b, name));
    } catch (e) {
      if (openId.current === id) setError(`Não foi possível enviar ${file.name}: ${message(e)}`);
    } finally { setBusy(false); }
  };

  /** writes the kit; false when it did not (the reason is on screen) */
  const saveKit = async (): Promise<boolean> => {
    if (!draft || rulesError) return false;
    const sent = tidyBrand(draft);
    try {
      const { brand } = await brandApi.save(sent);
      setKits((k) => (k ?? []).map((x) => (x.id === brand.id ? brand : x)));
      setBaseline(JSON.stringify(sent));
      return true;
    } catch (e) {
      setError(message(e));
      return false;
    }
  };
  const save = async () => {
    setBusy(true);
    setError('');
    try { if (await saveKit()) toast('Kit salvo', 'ok'); } finally { setBusy(false); }
  };

  const apply = async () => {
    if (!draft || rulesError || working.current) return;
    // the agent is writing the project: applying would save over it and then reload, past the lock
    if (isEditLocked(useEditor.getState())) {
      notifyLocked();
      return;
    }
    working.current = true;
    setBusy(true); // before the first await: the dialogs below leave time for a second click
    setError('');
    try {
      const st = useEditor.getState();
      if (!st.savedDir) {
        if (!(await dialog.confirm({ title: 'Salve o projeto primeiro', message: 'A marca é gravada na pasta do projeto (logos, fontes e cores). Salve o projeto para continuar.', confirmLabel: 'Salvar projeto' }))) return;
        if (!(await saveProject())) return;
      } else if (st.dirty && !(await saveProject())) return;
      const dir = useEditor.getState().savedDir;
      if (!dir) return;
      if (!(await saveKit())) return;
      await brandApi.apply(draft.id, dir);
      const res = await api.open(dir);
      useEditor.getState().replaceProject(res.project); // one step on the undo stack
      toast('Marca aplicada ao projeto', 'ok');
    } catch (e) {
      setError(`Não foi possível aplicar: ${message(e)}`);
    } finally { working.current = false; setBusy(false); }
  };

  // ---- editor sections ----
  const families = draft ? [...new Set([...fontFamilies(project), ...(draft.files?.fonts ?? []).map((f) => f.family), ...FONT_ROLES.map((r) => draft.fonts?.[r.role]?.family).filter((f): f is string => !!f)])] : [];
  const setPalette = (role: keyof Palette, v: string | undefined) => edit((b) => { const p = (b.palette ??= {}); if (v) p[role] = v; else delete p[role]; });
  const setParam = (key: 'cta' | 'chart', name: string, v: string | undefined) => edit((b) => { const o = (b[key] ??= {}); if (v) o[name] = v; else delete o[name]; });
  const setFont = (role: Role, fn: (f: StyleFont) => StyleFont | undefined) => edit((b) => {
    const cur = b.fonts?.[role];
    const next = fn(cur ?? { family: '', weight: base.fonts[role].weight, caps: base.fonts[role].caps, tracking: 0 });
    const fonts = (b.fonts ??= {});
    if (next) fonts[role] = next; else delete fonts[role];
  });
  const str = (o: Record<string, unknown> | undefined, k: string) => (typeof o?.[k] === 'string' ? (o[k] as string) : undefined);

  return (
    <Modal title="Brand Kit" onClose={() => { void close(); }}>
      <div className="brand-kit" data-testid="brand-kit">
        <nav className="brand-kit-list" aria-label="Kits de marca">
          {kits === null && <p className="brand-hint">Carregando…</p>}
          {kits?.map((k) => (
            <button key={k.id} type="button" className="brand-kit-item" data-testid="brand-kit-item" data-id={k.id} aria-current={k.id === draft?.id ? 'true' : undefined} onClick={() => { void select(k); }}>
              <span>{k.name}</span><small>{k.id}</small>
            </button>
          ))}
          <Button icon="plus" data-testid="brand-kit-new" onClick={() => { void createKit(); }}>Novo kit</Button>
        </nav>

        {!draft ? (
          <div className="brand-empty">
            <p>{kits === null ? '' : 'Nenhum kit ainda. Crie o primeiro com “Novo kit”.'}</p>
            {error && <p className="ui-field-error" role="alert" data-testid="brand-error">{error}</p>}
          </div>
        ) : (
          <>
            <div className="brand-kit-editor">
              <section>
                <h3>Identidade</h3>
                <label className="field"><span className="field-label">Nome</span><input type="text" data-testid="brand-name" value={draft.name} onChange={(e) => edit((b) => { b.name = e.target.value; })} /></label>
                <label className="field"><span className="field-label">Estilo base</span>
                  <select data-testid="brand-base" value={draft.base ?? DEFAULT_BRAND_BASE} onChange={(e) => edit((b) => { b.base = e.target.value as Brand['base']; })}>
                    {STYLE_IDS.map((id) => <option key={id} value={id}>{STYLES[id].name}</option>)}
                  </select>
                </label>
              </section>

              <section>
                <h3>Cores</h3>
                {PALETTE_ROLES.map(({ role, label }) => (
                  <ColorRow key={role} label={label} testId={`brand-color-${role}`} value={draft.palette?.[role]} fallback={base.palette[role]} onChange={(v) => setPalette(role, v)} />
                ))}
              </section>

              <section>
                <h3>Botão e gráfico</h3>
                <ColorRow label="Botão" testId="brand-cta-color" value={str(draft.cta, 'color')} fallback={str(base.cta, 'color')} onChange={(v) => setParam('cta', 'color', v)} />
                <ColorRow label="Texto do botão" testId="brand-cta-text" value={str(draft.cta, 'text')} fallback={str(base.cta, 'text')} onChange={(v) => setParam('cta', 'text', v)} />
                <label className="field"><span className="field-label">Frase do botão</span>
                  <input type="text" data-testid="brand-cta-label" value={str(draft.cta, 'label') ?? ''} placeholder={str(base.cta, 'label')} onChange={(e) => setParam('cta', 'label', e.target.value || undefined)} />
                </label>
                <ColorRow label="Barras" testId="brand-chart-color" value={str(draft.chart, 'color')} fallback={str(base.chart, 'color')} onChange={(v) => setParam('chart', 'color', v)} />
                <ColorRow label="Barra em destaque" testId="brand-chart-highlight" value={str(draft.chart, 'highlightColor')} fallback={str(base.chart, 'highlightColor')} onChange={(v) => setParam('chart', 'highlightColor', v)} />
              </section>

              <section>
                <h3>Fontes</h3>
                {FONT_ROLES.map(({ role, label }) => {
                  const f = draft.fonts?.[role];
                  return (
                    <div className="brand-row" key={role}>
                      <span className="field-label">{label}</span>
                      <select data-testid={`brand-font-${role}`} aria-label={`Fonte de ${label}`} value={f?.family ?? ''} onChange={(e) => setFont(role, (cur) => (e.target.value ? { ...cur, family: e.target.value } : undefined))}>
                        <option value="">Do estilo base ({base.fonts[role].family})</option>
                        {families.map((fam) => <option key={fam} value={fam}>{fam}</option>)}
                      </select>
                      {f && (
                        <>
                          <select data-testid={`brand-font-${role}-weight`} aria-label={`Peso de ${label}`} value={f.weight} onChange={(e) => setFont(role, (cur) => ({ ...cur, weight: Number(e.target.value) }))}>
                            {(WEIGHTS.includes(f.weight) ? WEIGHTS : [...WEIGHTS, f.weight].sort((a, b) => a - b)).map((w) => <option key={w} value={w}>{w}</option>)}
                          </select>
                          <label className="brand-caps"><input type="checkbox" data-testid={`brand-font-${role}-caps`} checked={f.caps} onChange={(e) => setFont(role, (cur) => ({ ...cur, caps: e.target.checked }))} />CAIXA ALTA</label>
                        </>
                      )}
                    </div>
                  );
                })}
                <div className="brand-row">
                  <span className="field-label">Arquivos</span>
                  <FilePick label="Enviar fonte" accept=".ttf,.otf,.woff,.woff2" testId="brand-font-file-input" disabled={busy}
                    onFile={(file) => { void upload(file, (b, name) => { (b.files ??= {}).fonts = [...(b.files.fonts ?? []), { file: name, family: fontFamilyFromName(file.name), weight: 400 }]; }); }} />
                </div>
                {draft.files?.fonts?.map((f, i) => (
                  <div className="brand-row brand-file" key={`${f.file}-${i}`}>
                    <span className="field-label" />
                    <span>{f.family} <small className="brand-hint">{f.file}</small></span>
                    <Button size="sm" variant="ghost" aria-label={`Tirar a fonte ${f.family}`} onClick={() => edit((b) => { b.files!.fonts!.splice(i, 1); })}>tirar</Button>
                  </div>
                ))}
              </section>

              <section>
                <h3>Logos</h3>
                {([['logo', 'Logo (fundo claro)', 'brand-logo-input', 'brand-logo-thumb'], ['logoOnDark', 'Logo (fundo escuro)', 'brand-logo-dark-input', 'brand-logo-dark-thumb']] as const).map(([key, label, input, thumb]) => {
                  const file = draft.files?.[key];
                  return (
                    <div className="brand-row" key={key}>
                      <span className="field-label">{label}</span>
                      {file && <img className={`brand-logo ${key === 'logoOnDark' ? 'on-dark' : ''}`} data-testid={thumb} src={brandApi.fileUrl(draft.id, file)} alt={label} />}
                      <FilePick label={file ? 'Trocar' : 'Enviar'} accept="image/png,image/jpeg,image/webp,image/svg+xml" testId={input} disabled={busy} onFile={(f) => { void upload(f, (b, name) => { (b.files ??= {})[key] = name; }); }} />
                      {file && <Button size="sm" variant="ghost" aria-label={`Tirar ${label}`} onClick={() => edit((b) => { delete b.files![key]; })}>tirar</Button>}
                    </div>
                  );
                })}
              </section>

              <section>
                <h3>Tom e “Nunca”</h3>
                <label className="field brand-block"><span className="field-label">Tom de voz</span>
                  <textarea rows={2} data-testid="brand-tone" value={draft.tone ?? ''} placeholder="Como a marca fala (o agente lê isto)" onChange={(e) => edit((b) => { b.tone = e.target.value; })} />
                </label>
                <label className="field brand-block"><span className="field-label">Nunca (texto)</span>
                  <textarea rows={2} data-testid="brand-never-text" value={draft.never?.text ?? ''} placeholder="O que quebra a marca" onChange={(e) => edit((b) => { b.never = { text: e.target.value, rules: b.never?.rules ?? [] }; })} />
                </label>
                <label className="field brand-block"><span className="field-label">Nunca (regras)</span>
                  <textarea rows={4} className="brand-code" data-testid="brand-never-rules" aria-invalid={!!rulesError} aria-describedby="brand-never-hint" spellCheck={false} value={rulesText} onChange={(e) => setRules(e.target.value)} />
                </label>
                {rulesError ? <p className="ui-field-error" role="alert" data-testid="brand-never-error">{rulesError}</p> : <p className="brand-hint" id="brand-never-hint">{RULES_HINT}</p>}
              </section>
            </div>

            <div className="brand-kit-side">
              <div className="brand-samples" aria-label="Amostras">
                {SAMPLE_KINDS.map((kind) => (
                  <figure key={kind}>
                    <canvas ref={(el) => { if (el) canvases.current.set(kind, el); else canvases.current.delete(kind); }} width={SAMPLE_W} height={SAMPLE_H} data-testid="brand-sample" data-sample={kind} />
                    <figcaption>{SAMPLE_LABELS[kind]}</figcaption>
                  </figure>
                ))}
              </div>
              {sampleError && <p className="ui-field-error" role="alert" data-testid="brand-sample-error">{sampleError}</p>}
              {error && <p className="ui-field-error" role="alert" data-testid="brand-error">{error}</p>}
              <div className="row end brand-actions">
                <Button data-testid="brand-save" disabled={busy || !!rulesError} onClick={() => { void save(); }}>Salvar kit</Button>
                <Button variant="primary" data-testid="brand-apply" disabled={busy || !!rulesError} onClick={() => { void apply(); }}>Aplicar ao projeto</Button>
              </div>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
