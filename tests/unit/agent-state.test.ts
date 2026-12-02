import { beforeEach, describe, expect, it } from 'vitest';
import { cursorTarget, deriveAgentState, mergeEvents, openCalls, type ActivityEvent, type ActivityKind, type ActivityTarget } from '../../src/model/agentActivity';
import { resolveLayerId, useAgentActivity } from '../../src/editor/agentActivity';
import { layer, project, scene } from '../../src/sdk';

const now = 10_000_000;

function ev(kind: ActivityKind, phase: 'start' | 'end', agoMs: number, call: string, target?: ActivityTarget, extra: Partial<ActivityEvent> = {}): ActivityEvent {
  return { at: new Date(now - agoMs).toISOString(), call, tool: `${kind}_tool`, kind, phase, ...(target ? { target } : {}), ...extra };
}

describe('deriveAgentState', () => {
  it('sem eventos: idle', () => expect(deriveAgentState([], now).state).toBe('idle'));
  it('escrita aberta há 1 s: writing', () => expect(deriveAgentState([ev('write', 'start', 1_000, 'a')], now).state).toBe('writing'));
  it('start órfão de escrita: conta até 30 s', () => {
    expect(deriveAgentState([ev('write', 'start', 29_000, 'a')], now).state).toBe('writing');
    expect(deriveAgentState([ev('write', 'start', 31_000, 'a')], now).state).toBe('idle');
  });
  it('start órfão de render: conta até 15 min', () => {
    expect(deriveAgentState([ev('render', 'start', 14 * 60_000, 'a')], now).state).toBe('rendering');
    expect(deriveAgentState([ev('render', 'start', 16 * 60_000, 'a')], now).state).toBe('idle');
  });
  it('depois do end: ocupado por 8 s', () => {
    expect(deriveAgentState([ev('read', 'start', 7_500, 'a'), ev('read', 'end', 7_000, 'a')], now).state).toBe('reading');
    expect(deriveAgentState([ev('read', 'start', 9_500, 'a'), ev('read', 'end', 9_000, 'a')], now).state).toBe('idle');
    expect(deriveAgentState([ev('write', 'start', 3_000, 'a'), ev('write', 'end', 2_000, 'a')], now).state).toBe('writing');
  });
  it('escrita aberta ganha de leitura aberta; pergunta vira reading', () => {
    expect(deriveAgentState([ev('read', 'start', 2_000, 'a'), ev('write', 'start', 1_000, 'b')], now).state).toBe('writing');
    expect(deriveAgentState([ev('ask', 'start', 10_000, 'a')], now).state).toBe('reading');
  });
  it('render aberto ganha de leitura aberta, perde para escrita aberta', () => {
    expect(deriveAgentState([ev('read', 'start', 2_000, 'a'), ev('render', 'start', 3_000, 'b')], now).state).toBe('rendering');
    expect(deriveAgentState([ev('render', 'start', 3_000, 'a'), ev('write', 'start', 2_000, 'b')], now).state).toBe('writing');
  });
  it('end órfão (sem start, como no project_create): conta pelo kind por 8 s e não abre chamada', () => {
    expect(deriveAgentState([ev('write', 'end', 2_000, 'o')], now).state).toBe('writing');
    expect(deriveAgentState([ev('write', 'end', 9_000, 'o')], now).state).toBe('idle');
    expect(openCalls([ev('write', 'end', 2_000, 'o')], now)).toEqual([]);
  });
  it('chamada fechada não fica aberta, mesmo se o end vier antes na lista', () => {
    expect(openCalls([ev('write', 'end', 1_000, 'a'), ev('write', 'start', 2_000, 'a')], now)).toEqual([]);
  });
  it('sessionOpen até 120 s sem evento', () => {
    expect(deriveAgentState([ev('read', 'end', 119_000, 'a')], now).sessionOpen).toBe(true);
    expect(deriveAgentState([ev('read', 'end', 121_000, 'a')], now).sessionOpen).toBe(false);
  });
  it('lastAt e target: o do evento mais novo que tem alvo (no end vale o do end)', () => {
    const a = { layerId: 'x' };
    const b = { layerId: 'y' };
    const events = [ev('write', 'start', 3_000, 'a', a), ev('write', 'end', 2_000, 'a', b), ev('read', 'start', 1_000, 'c')];
    const d = deriveAgentState(events, now);
    expect(d.target).toEqual(b);
    expect(d.lastAt).toBe(now - 1_000);
    expect(deriveAgentState([], now)).toMatchObject({ target: null, lastAt: null, sessionOpen: false });
  });
});

describe('cursorTarget', () => {
  it('aberto mostra, some 1,5 s depois do end, sem layerId não mostra', () => {
    const t = { layerId: 't1' };
    expect(cursorTarget([ev('write', 'start', 500, 'a', t)], now)).toEqual(t);
    expect(cursorTarget([ev('write', 'start', 3_000, 'a', t), ev('write', 'end', 1_400, 'a', t)], now)).toEqual(t);
    expect(cursorTarget([ev('write', 'start', 3_000, 'a', t), ev('write', 'end', 1_600, 'a', t)], now)).toBeNull();
    expect(cursorTarget([ev('write', 'start', 500, 'a', { sceneIndex: 0 })], now)).toBeNull();
  });
  it('start órfão velho não mostra; end órfão recente mostra', () => {
    const t = { layerId: 't1' };
    expect(cursorTarget([ev('write', 'start', 31_000, 'a', t)], now)).toBeNull();
    expect(cursorTarget([ev('write', 'end', 1_000, 'o', t)], now)).toEqual(t);
  });
  it('vale o evento mais novo com layerId', () => {
    const events = [ev('write', 'start', 900, 'a', { layerId: 'old' }), ev('write', 'start', 400, 'b', { layerId: 'new' })];
    expect(cursorTarget(events, now)).toEqual({ layerId: 'new' });
  });
});

describe('mergeEvents', () => {
  it('o mesmo lote duas vezes não dobra', () => {
    const batch = [ev('read', 'start', 2_000, 'a'), ev('read', 'end', 1_000, 'a')];
    expect(mergeEvents(mergeEvents([], batch), batch)).toHaveLength(2);
  });
  it('ordena por at e guarda as últimas 500', () => {
    expect(mergeEvents([ev('read', 'end', 1_000, 'a')], [ev('read', 'start', 2_000, 'a')]).map((e) => e.phase)).toEqual(['start', 'end']);
    const many = Array.from({ length: 600 }, (_, i) => ev('read', 'start', 600_000 - i * 1_000, `c${i}`));
    const merged = mergeEvents([], many);
    expect(merged).toHaveLength(500);
    expect(merged[0].call).toBe('c100');
    expect(merged[499].call).toBe('c599');
  });
});

describe('resolveLayerId', () => {
  const p = project({ name: 'p', scenes: [scene('a', 4, [layer.rect({ id: 'r1', name: 'Fundo', width: 10, height: 10 })]), scene('b', 4, [layer.rect({ id: 'r2', name: 'Fundo', width: 10, height: 10 })])] });
  it('por id; senão por nome (preferindo a cena indicada); senão null', () => {
    expect(resolveLayerId(p, { layerId: 'r2' })).toBe('r2');
    expect(resolveLayerId(p, { layerName: 'Fundo' })).toBe('r1');
    expect(resolveLayerId(p, { layerName: 'Fundo', sceneIndex: 1 })).toBe('r2');
    expect(resolveLayerId(p, { layerId: 'sumiu', layerName: 'Fundo', sceneId: p.scenes[1].id })).toBe('r2');
    expect(resolveLayerId(p, { layerId: 'sumiu' })).toBeNull();
    expect(resolveLayerId(p, { sceneIndex: 0 })).toBeNull();
    expect(resolveLayerId(p, null)).toBeNull();
  });
});

describe('useAgentActivity', () => {
  const store = () => useAgentActivity.getState();
  beforeEach(() => store().reset('/proj'));

  it('ingest deriva estado, cursor e fases; recompute depois do prazo volta a idle', () => {
    store().ingest([ev('write', 'start', 500, 'a', { layerId: 'L' })], now);
    expect(store()).toMatchObject({ agentState: 'writing', sessionOpen: true, cursor: { layerId: 'L' } });
    expect(store().phases).toHaveLength(1);
    expect(store().phases[0]).toMatchObject({ kind: 'write', open: true });
    store().recompute(now + 40_000);
    expect(store()).toMatchObject({ agentState: 'idle', cursor: null, sessionOpen: true });
    store().recompute(now + 200_000);
    expect(store()).toMatchObject({ sessionOpen: false, phases: [] });
  });

  it('reset limpa tudo e guarda a pasta', () => {
    store().ingest([ev('read', 'end', 100, 'a')], now);
    store().reset('/outra');
    expect(store()).toMatchObject({ dir: '/outra', events: [], agentState: 'idle', lastAt: null, phases: [] });
  });

  it('o mesmo lote duas vezes não dobra', () => {
    const batch = [ev('read', 'start', 200, 'a'), ev('read', 'end', 100, 'a')];
    store().ingest(batch, now);
    store().ingest(batch, now);
    expect(store().events).toHaveLength(2);
  });

  it('markArriving: alvos da escrita mais nova, resolvidos; um end de escrita logo depois soma os dele', async () => {
    const { useEditor } = await import('../../src/state/store');
    const p = project({ name: 'p', scenes: [scene('a', 4, [layer.rect({ id: 'r1', name: 'A', width: 1, height: 1 }), layer.rect({ id: 'r2', name: 'B', width: 1, height: 1 })])] });
    useEditor.setState({ project: p });
    store().ingest([ev('write', 'start', 300, 'w', { layerId: 'r1' })], now);
    store().markArriving(now);
    expect(store().arriving).toEqual({ ids: ['r1'], until: now + 1_500 });
    store().ingest([ev('write', 'end', 100, 'w', { layerId: 'r1' }, { targets: [{ layerId: 'r1' }, { layerName: 'B' }, { layerId: 'nao-existe' }] })], now + 500);
    expect(store().arriving.ids.sort()).toEqual(['r1', 'r2']);
    expect(store().arriving.until).toBe(now + 1_500);
  });

  it('markArriving: escrita de mais de 10 s atrás (gravação sem atividade, ex. CLI) não marca nada', async () => {
    const { useEditor } = await import('../../src/state/store');
    useEditor.setState({ project: project({ name: 'p', scenes: [scene('a', 4, [layer.rect({ id: 'r1', width: 1, height: 1 })])] }) });
    store().ingest([ev('write', 'start', 3_600_000, 'w', { layerId: 'r1' }), ev('write', 'end', 3_599_000, 'w', { layerId: 'r1' })], now);
    store().markArriving(now);
    expect(store().arriving.ids).toEqual([]);
    expect(store().arriving.until).toBe(0);
    store().reset(null);
    store().ingest([ev('write', 'start', 9_000, 'w2', { layerId: 'r1' })], now);
    store().markArriving(now);
    expect(store().arriving.ids).toEqual(['r1']);
  });

  it('end de escrita 1 s depois do markArriving já não soma', async () => {
    const { useEditor } = await import('../../src/state/store');
    useEditor.setState({ project: project({ name: 'p', scenes: [scene('a', 4, [layer.rect({ id: 'r1', width: 1, height: 1 }), layer.rect({ id: 'r2', width: 1, height: 1 })])] }) });
    store().ingest([ev('write', 'start', 300, 'w', { layerId: 'r1' })], now);
    store().markArriving(now);
    store().ingest([ev('write', 'end', 0, 'w', { layerId: 'r2' })], now + 1_200);
    expect(store().arriving.ids).toEqual(['r1']);
  });
});
