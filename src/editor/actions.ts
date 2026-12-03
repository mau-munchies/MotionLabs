import { dialog } from './ui/Dialog';
import { toast } from './ui/Toast';
import { api } from './api';
import { mtlTextureNames, objMaterialLibs } from '../render/model3d/obj';
import { resolveModelRef } from '../render/modelAssets';
import {
  cloneLayer,
  findLayer,
  newCursorLayer,
  newNullLayer,
  newCameraLayer, newProceduralLayer, newVectorLayer,
  newImageLayer, newModelLayer,
  newProject,
  newShapeLayer,
  newTextLayer,
  sceneIndexAt,
  snapToFrame,
  uid,
} from '../model/project';
import { propKind, setPath } from '../model/props';
import type { Asset, Keyframe, Layer, Project, Scene } from '../model/schema';
import type { KeyframeRef } from '../state/store';
import { resolveComponent } from '../components/runtime';
import { resolveParams } from '../procedural/runtime';
import { closeGap, deleteLayer, nextClip, slipVideo, splitInScene, transition, type ClipTransition } from '../sdk/edit';
import { assetUrl } from '../render/assets';
import { isEditLocked, notifyLocked, useEditor } from '../state/store';
import { confirmOverwriteAgent } from './agentWatch';

const S = () => useEditor.getState();

export async function ensureWorkDir(): Promise<string> {
  const { workDir } = S();
  if (workDir) return workDir;
  const { dir } = await api.newWorkDir();
  useEditor.setState({ workDir: dir });
  return dir;
}

function imageSize(url: string): Promise<[number, number]> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve([img.naturalWidth || 512, img.naturalHeight || 512]);
    img.onerror = () => resolve([512, 512]);
    img.src = url;
  });
}

export function fontFamilyFromName(name: string): string {
  return name.replace(/\.[^.]+$/, '').replace(/[^\w\- ]+/g, ' ').trim() || 'Fonte';
}

/**
 * Copies one file into the project's assets folder WITHOUT touching the project: the asset already in the project with the
 * same content (`existing`), or a new one (id, font family, image size filled in) for the caller to add in its own commit.
 */
export async function uploadAssetFile(file: File): Promise<{ asset: Asset; existing: boolean }> {
  const dir = await ensureWorkDir();
  const stored = await api.uploadAsset(dir, file);
  const existing = S().project.assets.find((a) => a.hash === stored.hash);
  if (existing) return { asset: existing, existing: true };
  const asset: Asset = { id: uid('as'), ...stored };
  if (asset.type === 'font') asset.fontFamily = fontFamilyFromName(file.name);
  // videos come back from the server with size, fps, duration and hasAudio (ffprobe)
  else if (asset.type !== 'audio' && asset.type !== 'video' && asset.type !== 'lut' && asset.type !== 'model' && asset.type !== 'material') [asset.width, asset.height] = await imageSize(assetUrl(dir, asset));
  return { asset, existing: false };
}

/** Copies files into the project's assets folder. Images also get a layer in the current scene. */
export async function importFiles(files: File[], opts: { addLayers?: boolean } = {}) {
  // the agent is writing: nothing is uploaded (it could not enter the project anyway)
  if (isEditLocked(S())) {
    notifyLocked();
    return [];
  }
  const addLayers = opts.addLayers ?? true;
  // Lottie animations become layers (not assets)
  const lotties = files.filter((f) => /\.(json|lottie)$/i.test(f.name));
  for (const f of lotties) await importLottieFile(f);
  files = files.filter((f) => !lotties.includes(f));
  if (!files.length) return [];
  const added: Asset[] = [];
  const uploaded: [File, Asset][] = [];
  for (const file of files) {
    try {
      const { asset, existing } = await uploadAssetFile(file);
      // the lock came on during the upload: the asset stays out (commit refused, notice shown)
      if (!existing && !S().commit((p) => { p.assets.push(asset); }, asset.type === 'lut' ? `import-lut:${asset.id}` : undefined)) continue;
      added.push(asset);
      uploaded.push([file, asset]);
    } catch (e) {
      S().setStatus(`Falha ao importar ${file.name}: ${(e as Error).message}`);
    }
  }
  await linkModelRefs(uploaded);
  if (addLayers) {
    const models = added.filter((a) => a.type === 'model');
    // images dropped with a model are its textures, not layers
    const images = models.length ? [] : added.filter((a) => a.type !== 'font' && a.type !== 'audio' && a.type !== 'video' && a.type !== 'lut' && a.type !== 'material');
    // a dropped .cube grades the whole video when there is no LUT yet (change it in Configurações → Cor do vídeo)
    const lut = added.find((a) => a.type === 'lut');
    const current = S().project.assets.find((a) => a.id === S().project.settings.grade?.lut);
    if (lut && !current) {
      S().commit((p) => {
        p.settings.grade = { exposure: 0, contrast: 1, saturation: 1, temperature: 0, lutAmount: 1, ...p.settings.grade, lut: lut.id };
      }, `import-lut:${lut.id}`);
      S().setStatus(`LUT "${lut.originalName}" aplicado ao vídeo inteiro (ajuste em Configurações → Cor do vídeo)`);
    } else if (lut && current && current.id !== lut.id) {
      // QA P3-62: say why the picture did not change
      S().setStatus(`LUT "${lut.originalName}" importado — o vídeo segue com "${current.originalName}" (troque em Configurações → Cor do vídeo)`);
    }
    for (const a of images) addImageLayer(a);
    for (const a of models) addModelLayer(a);
    for (const a of added.filter((x) => x.type === 'video')) addVideoLayer(a);
    for (const a of added.filter((x) => x.type === 'audio')) await addAudioTrack(a);
  }
  return added;
}

export function addImageLayer(asset: Asset) {
  const { time } = S();
  let newId = '';
  if (!S().commit((p) => {
    const scene = p.scenes[sceneIndexAt(p, time)];
    const layer = newImageLayer(p, scene, asset.id, asset.originalName.replace(/\.[^.]+$/, ''), asset.width ?? 512, asset.height ?? 512);
    newId = layer.id;
    scene.layers.push(layer);
  })) return; // refused by the agent lock: there is no new layer to select
  S().selectLayers([newId]);
}

/**
 * The files an .obj (mtllib) or .mtl (map_Kd) names, recorded in the asset's `refs` — the same links importAssets
 * writes — resolved by original file name among the project's assets (upload the .obj, .mtl and images together).
 */
async function linkModelRefs(uploaded: [File, Asset][]) {
  const links: [string, Record<string, string>][] = [];
  for (const [file, asset] of uploaded) {
    if ((asset.type !== 'model' && asset.type !== 'material') || /\.glb$/i.test(file.name)) continue;
    const text = await file.text();
    const names = asset.type === 'material' ? mtlTextureNames(text) : objMaterialLibs(text);
    const refs: Record<string, string> = {};
    for (const name of names) {
      const a = resolveModelRef(S().project, [asset], name, asset.type === 'material' ? ['image'] : ['material']);
      if (a) refs[name] = a.id;
    }
    if (Object.keys(refs).length) links.push([asset.id, refs]);
  }
  if (!links.length) return;
  S().commit((p) => {
    for (const [id, refs] of links) {
      const a = p.assets.find((x) => x.id === id);
      if (a) a.refs = { ...a.refs, ...refs };
    }
  });
}

/** A 3D model asset (.glb / .obj) as a layer in the current scene. */
export function addModelLayer(asset: Asset) {
  const { time } = S();
  let newId = '';
  if (!S().commit((p) => {
    const scene = p.scenes[sceneIndexAt(p, time)];
    const layer = newModelLayer(p, scene, asset.id, asset.originalName.replace(/\.[^.]+$/, ''));
    newId = layer.id;
    scene.layers.push(layer);
  })) return; // refused by the agent lock: there is no new layer to select
  S().selectLayers([newId]);
}

/** A video asset as a layer in the current scene: fitted like an image, lasting until the clip (or the scene) ends. */
export function addVideoLayer(asset: Asset) {
  const { time } = S();
  let newId = '';
  if (!S().commit((p) => {
    const scene = p.scenes[sceneIndexAt(p, time)];
    const img = newImageLayer(p, scene, asset.id, asset.originalName.replace(/\.[^.]+$/, ''), asset.width ?? 1920, asset.height ?? 1080);
    if (img.type !== 'image') return;
    const layer: Layer = {
      ...img,
      duration: Math.min(scene.duration, asset.duration ?? scene.duration),
      type: 'video',
      props: { ...img.props, trimIn: 0, playbackRate: 1, loop: false, volume: 1, muted: false, time: 0 },
    };
    newId = layer.id;
    scene.layers.push(layer);
  })) return; // refused by the agent lock: there is no new layer to select
  S().selectLayers([newId]);
}

export function addLayer(kind: 'text' | 'rect' | 'ellipse' | 'cursor' | 'null' | 'vector' | 'procedural' | 'component' | 'camera') {
  const { time } = S();
  let newId = '';
  if (!S().commit((p) => {
    const scene = p.scenes[sceneIndexAt(p, time)];
    const layer: Layer =
      kind === 'text' ? newTextLayer(p, scene)
      : kind === 'cursor' ? newCursorLayer(p, scene)
      : kind === 'null' ? newNullLayer(p, scene)
      : kind === 'vector' ? newVectorLayer(p, scene)
      : kind === 'procedural' ? newProceduralLayer(p, scene)
      : kind === 'component' ? newComponentLayer(p, scene)
      : kind === 'camera' ? newCameraLayer(p, scene)
      : newShapeLayer(p, scene, kind);
    newId = layer.id;
    scene.layers.push(layer);
  })) return; // refused by the agent lock: there is no new layer to select
  S().selectLayers([newId]);
}

/** A component instance at the frame center, with its default params written out (keyframeable). */
function newComponentLayer(project: Project, scene: Scene, ref = 'lower-third'): Layer {
  const mod = resolveComponent(project, ref)!;
  const base = newNullLayer(project, scene);
  return { ...base, name: ref, type: 'component', props: { ref, params: resolveParams(mod.params, {}), width: mod.width, height: mod.height } };
}

export function deleteSelection() {
  const { selectedKeyframe, selectedKeyframes, selectedLayerIds } = S();
  const refs = selectedKeyframes.length ? selectedKeyframes : selectedKeyframe ? [selectedKeyframe] : [];
  if (refs.length) {
    S().commit((p) => {
      for (const ref of refs) {
        const hit = findLayer(p, ref.layerId);
        const list = hit?.layer.keyframes[ref.prop];
        if (!hit || !list) continue;
        const kf = list.find((k) => k.id === ref.id);
        hit.layer.keyframes[ref.prop] = list.filter((k) => k.id !== ref.id);
        // keep the value the property had when it was the last keyframe
        if (hit.layer.keyframes[ref.prop].length === 0 && kf) {
          const kind = propKind(hit.layer, ref.prop);
          if (kind) setPath(hit.layer, ref.prop, kind === 'number' ? Number(kf.value) : String(kf.value));
        }
      }
    });
    S().selectKeyframe(null);
    return;
  }
  if (selectedLayerIds.length === 0) return;
  S().commit((p) => {
    for (const sc of p.scenes) sc.layers = sc.layers.filter((l) => !selectedLayerIds.includes(l.id) || l.locked);
  });
}

// ---------- keyframe clipboard (After Effects style) ----------
interface KfClip {
  layerId: string;
  prop: string;
  /** seconds after the earliest copied keyframe */
  dt: number;
  value: number | string;
  easing: Keyframe['easing'];
}
let kfClipboard: KfClip[] = [];

/** Copies the selected keyframes (times kept relative to the earliest one). */
export function copyKeyframes(): number {
  const { selectedKeyframes, project } = S();
  const items: (KfClip & { abs: number })[] = [];
  for (const ref of selectedKeyframes) {
    const hit = findLayer(project, ref.layerId);
    const k = hit?.layer.keyframes[ref.prop]?.find((x) => x.id === ref.id);
    if (hit && k) items.push({ layerId: ref.layerId, prop: ref.prop, dt: 0, abs: hit.layer.start + k.time, value: k.value, easing: k.easing });
  }
  if (!items.length) return 0;
  const t0 = Math.min(...items.map((i) => i.abs));
  kfClipboard = items.map(({ abs, ...i }) => ({ ...i, dt: abs - t0 }));
  S().setStatus(`${items.length} keyframe(s) copiado(s)`);
  return items.length;
}

/**
 * Pastes at the playhead: into the single selected layer (same properties) or, with none selected, back into the
 * layers they came from. Properties the target does not have are skipped. Replaces keyframes at the same frame.
 */
export function pasteKeyframes(): number {
  if (!kfClipboard.length) return 0;
  const { selectedLayerIds, time, project } = S();
  const fps = project.settings.fps;
  const target = selectedLayerIds.length === 1 ? selectedLayerIds[0] : null;
  const pasted: KeyframeRef[] = [];
  S().commit((p) => {
    for (const c of kfClipboard) {
      const hit = findLayer(p, target ?? c.layerId);
      if (!hit || !propKind(hit.layer, c.prop)) continue;
      const local = Math.max(0, snapToFrame(time - hit.scene.start - hit.layer.start + c.dt, fps));
      const list = (hit.layer.keyframes[c.prop] ?? []).filter((k) => Math.abs(k.time - local) > 0.5 / fps);
      const id = uid('kf');
      list.push({ id, time: local, value: c.value, easing: JSON.parse(JSON.stringify(c.easing)) });
      list.sort((a, b) => a.time - b.time);
      hit.layer.keyframes[c.prop] = list;
      pasted.push({ layerId: hit.layer.id, prop: c.prop, id });
    }
  });
  if (pasted.length) {
    S().selectKeyframe(pasted[0]);
    for (const r of pasted.slice(1)) S().toggleKeyframeSelection(r);
  }
  S().setStatus(pasted.length ? `${pasted.length} keyframe(s) colado(s)` : 'nada para colar nesta camada');
  return pasted.length;
}

export function duplicateSelection() {
  const { selectedLayerIds } = S();
  if (!selectedLayerIds.length) return;
  const newIds: string[] = [];
  if (!S().commit((p) => {
    for (const id of selectedLayerIds) {
      const hit = findLayer(p, id);
      if (!hit) continue;
      const copy = cloneLayer(hit.layer);
      copy.x += 30;
      copy.y += 30;
      hit.scene.layers.splice(hit.index + 1, 0, copy);
      newIds.push(copy.id);
    }
  })) return;
  S().selectLayers(newIds);
}

// ---------- Project files ----------
/** Shared by New/Open: only continue after a successful save, an explicit discard, or a clean project. */
export async function confirmDiscardChanges(): Promise<boolean> {
  if (!S().dirty) return true;
  const answer = await dialog.choose({ title: 'Descartar as alterações?', message: 'Este projeto tem alterações não salvas.', destructive: true }, [
    { value: 'save', label: 'Salvar e continuar' }, { value: 'discard', label: 'Descartar', danger: true },
  ]);
  if (answer === 'save') return saveProject();
  return answer === 'discard';
}

export async function newProjectAction() {
  if (!(await confirmDiscardChanges())) return;
  S().loadProject(newProject(), null, null);
}

/** "Novo projeto" dialog: a built project (blank or from a catalog scene) — unsaved, Save asks for the name. */
export function startNewProject(project: Project, notes: string[] = []) {
  S().loadProject(project, null, null);
  S().setStatus(notes.length ? notes.join(' · ') : `Novo projeto: ${project.name}`);
}

/**
 * Opens a ready-made project as an unsaved copy: its folder serves the assets, Save asks for a new name and copies
 * them (the template itself is never overwritten).
 */
export async function openTemplate(dir: string, name?: string) {
  const res = await api.open(dir);
  const project = name?.trim() ? { ...res.project, name: name.trim() } : res.project;
  // work on a copy (staging dir with the template's assets): imports before "Salvar como" never touch the template
  const { dir: work } = await api.newWorkDir(res.dir);
  S().loadProject(project, work, null);
  S().setStatus(`Novo a partir de: ${res.project.name}`);
}

export async function saveProject(forceAs = false): Promise<boolean> {
  // "save as" renames the project: leave any open composition first so the name lands on the real project
  if ((forceAs || !S().savedDir) && S().compStack.length) S().exitComp(true);
  const { savedDir, workDir } = S();
  const project = S().rootProject();
  try {
    if (savedDir && !forceAs) {
      // o agente está gravando agora: salvar por cima apaga o que ele está escrevendo
      if (isEditLocked(S()) && !(await dialog.confirm({
        title: 'O agente está gravando agora',
        message: 'Salvar agora sobrescreve o que o agente está gravando neste projeto. Espere ele terminar, ou salve assim mesmo.',
        confirmLabel: 'Salvar assim mesmo',
        destructive: true,
      }))) return false;
      // o agente gravou por fora e o humano escolheu ignorar o aviso: gravar agora sobrescreve a versão do agente
      if (!(await confirmOverwriteAgent())) return false;
      await api.save(savedDir, project);
      S().markSaved(savedDir, savedDir);
    } else {
      const name = await dialog.prompt({ title: 'Nome do projeto', initialValue: project.name === 'Sem título' ? '' : project.name, confirmLabel: 'Salvar', validate: value => value ? undefined : 'Digite o nome do projeto.' });
      if (!name) return false;
      const named: Project = { ...project, name };
      let res: { dir: string };
      try {
        res = await api.saveAs(name, workDir, named);
      } catch (e) {
        if (!String((e as Error).message).includes('Já existe')) throw e;
        if (!(await dialog.confirm({ title: 'Já existe um projeto com esse nome', message: (e as Error).message, confirmLabel: 'Sobrescrever', destructive: true }))) return false;
        res = await api.saveAs(name, workDir, named, true);
      }
      S().commit((p) => {
        p.name = name;
      });
      S().markSaved(res.dir, res.dir);
    }
    S().setStatus(`Salvo em ${S().savedDir}`);
    return true;
  } catch (e) {
    S().setStatus(`Erro ao salvar: ${(e as Error).message}`);
    toast(`Erro ao salvar: ${(e as Error).message}`, 'error', { label: 'Tentar de novo', run: () => { void saveProject(forceAs); } });
    return false;
  }
}

export async function openProjectDir(dir: string) {
  const res = await api.open(dir);
  S().loadProject(res.project, res.dir, res.dir);
  S().setStatus(`Aberto: ${res.dir}`);
}

/** Replaces the file behind an asset, keeping its id so layers stay linked. */
export async function relinkAsset(assetId: string, file: File) {
  const dir = await ensureWorkDir();
  const stored = await api.uploadAsset(dir, file);
  const asset = S().project.assets.find((a) => a.id === assetId);
  if (!asset) return;
  let size: [number, number] | null = null;
  if (stored.type !== 'font' && stored.type !== 'audio') size = await imageSize(assetUrl(dir, { ...asset, ...stored }));
  S().commit((p) => {
    const a = p.assets.find((x) => x.id === assetId);
    if (!a) return;
    Object.assign(a, stored);
    if (size) [a.width, a.height] = size;
  });
}

export function pickFiles(accept: string, multiple = true): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.multiple = multiple;
    input.onchange = () => resolve(input.files ? [...input.files] : []);
    input.click();
  });
}

export const ASSET_ACCEPT = '.png,.jpg,.jpeg,.webp,.svg,.ttf,.otf,.woff2,.woff,.mp3,.wav,.m4a,.aac,.ogg,.flac,.mp4,.mov,.m4v,.webm,.json,.lottie,.cube,.glb,.obj,.mtl';

/** URL of the analysis JSON the server writes next to an audio asset (beat grid + loudness envelope). */
export const analysisUrl = (dir: string, asset: Asset) => assetUrl(dir, { ...asset, relativePath: `${asset.relativePath}.analysis.json` });

/**
 * A Lottie (.json) or dotLottie (.lottie) dropped in the editor: its layers go on top of the current scene (fitted to
 * the frame, starting at 0 s of the scene), its precomps into project.comps; what did not import goes to the status.
 */
export async function importLottieFile(file: File) {
  const { width, height } = S().project.settings;
  try {
    const r = await api.importLottie(file, width, height);
    const { time } = S();
    let sceneDuration = 0;
    if (!S().commit((p) => {
      const scene = p.scenes[sceneIndexAt(p, time)];
      sceneDuration = scene.duration;
      p.comps.push(...r.comps);
      scene.layers.push(...r.scene.layers);
    })) return;
    S().selectLayers(r.scene.layers.map((l) => l.id));
    const notes = [
      `Lottie "${r.name}": ${r.scene.layers.length} camadas${r.comps.length ? ` · ${r.comps.length} composições` : ''}`,
      ...(r.scene.duration > sceneDuration + 1e-3 ? [`dura ${r.scene.duration.toFixed(1)}s e a cena ${sceneDuration.toFixed(1)}s — o resto fica cortado`] : []),
      ...(r.warnings.length ? [`${r.warnings.length} aviso(s): ${r.warnings.slice(0, 2).join(' · ')}${r.warnings.length > 2 ? ' …' : ''}`] : []),
    ];
    if (r.warnings.length) console.warn(`Lottie "${r.name}" — o que não importou:\n- ${r.warnings.join('\n- ')}`);
    S().setStatus(notes.join(' · '));
  } catch (e) {
    S().setStatus(`Falha ao importar ${file.name}: ${(e as Error).message}`);
  }
}

/** Adds an audio asset to the soundtrack; the first track also sets the beat grid from its analysis. */
export async function addAudioTrack(asset: Asset) {
  const dir = S().workDir;
  let beat: { bpm: number; offset: number; beatsPerBar: number } | null = null;
  if (dir) {
    try {
      const r = await fetch(analysisUrl(dir, asset));
      if (r.ok) {
        const a = (await r.json()) as { bpm: number; offset: number; beatsPerBar: number; confidence: number; hasBeat?: boolean };
        // analyses written before `hasBeat` existed: same threshold as MIN_BEAT_CONFIDENCE
        if (a.bpm > 0 && (a.hasBeat ?? a.confidence >= 0.3)) beat = { bpm: a.bpm, offset: a.offset, beatsPerBar: a.beatsPerBar || 4 };
      }
    } catch {
      /* no analysis: the track still plays */
    }
  }
  S().commit((p) => {
    (p.audio ??= []).push({ id: uid('au'), assetId: asset.id, start: 0, offset: 0, volume: 1, fadeIn: 0, fadeOut: 0 });
    if (beat && !p.settings.beat) p.settings.beat = beat;
  });
  S().setStatus(beat ? `Trilha adicionada · ${beat.bpm} BPM` : 'Trilha adicionada');
}

// ---------- Timeline editing (NLE) — the same operations as the SDK/MCP (src/sdk/edit.ts) ----------
function editError(e: unknown) {
  S().setStatus((e as Error).message);
}

/**
 * Splits the given layers at film time `time` in ONE undo step; layers whose cut falls outside (start, start + duration)
 * are skipped. Returns the ids of the second halves and the notes of the cuts, or null when the agent lock refused the
 * edit (its notice already showed: callers say nothing else). Throws what the edit throws.
 */
export function splitAt(time: number, ids: string[]): { second: string[]; notes: string[] } | null {
  const second: string[] = [];
  const notes: string[] = [];
  const ok = S().commit((p) => {
    for (const id of ids) {
      const hit = findLayer(p, id);
      if (!hit) continue;
      const t = time - hit.scene.start;
      if (t <= hit.layer.start || t >= hit.layer.start + hit.layer.duration) continue;
      const r = splitInScene(hit.scene, id, t, { id: uid('ly'), keyId: () => uid('kf') });
      second.push(r.second.id);
      notes.push(...r.notes);
    }
  });
  if (!ok && second.length) return null; // there was something to cut: only the lock stops a real edit
  return { second, notes };
}

/** Splits the selected layers at the playhead (Ctrl+Shift+D). */
export function splitAtPlayhead() {
  const { selectedLayerIds, time } = S();
  if (!selectedLayerIds.length) return S().setStatus('Selecione a camada a dividir');
  let r: { second: string[]; notes: string[] } | null;
  try {
    r = splitAt(time, selectedLayerIds);
  } catch (e) {
    return editError(e);
  }
  if (!r) return; // agent lock: its notice is the message
  if (!r.second.length) return S().setStatus('O cursor não está dentro da camada selecionada');
  S().selectLayers(r.second);
  S().setStatus(`Dividida no cursor${r.notes.length ? ` — ${[...new Set(r.notes)].join('; ')}` : ''}`);
}

/** Deletes the selected layers pulling what comes after them (ripple). */
export function rippleDeleteSelection() {
  const { selectedLayerIds } = S();
  if (!selectedLayerIds.length) return;
  try {
    S().commit((p) => {
      for (const id of selectedLayerIds) {
        const hit = findLayer(p, id);
        if (hit) deleteLayer(hit.scene, id, { ripple: true });
      }
    });
  } catch (e) {
    return editError(e);
  }
  S().selectLayers([]);
}

/** Closes the empty stretch of the current scene under the playhead. */
export function closeGapAtPlayhead() {
  const { time } = S();
  let gap: [number, number] | null = null;
  try {
    S().commit((p) => {
      const scene = p.scenes[sceneIndexAt(p, time)];
      gap = closeGap(scene, time - scene.start).gap;
    });
  } catch (e) {
    return editError(e);
  }
  if (gap) S().setStatus(`Vão de ${(gap[1] - gap[0]).toFixed(2)} s fechado`);
}

/** Transition from the selected clip into the next one in its scene. */
export function transitionToNext(kind: ClipTransition, duration?: number) {
  const [id] = S().selectedLayerIds;
  if (!id) return S().setStatus('Selecione o clipe que sai');
  try {
    S().commit((p) => {
      const hit = findLayer(p, id);
      if (!hit) return;
      const b = nextClip(hit.scene, hit.layer);
      transition(hit.scene, id, b.id, { kind, duration, width: p.settings.width, height: p.settings.height, dipId: uid('ly') });
    });
  } catch (e) {
    return editError(e);
  }
  S().setStatus(kind === 'cut' ? 'Corte seco com o próximo clipe' : `Transição (${kind}) com o próximo clipe`);
}

/**
 * Slip a video layer by `delta` source seconds (the bar stays in place). While dragging, pass the layer as it was
 * when the drag started and the total delta: consecutive calls merge into one undo step.
 */
export function slipLayer(id: string, delta: number, base?: Layer) {
  const { project } = S();
  const hit = findLayer(project, id);
  if (!hit || hit.layer.type !== 'video') return;
  const asset = project.assets.find((a) => a.id === (hit.layer as Extract<Layer, { type: 'video' }>).props.assetId);
  if (base && base.type !== 'video') return;
  S().commit((p) => {
    const h = findLayer(p, id);
    if (h) h.scene.layers[h.index] = slipVideo(base ?? hit.layer, delta, asset?.duration);
  }, `${id}:slip`);
}
