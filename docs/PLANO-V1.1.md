# Plano v1.1 — qualidade de motion

Origem: os testes de clonagem (g1, Dexatel, Orvo/teste3) mostraram onde o motor fica abaixo de um motion premium:
3D (painéis em perspectiva precisaram de renderizador externo), luz/VFX (o `glow` é só um desfoque somado), fluidez
(mola/bezier começam do repouso a cada trecho — sem herança de velocidade, sem bounce/elastic de verdade) e texto
(cada palavra destacada, passo de digitação ou troca de letra virava uma camada). A revalidação às cegas (7,55 × 7,2 ×
7,2) mostrou ainda que boa parte da nota perdida veio de **erros do agente**, não de falta de recurso.

Meta: média às cegas **≥ 8,5 de forma consistente** (hoje 7,55 com variação 6,75–8,35) e fidelidade de movimento
mensurável nos clones.

## Itens

| # | Item | Dono | Tamanho |
|---|---|---|---|
| 0 | **Régua:** `scripts/bench-clone.ts` — compara um clone ao original cena a cena (SSIM por janela + curvas de movimento de blobs/caixas de tinta); nota por cena e total; roda nos clones g1, Dexatel, Orvo (`projects/*`, fora do repo) | QA | P |
| 1 | **Fluidez:** velocidade contínua entre keyframes (`continuous` no keyframe, herda a tangente do trecho anterior; mola que parte com a velocidade de chegada); easings `backOut(s)`, `elastic(amp, period)`, `bounce(n)`; follow-through/atraso para filhos (`lag` no parent); motion blur automático em movimento rápido (`settings.autoMotionBlur`); posição subpixel garantida em texto/vetor | PrincipalDev | P–M |
| 2 | **Luz e VFX:** efeito `bloom` (limiar, várias escalas, cor, em float linear); `edgeGlow` (contorno luminoso de formas/vetores/texto); `sheen` (faixa de luz que varre a camada, animável); camada/receita "mancha de luz" (gradiente suave, sem precisar de blur); blend `add` em luz linear | dev3 | M |
| 3 | **Texto vivo:** texto rico (`spans`: cor/peso/estilo por trecho na mesma camada); animadores `typewriter` (com cursor), `scramble` (decodifica, semente), `swap` (troca de palavra); âncora pela tinta real e alinhamento à esquerda de verdade | dev2 | M |
| 4A | **Planos 3D:** `rotationX/rotationY/z` em camadas e grupos, `perspective` na cena/comp, câmera 3D (fov, dolly, órbita), ordenação por profundidade; render por malha de triângulos afins (Canvas 2D, determinístico) | PrincipalDev (desenho com o Mau antes) | M–G |
| 4B | **Modelos 3D:** camada `model` (GLB/OBJ+MTL) com luzes/ambiente — internaliza o render three.js feito à mão no ad do Grail | depois | G |
| 5 | **Camada de interface:** HTML/CSS em função do tempo, determinística, desenhada no render-page; vai para plano 3D com o 4A | depois do 4A | M |
| 6 | **Receitas com as novas features por padrão:** painel 3D com luz de borda, título com sheen, CTA com bounce, troca de palavra, digitação no prompt — o agente usa sem inventar | dev2/dev3 ao fim de 2–3 | P |
| 7 | **Variação do agente:** lint/crítico para os erros que custaram nota — o que o briefing pede no gancho aparece no gancho; números coerentes entre cenas; cursor de mouse em 9:16; último quadro completo/sem esmaecer | dev2 (depois do 3) | P |

## Etapas e critérios

1. **0 + 1 + 3 + 7** — a régua passa a valer; curva de movimento do clone Orvo cola no original nas cenas de pílula/logo;
   cenas tipográficas do Orvo com 1 camada cada; lint pega os 4 erros do app da revalidação.
2. **2 + 6** — cenas "Introducing", toggle e painéis do Orvo sem círculos desfocados empilhados.
3. **4A + 5** — clone Orvo refeito sem nenhum vídeo pré-renderizado de tela.
4. **4B**.

Ao fim de cada etapa: refazer saas e app (mesmos briefings, agente novo, só a documentação) e julgar às cegas com os
2 avaliadores; rodar `bench-clone` nos 3 clones. Regras de sempre: o quadro depende só de (projeto, tempo);
`regress check` com 0 diferentes; schema mudou → `npm run schema`.

## Registro
- 07/10 — plano aprovado pelo Mau ("inclua e comece"); etapa 1 iniciada.
- 07/10 — item 1 (fluidez) pronto: back/elastic/bounce, keyframe contínuo, mola com velocidade herdada, autoMotionBlur. regress 0 diferentes.
- 07/10 — item 0 (régua) pronto: `scripts/bench-clone.ts`. **Notas de base** (o "antes" da etapa 1), configuração
  padrão (modo motion, 640 px, ≤ 30 fps, cortes automáticos, limiar 0,18):

  | Par | motion | full | Cenas | Cortes achados | Movimento r | SSIM |
  |---|---|---|---|---|---|---|
  | g1 (vinheta × `projects/g1-vinheta/replica.mp4`) | **8,9** | 9,0 | 2 | 1/1 | 0,98 | 0,90 |
  | Dexatel (teste2 × `projects/dexatel-teste2/replica.mp4`) | **8,9** | 9,1 | 6 | 5/5 | 0,99 | 0,92 |
  | Orvo (teste3 × `projects/orvo-clone/orvo-clone.mp4`) | **5,6** | 5,6 | 23 | 22/22 (6 só por movimento) | 0,59 | 0,66 |

  Piores cenas do Orvo: 6 (18,5–20,2 s, rolagem do documento) 3,0, sem movimento correspondente; 13 (35,4–37,4 s,
  código) 3,8, fora de fase; 9 (24,9–29,4 s, painel de edição) 4,1, tinta deslocada/escala 3,3×. Controles: original ×
  ele mesmo = 10,0; vídeos sem relação = 2,6–3,0. Compare sempre com a mesma configuração (em 320 px/15 fps o g1 acha
  um corte a mais e cai para 8,2). Na CLI, as flags próprias do script vão depois de `--`
  (`motionlabs run scripts/bench-clone.ts orig.mp4 clone.mp4 --out rel.md -- --mode full`).

- 08/10 — continuação Codex: controles de planos 3D no editor + perspectiva e autoMotionBlur nas configurações;
  blur 3D por amostras já projetadas (pais/câmera/HTML), blend add linear; integração da referência do SDK corrigida.
  Ainda pendentes: geometria de seleção 3D no preview, câmera 3D completa, lag no parenting e revalidação visual dos briefings/clones.
- Validação da entrega 08/10: typecheck limpo, 1067 unitários e 58 e2e aprovados; regressão 505/0/0, sem regravar baseline.
- 08/10 — seleção em perspectiva no preview: contorno, clique por profundidade, arraste sob pais/câmera, escala e
  rotação no plano local; gesto reversível em um undo. Caneta/vértices e controles de trajetória 3D continuam pendentes.
- Validação da seleção 3D: typecheck limpo; 1070 unitários e 61 e2e aprovados; 505 quadros idênticos, sem ausências.

- 08/10 — caneta, vértices/tangentes e motionPath integrados à perspectiva, com grupos vetoriais animados, pais e
  câmera. Alças de trajetória mantêm o comprimento oposto durante o gesto. Cursor 3D continua pendente.
- Validação da edição de caminhos 3D: typecheck limpo, 1070 unitários e 65 e2e aprovados; regressão 505/0/0.

- 08/10 — cursor 3D: trajetória e clique no plano, sem translação/aperto duplicados nem corte da onda; controles
  e arraste sob pais/câmera integrados. Próximos: câmera 3D completa, lag e revalidações.
- Validação do cursor 3D: typecheck limpo, 1072 unitários, regressão 505/0/0; e2e 68 aprovados na execução completa
  + SVG aprovado na repetição isolada (timeout inicial), totalizando os 69 casos verificados.

- 08/10 — câmera 3D implementada: órbita/dolly/FOV, alvo x/y/z, paralaxe/HUD, profundidade, blur e editor/SDK.
  Preserva câmera 2D como padrão; schema expandido. Pendentes: lag e revalidações dos briefings/clones.

- 09/10 — câmera 3D aprovada: 73 e2e, 1077 unitários, regressão 505/0/0. Lag no parenting implementado
  no motor 2D/3D, SDK e editor; validação completa em andamento. Revalidações de qualidade ainda pendentes.
- 09/10 — lag aprovado: 75/75 e2e, 1083 casos unitários distintos aprovados (suíte + caso adicional),
  regressão 505/0/0. Studio local atualizado. Próxima etapa: revalidação visual e benchmark dos clones.
