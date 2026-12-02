// Fontes que o Inspector e a faixa flutuante oferecem: as do motor (renderizam igual no editor e no export), as do
// sistema e as importadas no projeto.
import type { Project } from '../model/schema';
import { BUNDLED_FONTS } from '../render/bundledFonts';

export const SYSTEM_FONTS = ['Inter', 'Arial', 'Helvetica', 'Segoe UI', 'Verdana', 'Georgia', 'Times New Roman', 'Courier New', 'Impact'];

export function fontFamilies(project: Project): string[] {
  const imported = project.assets.filter((a) => a.type === 'font' && a.fontFamily).map((a) => a.fontFamily!);
  return [...new Set([...BUNDLED_FONTS.map((b) => b.family), ...SYSTEM_FONTS, ...imported])];
}
