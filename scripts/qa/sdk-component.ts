// QA: exemplos do JSDoc de src/sdk/components.ts ao pé da letra + armadilhas de defineComponent.
// Uso: node bin/motionlabs.mjs run scripts/qa/sdk-component.ts
import { defineComponent, layer, project, scene } from '../../src/sdk';
import { writeProject } from '../../src/node';

const results: string[] = [];
const attempt = <T>(label: string, f: () => T): T | null => {
  try { const r = f(); results.push(`✓ ${label}`); return r; } catch (e) { results.push(`✗ ${label}: ${(e as Error).message.slice(0, 240)}`); return null; }
};

// 1) exemplo do JSDoc (linhas 5–15), sem mudar nada
const docInstance = attempt('JSDoc: layer.component(\'lowerThird\', {title, subtitle})', () => layer.component('lowerThird', { x: 540, y: 1500, params: { title: 'Ana Souza', subtitle: 'Designer' } }));
const tag = attempt('JSDoc: defineComponent(\'meu.selo\', …)', () => defineComponent('meu.selo', {
  width: 400, height: 140, duration: 2, protectIn: 0.5, protectOut: 0.4,
  params: { text: { type: 'string', default: 'NOVO' }, color: { type: 'color', default: '#FBC751' } },
  layers: [
    layer.rect({ x: 200, y: 70, width: 380, height: 120, radius: 60, color: '{{params.color}}' } as never),
    layer.text('{{params.text}}', { x: 200, y: 70, size: 64, color: '#14213D' } as never),
  ],
}));
if (docInstance) attempt('JSDoc: project com lowerThird', () => project({ name: 'doc', aspect: '9:16', scenes: [scene('A', 3, [docInstance])] }));

// 2) nome real do built-in
const lt = attempt('layer.component(\'lower-third\', {name, role})', () => layer.component('lower-third', { x: 540, y: 1500, params: { name: 'Ana Souza', role: 'Designer' } }));

// 3) armadilhas
attempt('ERRO esperado: placeholder não declarado', () => defineComponent('qa.x', { width: 100, height: 100, duration: 1, layers: [layer.text('{{params.nada}}', {} as never)] }));
attempt('ERRO esperado: protect > duração', () => defineComponent('qa.y', { width: 100, height: 100, duration: 1, protectIn: 1, protectOut: 1, layers: [layer.rect({ width: 10, height: 10 } as never)] }));
attempt('ERRO esperado?: componente que se inclui', () => defineComponent('qa.self', { width: 100, height: 100, duration: 1, layers: [layer.component('qa.self', { width: 50, height: 50 } as never)] }));
attempt('ERRO esperado: instância com param de tipo errado → project()', () => project({ name: 'x', aspect: '9:16', components: tag ? [tag] : [], scenes: [scene('A', 2, [layer.component(tag!, { params: { text: 42 } })])] }));
attempt('ERRO esperado: instância de def não listada → project()', () => project({ name: 'x', aspect: '9:16', scenes: [scene('A', 2, [layer.component(tag!, {})])] }));

if (tag && lt) {
  const p = attempt('project com meu.selo + lower-third', () => project({ name: 'qa sdk comp', aspect: '9:16', components: [tag], scenes: [scene('A', 4, [layer.component(tag, { x: 540, y: 400, params: { text: 'OFERTA' } }), lt])] }));
  if (p) { writeProject('projects/qa-sdk-comp.motion', p); results.push('gravado em projects/qa-sdk-comp.motion'); }
}
console.log(results.join('\n'));
