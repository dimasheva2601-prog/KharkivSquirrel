"""Імпорт укриттів у data/shelters.json з відкритих джерел — для перевірки модератором через PR.

Джерела:
  1) Відкриті дані громад про захисні споруди (CSV за стандартом наборів «захисні споруди цивільного захисту»).
     Назви колонок у громад різняться: shelterLat/shelterLon, lat/lon, latitude/longitude, shelterLatitude/shelterLontitude…
     Імпортер приймає всі ці варіанти.
  2) OpenStreetMap: amenity=shelter + shelter_type=bomb_shelter, bunker_type=bomb_shelter, станції метро (station=subway).
     Дані OSM © OpenStreetMap contributors, ODbL.

Записи, позначені "curated": true (перевірені вручну, наприклад станції метро з джерелом), імпорт не змінює.
Дублікати в межах 30 м зливаються: пріоритет — перевірені вручну, потім офіційні дані громади, потім OSM.

Приклади:
  python3 tools/import_shelters.py --csv kharkiv_shelters.csv --csv-source "Харківська міська рада, відкриті дані, 2026"
  python3 tools/import_shelters.py --osm-fetch --bbox 49.87,36.07,50.13,36.48
  python3 tools/import_shelters.py --osm-json overpass.json --dry-run
"""
import argparse, csv, io, json, math, os, re, sys, urllib.request, urllib.parse, datetime

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'data', 'shelters.json')
TODAY = datetime.date.today().isoformat()
TYPES = ('metro', 'civil', 'dual', 'simple', 'venue')   # метро · сховище/ПРУ · подвійного призначення · найпростіше · заклад


def dist(a, b):
    R = 6371000; p1, p2 = math.radians(a['lat']), math.radians(b['lat']); dp = p2 - p1; dl = math.radians(b['lon'] - a['lon'])
    return 2 * R * math.asin(math.sqrt(math.sin(dp / 2) ** 2 + math.cos(p1) * math.cos(p2) * math.sin(dl / 2) ** 2))


def num(v):
    try: return float(str(v).strip().replace(',', '.'))
    except (TypeError, ValueError): return None


def clean(v, n=160):
    s = re.sub(r'\s+', ' ', str(v or '')).strip()
    if re.match(r'^[=+\-@]', s): s = '\u2019' + s   # нейтралізація формул
    return s[:n]


def pick(row, *names):
    """Значення першої наявної колонки (без урахування регістру й пробілів)."""
    low = {re.sub(r'\s+', '', k or '').lower(): v for k, v in row.items()}
    for n in names:
        v = low.get(n.lower())
        if v not in (None, ''): return v
    return ''


def ctype(raw):
    t = (raw or '').lower()
    if 'метро' in t: return 'metro'
    if 'подвійного' in t: return 'dual'
    if 'найпрост' in t or 'підвал' in t or 'паркінг' in t: return 'simple'
    if 'сховищ' in t or 'протирад' in t or 'пру' == t.strip(): return 'civil'
    return 'civil' if t else 'simple'


def yesno(v):
    t = str(v or '').strip().lower()
    if t in ('так', 'є', 'yes', 'true', '1', 'наявний', 'доступне', 'доступний'): return True
    if t in ('ні', 'немає', 'no', 'false', '0', 'відсутній', 'недоступне'): return False
    return None


def from_csv(text, source, city):
    out, skipped = [], 0
    for row in csv.DictReader(io.StringIO(text.lstrip('\ufeff'))):
        lat = num(pick(row, 'shelterLat', 'shelterLatitude', 'latitude', 'lat'))
        lon = num(pick(row, 'shelterLon', 'shelterLontitude', 'shelterLongitude', 'longitude', 'lon', 'lng'))
        if lat is None or lon is None or not (-85 < lat < 85 and -180 < lon < 180) or (abs(lat) < .01 and abs(lon) < .01): skipped += 1; continue
        street = clean(pick(row, 'addressThoroughfare', 'adressThoroughfare'), 80)
        house = clean(pick(row, 'addressLocatorDesignator', 'addressLocatorDesignato'), 20)
        bld = clean(pick(row, 'addressLocatorBuilding'), 20)
        addr = ', '.join(x for x in [street, house + (f' корп. {bld}' if bld else '')] if x)
        typ = clean(pick(row, 'shelterType', 'shelterTyp', 'type'), 60)
        peace = clean(pick(row, 'renterName', 'purpose', 'balanceTenantName'), 80)
        sid = clean(pick(row, 'shelterId', 'uid', 'id'), 40) or f'{lat:.5f},{lon:.5f}'
        out.append({'id': 'od_' + re.sub(r'[^0-9A-Za-z_-]', '', sid)[:40], 'name': f'{typ or "Укриття"}{": " + addr if addr else ""}', 'type': ctype(typ),
                    'lat': round(lat, 6), 'lon': round(lon, 6), 'address': addr, 'city': clean(pick(row, 'addressPostName', 'adressPostName'), 60) or city,
                    'hint': clean(pick(row, 'addressDescription', 'adressDescription', 'hideOut'), 160) or (f'У мирний час: {peace}' if peace else ''),
                    'accessible': yesno(pick(row, 'accessPeopleDisabilities')), 'access': None,
                    'source': source, 'checked': TODAY, 'origin': 'open_data'})
    return out, skipped


OVERPASS = """[out:json][timeout:90];
(
  nwr["amenity"="shelter"]["shelter_type"="bomb_shelter"]({b});
  nwr["bunker_type"="bomb_shelter"]({b});
  nwr["railway"="station"]["station"="subway"]({b});
);
out center tags;"""


def from_osm(data):
    out = []
    for e in data.get('elements', []):
        t = e.get('tags', {}); lat = e.get('lat') or (e.get('center') or {}).get('lat'); lon = e.get('lon') or (e.get('center') or {}).get('lon')
        if lat is None or lon is None: continue
        if t.get('station') == 'subway': typ, name = 'metro', f"Станція метро «{t.get('name:uk') or t.get('name', '')}»"
        else:
            venue = any(k in t for k in ('shop', 'tourism')) or t.get('amenity') in ('cafe', 'restaurant', 'library', 'arts_centre', 'theatre', 'cinema', 'pub')
            typ = 'venue' if venue else 'civil' if t.get('bunker_type') == 'bomb_shelter' or t.get('building') == 'bunker' else 'simple'
            name = t.get('name:uk') or t.get('name') or {'venue': 'Укриття в закладі', 'civil': 'Захисна споруда', 'simple': 'Укриття'}[typ]
        addr = ', '.join(x for x in [t.get('addr:street', ''), t.get('addr:housenumber', '')] if x)
        w = t.get('wheelchair')
        out.append({'id': f"osm_{e['type'][0]}{e['id']}", 'name': clean(name, 100), 'type': typ, 'lat': round(lat, 6), 'lon': round(lon, 6), 'address': clean(addr, 100),
                    'city': clean(t.get('addr:city', ''), 60), 'hint': clean(t.get('description:uk') or t.get('description') or t.get('note', ''), 160),
                    'hours': clean(t.get('opening_hours', ''), 60) or None, 'access': clean(t.get('access', ''), 20) or None,
                    'accessible': True if w == 'yes' else False if w == 'no' else None,
                    'source': f"OpenStreetMap (© OpenStreetMap contributors, ODbL), об’єкт {e['type']}/{e['id']}", 'checked': TODAY, 'origin': 'osm'})
    return [x for x in out if x['access'] not in ('private', 'no')]   # приватні й закриті не показуємо


def merge(cur, *new):
    rank = {'curated': 0, 'open_data': 1, 'osm': 2}
    keep = [s for s in cur if s.get('curated')]
    allx = keep + sorted([s for batch in new for s in batch], key=lambda s: rank.get(s.get('origin'), 3))
    res = []
    for s in allx:
        twin = next((r for r in res if dist(r, s) < 30 and ((r['type'] == 'metro') == (s['type'] == 'metro') or s.get('origin') == 'osm')), None)
        if twin is None: res.append(s)
        else:   # доповнюємо відсутні поля з менш пріоритетного джерела
            for k in ('address', 'hint', 'hours', 'accessible'):
                if twin.get(k) in (None, '') and s.get(k) not in (None, ''): twin[k] = s[k]
    return res


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description='Імпорт укриттів з відкритих даних і OSM')
    ap.add_argument('--csv', action='append', default=[]); ap.add_argument('--csv-source', default='Відкриті дані громади (захисні споруди)')
    ap.add_argument('--city', default='Харків'); ap.add_argument('--osm-json'); ap.add_argument('--osm-fetch', action='store_true')
    ap.add_argument('--bbox', default='49.87,36.07,50.13,36.48'); ap.add_argument('--out', default=OUT); ap.add_argument('--dry-run', action='store_true')
    a = ap.parse_args()
    data = json.load(open(OUT, encoding='utf-8'))
    batches, report = [], []
    for f in a.csv:
        rows, skipped = from_csv(open(f, encoding='utf-8-sig').read(), clean(a.csv_source, 200), a.city); batches.append(rows); report.append(f'{f}: {len(rows)} (пропущено без координат: {skipped})')
    if a.osm_json or a.osm_fetch:
        if a.osm_fetch:
            q = OVERPASS.format(b=a.bbox).encode()
            req = urllib.request.Request('https://overpass-api.de/api/interpreter', data=b'data=' + urllib.parse.quote_from_bytes(q).encode(), headers={'User-Agent': 'KharkivSquirrel-shelters-import (school project)'})
            osm = json.load(urllib.request.urlopen(req, timeout=120))
        else: osm = json.load(open(a.osm_json, encoding='utf-8'))
        rows = from_osm(osm); batches.append(rows); report.append(f'OSM: {len(rows)}')
    merged = merge(data['shelters'], *batches)
    counts = {t: sum(1 for s in merged if s['type'] == t) for t in TYPES}
    print('\n'.join(report)); print('разом:', len(merged), counts)
    if not a.dry_run:
        data['shelters'] = merged; data['updated'] = TODAY; data['counts'] = counts
        json.dump(data, open(a.out, 'w', encoding='utf-8'), ensure_ascii=False, indent=0, separators=(',', ':'))
        print('записано', a.out)
