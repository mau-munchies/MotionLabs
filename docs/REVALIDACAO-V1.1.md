# Revalidação v1.1 — 09/10/2026

## Escopo e método

Renderizações novas dos clones existentes usando o motor após câmera 3D e lag. Fontes dos projetos e vídeos anteriores preservados.
Não representa uma reconstrução dos clones com todos os recursos novos, nem uma avaliação criativa às cegas.
A variante Orvo light já existente permite medir especificamente a proposta anterior com bloom/edgeGlow.

- Saídas locais (ignoradas pelo Git): exports/revalidation-20261009/.
- Inputs e hashes dos projetos: inputs.json nessa pasta.
- Régua: scripts/bench-clone.ts, modo motion, largura 640, até 30 fps, cortes automáticos, limiar 0.18.
- Cada execução gera MP4, log do render, relatório Markdown/JSON, curvas de movimento e folha lado a lado.
- Nota motion é uma combinação de movimento, quantidade, posição/escala da tinta e cortes; não é nota humana de acabamento.

## Resultados

| Clone | Motion / 10 | Movimento r | SSIM | Cenas |
|---|---:|---:|---:|---:|
| g1 | 8.88 | 0.98 | 0.90 | 2 |
| dexatel | 8.90 | 0.99 | 0.92 | 6 |
| orvo | 5.59 | 0.59 | 0.66 | 23 |
| orvo-light | 5.60 | 0.60 | 0.66 | 23 |

As notas arredondadas dos três clones são as mesmas do registro de 07/10: 8,9 / 8,9 / 5,6.
A variante light também concluiu: mesma nota arredondada (5,6), sem melhora relevante na régua. Os MP4s novos ficaram em 1920×1080, preservando FPS/duração dos projetos.
Tempos locais de render (2 páginas): G1 26,7 s; Dexatel 82,1 s; Orvo 169,8 s; Orvo light 255,8 s.

## Inspeção das folhas

- G1: enquadramento final próximo; o contorno do numeral na primeira cena ainda difere da referência.
- Dexatel: identidade e transições próximas. Cena 2 (2,88–5,72 s) continua abaixo das demais: nota 6,8, movimento r=0,56.
- Orvo: cenas doc, suggest e code usam escalas/enquadramentos diferentes. Na cena 13, a massa de tinta da referência
  ocupa mais tela; na 9, toolbar/cursor e documento não têm a mesma relação de tamanho. Luz sozinha não corrige isso.
- As folhas mostram instantes centrais; os números de movimento usam a sequência completa. Não inferir avaliação humana
  de fluidez só a partir dos quadros. Conteúdo/copy próprios do Orvo são intencionais.

## Critérios que permanecem abertos

- Os clones antigos preservados ainda contêm 15 telas em video. A nova variante orvo-clone-native.motion já substitui todas por HTML/3D; validação completa em andamento (seção abaixo).
- A variante light ainda contém 4 efeitos glow antigos, além de 2 edgeGlow e 2 bloom; não declarar migração total de luz.
- Novas peças SaaS/app e avaliação às cegas com avaliadores independentes ainda pendentes. Não reutilizar as notas anteriores como resultado desta versão.

## Próxima migração do Orvo

Criar uma variante nova e preservar os dois projetos anteriores. A fonte das telas está em projects/orvo-clone/ui/ui.html,
com funções SHOTS que dependem de t; o pipeline legado projects/orvo-clone/ui/render.mjs as transforma em WebM.
Portar o markup estático para layer.html e animar vars/keyframes. Movimentos de painel devem usar transformações 3D do motor.
Não incorporar scripts no HTML (não suportados), nem substituir vídeos por sequências de imagens para aparentar editabilidade.
Prioridade inicial: doc (18,55–20,30 s), code (35,35–37,45 s), suggest (26,75–29,25 s), que coincidem com regiões fracas da régua.
Depois migrar as outras 12 telas. Comparar enquadramento e movimento em vários instantes de cada tomada e repetir bench-clone.

## Migração para HTML e 3D nativos

Variante: projects/orvo-clone-native.motion. Gerador local: projects/orvo-clone/build-native.ts.
Todos os 15 vídeos de tela foram substituídos por 27 camadas HTML (incluindo estados de interface).
Não há camadas video, assets de vídeo, scripts nas telas ou sequências de imagens. Estrutura/hash em native-structure.json.
Os projetos anteriores foram preservados. A fonte das telas continua sendo o conteúdo próprio de Orvo em ui/ui.html.

- CSS e motor têm sentidos opostos de z: os ângulos X/Y foram invertidos na conversão. Perspectiva 1600.
- Padding de 150 px mantém sombras e halos. Figtree 700 foi adicionada às fontes do projeto.
- Números dos estilos viram vars animáveis; alterações de estrutura viram estados na timeline. Digitação revela spans.
- Movimentos externos viram keyframes 3D. A amostragem segue os 30 fps da composição original; não promete reconstruir curvas contínuas exatas entre os quadros.
- Toggle usa uma composição intermediária para aplicar o bloom no espaço da tela, depois da perspectiva.
- Markup e keyframes são editáveis, mas os nomes numéricos de vars e múltiplos estados são menos convenientes que uma composição desenhada manualmente com controles semânticos.

QA parcial (9 telas): 14 tempos × 3 páginas novas, incluindo ordem inversa, sem diferenças de pixels; benchmark 5,6/10.
Render parcial: 364,3 s contra 255,8 s do clone light, nesta máquina e execução. HTML/3D trouxe custo adicional.
As folhas comparativas first/more/interactive e o ajuste toggle foram inspecionados.

QA final das 15 telas em andamento: orvo-native-complete.mp4, relatório e teste de 32 tempos × 3 páginas.
Não confundir esta migração estrutural com melhora de fidelidade: enquadramento/movimento foram preservados e ainda precisam de refinamento frente à referência.
