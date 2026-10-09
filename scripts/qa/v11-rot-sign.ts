// QA release v1.1 — sinal de rotationX/rotationY × guia ("rotationX +: topo se afasta"; "rotationY +: borda direita se afasta").
// Mede no modelo (projectPose, a mesma projeção do render) a profundidade e a largura projetada das bordas de um plano centrado.
// Uso: node bin/motionlabs.mjs run scripts/qa/v11-rot-sign.ts
import { project, scene, layer } from '../../src/sdk';
import { projectPose, apply4, project3 } from '../../src/render/space3d';
const settings = (p: ReturnType<typeof project>) => ({ width: p.settings.width, height: p.settings.height, perspective: p.settings.perspective });
for (const [k, v] of [['rotationX', 40], ['rotationY', 40]] as const) {
  const p = project({ name: 's', aspect: '1:1', scenes: [scene('A', 1, [layer.rect({ id: 'r', x: 540, y: 540, width: 400, height: 400, [k]: v })])] });
  const sc = p.scenes[0]; const l = sc.layers[0];
  const { matrix, view } = projectPose(l, 0, sc, settings(p) as never);
  const pt = (x: number, y: number) => { const w = apply4(matrix, x, y); return { z: w[2], s: project3(view, w) }; };
  const [tl, tr, bl, br] = [pt(-200, -200), pt(200, -200), pt(-200, 200), pt(200, 200)];
  if (k === 'rotationX') console.log(`rotationX +40: z topo ${tl.z.toFixed(0)} · z base ${bl.z.toFixed(0)} · largura topo ${(tr.s[0] - tl.s[0]).toFixed(0)} · base ${(br.s[0] - bl.s[0]).toFixed(0)} → ${tl.z > bl.z ? 'topo se AFASTA (= guia)' : 'topo se APROXIMA (≠ guia)'}`);
  else console.log(`rotationY +40: z esq ${tl.z.toFixed(0)} · z dir ${tr.z.toFixed(0)} · altura esq ${(bl.s[1] - tl.s[1]).toFixed(0)} · dir ${(br.s[1] - tr.s[1]).toFixed(0)} → ${tr.z > tl.z ? 'direita se AFASTA (= guia)' : 'direita se APROXIMA (≠ guia)'}`);
}
