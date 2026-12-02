// Examples of the Node API for docs/SDK.md (section "Node"). Type-checked by tsc; not executed by the tests — they
// create files and start the render engine. Keep each one short and runnable as written in a script.
import {
  analyzeAsset, applyRecipe, createProject, encodeWav, exportLottie, getRecipe, importAssets, importGlb, importSvgString, layer, mesh, lottieToLayers,
  lottieToScene, project, projectToLottie, readAnalysis, readProject, renderStills, renderVideo, resolveProjectDir, scene,
  searchCatalog, stopEngine, svgToVectorItems, synthBeat, validateProject, vectorLayerFromSvg, writeProject, writeStills,
  renderStatus, renderFingerprint, reframeDir, reframeProject, createBrand, applyBrand, listBrands, readBrand, updateBrand, musicAsset, sfxAsset, beatCuts, sfxForTransitions,
  checkVideo, formatVideoCheck, measureLayer, formatMeasure, checkMotionSpec, parseMotionSpec, lintWithMemory, lintScope, formatLintDelta, lintProject, finalizeIssues,
} from '../src/node';

const dir = 'videos/lancamento.motion';

export const NODE_EXAMPLES: Record<string, () => unknown> = {
  // the exported MP4, every frame, ffmpeg only: read the verdict (ok | note | fix) before delivering
  'checkVideo': async () => {
    const r = await checkVideo(`${dir}/exports/lancamento.mp4`, { dir }); // dir: knows the cuts and whether the MP4 is stale
    return r.tier === 'fix' ? r.events.filter((e) => e.tier === 'fix').map((e) => `${e.at}s ${e.check}: ${e.fix}`) : formatVideoCheck(r);
  },
  // where is the layer at 1.5 s of the FILM, and how big does it look on screen?
  'measureLayer': () => {
    const m = measureLayer(readProject(dir), { layer: 'Título', at: 1.5 });
    return { line: formatMeasure(m), inFrame: m.inside, screenFont: m.font?.screenSize };
  },
  // what the director asked for (motion-spec.json), item by item: pass | fail | unverified
  'checkMotionSpec': () => {
    const parsed = parseMotionSpec({ checks: [{ id: 'logo-cedo', appearsBy: { layer: 'Logo', t: 1.5 } }, { keepsMoving: { start: 0, end: 10, maxStill: 1 } }] });
    return 'spec' in parsed ? checkMotionSpec(readProject(dir), parsed.spec).map((r) => `${r.id}: ${r.state} — ${r.detail}`) : parsed.error;
  },
  // what is new, unchanged or RESOLVED since the last lint of this folder (saved in .motionlabs/lint-last.json)
  'lintWithMemory': () => {
    const p = readProject(dir);
    const lint = (x: typeof p) => finalizeIssues(lintProject(x, { dir }), {});
    const issues = lint(p);
    return formatLintDelta(lintWithMemory(dir, p, issues, lintScope({}), lint));
  },
  // a client's brand, once: copied into <projects>/_brands/minha-marca/ (paths relative to `from`)
  'createBrand': () => createBrand({ id: 'minha-marca', name: 'Minha Marca', base: 'premium-suave', palette: { signature: '#2F4C34', accent: '#FBC751' },
    files: { logo: 'marca/logo.svg' }, tone: 'Leve e simpática.' }, { from: '.' }),
  'applyBrand': () => applyBrand(dir, 'minha-marca', { background: true }).assets.logo, // logo/produto/fontes em assets/ + project.brand
  'listBrands': () => listBrands().map((b) => `${b.id}: ${b.name}`),
  'readBrand': () => readBrand('minha-marca').brand.palette,
  'updateBrand': () => updateBrand('minha-marca', { palette: { accent: '#B7C26A' } }).brand.palette, // mescla por papel
  // the Reels cut → a 16:9 copy next to it (videos/lancamento-16x9.motion, assets copied); the original is untouched
  'reframeDir': () => reframeDir(dir, '16:9').report.scenes.map((s) => `${s.scene}: escala ${s.scale}`),
  'reframeProject': () => {
    const p = readProject(dir);
    const report = reframeProject(p, 1080, 1080); // in memory: fundos cobrem o quadro novo, conteúdo na área segura
    return { project: p, report };
  },
  'createProject': () => createProject(dir, { name: 'Lançamento', aspect: '9:16' }), // pasta com project.json + assets/
  'importAssets': () => {
    const [logo, song] = importAssets(dir, ['marca/logo.png', 'audio/trilha.mp3']); // copia para assets/, devolve os Asset
    return project({ name: 'Lançamento', aspect: '9:16', assets: [logo, song], scenes: [scene('Logo', 3, [layer.image(logo, { x: 540, y: 960, width: 600 })])] });
  },
  'importGlb': () => importGlb(dir, 'joia', mesh.toGlb([mesh.part(mesh.torusKnot(), { color: '#E8B04A', metallic: 1, roughness: 0.3 })])),
  'importSvgString': () => importSvgString(dir, 'circulo', '<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100"><circle cx="50" cy="50" r="40"/></svg>'),
  'readProject': () => readProject(dir).scenes.map((s) => s.name),
  'writeProject': () => writeProject(dir, project({ name: 'Lançamento', aspect: '9:16', scenes: [scene('Abertura', 3, [layer.text('Olá', { x: 540, y: 960 })])] })),
  'validateProject': () => {
    const r = validateProject(JSON.parse('{"version":1}'));
    return r.ok ? r.project : r.issues.map((i) => `${i.path}: ${i.message}`); // os mesmos erros de `motionlabs validate`
  },
  'resolveProjectDir': () => resolveProjectDir('videos/lancamento.motion/project.json'), // aceita a pasta ou o project.json
  'renderStills': async () => (await renderStills(dir, { every: 0.5 })).sheet, // PNG (Buffer) da folha de quadros
  'writeStills': async () => writeStills(dir, 'revisao.png', { times: [0, 1.5, 3] }),
  'renderVideo': async () => {
    const r = await renderVideo(dir, 'saida.mp4', (f, total) => process.stdout.write(`\r${f}/${total}`), { concurrency: 2 });
    for (const w of r.warnings) console.warn(w); // ex.: trilha que ficou de fora do mix
    await stopEngine(); // fecha o navegador do motor (senão o script não termina)
    return r.outPath;
  },
  'renderStatus': () => {
    const { state, meta } = renderStatus(dir, 'exports/lancamento.mp4', { format: 'mp4' });
    return state === 'current' ? `já renderizado: ${meta?.out}` : `renderize (${state})`; // current | stale | gone | failed | rendering | none
  },
  'renderFingerprint': () => renderFingerprint(dir, { format: 'mp4' }), // muda quando o projeto, um asset, as opções ou o motor mudam
  'stopEngine': async () => stopEngine(),
  'vectorLayerFromSvg': () => layer.vector(svgToVectorItems('<svg viewBox="0 0 10 10"><rect width="10" height="10"/></svg>'), { x: 540, y: 960 }),
  'svgToVectorItems': () => vectorLayerFromSvg('marca/icone.svg', { x: 540, y: 960, fit: { width: 400, height: 400 } }),
  'lottieToScene': () => {
    const { scene: s, comps, warnings } = lottieToScene('animacoes/loader.json', { fit: { width: 1080, height: 1920 } });
    console.warn(warnings.join('\n'));
    return project({ name: 'Do Lottie', aspect: '9:16', comps, scenes: [s] });
  },
  'lottieToLayers': () => lottieToLayers('animacoes/icone.json', { fit: { width: 300, height: 300 }, center: [540, 600] }).layers,
  'exportLottie': () => {
    const r = exportLottie(dir, 'exports/lancamento.json'); // imagens e fontes embutidas
    return r.warnings; // o que não mapeou exatamente (assado, aproximado ou sem equivalente)
  },
  'projectToLottie': () => projectToLottie(readProject(dir), { background: false }).json, // puro (também no navegador)
  'analyzeAsset': () => {
    const [song] = importAssets(dir, ['audio/trilha.mp3']);
    const { analysis } = analyzeAsset(dir, song);
    return analysis.hasBeat ? { bpm: analysis.bpm, offset: analysis.offset, beatsPerBar: analysis.beatsPerBar } : null;
  },
  'readAnalysis': () => readAnalysis(dir, readProject(dir).assets.find((a) => a.type === 'audio')!)?.envelope,
  // sound, after writeProject (they read and rewrite project.json), in this order:
  'musicAsset': () => musicAsset(dir, { style: 'tech', seed: 3 }).music, // { bpm: 124, drop, resolveAt, … } + clip, beat grid, markers
  'beatCuts': () => beatCuts(dir, { apply: true }).cuts, // scene cuts moved onto the beat (same total duration)
  'sfxForTransitions': () => sfxForTransitions(dir).add.length, // whooshes on the covers, clicks on the touches
  'sfxAsset': () => sfxAsset(dir, 'impact', { at: 13.5, brightness: 0.3 }), // one more: the logo lands on the final chord
  'synthBeat': () => synthBeat({ bpm: 124, seconds: 8, offset: 0.3 }), // { samples, sampleRate } — um groove de teste
  'encodeWav': () => {
    const { samples, sampleRate } = synthBeat({ bpm: 120, seconds: 4 });
    return encodeWav(samples, sampleRate); // bytes de um .wav (grave com fs.writeFileSync e importe)
  },
  'applyRecipe': () => {
    // receitas do catálogo no próprio script (rodar de novo recria tudo; `motionlabs apply` no arquivo salvo se perderia)
    const p = project({ name: 'Lançamento', aspect: '9:16', scenes: [scene('Abertura', 3, [layer.text('NOVO', { id: 'titulo', x: 540, y: 960, size: 160 })])] });
    applyRecipe(p, 'rise-mask', {}, { layer: 'titulo' });
    return writeProject(dir, p);
  },
  'searchCatalog': () => searchCatalog({ query: 'glitch', category: 'entrada' }).map((r) => r.id),
  'getRecipe': () => getRecipe('rise-mask')?.description,
};
