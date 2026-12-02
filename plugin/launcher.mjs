// Entrada do pacote do plugin (vira bin/motionlabs.mjs). Sintaxe simples de propósito: um Node antigo precisa
// conseguir ler este arquivo para explicar o problema em vez de falhar com um erro de sintaxe.
var minimo = [20, 11];
var partes = String(process.versions.node).split('.');
var maior = parseInt(partes[0], 10);
var menor = parseInt(partes[1], 10);
if (maior < minimo[0] || (maior === minimo[0] && menor < minimo[1])) {
  process.stderr.write(
    'Motionlabs precisa do Node ' + minimo.join('.') + ' ou mais novo (encontrado ' + process.versions.node + '). ' +
      'Atualize o Node e reabra o Claude Code.\n',
  );
  process.exit(1);
}

var comando = process.argv[2];
var indisponiveis = ['run', 'studio', 'serve', 'setup'];
if (indisponiveis.indexOf(comando) !== -1) {
  process.stderr.write('motionlabs ' + comando + ': não disponível no plugin; use as ferramentas MCP\n');
  process.exit(1);
}

// Uma pasta de marketplace local é carregada no lugar, sem `npm ci`: sem o playwright o servidor cairia com um erro
// obscuro. Só os comandos que renderizam precisam dele (help, doctor, guide… funcionam sem).
var precisaPlaywright = ['mcp', 'render', 'stills', 'review', 'storyboard'];
if (precisaPlaywright.indexOf(comando) === -1) {
  import('../dist/cli/index.mjs');
} else {
  import('node:module').then(function (m) {
    try {
      m.createRequire(import.meta.url).resolve('playwright/package.json');
    } catch (e) {
      var pasta = String(process.argv[1]).replace(/[\\/]bin[\\/][^\\/]*$/, '');
      process.stderr.write('faltam as dependências do plugin: rode `npm ci --ignore-scripts` em ' + pasta + ' e reabra o Claude Code.\n');
      process.exit(1);
    }
    return import('../dist/cli/index.mjs');
  });
}
