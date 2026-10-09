// QA release v1.1 (atrito do agente novo A): animador de texto escrito à mão, só com saída — o SDK.md diz que
// "a hand-written animator may leave defaulted fields out". Uso: node bin/motionlabs.mjs run scripts/qa/v11-anim-handwritten.ts
import { project, scene, layer, textAnim } from '../../src/sdk';
// (R-7: `preset` não é campo de fase — o SDK agora recusa campo desconhecido com a lista dos válidos; o último caso
// confere essa recusa. Para um movimento pronto: textAnim.exitUp() / exitFade().)
const tries: [string, unknown][] = [
  ['só out', { out: { y: -1, duration: 0.5 } }],
  ['unit + out', { unit: 'word', out: { y: -1, duration: 0.5 } }],
  ['out pronto', { out: textAnim.exitUp() }],
  ['campo inexistente (deve recusar)', { out: { preset: 'up', duration: 0.5 } }],
];
for (const [label, animate] of tries) {
  try {
    project({ name: 'x', aspect: '9:16', scenes: [scene('A', 3, [layer.text('Tarefas demais?', { x: 540, y: 960, size: 100, animate: animate as never })])] });
    console.log(`✓ ${label}`);
  } catch (e) { console.log(`✗ ${label}: ${(e as Error).message.split('\n').slice(0, 3).join(' | ').slice(0, 300)}`); }
}
