// Користувацькі маршрути: завантаження з GitHub, Google Таблиці й файлу, захист від шкідливих даних, гра й досягнення.
// GitHub і Google підмінено: тест віддає examples/ так, як їх віддав би справжній сервер (з CORS).
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const need = m => { try { return require('/opt/npm-tools/node_modules/' + m); } catch { return require(m); } };
const pw = need('playwright');
const ROOT = new URL('..', import.meta.url).pathname, PORT = 8798, U = `http://localhost:${PORT}/`;
const OUT = ROOT + 'tests/out/'; mkdirSync(OUT, { recursive: true });
const AXE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const JSONPACK = readFileSync(ROOT + 'examples/route-example.json', 'utf8'), CSVPACK = readFileSync(ROOT + 'examples/route-template.csv', 'utf8');
const GH = 'https://github.com/teacher/routes/blob/main/sumska.json', SHEET = 'https://docs.google.com/spreadsheets/d/1AbCdEf/edit#gid=0';
const srv = spawn('python3', ['-m', 'http.server', String(PORT)], { cwd: ROOT, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 900));
const results = [];
const check = async (name, fn) => {
  try { await fn(); results.push({ name, ok: true }); console.log('✔', name); }
  catch (e) { results.push({ name, ok: false, err: String(e.message).slice(0, 400) }); console.log('✘', name, '—', String(e.message).split('\n')[0]); }
};
const assert = (c, m) => { if (!c) throw new Error(m); };
const b = await pw.chromium.launch();
const cors = { 'access-control-allow-origin': '*' };
async function mk(state, extra = {}) {
  const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, locale: 'uk-UA', acceptDownloads: true }); ctx.setDefaultTimeout(5000);
  await ctx.route(/tile\.openstreetmap|routing\.openstreetmap|basemaps\.cartocdn/, r => r.abort());
  await ctx.route('https://raw.githubusercontent.com/**', r => r.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/plain' }, body: extra.gh ?? JSONPACK }));
  // Справжній Google віддає CSV через переадресацію на *.googleusercontent.com (дозволено в CSP); Playwright не перехоплює
  // запит після переадресації, тож тут CSV повертається одразу з адреси експорту.
  await ctx.route('https://docs.google.com/spreadsheets/**', r => { extra.seen?.push(r.request().url()); return r.fulfill({ status: 200, headers: { ...cors, 'content-type': 'text/csv' }, body: CSVPACK }); });
  if (state) await ctx.addInitScript(s => { if (!sessionStorage.seeded) { localStorage.setItem('hb.state.v1', s); sessionStorage.seeded = 1; } }, JSON.stringify(state));
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  await p.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', e => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`)); });
  return { ctx, p, errs };
}
const TIPS = { map: 1, routes: 1, camera: 1, cards: 1, me: 1 };
const st = p => p.evaluate(() => JSON.parse(localStorage.getItem('hb.state.v1')));
const packs = p => p.evaluate(() => JSON.parse(localStorage.getItem('hb.packs.v1') || '[]'));
const close = async p => { for (let i = 0; i < 3 && await p.$('#sheet:not([hidden])'); i++) { await p.click('.sheet .x').catch(() => {}); await p.waitForTimeout(200); } };
async function importUrl(p, url) {
  await p.click('nav button:nth-child(2)'); await p.click('button:has-text("Завантажити маршрут")');
  await p.fill('#packurl', url); await p.click('.sheet button:has-text("Перевірити")'); await p.waitForSelector('.sheet button:has-text("в гру")', { timeout: 4000 });
}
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
async function catchByCode(p, idx, code) {
  await p.click('nav button:nth-child(4)'); await p.waitForTimeout(200);
  await p.click(`.grid >> nth=1 >> .kcard >> nth=${idx}`); await p.click('text=Я на місці');
  await p.fill('input[type=text]', code); await p.click('text=Перевірити код'); await p.waitForTimeout(500); await winGame(p); await p.waitForTimeout(1300); await close(p);
}

await check('GitHub: посилання на файл у репозиторії → попередній перегляд із застереженням → «Додати в гру»', async () => {
  const { ctx, p, errs } = await mk({ cards: {}, ach: {}, settings: {}, tips: TIPS });
  await p.goto(U); await p.waitForTimeout(800); await close(p);
  await importUrl(p, GH);
  const t = await p.textContent('.sheet'); assert(/Шкільна прогулянка Сумською/.test(t) && /3 місць/.test(t) && /не перевіряє команда гри/.test(t) && /Укриття під час тривоги/.test(t), t.slice(0, 300));
  await p.evaluate(AXE); const v = await p.evaluate(async () => (await axe.run('#sheet', { runOnly: ['wcag2a', 'wcag2aa'] })).violations.filter(x => ['serious', 'critical'].includes(x.impact)).map(x => x.id));
  assert(!v.length, 'axe: ' + v.join(','));
  await p.screenshot({ path: OUT + 'u1_preview.png' });
  await p.click('.sheet button:has-text("Додати в гру")'); await p.waitForTimeout(400);
  assert((await packs(p)).length === 1 && (await packs(p))[0].url === GH, 'не збережено');
  assert(/Користувацький маршрут/.test(await p.textContent('#view')) && /Шкільна прогулянка/.test(await p.textContent('#view')), 'немає в маршрутах');
  await p.screenshot({ path: OUT + 'u2_routes.png' });
  await p.click('nav button:nth-child(4)'); await p.waitForTimeout(200);
  assert(/Зібрано 0 з 13/.test(await p.textContent('#view')) && (await p.$$('.grid')).length === 2, 'колекція: основна гра має лишитися 13');
  await p.click('nav button:nth-child(1)'); await p.waitForTimeout(500); assert((await p.$$('.pin')).length >= 16, 'немає точок на мапі');
  assert(!(await p.evaluate(() => window.__csp)).length, 'CSP: ' + await p.evaluate(() => window.__csp.join('|')));
  assert(!errs.length, errs.join('|')); await ctx.close();
});
await check('Google Таблиця: посилання …/edit#gid → CSV-експорт аркуша → той самий маршрут', async () => {
  const seen = []; const { ctx, p } = await mk({ cards: {}, ach: {}, settings: {}, tips: TIPS }, { seen });
  await p.goto(U); await p.waitForTimeout(800); await close(p);
  await importUrl(p, SHEET); await p.click('.sheet button:has-text("Додати в гру")'); await p.waitForTimeout(300);
  assert(seen[0] === 'https://docs.google.com/spreadsheets/d/1AbCdEf/export?format=csv&gid=0', 'адреса експорту: ' + seen[0]);
  const pk = (await packs(p))[0].pack; assert(pk.id === 'school-sumska' && pk.places.length === 3 && pk.routes[0].stops.length === 3, JSON.stringify(pk).slice(0, 200));
  assert(!(await p.evaluate(() => window.__csp)).length, 'CSP заблокував Google: ' + await p.evaluate(() => window.__csp.join('|'))); await ctx.close();
});
await check('Файл із телефона (CSV) і чужий домен — відмова з поясненням', async () => {
  const { ctx, p } = await mk({ cards: {}, ach: {}, settings: {}, tips: TIPS });
  await p.goto(U); await p.waitForTimeout(800); await close(p);
  await p.click('nav button:nth-child(2)'); await p.click('button:has-text("Завантажити маршрут")');
  await p.fill('#packurl', 'https://evil.example/route.json'); await p.click('.sheet button:has-text("Перевірити")'); await p.waitForTimeout(300);
  assert(/не дозволено/.test(await p.textContent('.sheet [role=alert]')), 'немає відмови');
  await p.setInputFiles('.sheet input[type=file]', ROOT + 'examples/route-template.csv'); await p.waitForSelector('.sheet button:has-text("Додати в гру")');
  await p.click('.sheet button:has-text("Додати в гру")'); await p.waitForTimeout(300);
  assert((await packs(p))[0].url === '', 'з файлу'); await ctx.close();
});
await check('Шкідливий маршрут: HTML показано як текст, формули нейтралізовано, бали обмежено; місце в іншому місті — з попередженням', async () => {
  const evil = JSON.stringify({ id: 'evil', name: '<img src=x onerror="window.__pwned=1">', source: 's', places: [
    { id: 'a', name: '<script>window.__pwned=2</script>', lat: 50, lon: 36.23, rarity: 999, source: '=HYPERLINK("http://evil")', code: 'A1', text: '<b onmouseover=alert(1)>x</b>' },
    { id: 'b', name: 'Київ', lat: 50.45, lon: 30.52, source: 's' }], sets: [{ id: 's', places: ['a', 'a'], bonus: 99999 }] });
  const { ctx, p } = await mk({ cards: {}, ach: {}, settings: {}, tips: TIPS }, { gh: evil });
  await p.goto(U); await p.waitForTimeout(800); await close(p);
  await importUrl(p, GH);
  assert(/Попередження: 2/.test(await p.textContent('.sheet')) && /поза Харковом: 1/.test(await p.textContent('.sheet')), 'немає попередження про місце поза Харковом (і про місце без коду)');
  await p.click('.sheet button:has-text("Додати в гру")'); await p.waitForTimeout(300);
  await p.click('nav button:nth-child(4)'); await p.click('.grid >> nth=1 >> .kcard >> nth=0'); await p.waitForTimeout(300);
  assert(!(await p.evaluate(() => window.__pwned)) && !(await p.$('img[src=x]')), 'HTML виконався!');
  assert(/<img src=x/.test(await p.textContent('#view')), 'назву не показано текстом');
  const pk = (await packs(p))[0].pack; assert(pk.places.length === 2 && pk.places[1].far && pk.places[0].rarity === 4 && pk.places[0].source.startsWith('\u2019='), JSON.stringify(pk.places[0]).slice(0, 200));
  assert(pk.sets.length === 0, 'набір з одного місця прийнято'); await ctx.close();
});
await check('Гра на користувацькому маршруті: код таблички → мінігра → картка, «Першовідкривач», набір +40, «Чужими стежками»', async () => {
  const { ctx, p, errs } = await mk({ cards: {}, ach: {}, settings: {}, tips: TIPS });
  await p.goto(U + '?game=restore'); await p.waitForTimeout(800); await close(p);
  await importUrl(p, GH); await p.click('.sheet button:has-text("Додати в гру")'); await p.waitForTimeout(300);
  await p.click('#view .card.user button:has-text("Почати маршрут")'); await p.waitForTimeout(800);
  assert(/Зупинка 1 з 3/.test(await p.textContent('.next')), 'немає підказки маршруту');
  await catchByCode(p, 0, 'фонтан');
  let s = await st(p); assert(s.cards['school-sumska:fountain'] && s.ach.packcard, 'перша картка: ' + JSON.stringify(Object.keys(s.cards)));
  await catchByCode(p, 1, 'ПАРТЕР'); await catchByCode(p, 2, 'сад');
  s = await st(p); assert(s.ach.pack, 'маршрут не зараховано'); assert(s.xp === 30 + 50 + 50 + 40, 'XP ' + s.xp + ' (фонтан 30 + опера 50 + сад 50 + набір 40)');
  assert(!s.ach.all, '«Усі Хранителі» не мають зараховуватися за користувацькі місця');
  await p.screenshot({ path: OUT + 'u3_collection.png' }); assert(!errs.length, errs.join('|')); await ctx.close();
});
await check('QR-табличка користувацького місця, коли маршрут ще не додано: пропонує додати й одразу перевіряє', async () => {
  const { ctx, p } = await mk({ cards: {}, ach: {}, settings: {}, tips: TIPS });
  await p.goto(U + '?game=restore'); await p.waitForTimeout(800); await close(p);
  const k = await p.evaluate(async () => (await import('./js/plate.js')).plateKey({ id: 'school-sumska:opera', code: 'ПАРТЕР' }));
  await p.evaluate(([k, u]) => { location.hash = `p=school-sumska:opera&k=${k}&pack=${encodeURIComponent(u)}`; }, [k, GH]);
  await p.waitForSelector('.sheet button:has-text("Додати в гру")'); await p.click('.sheet button:has-text("Додати в гру")'); await p.waitForTimeout(900);
  await winGame(p); await p.waitForTimeout(1300);
  const s = await st(p); assert(s.cards['school-sumska:opera']?.via === 'qr', JSON.stringify(s.cards)); await ctx.close();
});
await check('Посилання ?pack=… відкриває попередній перегляд; без натискання нічого не додається', async () => {
  const { ctx, p } = await mk({ cards: {}, ach: {}, settings: {}, tips: TIPS });
  await p.goto(U + '?pack=' + encodeURIComponent(GH)); await p.waitForSelector('.sheet button:has-text("Додати в гру")');
  assert((await packs(p)).length === 0, 'додано без згоди'); await ctx.close();
});
await check('Видалення маршруту: зникає з гри, картки лишаються; зіпсоване сховище маршрутів не ламає гру', async () => {
  const { ctx, p, errs } = await mk({ cards: { 'school-sumska:fountain': { t: Date.now() - 1e6, via: 'code' } }, ach: {}, settings: {}, tips: TIPS });
  await p.goto(U); await p.waitForTimeout(800); await close(p);
  await importUrl(p, GH); await p.click('.sheet button:has-text("Додати в гру")'); await p.waitForTimeout(300);
  await p.reload(); await p.waitForTimeout(800); await close(p);
  await p.click('nav button:nth-child(2)'); assert(/Шкільна прогулянка/.test(await p.textContent('#view')), 'не збереглось після перезавантаження');
  await p.click('.pack button:has-text("Видалити")'); await p.waitForTimeout(300);
  assert(!(await p.$('#view .card.user')) && (await st(p)).cards['school-sumska:fountain'], 'видалення');
  await p.evaluate(() => localStorage.setItem('hb.packs.v1', '[{"pack":{"id":"<x>","places":"зламано"}}, 5, null]'));
  await p.reload(); await p.waitForTimeout(800); await close(p); await p.click('nav button:nth-child(2)');
  assert(!errs.length, errs.join('|')); await ctx.close();
});
await check('Файл прогресу переносить картки користувацьких маршрутів навіть на пристрій без маршруту', async () => {
  const { ctx, p } = await mk({ cards: {}, ach: {}, settings: {}, tips: TIPS });
  await p.goto(U); await p.waitForTimeout(700); await close(p);
  writeFileSync(OUT + 'prog-pack.json', JSON.stringify({ app: 'kharkiv-squirrel', cards: { 'school-sumska:garden': { t: Date.now() - 1e6, via: 'code' }, derzh: { t: Date.now() - 1e6, via: 'qr' } }, ach: {}, daily: {}, days: [] }));
  await p.click('nav button:nth-child(5)'); await p.setInputFiles('input[aria-label="Файл прогресу"]', OUT + 'prog-pack.json'); await p.waitForTimeout(400);
  const s = await st(p); assert(s.cards['school-sumska:garden'] && s.cards.derzh && s.xp === 80, JSON.stringify(s.cards) + ' xp ' + s.xp);
  await importUrl(p, GH); await p.click('.sheet button:has-text("Додати в гру")'); await p.waitForTimeout(300);
  assert((await st(p)).xp === 80 + 50, 'після додавання маршруту картка не зарахувалась'); await ctx.close();
});

await check('Маршрут в іншому місті (Львів): GPS там приймається; харківська тривога не діє — «невідомо» й поради замість харківських укриттів', async () => {
  const lviv = JSON.stringify({ id: 'lviv', name: 'Львів: площа Ринок', source: 's', places: [
    { id: 'ratusha', name: 'Ратуша', lat: 49.8419, lon: 24.0315, source: 'Wikipedia', code: 'РАТУША', year: 1835 },
    { id: 'opera', name: 'Оперний театр', lat: 49.8441, lon: 24.0262, source: 'Wikipedia', code: 'ОПЕРА', year: 1900 }] });
  const { ctx, p, errs } = await mk({ cards: {}, ach: {}, settings: {}, tips: TIPS }, { gh: lviv });
  // функція тривог каже «тривога в Харківській області»
  await ctx.route(/js\/config\.js/, async r => { const res = await r.fetch(); r.fulfill({ response: res, body: (await res.text()).replace('ALERTS_URL: ""', 'ALERTS_URL: "https://alerts.test.workers.dev/"') }); });
  await ctx.route('https://alerts.test.workers.dev/**', r => r.fulfill({ status: 200, headers: { ...cors, 'content-type': 'application/json' }, body: JSON.stringify({ status: 'active', updated: new Date().toISOString() }) }));
  await ctx.grantPermissions(['geolocation']); await ctx.setGeolocation({ latitude: 49.8420, longitude: 24.0310, accuracy: 15 });
  await p.goto(U + '?game=restore'); await p.waitForTimeout(1200); await close(p);
  await importUrl(p, GH); assert(/поза Харковом: 2/.test(await p.textContent('.sheet')), 'немає попередження'); await p.click('.sheet button:has-text("Додати в гру")'); await p.waitForTimeout(300);
  // GPS у Львові: фільтр приймає позицію біля місць маршруту
  await p.reload(); await p.waitForTimeout(2500); await close(p);   // маршрут у Львові встановлено, дозвіл є — GPS вмикається сам
  await p.click('nav button:nth-child(4)'); await p.click('.grid >> nth=1 >> .kcard >> nth=0'); await p.waitForTimeout(200);
  assert(/статус тривог і укриття гри тут не діють/.test(await p.textContent('.sheet')), 'немає попередження в картці');
  await p.click('.sheet button:has-text("Я на місці")'); await p.click('.sheet button:has-text("Перевірити за GPS")'); await p.waitForTimeout(2500); await winGame(p); await p.waitForTimeout(1300); await close(p);
  const s = await st(p); assert(s.cards['lviv:ratusha']?.via === 'gps', 'GPS у Львові не зараховано: ' + JSON.stringify(s.cards));
  // тепер гра знає, що людина у Львові: харківська тривога → «невідомо», без автоматичного вікна харківських укриттів
  await p.reload(); await p.waitForTimeout(2500);
  const cls = await p.getAttribute('#alert', 'class'), txt = await p.textContent('#alert');
  assert(cls.includes('unknown') && !cls.includes('active') && /поза Харківщиною/.test(txt), `${cls} «${txt}»`);
  assert(!(await p.$('#sheet:not([hidden])')), 'відкрилось вікно харківських укриттів');
  await p.click('#alert'); await p.waitForTimeout(300);
  const sh = await p.textContent('.sheet'); assert(/знає укриття лише в Харкові/.test(sh) && /112/.test(sh) && !/метро/i.test(sh), sh.slice(0, 200));
  await p.screenshot({ path: OUT + 'u4_lviv.png' }); await close(p);
  await p.click('nav button:nth-child(1)'); await p.waitForTimeout(600);
  const c = await p.evaluate(() => { const m = document.querySelector('#map'); return m && m._leaflet_id ? 1 : 0; }); assert(c, 'мапа');
  assert(!errs.length, errs.join('|')); await ctx.close();
});

await b.close(); srv.kill();
const pass = results.filter(r => r.ok).length;
writeFileSync(OUT + 'e2e-packs-result.json', JSON.stringify({ date: new Date().toISOString(), pass, total: results.length, results }, null, 1));
console.log(`\n${pass}/${results.length} пройдено`);
process.exit(pass === results.length ? 0 : 1);
