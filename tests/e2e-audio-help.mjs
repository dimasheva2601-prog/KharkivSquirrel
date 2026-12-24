// Аудіогід (MP3 від нейромережі), інструкції, підказки, стійкість до збоїв. Екран 360 px.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const need = m => { try { return require('/opt/npm-tools/node_modules/' + m); } catch { return require(m); } };
const pw = need('playwright');
const ROOT = new URL('..', import.meta.url).pathname, PORT = 8795, U = `http://localhost:${PORT}/`;
const OUT = ROOT + 'tests/out/'; mkdirSync(OUT, { recursive: true });
const AXE = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const srv = spawn('python3', ['-m', 'http.server', String(PORT)], { cwd: ROOT, stdio: 'ignore' });
await new Promise(r => setTimeout(r, 900));
const results = [];
const check = async (name, fn) => {
  try { await fn(); results.push({ name, ok: true }); console.log('✔', name); }
  catch (e) { results.push({ name, ok: false, err: String(e.message).slice(0, 400) }); console.log('✘', name, '—', String(e.message).split('\n')[0]); }
};
const assert = (c, m) => { if (!c) throw new Error(m); };
const b = await pw.chromium.launch({ args: ['--autoplay-policy=no-user-gesture-required', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream'] });
const T0 = Date.now() - 86400000;
async function mk(state, setup, opt = {}) {
  const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, locale: 'uk-UA', permissions: ['camera'], ...opt }); ctx.setDefaultTimeout(5000);
  await ctx.route(/tile\.openstreetmap|routing\.openstreetmap|basemaps\.cartocdn|google\.com|wikipedia/, r => r.abort());
  if (setup) await setup(ctx);
  if (state !== undefined) await ctx.addInitScript(s => { if (!sessionStorage.getItem('seeded')) { localStorage.setItem('hb.state.v1', s); sessionStorage.setItem('seeded', 1); } }, typeof state === 'string' ? state : JSON.stringify(state));
  // Стежимо за всіма звуками, і створеними через new Audio() (їх немає в DOM).
  await ctx.addInitScript(() => { const A = window.Audio; window.__auds = []; window.Audio = function (src) { const a = new A(src); window.__auds.push(a); return a; }; });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  const media = []; p.on('request', r => { if (r.url().includes('/audio/')) media.push(r.url().replace(U, '')); });
  return { ctx, p, errs, media };
}
const st = p => p.evaluate(() => JSON.parse(localStorage.getItem('hb.state.v1')));
const close = async p => { for (let i = 0; i < 3 && await p.$('#sheet:not([hidden])'); i++) { await p.click('.sheet .x').catch(() => {}); await p.waitForTimeout(200); } };
const NOTIPS = { map: 1, routes: 1, camera: 1, cards: 1, me: 1 };
const openDerzh = async p => { await p.click('nav button:nth-child(4)'); await p.click('.kcard >> nth=6'); await p.waitForTimeout(300); };

await check('Аудіогід: MP3 від нейромережі грає, пауза, швидкість 1,25×, перемотування, текст для читання', async () => {
  const { ctx, p, errs, media } = await mk({ cards: { derzh: { t: T0, via: 'qr' } }, ach: {}, settings: {}, tips: NOTIPS });
  await p.goto(U); await p.waitForTimeout(800); await close(p); await openDerzh(p);
  assert(/Озвучено нейромережею \(ШІ\): Piper TTS/.test(await p.textContent('.player')), 'немає позначки про ШІ-озвучення');
  await p.click('.player button:has-text("Слухати")'); await p.waitForTimeout(1800);
  assert(media.some(m => m.endsWith('audio/uk/derzh.mp3')), 'не запитано audio/uk/derzh.mp3: ' + media.join(','));
  const t1 = await p.evaluate(() => document.querySelector('.player .small').textContent);
  assert(/^0:0[1-9] \/ 0:3\d$/.test(t1), 'час не йде: ' + t1);
  await p.click('.player .chip'); assert(await p.textContent('.player .chip') === '1.25×', 'швидкість');
  await p.click('.player button:has-text("Пауза")'); await p.waitForTimeout(300); assert(/Слухати/.test(await p.textContent('.player .btn')), 'пауза не спрацювала');
  await p.fill('.player input[type=range]', '20'); await p.dispatchEvent('.player input[type=range]', 'input');
  await p.click('.player button:has-text("Слухати")'); await p.waitForTimeout(600);
  assert(/^0:2\d/.test(await p.evaluate(() => document.querySelector('.player .small').textContent)), 'перемотування не спрацювало');
  await p.click('.player summary'); assert(/Держпрому/.test(await p.textContent('.player details p')), 'немає тексту');
  assert((await st(p)).ach.audio, 'немає досягнення «Слухач»');
  await close(p); await p.waitForTimeout(300);
  assert(await p.evaluate(() => window.__auds.length > 0 && window.__auds.every(a => a.paused)), 'аудіо грає після закриття картки хрестиком');
  // те саме для тапу поза вікном і Escape
  await openDerzh(p); await p.click('.player .btn'); await p.waitForTimeout(900); await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  assert(await p.evaluate(() => window.__auds.every(a => a.paused)), 'аудіо грає після Escape');
  await p.screenshot({ path: OUT + 'a1_player.png' }); assert(!errs.length, errs.join('|')); await ctx.close();
});
await check('Англійська: аудіогід англійським голосом (audio/en)', async () => {
  const { ctx, p, media } = await mk({ cards: { derzh: { t: T0, via: 'qr' } }, ach: {}, settings: { lang: 'en' }, tips: NOTIPS });
  await p.goto(U); await p.waitForTimeout(800); await close(p); await openDerzh(p);
  await p.click('.player .btn'); await p.waitForTimeout(1200);
  assert(media.some(m => m.endsWith('audio/en/derzh.mp3')), media.join(',')); assert(/en-gb-alan/.test(await p.textContent('.player')), 'голос');
  await ctx.close();
});
await check('Без аудіофайла (немає мережі й кешу) — повідомлення й голос телефона', async () => {
  const { ctx, p, errs } = await mk({ cards: { derzh: { t: T0, via: 'qr' } }, ach: {}, settings: {}, tips: NOTIPS }, ctx => ctx.route(/\/audio\//, r => r.abort()));
  await p.goto(U); await p.waitForTimeout(800); await close(p); await openDerzh(p);
  await p.click('.player .btn'); await p.waitForTimeout(800);
  assert(/голос телефона/.test(await p.textContent('#toast')), 'немає повідомлення: ' + await p.textContent('#toast'));
  assert(!errs.length, errs.join('|')); await ctx.close();
});
await check('Прослуханий аудіогід зберігається й грає без інтернету (service worker)', async () => {
  const { ctx, p } = await mk({ cards: { derzh: { t: T0, via: 'qr' } }, ach: {}, settings: {}, tips: NOTIPS });
  await p.goto(U); await p.waitForTimeout(800); await p.evaluate(async () => { await navigator.serviceWorker.ready; });
  await p.reload(); await p.waitForTimeout(1000); await close(p); await openDerzh(p);
  await p.click('.player .btn'); await p.waitForTimeout(2000); await close(p);
  await p.waitForFunction(async () => (await (await caches.open('hb-audio')).keys()).length > 0, null, { timeout: 5000 });
  await ctx.setOffline(true); await p.reload(); await p.waitForTimeout(1200); await close(p); await openDerzh(p);
  await p.click('.player .btn'); await p.waitForTimeout(1500);
  assert(!/недоступний/.test(await p.textContent('#toast')), 'без мережі не грає з кешу');
  assert(/Пауза/.test(await p.textContent('.player .btn')), 'не грає'); await ctx.close();
});
await check('«Як грати»: кнопка «?» у шапці, 7 кроків і 6 питань, відповіді розгортаються', async () => {
  const { ctx, p } = await mk({ cards: {}, ach: {}, settings: {}, tips: NOTIPS });
  await p.goto(U); await p.waitForTimeout(700); await close(p);
  await p.click('#help'); await p.waitForTimeout(300);
  assert((await p.$$('.help li')).length === 7 && (await p.$$('.faq')).length === 6, 'не той вміст');
  await p.click('.faq >> nth=0 >> summary'); assert(await p.$eval('.faq', d => d.open), 'не розгорнулось');
  await p.evaluate(AXE);   // через DevTools: CSP сторінки лишається ввімкненою
  const v = await p.evaluate(async () => (await axe.run('#sheet', { runOnly: ['wcag2a', 'wcag2aa'] })).violations.filter(x => ['serious', 'critical'].includes(x.impact)).map(x => x.id));
  assert(!v.length, 'axe: ' + v.join(',')); await p.screenshot({ path: OUT + 'a2_help.png' }); await ctx.close();
});
await check('Новачок: вступ має кнопку «Як грати — коротко»', async () => {
  const { ctx, p } = await mk();
  await p.goto(U); await p.waitForTimeout(800);
  await p.click('.sheet button:has-text("Як грати")'); await p.waitForTimeout(300);
  assert((await p.$$('.help li')).length === 7, 'не відкрилось'); await ctx.close();
});
await check('Підказки: одна на кожній вкладці при першому відкритті, «Зрозуміло» ховає назавжди', async () => {
  const { ctx, p } = await mk({ cards: {}, ach: {}, settings: {} });
  await p.goto(U); await p.waitForTimeout(800); await close(p);
  for (const n of [2, 3, 4, 5]) { await p.click(`nav button:nth-child(${n})`); await p.waitForTimeout(250); assert(await p.$('.tip'), 'немає підказки на вкладці ' + n); }
  await p.click('.tip .x2'); await p.reload(); await p.waitForTimeout(800); await close(p);
  await p.click('nav button:nth-child(5)'); await p.waitForTimeout(250); assert(!(await p.$('.tip')), 'підказка повернулась');
  await p.click('nav button:nth-child(4)'); await p.waitForTimeout(250); assert(await p.$('.tip'), 'інші підказки зникли теж');
  await p.screenshot({ path: OUT + 'a3_tip.png' }); await ctx.close();
});
await check('Клавіатура: вікно отримує фокус, Tab не виходить за його межі, Escape закриває й повертає фокус', async () => {
  const { ctx, p } = await mk({ cards: { derzh: { t: T0, via: 'qr' } }, ach: {}, settings: {}, tips: NOTIPS });
  await p.goto(U); await p.waitForTimeout(800); await close(p);
  await p.click('nav button:nth-child(4)'); await p.focus('.kcard >> nth=6'); await p.keyboard.press('Enter'); await p.waitForTimeout(300);
  assert(await p.evaluate(() => document.querySelector('#sheet').contains(document.activeElement)), 'фокус не у вікні');
  for (let i = 0; i < 25; i++) await p.keyboard.press('Tab');
  assert(await p.evaluate(() => document.querySelector('#sheet').contains(document.activeElement)), 'фокус вийшов за межі вікна');
  assert(await p.evaluate(() => document.querySelector('.sheet-in').getAttribute('aria-label')) === 'Держпром', 'вікно без назви');
  await p.keyboard.press('Escape'); await p.waitForTimeout(200);
  assert(await p.$eval('#sheet', s => s.hidden), 'Escape не закрив');
  assert(await p.evaluate(() => document.activeElement.classList.contains('kcard')), 'фокус не повернувся на картку');
  const outline = await p.evaluate(() => getComputedStyle(document.activeElement).outlineStyle); assert(outline !== 'none', 'немає видимого фокуса');
  await ctx.close();
});
await check('Зони натискання ≥ 44×44 на всіх вкладках і в картці (крім посилань атрибуції мапи)', async () => {
  const { ctx, p } = await mk({ cards: { derzh: { t: T0, via: 'qr' } }, ach: {}, route: { id: 'centre', t: 1 }, settings: {}, tips: NOTIPS });
  await p.goto(U); await p.waitForTimeout(900); await close(p);
  // Перемикач у налаштуваннях натискають усім рядком-підписом (label.sw), тож міряємо рядок, а не галочку.
  const small = () => p.$$eval('button, a, input:not([type=file]), summary, label.sw, .leaflet-marker-icon.leaflet-interactive', a => a.filter(e => { const r = e.getBoundingClientRect(); return r.width && r.height && !e.closest('.leaflet-control-attribution') && !(e.tagName === 'INPUT' && e.closest('label.sw')) && (r.width < 44 || r.height < 44); })
    .map(e => `${e.tagName.toLowerCase()}.${e.className} «${(e.textContent || e.getAttribute('aria-label') || '').trim().slice(0, 16)}» ${Math.round(e.getBoundingClientRect().width)}×${Math.round(e.getBoundingClientRect().height)}`));
  const bad = [];
  for (const n of [1, 2, 3, 4, 5]) { await p.click(`nav button:nth-child(${n})`); await p.waitForTimeout(400); bad.push(...await small()); }
  await p.click('nav button:nth-child(4)'); await p.click('.kcard >> nth=6'); await p.waitForTimeout(300); bad.push(...await small());
  assert(!bad.length, [...new Set(bad)].join(' | ')); await ctx.close();
});
await check('Непередбачена помилка: зрозуміле повідомлення, гра працює далі', async () => {
  const { ctx, p } = await mk({ cards: {}, ach: {}, settings: {}, tips: NOTIPS });
  await p.goto(U); await p.waitForTimeout(700); await close(p);
  await p.evaluate(() => setTimeout(() => { throw new Error('тестова помилка'); }));
  await p.waitForTimeout(300); assert(/прогрес збережено/.test(await p.textContent('#toast')), 'немає повідомлення');
  await p.click('nav button:nth-child(2)'); await p.waitForTimeout(300); assert(/Маршрути/.test(await p.textContent('#view h1')), 'навігація зламалась'); await ctx.close();
});
await check('Перший запуск без даних (сервер недоступний) — екран «Спробувати ще раз», а не порожнеча', async () => {
  const { ctx, p } = await mk(undefined, ctx => ctx.route(/data\/places\.json/, r => r.fulfill({ status: 500, body: '' })));
  await p.goto(U); await p.waitForTimeout(900);
  assert(/Не вдалося завантажити гру/.test(await p.textContent('#view')) && await p.$('#view button:has-text("Спробувати ще раз")'), 'немає екрана помилки');
  await ctx.close();
});
await check('Зіпсоване збереження в браузері не ламає гру', async () => {
  const { ctx, p, errs } = await mk('{"cards":[1,2],"ach":"x","days":"y","daily":null,"settings":5,"xp":"много"}');
  await p.goto(U); await p.waitForTimeout(900); await close(p);
  for (const n of [1, 2, 4, 5]) { await p.click(`nav button:nth-child(${n})`); await p.waitForTimeout(250); }
  const s = await st(p); assert(!Array.isArray(s.cards) && Array.isArray(s.days) && typeof s.xp === 'number', JSON.stringify(s).slice(0, 200));
  assert(!errs.length, errs.join('|')); await ctx.close();
});

const axeSerious = p => p.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })).violations.filter(x => ['serious', 'critical'].includes(x.impact)).map(x => `${x.id}: ${x.nodes.slice(0, 3).map(n => n.target.join(' ')).join(' ; ')}`));
await check('Темна тема: вмикається за налаштуванням телефона, контраст без серйозних порушень на 5 екранах', async () => {
  const { ctx, p } = await mk({ cards: { derzh: { t: T0, via: 'qr' } }, ach: { first: T0 }, settings: {}, tips: NOTIPS }, null, { colorScheme: 'dark' });
  await p.goto(U); await p.waitForTimeout(800); await close(p);
  assert(await p.evaluate(() => document.body.classList.contains('dark')), 'темна тема не ввімкнулась');
  assert(await p.getAttribute('meta[name=theme-color]', 'content') === '#17120E', 'колір панелі браузера');
  await p.evaluate(AXE);
  const bad = [];
  for (const n of [1, 2, 4, 5]) { await p.click(`nav button:nth-child(${n})`); await p.waitForTimeout(350); bad.push(...(await axeSerious(p)).map(x => n + ' ' + x)); if (n === 4) await p.screenshot({ path: OUT + 'a5_dark_cards.png' }); }
  await p.click('nav button:nth-child(4)'); await p.click('.kcard >> nth=6'); await p.waitForTimeout(300); bad.push(...(await axeSerious(p)).map(x => 'картка ' + x));
  await p.screenshot({ path: OUT + 'a6_dark_card.png' });
  assert(!bad.length, bad.join(' | ')); await ctx.close();
});
await check('Тема вручну: «Світла» перекриває темну систему, вибір зберігається', async () => {
  const { ctx, p } = await mk({ cards: {}, ach: {}, settings: {}, tips: NOTIPS }, null, { colorScheme: 'dark' });
  await p.goto(U); await p.waitForTimeout(700); await close(p); await p.click('nav button:nth-child(5)');
  await p.click('.seg button:has-text("Світла")'); await p.waitForTimeout(200);
  assert(!(await p.evaluate(() => document.body.classList.contains('dark'))), 'не перемкнулось');
  await p.reload(); await p.waitForTimeout(700); assert(!(await p.evaluate(() => document.body.classList.contains('dark'))), 'не збереглось');
  await p.click('nav button:nth-child(5)'); await p.waitForTimeout(200);
  assert(await p.getAttribute('.seg button:has-text("Світла")', 'aria-checked') === 'true', 'aria-checked'); await ctx.close();
});
await check('Нова версія: після оновлення service worker з’являється плашка «Оновити»', async () => {
  const { ctx, p } = await mk({ cards: {}, ach: {}, settings: {}, tips: NOTIPS });
  await p.goto(U); await p.waitForTimeout(800); await p.evaluate(async () => { await navigator.serviceWorker.ready; });
  await p.reload(); await p.waitForTimeout(800); await close(p);
  assert(await p.$eval('#updbar', e => e.hidden), 'плашка без оновлення');
  await p.evaluate(() => navigator.serviceWorker.dispatchEvent(new Event('controllerchange'))); await p.waitForTimeout(200);
  assert(!(await p.$eval('#updbar', e => e.hidden)), 'немає плашки оновлення'); await ctx.close();
});
await check('Швидкий старт: сканер jsQR (≈ 250 КБ) не вантажиться, доки не відкрито QR-камеру без BarcodeDetector', async () => {
  const reqs = [];
  const { ctx, p } = await mk({ cards: {}, ach: {}, settings: {}, tips: NOTIPS }, async ctx => { await ctx.addInitScript(() => { delete window.BarcodeDetector; }); });
  p.on('request', r => { if (r.url().includes('jsQR')) reqs.push(r.url()); });
  await p.goto(U); await p.waitForTimeout(900); await close(p);
  assert(!(await p.evaluate(() => 'jsQR' in window)), 'jsQR завантажено одразу');
  await p.click('nav button:nth-child(3)'); await p.waitForTimeout(1500);
  assert(await p.evaluate(() => typeof window.jsQR === 'function'), 'jsQR не завантажився для сканера'); await ctx.close();
});

await check('Статус тривоги з функції: свіжа «тривоги немає» — зелений; застаріла, помилка чи дивна відповідь — сірий «невідомо»; тривога — укриття', async () => {
  const cases = [['fresh', 'clear'], ['stale', 'unknown'], ['500', 'unknown'], ['weird', 'unknown'], ['active', 'active']];
  for (const [kind, want] of cases) {
    const { ctx, p } = await mk({ cards: {}, ach: {}, settings: {}, tips: NOTIPS }, async ctx => {
      await ctx.route(/js\/config\.js/, async r => { const res = await r.fetch(); r.fulfill({ response: res, body: (await res.text()).replace('ALERTS_URL: ""', 'ALERTS_URL: "https://alerts.test.workers.dev/"') }); });
      await ctx.route('https://alerts.test.workers.dev/**', r => {
        const now = new Date().toISOString(), old = new Date(Date.now() - 10 * 60000).toISOString(), h = { 'access-control-allow-origin': '*', 'content-type': 'application/json' };
        const body = { fresh: { status: 'clear', updated: now }, stale: { status: 'clear', updated: old }, weird: { status: 'green' }, active: { status: 'active', updated: now } }[kind];
        return kind === '500' ? r.fulfill({ status: 500, headers: h, body: '{"status":"clear"}' }) : r.fulfill({ status: 200, headers: h, body: JSON.stringify(body) });
      });
    });
    await p.goto(U); await p.waitForTimeout(1200);
    const cls = await p.getAttribute('#alert', 'class');
    assert(cls.includes(want) && (want === 'clear' || !cls.includes('clear')), `${kind}: очікував ${want}, маю «${cls}»`);
    if (want === 'active') assert(/укриття/i.test(await p.textContent('.sheet')), 'не відкрито укриття');
    await ctx.close();
  }
});

await b.close(); srv.kill();
const pass = results.filter(r => r.ok).length;
writeFileSync(OUT + 'e2e-audio-help-result.json', JSON.stringify({ date: new Date().toISOString(), pass, total: results.length, results }, null, 1));
console.log(`\n${pass}/${results.length} пройдено`);
process.exit(pass === results.length ? 0 : 1);
