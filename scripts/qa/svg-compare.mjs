// QA: renderiza cada SVG de projects/qa-svg.motion/svgs no Chrome (referência) e o Motionlabs lado a lado.
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium } from 'playwright';
const dir = 'projects/qa-svg.motion';
const S = process.argv[2];
const p = JSON.parse(readFileSync(`${dir}/project.json`, 'utf8'));
const layers = p.scenes[0].layers;
layers.forEach((l, i) => { l.x = 180 + (i % 3) * 360; l.y = 180 + Math.floor(i / 3) * 360; l.scale = 1; });
writeFileSync(`${dir}/project.json`, JSON.stringify(p, null, 2));
const names = layers.map((l) => l.name);
const browser = await chromium.launch({ channel: 'chrome' }).catch(() => chromium.launch({ channel: 'msedge' }));
const page = await browser.newPage({ viewport: { width: 1080, height: 1080 } });
const cells = names.map((n, i) => `<div style="position:absolute;left:${30 + (i % 3) * 360}px;top:${30 + Math.floor(i / 3) * 360}px;width:300px;height:300px;outline:1px dashed #ccc"><img src="data:image/svg+xml;base64,${readFileSync(`${dir}/svgs/${n}.svg`).toString('base64')}" style="width:300px;height:300px;object-fit:contain"></div>`).join('');
await page.setContent(`<body style="margin:0;background:${p.settings.background}">${cells}</body>`);
await page.screenshot({ path: `${S}/svg-ref.png` });
await browser.close();
console.log(names.join(', '));
