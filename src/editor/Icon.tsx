import type { CSSProperties } from 'react';

const paths = {
  arrow: 'M7 17 17 7M7 7h10v10',
  chevron: 'm9 5 7 7-7 7',
  down: 'm6 9 6 6 6-6',
  plus: 'M12 5v14M5 12h14',
  text: 'M4 6V4h16v2M12 4v16M8 20h8',
  rect: 'M5 4h14a1 1 0 0 1 1 1v14a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V5a1 1 0 0 1 1-1Z',
  circle: 'M20 12a8 8 0 1 1-16 0 8 8 0 0 1 16 0',
  cursor: 'm5 3 14 9-7 1-3 7Z',
  image: 'M4 4h16v16H4ZM4 16l5-5 4 4 3-3 4 4M8 8h.01',
  upload: 'M12 16V3m-5 5 5-5 5 5M4 15v5h16v-5',
  download: 'M12 3v13m-5-5 5 5 5-5M4 16v4h16v-4',
  folder: 'M3 7V4h6l2 3h10v13H3Z',
  save: 'M5 3h12l4 4v14H3V3ZM7 3v6h10V3M7 21v-8h10v8',
  undo: 'M9 5 4 10l5 5M4 10h10a6 6 0 0 1 6 6v2',
  redo: 'm15 5 5 5-5 5M20 10H10a6 6 0 0 0-6 6v2',
  sun: 'M16 12a4 4 0 1 1-8 0 4 4 0 0 1 8 0M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1',
  moon: 'M20.5 13A8.5 8.5 0 0 1 11 3.5 8.5 8.5 0 1 0 20.5 13Z',
  settings: 'M4 7h16M4 17h16M8 4v6M16 14v6',
  play: 'm8 5 11 7-11 7Z',
  pause: 'M8 5v14M16 5v14',
  previous: 'M5 5v14m13-14-10 7 10 7Z',
  next: 'M19 5v14M6 5l10 7-10 7Z',
  loop: 'm17 2 4 4-4 4M3 11V8a2 2 0 0 1 2-2h16M7 22l-4-4 4-4m14-1v3a2 2 0 0 1-2 2H3',
  replay: 'M3 4v6h6M3 10a9 9 0 1 1 2 8',
  layers: 'm12 3 10 5-10 5L2 8ZM2 12l10 5 10-5M2 16l10 5 10-5',
  film: 'M3 4h18v16H3ZM7 4v16M17 4v16M3 8h4m-4 8h4M17 8h4m-4 8h4',
  diamond: 'm12 3 9 9-9 9-9-9Z',
  eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  lock: 'M6 10h12v11H6ZM8 10V6a4 4 0 0 1 8 0v4',
  unlock: 'M6 10h12v11H6ZM8 10V6a4 4 0 0 1 8 0',
  copy: 'M8 8h13v13H8ZM16 8V3H3v13h5',
  trash: 'M3 6h18M9 6V3h6v3M6 6l1 15h10l1-15M10 10v7M14 10v7',
  up: 'M12 20V4m-6 6 6-6 6 6',
  moveDown: 'M12 4v16m-6-6 6 6 6-6',
  edit: 'm4 16-1 5 5-1L21 7l-4-4ZM14 6l4 4',
  close: 'm6 6 12 12M6 18 18 6',
  help: 'M9 8a3 3 0 1 1 5 2c-2 1-2 2-2 3M12 17h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0',
  check: 'm5 12 4 4L19 6',
  camera: 'M3 7h4l2-3h6l2 3h4v12H3ZM12 17a4 4 0 1 0 0-8 4 4 0 0 0 0 8',
  cube: 'm12 2 9 5v10l-9 5-9-5V7Zm0 10 9-5M12 12 3 7m9 5v10',
  sparkle: 'M12 3v4m0 10v4M3 12h4m10 0h4M6 6l2.5 2.5m7 7L18 18M6 18l2.5-2.5m7-7L18 6',
} as const;

export type IconName = keyof typeof paths;
export function Icon({ name, size = 18, style }: { name: IconName; size?: number; style?: CSSProperties }) {
  return <svg className="ui-icon" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" style={style}><path d={paths[name]} /></svg>;
}
export function BrandMark() {
  return <svg width="28" height="28" viewBox="0 0 32 32" fill="none" aria-hidden="true"><rect width="32" height="32" rx="9" fill="currentColor" /><path d="M7 21V11l6 7 6-7v10m0-10 6 7v-7" stroke="var(--panel)" strokeWidth="2.5" strokeLinejoin="round" /></svg>;
}

