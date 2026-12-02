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

import('../dist/cli/index.mjs');
