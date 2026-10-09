import { useMemo, useState } from 'react';
import { ASPECT_SIZES, resizeProject } from '../model/project';
import { reframeProject } from '../model/reframe';
import { getStyle, STYLE_IDS, STYLES } from '../styles';
import { styleTextPass } from '../styles/apply';
import { ASPECTS, type Aspect } from '../model/schema';
import { useEditor } from '../state/store';
import { defaultFocal } from '../render/space3d';
import { ColorField, Modal, NumberField } from './ui';

const QUALITY: Record<string, number> = { '720p': 2 / 3, '1080p': 1, '4K': 2 };

export function SettingsDialog({ onClose }: { onClose: () => void }) {
  const project = useEditor((s) => s.project);
  const commit = useEditor((s) => s.commit);
  const st = project.settings;
  // what happens to the layout when the format changes
  const [onResize, setOnResize] = useState<'reframe' | 'relative' | 'none'>('reframe');
  const [quality, setQuality] = useState<string>(() => {
    if (st.aspect === 'custom') return '1080p';
    const base = ASPECT_SIZES[st.aspect][0];
    return Object.entries(QUALITY).find(([, q]) => Math.round(base * q) === st.width)?.[0] ?? '1080p';
  });

  const even = (n: number) => Math.max(2, Math.round(n / 2) * 2);

  const setSize = (aspect: Aspect, q: string, w?: number, h?: number) => {
    commit((p) => {
      p.settings.aspect = aspect;
      let width = w ?? p.settings.width;
      let height = h ?? p.settings.height;
      if (aspect !== 'custom') {
        const [bw, bh] = ASPECT_SIZES[aspect];
        width = even(bw * QUALITY[q]);
        height = even(bh * QUALITY[q]);
      }
      const W = even(width);
      const H = even(height);
      // reframe only when the proportion really changes (a resolution change keeps the same layout, scaled)
      const sameShape = Math.abs(W / H - p.settings.width / p.settings.height) < 0.01;
      if (onResize === 'reframe' && !sameShape) reframeProject(p, W, H);
      else resizeProject(p, W, H, onResize !== 'none');
    });
  };

  const lastScene = project.scenes[project.scenes.length - 1];
  const grade = { exposure: 0, contrast: 1, saturation: 1, temperature: 0, lutAmount: 1, ...st.grade };
  const lutAssets = useMemo(() => project.assets.filter((a) => a.type === 'lut'), [project.assets]);
  // one undo step per field while dragging (commit key), the grade object is created on first use
  const setGrade = (patch: Partial<NonNullable<typeof st.grade>>) =>
    commit((p) => {
      // assign field by field: a new object every time made a no-op edit (a clamped value equal to the current one)
      // count as a change → an empty undo step (QA P3-61)
      const g = (p.settings.grade ??= { exposure: 0, contrast: 1, saturation: 1, temperature: 0, lutAmount: 1 });
      for (const [k, v] of Object.entries(patch) as [keyof typeof g, never][]) {
        if (v === undefined) delete g[k];
        else if (g[k] !== v) g[k] = v;
      }
    }, `grade-${Object.keys(patch)[0]}`);

  return (
    <Modal title="Configurações do projeto" onClose={onClose}>
      <div className="form">
        <label className="field">
          <span className="field-label">Nome</span>
          <input value={project.name} onChange={(e) => commit((p) => void (p.name = e.target.value), 'name')} />
        </label>

        <label className="field" title="Proporção do vídeo. Trocar o formato nunca apaga camadas.">
          <span className="field-label">Formato</span>
          <select value={st.aspect} onChange={(e) => setSize(e.target.value as Aspect, quality)}>
            {ASPECTS.map((a) => (
              <option key={a} value={a}>{a === 'custom' ? 'Personalizado' : a}</option>
            ))}
          </select>
        </label>

        {st.aspect !== 'custom' ? (
          <label className="field" title="Resolução de saída. Texto e vetores são sempre desenhados na resolução final, então ficam nítidos em 4K.">
            <span className="field-label">Resolução</span>
            <select
              value={quality}
              onChange={(e) => {
                setQuality(e.target.value);
                setSize(st.aspect, e.target.value);
              }}
            >
              {Object.keys(QUALITY).map((q) => (
                <option key={q} value={q}>{q}</option>
              ))}
            </select>
            <span className="muted">{st.width}×{st.height}</span>
          </label>
        ) : (
          <>
            <NumberField label="Largura" value={st.width} min={2} step={2} precision={0} onChange={(v) => setSize('custom', quality, v, st.height)} tooltip="Precisa ser par (exigência do H.264)" />
            <NumberField label="Altura" value={st.height} min={2} step={2} precision={0} onChange={(v) => setSize('custom', quality, st.width, v)} tooltip="Precisa ser par (exigência do H.264)" />
          </>
        )}

        <label className="field" title="O que acontece com as camadas ao trocar o formato">
          <span className="field-label">Ao trocar o formato</span>
          <select value={onResize} data-testid="resize-mode" onChange={(e) => setOnResize(e.target.value as typeof onResize)}>
            <option value="reframe">Reenquadrar o conteúdo (recomendado)</option>
            <option value="relative">Manter posições relativas</option>
            <option value="none">Não mexer nas camadas</option>
          </select>
        </label>
        {onResize === 'reframe' && (
          <span className="muted small-text">Cada cena: fundos cobrem o novo quadro e o conteúdo é encaixado na área segura; blocos lado a lado viram um em cima do outro (e vice-versa). Revise depois — é uma primeira passada.</span>
        )}

        <label className="field" title="Quadros por segundo">
          <span className="field-label">FPS</span>
          <select value={st.fps} onChange={(e) => commit((p) => void (p.settings.fps = Number(e.target.value)))}>
            {[24, 25, 30, 50, 60].map((f) => (
              <option key={f} value={f}>{f}</option>
            ))}
          </select>
        </label>

        <NumberField label="Perspectiva 3D" suffix="px" value={st.perspective ?? defaultFocal(st.width)} min={1} step={10} precision={1} testId="perspective"
          tooltip="Distância focal: menor acentua a perspectiva; maior deixa os planos mais achatados"
          onChange={(v) => commit((p) => void (p.settings.perspective = v), 'perspective')} />
        {st.perspective !== undefined && <button className="small" data-testid="perspective-reset" onClick={() => commit((p) => void delete p.settings.perspective)}>Perspectiva automática</button>}
        <label className="field checkbox">
          <input type="checkbox" data-testid="auto-motion-blur" checked={!!st.autoMotionBlur} onChange={(e) => commit((p) => void (p.settings.autoMotionBlur = e.target.checked))} />
          <span>Desfoque automático em movimentos rápidos</span>
        </label>

        <NumberField label="Obturador" suffix="°" value={st.shutterAngle ?? 180} min={0} max={720} step={15} precision={0}
          tooltip="Motion blur: 180° = visual de cinema; maior = rastro mais longo"
          onChange={(v) => commit((p) => void (p.settings.shutterAngle = v), 'shutter')} />
        <NumberField label="Amostras" value={st.motionBlurSamples ?? 8} min={2} max={32} step={1} precision={0}
          tooltip="Motion blur: mais amostras = mais suave e mais lento para renderizar"
          onChange={(v) => commit((p) => void (p.settings.motionBlurSamples = Math.round(v)), 'samples')} />

        <NumberField
          label="Duração"
          suffix="s"
          value={st.durationSec}
          min={0.1}
          step={0.1}
          tooltip={`Duração total = soma das cenas. Alterar aqui muda a duração da última cena ("${lastScene.name}").`}
          onChange={(v) =>
            commit((p) => {
              const others = p.settings.durationSec - p.scenes[p.scenes.length - 1].duration;
              p.scenes[p.scenes.length - 1].duration = Math.max(1 / p.settings.fps, v - others);
            }, 'duration')
          }
        />

        <label className="field" title="Estilo pronto: fontes, paleta, transições e acabamento que receitas e textos novos usam">
          <span className="field-label">Estilo</span>
          <select value={st.style ?? ''} data-testid="style-select" onChange={(e) => {
            const id = e.target.value;
            const style = getStyle(id);
            commit((p) => {
              if (!style) delete p.settings.style;
              else {
                p.settings.style = style.id;
                p.settings.background = style.palette.background;
              }
            });
          }}>
            <option value="">Nenhum</option>
            {STYLE_IDS.map((id) => <option key={id} value={id}>{STYLES[id].name}</option>)}
          </select>
        </label>
        {getStyle(st.style) && (
          <>
            <span className="muted small-text">{getStyle(st.style)!.use} Nunca: {getStyle(st.style)!.never.text}</span>
            <button className="small" data-testid="style-apply-fonts" onClick={() => commit((p) => {
              const style = getStyle(p.settings.style)!;
              for (const sc of p.scenes) styleTextPass(style, sc.layers, p.settings);
            })}>Aplicar as fontes do estilo aos textos</button>
          </>
        )}

        <ColorField label="Fundo" value={st.background} onChange={(v) => commit((p) => void (p.settings.background = v), 'bg')} tooltip="Cor de fundo do vídeo" />

        <div className="form-section" data-testid="grade-section">
          <span className="field-label">Cor do vídeo (gradação)</span>
          <span className="muted small-text">Aplicada no quadro pronto, depois de todas as camadas. Importe um LUT .cube (Resolve, Premiere, Photoshop) para usar um visual pronto.</span>
        </div>
        <NumberField label="Exposição" suffix="stops" value={grade.exposure} min={-4} max={4} step={0.05} testId="grade-exposure"
          tooltip="0 = original; 0,3 = um pouco mais claro" onChange={(v) => setGrade({ exposure: v })} />
        <NumberField label="Contraste" value={grade.contrast} min={0} max={3} step={0.01} testId="grade-contrast"
          tooltip="1 = original" onChange={(v) => setGrade({ contrast: v })} />
        <NumberField label="Saturação" value={grade.saturation} min={0} max={3} step={0.01} testId="grade-saturation"
          tooltip="1 = original, 0 = preto e branco" onChange={(v) => setGrade({ saturation: v })} />
        <NumberField label="Temperatura" value={grade.temperature} min={-1} max={1} step={0.01} testId="grade-temperature"
          tooltip="−1 frio (azul) … 1 quente (laranja)" onChange={(v) => setGrade({ temperature: v })} />
        <label className="field">
          <span className="field-label">LUT</span>
          <select value={grade.lut ?? ''} data-testid="grade-lut" onChange={(e) => setGrade({ lut: e.target.value || undefined })}>
            <option value="">{lutAssets.length ? 'Nenhum' : 'Nenhum (importe um .cube)'}</option>
            {lutAssets.map((a) => <option key={a.id} value={a.id}>{a.originalName}</option>)}
          </select>
        </label>
        {grade.lut && (
          <NumberField label="Força do LUT" value={grade.lutAmount} min={0} max={1} step={0.01} testId="grade-lut-amount"
            onChange={(v) => setGrade({ lutAmount: v })} />
        )}
        {st.grade && (
          <button className="small" data-testid="grade-reset" onClick={() => commit((p) => void delete p.settings.grade)}>Remover gradação</button>
        )}
      </div>
    </Modal>
  );
}
