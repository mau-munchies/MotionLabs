import { useEffect, useState } from 'react';
import { assets, assetUrl, videoFrameUrl } from '../render/assets';
import { useEditor } from '../state/store';
import { addAudioTrack, addImageLayer, addVideoLayer, ASSET_ACCEPT, importFiles, pickFiles, relinkAsset } from './actions';
import { Section } from './ui';
import { Icon } from './Icon';

export function AssetsPanel() {
  const list = useEditor((s) => s.project.assets);
  const workDir = useEditor((s) => s.workDir);
  const [, force] = useState(0);
  useEffect(() => assets.subscribe(() => force((n) => n + 1)) as () => void, []);

  return (
    <Section
      title="Arquivos"
      right={
        <button className="small" title="Importar imagens, fontes, áudio ou vídeo" onClick={async () => importFiles(await pickFiles(ASSET_ACCEPT), { addLayers: false })}>
          + Importar
        </button>
      }
    >
      {list.length === 0 && <div className="asset-drop-hint"><Icon name="upload" size={19} /><span>Imagens, fontes, trilhas e vídeos, sempre à mão.<small>PNG, JPG, SVG, WebP, TTF, OTF, WOFF2, MP3, WAV, M4A, MP4, MOV, WebM</small></span></div>}
      <ul className="list assets">
        {list.map((a) => {
          const missing = assets.isMissing(a.id);
          return (
            <li key={a.id} title={a.originalName}>
              {a.type === 'font' ? (
                <span className="thumb font" style={{ fontFamily: `"${a.fontFamily}"` }}>Aa</span>
              ) : a.type === 'audio' ? (
                <span className="thumb font" data-testid="audio-thumb"><Icon name="music" size={18} /></span>
              ) : a.type === 'video' && workDir ? (
                <img className="thumb" src={videoFrameUrl(workDir, a, 0)} alt="" data-testid="video-thumb" />
              ) : missing || !workDir ? (
                <span className="thumb missing">?</span>
              ) : (
                <img className="thumb" src={assetUrl(workDir, a)} alt="" />
              )}
              <span className="grow ellipsis">
                {a.type === 'font' ? a.fontFamily : a.originalName}
                {(a.type === 'audio' || a.type === 'video') && a.duration ? <small> · {a.duration.toFixed(1)} s</small> : null}
                {missing && <span className="badge-missing"> ausente</span>}
              </span>
              {missing ? (
                <button
                  className="small"
                  title="Escolher o arquivo que substitui este asset; as camadas continuam ligadas a ele"
                  onClick={async () => {
                    const [f] = await pickFiles(ASSET_ACCEPT, false);
                    if (f) await relinkAsset(a.id, f);
                  }}
                >
                  Relink
                </button>
              ) : a.type === 'audio' ? (
                <button className="small" title="Usar como trilha sonora (toca no editor e vai para o MP4)" onClick={() => addAudioTrack(a)}>
                  + Trilha
                </button>
              ) : (
                a.type !== 'font' && (
                  <button className="small" title="Adicionar como camada na cena atual" onClick={() => (a.type === 'video' ? addVideoLayer(a) : addImageLayer(a))}>
                    + Cena
                  </button>
                )
              )}
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
