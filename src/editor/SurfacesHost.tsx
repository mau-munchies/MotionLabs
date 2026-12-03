// Mounts the surfaces that open by window event (not from a button's own state): the Ctrl+K palette and the Brand Kit.
import { useEffect, useState } from 'react';
import { BRAND_KIT_EVENT, BrandKitDialog } from './BrandKitDialog';
import { CommandPalette, PALETTE_EVENT } from './CommandPalette';
import { PanelBoundary } from './ui';

export function SurfacesHost() {
  const [palette, setPalette] = useState(false);
  const [brandKit, setBrandKit] = useState(false);
  useEffect(() => {
    const open = () => setPalette(true);
    window.addEventListener(PALETTE_EVENT, open);
    return () => window.removeEventListener(PALETTE_EVENT, open);
  }, []);
  useEffect(() => {
    const open = () => setBrandKit(true);
    window.addEventListener(BRAND_KIT_EVENT, open);
    return () => window.removeEventListener(BRAND_KIT_EVENT, open);
  }, []);
  return <>
    {palette && <PanelBoundary name="Paleta de comandos"><CommandPalette onClose={() => setPalette(false)} /></PanelBoundary>}
    {brandKit && <PanelBoundary name="Brand Kit"><BrandKitDialog onClose={() => setBrandKit(false)} /></PanelBoundary>}
  </>;
}
