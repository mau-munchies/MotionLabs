// html-overflow (v1.1 blind revalidation: "rótulo 'sem o app' truncado" inside an html layer — the Node lint cannot lay
// out HTML, so `review` measures it on the render page): cut by a clipping box, covered by a flow element. Deliberate
// overlays (an absolute cursor/tooltip), letters a typing effect has not revealed yet and inline highlights are fine.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { layer, project, scene } from '../../src/sdk';
import { writeProject } from '../../src/node/io';

const ROOT = path.resolve(import.meta.dirname, '../..');
const BIN = path.join(ROOT, 'bin', 'motionlabs.mjs');

const html = `
<div class="card">
  <div class="clip">Economia de seis meses</div>
  <div class="chart"><span class="label">sem o app</span><div class="bars"><div class="bar"></div><div class="bar"></div></div></div>
  <div class="btn">Preview<div class="cursor"></div></div>
  <div class="typed"><span>a</span><span>b</span><span class="later">c</span><span class="later">d</span></div>
  <p class="para">Um texto com <span class="hl">destaque</span> no meio.</p>
</div>`;
const css = `
.card{width:600px;height:900px;background:#fff;font:600 32px Inter;color:#111;position:relative;padding:20px;box-sizing:border-box}
.clip{width:180px;white-space:nowrap;overflow:hidden}
.chart{position:relative;height:200px;margin-top:40px}
.label{position:absolute;left:0;bottom:60px;font:700 30px Inter}
.bars{position:absolute;left:0;bottom:0;display:flex;gap:10px;align-items:flex-end;height:200px}
.bar{width:70px;height:150px;background:#c8c0e0}
.bar:first-child{height:40px}
.btn{position:relative;margin-top:30px;width:260px;height:80px;background:#333;color:#fff;display:flex;align-items:center;justify-content:center}
.cursor{position:absolute;left:150px;top:30px;width:40px;height:50px;background:#000}
.typed{width:60px;height:40px;overflow:hidden;white-space:nowrap;margin-top:30px}
.typed .later{display:inline-block;margin-left:200px}
.hl{background:#ffe066}
.para{margin-top:30px}`;

test('review: html text cut by overflow or covered by a flow element → html-overflow; deliberate overlays are fine', async () => {
  test.setTimeout(240_000);
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'motionlabs-html-overflow-')), 'h.motion');
  const p = project({ name: 'h', aspect: '9:16', background: '#101418', scenes: [scene('a', 2, [layer.html(html, { name: 'Tela', x: 540, y: 960, width: 600, height: 900, css })])] });
  writeProject(dir, p);
  const out = execFileSync(process.execPath, [BIN, 'review', dir, path.join(path.dirname(dir), 'sheet.png'), '--all'], { cwd: ROOT, encoding: 'utf8', timeout: 220_000 });
  const lines = out.split('\n').filter((l) => /html-overflow/.test(l) || /^\s+texto "/.test(l)).join('\n');
  expect(lines).toMatch(/"Economia de seis meses" cortado \(direita\)/);
  expect(lines).toMatch(/"sem o app" coberto por outro elemento \(div\.bar\)/);
  expect(lines).not.toMatch(/"Preview"/); // the absolute cursor on the button is design
  expect(lines).not.toMatch(/"c"|"d"/); // letters the typing has not revealed are hidden, not cut
  expect(lines).not.toMatch(/destaque|Um texto/); // an inline highlight runs with its paragraph
});
