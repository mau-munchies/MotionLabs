// Motion lint end to end: pixel analysis on a real render, through the CLI and the MCP server.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { ease, kf, layer, project, scene } from '../../src/sdk';
import { writeProject } from '../../src/node/io';

const ROOT = path.resolve(import.meta.dirname, '../..');
const BIN = path.join(ROOT, 'bin', 'motionlabs.mjs');

/**
 * 320×180, 30 fps. Scene 1 (2.5 s): a bar moves the whole time and a square jumps away for exactly one frame (frame 30).
 * Scene 2 (2.5 s): nothing moves for 2 s, then the square fades out — a frozen stretch that is not the final hold.
 */
function fixture(): string {
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'motionlabs-lint-')), 'pop.motion');
  const p = project({
    name: 'pop',
    width: 320,
    height: 180,
    fps: 30,
    background: '#101418',
    scenes: [
      scene('movimento', 2.5, [
        layer.rect({ name: 'Barra', y: 150, width: 60, height: 16, color: '#4f7cff', keys: { x: [kf(0, 40, ease.inOut), kf(2.5, 280)] } }),
        layer.rect({
          name: 'Pop', x: 80, y: 70, width: 50, height: 50, color: '#ffcc00',
          // frame 30 (t = 1.000) is displaced; frame 31 (t = 1.033) is already past the 1.02 keyframe
          keys: { x: [kf(0, 80, ease.hold), kf(1, 250, ease.hold), kf(1.02, 80)] },
        }),
      ]),
      scene('parado', 2.5, [
        layer.rect({ name: 'Quadrado', x: 160, y: 90, width: 60, height: 60, color: '#ffffff', keys: { opacity: [kf(2, 1, ease.inOut), kf(2.4, 0)] } }),
      ]),
    ],
  });
  writeProject(dir, p);
  return dir;
}

test('CLI: lint --pixels finds the one-frame pop and the frozen stretch, with times', async () => {
  test.setTimeout(240_000); // renders every frame; slow under parallel load
  const dir = fixture();
  const issues = JSON.parse(execFileSync(process.execPath, [BIN, 'lint', dir, '--pixels', '--json'], { encoding: 'utf8', cwd: ROOT })) as {
    rule: string; time: number; path: string; severity: string;
  }[];
  const pops = issues.filter((i) => i.rule === 'pixel-pop');
  expect(pops).toHaveLength(1);
  expect(pops[0]).toMatchObject({ time: 1, path: 'frames[30]', severity: 'warn' });
  const frozen = issues.filter((i) => i.rule === 'pixel-static');
  expect(frozen).toHaveLength(1);
  expect(frozen[0].time).toBeCloseTo(2.5, 1);
  expect(issues.some((i) => i.rule === 'pixel-flash')).toBe(false);
  // the JSON rules run too: the frozen scene is also a long hold
  expect(issues.some((i) => i.rule === 'long-hold')).toBe(true);

  const human = execFileSync(process.execPath, [BIN, 'lint', dir, '--only', 'pixel-pop'], { encoding: 'utf8', cwd: ROOT });
  expect(human).toMatch(/Nenhum problema/); // --only without --pixels runs no pixel rule
});

test('MCP: project_lint returns actionable text, pixels optional', async () => {
  test.setTimeout(240_000);
  const dir = fixture();
  const transport = new StdioClientTransport({ command: process.execPath, args: [BIN, 'mcp'], cwd: ROOT, stderr: 'pipe' });
  const client = new Client({ name: 'motionlabs-lint-test', version: '1.0.0' });
  await client.connect(transport);
  try {
    const { tools } = await client.listTools();
    expect(tools.map((t) => t.name)).toContain('project_lint');
    const call = async (args: Record<string, unknown>) => {
      const r = (await client.callTool({ name: 'project_lint', arguments: args })) as { content: { type: string; text?: string }[]; isError?: boolean };
      expect(r.isError ?? false).toBe(false);
      return r.content.map((c) => c.text ?? '').join('\n');
    };
    const fast = await call({ dir });
    expect(fast).toMatch(/long-hold/);
    expect(fast).not.toMatch(/pixel-pop/);
    const withPixels = await call({ dir, pixels: true, rules: { 'long-hold': false } });
    expect(withPixels).toMatch(/warn +1\.00s +pixel-pop +frames\[30\]/);
    expect(withPixels).toMatch(/→ /);
    expect(withPixels).not.toMatch(/long-hold/);
  } finally {
    await client.close();
  }
});
