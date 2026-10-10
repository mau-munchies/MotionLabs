import { useRef, useState } from 'react';
import { Button } from './Button';
import { IconButton } from './IconButton';
import { Menu } from './Menu';
import { Popover } from './Popover';
import { Tabs } from './Tabs';
import { Toggle } from './Toggle';
import { NumberField } from './NumberField';
import { dialog } from './Dialog';
import { toast } from './Toast';
import { useTheme } from '../theme';
/** Development-only interaction gallery, loaded lazily by main.tsx. */
export function Kit() {
  const [tab, setTab] = useState('design'), [on, setOn] = useState(false), [value, setValue] = useState(10);
  const [result, setResult] = useState(''), [pop, setPop] = useState(false), anchor = useRef<HTMLButtonElement>(null);
  const { toggleTheme } = useTheme();
  return <main className="ui-kit" aria-label="Componentes do Studio"><h1>Motionlabs · Componentes</h1>
    <Button onClick={toggleTheme}>Trocar tema</Button>
    <section><h2>Botões e menus</h2><div className="row">
      <Button variant="primary">Primário</Button><Button>Secundário</Button><Button variant="danger">Perigo</Button>
      <IconButton icon="capture" aria-label="Capturar quadro" shortcut="Ctrl+Shift+C" />
      <IconButton icon="save" aria-label="Salvamento indisponível" disabled />
      <Menu label="Ações" items={[{ heading: 'Projeto' }, { label: 'Abrir', onSelect: () => setResult('abrir') }, { label: 'Indisponível', disabled: true, onSelect: () => {} }, { label: 'Duplicar', onSelect: () => setResult('duplicar') }, { separator: true }, { label: 'Excluir', danger: true, onSelect: () => setResult('excluir') }]} />
      <Button ref={anchor} onClick={() => setPop(!pop)}>Ajustes</Button>
      {pop && <Popover anchor={anchor} label="Ajustes" onClose={() => setPop(false)}><label>Intensidade<input defaultValue="50" /></label></Popover>}
    </div></section>
    <section><h2>Campos e abas</h2><Tabs label="Inspector" value={tab} onChange={setTab} items={[{ value: 'design', label: 'Design', content: <p>Propriedades de design</p> }, { value: 'animation', label: 'Animação', content: <p>Propriedades de animação</p> }]} />
      <Toggle checked={on} onChange={setOn}>Ativar efeito</Toggle><Toggle segmented checked={on} onChange={setOn}>Segmentado</Toggle>
      <NumberField label="Valor" value={value} onChange={setValue} testId="kit-number" /><output data-testid="kit-value">{value}</output>
    </section>
    <section><h2>Diálogos e avisos</h2><div className="row">
      <Button onClick={async () => { const v = await dialog.prompt({ title: 'Nome', initialValue: 'Projeto', validate: v => v ? undefined : 'Digite um nome.' }); setResult(v ?? 'cancelado'); }}>Pedir nome</Button>
      <Button onClick={async () => setResult(String(await dialog.confirm({ title: 'Excluir item?', destructive: true, message: 'Confirme a exclusão.', confirmLabel: 'Excluir' })))}>Confirmar exclusão</Button>
      <Button onClick={() => void dialog.alert({ title: 'Informação', message: 'Um aviso do Studio.' })}>Informação</Button>
      <Button onClick={() => toast('Quadro capturado', 'ok')}>Aviso temporário</Button>
      <Button onClick={() => toast('Falha de teste', 'error', { label: 'Tentar de novo', run: () => setResult('tentou') })}>Aviso de erro</Button>
    </div><output data-testid="kit-result">{result}</output></section>
  </main>;
}
