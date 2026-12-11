"""Собирает компактный шрифт с иероглифами, которые используются в интерфейсе.

Иероглифы ищутся в renderer/**/*.{js,html,css}; нужные подмножества шрифта
Noto Serif JP (пакет @fontsource/noto-serif-jp) обрезаются до этих символов
и объединяются в renderer/fonts/kanji.woff2 (OFL 1.1).
Запуск: pip install fonttools brotli && npm i --no-save @fontsource/noto-serif-jp && python tools/gen-kanji.py
"""
import pathlib, re
from fontTools import subset
from fontTools.ttLib import TTFont
from fontTools.merge import Merger

ROOT = pathlib.Path(__file__).resolve().parent.parent
chars = set()
for p in (ROOT / 'renderer').rglob('*'):
    if p.suffix in ('.js', '.html', '.css') and p.name != 'code-data.js':
        chars |= {c for c in p.read_text(encoding='utf-8') if 0x3000 <= ord(c) <= 0x9FFF}
print('иероглифы:', ''.join(sorted(chars)))
pkg = ROOT / 'node_modules/@fontsource/noto-serif-jp'
css = (pkg / '500.css').read_text()
blocks = re.findall(r"@font-face\s*{(.*?)}", css, re.S)
need = {}
for b in blocks:
    src = re.search(r"url\(\./files/([^)]+\.woff2)\)", b).group(1)
    rng = re.search(r"unicode-range:\s*([^;]+);", b).group(1)
    cps = set()
    for part in rng.split(','):
        part = part.strip()[2:]
        a, _, z = part.partition('-')
        cps |= set(range(int(a, 16), int(z or a, 16) + 1))
    hit = {c for c in chars if ord(c) in cps}
    if hit:
        need.setdefault(src, set()).update(hit)
tmp = []
opts = subset.Options(); opts.flavor = None; opts.layout_features = ['*']; opts.name_IDs = ['*']; opts.notdef_outline = True
for i, (src, hit) in enumerate(sorted(need.items())):
    f = TTFont(pkg / 'files' / src)
    sub = subset.Subsetter(opts); sub.populate(text=''.join(hit)); sub.subset(f)
    f.flavor = None
    out = ROOT / f'tools/_k{i}.ttf'; f.save(out); tmp.append(str(out))
merged = Merger().merge(tmp) if len(tmp) > 1 else TTFont(tmp[0])
merged.flavor = 'woff2'
merged.save(ROOT / 'renderer/fonts/kanji.woff2')
for t in tmp: pathlib.Path(t).unlink()
print('kanji.woff2:', (ROOT / 'renderer/fonts/kanji.woff2').stat().st_size, 'байт из', len(need), 'подмножеств')
