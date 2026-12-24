// Користувацькі маршрути: посилання, ліміти, перевірка полів, нейтралізація формул, CSV з Google Таблиці.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fetchUrl, parse, validate, neutral, LIMITS } from '../js/packs.js';
import { plateKey } from '../js/plate.js';
// PapaParse — UMD-скрипт для браузера; у тесті запускаємо його як класичний скрипт (як у браузері).
const sandbox = {}; vm.runInNewContext(readFileSync(new URL('../vendor/papaparse.min.js', import.meta.url), 'utf8'), sandbox); const Papa = sandbox.Papa;
const read = f => readFileSync(new URL('../' + f, import.meta.url), 'utf8');

test('посилання: дозволені домени й перетворення на файл', () => {
  assert.equal(fetchUrl('https://github.com/u/r/blob/main/routes/a.json'), 'https://raw.githubusercontent.com/u/r/main/routes/a.json');
  assert.equal(fetchUrl('https://gist.github.com/u/0123abcd'), 'https://gist.githubusercontent.com/u/0123abcd/raw');
  assert.equal(fetchUrl('https://docs.google.com/spreadsheets/d/AbC_1-2/edit#gid=42'), 'https://docs.google.com/spreadsheets/d/AbC_1-2/export?format=csv&gid=42');
  assert.match(fetchUrl('https://docs.google.com/spreadsheets/d/e/2PACX-x/pubhtml'), /output=csv/);
  assert.equal(fetchUrl('https://raw.githubusercontent.com/u/r/main/a.json'), 'https://raw.githubusercontent.com/u/r/main/a.json');
  for (const bad of ['http://raw.githubusercontent.com/a', 'https://evil.example/a.json', 'javascript:alert(1)', 'https://user:pw@github.com/u/r/blob/m/a', 'https://docs.google.com/document/d/x', 'не посилання'])
    assert.throws(() => fetchUrl(bad), Error, bad);
});
test('приклад JSON і шаблон CSV з репозиторію проходять перевірку однаково', () => {
  const a = parse(read('examples/route-example.json'), Papa), b = parse(read('examples/route-template.csv'), Papa);
  for (const r of [a, b]) { assert.equal(r.pack.id, 'school-sumska'); assert.equal(r.pack.places.length, 3); assert.deepEqual(r.pack.routes[0].stops, ['school-sumska:fountain', 'school-sumska:opera', 'school-sumska:garden']); }
  assert.equal(a.warnings.length, 0, a.warnings.join(';')); assert.equal(a.pack.sets[0].bonus, 40);
});
test('ідентифікатори з простором імен пакета — не перетинаються з основною грою', () => {
  const { pack } = parse(read('examples/route-example.json'), Papa);
  assert.ok(pack.places.every(p => p.id.startsWith('school-sumska:') && p.pack === 'school-sumska'));
});
test('нейтралізація формул і керівних символів', () => {
  assert.equal(neutral('=HYPERLINK("x")'), '\u2019=HYPERLINK("x")'); assert.equal(neutral('+1'), '\u2019+1'); assert.equal(neutral('@SUM'), '\u2019@SUM'); assert.equal(neutral('Собор'), 'Собор');
  const { pack } = validate({ id: 't', source: 's', places: [{ id: 'a', name: '=cmd|calc', lat: 50, lon: 36.23, source: 's', text: 'a\u0000b\u0007c' }] });
  assert.equal(pack.places[0].name, '\u2019=cmd|calc'); assert.equal(pack.places[0].text, 'abc');
});
test('HTML лишається текстом (застосунок показує через textContent), зображень і укриттів пакет не має', () => {
  const { pack } = validate({ id: 't', source: 's', shelters: [{ name: 'фейкове укриття' }], places: [{ id: 'a', name: '<img src=x onerror=alert(1)>', image: 'https://evil/x.png', lat: 50, lon: 36.23, source: 's' }] });
  assert.equal(pack.places[0].name, '<img src=x onerror=alert(1)>'); assert.equal(pack.places[0].image, undefined); assert.equal(pack.shelters, undefined);
});
test('бали не можна накрутити: рідкість 0–4, бонус набору ≤ 60', () => {
  const { pack } = validate({ id: 't', source: 's', places: [{ id: 'a', name: 'A', lat: 50, lon: 36.23, source: 's', rarity: 999 }, { id: 'b', name: 'B', lat: 50, lon: 36.231, source: 's', rarity: -5 }],
    sets: [{ id: 'x', places: ['a', 'b'], bonus: 100000 }] });
  assert.equal(pack.places[0].rarity, 4); assert.equal(pack.places[1].rarity, 0); assert.equal(pack.sets[0].bonus, 60);
});
test('будь-яке місто: Київ приймається з попередженням, без координат чи 0,0 — ні; повтори й місця без джерела відкидаються', () => {
  const { pack, warnings } = validate({ id: 't', source: 's', places: [
    { id: 'ok', name: 'OK', lat: '49,99', lon: '36,23', source: 's', code: 'код-1' },
    { id: 'kyiv', name: 'Київ', lat: 50.45, lon: 30.52, source: 's' }, { id: 'ok', name: 'Дубль', lat: 50, lon: 36.23, source: 's' },
    { id: 'zero', name: 'Нуль', lat: 0, lon: 0, source: 's' }, { id: 'nolat', name: 'Без координат', source: 's' },
    { id: '', name: 'Без id', lat: 50, lon: 36.23, source: 's' }, { id: 'nosrc', name: 'Без джерела', lat: 50, lon: 36.23 }, null] });
  assert.deepEqual(pack.places.map(p => p.id), ['t:ok', 't:kyiv']); assert.equal(pack.places[0].lat, 49.99); assert.equal(pack.places[0].code, 'КОД1');
  assert.equal(pack.places[0].far, undefined); assert.equal(pack.places[1].far, true);
  assert.ok(warnings.some(w => /поза Харковом: 1/.test(w)) && warnings.some(w => /повтор/.test(w)) && warnings.some(w => /джерела/.test(w)) && warnings.filter(w => /координат/.test(w)).length === 2, warnings.join(';'));
  assert.throws(() => validate({ id: 't', places: [{ id: 'x', lat: 0, lon: 0 }] }), /жодного придатного/);
});
test('ліміти: розмір файлу, кількість місць, сторінка замість файлу', () => {
  assert.throws(() => parse('{"a":"' + 'x'.repeat(LIMITS.bytes) + '"}', Papa), /завеликий/);
  const many = { id: 't', source: 's', places: Array.from({ length: 80 }, (_, i) => ({ id: 'p' + i, name: 'P' + i, lat: 50, lon: 36.2 + i / 1000, source: 's' })) };
  const r = validate(many); assert.equal(r.pack.places.length, LIMITS.places); assert.ok(r.warnings.some(w => /перші 60/.test(w)));
  assert.throws(() => parse('<!DOCTYPE html><html>', Papa), /сторінку/);
});
test('QR-ключ для місця з пакета рахується так само, як для основних місць', async () => {
  const { pack } = parse(read('examples/route-example.json'), Papa);
  const k = await plateKey(pack.places[0]); assert.match(k, /^[0-9a-f]{6}$/);
});
test('ключ табличок свого маршруту: JS = генератор табличок (Python)', async () => {
  const { execFileSync } = await import('node:child_process');
  const out = execFileSync('python3', ['plates/make_plates.py', '--pack', 'examples/route-example.json', '--keys-only'], { cwd: new URL('..', import.meta.url) }).toString();
  const { pack } = parse(read('examples/route-example.json'), Papa);
  for (const p of pack.places) assert.ok(out.includes(`#p=${p.id}&k=${await plateKey(p)}`), p.id);
});
test('місце без року: гра обирає мінігру без року (інакше «завершили undefined року»)', async () => {
  const G = await import('../js/games.js');
  for (let i = 0; i < 30; i++) assert.ok(['tap', 'restore'].includes(G.keyOf(G.pick({ id: 'x:y', name: 'Без року' }))));
});
