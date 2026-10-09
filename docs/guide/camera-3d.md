# Motionlabs — Planos 3D e câmera

> Referência do guia para agentes. O núcleo (`docs/AGENT_GUIDE.md`, `motionlabs guide`, MCP `motion_guide`) traz o
> fluxo obrigatório, as regras de qualidade e o formato essencial — leia-o antes. Leia esta referência quando for inclinar painéis em perspectiva (`rotationX/Y`, `z`), usar câmera 2D/3D (push-in, órbita, dolly) ou parallax.
> Abrir: `motionlabs guide camera-3d` · MCP `motion_guide { "ref": "camera-3d" }` · `docs/guide/camera-3d.md`.

## Planos 3D

**Planos 3D** — `rotationX` (inclina: com valor + o **topo se aproxima** e a base se afasta), `rotationY` (gira: com + a **borda direita se
aproxima** e a esquerda se afasta) e
`z` (profundidade em px: + mais longe e menor, − mais perto) em qualquer camada ou null, todos animáveis. Com um deles
≠ 0 na camada ou num pai, a camada vira um **plano 3D** visto em perspectiva: `settings.perspective` (distância focal
em px; padrão ≈ 1,39 × a largura = lente de 50 mm; menor = perspectiva mais forte), olhando para o centro do quadro.
- **Painel de interface inclinado com conteúdo:** um `null` com `rotationY: -18, rotationX: 8` e o painel, os textos e os
  botões como filhos (`parent`) — tudo gira junto, como um objeto só. Filhos do mesmo grupo 3D mantêm a ordem da
  timeline entre si; grupos/camadas 3D diferentes em sequência na timeline são desenhados do mais longe ao mais perto.
- **Entrada em profundidade:** `z: [kf(0, 1200, ease.expoOut), kf(0.8, 0)]` + `rotationX` caindo para 0 — o card vem de
  longe e assenta. **Virar um card:** `rotationY` de 0 → 180 (o verso é o mesmo desenho espelhado).
- O 3D é desenhado na CPU (determinístico, igual no preview e no export) e respeita efeitos, máscaras e blend da camada
  (o efeito é aplicado no plano, antes da perspectiva). Não há interseção entre planos nem luz/sombra 3D nos planos —
  objetos 3D de verdade (com luz) são a camada `model`: `docs/guide/modelo-3d.md`.
- **Motion blur 3D:** `motionBlur: true` amostra o plano já projetado, incluindo movimento de pais e câmeras 2D/3D.
  Usa `settings.shutterAngle` e `motionBlurSamples`; `autoMotionBlur` detecta movimento rápido pelas bordas projetadas.
  `motionBlur: false` desliga também o blur automático e o da câmera nessa camada. Mais amostras custam mais render;
  no 3D, cada amostra rasteriza e projeta a camada. HTML animado aguarda as imagens de todos os instantes amostrados.
- **Editor:** painel **Plano 3D** com Rotação X/Y e Profundidade, todos com keyframes; vale também para nulls.
  Em **Configurações do projeto**, Perspectiva 3D ajusta a distância focal e pode voltar ao padrão automático.
  O desfoque automático também pode ser ativado ali. A câmera da cena pode ser 2D ou 3D (veja *Câmera 3D* e *Câmera 2D* abaixo).
- **Manipulação no preview:** seleção e alças acompanham o plano em perspectiva. O clique respeita a ordem de
  profundidade usada no render; arrastar, escalar e girar convertem o mouse para o plano local, incluindo pais e câmera.
  Planos de perfil (sem área) ou atrás da câmera não recebem cliques. Caneta, vértices e tangentes vetoriais também
  usam perspectiva, inclusive dentro de grupos animados. Pontos e alças de `motionPath` são editados no espaço do pai
  à profundidade atual da camada; cada arraste é desfeito com um undo. O `cursor` também acompanha os planos 3D:
  trajetória, aperto/onda de clique e blur usam perspectiva; seus pontos e o arraste da trajetória inteira respeitam
  pais e câmera. A onda fica no plano do cursor e acompanha a posição atual, como no cursor 2D.

- **Modelos 3D** (`.glb`, `.obj` + `.mtl`, ou feitos em código com `mesh`) entram no mesmo sistema — rotação, `z`, pais,
  câmera e ordem por profundidade: referência `modelo-3d`.

### Câmera 3D: órbita, dolly e lente

Ative `props.mode: "3d"` na camada `camera` (o padrão continua `"2d"`). A primeira câmera ativa/visível vale
para a cena ou precomp. Camadas comuns também viram planos sob essa câmera; `parallax: 0` mantém HUDs fixos.

- `x/y/z`: alvo observado, em coordenadas de mundo. `props.orbitX/orbitY`: órbita vertical/horizontal em graus.
  `rotation` continua sendo o roll; `scale`/zoom amplia a lente.
- `props.fov`: campo de visão horizontal em graus, 1–179 (padrão 40). Menor amplia, maior abre o enquadramento.
- `props.dolly`: deslocamento em pixels em direção ao alvo; negativo afasta. A distância inicial do olho é
  `settings.perspective` (ou o padrão proporcional à largura); a aproximação para a 1 px do alvo. Mudar a lente
  não muda essa distância: dolly altera a relação de tamanho entre planos em profundidades diferentes.
- Paralaxe fracionária atenua pan, órbita, dolly, roll e lente. Seleção, arraste, caneta, trajetórias e cursor usam
  a mesma projeção do render. Ordenação usa a profundidade vista pela câmera, preservando grupos e separadores 2D.
- Editor: selecione a câmera e marque **Câmera 3D**. Órbita X/Y, Dolly, Campo de visão e Alvo Z aceitam keyframes.
  O blur da câmera e o automático funcionam depois da projeção; `motionBlur: false` por camada prevalece.
- Lottie não representa essa câmera: a exportação avisa; use vídeo para preservar a perspectiva. A estimativa
  geométrica do lint ainda é 2D; confirme o enquadramento 3D com stills e lint de pixels.

```ts
layer.camera({ mode: '3d', x: 960, y: 540, fov: 40, motionBlur: true,
  keys: { orbitY: [kf(0, -25), kf(2, 25)], dolly: [kf(0, 0), kf(2, 180)] } })
```

No SDK, informar `fov/orbitX/orbitY/dolly` ou seus keyframes também ativa 3D, salvo `mode: '2d'` explícito.
No JSON/MCP/timeline_edit, os caminhos são `props.fov`, `props.orbitX`, `props.orbitY`, `props.dolly`.
### Exemplo: tela de app em 3D com câmera

Uma tela em HTML dentro de um grupo 3D (o `null` inclina tudo junto e traz o grupo da profundidade), um selo à frente
dele e uma câmera 3D com órbita leve — o conjunto gira em perspectiva enquanto o número conta (testado com stills).

```ts
import { createProject, ease, kf, layer, project, scene, writeProject } from 'motionlabs/node';

const dir = 'videos/tela-3d.motion';
createProject(dir, { aspect: '16:9', overwrite: true });
const tela = `<div class="app"><div class="bar"><b>Orvo</b> Painel</div>
  <div class="kpi"><small>Pedidos hoje</small><strong>{{pedidos:0}}</strong></div>
  <div class="track"><i style="width: calc(var(--meta) * 1%)"></i></div></div>`;
const css = `.app { width: 100%; height: 100%; box-sizing: border-box; padding: 48px; border-radius: 36px;
    background: #151826; color: #F4F1EA; font-family: Inter; }
  .bar { font-size: 30px; opacity: .8; } .kpi { margin-top: 70px; } .kpi small { display: block; font-size: 28px; opacity: .6; }
  .kpi strong { font-size: 140px; font-weight: 800; }
  .track { margin-top: 40px; height: 18px; border-radius: 9px; background: #2A2F45; overflow: hidden; }
  .track i { display: block; height: 100%; background: #FBC751; }`;

// o grupo: inclinado, vindo de longe (z 900 → 0)
const grupo = layer.null({ id: 'grupo', x: 960, y: 540, rotationY: -18, rotationX: 8, keys: { z: [kf(0, 900, ease.expoOut), kf(1, 0)] } });
writeProject(dir, project({
  name: 'Tela 3D', aspect: '16:9', background: '#0B0D14',
  scenes: [scene('App', 4, [
    grupo,
    layer.html(tela, { parent: grupo, x: 0, y: 0, width: 1100, height: 640, css, vars: { pedidos: 0, meta: 0 },
      keys: { 'props.vars.pedidos': [kf(0.4, 0, ease.expoOut), kf(2, 1280)], 'props.vars.meta': [kf(0.4, 0, ease.expoOut), kf(2, 72)] } }),
    layer.text('+38% esta semana', { parent: grupo, x: 380, y: -380, z: -120, size: 56, color: '#FBC751' }),  // à frente da tela
    // câmera 3D: órbita lenta e um dolly leve — o conjunto gira em perspectiva
    layer.camera({ mode: '3d', x: 960, y: 540, fov: 40,
      keys: { orbitY: [kf(0, -10, ease.inOut), kf(3.2, 12)], dolly: [kf(0, 0, ease.inOut), kf(3.2, 160)] } }),  // e segura ~0,8 s no fim
  ])],
}));
```

- Filhos herdam a inclinação e a profundidade do `null`; `z` negativo num filho o põe à frente da tela.
- O que conta (`{{pedidos:0}}`) e a barra (`var(--meta)`) são `vars` da camada HTML, animadas por keyframe; o
  movimento grande (entrada, órbita) fica nas transformações e na câmera, que custam menos que rasterizar o HTML.
- Confira o enquadramento 3D com `render_stills` (o lint mede em 2D).

### Câmera 2D (`camera`) e `parallax`

Para pan, zoom e chicote **da cena inteira**, use uma camada `camera` em vez de animar cada camada.

```jsonc
{ "id": "cam", "type": "camera", "x": 540, "y": 960, "scale": 1, "rotation": 0, /* …campos comuns */
  "props": { "centerX": 540, "centerY": 960 },
  "keyframes": { "scale": [ { "id": "z0", "time": 0, "value": 1, "easing": { "type": "cubicBezier", "x1": 0.65, "y1": 0, "x2": 0.35, "y2": 1 } },
                            { "id": "z1", "time": 3, "value": 1.15, "easing": { "type": "linear" } } ] } }
```

- `props.centerX/centerY` = o **centro do quadro** (com x/y iguais a eles, a câmera não muda nada).
- **`x`/`y` = o ponto da cena mostrado no centro do quadro** (pan), **`scale` = zoom** (2 = 2×), **`rotation` = roll**.
- Nunca é desenhada. Só a **primeira câmera ativa e visível** da cena (ou da composição) vale.
- Cada camada segue a câmera conforme seu **`parallax`**: `1` (padrão) = acompanha tudo; `0` = fixa na tela (legendas, HUD,
  logo no canto); `0.3` = fundo distante (mexe pouco); `1.5` = primeiro plano (mexe mais). Assim um pan com camadas em
  0.3 / 1 / 1.5 vira profundidade de verdade.
- Chicote (whip pan): `x` da câmera desloca uma largura de quadro em ~0.3 s com expoIn.
- **`props.motionBlur: true`** na câmera dá motion blur a todas as camadas que a seguem (`parallax` ≠ 0) — chicotes e
  zooms rápidos; camadas HUD (`parallax: 0`) ficam nítidas. Usa `settings.shutterAngle`/`motionBlurSamples`; em chicotes
  muito rápidos, 12–16 amostras evitam o "degrau". Exemplo: `projects/camera-demo.motion` (chicote em 2.4–3.0 s).
- **No SDK:** `layer.camera({ zoom, rotation, motionBlur, keys: { x, y, zoom } })` — o centro (e x/y padrão) é o do
  quadro, preenchido por `project()`; `parallax` é opção de qualquer camada (`layer.text('HUD', { parallax: 0 })`).
