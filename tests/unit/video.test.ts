import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { audioMix } from '../../src/audio/mix';
import { atempoChain, videoAudioClips } from '../../src/audio/videoAudio';
import type { Asset, Project, VideoProps } from '../../src/model/schema';
import { createProject, importAssets, validateProject } from '../../src/node/io';
import { ensureVideoFrames, frameCacheDir, probeVideo, videoFrameFile } from '../../src/node/video';
import { videoFrameCount, videoFrameIndex, videoSourceTime } from '../../src/render/video';
import { kf, layer, project, scene } from '../../src/sdk';

const props = (o: Partial<VideoProps> = {}): VideoProps => ({
  assetId: 'v', width: 100, height: 100, trimIn: 0, playbackRate: 1, loop: false, volume: 1, muted: false, time: 0, ...o,
});
const clip: Asset = { id: 'as_v', originalName: 'c.mp4', relativePath: 'assets/c.mp4', type: 'video', hash: 'a'.repeat(64), width: 640, height: 360, fps: 30, duration: 2, hasAudio: true };

describe('video: source time and frame', () => {
  it('trimIn + time × rate, clamped to the clip; loop wraps inside [trimIn, end)', () => {
    expect(videoSourceTime(props({ trimIn: 0.5 }), false, 1, 2)).toBe(1.5);
    expect(videoSourceTime(props({ playbackRate: 2 }), false, 0.5, 2)).toBe(1);
    expect(videoSourceTime(props(), false, 5, 2)).toBe(2);
    expect(videoSourceTime(props({ trimIn: 0.5, loop: true }), false, 2, 2)).toBeCloseTo(1, 9);
    expect(videoSourceTime(props({ time: 1.25 }), true, 0.1, 2)).toBe(1.25);
    expect(videoSourceTime(props({ time: 9 }), true, 0, 2)).toBe(2);
  });

  it('frame i covers [i/fps, (i+1)/fps): exact frame times land on their frame, and the index is clamped', () => {
    for (let k = 0; k < 60; k++) expect(videoFrameIndex(k / 30, 30, 60)).toBe(k);
    expect(videoFrameIndex((1 / 30) * 3 - 1e-9, 30, 60)).toBe(3);
    expect(videoFrameIndex(2, 30, 60)).toBe(59);
    expect(videoFrameIndex(-1, 30, 60)).toBe(0);
    expect(videoFrameCount(2, 30)).toBe(60);
    expect(videoFrameCount(1.999, 29.97)).toBe(60);
  });
});

describe('video: audio of video layers in the export mix', () => {
  it('atempo chain stays in 0.5–2 per filter', () => {
    expect(atempoChain(1)).toEqual([]);
    expect(atempoChain(0.8)).toEqual(['atempo=0.8']);
    expect(atempoChain(3)).toEqual(['atempo=2', 'atempo=1.5']);
    expect(atempoChain(0.25)).toEqual(['atempo=0.5', 'atempo=0.5']);
  });

  it('one clip per scene-level video layer with audio (loops repeat their stretch); muted, remapped and silent clips are left out — remapped ones with a warning', () => {
    const p = project({ name: 'v', aspect: '9:16', scenes: [scene('a', 2, []), scene('b', 4, [
      layer.video(clip, { width: 640, trimIn: 0.5, rate: 2, start: 0.25 }),
      layer.video(clip, { width: 640, muted: true }),
      layer.video(clip, { width: 640, loop: true, duration: 4 }),
      layer.video(clip, { width: 640, timeRemap: [kf(0, 0), kf(1, 2)] }),
      layer.video({ ...clip, id: 'as_mudo', hasAudio: false }, { width: 640 }),
    ])], assets: [clip, { ...clip, id: 'as_mudo', hasAudio: false }] });
    const clips = videoAudioClips(p);
    expect(clips).toEqual([
      expect.objectContaining({ assetId: 'as_v', start: 2.25, offset: 0.5, duration: 0.75, rate: 2 }),
      expect.objectContaining({ start: 2, offset: 0, duration: 4, rate: 1, loopSpan: 2 }),
    ]);
    expect(clips[0].loopSpan).toBeUndefined();
    const warns: string[] = [];
    const mix = audioMix(p, os.tmpdir(), () => null, (w) => warns.push(w))!;
    expect(warns).toEqual([expect.stringMatching(/não entra no export: o tempo dele é remapeado/)]);
    // the loop repeats 2 s of 48 kHz audio and is cut to the layer's 4 s
    expect(mix.filter).toMatch(/atrim=start=0:duration=2,asetpts=PTS-STARTPTS,aformat=sample_rates=48000:channel_layouts=stereo,aloop=loop=-1:size=96000,atrim=duration=4,asetpts=PTS-STARTPTS/);
    expect(mix.inputs[1]).toMatch(/c\.mp4$/);
    // the source span is duration × rate, atempo before the format/volume/delay
    expect(mix.filter).toMatch(/atrim=start=0\.5:duration=1\.5,asetpts=PTS-STARTPTS,atempo=2,aformat=.*adelay=2250:all=1/);
  });

  it('a project without video layers or soundtrack still mixes nothing', () => {
    expect(audioMix(project({ name: 'x', aspect: '9:16', scenes: [scene('a', 1, [])] }), os.tmpdir(), () => null)).toBeNull();
  });
});

describe('video: validation and SDK', () => {
  const build = (l: unknown, assets: Asset[] = [clip]) => {
    const p = project({ name: 'v', aspect: '9:16', scenes: [scene('a', 3, [l as never])], assets }) as unknown as Project;
    const r = validateProject(JSON.parse(JSON.stringify(p)));
    return r.ok ? [] : r.issues.map((i) => `${i.path}: ${i.message}`);
  };

  it('layer.video sizes like an image, lasts until the clip ends and refuses unknown options and non-video assets', () => {
    const l = layer.video(clip, { width: 1080, trimIn: 0.5, rate: 0.5 }) as unknown as { duration: number; props: VideoProps };
    expect(l.props).toMatchObject({ width: 1080, height: 608, trimIn: 0.5, playbackRate: 0.5, time: 0.5 });
    expect(l.duration).toBe(3);
    expect(() => layer.video(clip, { speed: 2 } as never)).toThrow(/speed/);
    expect(() => layer.video({ ...clip, type: 'image' }, { width: 10 })).toThrow(/não vídeo/);
    expect(build(layer.video(clip, { width: 640 }))).toEqual([]);
  });

  it('reports a missing asset, a non-video asset and trimIn past the end', () => {
    expect(build(layer.video('nada', { width: 10, height: 10 }))).toEqual(['scenes[0].layers[0].props.assetId: asset inexistente: nada']);
    const img: Asset = { ...clip, id: 'as_img', type: 'image' };
    expect(build(layer.video('as_img', { width: 10, height: 10 }), [img])[0]).toMatch(/é image, não vídeo/);
    expect(build(layer.video(clip, { width: 10, height: 10, trimIn: 5, duration: 1 }))[0]).toMatch(/trimIn 5s passa do fim do vídeo \(2s\)/);
  });
});

const hasFfmpeg = spawnSync('ffmpeg', ['-version']).status === 0 && spawnSync('ffprobe', ['-version']).status === 0;

describe.skipIf(!hasFfmpeg)('video: import and frame cache (ffmpeg)', () => {
  it('import probes the clip; frames are extracted once at its fps, shared by concurrent calls and clamped', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-video-'));
    const file = path.join(tmp, 'teste.mp4');
    spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=25:duration=1', '-pix_fmt', 'yuv420p', file]);
    expect(probeVideo(file)).toEqual({ width: 320, height: 180, fps: 25, duration: 1, hasAudio: false });
    const dir = path.join(tmp, 'p.motion');
    createProject(dir, { aspect: '9:16', duration: 2 });
    const [a] = importAssets(dir, [file]);
    expect(a).toMatchObject({ type: 'video', fps: 25, duration: 1, hasAudio: false });
    const [r1, r2] = await Promise.all([ensureVideoFrames(dir, a), ensureVideoFrames(dir, a)]);
    expect(r1).toEqual(r2);
    expect(r1.frames).toBe(25);
    expect(r1.dir).toBe(frameCacheDir(dir, a));
    expect(path.basename(await videoFrameFile(dir, a, 999))).toBe('000024.jpg');
    expect(fs.readdirSync(path.dirname(r1.dir)).filter((f) => f.includes('.tmp-'))).toEqual([]);
    expect(() => frameCacheDir(dir, { hash: '../../x' })).toThrow(/hash de asset inválido/);
    fs.writeFileSync(path.join(tmp, 'falso.mp4'), 'não é vídeo');
    expect(() => importAssets(dir, [path.join(tmp, 'falso.mp4')])).toThrow(/não foi possível ler o vídeo/);
  }, 60_000);
});

describe.skipIf(!hasFfmpeg)('video: phone rotation and transparency (QA P2-20 / P2-21)', () => {
  it('a 90° rotated clip is recorded upright, and its cached frames are upright too', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-rot-'));
    const src = path.join(tmp, 'src.mp4');
    const rot = path.join(tmp, 'rot.mp4');
    spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=10:duration=0.5', '-pix_fmt', 'yuv420p', src]);
    spawnSync('ffmpeg', ['-y', '-v', 'error', '-display_rotation', '90', '-i', src, '-c', 'copy', rot]);
    expect(probeVideo(rot)).toMatchObject({ width: 180, height: 320 });
    const dir = path.join(tmp, 'p.motion');
    createProject(dir, { aspect: '9:16', duration: 1 });
    const [a] = importAssets(dir, [rot]);
    const frame = await videoFrameFile(dir, a, 0);
    const size = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=width,height', '-of', 'csv=p=0', frame], { encoding: 'utf8' }).stdout.trim();
    expect(size).toBe('180,320');
  }, 60_000);

  it('a VP9 WebM with alpha is cached as PNG frames that keep the transparency', async () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-alpha-'));
    const webm = path.join(tmp, 'alpha.webm');
    spawnSync('ffmpeg', ['-y', '-v', 'error', '-f', 'lavfi', '-i', 'color=c=red@0.5:s=160x90:r=10:d=0.5,format=yuva420p', '-c:v', 'libvpx-vp9', webm]);
    const dir = path.join(tmp, 'p.motion');
    createProject(dir, { aspect: '9:16', duration: 1 });
    const [a] = importAssets(dir, [webm]);
    const frame = await videoFrameFile(dir, a, 2);
    expect(frame).toMatch(/000002\.png$/);
    const px = spawnSync('ffmpeg', ['-v', 'error', '-i', frame, '-vf', 'crop=1:1:80:45', '-f', 'rawvideo', '-pix_fmt', 'rgba', '-'], { maxBuffer: 1 << 20 }).stdout as Buffer;
    expect(px[3]).toBeGreaterThan(100);
    expect(px[3]).toBeLessThan(160);
  }, 60_000);
});
