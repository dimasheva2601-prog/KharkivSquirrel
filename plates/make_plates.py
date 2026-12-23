"""Генерує макети QR-табличок 200×150 мм (SVG + PDF) для кожної пам’ятки.
Запуск: python3 plates/make_plates.py  (потрібні segno і rsvg-convert)."""
import json, hashlib, re, subprocess, io, os, segno
BASE = 'https://dimasheva2601-prog.github.io/KharkivSquirrel/'
HERE = os.path.dirname(os.path.abspath(__file__))
places = json.load(open(os.path.join(HERE, '..', 'data', 'places.json')))['places']
logo = open(os.path.join(HERE, '..', 'img', 'mono.svg')).read()
logo_inner = re.search(r'<svg[^>]*>(.*)</svg>', logo, re.S).group(1)
norm = lambda s: re.sub(r"[’'`\s-]", '', s.strip().upper())
def key(p): return hashlib.sha256(f"{p['id']}:{norm(p['code'])}".encode()).hexdigest()[:6]
def qr_paths(data, x, y, size):
    q = segno.make(data, error='h'); m = q.matrix; n = len(m) + 4; c = size / n; d = ''
    for r, row in enumerate(m):
        for col, v in enumerate(row):
            if v: d += f'M{x+(col+2)*c:.3f} {y+(r+2)*c:.3f}h{c:.3f}v{c:.3f}h-{c:.3f}z'
    return d
out = []
for p in places:
    url = f"{BASE}#p={p['id']}&k={key(p)}"
    name = p['name'].replace(' (втрачений)', '')
    svg = f'''<svg xmlns="http://www.w3.org/2000/svg" width="200mm" height="150mm" viewBox="0 0 200 150">
<rect width="200" height="150" rx="8" fill="#fff" stroke="#2B2118" stroke-width="1.2"/>
<path d="{qr_paths(url, 8, 25, 100)}" fill="#000"/>
<g transform="translate(118 18) scale(0.28)">{logo_inner}</g>
<text x="116" y="102" font-family="Fira Sans" font-weight="800" font-size="7.6" fill="#2B2118">Тут живе Хранитель</text>
<text x="116" y="113" font-family="Fira Sans" font-weight="600" font-size="{min(7, 145/len(name)):.2f}" fill="#2B2118">{name}</text>
<text x="116" y="126" font-family="Fira Sans" font-size="6" fill="#2B2118">Код: <tspan font-weight="800">{p['code']}</tspan></text>
<text x="116" y="135" font-family="Fira Sans" font-size="4.6" fill="#2B2118">Скануйте камерою телефона</text>
<text x="8" y="17" font-family="Fira Sans" font-weight="800" font-size="8" fill="#2B2118">ХАРКІВСЬКА БІЛОЧКА · гра-путівник</text>
<text x="8" y="144" font-family="Fira Sans" font-size="4.2" fill="#2B2118">Під час тривоги — в укриття. Застосунок покаже найближче.</text>
</svg>'''
    f = os.path.join(HERE, f"plate_{p['id']}.svg"); open(f, 'w').write(svg); out.append(f)
    print(p['id'], url)
subprocess.run(['rsvg-convert', '-f', 'pdf', '-o', os.path.join(HERE, 'plates_all.pdf')] + out, check=True)
