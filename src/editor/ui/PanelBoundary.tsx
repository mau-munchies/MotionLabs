import { Component, type ReactNode } from 'react';
/** Keeps one panel's crash from blanking the whole editor; shows the error and a retry button. */
export class PanelBoundary extends Component<{ name: string; children: ReactNode }, { error: Error | null }> {
  state = { error: null as Error | null };
  static getDerivedStateFromError(error: Error) {
    return { error };
  }
  componentDidCatch(error: Error) {
    console.error(`painel ${this.props.name}:`, error);
  }
  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div className="panel-error" role="alert" data-testid={`panel-error-${this.props.name}`}>
        <strong>{this.props.name}: algo deu errado ao desenhar este painel.</strong>
        <p className="small-text">{this.state.error.message}</p>
        <p className="muted small-text">Desfaça a última alteração (Ctrl+Z) ou corrija o dado inválido; o resto do editor continua funcionando.</p>
        <button className="small" onClick={() => this.setState({ error: null })}>Tentar de novo</button>
      </div>
    );
  }
}

