import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test, type Page } from '@playwright/test';
import { encodeWav } from '../../src/audio/analyze';
import { synthBeat } from '../../src/audio/synth';

const editorState = (page: Page) =>
  page.evaluate(() => {
    const s = (window as unknown as { __editor: { getState: () => { project: unknown; workDir: string | null } } }).__editor.getState();
    return JSON.parse(JSON.stringify({ project: s.project, workDir: s.workDir })) as {
      project: { settings: { beat?: { bpm: number; offset: number }; durationSec: number }; audio: { assetId: string }[]; assets: { id: string; type: string; duration?: number }[] };
      workDir: string;
    };
  });

test('audio: import → beat grid on the timeline → export with an AAC track', async ({ page, request }) => {
  test.setTimeout(300_000);
  // a synthetic 124 BPM groove, first beat at 0.3 s
  const wav = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ml-audio-')), 'groove124.wav');
  const { samples, sampleRate } = synthBeat({ bpm: 124, seconds: 6, offset: 0.3 });
  fs.writeFileSync(wav, encodeWav(samples, sampleRate));

  await page.goto('/');
  const [chooser] = await Promise.all([page.waitForEvent('filechooser'), page.getByTestId('import').click()]);
  await chooser.setFiles(wav);

  // soundtrack row + beat grid from the analysis
  // the upload decodes + analyzes the audio on the server (slow on a busy machine)
  await expect(page.getByTestId('audio-block')).toHaveCount(1, { timeout: 60_000 });
  await expect(page.getByTestId('beat-snap')).toContainText('BPM');
  const st = await editorState(page);
  const asset = st.project.assets.find((a) => a.type === 'audio')!;
  expect(asset.duration).toBeCloseTo(6, 1);
  expect(st.project.audio).toHaveLength(1);
  expect(Math.abs(st.project.settings.beat!.bpm - 124)).toBeLessThanOrEqual(0.5);
  expect(Math.abs(st.project.settings.beat!.offset - 0.3)).toBeLessThan(0.02);
  expect(await page.getByTestId('bar-tick').count()).toBeGreaterThan(0);

  // export a 3 s cut (the 6 s track must be cut to the project): video + AAC audio of the same length
  const project = JSON.parse(JSON.stringify(st.project)) as { scenes: { duration: number }[]; settings: { durationSec: number } };
  project.scenes = project.scenes.slice(0, 1);
  project.scenes[0].duration = 3;
  project.settings.durationSec = 3;
  const job = await (await request.post('/api/export', { data: { project, dir: st.workDir } })).json();
  let info = job;
  for (let i = 0; i < 300 && !['done', 'error', 'cancelled'].includes(info.state); i++) {
    await page.waitForTimeout(500);
    info = await (await request.get(`/api/jobs/${job.id}`)).json();
  }
  expect(info.error ?? '').toBe('');
  expect(info.state).toBe('done');
  const probe = spawnSync('ffprobe', ['-v', 'error', '-show_entries', 'stream=codec_type,codec_name,duration', '-of', 'json', info.outPath], { encoding: 'utf8' });
  const streams = JSON.parse(probe.stdout).streams as { codec_type: string; codec_name: string; duration: string }[];
  const audio = streams.find((s) => s.codec_type === 'audio');
  const video = streams.find((s) => s.codec_type === 'video');
  expect(audio?.codec_name).toBe('aac');
  expect(video?.codec_name).toBe('h264');
  expect(Math.abs(Number(audio!.duration) - 3)).toBeLessThan(0.1);
  expect(Math.abs(Number(video!.duration) - 3)).toBeLessThan(0.1);
});
