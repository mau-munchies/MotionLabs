// Recusas do MCP com motivo e dica: o agente lê "Recusado (<tipo>): <motivo>\n→ <o que fazer>" e, em structuredContent,
// { ok: false, kind, reason, hint } para decidir sem interpretar texto livre.
import { formatChanges } from '../src/model/projectDiff';
import { ConflictError } from '../src/node/io';
import type { RenderFailure } from '../src/node/renderFailure';

export type RefusalKind = 'invalid' | 'conflict' | 'not_found' | 'no_change' | 'unknown_name' | 'missing_tool' | 'render_failed';

const HINTS: Record<RefusalKind, string> = {
  invalid: 'corrija o que a mensagem aponta e tente de novo',
  conflict: 'leia de novo (project_read), preserve o que a pessoa mudou e grave com a versão nova',
  not_found: 'confira o caminho do projeto (dir)',
  no_change: 'nada a gravar: confira se o pedido já está no projeto',
  unknown_name: 'confira o nome na lista da ferramenta de busca e tente de novo',
  missing_tool: 'essa ferramenta não está disponível aqui; use outra do servidor',
  render_failed: 'siga a ação indicada e renderize de novo',
};

export function refuse(kind: RefusalKind, reason: string, hint: string = HINTS[kind]) {
  return {
    content: [{ type: 'text' as const, text: `Recusado (${kind}): ${reason}\n→ ${hint}` }],
    structuredContent: { ok: false as const, kind, reason, hint },
    isError: true as const,
  };
}

/** Recusa de um render que falhou: `code` em structuredContent para o agente decidir sem ler o texto. */
export function refuseRender(f: RenderFailure) {
  const r = refuse('render_failed', `${f.code} — ${f.phrase}`, f.action);
  // o trecho do log só ajuda quando o motivo não é conhecido
  const detail = f.code === 'unknown' || f.code === 'encoder_missing' ? `\n${f.detail}` : '';
  return {
    ...r,
    content: [{ type: 'text' as const, text: `${r.content[0].text}${detail}` }],
    structuredContent: { ...r.structuredContent, code: f.code },
  };
}

/** Mapeia uma exceção das ferramentas para a recusa que o agente recebe. */
export function refusalFromError(e: unknown): ReturnType<typeof refuse> {
  const message = (e instanceof Error ? e.message : String(e)).replace(/^Erro:\s*/, '');
  if (e instanceof ConflictError) {
    return refuse('conflict', e.changes ? `${message}\nO que mudou desde a sua leitura:\n${formatChanges(e.changes)}` : message);
  }
  if (/ENOENT|project\.json não encontrado|projeto não encontrado/i.test(message)) return refuse('not_found', message);
  // ProjectError, RecipeError, EditError e qualquer outra exceção: a mensagem já diz o que corrigir
  return refuse('invalid', message);
}
