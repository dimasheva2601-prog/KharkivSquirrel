// Функція тривог: помилка або дивна відповідь API — завжди «невідомо», ніколи «тривоги немає».
import test from 'node:test';
import assert from 'node:assert/strict';
const W = (await import('../worker/alerts-worker.js')).default;
const store = new Map();
globalThis.caches = { default: { match: async () => null, put: async (k, v) => store.set(k.url, v) } };
const run = async (api, origin = 'https://dimasheva2601-prog.github.io') => {
  globalThis.fetch = async () => api();
  const res = await W.fetch(new Request('https://w.example/', { headers: { origin } }), { UA_ALARM_KEY: 'k', ALLOWED_ORIGIN: 'https://dimasheva2601-prog.github.io, https://localhost' }, { waitUntil() {} });
  return { body: await res.json(), cors: res.headers.get('access-control-allow-origin') };
};
const json = (j, status = 200) => new Response(JSON.stringify(j), { status, headers: { 'content-type': 'application/json' } });
test('повітряна тривога → active', async () => assert.equal((await run(() => json([{ activeAlerts: [{ type: 'AIR' }] }]))).body.status, 'active'));
test('лише INFO → clear (INFO не вмикає «Укриття»)', async () => assert.equal((await run(() => json([{ activeAlerts: [{ type: 'INFO' }] }]))).body.status, 'clear'));
test('немає тривог → clear', async () => assert.equal((await run(() => json([{ activeAlerts: [] }]))).body.status, 'clear'));
for (const [name, api] of [['401 (ключ відкликано)', () => json({ message: 'Unauthorized' }, 401)], ['429 (ліміт)', () => json([], 429)],
  ['порожній масив', () => json([])], ['об’єкт замість масиву', () => json({ activeAlerts: [] })], ['не JSON', () => new Response('<html>')], ['мережа впала', () => { throw new Error('net'); }]])
  test(`${name} → unknown, а не clear`, async () => assert.equal((await run(api)).body.status, 'unknown'));
test('CORS: GitHub Pages і Android-застосунок (https://localhost)', async () => {
  assert.equal((await run(() => json([{ activeAlerts: [] }]), 'https://localhost')).cors, 'https://localhost');
  assert.equal((await run(() => json([{ activeAlerts: [] }]), 'https://evil.example')).cors, 'https://dimasheva2601-prog.github.io');
});
