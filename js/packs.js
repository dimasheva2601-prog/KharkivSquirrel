// Користувацькі маршрути («пакети»): JSON або CSV (Google Таблиця) за посиланням чи з файлу.
// Чужі дані — небезпечні (CLAUDE.md, принцип 5): лише дозволені домени, ліміти розміру й рядків,
// нейтралізація формул, лише текст (застосунок показує через textContent), без зображень і без укриттів.
// Місця — у будь-якому місті; для місць поза Харковом гра чесно попереджає, що її укриття й статус тривог там не діють.
// Чистий модуль без DOM — його перевіряє tests/packs.test.mjs.

export const FORMAT = 'kharkiv-squirrel-pack';
export const LIMITS = { bytes: 300_000, places: 60, routes: 10, sets: 10, stops: 25 };
const LEN = { name: 80, short: 200, text: 1500, fact: 300, source: 300, keeper: 40, code: 20, desc: 300, author: 80 };
export const HOSTS = ['raw.githubusercontent.com', 'gist.githubusercontent.com', 'github.com', 'gist.github.com', 'docs.google.com', 'drive.google.com'];
export const KHARKIV = { minLat: 49.87, maxLat: 50.13, minLon: 36.07, maxLon: 36.48 };   // Харків: тут діють укриття гри
export const MAX_SET_BONUS = 60;

// Посилання → адреса, яку можна завантажити з браузера (з CORS), або помилка зрозумілою мовою.
export function fetchUrl(input) {
  let u;
  try { u = new URL(String(input).trim()); } catch { throw new Error('Це не схоже на посилання'); }
  if (u.protocol !== 'https:') throw new Error('Потрібне посилання https://');
  if (!HOSTS.includes(u.hostname)) throw new Error(`Посилання з ${u.hostname} не дозволено. Дозволені: GitHub, Gist, Google Таблиці й Диск`);
  if (u.username || u.password) throw new Error('Посилання з логіном і паролем не дозволено');
  // github.com/<user>/<repo>/blob/<branch>/<path> → raw.githubusercontent.com/<user>/<repo>/<branch>/<path>
  if (u.hostname === 'github.com') {
    const m = u.pathname.match(/^\/([^/]+)\/([^/]+)\/(?:blob|raw)\/(.+)$/);
    if (!m) throw new Error('Дайте посилання на сам файл у репозиторії (…/blob/…/route.json)');
    return `https://raw.githubusercontent.com/${m[1]}/${m[2]}/${m[3]}`;
  }
  if (u.hostname === 'gist.github.com') {
    const m = u.pathname.match(/^\/([^/]+)\/([0-9a-f]+)/);
    if (!m) throw new Error('Дайте посилання на gist');
    return `https://gist.githubusercontent.com/${m[1]}/${m[2]}/raw`;
  }
  // Google Таблиця: …/spreadsheets/d/<id>/edit#gid=N → CSV-експорт аркуша (таблиця має бути відкрита «для всіх, хто має посилання»)
  if (u.hostname === 'docs.google.com') {
    const pub = u.pathname.match(/^\/spreadsheets\/d\/e\/([\w-]+)\/pub/);
    if (pub) { u.searchParams.set('output', 'csv'); return u.toString(); }
    const m = u.pathname.match(/^\/spreadsheets\/d\/([\w-]+)/);
    if (!m) throw new Error('З docs.google.com приймаємо лише Google Таблиці');
    const gid = (u.hash.match(/gid=(\d+)/) || u.search.match(/gid=(\d+)/) || [])[1] || '0';
    return `https://docs.google.com/spreadsheets/d/${m[1]}/export?format=csv&gid=${gid}`;
  }
  if (u.hostname === 'drive.google.com') {
    const m = u.pathname.match(/\/file\/d\/([\w-]+)/) || [null, u.searchParams.get('id')];
    if (!m[1]) throw new Error('Дайте посилання на файл Google Диска');
    return `https://drive.google.com/uc?export=download&id=${m[1]}`;
  }
  return u.toString();
}

// Формула на початку клітинки (= + - @, табуляція, повернення каретки) — нейтралізуємо апострофом,
// щоб текст ніколи не виконався як формула, якщо хтось експортує його назад у таблицю.
export const neutral = s => /^[=+\-@\t\r]/.test(s) ? '\u2019' + s : s;
const clean = (v, max) => { if (v == null) return ''; let s = String(v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '').replace(/\s+/g, ' ').trim(); if (s.length > max) s = s.slice(0, max - 1) + '…'; return neutral(s); };
const slug = v => String(v ?? '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '').slice(0, 32);
const num = v => { const n = Number(String(v ?? '').trim().replace(',', '.')); return Number.isFinite(n) ? n : NaN; };
const inCity = (lat, lon) => lat > KHARKIV.minLat && lat < KHARKIV.maxLat && lon > KHARKIV.minLon && lon < KHARKIV.maxLon;
// Будь-яке місто: координати лише мають бути справжніми (не порожні, не 0,0 «острів Нуль», у межах Землі).
const validCoord = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 85 && Math.abs(lon) <= 180 && !(Math.abs(lat) < 0.01 && Math.abs(lon) < 0.01);

// CSV з однієї таблиці: рядок = місце; колонки pack_id, pack_name, author, id, name, lat, lon, …, order — див. docs/AUTHOR_GUIDE.md.
export function fromCSV(text, Papa) {
  const r = Papa.parse(String(text).replace(/^\uFEFF/, ''), { header: true, skipEmptyLines: 'greedy', transformHeader: h => h.trim().toLowerCase() });
  const rows = [...r.data].filter(x => x && Object.values(x).some(v => String(v ?? '').trim()));
  if (!rows.length) throw new Error('Таблиця порожня');
  if (!('id' in rows[0]) || !('lat' in rows[0]) || !('lon' in rows[0])) throw new Error('У таблиці немає колонок id, lat, lon (перший рядок — назви колонок)');
  const meta = rows.find(x => x.pack_id || x.pack_name) || {};
  const ordered = rows.map((x, i) => ({ x, o: num(x.order) })).sort((a, b) => (Number.isFinite(a.o) ? a.o : 1e9) - (Number.isFinite(b.o) ? b.o : 1e9));
  return {
    format: FORMAT, version: 1, id: meta.pack_id, name: meta.pack_name, author: meta.author, source: meta.pack_source || meta.source, description: meta.pack_description,
    places: rows.map(x => ({ id: x.id, name: x.name, name_en: x.name_en, lat: x.lat, lon: x.lon, rarity: x.rarity, year: x.year, keeper: x.keeper, short: x.short, text: x.text, fact: x.fact, code: x.code, source: x.source, radius: x.radius })),
    routes: [{ id: 'route', name: meta.route_name || meta.pack_name, mode: (meta.mode || 'foot').trim(), minutes: meta.minutes, desc: meta.pack_description, stops: ordered.filter(z => Number.isFinite(z.o)).map(z => z.x.id) }],
  };
}

// Перевірка пакета: повертає { pack, warnings } або кидає помилку, якщо пакет непридатний узагалі.
export function validate(raw) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Це не маршрут «Харківської Білочки»');
  if (raw.format && raw.format !== FORMAT) throw new Error('Невідомий формат файлу');
  const warn = [];
  const id = slug(raw.id); if (!id) throw new Error('У маршруту немає id (латиницею, наприклад literary-kharkiv)');
  const pack = { id, name: clean(raw.name, LEN.name) || id, author: clean(raw.author, LEN.author), source: clean(raw.source, LEN.source), description: clean(raw.description, LEN.desc), places: [], routes: [], sets: [] };
  if (!pack.source) warn.push('Немає загального джерела маршруту (поле source)');
  const list = Array.isArray(raw.places) ? raw.places : [];
  if (list.length > LIMITS.places) warn.push(`Місць ${list.length}: взято перші ${LIMITS.places}`);
  const ids = new Set();
  for (const [i, p] of list.slice(0, LIMITS.places).entries()) {
    const row = `Місце ${i + 1}${p && p.name ? ` («${clean(p.name, 40)}»)` : ''}`;
    if (!p || typeof p !== 'object') { warn.push(`${row}: пропущено`); continue; }
    const pid = slug(p.id), lat = num(p.lat), lon = num(p.lon), name = clean(p.name, LEN.name), source = clean(p.source, LEN.source);
    if (!pid) { warn.push(`${row}: немає id — пропущено`); continue; }
    if (ids.has(pid)) { warn.push(`${row}: повтор id «${pid}» — пропущено`); continue; }
    if (!name) { warn.push(`${row}: немає назви — пропущено`); continue; }
    if (!validCoord(lat, lon)) { warn.push(`${row}: немає правильних координат (lat, lon) — пропущено`); continue; }
    if (!source) { warn.push(`${row}: немає джерела фактів (source) — пропущено`); continue; }
    const rarity = Math.min(4, Math.max(0, Math.round(num(p.rarity)) || 0)), year = Math.round(num(p.year));
    const code = clean(p.code, LEN.code).toUpperCase().replace(/[’'`\s-]/g, '');
    ids.add(pid);
    pack.places.push({
      id: `${id}:${pid}`, name, name_en: clean(p.name_en, LEN.name) || undefined, lat, lon,
      radius: Math.min(300, Math.max(40, Math.round(num(p.radius)) || 100)), rarity,
      year: Number.isFinite(year) && year > 800 && year <= new Date().getFullYear() ? year : undefined,
      keeper: clean(p.keeper, LEN.keeper) || 'Хранитель', short: clean(p.short, LEN.short), text: clean(p.text, LEN.text), fact: clean(p.fact, LEN.fact),
      code: code || undefined, source, pack: id, far: !inCity(lat, lon) || undefined,
    });
    if (!code) warn.push(`${row}: немає коду таблички — підтвердити місце можна лише GPS`);
  }
  if (!pack.places.length) throw new Error('У маршруті немає жодного придатного місця');
  const far = pack.places.filter(p => p.far).length;
  if (far) warn.push(`Місць поза Харковом: ${far}. Статус тривог і укриття гри діють лише в Харкові й області — там гра підкаже користуватися офіційними застосунками`);
  const known = new Set(pack.places.map(p => p.id.split(':')[1]));
  for (const [i, r] of (Array.isArray(raw.routes) ? raw.routes : []).slice(0, LIMITS.routes).entries()) {
    const stops = (Array.isArray(r?.stops) ? r.stops : []).map(slug).filter(s => known.has(s)).slice(0, LIMITS.stops);
    if (stops.length < 2) { warn.push(`Маршрут ${i + 1}: менше 2 відомих зупинок — пропущено`); continue; }
    pack.routes.push({ id: `${id}:${slug(r.id) || 'r' + i}`, name: clean(r.name, LEN.name) || pack.name, mode: r.mode === 'car' ? 'car' : 'foot',
      minutes: Math.min(600, Math.max(5, Math.round(num(r.minutes)) || stops.length * 8)), desc: clean(r.desc, LEN.desc), stops: stops.map(s => `${id}:${s}`), pack: id });
  }
  if (!pack.routes.length) {   // без явного маршруту — маршрут з усіх місць у порядку таблиці
    pack.routes.push({ id: `${id}:all`, name: pack.name, mode: 'foot', minutes: pack.places.length * 8, desc: pack.description, stops: pack.places.map(p => p.id), pack: id });
  }
  for (const s of (Array.isArray(raw.sets) ? raw.sets : []).slice(0, LIMITS.sets)) {
    const places = [...new Set((Array.isArray(s?.places) ? s.places : []).map(slug).filter(x => known.has(x)))];
    if (places.length < 2) continue;
    pack.sets.push({ id: `${id}:${slug(s.id) || 'set'}`, name: clean(s.name, LEN.name) || 'Набір', desc: clean(s.desc, LEN.desc), bonus: Math.min(MAX_SET_BONUS, Math.max(0, Math.round(num(s.bonus)) || 30)), places: places.map(x => `${id}:${x}`), pack: id });
  }
  return { pack, warnings: warn };
}

// Розбір тексту файлу: JSON або CSV (за вмістом, а не за розширенням).
export function parse(text, Papa) {
  if (typeof text !== 'string') throw new Error('Порожній файл');
  if (new TextEncoder().encode(text).length > LIMITS.bytes) throw new Error(`Файл завеликий (понад ${LIMITS.bytes / 1000} КБ)`);
  const t = text.replace(/^\uFEFF/, '').trimStart();
  if (t.startsWith('<')) throw new Error('Посилання веде на сторінку, а не на файл. Для Google Таблиці відкрийте доступ «Усі, хто має посилання»');
  if (t.startsWith('{')) { let o; try { o = JSON.parse(t); } catch { throw new Error('Файл JSON зіпсовано'); } return validate(o); }
  if (!Papa) throw new Error('Не вдалося прочитати CSV');
  return validate(fromCSV(t, Papa));
}
