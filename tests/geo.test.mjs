// Перевірка геометрії та фільтра GPS (node --test).
import test from 'node:test';
import assert from 'node:assert/strict';
import { dist, bearing, fmtDist, compassWord, GpsFilter, boxAround } from '../js/geo.js';

const B = { minLat: 49.87, maxLat: 50.13, minLon: 36.07, maxLon: 36.48 };
const fix = (lat, lon, accuracy, timestamp) => ({ coords: { latitude: lat, longitude: lon, accuracy }, timestamp });

test('відстань Держпром → «Слово» близько 600 м', () => {
  const d = dist({ lat: 50.00639, lon: 36.22722 }, { lat: 50.01175, lon: 36.23209 });
  assert.ok(d > 600 && d < 760, `отримано ${d}`);
});
test('азимут на північ ≈ 0°, на схід ≈ 90°', () => {
  assert.ok(Math.abs(bearing({ lat: 50, lon: 36.2 }, { lat: 50.01, lon: 36.2 })) < 1);
  assert.ok(Math.abs(bearing({ lat: 50, lon: 36.2 }, { lat: 50, lon: 36.21 }) - 90) < 1);
});
test('формат відстані й сторони світу', () => {
  assert.match(fmtDist(80), /м/);
  assert.match(fmtDist(2400), /км/);
  assert.equal(typeof compassWord(0), 'string');
});
test('фільтр відкидає точку поза Харковом', () => {
  assert.equal(new GpsFilter(B).check(fix(50.45, 30.52, 10, 0)).ok, false);
});
test('фільтр відкидає низьку точність', () => {
  assert.equal(new GpsFilter(B).check(fix(50, 36.23, 300, 0)).ok, false);
});
test('фільтр приймає звичайний крок і блокує телепорт на 90 с', () => {
  const f = new GpsFilter(B);
  assert.equal(f.check(fix(50.0000, 36.2300, 10, 0)).ok, true);
  assert.equal(f.check(fix(50.0001, 36.2301, 10, 10000)).ok, true);       // ~13 м за 10 с
  assert.equal(f.check(fix(50.0300, 36.2300, 10, 11000)).ok, false);      // 3 км за 1 с
  assert.equal(f.check(fix(50.0301, 36.2300, 10, 60000)).ok, false);      // ще в карантині
  assert.equal(f.check(fix(50.0302, 36.2300, 10, 105000)).ok, true);      // після 90 с
});
test('фільтр приймає місця користувацьких маршрутів в інших містах, але не будь-де', () => {
  const lviv = boxAround([{ lat: 49.8419, lon: 24.0315 }, { lat: 49.8383, lon: 24.0232 }]);
  const f = new GpsFilter([B, lviv]);
  assert.equal(f.check(fix(49.8400, 24.0300, 10, 0)).ok, true, 'Львів (є маршрут)');
  assert.equal(new GpsFilter([B, lviv]).check(fix(50.45, 30.52, 10, 0)).ok, false, 'Київ (маршруту немає)');
  assert.equal(new GpsFilter([B, null]).check(fix(50, 36.23, 10, 0)).ok, true, 'Харків завжди');
});
