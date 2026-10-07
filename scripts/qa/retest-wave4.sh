#!/usr/bin/env bash
# QA: retestes depois da onda 4 (P2-27, P3-41, P3-52..55 e templates no editor). Precisa do studio QA na 5194 com o src NOVO.
#   bash scripts/qa/retest-wave4.sh <pasta-de-saída>
set -u
OUT="${1:?informe a pasta de saída}"
mkdir -p "$OUT"
ML() { node bin/motionlabs.mjs "$@"; }
hdr() { printf '\n==================== %s ====================\n' "$1"; }

hdr "P2-27 reel-batida: 'SUA MARCA' dentro da margem de 5%? (caixa dos pixels amarelos em 6.5/7.0/7.5 s)"
ML review examples/projects/reel-batida.motion "$OUT/reel-review.png" --times 6.5,7.0,7.5 --width 540 2>&1 | head -4
ML stills examples/projects/reel-batida.motion "$OUT/reel-end.png" --times 6.5,7.0,7.5 --columns 1 --width 1080 >/dev/null 2>&1
python - "$OUT/reel-end.png" <<'PY'
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGB'); W, H = im.size; n = 3; ch = H // n
for i, t in enumerate(['6.5', '7.0', '7.5']):
    fr = im.crop((6, i * ch + 28, W - 6, (i + 1) * ch - 6)); fw = fr.width
    xs = [x for x in range(fw) for y in range(0, fr.height, 4) if (lambda p: p[0] > 200 and p[1] > 150 and p[2] < 110)(fr.getpixel((x, y)))]
    if not xs: print(f'{t}s: texto amarelo não encontrado'); continue
    l, r = min(xs) / fw, 1 - max(xs) / fw
    print(f'{t}s: margem esquerda {l*100:.1f}% · direita {r*100:.1f}% -> {"OK" if min(l, r) >= 0.05 else "FORA da margem de 5%"}')
PY
# o mesmo com um nome de marca bem maior (deve se ajustar sem estourar)
rm -rf projects/qa-reel-nome-longo.motion && cp -r examples/projects/reel-batida.motion projects/qa-reel-nome-longo.motion
node -e "const fs=require('fs');const f='projects/qa-reel-nome-longo.motion/project.json';let s=fs.readFileSync(f,'utf8');s=s.replace(/SUA MARCA/g,'MOTIONLABS STUDIO');fs.writeFileSync(f,s)"
ML review projects/qa-reel-nome-longo.motion "$OUT/reel-longo.png" --times 7.0 --width 540 2>&1 | head -6

hdr "P3-52 layouts horizontais (folhas para revisão visual)"
for t in evento-horizontal lancamento-produto-horizontal evento; do ML review "examples/projects/$t.motion" "$OUT/h-$t.png" --every 1 --width 320 2>&1 | head -2; done

hdr "P3-53/54 fontes: aspas e fonte inexistente (folha + lint)"
node scripts/qa/fonts.mjs "$OUT/fonts.png" 2>&1 | grep -v "text-out-of-frame\|Reposicione\|caixa estimada" | head -20

hdr "P3-55 --no-embed/.zip com a imagem reduzida?"
ML lottie export projects/qa-lottie.motion "$OUT/noembed.json" --scene 1 --no-embed 2>&1 | head -5
python -c "import glob,os
from PIL import Image
for f in glob.glob(r'$OUT/images/*'): print(os.path.basename(f), Image.open(f).size, os.path.getsize(f), 'B')"
ML lottie export projects/qa-lottie.motion "$OUT/pacote.zip" --scene 1 2>&1 | head -2
python -c "import zipfile; z=zipfile.ZipFile(r'$OUT/pacote.zip'); [print(i.filename, i.file_size, 'B') for i in z.infolist()]"

hdr "P3-41 karaoke-words (reaplicar a receita no src novo e medir os espaços)"
rm -rf projects/qa-karaoke2.motion && ML init projects/qa-karaoke2.motion --aspect 9:16 --duration 4 --force >/dev/null
ML apply projects/qa-karaoke2.motion karaoke-words 2>&1 | head -2
node -e "const p=require('./projects/qa-karaoke2.motion/project.json');const l=p.scenes[0].layers.find(l=>l.type==='text');console.log('selector:',JSON.stringify(l.props.animator.selector))"
ML stills projects/qa-karaoke2.motion "$OUT/karaoke2.png" --times 0.3,3.8 --columns 1 --width 1080 >/dev/null 2>&1
python - "$OUT/karaoke2.png" <<'PY'
import sys
from PIL import Image
im = Image.open(sys.argv[1]).convert('RGB'); W, H = im.size; ch = H // 2
for i, t in enumerate(['0.3 (sem destaque)', '3.8 (tudo destacado)']):
    fr = im.crop((6, i * ch + 28, W - 6, (i + 1) * ch - 6))
    cols = [any(sum(fr.getpixel((x, y))) > 400 for y in range(0, fr.height, 3)) for x in range(fr.width)]
    gaps, run = [], 0
    for c in cols:
        if not c: run += 1
        else:
            if run: gaps.append(run)
            run = 0
    inner = sorted(g for g in gaps if g < fr.width * 0.3)
    print(f'{t}: maiores vãos entre palavras (px) {inner[-4:]}')
PY

hdr "templates no editor (Novo → Projeto pronto → Criar → Salvar)"
QA_CLEAN=1 node scripts/qa/templates-editor.mjs "$OUT" 0 2>&1 | tail -12
