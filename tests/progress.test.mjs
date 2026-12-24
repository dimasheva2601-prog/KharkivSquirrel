// Гейміфікація й збереження прогресу.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { questOf, QUESTS, streak, computeXP, sanitize, merge, exportData, dayKey, setDone } from '../js/progress.js';

const J = f => JSON.parse(readFileSync(new URL('../data/' + f, import.meta.url)));
const places = J('places.json').places, sets = J('sets.json').sets;
const T = Date.UTC(2026, 11, 20);

test('завдання дня однакове протягом дня й змінюється між днями', () => {
  assert.equal(questOf('2026-12-24').id, questOf('2026-12-24').id);
  const ids = new Set(Array.from({ length: 30 }, (_, i) => questOf(`2026-12-${String(i + 1).padStart(2, '0')}`).id));
  assert.ok(ids.size >= 4, 'замало різних завдань: ' + ids.size);
});
test('серія днів рахує дні поспіль і не рветься, якщо сьогодні ще не грали', () => {
  assert.equal(streak(['2026-12-22', '2026-12-23', '2026-12-24'], '2026-12-24'), 3);
  assert.equal(streak(['2026-12-22', '2026-12-23'], '2026-12-24'), 2);
  assert.equal(streak(['2026-12-20', '2026-12-23'], '2026-12-24'), 1);
  assert.equal(streak(['2026-11-30', '2026-12-01'], '2026-12-01'), 2, 'перехід місяця');
  assert.equal(streak([], '2026-12-24'), 0);
});
test('усі місця наборів існують, набори не порожні', () => {
  const ids = new Set(places.map(p => p.id));
  for (const s of sets) { assert.ok(s.places.length >= 3 && s.bonus > 0 && s.name_en); for (const id of s.places) assert.ok(ids.has(id), `${s.id}: ${id}`); }
});
test('XP = картки + завдання + бонуси наборів', () => {
  const st = { cards: { pokr: { t: T }, usp: { t: T }, blah: { t: T }, nik: { t: T } }, daily: { '2026-12-24': 'any' } };
  assert.ok(setDone(sets.find(s => s.id === 'sacred'), st.cards));
  assert.equal(computeXP(st, places, sets), 80 + 50 + 50 + 120 + 25 + 60);
});
test('злиття не подвоює XP і бере раніший час', () => {
  const a = { cards: { derzh: { t: T + 5, via: 'qr' } }, ach: { first: T + 5 }, daily: {}, days: ['2026-12-23'] };
  const b = { cards: { derzh: { t: T, via: 'code' }, slovo: { t: T } }, ach: { first: T }, daily: { '2026-12-22': 'any' }, days: ['2026-12-22'] };
  const m = merge(a, b);
  assert.equal(m.cards.derzh.t, T); assert.ok(m.cards.slovo); assert.equal(m.ach.first, T); assert.deepEqual(m.days, ['2026-12-22', '2026-12-23']);
  assert.equal(computeXP(merge(m, m), places, sets), computeXP(m, places, sets));
});
test('перевірка файлу відкидає чуже й небезпечне', () => {
  assert.throws(() => sanitize([], places, []), /не файл/);
  assert.throws(() => sanitize({ cards: {} }, places, []), /не з гри/);
  const s = sanitize({ app: 'kharkiv-squirrel', xp: 999999, cards: { derzh: { t: T, via: 'qr' }, '<img onerror=alert(1)>': { t: T }, slovo: { t: 'x' } },
    ach: { first: T, hacker: T }, daily: { '2026-12-24': 'any', bad: 'any', '2026-12-25': 'zzz' }, days: ['2026-12-24', 5, '<b>'] }, places, ['first']);
  assert.deepEqual(Object.keys(s.cards), ['derzh']); assert.deepEqual(Object.keys(s.ach), ['first']);
  assert.deepEqual(Object.keys(s.daily), ['2026-12-24']); assert.deepEqual(s.days, ['2026-12-24']); assert.equal(s.xp, undefined);
});
test('експорт → перевірка повертає ті самі дані', () => {
  const st = { cards: { derzh: { t: T, via: 'qr' } }, ach: { first: T }, daily: { '2026-12-24': 'any' }, days: ['2026-12-24'] };
  const back = sanitize(JSON.parse(JSON.stringify(exportData(st))), places, ['first']);
  assert.deepEqual(back, st);
});
test('dayKey у місцевому часі', () => assert.match(dayKey(new Date(2026, 0, 5, 23, 30)), /^2026-01-05$/));
test('кожне завдання має перевірку', () => { for (const q of QUESTS) assert.equal(typeof q.test, 'function'); });
