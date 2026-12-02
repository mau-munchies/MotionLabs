// `motionlabs review` / MCP project_review: validate + lint (+ pixels) + contact sheet in one engine session.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';

const ROOT = path.resolve(import.meta.dirname, '../..');
const BIN = path.join(ROOT, 'bin', 'motionlabs.mjs');

test('review: one call gives the issues, the pixel lint and the sheet (CLI and MCP)', async () => {
  test.setTimeout(300_000);
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'motionlabs-review-')), 'citacao.motion');
  fs.cpSync(path.join(ROOT, 'examples', 'projects', 'citacao.motion'), dir, { recursive: true });

  const out = JSON.parse(execFileSync(process.execPath, [BIN, 'review', dir, '--pixels', '--json'], { encoding: 'utf8', cwd: ROOT, maxBuffer: 64 * 1024 * 1024 }));
  expect(out.invalid).toEqual([]);
  expect(out.sheet).toBe(path.join(dir, 'review.png'));
  expect(fs.statSync(out.sheet).size).toBeGreaterThan(10_000);
  expect(out.times.length).toBeGreaterThan(8);
  expect(out.times.length).toBeLessThanOrEqual(24);
  // the example has no soundtrack: film-silent (v1.4) is expected, everything else must be clean
  expect(out.issues.filter((i: { severity: string; rule: string }) => i.severity === 'warn' && i.rule !== 'film-silent')).toEqual([]);

  const transport = new StdioClientTransport({ command: process.execPath, args: [BIN, 'mcp'], cwd: ROOT, stderr: 'pipe' });
  const client = new Client({ name: 'review-test', version: '1.0.0' });
  await client.connect(transport);
  try {
    const r = (await client.callTool({ name: 'project_review', arguments: { dir } })) as { content: { type: string; text?: string; data?: string }[] };
    expect(r.content[0].text).toMatch(/Folha de contato: \d+ frames/);
    expect(r.content.find((c) => c.type === 'image')?.data?.length).toBeGreaterThan(10_000);
  } finally {
    await client.close();
  }
});
