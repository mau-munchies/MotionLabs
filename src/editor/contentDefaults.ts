/**
 * Colors new content starts with (an effect, a stroke, a highlight): project data, not interface. Besides styles.css,
 * this is the one place in the editor where a color may be written (tests/unit/editor-tokens.test.ts).
 */
export const CONTENT = {
  black: '#000000',
  /** a new color variable starts with this */
  variable: '#7055E8',
  white: '#FFFFFF',
  /** text highlight, animator and selector color */
  highlight: '#FBC751',
  /** edge glow, and its second color */
  glow: '#7CF7FF',
  glow2: '#B06CFF',
  /** a new vector fill */
  fill: '#FF7A45',
  /** the grey box standing for an image/video whose file is gone, in a round preview (roundPreview.ts) */
  missingAsset: '#8a8a8a',
} as const;
