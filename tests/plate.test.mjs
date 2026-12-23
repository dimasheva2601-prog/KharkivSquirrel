// Ключі табличок у JS і Python мають збігатися.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { plateKey, parsePlate, norm } from '../js/plate.js';

const places = JSON.parse(readFileSync(new URL('../data/places.json', import.meta.url))).places;

test('нормалізація коду', () => assert.equal(norm(" кон-струкТ ’"), 'КОНСТРУКТ'));
test('відомий ключ Держпрому — 372ccc', async () => assert.equal(await plateKey(places.find(p => p.id === 'derzh')), '372ccc'));
test('ключі JS = ключі Python для всіх місць', async () => {
  const py = execFileSync('python3', ['-c', `
import json,hashlib,re
d=json.load(open('data/places.json'))['places']
n=lambda s: re.sub(r"[’'\`\\s-]","",(s or '').strip().upper())
print(json.dumps({p['id']: hashlib.sha256(f"{p['id']}:{n(p['code'])}".encode()).hexdigest()[:6] for p in d}))`], { cwd: new URL('..', import.meta.url) });
  const want = JSON.parse(py);
  for (const p of places) assert.equal(await plateKey(p), want[p.id], p.id);
});
test('підроблений ключ не проходить', async () => {
  assert.equal(await parsePlate('https://x/#p=derzh&k=000000', places), null);
  assert.equal(await parsePlate('https://x/#p=nope&k=372ccc', places), null);
  assert.equal((await parsePlate('https://x/#p=derzh&k=372ccc', places)).id, 'derzh');
});
