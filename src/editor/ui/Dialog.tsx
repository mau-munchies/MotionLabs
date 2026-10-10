import { useState, useSyncExternalStore, type ReactNode } from 'react';
import { Modal } from './Modal';
import { Button } from './Button';
type Options = { title: string; message?: ReactNode; confirmLabel?: string; destructive?: boolean };
type PromptOptions = Options & { initialValue?: string; label?: string; validate?: (s: string) => string | undefined };
type Choice = { value: string; label: string; danger?: boolean };
type Request = { id: number; options: PromptOptions; kind: 'prompt' | 'confirm' | 'alert' | 'choose'; choices?: Choice[]; resolve: (v: string | boolean | null) => void };
let serial = 0, queue: Request[] = [];
const listeners = new Set<() => void>();
const emit = () => listeners.forEach(f => f());
function ask(kind: Request['kind'], options: PromptOptions, choices?: Choice[]) { return new Promise<string | boolean | null>(resolve => { queue = [...queue, { id: ++serial, kind, options, choices, resolve }]; emit(); }); }
export const dialog = {
  confirm: (options: Options) => ask('confirm', options) as Promise<boolean>,
  prompt: (options: PromptOptions) => ask('prompt', options) as Promise<string | null>,
  alert: (options: Options) => ask('alert', options),
  choose: (options: Options, choices: Choice[]) => ask('choose', options, choices) as Promise<string | null>,
};
function ActiveDialog({ request: r }: { request: Request }) {
  const [value, setValue] = useState(r.options.initialValue ?? ''), [error, setError] = useState('');
  const finish = (v: string | boolean | null) => { queue = queue.filter(x => x.id !== r.id); emit(); r.resolve(v); };
  const cancel = () => finish(r.kind === 'confirm' ? false : null);
  const submit = () => {
    if (r.kind === 'prompt') { const err = r.options.validate?.(value.trim()); if (err) { setError(err); return; } finish(value.trim()); }
    else if (r.kind !== 'choose') finish(true);
  };
  return <Modal title={r.options.title} destructive={r.options.destructive} onClose={cancel}>
    <form onSubmit={e => { e.preventDefault(); submit(); }} data-testid="app-dialog">
      {r.options.message && <div className="ui-dialog-message">{r.options.message}</div>}
      {r.kind === 'prompt' && <label className="field"><span>{r.options.label ?? 'Nome'}</span><input data-autofocus data-testid="dialog-input" value={value} aria-invalid={!!error} aria-describedby={error ? 'dialog-error' : undefined} onChange={e => { setValue(e.target.value); setError(''); }} /></label>}
      {error && <p id="dialog-error" className="ui-field-error" role="alert">{error}</p>}
      <div className="row end">
        {r.kind !== 'alert' && <Button data-autofocus={r.kind !== 'prompt' ? true : undefined} data-testid="dialog-cancel" onClick={cancel}>Cancelar</Button>}
        {r.kind === 'choose' ? r.choices?.map(c => <Button key={c.value} data-testid={c.danger ? 'dialog-ok' : 'dialog-alternative'} variant={c.danger ? 'danger' : 'primary'} onClick={() => finish(c.value)}>{c.label}</Button>) : <Button type="submit" data-testid="dialog-ok" variant={r.options.destructive ? 'danger' : 'primary'}>{r.options.confirmLabel ?? (r.kind === 'alert' ? 'Entendi' : 'Confirmar')}</Button>}
      </div>
    </form>
  </Modal>;
}
export function DialogHost() {
  const request = useSyncExternalStore(cb => { listeners.add(cb); return () => { listeners.delete(cb); }; }, () => queue[0] ?? null);
  return request ? <ActiveDialog key={request.id} request={request} /> : null;
}
