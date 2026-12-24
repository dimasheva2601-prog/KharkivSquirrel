// Імпорт укриттів: варіанти колонок відкритих даних, OSM, злиття дублікатів, перевірені вручну записи не змінюються.
import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, mkdtempSync, copyFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
const ROOT = new URL('..', import.meta.url).pathname;
const run = (...args) => {
  const out = mkdtempSync(tmpdir() + '/sh-') + '/s.json';
  execFileSync('python3', ['tools/import_shelters.py', ...args, '--out', out], { cwd: ROOT });
  return JSON.parse(readFileSync(out, 'utf8')).shelters;
};
const base = JSON.parse(readFileSync(ROOT + 'data/shelters.json', 'utf8')).shelters;

test('відкриті дані: різні назви колонок (shelterLat, shelterLatitude/shelterLontitude з помилкою), коми в числах', () => {
  const s = run('--csv', 'tests/fixtures/opendata_a.csv', '--csv', 'tests/fixtures/opendata_b.csv', '--csv-source', 'Тест');
  const od = s.filter(x => x.origin === 'open_data');
  assert.equal(od.length, 4, od.map(x => x.id).join());   // TEST-3 без координат пропущено; B-2 — дубль TEST-1 (≤ 30 м)
  const t1 = od.find(x => x.id === 'od_TEST-1'), t2 = od.find(x => x.id === 'od_TEST-2'), b1 = od.find(x => x.id === 'od_B-1');
  assert.equal(t1.type, 'civil'); assert.equal(t1.accessible, true); assert.match(t1.hint, /Склад/);
  assert.equal(t2.type, 'simple'); assert.equal(t2.lat, 49.996); assert.equal(t2.accessible, false); assert.match(t2.address, /корп\. А/);
  assert.equal(b1.type, 'dual'); assert.match(b1.hint, /Паркінг/);
  assert.ok(od.find(x => x.id === 'od_TEST-4').name.startsWith('\u2019='), 'формулу не нейтралізовано');
  assert.ok(od.every(x => x.source === 'Тест' && /^\d{4}-\d\d-\d\d$/.test(x.checked)));
});
test('OSM: типи (заклад, захисна споруда, найпростіше), години, доступність; приватні відкинуто; дубль метро не створює нового запису', () => {
  const s = run('--osm-json', 'tests/fixtures/osm_sample.json');
  const osm = s.filter(x => x.origin === 'osm');
  assert.deepEqual(osm.map(x => x.type).sort(), ['civil', 'simple', 'venue']);
  const cafe = osm.find(x => x.type === 'venue'); assert.equal(cafe.name, 'Тестова кав’ярня'); assert.equal(cafe.hours, 'Mo-Su 09:00-21:00'); assert.equal(cafe.accessible, false);
  assert.equal(osm.find(x => x.type === 'civil').accessible, true);
  assert.ok(!osm.some(x => x.id === 'osm_n4'), 'приватне укриття показано');
  assert.ok(/ODbL/.test(osm[0].source));
  assert.equal(s.filter(x => x.type === 'metro').length, base.filter(x => x.type === 'metro').length, 'метро задубльовано');
});
test('перевірені вручну записи (curated) лишаються без змін; пріоритет — відкриті дані громади над OSM', () => {
  const s = run('--csv', 'tests/fixtures/opendata_a.csv', '--osm-json', 'tests/fixtures/osm_sample.json');
  for (const b of base) assert.deepEqual(s.find(x => x.id === b.id), b);
  assert.ok(s.find(x => x.id === 'od_TEST-1') && !s.find(x => x.id === 'osm_n1'), 'OSM-дубль відкритих даних не злито');
});
