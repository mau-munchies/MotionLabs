/**
 * Motionlabs for Node — project files, assets, validation and rendering.
 *
 *   import { createProject, importAssets, writeProject, renderStills, renderVideo } from 'motionlabs/node';
 */
export * from './io';
export { doctor, formatDoctor, installHint, type DoctorCheck, type DoctorId, type DoctorReport } from './doctor';
export { svgToVectorItems, vectorLayerFromSvg } from './svgImport';
export type { SvgImportOptions } from './svgImport';
export { lottieToLayers, lottieToScene } from './lottieImport';
export type { LottieImport, LottieImportOptions } from './lottieImport';
export { exportLottie, type LottieFileResult } from './lottieExport';
export { projectToLottie, type LottieExport, type LottieExportOptions } from '../export/lottie';
// motion catalog in scripts: apply recipes to the project object before writeProject (re-running the script rebuilds
// everything, so `motionlabs apply` on the saved file would be lost). Not in the browser SDK: src/catalog imports it.
export { applyRecipe, getRecipe, searchCatalog, formatSummaries, CATALOG, RecipeError, type ApplyOptions, type ApplyResult } from '../catalog';
export { analyzeAsset, analyzeFile, analysisPath, decodeAudio, probeDuration, readAnalysis } from '../audio/decode';
export { analyzeSamples, encodeWav, type AudioAnalysis } from '../audio/analyze';
export { synthBeat } from '../audio/synth';
export {
  generateMusic, generateSfx, musicPlan, musicAsset, sfxAsset, sfxForTransitions, beatCuts, momentTime, MUSIC_STYLES, SFX_KINDS, STYLE_INFO, SFX_DURATIONS,
  type MomentRef,
  type MusicOptions, type MusicPlan, type MusicResult, type MusicStyle, type MusicAssetOptions, type MusicAssetResult,
  type SfxKind, type SfxOptions, type SfxResult, type SfxAssetOptions, type SfxAssetResult,
  type TransitionSfxOptions, type TransitionSfxResult, type BeatCutsResult,
} from './audioGen';
export { encodeWavStereo } from '../audio/analyze';
export { planTransitionSfx, planBeatCuts, applyBeatCuts, sceneReadTime, type AutoSfx, type AutoSfxPlan, type BeatCut, type BeatCutPlan } from '../audio/sync';
// Rendering loads Playwright + the render server (seconds per process): the engine is imported on the first render
// call, so scripts that only build and save a project never pay for it.
import type * as Engine from './engine';
const engine = () => import('./engine');
/** Exports the project as MP4 (or another format) — see engine.renderVideo. */
export const renderVideo = (...a: Parameters<typeof Engine.renderVideo>) => engineCall(async () => (await engine()).renderVideo(...a));
/** Contact sheet of frames (PNG buffer) — see engine.renderStills. */
export const renderStills = (...a: Parameters<typeof Engine.renderStills>) => engineCall(async () => (await engine()).renderStills(...a));
/** Contact sheet written to a PNG file — see engine.writeStills. */
export const writeStills = (...a: Parameters<typeof Engine.writeStills>) => engineCall(async () => (await engine()).writeStills(...a));
/** Starts the render engine explicitly (renders start it on their own). */
export const startEngine = () => engineCall(async () => (await engine()).startEngine());
/** Stops the render engine if it was started (no-op otherwise). */
export const stopEngine = () => stopEngineIfLoaded();
export { stillTimes, type StillsOptions } from './engineState';
export type { StillsResult, RenderResult } from './engine';
// o export em dia: o meta de cada render (`.motionlabs/renders/`) e a impressão digital do projeto, falhas classificadas e a linha de reaproveitamento
export { renderStatus, renderFingerprint, lastRenderMeta, type RenderMeta, type RenderOpts, type RenderState } from './renderMeta';
export { classifyRenderFailure, RenderError, type RenderFailCode, type RenderFailure } from './renderFailure';
export { reusedLine } from './reusedLine';
import { engineCall, stopEngineIfLoaded } from './engineState';
export * from '../sdk';
export { ensureVideoFrames, prepareVideoFrames, probeVideo, videoFrameFile } from './video';
// ready-made styles: the demo project of a style (hook, metric, testimonial, CTA)
export { styleDemo } from '../styles/demo';
export { reframeDir, reframeSize, reframeTarget, formatReframe, REFRAME_ASPECTS, type ReframeDirOptions, type ReframeResult, type ReframeAspect } from './reframe';
export { reframeProject, type ReframeOptions, type ReframeReport } from '../model/reframe';
export { applyBrand, brandsRoot, createBrand, formatBrand, listBrands, readBrand, updateBrand, type BrandKit } from './brand';
// pedidos do humano no Studio (apontar o que mudar) e a seleção dele: o agente lê, atende e marca como feito
export { MAX_REQUESTS, OPEN_STATUSES, REQUEST_FRAME, REQUEST_KINDS, requestProblem, lastReply, replyRequests, declineRequests, readRequests, addRequests, markRequestsDone, readSelection, writeSelection, formatRequests, formatSelection, type AgentRequest, type NewRequest, type HumanSelection, type RequestKind, type RequestStatus, type RequestMessage } from './requests';
// cartões de pergunta: o agente pergunta à pessoa, o Studio mostra e responde
export { checkDirection, formatDirection, directionSummary, VAGUE_WORDS, type DirectionIssue, type DirectionRule } from './direction';
export { MAX_CARDS, questionsFile, askUser, readQuestions, dismissQuestion, answerQuestion, waitForAnswer, formatCard, type Question, type QuestionOption, type QuestionAbout, type QuestionCard, type CardStatus, type Answer } from './questions';
export { projectVersion } from './projectVersion';
export { snapshotBeforeWrite, dropIfUnchanged, listHistory, restoreHistory, formatHistory, HISTORY_KEEP, type HistoryEntry } from './history';
// variáveis: o vídeo como modelo ({{var.x}}) e variações em lote (CSV/JSON → uma pasta de projeto por linha)
export { applyVariables, checkVariableValues, formatVariants, makeVariants, parseCsv, readVariantTable, type MakeVariantsOptions, type VariantReport, type VariantRow } from './variants';
export { resolveVariables, variableRefs, variableValues, type VariableValues } from '../model/variables';
// motion spec (motion-spec.json): o que o diretor pede do filme, conferido pelo lint
export { checkMotionSpec } from './lint';
export { parseMotionSpec, MotionSpecSchema, SpecCheckSchema, type MotionSpec, type SpecCheck, type SpecResult, type SpecState } from '../model/motionSpec';
// video_check: o gate de todos os quadros do MP4 (ffmpeg, sem modelo de visão)
export { analyzeContinuity, checkVideo, formatVideoCheck, measureLoudness, probeStreams, readGrayFrames, type GrayFrames, type Tier, type VideoCheckName, type VideoCheckResult, type VideoEvent } from './videoCheck';
// layer_measure: caixa, cor e fonte de uma camada em t, pelo avaliador de geometria (sem pixels)
export { formatMeasure, measureLayer, type LayerMeasure } from './measure';
// lint com memória: o que é novo, inalterado ou RESOLVED desde a checagem anterior (<projeto>/.motionlabs/lint-last.json)
export { finalizeIssues, formatLint, lintProject, type LintIssue } from './lint';
export { formatLintDelta, formatLintGrouped, lintScope, lintWithMemory, type LintDelta, type LintTool } from './lintMemory';
