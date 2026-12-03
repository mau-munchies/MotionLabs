/**
 * Brand Kit samples: four small, static projects (title, lower-third, caption, end card) generated from a kit and drawn
 * with renderFrame by the brand screen, so the kit's fonts and colors are seen in use before any video exists.
 * Pure: no SDK, no node:*, no random ids — the same kit always gives the same projects. Drawn at t = 0.
 */
import { parseProject, type Layer, type Project } from '../model/schema';
import { CONTENT } from './contentDefaults';
import { brandStyle, defineBrand } from '../styles/brand';
import type { Brand, StyleFont } from '../styles/types';

export type SampleKind = 'title' | 'lower-third' | 'caption' | 'end-card';

export const SAMPLE_LABELS: Record<SampleKind, string> = {
  title: 'Título',
  'lower-third': 'Lower-third',
  caption: 'Legenda',
  'end-card': 'Chamada final',
};

const W = 640;
const H = 360;

type Pos = { x: number; y: number; anchorX?: number; anchorY?: number; opacity?: number };

const base = (id: string, name: string, p: Pos) => ({
  id,
  name,
  visible: true,
  locked: false,
  start: 0,
  duration: 1,
  anchorX: p.anchorX ?? 0.5,
  anchorY: p.anchorY ?? 0.5,
  x: p.x,
  y: p.y,
  scale: 1,
  scaleX: 1,
  scaleY: 1,
  rotation: 0,
  opacity: p.opacity ?? 1,
  keyframes: {},
  presetIn: null,
  presetOut: null,
});

/** a text in a font role: `caps` is applied to the text, `tracking` (em) becomes letterSpacing in px */
function text(id: string, content: string, font: StyleFont, size: number, color: string, p: Pos & { align?: 'left' | 'center' }): Layer {
  return {
    ...base(id, content, p),
    type: 'text',
    props: {
      content: font.caps ? content.toUpperCase() : content,
      fontFamily: font.family,
      fontSize: size,
      fontWeight: font.weight,
      lineHeight: font.lineHeight || 1.1, // the schema requires one; 1.1 is the SDK's own default, same as apply.ts leaves it
      letterSpacing: Math.round(font.tracking * size * 10) / 10,
      align: p.align ?? 'center',
      color,
    },
  };
}

/** a rectangle from its edges (x0–x1, y0–y1) */
function rect(id: string, color: string, x0: number, x1: number, y0: number, y1: number, o: { radius?: number; opacity?: number } = {}): Layer {
  return {
    ...base(id, id, { x: (x0 + x1) / 2, y: (y0 + y1) / 2, opacity: o.opacity }),
    type: 'shape',
    props: { shape: 'rect', width: x1 - x0, height: y1 - y0, color, cornerRadius: o.radius ?? 0, strokeColor: CONTENT.black, strokeWidth: 0 },
  };
}

function sample(kit: Brand, kind: SampleKind, background: string, layers: Layer[]): Project {
  return parseProject({
    version: 1,
    name: `${kit.name} — ${SAMPLE_LABELS[kind]}`,
    settings: { durationSec: 1, aspect: '16:9', width: W, height: H, fps: 30, background },
    scenes: [{ id: `sample-${kind}`, name: SAMPLE_LABELS[kind], start: 0, duration: 1, layers }],
    assets: [],
  });
}

/** the four samples of a kit, in order; fonts by role (display/support/label) and colors from the kit's effective style */
export function brandSamples(kit: Brand): { kind: SampleKind; project: Project }[] {
  const s = brandStyle(defineBrand(kit));
  const { background, ink, signature, onSignature } = s.palette;
  const { display, support, label } = s.fonts;
  const str = (v: unknown, fallback: string) => (typeof v === 'string' ? v : fallback);
  const ctaColor = str(s.cta.color, signature);
  const ctaText = str(s.cta.text, onSignature);
  const ctaLabel = str(s.cta.label, 'Saiba mais');
  return [
    { kind: 'title', project: sample(kit, 'title', background, [text('title', kit.name, display, 56, ink, { x: 320, y: 180 })]) },
    {
      kind: 'lower-third',
      project: sample(kit, 'lower-third', background, [
        rect('barra', signature, 40, 380, 250, 318),
        text('nome', 'Ana Souza', support, 28, onSignature, { x: 60, y: 272, anchorX: 0, align: 'left' }),
        text('cargo', 'DIRETORA', label, 14, onSignature, { x: 60, y: 300, anchorX: 0, align: 'left' }),
      ]),
    },
    {
      kind: 'caption',
      project: sample(kit, 'caption', background, [
        rect('faixa', ink, 120, 520, 290, 334, { opacity: 0.85 }),
        text('legenda', 'Uma legenda de exemplo', support, 22, background, { x: 320, y: 312 }),
      ]),
    },
    {
      kind: 'end-card',
      project: sample(kit, 'end-card', signature, [
        text('chamada', 'Comece hoje', display, 44, onSignature, { x: 320, y: 150 }),
        rect('botao', ctaColor, 240, 400, 205, 249, { radius: 22 }),
        text('rotulo', ctaLabel, label, 16, ctaText, { x: 320, y: 227 }),
      ]),
    },
  ];
}
