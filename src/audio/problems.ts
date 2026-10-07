/**
 * Soundtrack references the schema cannot express (pure — used by project validation): every project.audio clip
 * must point at an existing asset of type audio. A track that cannot play must fail validation, not vanish from
 * the export.
 */
import type { Project } from '../model/schema';

export function audioProblems(project: Pick<Project, 'audio' | 'assets'>): { path: string; message: string }[] {
  const issues: { path: string; message: string }[] = [];
  (project.audio ?? []).forEach((clip, i) => {
    const a = project.assets.find((x) => x.id === clip.assetId);
    if (!a) issues.push({ path: `audio[${i}].assetId`, message: `asset inexistente: ${clip.assetId} (importe o áudio com motionlabs assets e use o id impresso)` });
    else if (a.type !== 'audio') issues.push({ path: `audio[${i}].assetId`, message: `o asset ${a.id} é ${a.type}, não áudio (a trilha precisa de MP3, WAV, M4A, AAC, OGG ou FLAC)` });
  });
  return issues;
}
