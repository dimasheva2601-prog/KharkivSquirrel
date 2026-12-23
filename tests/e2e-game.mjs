// Гейміфікація, збереження, Google Диск (підмінений), AR-компас, листівка, посилання. Екран 360 px.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const need = m => { try { return require('/opt/npm-tools/node_modules/' + m); } catch { return require(m); } };
const pw = need('playwright');
const ROOT = new URL('..', import.meta.url).pathname, PORT = 8794, U = `http://localhost:${PORT}/`;
const OUT = ROOT + 'tests/out/'; mkdirSync(OUT, { recursive: true });
const srv = spawn('python3', ['-m', 'http.server', String(PORT)], { cwd: ROOT, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 900));
const places = JSON.parse(readFileSync(ROOT + 'data/places.json')).places;

const results = [];
const check = async (name, fn) => {
  try { await fn(); results.push({ name, ok: true }); console.log('✔', name); }
  catch (e) { results.push({ name, ok: false, err: String(e.message).slice(0, 400) }); console.log('✘', name, '—', String(e.message).split('\n')[0]); }
};
const assert = (c, m) => { if (!c) throw new Error(m); };
const b = await pw.chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
const day = (o = 0) => { const d = new Date(); d.setDate(d.getDate() + o); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const T0 = Date.now() - 86400000;

async function mk(state, opts = {}) {
  const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, locale: 'uk-UA', permissions: ['camera'], acceptDownloads: true }); ctx.setDefaultTimeout(5000);
  await ctx.route(/tile\.openstreetmap|routing\.openstreetmap|basemaps\.cartocdn|www\.google\.com|wikipedia\.org/, r => r.abort());
  if (opts.clientId) await ctx.route(/js\/config\.js/, async r => { const res = await r.fetch(); r.fulfill({ response: res, body: (await res.text()).replace('GOOGLE_CLIENT_ID: ""', `GOOGLE_CLIENT_ID: "${opts.clientId}"`) }); });
  if (state) await ctx.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('hb.state.v1', s); sessionStorage.setItem('seeded', 1); } }, JSON.stringify(state));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  p.on('popup', pp => pp.close().catch(() => {}));
  return { ctx, p, errs };
}
const st = p => p.evaluate(() => JSON.parse(localStorage.getItem('hb.state.v1')));
const close = async p => { for (let i = 0; i < 3 && await p.$('#sheet:not([hidden])'); i++) { await p.click('.sheet .x').catch(() => {}); await p.waitForTimeout(200); } };
const keyOf = (p, id) => p.evaluate(async id => { const m = await import('./js/plate.js'); const d = await (await fetch('data/places.json')).json(); return m.plateKey(d.places.find(x => x.id === id)); }, id);
async function winGame(p) {
  for (let i = 0; i < 40 && await p.$('.sheet .game, .sheet .order, .sheet button:has-text("Правда"), .sheet button:has-text("Розчистити все")'); i++) {
    const img = await p.$('.sheet .game img'); if (img) { await img.click({ force: true }).catch(() => {}); await p.waitForTimeout(100); continue; }
    const rest = await p.$('.sheet button:has-text("Розчистити все")'); if (rest) { await rest.click(); await p.waitForTimeout(200); continue; }
    const tr = await p.$('.sheet button:has-text("Правда")');
    if (tr) { const n0 = await p.$$eval('.sheet [role=status]', a => a.length); await tr.click(); await p.waitForTimeout(80); if ((await p.$$eval('.sheet [role=status]', a => a.length).catch(() => n0)) > n0) await p.click('.sheet button:has-text("Міф")').catch(() => {}); await p.waitForTimeout(80); continue; }
    for (const x of await p.$$('.sheet .order button:not([disabled])')) { await x.click().catch(() => {}); await p.waitForTimeout(50); }
    await p.waitForTimeout(200);
  }
}

await check('Набір «Сакральний Харків»: четвертий собор дає бонус і досягнення «Колекціонер»', async () => {
  const { ctx, p, errs } = await mk({ cards: { usp: { t: T0, via: 'code' }, blah: { t: T0, via: 'code' }, nik: { t: T0, via: 'code' } }, ach: {}, settings: {} });
  await p.goto(U + '?game=restore'); await p.waitForTimeout(700); await close(p);
  const xp0 = (await st(p)).xp; assert(xp0 === 50 + 50 + 120, 'XP до: ' + xp0);
  await p.goto(U + '?game=restore#p=pokr&k=' + await keyOf(p, 'pokr')); await p.waitForTimeout(900);
  await winGame(p); await p.waitForTimeout(1500);
  const s = await st(p); assert(s.cards.pokr && s.ach.set, 'немає набору'); assert(s.xp >= xp0 + 80 + 60, `XP ${xp0} → ${s.xp}`);
  await close(p); await p.click('nav button:nth-child(4)'); await p.click('#view button:has-text("Набори")'); await p.waitForTimeout(300);
  assert(/✅ Сакральний Харків/.test(await p.textContent('#view')), 'набір не позначено'); await p.screenshot({ path: OUT + 'g1_sets.png' });
  assert(!errs.length, errs.join('|')); await ctx.close();
});
await check('Завдання дня зараховується один раз, +25 XP; серія 3 дні дає «Три дні поспіль»', async () => {
  const { ctx, p } = await mk({ cards: {}, ach: {}, days: [day(-2), day(-1)], settings: {} });
  await p.goto(U + '?game=restore'); await p.waitForTimeout(700); await close(p);
  const q = await p.evaluate(async () => (await import('./js/progress.js')).questOf().id);
  // Робимо все, що може вимагати будь-яке завдання: QR-підтвердження старого рідкісного місця, «Правда чи міф», аудіогід, Street View.
  await p.goto(U + '?game=restore#p=pokr&k=' + await keyOf(p, 'pokr')); await p.waitForTimeout(900); await winGame(p); await p.waitForTimeout(1300); await close(p);
  await p.click('nav button:nth-child(4)'); await p.click('.kcard >> nth=1'); await p.click('.sheet a:has-text("Street View")').catch(() => {});
  await p.click('.sheet button:has-text("Аудіогід")').catch(() => {}); await close(p);
  await p.click('nav button:nth-child(5)'); await p.click('#view button:has-text("Правда чи міф")'); await p.waitForTimeout(300); await winGame(p); await close(p);
  const s = await st(p); assert(s.daily[day()] === q, `завдання ${q} не зараховано: ${JSON.stringify(s.daily)}`);
  assert(s.ach.quest && s.ach.streak3, 'немає досягнень ' + Object.keys(s.ach)); assert(s.xp === 80 + 25, 'XP ' + s.xp);
  await p.click('nav button:nth-child(5)'); await p.waitForTimeout(200); const t = await p.textContent('.quest');
  assert(/виконано/.test(t) && /серія: 3 дні/.test(t), t); await p.screenshot({ path: OUT + 'g2_quest.png' }); await ctx.close();
});
await check('Стрічка часу: усі 13 місць за роком, від 1689 до 1991', async () => {
  const { ctx, p } = await mk({ cards: { derzh: { t: T0, via: 'qr' } }, ach: {}, settings: {} });
  await p.goto(U); await p.waitForTimeout(600); await close(p);
  await p.click('nav button:nth-child(4)'); await p.click('#view button:has-text("Стрічка часу")'); await p.waitForTimeout(300);
  const ys = await p.$$eval('.timeline .yr', a => a.map(x => +x.textContent));
  assert(ys.length === 13 && ys[0] === 1689 && ys.at(-1) === 1991 && ys.every((y, i) => !i || y >= ys[i - 1]), ys.join(','));
  assert(/Держпром/.test(await p.textContent('.timeline li.got')), 'зібране місце без назви');
  await p.screenshot({ path: OUT + 'g3_timeline.png' }); await ctx.close();
});
await check('Файл прогресу: збереження → відновлення на «іншому пристрої» з об’єднанням', async () => {
  const a = await mk({ cards: { derzh: { t: T0, via: 'qr' }, slovo: { t: T0, via: 'code' } }, ach: { first: T0 }, settings: {} });
  await a.p.goto(U); await a.p.waitForTimeout(600); await close(a.p); await a.p.click('nav button:nth-child(5)');
  const [dl] = await Promise.all([a.p.waitForEvent('download'), a.p.click('button:has-text("Зберегти у файл")')]);
  const path = OUT + 'progress.json'; await dl.saveAs(path); await a.ctx.close();
  const saved = JSON.parse(readFileSync(path)); assert(saved.app === 'kharkiv-squirrel' && saved.cards.derzh && !('settings' in saved) && !('anchor' in saved), 'зайве у файлі');
  const c = await mk({ cards: { park: { t: T0, via: 'code' } }, ach: {}, settings: {} });
  await c.p.goto(U); await c.p.waitForTimeout(600); await close(c.p); await c.p.click('nav button:nth-child(5)');
  await c.p.setInputFiles('input[type=file][aria-label="Файл прогресу"]', path); await c.p.waitForTimeout(500);
  const s = await st(c.p); assert(s.cards.derzh && s.cards.slovo && s.cards.park && s.ach.first, JSON.stringify(Object.keys(s.cards)));
  assert(s.xp === 80 + 120 + 30, 'XP після злиття ' + s.xp);   // «Держпром» 80 + «Слово» 120 + парк (незвичайна) 30
  // Зловмисний файл: чужі id, HTML і величезні XP — відкидаються, стан не змінюється.
  writeFileSync(OUT + 'evil.json', JSON.stringify({ app: 'kharkiv-squirrel', xp: 99999, cards: { '<img src=x onerror=alert(1)>': { t: Date.now() } } }));
  await c.p.setInputFiles('input[type=file][aria-label="Файл прогресу"]', OUT + 'evil.json'); await c.p.waitForTimeout(500);
  const s2 = await st(c.p); assert(s2.xp === s.xp && Object.keys(s2.cards).length === 3 && !(await c.p.$('img[src=x]')), 'зловмисний файл змінив стан');
  writeFileSync(OUT + 'notgame.json', JSON.stringify({ hello: 1 }));
  await c.p.setInputFiles('input[type=file][aria-label="Файл прогресу"]', OUT + 'notgame.json'); await c.p.waitForTimeout(300);
  assert(/не з гри/.test(await c.p.textContent('#toast')), 'немає пояснення для чужого файлу'); await c.ctx.close();
});
await check('Google Диск (підмінений): перша синхронізація створює копію в appDataFolder, друга — об’єднує', async () => {
  const { ctx, p, errs } = await mk({ cards: { derzh: { t: T0, via: 'qr' } }, ach: {}, settings: {} }, { clientId: 'test-client.apps.googleusercontent.com' });
  const calls = []; let stored = null;
  await ctx.route('https://accounts.google.com/gsi/client', r => r.fulfill({ contentType: 'text/javascript', body: `window.google={accounts:{oauth2:{initTokenClient:o=>({requestAccessToken:()=>{window.__scope=o.scope;setTimeout(()=>o.callback({access_token:'tok123'}),50)}})}}}` }));
  await ctx.route(/googleapis\.com/, async r => {
    const q = r.request(), u = q.url();
    const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'authorization,content-type', 'access-control-allow-methods': 'GET,POST,PATCH' };
    if (q.method() === 'OPTIONS') return r.fulfill({ status: 204, headers: cors });
    const json = j => r.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify(j) });
    calls.push(`${q.method()} ${u.replace('https://www.googleapis.com', '').split('?')[0]} ${q.headers().authorization || ''}`);
    if (u.includes('/upload/')) { stored = q.postDataBuffer()?.toString() || ''; return json({ id: 'f1' }); }
    if (u.includes('/drive/v3/files?')) return json({ files: stored ? [{ id: 'f1', name: 'bilochka-progress.json' }] : [] });
    if (u.includes('alt=media')) return json({ app: 'kharkiv-squirrel', cards: { park: { t: T0, via: 'code' } }, ach: {}, daily: {}, days: [] });
    r.fulfill({ status: 404 });
  });
  await p.goto(U); await p.waitForTimeout(600); await close(p); await p.click('nav button:nth-child(5)');
  await p.click('button:has-text("Увімкнути копію на Google Диску")'); await p.waitForTimeout(800);
  assert(await p.evaluate(() => window.__scope) === 'https://www.googleapis.com/auth/drive.appdata', 'scope не drive.appdata');
  assert(calls.some(c => c.startsWith('POST /upload/drive/v3/files Bearer tok123')), calls.join(' | '));
  assert(/appDataFolder/.test(stored), 'файл не в appDataFolder: ' + String(stored).slice(0, 300));
  await p.click('button:has-text("Синхронізувати з Google Диском")'); await p.waitForTimeout(800);
  assert(calls.some(c => c.startsWith('PATCH /upload/drive/v3/files/f1')), calls.join(' | '));
  const s = await st(p); assert(s.cards.park && s.cards.derzh && s.settings.drive, 'не обʼєднано');
  await p.screenshot({ path: OUT + 'g4_drive.png' }); assert(!errs.length, errs.join('|')); await ctx.close();
});
await check('Без GOOGLE_CLIENT_ID кнопки Google Диска немає (файл працює)', async () => {
  const { ctx, p } = await mk({ cards: {}, ach: {}, settings: {} });
  await p.goto(U); await p.waitForTimeout(600); await close(p); await p.click('nav button:nth-child(5)');
  assert(!(await p.$('button:has-text("Google Диску")')) && await p.$('button:has-text("Зберегти у файл")'), 'кнопки не ті'); await ctx.close();
});
await check('AR-компас «Навколо»: мітка Палацу праці там, куди дивиться телефон', async () => {
  const usp = places.find(x => x.id === 'usp');
  const { ctx, p, errs } = await mk({ cards: {}, ach: {}, anchor: { lat: usp.lat, lon: usp.lon, t: Date.now() }, settings: {} });
  await p.goto(U); await p.waitForTimeout(600); await close(p);
  await p.click('nav button:nth-child(3)'); await p.click('#view button:has-text("Навколо")'); await p.waitForTimeout(800);
  const fire = h => p.evaluate(h => { const e = new Event('deviceorientationabsolute'); Object.assign(e, { alpha: (360 - h) % 360, absolute: true }); dispatchEvent(e); }, h);
  await fire(130); await p.waitForTimeout(300);   // Палац праці від Успенського — на південний схід (~130°)
  const tag = await p.$('.tag[data-id=prac]'); assert(tag, 'немає мітки Палацу праці');
  const bx = await tag.boundingBox(), cam = await (await p.$('.cam.around')).boundingBox();
  assert(Math.abs(bx.x + bx.width / 2 - (cam.x + cam.width / 2)) < cam.width * 0.2, 'мітка не в центрі');
  await p.screenshot({ path: OUT + 'g5_around.png' });
  await fire(310); await p.waitForTimeout(300); assert(!(await p.$('.tag[data-id=prac]')), 'мітка видна, коли телефон дивиться в інший бік');
  await p.fill('input[aria-label^="Напрям погляду"]', '130'); await p.dispatchEvent('input[aria-label^="Напрям погляду"]', 'input'); await p.waitForTimeout(200);
  assert(await p.$('.tag[data-id=prac]'), 'повзунок не працює');
  await p.click('.tag[data-id=prac]'); await p.waitForTimeout(300);
  assert((await st(p)).ach.around && /Невідомий Хранитель/.test(await p.textContent('.sheet')), 'не відкрилась картка / немає досягнення');
  assert(!errs.length, errs.join('|')); await ctx.close();
});
await check('Листівка: PNG 1080×1350 із даними картки; досягнення «Листівка»', async () => {
  const { ctx, p } = await mk({ cards: { derzh: { t: T0, via: 'qr' } }, ach: {}, settings: {} });
  await p.goto(U); await p.waitForTimeout(600); await close(p);
  await p.click('nav button:nth-child(4)'); await p.click('.kcard >> nth=6');
  const [dl] = await Promise.all([p.waitForEvent('download'), p.click('.sheet button:has-text("Поділитися листівкою")')]);
  await dl.saveAs(OUT + 'g6_card.png'); const buf = readFileSync(OUT + 'g6_card.png');
  assert(buf.readUInt32BE(16) === 1080 && buf.readUInt32BE(20) === 1350 && buf.length > 15000, 'розмір PNG');
  assert((await st(p)).ach.share, 'немає досягнення'); await ctx.close();
});
await check('Посилання: Google Maps, Street View (map_action=pano), Вікіпедія, маршрут у Google Maps пішки', async () => {
  const { ctx, p } = await mk({ cards: {}, ach: {}, settings: {} });
  await p.goto(U); await p.waitForTimeout(600); await close(p);
  await p.click('nav button:nth-child(4)'); await p.click('.kcard >> nth=6');
  const hrefs = await p.$$eval('.sheet .links a', a => a.map(x => x.href));
  const d = places.find(x => x.id === 'derzh');
  assert(hrefs[0] === `https://www.google.com/maps/search/?api=1&query=${d.lat},${d.lon}`, hrefs[0]);
  assert(hrefs[1] === `https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${d.lat},${d.lon}`, hrefs[1]);
  assert(hrefs[2].startsWith('https://uk.wikipedia.org/w/index.php?search='), hrefs[2]);
  await close(p); await p.click('nav button:nth-child(2)');
  const r = await p.getAttribute('#view a:has-text("Google Maps") >> nth=0', 'href');
  assert(/maps\/dir\/\?api=1&origin=[\d.]+,[\d.]+&destination=[\d.]+,[\d.]+&waypoints=.+&travelmode=walking/.test(r), r); await ctx.close();
});

await b.close(); srv.kill();
const pass = results.filter(r => r.ok).length;
writeFileSync(OUT + 'e2e-game-result.json', JSON.stringify({ date: new Date().toISOString(), pass, total: results.length, results }, null, 1));
console.log(`\n${pass}/${results.length} пройдено`);
process.exit(pass === results.length ? 0 : 1);
