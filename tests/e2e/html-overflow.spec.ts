// html-overflow (v1.1 blind revalidation: "rótulo 'sem o app' truncado" inside an html layer — the Node lint cannot lay
// out HTML, so `review` measures it on the render page): cut by a clipping box, covered by a flow element. Deliberate
// overlays (an absolute cursor/tooltip), letters a typing effect has not revealed yet and inline highlights are fine.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { expect, test } from '@playwright/test';
import { comp, kf, layer, project, scene } from '../../src/sdk';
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
  <div class="pile" data-ml-overlap><div>Conflito</div><div class="top">Reunião</div></div>
  <div class="pile"><div>Agenda</div><div class="top">Prazo</div></div>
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
.para{margin-top:30px}
.pile{margin-top:10px}
.pile div{background:#eee;height:44px;width:300px;font-size:24px}
.pile .top{margin-top:-26px;margin-left:30px;background:#ddd;position:relative}`;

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
  expect(lines).toMatch(/"Agenda" coberto por outro elemento/); // cards piled up…
  expect(lines).not.toMatch(/"Conflito"/); // …unless marked as deliberate (data-ml-overlap)
});

test('review: html text on a phone screen (screenComp) cut by the rounded corner or under the camera / thumb', async () => {
  test.setTimeout(240_000);
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'motionlabs-html-screen-')), 's.motion');
  const ui = `<div class="s"><b class="corner">Olá</b><b class="clock">9:41</b><b class="mid">Saldo do mês</b><b class="pay">Pagar</b><b class="left">jan</b></div>`;
  const uiCss = `.s{position:relative;width:564px;height:1204px;background:#fff8ec;font:700 30px Inter;color:#111}
.s b{position:absolute;white-space:nowrap}
.corner{left:4px;top:6px}.clock{left:250px;top:18px}.mid{left:120px;top:600px}.pay{left:430px;top:770px}.left{left:60px;top:850px}`;
  const app = comp('App', { width: 564, height: 1204, duration: 2 }, [layer.html(ui, { name: 'UI', x: 282, y: 602, width: 564, height: 1204, css: uiCss })]);
  const p = project({ name: 's', aspect: '9:16', background: '#ff6fae', comps: [app], scenes: [scene('a', 2, [layer.component('phone-hand', { name: 'Celular', x: 540, y: 960, duration: 2, params: { screenComp: app.id, still: true, thumb: 1 } })])] });
  writeProject(dir, p);
  const out = execFileSync(process.execPath, [BIN, 'review', dir, path.join(path.dirname(dir), 'sheet.png'), '--all'], { cwd: ROOT, encoding: 'utf8', timeout: 220_000 });
  const lines = out.split('\n').filter((l) => /^\s+texto "/.test(l)).join('\n');
  expect(lines).toMatch(/"Olá" na tela de "Celular" cortado pelo canto arredondado/);
  expect(lines).toMatch(/"9:41" na tela de "Celular" coberto por "câmera"/);
  expect(lines).toMatch(/"Pagar" na tela de "Celular" coberto por "mão \(polegar\)"/);
  expect(lines).not.toMatch(/Saldo do mês|"jan"/);
});

test('review: two states of an html crossfading in place, both half-faded → text-crossfade', async () => {
  test.setTimeout(240_000);
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'motionlabs-html-ghost-')), 'g.motion');
  const markup = `<div class="s"><b class="a">9 conflitos</b><b class="b">Dia organizado</b></div>`;
  const css = `.s{position:relative;width:600px;height:300px;font:700 48px Inter;color:#fff}.s b{position:absolute;left:40px;top:120px;white-space:nowrap}.a{opacity:calc(1 - var(--f))}.b{opacity:var(--f)}`;
  const p = project({ name: 'g', aspect: '9:16', background: '#101418', scenes: [scene('a', 3, [layer.html(markup, { name: 'App', x: 540, y: 960, width: 600, height: 300, css, vars: { f: 0 }, keys: { 'props.vars.f': [kf(1, 0), kf(1.8, 1)] } })])] });
  writeProject(dir, p);
  const out = execFileSync(process.execPath, [BIN, 'review', dir, path.join(path.dirname(dir), 'sheet.png'), '--all'], { cwd: ROOT, encoding: 'utf8', timeout: 220_000 });
  expect(out).toMatch(/text-crossfade/);
  expect(out).toMatch(/"9 conflitos" e "Dia organizado"|"Dia organizado" e "9 conflitos"/);
});
