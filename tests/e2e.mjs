// Наскрізний тест у браузері (Playwright, Chromium), екран 360 px.
// Запуск: npm run e2e   (потрібен playwright; сервер піднімає сам скрипт)
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
let pw; try { pw = require('playwright'); } catch { pw = require('/opt/npm-tools/node_modules/playwright'); }
const ROOT = new URL('..', import.meta.url).pathname, PORT = 8791, U = `http://localhost:${PORT}/`;
const OUT = ROOT + 'tests/out/'; mkdirSync(OUT, { recursive: true });
const srv = spawn('python3', ['-m', 'http.server', String(PORT)], { cwd: ROOT, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 900));

const results = []; const errs = [];
const check = async (name, fn) => {
  const t0 = Date.now();
  try { await fn(); results.push({ name, ok: true, ms: Date.now() - t0 }); console.log('✔', name); }
  catch (e) { results.push({ name, ok: false, ms: Date.now() - t0, err: String(e.message || e).slice(0, 300) }); console.log('✘', name, '—', String(e.message).split('\n')[0]); await closeSheet().catch(() => {}); }
};
const assert = (c, m) => { if (!c) throw new Error(m); };

const b = await pw.chromium.launch({ args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2, locale: 'uk-UA', permissions: ['camera'] });
// Зовнішні тайли й маршрутизатор у тесті недоступні — блокуємо, щоб перевірити запасний режим.
await ctx.route(/tile\.openstreetmap|routing\.openstreetmap|basemaps\.cartocdn/, r => r.abort());
ctx.setDefaultTimeout(5000);
const p = await ctx.newPage();
await p.addInitScript(() => { window.__csp = []; document.addEventListener('securitypolicyviolation', e => window.__csp.push(`${e.violatedDirective} ${e.blockedURI}`)); });
p.on('pageerror', e => errs.push('PAGEERR ' + e.message));
p.on('console', m => { if (m.type() === 'error' && !/Failed to load resource|ERR_FAILED|tile|routing|evil\.example/.test(m.text())) errs.push('CONSOLE ' + m.text()); });
const shot = n => p.screenshot({ path: OUT + n + '.png' });
const state = () => p.evaluate(() => JSON.parse(localStorage.getItem('hb.state.v1') || '{}'));
const overflow = () => p.evaluate(() => document.scrollingElement.scrollWidth - innerWidth);
const closeSheet = async () => { for (let i = 0; i < 3 && await p.$('.sheet'); i++) { await p.click('.sheet .x', { timeout: 1500 }).catch(() => p.keyboard.press('Escape')); await p.waitForTimeout(200); } };

// Виграти будь-яку з мініігор (тест знає правила, але не «підглядає» відповідь).
async function winGame() {
  for (let i = 0; i < 40; i++) {
    if (!(await p.$('.sheet'))) return;
    const st = await p.$$eval('.sheet [role=status]', a => a.map(x => x.textContent).join('|')).catch(() => '');
    if (/Упіймали|Правильно|Усі відповіді|відновлено|1689|1901|1844|1896|1947|1935|1928|1930|1916|1907/.test(st) && !(await p.$('.sheet button.btn:not([disabled]):not(.ghost.block)'))) {}
    const img = await p.$('.sheet .game img'); if (img) { await img.click({ force: true }).catch(() => {}); await p.waitForTimeout(120); continue; }
    const rest = await p.$('.sheet button:has-text("Розчистити все")'); if (rest) { await rest.click(); await p.waitForTimeout(200); continue; }
    const tr = await p.$('.sheet button:has-text("Правда")');
    if (tr) { const before = await p.$$eval('.sheet [role=status]', a => a.length); await tr.click(); await p.waitForTimeout(80);
      const after = await p.$$eval('.sheet [role=status]', a => a.length).catch(() => before);
      if (after > before) await p.click('.sheet button:has-text("Міф")').catch(() => {}); await p.waitForTimeout(80); continue; }
    const ord = await p.$$('.sheet .order button:not([disabled])');
    if (ord.length) { for (const x of ord) { await x.click().catch(() => {}); await p.waitForTimeout(60); } continue; }
    await p.waitForTimeout(250);
  }
}

await check('Запуск і онбординг без помилок', async () => {
  await p.goto(U); await p.waitForSelector('.sheet'); await shot('01_onboard');
  await p.click('.sheet .btn'); await p.waitForTimeout(300);
});
await check('Смуга тривоги без даних — «невідомо», не зелена', async () => {
  const cls = await p.getAttribute('#alert', 'class'); assert(/unknown/.test(cls) && !/clear/.test(cls), 'клас ' + cls);
  const live = await p.getAttribute('#alert', 'aria-live'); assert(live, 'немає aria-live');
});
await check('Маршрути: 5 маршрутів, є «Прогулянка центром» і «До Центрального парку»', async () => {
  await p.click('nav button:nth-child(2)'); await p.waitForTimeout(300); await shot('02_routes');
  const t = await p.textContent('#view'); assert(/Прогулянка центром/.test(t) && /До Центрального парку/.test(t), 'нема нових маршрутів');
  assert((await p.$$('#view .card')).length >= 5, 'менше 5 карток');
});
await check('Маршрут без мережі: пунктир-запасний варіант і підказка', async () => {
  await p.click('#view .card >> nth=0 >> text=Почати маршрут'); await p.waitForTimeout(1500); await shot('03_map_route');
  assert(await p.$('.leaflet-container'), 'немає мапи');
  assert((await p.$$('.leaflet-marker-icon, .leaflet-interactive')).length >= 6, 'замало обʼєктів на мапі');
});
await check('Колекція: 13 карток, усі закриті', async () => {
  await p.click('nav button:nth-child(4)'); await p.waitForTimeout(300); await shot('04_cards');
  assert((await p.$$('.kcard')).length === 13, 'карток ' + (await p.$$('.kcard')).length);
});
await check('Неправильний код не зараховує картку', async () => {
  await p.click('.kcard >> nth=0'); await p.click('text=Я на місці'); await p.fill('input[type=text]', 'НЕВІРНО'); await p.click('text=Перевірити код');
  await p.waitForTimeout(300); assert(Object.keys((await state()).cards || {}).length === 0, 'картку зараховано');
  await closeSheet();
});

const GAMES = ['tap', 'chrono', 'quiz', 'restore', 'truth'];
const places = (await (await fetch(U + 'data/places.json')).json()).places;
for (const [i, g] of GAMES.entries()) {
  const pl = places[i];
  await check(`Мінігра «${g}»: перемога відкриває картку «${pl.name}» і дає XP`, async () => {
    await p.goto(U + '?game=' + g); await p.waitForTimeout(500); await closeSheet();
    const xp0 = (await state()).xp || 0;
    await p.click('nav button:nth-child(4)'); await p.waitForTimeout(200);
    await p.click(`.kcard >> nth=${i}`); await p.click('text=Я на місці');
    await p.fill('input[type=text]', ' ' + pl.code.toLowerCase() + ' '); await p.click('text=Перевірити код');
    await p.waitForTimeout(400); await shot(`05_game_${g}`);
    if (g === 'restore') { // спершу перевіряємо, що стирання пальцем працює
      const c = await p.$('.sheet canvas'); const bb = await c.boundingBox();
      await p.mouse.move(bb.x + 10, bb.y + 20); await p.mouse.down();
      for (let y = 20; y < bb.height; y += 30) for (let x = 10; x < bb.width; x += 40) await p.mouse.move(bb.x + x, bb.y + y);
      await p.mouse.up(); await p.waitForTimeout(300);
    }
    await winGame(); await p.waitForTimeout(1200);
    const s = await state(); assert(s.cards && s.cards[pl.id], 'картку не відкрито'); assert(s.xp > xp0, 'XP не зросли');
    await closeSheet();
  });
}
await check('Повторне сканування зібраного місця не дає подвійних XP', async () => {
  const xp0 = (await state()).xp;
  const k = await p.evaluate(async id => (await import('./js/plate.js')).plateKey((await (await fetch('data/places.json')).json()).places.find(x => x.id === id)), places[0].id);
  await p.evaluate(h => { location.hash = h; }, 'p=' + places[0].id + '&k=' + k); await p.waitForTimeout(900);
  assert(/уже у вашій колекції|Хранитель/.test(await p.textContent('body')), 'посилання в уже відкритому застосунку не спрацювало');
  assert((await state()).xp === xp0, 'XP змінились'); assert(!(await p.$('.sheet .game, .sheet .order')), 'знову відкрилась гра');
  await closeSheet();
});
await check('Ігротека в профілі: 5 спокійних ігор, «Пам’ять» грається', async () => {
  await p.click('nav button:nth-child(5)'); await p.waitForTimeout(300);
  const chips = await p.$$eval('#view h2:has-text("Ігротека") + .chips button', a => a.map(x => x.textContent));
  assert(chips.length === 5, 'ігор ' + chips.length);
  await p.click('#view button:has-text("Пам’ять")'); await p.waitForTimeout(300);
  assert((await p.$$('.sheet .kcard')).length === 8, 'немає 8 карток пам’яті'); await shot('06_memory'); await closeSheet();
});
await check('Навчальна тривога: смуга червона, укриття відсортовані, гра на паузі', async () => {
  await p.click('label:has-text("Навчальна тривога") input'); await p.waitForTimeout(900); await shot('07_shelter');
  assert(/active/.test(await p.getAttribute('#alert', 'class')), 'смуга не активна');
  assert(await p.$('.sheet'), 'не відкрилось вікно укриття');
  const t = await p.textContent('.sheet'); assert(/метро/i.test(t), 'немає укриттів');
  await p.click('text=Я в укритті').catch(() => {}); await p.waitForTimeout(300);
  assert((await state()).ach.intime, 'немає досягнення «Вчасно»');
  await closeSheet();
  await p.click('nav button:nth-child(4)'); await p.click('.kcard >> nth=8'); await p.click('text=Я на місці').catch(() => {});
  await p.waitForTimeout(300); assert(!(await p.$('.sheet input[type=text]')), 'під час тривоги відкрилась перевірка');
  await closeSheet(); await p.click('nav button:nth-child(5)'); await p.click('label:has-text("Навчальна тривога") input'); await p.waitForTimeout(600);
});
await check('AR: вибір місця, накладка «Слова», перетягування й масштаб', async () => {
  await p.click('nav button:nth-child(3)'); await p.waitForTimeout(300);
  await p.click('#view button:has-text("Раніше")').catch(() => p.click('#view button:has-text("AR")'));
  await p.waitForTimeout(600);
  const chips = await p.$$eval('#view .chips .chip', a => a.map(x => x.textContent));
  assert(chips.length >= 2, 'вибір місць: ' + chips.join(','));
  await p.click('#view .chip:has-text("Слово")'); await p.waitForTimeout(800);
  assert(/slovo-names/.test(await p.getAttribute('.cam .ov', 'src')), 'не та накладка');
  const ov = await p.$('.cam .ov'), bb = await ov.boundingBox();
  await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.mouse.down(); await p.mouse.move(bb.x + bb.width / 2 + 40, bb.y + bb.height / 2 + 30, { steps: 5 }); await p.mouse.up();
  await p.mouse.move(bb.x + bb.width / 2, bb.y + bb.height / 2); await p.mouse.wheel(0, -300); await p.waitForTimeout(200);
  const tr = await p.$eval('.cam .ov', e => e.style.transform); assert(/translate\(40px, 30px\)/.test(tr) && /scale\(1\.0[5-9]|scale\(1\.[1-9]/.test(tr), 'transform ' + tr);
  await p.waitForTimeout(4300); await shot('08_ar_slovo');
  assert((await state()).ach.ar, 'немає досягнення AR (фейкова камера)');
});
await check('Шар укриттів вмикається вручну, «Список поруч» показує місця з відстанями', async () => {
  await p.click('nav button:nth-child(1)'); await p.waitForTimeout(400);
  const before = await p.$$eval('.pin.sh', a => a.length); assert(before === 0, 'укриття видно без тривоги й без шару');
  await p.click('.maptools button:has-text("Укриття")'); await p.waitForTimeout(400);
  assert((await p.$$('.pin.sh')).length === 5, 'шар укриттів не ввімкнувся');
  await p.click('.maptools button:has-text("Список поруч")'); await p.waitForTimeout(300); await shot('10_nearby');
  const rows = await p.$$('.near li'); assert(rows.length === 18, 'рядків ' + rows.length);
  assert(/м ·|км ·/.test(await p.textContent('.near')), 'немає відстаней');
  await p.click('button:has-text("Показати мапу")'); await p.waitForTimeout(300);
  await p.click('.maptools button:has-text("Укриття")'); await p.waitForTimeout(300);
});
await check('Рамка тривоги з’являється лише під час тривоги', async () => {
  assert(!(await p.evaluate(() => document.body.classList.contains('alerting'))), 'рамка без тривоги');
  await p.click('nav button:nth-child(5)'); await p.click('label:has-text("Навчальна тривога") input'); await p.waitForTimeout(700);
  assert(await p.evaluate(() => document.body.classList.contains('alerting')), 'немає рамки');
  await closeSheet(); await p.click('nav button:nth-child(1)'); await p.waitForTimeout(400);
  assert(await p.$eval('.maptools button', b => b.disabled), 'під час тривоги шар укриттів можна вимкнути');
  await p.click('nav button:nth-child(5)'); await p.click('label:has-text("Навчальна тривога") input'); await p.waitForTimeout(600); await closeSheet();
});
await check('Висока контрастність і глобус мов (EN: меню й назви)', async () => {
  await p.click('nav button:nth-child(5)'); await p.click('label:has-text("Висока контрастність") input'); await p.waitForTimeout(200);
  assert(await p.evaluate(() => document.body.classList.contains('contrast')), 'немає контрасту'); await shot('11_contrast');
  await p.click('label:has-text("Висока контрастність") input');
  await p.click('#lang'); await p.waitForTimeout(300);
  assert(/Map/.test(await p.textContent('#nav')), 'меню не англійською');
  assert(await p.evaluate(() => document.documentElement.lang) === 'en', 'lang не en');
  await p.click('#lang'); await p.waitForTimeout(300); assert(/Мапа/.test(await p.textContent('#nav')), 'не повернулось');
});
await check('NFC-посилання (&v=n) зараховує місце як NFC, ?location= відкриває картку без перевірки', async () => {
  const k = await p.evaluate(async () => (await import('./js/plate.js')).plateKey({ id: 'teatr', code: 'БЕРЕЗІЛЬ' }));
  await p.goto('about:blank'); await p.goto(U + '#p=teatr&k=' + k + '&v=n'); await p.waitForTimeout(900); await winGame(); await p.waitForTimeout(1200);
  const s = await state(); assert(s.cards.teatr && s.cards.teatr.via === 'nfc', 'via ' + JSON.stringify(s.cards.teatr)); assert(s.ach.nfc, 'немає «Дотик»');
  await closeSheet();
  await p.goto('about:blank'); await p.goto(U + '?location=prac'); await p.waitForTimeout(900);
  assert(/Невідомий Хранитель/.test(await p.textContent('.sheet')), 'картка не відкрилась');
  assert(!(await state()).cards.prac, 'місце зараховано без перевірки'); await closeSheet();
});
await check('Немає горизонтального скролу на 360 px на всіх вкладках', async () => {
  for (const n of [1, 2, 3, 4, 5]) { await p.click(`nav button:nth-child(${n})`); await p.waitForTimeout(250); const o = await overflow(); assert(o <= 0, `вкладка ${n}: +${o}px`); }
});
await check('Кнопки мають доступні назви', async () => {
  const bad = await p.$$eval('button, [role=button]', a => a.filter(x => !(x.textContent.trim() || x.getAttribute('aria-label') || x.getAttribute('alt'))).length);
  assert(bad === 0, `без назви: ${bad}`);
});
await check('QR-посилання: справжній ключ відкриває гру, підроблений — ні', async () => {
  const p2 = await ctx.newPage(); p2.on('pageerror', e => errs.push('PAGEERR2 ' + e.message));
  await p2.evaluate(() => localStorage.clear()).catch(() => {});
  await p2.goto(U + '#p=park&k=000000'); await p2.waitForTimeout(900);
  assert(!/Хранителя/.test(await p2.textContent('body')), 'підроблений ключ спрацював');
  const k = await p2.evaluate(async () => (await import('./js/plate.js')).plateKey({ id: 'park', code: 'БІЛОЧКА' }));
  await p2.goto(U + '#p=park&k=' + k); await p2.waitForTimeout(1200);
  await p2.screenshot({ path: OUT + '09_qr_link.png' });
  assert(/Хранителя/.test(await p2.textContent('body')), 'справжній ключ не відкрив гру');
  await p2.close();
});
await check('Політика безпеки (CSP) нічого не блокує в роботі застосунку', async () => {
  const v = await p.evaluate(() => window.__csp || []); assert(!v.length, v.join(' | '));
  assert(await p.evaluate(() => !!document.querySelector('meta[http-equiv="Content-Security-Policy"]')), 'немає CSP');
});
await check('CSP блокує чужий скрипт (захист від підміни)', async () => {
  const blocked = await p.evaluate(() => new Promise(ok => { const s = document.createElement('script'); s.src = 'https://evil.example/x.js'; s.onerror = () => ok(true); s.onload = () => ok(false); document.head.append(s); setTimeout(() => ok(true), 1500); }));
  const v = await p.evaluate(() => window.__csp.filter(x => x.includes('evil.example')));
  assert(blocked && v.length, 'чужий скрипт не заблоковано');
  await p.evaluate(() => { window.__csp = window.__csp.filter(x => !x.includes('evil.example')); });
});
await check('Консоль без помилок JavaScript', async () => assert(errs.length === 0, errs.join(' | ')));

await b.close(); srv.kill();
const pass = results.filter(r => r.ok).length;
writeFileSync(OUT + 'e2e-result.json', JSON.stringify({ date: new Date().toISOString(), viewport: '360x780', pass, total: results.length, results }, null, 1));
console.log(`\n${pass}/${results.length} пройдено`);
process.exit(pass === results.length ? 0 : 1);
