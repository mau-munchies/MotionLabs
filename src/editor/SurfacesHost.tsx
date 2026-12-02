// Mounts the surfaces that open by window event (not from a button's own state): the Ctrl+K palette now, the Brand Kit later in v1.5.
import { useEffect, useState } from 'react';
import { CommandPalette, PALETTE_EVENT } from './CommandPalette';
import { PanelBoundary } from './ui';

export function SurfacesHost() {
  const [palette, setPalette] = useState(false);
  useEffect(() => {
    const open = () => setPalette(true);
    window.addEventListener(PALETTE_EVENT, open);
    return () => window.removeEventListener(PALETTE_EVENT, open);
  }, []);
  return <>{palette && <PanelBoundary name="Paleta de comandos"><CommandPalette onClose={() => setPalette(false)} /></PanelBoundary>}</>;
}
