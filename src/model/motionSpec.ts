/**
 * Spec de movimento declarativa (`motion-spec.json`, opcional, na pasta do projeto): o que o diretor pede do filme, em
 * itens que o lint confere. Fica fora do project.json (o schema do projeto não muda) e pode ser escrita antes de o
 * projeto existir. Puro: só o formato e a leitura; quem confere é `checkMotionSpec` (src/node/lint.ts).
 *
 * Tempos em segundos do FILME. Cada item tem `id?`, `why?` e EXATAMENTE uma destas chaves:
 *   appearsBy     { layer, t }                  a camada está inteira em cena até t
 *   before        { layer, other }              a camada aparece antes da outra
 *   staysInFrame  { layer, start?, end? }       a caixa da camada não sai do quadro (padrão: a janela em que ela está ativa)
 *   keepsMoving   { start, end, layer?, maxStill? = 1 }   nenhum vão parado maior que maxStill s em [start, end]
 */
import { z } from 'zod';

const KINDS = ['appearsBy', 'before', 'staysInFrame', 'keepsMoving'] as const;
export type SpecKind = (typeof KINDS)[number];

const Time = z.number().finite().min(0);
const Layer = z.string().min(1);

export const SpecCheckSchema = z
  .strictObject({
    id: z.string().min(1).optional(),
    why: z.string().optional(),
    appearsBy: z.strictObject({ layer: Layer, t: Time }).optional(),
    before: z.strictObject({ layer: Layer, other: Layer }).optional(),
    staysInFrame: z.strictObject({ layer: Layer, start: Time.optional(), end: Time.optional() }).optional(),
    keepsMoving: z
      .strictObject({ start: Time, end: Time, layer: Layer.optional(), maxStill: z.number().finite().positive().default(1) })
      .refine((k) => k.end > k.start, { message: 'end precisa ser maior que start', path: ['end'] })
      .optional(),
  })
  .refine((c) => KINDS.filter((k) => c[k] !== undefined).length === 1, {
    message: 'cada item leva exatamente uma destas chaves: appearsBy, before, staysInFrame ou keepsMoving',
  });

export const MotionSpecSchema = z.object({ checks: z.array(SpecCheckSchema).max(50) });
export type MotionSpec = z.infer<typeof MotionSpecSchema>;
export type SpecCheck = z.infer<typeof SpecCheckSchema>;

export type SpecState = 'pass' | 'fail' | 'unverified';
export interface SpecResult {
  id: string;
  kind: string;
  state: SpecState;
  detail: string;
  fix?: string;
  /** segundos do filme a que o detalhe se refere (quando a camada aparece, onde sai do quadro, onde o vão começa) */
  time?: number;
}

/** o tipo do item (a chave que ele usa) */
export function specKind(check: SpecCheck): SpecKind {
  return KINDS.find((k) => check[k] !== undefined) ?? 'appearsBy';
}

/** o `id` do item, ou `<tipo> <camada>` */
export function specId(check: SpecCheck): string {
  if (check.id) return check.id;
  const kind = specKind(check);
  const c = check[kind] as { layer?: string } | undefined;
  return c?.layer ? `${kind} ${c.layer}` : kind;
}

/** a mensagem do zod em pt-BR curto: `checks[0].appearsBy.t: falta` */
function describe(issue: z.core.$ZodIssue): string {
  const where = issue.path.map((p) => (typeof p === 'number' ? `[${p}]` : `.${String(p)}`)).join('').replace(/^\./, '');
  let what: string;
  if (issue.code === 'invalid_type') what = /received undefined/.test(issue.message) ? 'falta' : `tipo errado (esperado ${issue.expected})`;
  else if (issue.code === 'unrecognized_keys') what = `chave desconhecida: ${issue.keys.join(', ')}`;
  else if (issue.code === 'too_big') what = `no máximo ${String(issue.maximum)}`;
  else if (issue.code === 'too_small') what = `no mínimo ${String(issue.minimum)}`;
  else if (issue.code === 'custom') what = issue.message;
  else what = 'valor inválido';
  return where ? `${where}: ${what}` : what;
}

/** lê o conteúdo de um motion-spec.json já decodificado */
export function parseMotionSpec(json: unknown): { spec: MotionSpec } | { error: string } {
  const r = MotionSpecSchema.safeParse(json);
  if (r.success) return { spec: r.data };
  return { error: describe(r.error.issues[0]) };
}
