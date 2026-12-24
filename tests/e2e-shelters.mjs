// Укриття різних типів: літери й назви типів на мапі та в списку, фільтри, примітки до підвалів і закладів,
// пропозиція укриття через форму GitHub. Тестові укриття (TEST) вигадані — лише для перевірки інтерфейсу.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';

const require = createRequire(import.meta.url);
const need = m => { try { return require('/opt/npm-tools/node_modules/' + m); } catch { return require(m); } };
const pw = need('playwright');
const ROOT = new URL('..', import.meta.url).pathname, PORT = 8799, U = `http://localhost:${PORT}/`;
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
const close = async p => { for (let i = 0; i < 3 && await p.$('#sheet:not([hidden])'); i++) { await p.click('.sheet .x').catch(() => {}); await p.waitForTimeout(200); } };
const REAL = JSON.parse(readFileSync(ROOT + 'data/shelters.json', 'utf8'));
const T = (id, type, name, lat, lon, x = {}) => ({ id, type, name, lat, lon, source: 'TEST — вигадане укриття для тесту', checked: '2026-12-24', ...x });
const FAKE = { ...REAL, shelters: [...REAL.shelters,
  T('t_cafe', 'venue', 'TEST Кав’ярня з укриттям', 49.9925, 36.2335, { hours: 'Mo-Su 09:00-21:00', accessible: true }),
  T('t_base', 'simple', 'TEST Підвал будинку', 49.9935, 36.2300, { accessible: false }),
  T('t_civ', 'civil', 'TEST Сховище', 49.9950, 36.2290)] };
async function page() {
  const { ctx, p, errs } = await mk({ cards: {}, ach: {}, settings: {}, tips: TIPS });
  await ctx.route('**/data/shelters.json', r => r.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify(FAKE) }));
  await p.goto(U); await p.waitForTimeout(1200); await close(p);
  return { ctx, p, errs };
}

await check('Тривога: у списку різні типи укриттів, у кожного — літера й назва типу, не лише колір', async () => {
  const { ctx, p, errs } = await page();
  await p.click('nav button:nth-child(5)'); await p.waitForTimeout(300);
  await p.click('label:has-text("Навчальна тривога") input'); await p.waitForTimeout(900);
  const t = await p.textContent('.sheet');
  for (const w of ['Метро', 'Заклад з укриттям', 'Найпростіше укриття', 'Захисна споруда']) assert(t.includes(w), 'немає типу ' + w);
  const cafe = await p.textContent('.card.shelter:has-text("TEST Кав’ярня")');
  assert(/Години: Mo-Su/.test(cafe) && /доступне без сходів/.test(cafe) && /години роботи/.test(cafe), cafe);
  const base = await p.textContent('.card.shelter:has-text("TEST Підвал")');
  assert(/зачинені/.test(base) && /є сходи/.test(base), base);
  const letters = await p.$$eval('.sheet .shb', a => [...new Set(a.map(x => x.textContent))].sort().join(''));
  assert(letters === 'ЗМПС', letters);
  await p.screenshot({ path: OUT + 'sh1_types.png', fullPage: true });
  // фільтри: лише заклади; «без сходів»
  await p.click('.sheet .chip:has-text("Заклад з укриттям")'); await p.waitForTimeout(200);
  let names = await p.$$eval('.sheet .card.shelter b', a => a.map(x => x.textContent));
  assert(names.length === 1 && /Кав’ярня/.test(names[0]), names.join());
  await p.click('.sheet .chip:has-text("Усі")'); await p.click('.sheet .chip:has-text("Без сходів")'); await p.waitForTimeout(200);
  names = await p.$$eval('.sheet .card.shelter b', a => a.map(x => x.textContent));
  assert(names.length === 1 && /Кав’ярня/.test(names[0]), 'без сходів: ' + names.join());
  assert(await p.$eval('.sheet .chip:has-text("Без сходів")', b => b.getAttribute('aria-pressed')) === 'true', 'aria-pressed');
  await p.evaluate(AXE);
  const v = await p.evaluate(async () => (await axe.run(document.querySelector('.sheet'), { runOnly: ['wcag2a', 'wcag2aa'] })).violations.filter(x => ['serious', 'critical'].includes(x.impact)).map(x => x.id));
  assert(!v.length, 'axe: ' + v.join());
  assert(!errs.length, errs.join('|')); await ctx.close();
});
await check('Шар укриттів на мапі: літера типу на значку, назва типу в підказці', async () => {
  const { ctx, p, errs } = await page();
  await p.click('nav button:nth-child(1)'); await p.waitForTimeout(600);
  await p.click('.maptools button:has-text("Укриття")').catch(async () => p.click('.maptools button[aria-label*="укрит" i]')); await p.waitForTimeout(500);
  const pins = await p.$$eval('.pin.sh', a => a.map(x => x.textContent + ':' + x.className));
  assert(pins.length === FAKE.shelters.length, 'значків ' + pins.length);
  assert(pins.some(x => x.startsWith('З:') && /t-venue/.test(x)) && pins.some(x => x.startsWith('П:')), pins.join());
  const titles = await p.$$eval('.leaflet-marker-icon[title]', a => a.map(x => x.title));
  assert(titles.some(x => /^Заклад з укриттям.*: TEST Кав’ярня/.test(x)), titles.join('|'));
  assert(!errs.length, errs.join('|')); await ctx.close();
});
await check('«Запропонувати укриття»: форма GitHub з типом, назвою й координатами; кафе і культурні простори серед типів', async () => {
  const { ctx, p, errs } = await page();
  await p.click('nav button:nth-child(5)'); await p.waitForTimeout(300);
  const opts = await p.$$eval('#sgtype option', a => a.map(x => x.textContent));
  assert(opts.some(x => /кафе, культурний простір/.test(x)) && opts.length === 5, opts.join());
  await p.selectOption('#sgtype', 'venue'); await p.fill('#sgname', 'Кафе «Тест», вул. Тестова, 5');
  const [pop] = await Promise.all([ctx.waitForEvent('page'), p.click('button:has-text("Запропонувати на GitHub")')]);
  const u = new URL(pop.url()); await pop.close().catch(() => {});
  assert(u.host === 'github.com' && u.pathname.endsWith('/issues/new'), u.href);
  assert(u.searchParams.get('template') === 'shelter.yml' && /Кафе «Тест»/.test(u.searchParams.get('title')), u.search);
  assert(/Тип: Заклад з укриттям/.test(u.searchParams.get('details')), u.searchParams.get('details'));
  assert(!errs.length, errs.join('|')); await ctx.close();
});

await b.close(); srv.kill();
const pass = results.filter(r => r.ok).length;
writeFileSync(OUT + 'e2e-shelters-result.json', JSON.stringify({ date: new Date().toISOString(), pass, total: results.length, results }, null, 1));
console.log(`\n${pass}/${results.length} пройдено`);
process.exit(pass === results.length ? 0 : 1);
