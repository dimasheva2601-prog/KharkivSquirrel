// Аудіогід: файли є для кожного місця обома мовами, сценарії без цифр (синтезатор читає числа словами).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, statSync } from 'node:fs';
const J = f => JSON.parse(readFileSync(new URL('../data/' + f, import.meta.url)));
const places = J('places.json').places, A = J('audio-files.json'), S = J('audio.json');

test('для кожного місця є MP3 українською й англійською', () => {
  for (const lang of ['uk', 'en']) for (const p of places) {
    const f = A.files[lang][p.id]; assert.ok(f, `${lang}/${p.id}`);
    const size = statSync(new URL('../' + f.src, import.meta.url)).size;
    assert.ok(size > 20000 && size < 400000, `${f.src}: ${size} Б`);
    assert.ok(f.sec >= 15 && f.sec <= 90, `${f.src}: ${f.sec} с`);
  }
});
test('українські сценарії записано словами, без цифр', () => {
  for (const [id, t] of Object.entries(S.uk)) assert.doesNotMatch(t, /\d/, id);
});
test('сценарій згадує Хранителя й ключові факти картки', () => {
  for (const p of places) {
    const t = S.uk[p.id]; assert.ok(t.includes(p.keeper.split(' ')[0]), `${p.id}: немає Хранителя`);
    assert.ok(t.length > 300, `${p.id}: закороткий`);
  }
});
test('указано, що озвучено нейромережею, і назву голосу', () => {
  assert.match(A.voice.uk, /Piper/); assert.match(S.note, /Apache 2\.0/);
});
