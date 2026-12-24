// Мапа, офлайн, англійська й доступність (Playwright + axe-core), екран 360 px.
// Справжні сервери тайлів у тесті підмінено: тестовий тайл підписано «z/x/y», тож видно, які квадрати запитує мапа.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const need = m => { try { return require('/opt/npm-tools/node_modules/' + m); } catch { return require(m); } };
const pw = need('playwright'), sharp = need('sharp');
const ROOT = new URL('..', import.meta.url).pathname, PORT = 8793, U = `http://localhost:${PORT}/`;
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
const tile = async (label, color) => sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="${color}" stroke="#9aa"/><text x="128" y="134" font-size="20" text-anchor="middle" font-family="sans-serif" fill="#456">${label}</text></svg>`)).png().toBuffer();
const b = await pw.chromium.launch();
const mk = async (routes) => {
  const ctx = await b.newContext({ viewport: { width: 360, height: 780 }, locale: 'uk-UA' }); ctx.setDefaultTimeout(5000);
  const seen = { osm: [], carto: [] };
  await ctx.route(/routing\.openstreetmap/, r => r.abort());
  await ctx.route(/tile\.openstreetmap\.org/, async r => {
    const m = r.request().url().match(/(\d+)\/(\d+)\/(\d+)\.png/); seen.osm.push(m.slice(1).join('/'));
    routes.osm ? r.fulfill({ contentType: 'image/png', body: await tile('OSM ' + m.slice(1).join('/'), '#e9efe4') }) : r.abort();
  });
  await ctx.route(/basemaps\.cartocdn\.com/, async r => {
    const m = r.request().url().match(/(\d+)\/(\d+)\/(\d+)\.png/); seen.carto.push(m.slice(1).join('/'));
    routes.carto ? r.fulfill({ contentType: 'image/png', body: await tile('CARTO ' + m.slice(1).join('/'), '#f2ece2') }) : r.abort();
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', e => errs.push(e.message));
  return { ctx, p, seen, errs };
};
const close = async p => { for (let i = 0; i < 3 && await p.$('#sheet:not([hidden])'); i++) { await p.click('.sheet .x').catch(() => {}); await p.waitForTimeout(200); } };
const tiles = p => p.$$eval('.leaflet-tile', a => a.filter(i => i.complete && i.naturalWidth === 256).length);

// Тайл центру Харкова для масштабу 14 (формула Web Mercator, як у Leaflet).
const z = 14, n = 2 ** z, lat = 49.997, lon = 36.231, rad = lat * Math.PI / 180;
const CENTER = `${z}/${Math.floor((lon + 180) / 360 * n)}/${Math.floor((1 - Math.log(Math.tan(rad) + 1 / Math.cos(rad)) / Math.PI) / 2 * n)}`;

await check(`Мапа запитує тайли центру Харкова (${CENTER}) і малює їх`, async () => {
  const { ctx, p, seen, errs } = await mk({ osm: true, carto: true });
  await p.goto(U); await p.waitForTimeout(800); await close(p); await p.waitForTimeout(1200);
  assert(seen.osm.includes(CENTER), 'немає центрального тайла: ' + seen.osm.join(','));
  assert(await tiles(p) >= 6, 'намальовано тайлів: ' + await tiles(p));
  assert(seen.carto.length === 0, 'запасний сервер викликано без потреби');
  assert((await p.$$('.pin')).length >= 13, 'немає точок');
  await p.screenshot({ path: OUT + 'm1_tiles_osm.png' }); assert(!errs.length, errs.join('|')); await ctx.close();
});
await check('Якщо OSM недоступний, мапа переходить на запасний сервер (CARTO)', async () => {
  const { ctx, p, seen } = await mk({ osm: false, carto: true });
  await p.goto(U); await p.waitForTimeout(800); await close(p); await p.waitForTimeout(2000);
  assert(seen.carto.length > 0, 'запасний сервер не викликано');
  assert(await tiles(p) >= 6, 'запасні тайли не намальовано');
  assert(await p.$eval('.mapnote', e => e.hidden), 'повідомлення показано, хоча мапа є');
  assert(/CARTO/.test(await p.textContent('.leaflet-control-attribution')), 'немає атрибуції CARTO');
  await p.screenshot({ path: OUT + 'm2_tiles_fallback.png' }); await ctx.close();
});
await check('Без жодного сервера тайлів — повідомлення й кнопка «Список поруч»', async () => {
  const { ctx, p } = await mk({ osm: false, carto: false });
  await p.goto(U); await p.waitForTimeout(800); await close(p); await p.waitForTimeout(2200);
  assert(!(await p.$eval('.mapnote', e => e.hidden)), 'немає повідомлення');
  await p.screenshot({ path: OUT + 'm3_no_tiles.png' });
  await p.click('.mapnote button'); await p.waitForTimeout(300);
  assert((await p.$$('.near li')).length >= 11, 'список не відкрився'); await ctx.close();
});
await check('Підказка «Далі» на маршруті: наступна зупинка, відстань і напрям', async () => {
  const { ctx, p } = await mk({ osm: true, carto: true });
  await p.goto(U); await p.waitForTimeout(600); await p.click('.sheet .btn'); await p.waitForTimeout(300);
  await p.click('#view .card >> nth=0 >> text=Почати маршрут'); await p.waitForTimeout(1500);
  let t = await p.textContent('.next'); assert(/Зупинка 1 з 6/.test(t) && /Успенський/.test(t), t);
  // підтверджуємо першу зупинку кодом — підказка перемикається на другу й показує відстань від опорної точки
  await p.click('.next button:has-text("Картка")'); await p.click('text=Я на місці'); await p.fill('input[type=text]', 'ГІРКА'); await p.click('text=Перевірити код');
  await p.waitForTimeout(400);
  await p.evaluate(() => { const s = JSON.parse(localStorage.getItem('hb.state.v1')); s.cards.usp = { t: Date.now(), via: 'code' }; s.anchor = { lat: 49.98992, lon: 36.23064 }; localStorage.setItem('hb.state.v1', JSON.stringify(s)); });
  await p.reload(); await p.waitForTimeout(1500); await close(p);
  t = await p.textContent('.next'); assert(/Зупинка 2 з 6/.test(t) && /Палац праці/.test(t) && /м ·/.test(t), t);
  await p.screenshot({ path: OUT + 'm4_route_next.png' }); await ctx.close();
});
await check('Англійська: меню, назви, тексти пам’яток і маршрутів', async () => {
  const { ctx, p } = await mk({ osm: true, carto: true });
  await p.goto(U); await p.waitForTimeout(600); await close(p);
  await p.evaluate(() => { localStorage.setItem('hb.state.v1', JSON.stringify({ cards: { derzh: { t: 1, via: 'qr' } }, xp: 50, ach: {}, settings: { lang: 'en' } })); });
  await p.reload(); await p.waitForTimeout(800); await close(p);
  await p.click('nav button:nth-child(2)'); await p.waitForTimeout(300);
  assert(/City centre walk/.test(await p.textContent('#view')), 'маршрути не англійською');
  await p.click('nav button:nth-child(4)'); await p.click('.kcard >> nth=6'); await p.waitForTimeout(300);
  const t = await p.textContent('.sheet'); assert(/House of State Industry/.test(t) && /Constructivist/.test(t), t.slice(0, 200));
  await p.screenshot({ path: OUT + 'm5_english.png' }); await ctx.close();
});
await check('Офлайн: після першого відкриття застосунок, дані й укриття працюють без мережі', async () => {
  const { ctx, p } = await mk({ osm: true, carto: true });
  await p.goto(U); await p.waitForTimeout(800);
  await p.evaluate(async () => { await navigator.serviceWorker.ready; });
  await p.reload(); await p.waitForTimeout(1200);   // тепер сторінкою керує service worker
  await ctx.setOffline(true);
  await p.reload(); await p.waitForTimeout(1500); await close(p);
  assert((await p.$$('.pin')).length >= 13, 'без мережі немає точок');
  await p.click('nav button:nth-child(5)'); await p.click('label:has-text("Навчальна тривога") input'); await p.waitForTimeout(800);
  assert(/метро/i.test(await p.textContent('.sheet')), 'без мережі немає укриттів');
  await p.screenshot({ path: OUT + 'm6_offline.png' }); await ctx.close();
});
for (const [name, act] of [['Мапа', async p => {}], ['Маршрути', async p => p.click('nav button:nth-child(2)')], ['Колекція', async p => p.click('nav button:nth-child(4)')],
  ['Профіль', async p => p.click('nav button:nth-child(5)')], ['Укриття (тривога)', async p => { await p.click('nav button:nth-child(5)'); await p.click('label:has-text("Навчальна тривога") input'); await p.waitForTimeout(700); }],
  ['Висока контрастність', async p => { await p.click('nav button:nth-child(5)'); await p.click('label:has-text("Висока контрастність") input'); }]]) {
  await check(`Доступність (axe-core, WCAG 2.1 AA): ${name} — без серйозних і критичних порушень`, async () => {
    const { ctx, p } = await mk({ osm: true, carto: true });
    await p.goto(U); await p.waitForTimeout(700); await close(p); await act(p); await p.waitForTimeout(400);
    await p.evaluate(AXE);   // через DevTools: CSP сторінки лишається ввімкненою
    const r = await p.evaluate(async () => (await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'] })).violations
      .filter(v => v.impact === 'serious' || v.impact === 'critical').map(v => `${v.id}(${v.nodes.length}): ${v.nodes.slice(0, 2).map(n => n.target.join(' ')).join(' ; ')}`));
    await ctx.close(); assert(!r.length, r.join(' | '));
  });
}

await b.close(); srv.kill();
const pass = results.filter(r => r.ok).length;
writeFileSync(OUT + 'e2e-map-result.json', JSON.stringify({ date: new Date().toISOString(), pass, total: results.length, results }, null, 1));
console.log(`\n${pass}/${results.length} пройдено`);
process.exit(pass === results.length ? 0 : 1);
