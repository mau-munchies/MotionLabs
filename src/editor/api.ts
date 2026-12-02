import type { ActivityEvent } from '../model/agentActivity';
import type { Asset, Project, Scene, Comp } from '../model/schema';

export async function req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  const text = await res.text();
  const data = text ? JSON.parse(text) : null;
  if (!res.ok) throw new Error(data?.error ?? `${res.status} ${res.statusText}`);
  return data as T;
}

const json = (body: unknown): RequestInit => ({
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify(body),
});

export interface JobInfo {
  id: string;
  state: 'starting' | 'rendering' | 'encoding' | 'done' | 'error' | 'cancelled';
  frame: number;
  total: number;
  error?: string;
  outPath: string;
  elapsedSec: number;
  format?: ExportFormatId;
  warnings?: string[];
}

export type LottieKind = 'json' | 'zip' | 'lottie';

/** Export formats of the server (server/formats.ts — not imported here: the editor must stay browser-safe). */
export type ExportFormatId = 'mp4' | 'webm-alpha' | 'mov-alpha' | 'png' | 'gif';
export const EXPORT_FORMAT_OPTIONS: { id: ExportFormatId; label: string; hint: string; download: string }[] = [
  { id: 'mp4', label: 'MP4 (H.264)', hint: 'vídeo para redes e sites', download: 'Baixar MP4' },
  { id: 'webm-alpha', label: 'WebM com transparência', hint: 'overlay para web/editores (VP9 com alfa, fundo ignorado)', download: 'Baixar WebM' },
  { id: 'mov-alpha', label: 'MOV ProRes 4444 com transparência', hint: 'overlay para Premiere/Final Cut/DaVinci (arquivo grande)', download: 'Baixar MOV' },
  { id: 'png', label: 'Sequência PNG (.zip)', hint: 'um PNG por quadro', download: 'Baixar ZIP' },
  { id: 'gif', label: 'GIF otimizado', hint: '15 fps, 480 px de largura, paleta otimizada, sem áudio', download: 'Baixar GIF' },
];

/** Result of POST /api/review: the project lint + the automatic critic (structural copy of src/node: the editor stays browser-safe). */
export interface ReviewIssue { rule: string; severity: 'error' | 'warn' | 'info'; path: string; layer?: string; time?: number; message: string; fix: string }
export interface ReviewReport {
  issues: ReviewIssue[];
  critique: { estimate: number; ready: boolean; weakest: { id: string; label: string; score: number; fix: string }[] };
}

export const api = {
  config: () => req<{ projectsDir: string; exportsDir: string; ffmpeg: { ok: boolean; version?: string }; catalogPreviewDir?: string; build?: { version: string; branch?: string; commit?: string; dirty?: boolean } }>('/api/config'),
  /** ready-made projects for "Novo projeto" */
  templates: () => req<{ name: string; dir: string; aspect: string; width: number; height: number; durationSec: number; scenes: number }[]>('/api/templates'),
  newWorkDir: (from?: string) => req<{ dir: string }>('/api/workdir', { method: 'POST', ...(from ? { headers: { 'content-type': 'application/json' }, body: JSON.stringify({ from }) } : {}) }),
  /** a Lottie (.json) or dotLottie (.lottie) → a scene of layers + comps fitted to width×height, with what did not import */
  importLottie: (file: File, width: number, height: number) =>
    req<{ name: string; scene: Scene; comps: Comp[]; warnings: string[] }>(
      `/api/lottie/import?name=${encodeURIComponent(file.name)}&width=${width}&height=${height}`,
      { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file },
    ),
  /** the project as Lottie: json (embedded), zip (JSON + images/ + fonts/) or lottie (dotLottie) — download with lottieDownloadUrl */
  exportLottie: (project: Project, dir: string, kind: LottieKind) =>
    req<{ id: string; outPath: string; bytes: number; warnings: string[]; stats: { layers: number; precomps: number; baked: number; skipped: number } }>(
      '/api/lottie/export', json({ project, dir, kind }),
    ),
  lottieDownloadUrl: (id: string) => `/api/lottie/${id}/download`,
  uploadAsset: (dir: string, file: File) =>
    req<Pick<Asset, 'originalName' | 'relativePath' | 'type' | 'hash' | 'duration'>>(
      `/api/assets?dir=${encodeURIComponent(dir)}&name=${encodeURIComponent(file.name)}`,
      { method: 'POST', headers: { 'Content-Type': 'application/octet-stream' }, body: file },
    ),
  listProjects: () => req<{ name: string; dir: string; modified: number }[]>('/api/projects'),
  open: (dir: string) => req<{ dir: string; project: Project }>('/api/project/open', json({ dir })),
  history: (dir: string) => req<{ entries: { id: string; at: string; label: string; scenes?: number }[] }>(`/api/history?dir=${encodeURIComponent(dir)}`),
  activity: (dir: string, since?: number) => req<{ events: ActivityEvent[] }>(`/api/activity?dir=${encodeURIComponent(dir)}${since ? `&since=${since}` : ''}`),
  restoreHistory: (dir: string, id: string) => req<{ dir: string; project: Project; undoId: string | null }>('/api/history/restore', json({ dir, id })),
  save: (dir: string, project: Project) => req<{ dir: string }>('/api/project/save', json({ dir, project })),
  saveAs: (name: string, fromDir: string | null, project: Project, overwrite = false) =>
    req<{ dir: string }>('/api/project/save-as', json({ name, fromDir, project, overwrite })),
  importZip: (file: File) =>
    req<{ dir: string; project: Project }>(`/api/project/import-zip?name=${encodeURIComponent(file.name)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/octet-stream' },
      body: file,
    }),
  review: (project: Project, dir?: string | null) => req<ReviewReport>('/api/review', json({ project, dir })),
  zipUrl: (dir: string) => `/api/project/zip?dir=${encodeURIComponent(dir)}`,
  captureFrame: (project: Project, dir: string, time: number) => req<{ id: string; outPath: string; width: number; height: number; time: number; frame: number }>('/api/capture', json({ project, dir, time })),
  captureUrl: (id: string) => `/api/captures/${id}`,
  startExport: (project: Project, dir: string, outPath?: string, o: { format?: ExportFormatId; transparent?: boolean } = {}) =>
    req<JobInfo>('/api/export', json({ project, dir, outPath, ...o })),
  job: (id: string) => req<JobInfo>(`/api/jobs/${id}`),
  cancelJob: (id: string) => req<JobInfo>(`/api/jobs/${id}/cancel`, { method: 'POST' }),
  downloadUrl: (id: string) => `/api/jobs/${id}/download`,
};
