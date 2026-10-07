#!/usr/bin/env bash
# QA: fila de retestes PESADOS (renders/imports) para rodar depois do teste comparativo.
# Uso (Git Bash, na raiz do repo, com o studio QA na 5194 e o MCP HTTP na 7494 com token):
#   bash scripts/qa/retest-heavy.sh <pasta-de-saída>
# Cada bloco imprime um cabeçalho; os resultados são lidos e reportados à mão.
set -u
OUT="${1:?informe a pasta de saída}"
mkdir -p "$OUT/vid" "$OUT/lottie"
VID="$OUT/vid"
ML() { node bin/motionlabs.mjs "$@"; }
hdr() { printf '\n==================== %s ====================\n' "$1"; }

hdr "P2-19 render_video via MCP HTTP: a resposta traz GET /files/…?"
node scripts/qa/remote-agent-flow.mjs "$OUT" 2>&1 | grep -E "render_video|files|/catalog|NOTAS| - " | head -20

hdr "P2-20 vídeo rotacionado / P2-21 webm com alfa (reimportar e conferir dimensões e alfa)"
ffmpeg -v error -y -f lavfi -i "testsrc2=s=640x360:r=30" -t 3 -c:v libx264 -pix_fmt yuv420p "$VID/tmp.mp4" \
  && ffmpeg -v error -y -display_rotation 90 -i "$VID/tmp.mp4" -c copy "$VID/rotacionado.mp4" && rm -f "$VID/tmp.mp4"
ffmpeg -v error -y -f lavfi -i "color=c=red@0.0:s=320x320:r=30,format=yuva420p,geq=r='255':g='0':b='0':a='if(lt(hypot(X-160,Y-160),120),255,0)'" -t 2 -c:v libvpx-vp9 -pix_fmt yuva420p "$VID/alfa.webm"
rm -rf projects/qa-video-retest.motion
ML init projects/qa-video-retest.motion --aspect 9:16 --duration 3 --force >/dev/null
ML assets projects/qa-video-retest.motion "$VID/rotacionado.mp4" "$VID/alfa.webm" 2>&1 | tail -2
node -e "const p=require('./projects/qa-video-retest.motion/project.json');p.assets.forEach(a=>console.log(a.originalName, a.width+'x'+a.height))"
for d in projects/qa-video-retest.motion/.cache/video/*/; do f=$(ls "$d" | head -1); python -c "from PIL import Image; im=Image.open(r'$d$f'); print('$f', im.mode, im.size, 'canto', im.convert('RGBA').getpixel((3,3)))"; done

hdr "P2-23/24 + P3-43 Lottie (imagem grande, --no-embed copia images/, fallback de fonte)"
ML lottie export projects/qa-lottie.motion "$OUT/lottie/img-fonte.json" --scene 1 2>&1 | head -6
ls -la "$OUT/lottie/img-fonte.json" | awk '{print "tamanho:", $5, "B"}'
ML lottie export projects/qa-lottie.motion "$OUT/lottie/noembed.json" --scene 1 --no-embed 2>&1 | head -6
ls -la "$OUT/lottie/images" 2>&1 | head -4
node -e "const j=require(process.argv[1]);console.log('fonts:',JSON.stringify((j.fonts||{}).list))" "$OUT/lottie/img-fonte.json"

hdr "Lottie: saídas .lottie (dotLottie) e .zip (JSON + images/ + fonts/)"
ML lottie export projects/qa-lottie.motion "$OUT/lottie/img-fonte.lottie" --scene 1 2>&1 | head -3
ML lottie export projects/qa-lottie.motion "$OUT/lottie/img-fonte.zip" --scene 1 2>&1 | head -3
python -c "import zipfile,sys
for f in sys.argv[1:]:
    try: z=zipfile.ZipFile(f); print(f.split('/')[-1], '->', [i.filename for i in z.infolist()][:8])
    except Exception as e: print(f, 'ERRO', e)" "$OUT/lottie/img-fonte.lottie" "$OUT/lottie/img-fonte.zip"

hdr "review (validate + lint + folha numa chamada) — projeto bom, inválido e com procedural que falha"
ML review projects/foundation-demo.motion "$OUT/review-foundation.png" 2>&1 | tail -6
ML review projects/qa-vector-extremes-one.motion "$OUT/review-invalido.png" 2>&1 | tail -4
ML review projects/qa-badge.motion "$OUT/review-badge.png" --times 0.5,6.37 2>&1 | tail -6
ML review projects/nao-existe.motion 2>&1 | tail -2

hdr "P2-25 ciclo via screenComp + P3-44..48 chart.bars"
node scripts/qa/phone-chart.mjs "$OUT" 2>&1

hdr "P3-41 karaoke-words (espaços entre palavras destacadas)"
ML stills projects/qa-rc-karaoke-words.motion "$OUT/karaoke.png" --times 0.3,1.5,3.8 --columns 1 --width 1080 2>&1 | tail -1

hdr "iris / grid-dots (contraste com o padrão)"
for id in iris grid-dots; do node scripts/qa/recipe-sweep.mjs "$OUT/sweep-retest" "$id" 1 2>&1 | tail -1; done

hdr "TEMPLATES: review de cada um (0 avisos esperado) + folha para revisão visual"
for d in examples/projects/*.motion; do
  n=$(basename "$d" .motion)
  printf -- '--- %s: ' "$n"; ML review "$d" "$OUT/tpl-$n.png" --width 200 2>&1 | grep -E "erros|avisos|INVÁLIDO|Erro" | head -3 | tr '\n' ' '; echo
done
python - "$OUT" <<'PY'
import sys, glob
from PIL import Image, ImageDraw
out = sys.argv[1]; files = sorted(glob.glob(out + '/tpl-*.png'))
ims = []
for f in files:
    im = Image.open(f).convert('RGB'); im.thumbnail((1400, 700))
    lab = Image.new('RGB', (im.width, im.height + 22), 'white'); lab.paste(im, (0, 22)); ImageDraw.Draw(lab).text((4, 4), f.split('tpl-')[-1], fill='black'); ims.append(lab)
for i in range(0, len(ims), 4):
    grp = ims[i:i + 4]; W = max(x.width for x in grp); H = sum(x.height for x in grp)
    m = Image.new('RGB', (W, H), 'white'); y = 0
    for x in grp: m.paste(x, (0, y)); y += x.height
    m.save(f'{out}/templates-{i // 4 + 1}.png'); print('montagem', f'{out}/templates-{i // 4 + 1}.png')
PY
grep -rl -i "miss coco" examples/projects/*/project.json 2>/dev/null | sed 's/^/marca de cliente em: /'

hdr "TEMPLATES no editor (abrir como pronto, salvar sem sobrescrever) + select Fonte"
node scripts/qa/templates-editor.mjs "$OUT" 2>&1 | tail -10

hdr "FONTES embutidas (pesos inexistentes → mais próximo)"
node scripts/qa/fonts.mjs "$OUT/fonts.png" 2>&1

hdr "regressão"
ML run scripts/regress.ts check 2>&1 | tail -2
