"""Генерує друкарські макети табличок «Харківська Білочка» (SVG + PDF) у кількох форматах.

Формати (мм):
  stand  200×150  — інформаційний стенд, огорожа скверу, стіна (на пам’ятці — лише з дозволом)
  post   110×320  — ліхтарний стовп або стовпчик, кріплення двома стрічковими хомутами
  bench  150×75   — підлокітник або верхня планка спинки лавки (зручно прикласти телефон сидячи)
  stop   148×210  — бічна стійка зупинки транспорту (не на склі)
  paving 300×300  — вставка в тротуар; лише для порівняння: без NFC, вищі вимоги до матеріалу

Запуск: python3 plates/make_plates.py   (потрібні segno і rsvg-convert)
Для свого маршруту: python3 plates/make_plates.py --pack examples/route-example.json --pack-url <посилання на файл>
  (QR тоді містить ще й &pack=<посилання>: якщо маршруту в грі ще немає, застосунок запропонує його додати)
QR містить посилання …/#p=<id>&k=<ключ>; NFC-мітка — те саме посилання з &v=n.
"""
import json, hashlib, re, subprocess, os

BASE = 'https://dimasheva2601-prog.github.io/KharkivSquirrel/'
HERE = os.path.dirname(os.path.abspath(__file__))
OUT = os.path.join(HERE, 'print')
INK = '#2B2118'
places = json.load(open(os.path.join(HERE, '..', 'data', 'places.json')))['places']
logo_inner = re.search(r'<svg[^>]*>(.*)</svg>', open(os.path.join(HERE, '..', 'img', 'mono.svg')).read(), re.S).group(1)
norm = lambda s: re.sub(r"[’'`\s-]", '', s.strip().upper())


def key(p):
    return hashlib.sha256(f"{p['id']}:{norm(p['code'])}".encode()).hexdigest()[:6]


PACK_URL = ''
def url(p, nfc=False):
    from urllib.parse import quote
    return f"{BASE}#p={p['id']}&k={key(p)}" + ('&v=n' if nfc else '') + (f"&pack={quote(PACK_URL, safe='')}" if PACK_URL else '')


def qr(data, x, y, size):
    """QR рівня H з тихою зоною 4 модулі (вимога ISO/IEC 18004) у квадраті size×size."""
    import segno   # лише для малювання; для --keys-only не потрібен
    m = segno.make(data, error='h').matrix
    n = len(m) + 8; c = size / n; d = []
    for r, row in enumerate(m):
        for col, v in enumerate(row):
            if v: d.append(f'M{x+(col+4)*c:.3f} {y+(r+4)*c:.3f}h{c:.3f}v{c:.3f}h-{c:.3f}z')
    return f'<rect x="{x}" y="{y}" width="{size}" height="{size}" fill="#fff"/><path d="{"".join(d)}" fill="#000"/>'


def logo(x, y, s):  # s — розмір знака в мм
    return f'<g transform="translate({x} {y}) scale({s/256:.4f})">{logo_inner}</g>'


def nfc_zone(cx, cy, r, label=True):
    """Зона NFC: коло з умовним значком безконтактного зв’язку (не торгова марка N-Mark)."""
    w = ''.join(f'<path d="M{cx - r*0.35 + i*r*0.22:.2f} {cy - r*(0.22+i*0.12):.2f} a{r*(0.3+i*0.18):.2f} {r*(0.3+i*0.18):.2f} 0 0 1 0 {r*(0.44+i*0.24):.2f}" '
                f'fill="none" stroke="{INK}" stroke-width="{r*0.075:.2f}" stroke-linecap="round"/>' for i in range(3))
    t = (f'<text x="{cx}" y="{cy + r + 6.5}" text-anchor="middle" font-family="Fira Sans" font-size="{max(4.2, r*0.26):.1f}" fill="{INK}">Прикладіть телефон</text>') if label else ''
    return f'<circle cx="{cx}" cy="{cy}" r="{r}" fill="none" stroke="{INK}" stroke-width="0.8" stroke-dasharray="2.2 1.6"/>{w}{t}'


def name_of(p):
    return p['name'].replace(' (втрачений)', '')


def fit(text, width, max_size, k=0.52):
    """Приблизний розмір шрифту, щоб текст умістився в ширину (k — середня ширина гліфа)."""
    return min(max_size, width / (len(text) * k))


def head(w, h, rx=6):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="{w}mm" height="{h}mm" viewBox="0 0 {w} {h}">'
            f'<rect x="0.6" y="0.6" width="{w-1.2}" height="{h-1.2}" rx="{rx}" fill="#fff" stroke="{INK}" stroke-width="1.2"/>')


SAFETY = 'Під час тривоги — в укриття. Застосунок покаже найближче.'


def stand(p):
    n = name_of(p)
    return head(200, 150) + qr(url(p), 6, 22, 104) + logo(124, 12, 56) + f'''
<text x="8" y="16" font-family="Fira Sans" font-weight="800" font-size="8" fill="{INK}">ХАРКІВСЬКА БІЛОЧКА · гра-путівник</text>
<text x="116" y="80" font-family="Fira Sans" font-weight="800" font-size="7.4" fill="{INK}">Тут живе Хранитель</text>
<text x="116" y="90" font-family="Fira Sans" font-weight="600" font-size="{fit(n, 78, 7):.2f}" fill="{INK}">{n}</text>
<text x="116" y="101" font-family="Fira Sans" font-size="6" fill="{INK}">Код: <tspan font-weight="800">{p['code']}</tspan></text>
{nfc_zone(181, 117, 11, False)}
<text x="116" y="113" font-family="Fira Sans" font-size="4.2" fill="{INK}">QR — камерою</text>
<text x="116" y="120" font-family="Fira Sans" font-size="4.2" fill="{INK}">NFC — торкніться кола</text>
<text x="8" y="143" font-family="Fira Sans" font-size="4.4" fill="{INK}">{SAFETY}</text></svg>'''


def post(p):
    n = name_of(p)
    return head(110, 320, 8) + logo(31, 10, 48) + f'''
<text x="55" y="70" text-anchor="middle" font-family="Fira Sans" font-weight="800" font-size="7.2" fill="{INK}">ХАРКІВСЬКА БІЛОЧКА</text>
<text x="55" y="81" text-anchor="middle" font-family="Fira Sans" font-size="5.4" fill="{INK}">Тут живе Хранитель</text>
<text x="55" y="92" text-anchor="middle" font-family="Fira Sans" font-weight="700" font-size="{fit(n, 98, 7):.2f}" fill="{INK}">{n}</text>
{qr(url(p), 10, 98, 90)}
<text x="55" y="198" text-anchor="middle" font-family="Fira Sans" font-size="5.6" fill="{INK}">Код: <tspan font-weight="800">{p['code']}</tspan></text>
<line x1="10" y1="206" x2="100" y2="206" stroke="{INK}" stroke-width="0.5"/>
{nfc_zone(55, 246, 24)}
<text x="55" y="296" text-anchor="middle" font-family="Fira Sans" font-size="4.2" fill="{INK}">Під час тривоги — в укриття.</text>
<text x="55" y="302" text-anchor="middle" font-family="Fira Sans" font-size="4.2" fill="{INK}">Застосунок покаже найближче.</text>
<rect x="30" y="2.5" width="50" height="3" rx="1.5" fill="none" stroke="#999" stroke-width="0.4"/>
<rect x="30" y="314.5" width="50" height="3" rx="1.5" fill="none" stroke="#999" stroke-width="0.4"/></svg>'''


def bench(p):
    n = name_of(p)
    return head(150, 75, 6) + qr(url(p), 4, 4, 67) + f'''
<text x="74" y="14" font-family="Fira Sans" font-weight="800" font-size="5.6" fill="{INK}">ХАРКІВСЬКА БІЛОЧКА</text>
<text x="74" y="23" font-family="Fira Sans" font-weight="600" font-size="{fit(n, 44, 5.4):.2f}" fill="{INK}">{n}</text>
<text x="74" y="32" font-family="Fira Sans" font-size="4.6" fill="{INK}">Код: <tspan font-weight="800">{p['code']}</tspan></text>
{nfc_zone(129, 49, 14, False)}
<text x="74" y="46" font-family="Fira Sans" font-size="3.8" fill="{INK}">Покладіть телефон</text>
<text x="74" y="51" font-family="Fira Sans" font-size="3.8" fill="{INK}">на коло (NFC)</text>
<text x="74" y="68" font-family="Fira Sans" font-size="3.3" fill="{INK}">Тривога — в укриття.</text></svg>'''


def stop(p):
    n = name_of(p)
    return head(148, 210, 6) + f'''
{logo(6, 6, 30)}
<text x="40" y="18" font-family="Fira Sans" font-weight="800" font-size="7" fill="{INK}">ХАРКІВСЬКА БІЛОЧКА</text>
<text x="40" y="28" font-family="Fira Sans" font-size="5" fill="{INK}">Поруч живе Хранитель:</text>
<text x="8" y="44" font-family="Fira Sans" font-weight="700" font-size="{fit(n, 132, 8):.2f}" fill="{INK}">{n}</text>
{qr(url(p), 8, 50, 86)}
{nfc_zone(119, 92, 18)}
<text x="8" y="148" font-family="Fira Sans" font-size="5.4" fill="{INK}">Код: <tspan font-weight="800">{p['code']}</tspan></text>
<text x="8" y="158" font-family="Fira Sans" font-size="4.6" fill="{INK}">Маршрут тротуарами до місця — у застосунку.</text>
<rect x="8" y="168" width="132" height="30" rx="4" fill="{INK}"/>
<text x="74" y="181" text-anchor="middle" font-family="Fira Sans" font-weight="700" font-size="6" fill="#fff">Тривога? Не чекайте на зупинці.</text>
<text x="74" y="191" text-anchor="middle" font-family="Fira Sans" font-size="5" fill="#fff">Застосунок покаже найближче укриття.</text></svg>'''


def paving(p):
    n = name_of(p)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" width="300mm" height="300mm" viewBox="0 0 300 300">'
            f'<rect width="300" height="300" rx="4" fill="#C9C9C4"/><rect x="10" y="10" width="280" height="280" rx="3" fill="#fff" stroke="#888" stroke-width="1"/>'
            + qr(url(p), 40, 34, 220) + f'''
<text x="150" y="27" text-anchor="middle" font-family="Fira Sans" font-weight="800" font-size="11" fill="{INK}">ХАРКІВСЬКА БІЛОЧКА · {n}</text>
<text x="150" y="272" text-anchor="middle" font-family="Fira Sans" font-size="10" fill="{INK}">Код: <tspan font-weight="800">{p['code']}</tspan></text>
<text x="150" y="285" text-anchor="middle" font-family="Fira Sans" font-size="7" fill="#555">нержавіюча сталь, лазерне гравіювання, протиковзка насічка</text></svg>''')


FORMATS = {'stand': stand, 'post': post, 'bench': bench, 'stop': stop}

def load_pack(path):
    # Той самий простір імен, що й у js/packs.js: id місця в грі — «пакет:місце», код — без пробілів, апострофів і дефісів.
    import csv as _csv
    text = open(path, encoding='utf-8-sig').read()
    if text.lstrip().startswith('{'):
        d = json.loads(text); pid = re.sub(r'[^a-z0-9-]', '', str(d['id']).lower())[:32]; rows = d['places']
    else:
        rows = list(_csv.DictReader(text.splitlines())); pid = re.sub(r'[^a-z0-9-]', '', next(r['pack_id'] for r in rows if r.get('pack_id')).lower())[:32]
    out = []
    for r in rows:
        if not r.get('code'): continue
        out.append({'id': f"{pid}:{re.sub(r'[^a-z0-9-]', '', str(r['id']).lower())[:32]}", 'name': r['name'], 'code': norm(r['code'])})
    return pid, out

if __name__ == '__main__':
    import argparse
    ap = argparse.ArgumentParser(); ap.add_argument('--pack'); ap.add_argument('--pack-url', default=''); ap.add_argument('--keys-only', action='store_true', help='лише надрукувати посилання QR, без малювання')
    a = ap.parse_args()
    if a.pack:
        PACK_URL = a.pack_url
        pid, places = load_pack(a.pack)
        if a.keys_only:
            for p in places: print(p['id'], url(p))
            raise SystemExit
        OUT = os.path.join(HERE, 'print-' + pid); os.makedirs(OUT, exist_ok=True)
        for fmt, fn in FORMATS.items():
            files = []
            for p in places:
                f = os.path.join(OUT, f'{fmt}_{p["id"].replace(":", "_")}.svg'); open(f, 'w').write(fn(p)); files.append(f)
            subprocess.run(['rsvg-convert', '-f', 'pdf', '-o', os.path.join(OUT, f'plates_{fmt}.pdf')] + files, check=True)
        for p in places: print(p['id'], url(p))
        raise SystemExit
    os.makedirs(OUT, exist_ok=True)
    for fmt, fn in FORMATS.items():
        files = []
        for p in places:
            f = os.path.join(OUT, f'{fmt}_{p["id"]}.svg'); open(f, 'w').write(fn(p)); files.append(f)
        subprocess.run(['rsvg-convert', '-f', 'pdf', '-o', os.path.join(HERE, f'plates_{fmt}.pdf')] + files, check=True)
    sample = next(p for p in places if p['id'] == 'park')
    open(os.path.join(OUT, 'paving_sample.svg'), 'w').write(paving(sample))
    # Список посилань для запису NFC-міток (NFC Tools → Записати → URL → заблокувати).
    with open(os.path.join(HERE, 'nfc_links.csv'), 'w') as f:
        f.write('id,name,qr_url,nfc_url\n')
        for p in places: f.write(f'{p["id"]},"{p["name"]}",{url(p)},{url(p, True)}\n')
    for p in places: print(p['id'], url(p))
