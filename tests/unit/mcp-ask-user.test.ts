// ask_user: cartão de perguntas no Studio, espera pela resposta, caminho seguro, recusas com dica, modo HTTP.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { afterEach, describe, expect, it } from 'vitest';
import { buildMcpServer } from '../../mcp/server';
import { writeProject } from '../../src/node';
import { answerQuestion, dismissQuestion, readQuestions } from '../../src/node/questions';
import { layer, project, scene } from '../../src/sdk';

async function connect(http?: { root: string }) {
  const server = buildMcpServer(http ? { http } : {});
  const [a, b] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'ask-user-test', version: '1.0.0' });
  await Promise.all([server.connect(a), client.connect(b)]);
  const call = async (name: string, args: Record<string, unknown>) => {
    const r = (await client.callTool({ name, arguments: args })) as { content: { type: string; text?: string }[]; isError?: boolean };
    return { text: r.content.map((c) => c.text ?? '').join('\n'), isError: r.isError ?? false };
  };
  return { call, close: () => client.close() };
}

const roots: string[] = [];
const closers: (() => Promise<void>)[] = [];
afterEach(async () => {
  for (const c of closers.splice(0)) await c();
  for (const d of roots.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

/** projeto de 6 s com a camada "Título" (id t1) */
async function setup(http = false) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'ml-askuser-'));
  roots.push(root);
  const dir = path.join(root, 'p.motion');
  fs.mkdirSync(dir, { recursive: true });
  writeProject(dir, project({ name: 'Pergunta', scenes: [scene('a', 6, [layer.text('Olá', { id: 't1', name: 'Título', start: 0, duration: 4 })])] }));
  const { call, close } = await connect(http ? { root } : undefined);
  closers.push(close);
  return { call, dir, root };
}

const TRILHA = [{ text: 'Trilha?', options: [{ label: 'tech', recommended: true }, { label: 'lofi' }] }];
const CORES = [{ text: 'Cor?', options: [{ label: 'a' }, { label: 'b' }] }];

describe('MCP ask_user', () => {
  it('pergunta e recebe a resposta dada "pelo Studio"', async () => {
    const { call, dir } = await setup();
    setTimeout(() => { const [c] = readQuestions(dir, { status: 'aberta' }); answerQuestion(dir, c.id, { q1: { typed: 'mais calma' } }); }, 300);
    const r = await call('ask_user', { dir, wait_seconds: 5, questions: TRILHA });
    expect(r.isError).toBe(false);
    expect(r.text).toContain('1. Trilha? → outra resposta:\n   > mais calma');
  });

  it('escolha de opção: marca a recomendada', async () => {
    const { call, dir } = await setup();
    setTimeout(() => { const [c] = readQuestions(dir, { status: 'aberta' }); answerQuestion(dir, c.id, { q1: { option: 0 } }); }, 300);
    const r = await call('ask_user', { dir, wait_seconds: 5, questions: TRILHA });
    expect(r.text).toContain('1. Trilha? → "tech" (a recomendada)');
  });

  it('dispensado: caminho seguro, sem isError', async () => {
    const { call, dir } = await setup();
    setTimeout(() => dismissQuestion(dir, readQuestions(dir, { status: 'aberta' })[0].id), 300);
    const r = await call('ask_user', { dir, wait_seconds: 5, questions: TRILHA });
    expect(r.isError).toBe(false);
    expect(r.text).toMatch(/dispensou[\s\S]*Siga o caminho seguro[\s\S]*"tech"/);
  });

  it('sem wait_seconds (padrão 45 s): devolve assim que a pessoa responde, o cartão não expira', async () => {
    const { call, dir } = await setup();
    setTimeout(() => { const [c] = readQuestions(dir, { status: 'aberta' }); answerQuestion(dir, c.id, { q1: { option: 1 } }); }, 300);
    const r = await call('ask_user', { dir, questions: TRILHA });
    expect(r.isError).toBe(false);
    expect(r.text).toContain('1. Trilha? → "lofi"');
    expect(readQuestions(dir)[0].status).toBe('respondida');
  });

  it('sem resposta a tempo: expira, sem isError', async () => {
    const { call, dir } = await setup();
    const r = await call('ask_user', { dir, wait_seconds: 1, questions: TRILHA });
    expect(r.isError).toBe(false);
    expect(r.text).toMatch(/Sem resposta em 1 s[\s\S]*Siga o caminho seguro[\s\S]*"tech"/);
    expect(readQuestions(dir)[0].status).toBe('expirada');
  });

  it('wait_seconds 0 devolve como retomar; card lê a resposta depois', async () => {
    const { call, dir } = await setup();
    const r = await call('ask_user', { dir, wait_seconds: 0, questions: CORES });
    expect(r.isError).toBe(false);
    const m = r.text.match(/Para ver a resposta: ask_user \{"dir":"(.*)","card":"(qa_[0-9a-f]{8})","wait_seconds":45\}/);
    expect(m).toBeTruthy();
    expect(JSON.parse(`"${m![1]}"`)).toBe(dir);
    answerQuestion(dir, m![2], { q1: { option: 1 } });
    const again = await call('ask_user', { dir, card: m![2], wait_seconds: 0 });
    expect(again.text).toContain('1. Cor? → "b"');
  });

  it('about.layer por nome vira id e nome; camada errada sugere o nome', async () => {
    const { call, dir } = await setup();
    await call('ask_user', { dir, wait_seconds: 0, questions: [{ ...CORES[0], about: { layer: 'Título' } }] });
    expect(readQuestions(dir)[0].questions[0].about).toEqual({ layer: 't1', layerName: 'Título' });
    const bad = await call('ask_user', { dir, questions: [{ ...CORES[0], about: { layer: 'Titulo' } }] });
    expect(bad.isError).toBe(true);
    expect(bad.text).toMatch(/^Recusado \(unknown_name\): camada inexistente: Titulo — você quis dizer "Título"\?/);
  });

  it('about de tempo além da duração ou from >= to é recusado', async () => {
    const { call, dir } = await setup();
    const late = await call('ask_user', { dir, questions: [{ ...CORES[0], about: { time: 99 } }] });
    expect(late.text).toMatch(/^Recusado \(invalid\): .*duração/);
    const back = await call('ask_user', { dir, questions: [{ ...CORES[0], about: { from: 3, to: 2 } }] });
    expect(back.text).toMatch(/^Recusado \(invalid\)/);
    const over = await call('ask_user', { dir, questions: [{ ...CORES[0], about: { from: 1, to: 99 } }] });
    expect(over.text).toMatch(/^Recusado \(invalid\): .*duração/);
    expect(readQuestions(dir)).toHaveLength(0);
  });

  it('sem questions nem card, e card desconhecido, são recusados com dica', async () => {
    const { call, dir } = await setup();
    const none = await call('ask_user', { dir });
    expect(none.isError).toBe(true);
    expect(none.text).toBe('Recusado (invalid): passe questions ou card\n→ questions cria um cartão; card lê a resposta de um já enviado');
    const unknown = await call('ask_user', { dir, card: 'qa_00000000', wait_seconds: 0 });
    expect(unknown.isError).toBe(true);
    expect(unknown.text).toMatch(/^Recusado \(.*qa_00000000/);
  });

  it('limites do cartão: 1 só opção é recusada pelo esquema', async () => {
    const { call, dir } = await setup();
    const r = await call('ask_user', { dir, wait_seconds: 0, questions: [{ text: 'x', options: [{ label: 'só' }] }] });
    expect(r.isError).toBe(true);
  });

  it('modo HTTP: sem caminho absoluto', async () => {
    const { call, dir, root } = await setup(true);
    const r = await call('ask_user', { dir, wait_seconds: 0, questions: CORES });
    expect(r.isError).toBe(false);
    expect(r.text).not.toContain(root);
    expect(r.text).toContain('Para ver a resposta: ask_user {"dir":"p.motion"');
  });
});
