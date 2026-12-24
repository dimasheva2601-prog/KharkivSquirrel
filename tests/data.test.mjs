// Перевірка даних: координати в межах міста, джерела, зв’язки маршрутів.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, existsSync } from 'node:fs';
import { dist } from '../js/geo.js';

const J = f => JSON.parse(readFileSync(new URL('../data/' + f, import.meta.url)));
const places = J('places.json').places, routes = J('routes.json').routes, shelters = J('shelters.json').shelters;
const inCity = x => x.lat > 49.87 && x.lat < 50.13 && x.lon > 36.07 && x.lon < 36.48;

test('кожна пам’ятка має унікальний id, джерело, код і рік', () => {
  const ids = new Set();
  for (const p of places) {
    assert.ok(!ids.has(p.id), `дубль ${p.id}`); ids.add(p.id);
    assert.ok(p.source && p.source.length > 5, `${p.id}: немає source`);
    assert.ok(p.code && p.year > 1600 && p.year < 2030, `${p.id}: код/рік`);
    assert.ok(inCity(p), `${p.id}: поза містом`);
    assert.ok(p.rarity >= 1 && p.rarity <= 5, `${p.id}: рідкість`);
  }
});
test('кожна пам’ятка і маршрут мають англійські тексти', () => {
  for (const p of places) for (const k of ['name', 'short', 'text', 'fact', 'keeper']) assert.ok(p[k + '_en'] && p[k + '_en'].length > 2, `${p.id}: немає ${k}_en`);
  for (const r of routes) assert.ok(r.name_en && r.desc_en, `${r.id}: немає EN`);
});
test('коди табличок не повторюються', () => {
  const c = places.map(p => p.code); assert.equal(new Set(c).size, c.length);
});
test('усі зупинки маршрутів існують, сусідні зупинки ближче 2,5 км', () => {
  const byId = Object.fromEntries(places.map(p => [p.id, p]));
  for (const r of routes) {
    assert.ok(r.stops.length >= 3, `${r.id}: замало зупинок`);
    r.stops.forEach((s, i) => {
      assert.ok(byId[s], `${r.id}: немає місця ${s}`);
      if (i && r.mode === 'foot') assert.ok(dist(byId[r.stops[i - 1]], byId[s]) < 2500, `${r.id}: ${r.stops[i - 1]}→${s} задалеко`);
    });
  }
});
test('кожна пам’ятка входить хоча б в один маршрут', () => {
  const used = new Set(routes.flatMap(r => r.stops));
  for (const p of places) assert.ok(used.has(p.id), `${p.id} не в маршруті`);
});
test('укриття мають джерело й дату перевірки, і поруч із кожною пам’яткою центру є укриття до 1,5 км', () => {
  for (const s of shelters) { assert.ok(s.source && s.checked, s.name); assert.ok(inCity(s)); }
  const TYPES = ['metro', 'civil', 'dual', 'simple', 'venue'];
  for (const s of shelters) assert.ok(TYPES.includes(s.type), `${s.id}: невідомий тип ${s.type}`);
  assert.equal(new Set(shelters.map(s => s.id)).size, shelters.length, 'id укриттів повторюються');
  assert.ok(!/^(Станції метро|Укриття — станції)/.test(J('shelters.json').note), 'опис зводить укриття до метро');
  for (const p of places.filter(p => p.id !== 'park')) {
    const m = Math.min(...shelters.map(s => dist(s, p)));
    assert.ok(m < 1500, `${p.id}: найближче укриття ${Math.round(m)} м`);
  }
});
test('AR-накладки існують як файли', () => {
  for (const p of places.filter(p => p.ar)) assert.ok(existsSync(new URL('../' + p.ar, import.meta.url)), p.ar);
});
test('у коді немає ключів API', () => {
  for (const f of ['js/config.js', 'js/app.js', 'index.html']) {
    const s = readFileSync(new URL('../' + f, import.meta.url), 'utf8');
    assert.doesNotMatch(s, /[0-9a-f]{32,}|api[_-]?key\s*[:=]\s*['"][^'"]+/i, f);
  }
});
