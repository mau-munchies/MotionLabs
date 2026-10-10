/**
 * The built-in icon drawings (pure, no SDK, safe in the render page): the 24 px grid paths of every icon, an <svg>
 * string for markup, and `{{icon:name}}` expansion for html layers. The SDK's `icon.*` (src/sdk/icons.ts) builds vector
 * layers from the same paths.
 */

/** one part of an icon: stroked by default; `solid` = filled in the solid style; `fill` = always filled (dots, levels) */
export interface IconPart {
  d: string;
  solid?: boolean;
  fill?: boolean;
}

const circle = (cx: number, cy: number, r: number) => `M${cx + r} ${cy} A${r} ${r} 0 1 1 ${cx - r} ${cy} A${r} ${r} 0 1 1 ${cx + r} ${cy} Z`;
const rrect = (x: number, y: number, w: number, h: number, r: number) =>
  `M${x + r} ${y} H${x + w - r} A${r} ${r} 0 0 1 ${x + w} ${y + r} V${y + h - r} A${r} ${r} 0 0 1 ${x + w - r} ${y + h} H${x + r} A${r} ${r} 0 0 1 ${x} ${y + h - r} V${y + r} A${r} ${r} 0 0 1 ${x + r} ${y} Z`;
/** five-pointed star around (12, 12.4), outer radius 10, inner 4.3 */
const star = () => {
  const pts: string[] = [];
  for (let k = 0; k < 10; k++) {
    const r = k % 2 ? 4.3 : 10;
    const a = -Math.PI / 2 + (k * Math.PI) / 5;
    pts.push(`${(12 + r * Math.cos(a)).toFixed(3)} ${(12.4 + r * Math.sin(a)).toFixed(3)}`);
  }
  return `M${pts.join(' L')} Z`;
};
/** arc of radius r around (12, 20) from −45° to 45° of the vertical (the wifi waves) */
const wave = (r: number) => {
  const dx = (r * Math.SQRT1_2).toFixed(3);
  const y = (20 - r * Math.SQRT1_2).toFixed(3);
  return `M${12 - Number(dx)} ${y} A${r} ${r} 0 0 1 ${12 + Number(dx)} ${y}`;
};

const ICONS = {
  bolt: [{ d: 'M13 2 L4.5 13.5 H11 L10 22 L19.5 10 H13 Z', solid: true }],
  check: [{ d: 'M4.5 12.5 L9.5 17.5 L19.5 6.5' }],
  x: [{ d: 'M6 6 L18 18 M18 6 L6 18' }],
  plus: [{ d: 'M12 5 V19 M5 12 H19' }],
  minus: [{ d: 'M5 12 H19' }],
  star: [{ d: star(), solid: true }],
  heart: [{ d: 'M12 20 C6.2 15.6 3 12.5 3 8.9 C3 6.2 5.1 4.2 7.7 4.2 C9.4 4.2 11 5.1 12 6.5 C13 5.1 14.6 4.2 16.3 4.2 C18.9 4.2 21 6.2 21 8.9 C21 12.5 17.8 15.6 12 20 Z', solid: true }],
  'arrow-right': [{ d: 'M4 12 H19.5 M13.5 6 L19.5 12 L13.5 18' }],
  'arrow-left': [{ d: 'M20 12 H4.5 M10.5 6 L4.5 12 L10.5 18' }],
  'arrow-up': [{ d: 'M12 20 V4.5 M6 10.5 L12 4.5 L18 10.5' }],
  'arrow-down': [{ d: 'M12 4 V19.5 M6 13.5 L12 19.5 L18 13.5' }],
  'chevron-right': [{ d: 'M9 5 L16 12 L9 19' }],
  play: [{ d: 'M8 4.8 L19 12 L8 19.2 Z', solid: true }],
  pause: [{ d: 'M9 5 V19 M15 5 V19' }],
  bell: [
    { d: 'M6 16.5 V11 C6 7.7 8.7 5 12 5 C15.3 5 18 7.7 18 11 V16.5 L19.5 18.5 H4.5 Z', solid: true },
    { d: 'M10 21 C10.5 21.7 11.2 22 12 22 C12.8 22 13.5 21.7 14 21 M12 3 V5' },
  ],
  lock: [{ d: rrect(5, 10.5, 14, 10.5, 2) }, { d: 'M8 10.5 V7.5 C8 5.3 9.8 3.5 12 3.5 C14.2 3.5 16 5.3 16 7.5 V10.5 M12 14.5 V17' }],
  clock: [{ d: circle(12, 12, 9) }, { d: 'M12 7 V12 L15.5 14' }],
  'chart-up': [{ d: 'M4 4 V20 H20' }, { d: 'M7.5 15.5 L11 12 L14 14.5 L19.5 8.5 M15.5 8.5 H19.5 V12.5' }],
  sparkle: [{ d: 'M12 2.5 C12.7 7.6 16.4 11.3 21.5 12 C16.4 12.7 12.7 16.4 12 21.5 C11.3 16.4 7.6 12.7 2.5 12 C7.6 11.3 11.3 7.6 12 2.5 Z', solid: true }],
  wifi: [{ d: `${wave(12)} ${wave(8)} ${wave(4)}` }, { d: circle(12, 20, 1.3), fill: true }],
  battery: [{ d: rrect(2.5, 7.5, 16.5, 9, 2) }, { d: 'M21.5 10.5 V13.5' }, { d: rrect(5, 10, 9, 4, 0.8), fill: true }],
  signal: [{ d: 'M5 19 V16.5 M9 19 V13.5 M13 19 V10.5 M17 19 V7' }],
  search: [{ d: circle(10.5, 10.5, 6.5) }, { d: 'M15.3 15.3 L20 20' }],
  user: [{ d: circle(12, 8, 4), solid: true }, { d: 'M4.5 20.5 C5.5 16.6 8.4 14.2 12 14.2 C15.6 14.2 18.5 16.6 19.5 20.5 Z', solid: true }],
  home: [{ d: 'M3.5 11.5 L12 4 L20.5 11.5 M6 9.5 V20 H18 V9.5' }, { d: 'M10 20 V15 H14 V20' }],
  mail: [{ d: rrect(3, 5.5, 18, 13, 2) }, { d: 'M3.5 7 L12 13 L20.5 7' }],
  calendar: [{ d: rrect(3.5, 5.5, 17, 15, 2) }, { d: 'M3.5 10 H20.5 M8 3.5 V7.5 M16 3.5 V7.5' }],
  cart: [{ d: 'M2.5 4 H5.5 L8 15.5 H18.5 L20.5 7.5 H6.5' }, { d: circle(9.5, 19.5, 1.3), fill: true }, { d: circle(17, 19.5, 1.3), fill: true }],
  download: [{ d: 'M12 4 V15 M7 10.5 L12 15.5 L17 10.5 M5 19.5 H19' }],
} satisfies Record<string, IconPart[]>;

export type IconName = keyof typeof ICONS;
export const ICON_NAMES = Object.keys(ICONS) as IconName[];

/** the parts of icon `name` (throws a readable error for an unknown name) */
export function iconParts(name: string): IconPart[] {
  const parts = (ICONS as Record<string, IconPart[]>)[name];
  if (!parts) throw new Error(`ícone desconhecido: ${name} (use: ${ICON_NAMES.join(', ')})`);
  return parts;
}

export interface IconSvgOptions {
  /** px, or any CSS length ("1em" follows the font size); default 24 */
  size?: number | string;
  /** default currentColor (follows the CSS color) */
  color?: string;
  /** stroke width in grid units (default 2) */
  stroke?: number;
  style?: 'line' | 'solid';
}

/** an <svg> string (viewBox 0 0 24 24) of icon `name` */
export function iconSvg(name: string, o: IconSvgOptions = {}): string {
  const size = o.size ?? 24;
  const color = o.color ?? 'currentColor';
  const sw = o.stroke ?? 2;
  const paths = iconParts(name)
    .map((p) => {
      const filled = p.fill || (o.style === 'solid' && p.solid);
      return p.fill ? `<path d="${p.d}" fill="${color}" stroke="none"/>` : `<path d="${p.d}"${filled ? ` fill="${color}"` : ''}/>`;
    })
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="${size}" height="${size}" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`;
}

/**
 * `{{icon:bolt}}` / `{{icon:bolt:solid}}` in markup → an inline <svg> 1em across in currentColor (it takes the font size
 * and the color of where it sits). An unknown name stays as written, like an unknown var.
 */
export function expandIcons(text: string): string {
  return text.replace(/\{\{\s*icon:([a-z-]+)(?::(solid|line))?\s*\}\}/g, (all, name: string, style?: 'solid' | 'line') =>
    name in ICONS ? iconSvg(name, { size: '1em', style: style ?? 'line' }).replace('<svg ', '<svg style="vertical-align:-0.125em" ') : all,
  );
}
