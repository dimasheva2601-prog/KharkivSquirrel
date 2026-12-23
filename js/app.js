// «Харківська Білочка» — гра-путівник без власного сервера.
// Усе працює в браузері: дані — статичні JSON, прогрес — у сховищі пристрою.
import { dist, bearing, fmtDist, compassWord, GpsFilter } from './geo.js';
import { routeBetween } from './route.js';
import * as Games from './games.js';
import * as Plate from './plate.js';
const { norm, plateKey } = Plate;
import { startQr, startAr, stopCamera } from './camera.js';

const CFG = window.HB_CONFIG;
const $ = (s, r = document) => r.querySelector(s);
const el = (tag, attrs = {}, ...kids) => {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k.startsWith('on')) e.addEventListener(k.slice(2), v);
    else if (v !== false && v != null) e.setAttribute(k, v === true ? '' : v);
  }
  for (const k of kids.flat()) if (k != null) e.append(k.nodeType ? k : document.createTextNode(String(k)));
  return e;
};

// ---------- дані ----------
const RAR = ['Звичайна', 'Незвичайна', 'Рідкісна', 'Епічна', 'Легендарна'];
const RXP = [20, 30, 50, 80, 120];
const LEVELS = [[0, 'Білченя'], [100, 'Мандрівниця'], [300, 'Знавець'], [600, 'Хранителька'], [1000, 'Легенда міста']];
const ACH = [
  ['first', '🌰', 'Перший крок', 'Зібрати першого Хранителя'],
  ['five', '🧺', 'Дослідник', 'Зібрати 5 Хранителів'],
  ['all', '👑', 'Пам’ять міста', 'Зібрати всіх Хранителів'],
  ['heart', '❤️', 'Серце міста', 'Пройти маршрут «Серце міста»'],
  ['words', '📖', 'Слово', 'Пройти маршрут «Від Сумської до «Слова»»'],
  ['centre', '🏛️', 'Центр', 'Пройти маршрут «Прогулянка центром»'],
  ['park', '🐿️', 'Скляна білочка', 'Дійти маршрутом до Центрального парку'],
  ['qr', '🔳', 'Сканер', 'Підтвердити місце QR-кодом'],
  ['nfc', '📶', 'Дотик', 'Підтвердити місце NFC-міткою таблички'],
  ['code', '🔤', 'Уважний', 'Підтвердити місце кодом з таблички'],
  ['gps', '📡', 'Чесний сигнал', 'Підтвердити місце через GPS'],
  ['ar', '🕰️', 'Крізь час', 'Побачити втрачене місце в режимі «Раніше / зараз»'],
  ['intime', '⏱️', 'Вчасно', 'Дійти до укриття за 5 хвилин після тривоги'],
  ['calm', '🕊️', 'Спокій', 'Зіграти 3 мініігри під час тривоги'],
  ['audio', '🔊', 'Слухач', 'Прослухати аудіогід біля пам’ятки'],
  ['evening', '🌙', 'Вечірній дослідник', 'Упіймати Хранителя після 17:00']
];

let D = { places: [], routes: [], shelters: [], shNote: '' };
const byId = id => D.places.find(p => p.id === id);

// ---------- стан ----------
const KEY = 'hb.state.v1';
const S = Object.assign({ cards: {}, xp: 0, ach: {}, route: null, settings: { big: false, calm: false, lang: 'uk', drill: false }, anchor: null, shelterGames: 0 }, safeLoad());
function safeLoad() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }
function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* приватний режим */ } }
const level = () => { let r = LEVELS[0], next = null; for (let i = 0; i < LEVELS.length; i++) if (S.xp >= LEVELS[i][0]) { r = LEVELS[i]; next = LEVELS[i + 1] || null; } return { name: r[1], from: r[0], next }; };

function toast(t, ms = 2600) { const b = $('#toast'); b.textContent = t; b.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => b.classList.remove('on'), ms); }
function award(id) { if (S.ach[id]) return; S.ach[id] = Date.now(); save(); const a = ACH.find(x => x[0] === id); if (a) toast(`Досягнення: ${a[1]} ${a[2]}`); }
function hdr() { const L = level(); $('#lvl').textContent = `${L.name} · ${S.xp} XP`; document.body.classList.toggle('big', !!S.settings.big); document.body.classList.toggle('calm', !!S.settings.calm); document.body.classList.toggle('contrast', !!S.settings.contrast); document.documentElement.lang = S.settings.lang === 'en' ? 'en' : 'uk'; const g = $('#lang'); if (g) { const t = S.settings.lang === 'en' ? 'EN' : 'UA'; g.textContent = t; g.setAttribute('aria-label', `${t} — змінити мову інтерфейсу (Language)`); } }

// ---------- мова ----------
// Інтерфейс поки українською; англійською — назви місць і основні підписи (наступний етап — тексти).
const EN = { 'Мапа': 'Map', 'Маршрути': 'Routes', 'Камера': 'Camera', 'Колекція': 'Collection', 'Профіль': 'Profile' };
const tr = t => S.settings.lang === 'en' ? (EN[t] || t) : t;
const nm = p => S.settings.lang === 'en' && p.name_en ? p.name_en : p.name;
// Поле запису мовою інтерфейсу: f(p, 'text') → p.text_en англійською, якщо переклад є.
const f = (x, k) => (S.settings.lang === 'en' && x[k + '_en']) || x[k];

// ---------- тривога ----------
const ALERT = { status: 'unknown', since: null, updated: null };
async function pollAlerts() {
  let st = 'unknown', upd = null;
  if (S.settings.drill) { st = 'active'; upd = new Date().toISOString(); }
  else if (CFG.ALERTS_URL) {
    try {
      const r = await fetch(CFG.ALERTS_URL, { cache: 'no-store' });
      const j = await r.json();
      if (j && (j.status === 'active' || j.status === 'clear')) { st = j.status; upd = j.updated || null; }
    } catch { st = 'unknown'; }
  }
  if (st === 'active' && ALERT.status !== 'active') { ALERT.since = Date.now(); S.shelterGames = 0; }
  const changed = st !== ALERT.status;
  ALERT.status = st; ALERT.updated = upd;
  paintAlert();
  document.body.classList.toggle('alerting', st === 'active');
  if (changed && st === 'active') openShelter();
  if (changed && cur === 'map') renderMap();
}
function paintAlert() {
  const b = $('#alert'), t = $('#alertText');
  b.className = 'alert ' + ALERT.status;
  t.textContent = ALERT.status === 'active' ? (S.settings.drill ? 'Навчальна тривога! Натисніть — найближче укриття' : `Повітряна тривога! ${CFG.ALERTS_REGION}. Натисніть — укриття`)
    : ALERT.status === 'clear' ? `Тривоги немає · ${CFG.ALERTS_REGION}`
    : 'Статус тривоги невідомий — орієнтуйтеся на сирени';
}
const alertOn = () => ALERT.status === 'active';

// ---------- позиція ----------
const filter = new GpsFilter(CFG.CITY_BOUNDS);
const POS = { ok: null, why: 'GPS ще не запитано', watch: null };
function startGps() {
  if (POS.watch != null || !navigator.geolocation) return;
  POS.why = 'шукаємо сигнал…';
  POS.watch = navigator.geolocation.watchPosition(p => {
    const r = filter.check(p);
    if (r.ok) { POS.ok = r.pos; POS.why = null; } else { POS.why = r.why; }
    if (mapState.me && POS.ok) mapState.me.setLatLng([POS.ok.lat, POS.ok.lon]);
    else if (mapState.map && POS.ok) addMe();
  }, e => { POS.why = e.code === 1 ? 'доступ до геолокації заборонено' : 'сигнал недоступний'; }, { enableHighAccuracy: true, maximumAge: 5000, timeout: 20000 });
}
// Опорна точка: останнє точно підтверджене місце (QR, код, камера) — працює без GPS.
const here = () => POS.ok || S.anchor;

// ---------- навігація ----------
const TABS = [
  ['map', 'Мапа', '<path d="M9 4 3 6v14l6-2 6 2 6-2V4l-6 2-6-2Z"/><path d="M9 4v14M15 6v14"/>'],
  ['routes', 'Маршрути', '<circle cx="6" cy="19" r="3"/><path d="M9 19h8.5a3.5 3.5 0 0 0 0-7h-11a3.5 3.5 0 0 1 0-7H15"/><circle cx="18" cy="5" r="3"/>'],
  ['camera', 'Камера', '<path d="M14.5 4h-5L7 7H4a2 2 0 0 0-2 2v9a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2V9a2 2 0 0 0-2-2h-3l-2.5-3z"/><circle cx="12" cy="13" r="3"/>'],
  ['cards', 'Колекція', '<rect x="3" y="4" width="13" height="17" rx="2"/><path d="M19 7v13a2 2 0 0 1-2 2H8"/>'],
  ['me', 'Профіль', '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>']
];
let cur = 'map';
function nav() {
  const n = $('#nav'); n.innerHTML = '';
  for (const [id, label, svg] of TABS) {
    const b = el('button', { 'aria-current': String(cur === id), onclick: () => go(id) });
    b.innerHTML = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${svg}</svg>`;
    b.append(el('span', {}, tr(label))); n.append(b);
  }
}
function go(id) { stopCamera(); cur = id; nav(); ({ map: renderMap, routes: renderRoutes, camera: renderCamera, cards: renderCards, me: renderMe })[id](); $('#view').focus({ preventScroll: true }); }

// ---------- шторка ----------
function sheet(build) {
  const s = $('#sheet'), body = $('.sheet-body', s); body.innerHTML = ''; build(body); s.hidden = false;
  const close = () => { s.hidden = true; stopCamera(); };
  $('.x', s).onclick = close; s.onclick = e => { if (e.target === s) close(); };
  return close;
}
const closeSheet = () => { $('#sheet').hidden = true; stopCamera(); };

// ---------- мапа ----------
const mapState = { map: null, me: null, layer: null };
function addMe() { if (!POS.ok) return; mapState.me = L.marker([POS.ok.lat, POS.ok.lon], { icon: L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [18, 18] }), interactive: false }).addTo(mapState.map); }
function renderMap() {
  const v = $('#view'); v.innerHTML = '';
  if (S.settings.list) return renderNearby(v);
  const box = el('div', { id: 'map', role: 'region', 'aria-label': 'Мапа Харкова з Хранителями пам’яток' }); v.append(box);
  const m = L.map(box, { zoomControl: false, attributionControl: true }).setView([49.997, 36.231], 14);
  addBaseLayer(m, box);
  L.control.zoom({ position: 'topright' }).addTo(m);
  mapState.map = m; mapState.me = null; mapState.layer = L.layerGroup().addTo(m);
  // Туман пам’яті: світла вуаль над містом із «вікнами» навколо зібраних Хранителів.
  const holes = Object.keys(S.cards).map(id => byId(id)).filter(Boolean).map(p => circleRing(p, 260));
  L.polygon([[[50.2, 35.9], [50.2, 36.6], [49.8, 36.6], [49.8, 35.9]], ...holes], { stroke: false, fillColor: '#F5E4D2', fillOpacity: alertOn() ? 0.15 : 0.38, interactive: false }).addTo(m);
  for (const p of D.places) {
    const got = !!S.cards[p.id];
    const html = got ? `<div class="pin got"><img src="img/logo.svg" alt=""></div>` : `<div class="pin locked">?</div>`;
    L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', html, iconSize: [40, 40], iconAnchor: [20, 20] }), title: got ? nm(p) : 'Невідомий Хранитель', alt: got ? nm(p) : 'Невідомий Хранитель' })
      .addTo(mapState.layer).on('click', () => openPlace(p));
  }
  // Шар укриттів: вмикає користувач, а під час тривоги — завжди, навіть якщо шар вимкнено.
  if (alertOn() || S.settings.shelters) for (const s of D.shelters) L.marker([s.lat, s.lon], { icon: L.divIcon({ className: '', html: '<div class="pin sh">М</div>', iconSize: [34, 34], iconAnchor: [17, 17] }), title: s.name }).addTo(mapState.layer).on('click', () => openShelter(s.id));
  if (S.route) drawActiveRoute();
  addMe();
  const bar = el('div', { class: 'mapbar' });
  if (alertOn()) bar.append(el('button', { class: 'btn red', onclick: () => openShelter() }, 'Найближче укриття'));
  else if (!S.route) bar.append(el('button', { class: 'btn', onclick: () => go('routes') }, 'Обрати маршрут'));
  bar.append(el('button', { class: 'btn alt', onclick: () => { startGps(); if (POS.ok) m.setView([POS.ok.lat, POS.ok.lon], 16); else toast(`GPS: ${POS.why || 'немає сигналу'}. Гра працює й без нього — підтверджуйте місця QR-кодом.`, 4200); } }, 'Де я?'));
  const lay = el('div', { class: 'maptools' },
    el('button', { class: 'chip', 'aria-pressed': String(alertOn() || !!S.settings.shelters), disabled: alertOn() ? '' : null, title: alertOn() ? 'Під час тривоги шар укриттів увімкнено завжди' : 'Показати укриття', onclick: () => { S.settings.shelters = !S.settings.shelters; save(); renderMap(); } }, '🛡 Укриття'),
    el('button', { class: 'chip', onclick: () => { S.settings.list = true; save(); renderMap(); } }, '☰ Список поруч'));
  if (!alertOn()) lay.querySelector('button').removeAttribute('disabled');
  if (S.route && !alertOn()) bar.prepend(routeNext());
  v.append(lay, bar);
}
// Підказка маршруту: наступна незібрана зупинка, відстань і напрям від позиції або опорної точки.
function routeNext() {
  const r = D.routes.find(x => x.id === S.route.id); if (!r) return el('span');
  const done = r.stops.filter(id => S.cards[id]).length, nextId = r.stops.find(id => !S.cards[id]);
  const box = el('div', { class: 'next', role: 'status', 'aria-live': 'polite' });
  if (!nextId) {
    box.append(el('b', {}, `Маршрут «${f(r, 'name')}» пройдено! 🎉`), el('span', { class: 'small' }, `${done} з ${r.stops.length} Хранителів зібрано.`),
      el('button', { class: 'chip', onclick: () => { S.route = null; save(); renderMap(); } }, 'Завершити'));
    return box;
  }
  const p = byId(nextId), pos = here();
  box.append(el('span', { class: 'small' }, `Зупинка ${done + 1} з ${r.stops.length}`),
    el('b', {}, `Далі: ${nm(p).replace(/\s*\(.*\)/, '')}`),
    el('span', { class: 'small' }, pos ? `${fmtDist(dist(pos, p))} · ${compassWord(bearing(pos, p))}${POS.ok ? '' : ' (від останнього підтвердженого місця)'}` : 'Позиція невідома — увімкніть GPS або підтвердіть місце QR-кодом.'),
    el('div', { class: 'row' },
      el('button', { class: 'chip', onclick: () => mapState.map?.setView([p.lat, p.lon], 17) }, 'Показати'),
      el('button', { class: 'chip', onclick: () => showWay(p) }, 'Як дійти'),
      el('button', { class: 'chip', onclick: () => openPlace(p) }, 'Картка')));
  return box;
}
// «Список поруч» — та сама інформація, що й на мапі, без мапи (для читачів екрана й слабкого інтернету).
function renderNearby(v) {
  const pos = here(), w = el('div', { class: 'pad' }), rows = [];
  w.append(el('h1', {}, 'Поруч'), el('p', { class: 'small muted' }, pos ? (POS.ok ? 'Відстані від вашої позиції за GPS.' : 'Відстані від опорної точки — останнього підтвердженого місця.') : 'Позиція невідома: увімкніть GPS або підтвердіть будь-яке місце QR-кодом.'));
  const item = (x, kind) => ({ x, kind, d: pos ? dist(pos, x) : null, br: pos ? bearing(pos, x) : null });
  if (alertOn() || S.settings.shelters) rows.push(...D.shelters.map(s => item(s, 'sh')));
  rows.push(...D.places.map(p => item(p, 'pl')));
  rows.sort((a, b) => (alertOn() ? (a.kind === 'sh' ? 0 : 1) - (b.kind === 'sh' ? 0 : 1) : 0) || (a.d ?? 1e9) - (b.d ?? 1e9));
  const ul = el('ul', { class: 'near' });
  for (const r of rows) {
    const got = r.kind === 'pl' && S.cards[r.x.id];
    const name = r.kind === 'sh' ? `Укриття: ${r.x.name}` : got ? nm(r.x) : `Невідомий Хранитель (${RAR[r.x.rarity]})`;
    ul.append(el('li', {}, el('button', { class: 'row-btn', onclick: () => r.kind === 'sh' ? openShelter(r.x.id) : openPlace(r.x) },
      el('b', {}, name), el('span', { class: 'small muted' }, r.d != null ? `${fmtDist(r.d)} · ${compassWord(r.br)}` : 'відстань невідома'))));
  }
  w.append(el('div', { class: 'maptools static' },
    el('button', { class: 'chip', 'aria-pressed': String(alertOn() || !!S.settings.shelters), onclick: () => { S.settings.shelters = !S.settings.shelters; save(); renderMap(); } }, '🛡 Укриття'),
    el('button', { class: 'chip', onclick: () => { S.settings.list = false; save(); renderMap(); } }, '🗺 Показати мапу')), ul);
  v.append(w);
}
// Основа мапи: тайли OSM, за збою — запасний сервер, а без обох — чесне повідомлення.
// Точки, маршрути й укриття малює застосунок сам, тож вони видні й без тайлів.
function addBaseLayer(m, box) {
  const sources = [[CFG.TILES, '© OpenStreetMap contributors'], ...(CFG.TILES_FALLBACK ? [[CFG.TILES_FALLBACK, '© OpenStreetMap contributors © CARTO']] : [])];
  let i = 0, ok = 0, bad = 0, layer = null;
  const note = el('div', { class: 'mapnote', role: 'status', hidden: '' },
    el('b', {}, 'Мапа не завантажилась'), el('span', {}, 'Немає інтернету або сервер мапи недоступний. Точки, маршрути й укриття працюють.'),
    el('button', { class: 'chip', onclick: () => { S.settings.list = true; save(); renderMap(); } }, '☰ Список поруч'));
  box.parentNode.append(note);
  const use = k => {
    if (layer) m.removeLayer(layer);
    ok = 0; bad = 0;
    layer = L.tileLayer(sources[k][0], { maxZoom: 19, subdomains: 'abcd', attribution: sources[k][1] }).addTo(m);
    layer.on('tileload', () => { ok++; note.hidden = true; });
    layer.on('tileerror', () => {
      bad++;
      if (ok || bad < 4) return;
      if (i + 1 < sources.length) use(++i); else note.hidden = false;
    });
  };
  use(0);
}
function circleRing(p, r) { const pts = []; for (let i = 0; i < 24; i++) { const a = i / 24 * 2 * Math.PI; pts.push([p.lat + (r / 111320) * Math.cos(a), p.lon + (r / (111320 * Math.cos(p.lat * Math.PI / 180))) * Math.sin(a)]); } return pts; }

async function drawActiveRoute() {
  const r = D.routes.find(x => x.id === S.route.id); if (!r || !mapState.map) return;
  const pts = r.stops.map(byId);
  pts.forEach((p, i) => L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', html: `<div class="pin stop">${i + 1}</div>`, iconSize: [30, 30], iconAnchor: [15, 38] }), interactive: false }).addTo(mapState.layer));
  const res = await routeBetween(r.mode, pts);
  if (!mapState.map) return;
  const line = L.polyline(res.coords.map(c => [c[1], c[0]]), { color: r.mode === 'car' ? '#1565C0' : '#B5651D', weight: 6, opacity: .85, dashArray: res.exact ? null : '8 10' }).addTo(mapState.layer);
  if (!res.exact && !drawActiveRoute.warned) { drawActiveRoute.warned = true; toast('Немає зв’язку з сервісом маршрутів: показуємо напрям по прямій. Маршрут тротуарами з’явиться з інтернетом.', 4000); }
  mapState.map.fitBounds(line.getBounds(), { padding: [40, 40] });
}

// ---------- картка місця ----------
function openPlace(p) {
  const got = S.cards[p.id];
  sheet(b => {
    b.append(el('div', { class: 'row' }, el('img', { src: 'img/logo.svg', alt: '', width: 54, height: 54, style: got ? '' : 'filter:grayscale(1);opacity:.5' }),
      el('div', {}, el('div', { class: `rar r${p.rarity}` }, RAR[p.rarity] + (p.lost ? ' · втрачена пам’ятка' : '')), el('h1', {}, got ? nm(p) : 'Невідомий Хранитель'))));
    b.append(el('p', {}, got ? f(p, 'short') : 'Дійдіть сюди й підтвердьте, що ви на місці, щоб дізнатися, хто тут живе.'));
    const pos = here();
    if (pos) b.append(el('p', { class: 'muted small' }, `До місця: ${fmtDist(dist(pos, p))}, напрям — ${compassWord(bearing(pos, p))}${POS.ok ? '' : ' (від опорної точки)'}.`));
    if (got) {
      b.append(el('div', { class: 'card' }, el('b', {}, `Хранитель: ${f(p, 'keeper')}`), el('p', {}, f(p, 'text')), el('p', {}, '💡 ', f(p, 'fact')), el('p', { class: 'src' }, 'Джерело: ', p.source)));
      if (p.ar) b.append(el('button', { class: 'btn alt block', onclick: () => { closeSheet(); go('camera'); setTimeout(() => cameraMode('ar', p.id), 50); } }, 'Подивитися «раніше / зараз»'));
      if ('speechSynthesis' in window) b.append(el('button', { class: 'btn ghost block', style: 'margin-top:8px', onclick: () => speak(`${nm(p)}. ${f(p, 'text')} ${f(p, 'fact')}`) }, '🔊 Аудіогід'));
    } else {
      if (alertOn()) b.append(el('div', { class: 'paused' }, 'Під час тривоги гра на паузі: спершу укриття. Хранитель нікуди не втече.'));
      else b.append(el('button', { class: 'btn block', onclick: () => verify(p) }, 'Я на місці'));
    }
    b.append(el('button', { class: 'btn ghost block', style: 'margin-top:8px', onclick: () => showWay(p) }, 'Як дійти тротуарами'));
  });
}
function speak(t) { award('audio'); try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = S.settings.lang === 'en' ? 'en-GB' : 'uk-UA'; speechSynthesis.speak(u); } catch { toast('Аудіогід недоступний на цьому пристрої'); } }

async function showWay(target, fromShelter) {
  const from = here();
  if (!from) { toast('Позиція невідома: увімкніть GPS або підтвердьте найближче місце QR-кодом.', 4000); startGps(); return; }
  const res = await routeBetween('foot', [from, target]);
  sheet(b => {
    b.append(el('h1', {}, fromShelter ? 'Шлях до укриття' : 'Як дійти'), el('p', {}, `${target.name}: ${fmtDist(res.meters)}, ≈ ${Math.max(1, Math.round(res.meters / 75))} хв пішки.`));
    if (res.steps.length) b.append(el('ol', { class: 'steps' }, res.steps.map(s => el('li', {}, s))));
    else b.append(el('p', { class: 'muted' }, `Немає інтернету для маршруту тротуарами. Ідіть на ${compassWord(bearing(from, target))}; ${target.hint || ''}`));
    b.append(el('button', { class: 'btn block', onclick: () => { closeSheet(); go('map'); setTimeout(() => { if (!mapState.map) return; L.polyline(res.coords.map(c => [c[1], c[0]]), { color: fromShelter ? '#C62828' : '#2B2118', weight: 6, dashArray: res.exact ? null : '8 10' }).addTo(mapState.layer); mapState.map.fitBounds(L.latLngBounds(res.coords.map(c => [c[1], c[0]])), { padding: [40, 40] }); }, 80); } }, 'Показати на мапі'));
  });
}

// ---------- підтвердження присутності ----------
async function verify(p, via) {
  if (alertOn()) return toast('Під час тривоги гра на паузі.');
  if (via) return success(p, via);
  sheet(b => {
    b.append(el('h1', {}, 'Підтвердьте, що ви на місці'), el('p', { class: 'muted' }, 'GPS у центрі Харкова часто глушать, тому є кілька способів: QR, NFC, код, камера, GPS.'));
    b.append(el('button', { class: 'btn block', onclick: () => { closeSheet(); go('camera'); setTimeout(() => cameraMode('qr'), 50); } }, '🔳 Сканувати QR-табличку'));
    const inp = el('input', { type: 'text', placeholder: 'Код із таблички', 'aria-label': 'Код із таблички', autocomplete: 'off' });
    b.append(el('div', { class: 'card' }, el('b', {}, 'Код із таблички'), inp, el('button', { class: 'btn alt block', style: 'margin-top:8px', onclick: () => {
      if (norm(inp.value) === norm(p.code)) { closeSheet(); success(p, 'code'); } else toast('Код не підходить. Перевірте табличку біля входу.');
    } }, 'Перевірити код')));
    if ('NDEFReader' in window) b.append(el('button', { class: 'btn alt block', onclick: () => scanNfc(p) }, '📶 Прикласти телефон до NFC-мітки'));
    else b.append(el('p', { class: 'small muted' }, 'На iPhone (XS і новіших) досить піднести телефон до значка NFC на табличці — гра відкриється сама.'));
    b.append(el('button', { class: 'btn ghost block', onclick: () => {
      startGps();
      if (!POS.ok) return toast(`GPS: ${POS.why || 'немає сигналу'}. Скористайтеся QR або кодом.`, 4000);
      const d = dist(POS.ok, p);
      if (d <= p.radius + Math.min(POS.ok.acc, 60)) { closeSheet(); success(p, 'gps'); } else toast(`Ви за ${fmtDist(d)} від місця. Підійдіть ближче.`);
    } }, '📡 Перевірити за GPS'));
    b.append(el('p', { class: 'small muted' }, 'Камера також може впізнати місце за виглядом — розділ «Камера» → «Розпізнавання».'));
  });
}

// Web NFC: зчитує посилання з мітки й перевіряє той самий ключ, що й QR.
async function scanNfc(want) {
  try {
    const r = new NDEFReader(), ac = new AbortController(); await r.scan({ signal: ac.signal });
    toast('Піднесіть телефон до значка NFC на табличці…', 6000);
    setTimeout(() => ac.abort(), 20000);
    r.onreading = async e => {
      for (const rec of e.message.records) {
        if (rec.recordType !== 'url') continue;
        const p = await parsePlate(new TextDecoder().decode(rec.data));
        ac.abort();
        if (p && (!want || p.id === want.id)) { closeSheet(); return success(p, 'nfc'); }
        return toast(p ? `Це мітка іншого місця: ${nm(p)}` : 'Мітка не з гри «Харківська Білочка»');
      }
    };
  } catch (e) { toast(e.name === 'NotAllowedError' ? 'Доступ до NFC не надано' : 'NFC недоступний на цьому пристрої — скористайтеся QR або кодом'); }
}

function success(p, via) {
  S.anchor = { lat: p.lat, lon: p.lon, t: Date.now() };
  if (via === 'qr' || via === 'nfc') award(via); if (via === 'code') award('code'); if (via === 'gps') award('gps');
  save();
  if (S.cards[p.id]) { toast(`${p.name}: Хранитель уже у вашій колекції`); return openPlace(p); }
  const game = Games.pick(p, D.places, new URLSearchParams(location.search).get('game'));
  sheet(b => {
    b.append(el('h1', {}, `Упіймайте Хранителя: ${f(p, 'keeper')}`));
    game(b, D.places, p, ok => {
      if (!ok || S.cards[p.id]) return;
      S.cards[p.id] = { t: Date.now(), via };
      S.xp += RXP[p.rarity];
      if (new Date().getHours() >= 17) award('evening');
      const n = Object.keys(S.cards).length;
      award('first'); if (n >= 5) award('five'); if (n >= D.places.length) award('all');
      if (S.route) { const r = D.routes.find(x => x.id === S.route.id); if (r && r.stops.every(id => S.cards[id])) award(r.id); }
      save(); hdr();
      setTimeout(() => { closeSheet(); openPlace(p); }, 900);
    });
  });
}

// ---------- укриття ----------
function openShelter(focusId) {
  const pos = here();
  const list = D.shelters.map(s => ({ s, d: pos ? dist(pos, s) : null, br: pos ? bearing(pos, s) : null })).sort((a, b) => (a.d ?? 1e9) - (b.d ?? 1e9));
  sheet(b => {
    b.append(el('h1', {}, alertOn() ? 'Тривога: найближчі укриття' : 'Укриття поруч'));
    if (alertOn()) b.append(el('div', { class: 'paused' }, 'Нарахування балів за рух на паузі. Ідіть до укриття; гра почекає.'));
    if (!pos) b.append(el('p', { class: 'muted' }, 'Позиція невідома (GPS глушать?). Нижче — укриття центру; оберіть те, назву якого бачите на вказівниках, або увімкніть GPS.'));
    else if (!POS.ok) b.append(el('p', { class: 'muted small' }, 'Відстані від опорної точки — останнього місця, яке ви підтвердили. Список працює без інтернету.'));
    const arrow = el('div', { class: 'arr' }), cmp = el('div', { class: 'compass', 'aria-hidden': 'true' }, arrow);
    if (pos && list[0].br != null) { b.append(cmp, el('p', { class: 'small muted', style: 'text-align:center' }, `Найближче: ${list[0].s.name} — ${fmtDist(list[0].d)} на ${compassWord(list[0].br)}`)); followCompass(arrow, list[0].br); }
    for (const { s, d } of list) {
      b.append(el('div', { class: 'card' }, el('b', {}, s.name), el('p', { class: 'small' }, s.hint, d != null ? ` · ${fmtDist(d)}` : ''),
        el('p', { class: 'src' }, `Джерело: ${s.source} · перевірено ${s.checked}`),
        el('div', { class: 'row' }, el('button', { class: 'btn', onclick: () => showWay(s, true) }, 'Маршрут'),
          alertOn() ? el('button', { class: 'btn alt', onclick: () => inShelter() }, 'Я в укритті') : null)));
    }
    b.append(el('p', { class: 'small muted' }, D.shNote));
    b.append(el('button', { class: 'btn ghost block', onclick: () => { closeSheet(); go('me'); setTimeout(() => $('#suggest')?.scrollIntoView(), 50); } }, 'Запропонувати оновлення даних'));
  });
}
function followCompass(arrow, target) {
  const h = e => { const head = e.webkitCompassHeading ?? (e.alpha != null ? 360 - e.alpha : null); if (head == null) return; arrow.style.transform = `rotate(${(target - head + 360) % 360}deg)`; };
  arrow.style.transform = `rotate(${target}deg)`;
  try { if (typeof DeviceOrientationEvent !== 'undefined' && DeviceOrientationEvent.requestPermission) DeviceOrientationEvent.requestPermission().then(r => r === 'granted' && addEventListener('deviceorientation', h)).catch(() => {}); else addEventListener('deviceorientationabsolute', h); } catch { /* компаса немає */ }
}
function inShelter() {
  if (ALERT.since && Date.now() - ALERT.since <= 5 * 60 * 1000) award('intime');
  closeSheet();
  sheet(b => {
    b.append(el('div', { class: 'hero' }, el('img', { src: 'img/logo.svg', alt: '' })), el('h1', {}, 'Ви в укритті. Молодці!'), el('p', {}, 'Поки чекаємо відбою — спокійні мініігри без інтернету.'));
    for (const [name, fn] of Games.calmList()) b.append(el('button', { class: 'btn alt block', style: 'margin:6px 0', onclick: () => {
      const box = el('div'); closeSheet(); sheet(bb => { bb.append(el('h1', {}, name), box); fn(box, D.places, null, () => { S.shelterGames++; if (S.shelterGames >= 3) award('calm'); save(); }); });
    } }, name));
  });
}

// ---------- маршрути ----------
function renderRoutes() {
  const v = $('#view'); v.innerHTML = '';
  const w = el('div', { class: 'pad' }, el('h1', {}, 'Маршрути'), el('p', { class: 'muted' }, 'Маршрути прокладено тротуарами й переходами за даними OpenStreetMap. Під час тривоги маршрут стає на паузу, а мапа показує укриття.'));
  for (const r of D.routes) {
    const done = r.stops.filter(id => S.cards[id]).length;
    w.append(el('div', { class: 'card' }, el('b', {}, f(r, 'name'), r.mode === 'car' ? ' 🚗' : ' 🚶'), el('p', { class: 'small muted' }, `${f(r, 'desc')} ≈ ${r.minutes} хв · зібрано ${done}/${r.stops.length}`),
      el('ol', { class: 'stops' }, r.stops.map(id => { const p = byId(id); return el('li', { class: S.cards[id] ? 'done' : '' }, S.cards[id] ? nm(p) : `${nm(p).replace(/\s*\(.*\)/, '')}`); })),
      el('button', { class: 'btn block', style: 'margin-top:10px', onclick: () => { S.route = { id: r.id, t: Date.now() }; save(); go('map'); } }, S.route?.id === r.id ? 'Показати на мапі' : 'Почати маршрут')));
  }
  w.append(el('div', { class: 'card' }, el('b', {}, 'Створити свій маршрут'), el('p', { class: 'small' }, 'Учитель, школа чи інше місто можуть додати маршрут без програмування: таблиця з точками, текстами й кодами табличок. Інструкція — у файлі docs/AUTHOR_GUIDE.md репозиторію.')));
  v.append(w);
}

// ---------- камера ----------
function renderCamera(mode) {
  const v = $('#view'); v.innerHTML = '';
  const w = el('div', { class: 'pad' }, el('h1', {}, 'Камера'));
  const chips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Режим камери' });
  const box = el('div');
  const modes = [['qr', 'QR-табличка'], ['ar', 'Раніше / зараз'], ['rec', 'Розпізнавання']];
  for (const [id, label] of modes) chips.append(el('button', { class: 'chip', 'aria-pressed': String(id === (mode || 'qr')), onclick: () => cameraMode(id) }, label));
  w.append(chips, box); v.append(w);
  cameraMode(mode || 'qr');
}
function cameraMode(mode, placeId) {
  if (cur !== 'camera') return;
  stopCamera();
  document.querySelectorAll('.chips .chip').forEach((c, i) => c.setAttribute('aria-pressed', String(['qr', 'ar', 'rec'][i] === mode)));
  const box = $('#view .pad > div:last-child'); box.innerHTML = '';
  if (mode === 'qr') {
    box.append(el('p', { class: 'muted small' }, 'Наведіть камеру на QR-код таблички з білочкою. Звичайна камера телефона теж відкриє гру за цим кодом.'));
    const cam = el('div', { class: 'cam' }); box.append(cam);
    startQr(cam, async text => {
      const r = await parsePlate(text);
      if (!r) return toast('Це не табличка «Харківської Білочки»');
      stopCamera(); verify(r, 'qr');
    }, err => box.append(el('p', { class: 'paused' }, err)));
  } else if (mode === 'ar') {
    const lost = D.places.filter(p => p.ar);
    const p = byId(placeId) || lost[0];
    const pick = el('div', { class: 'chips', style: 'margin:8px 0' });
    for (const x of lost) pick.append(el('button', { class: 'chip', 'aria-pressed': String(x === p), onclick: () => cameraMode('ar', x.id) }, x.name.replace(' (втрачений)', '')));
    box.append(pick);
    const pos = here();
    box.append(el('p', { class: 'muted small' }, `Станьте біля місця «${p.name.replace(' (втрачений)', '')}»${pos ? ` (до нього ${fmtDist(dist(pos, p))})` : ''}. Перетягніть накладку пальцем, двома пальцями змініть розмір, повзунок — прозорість.`));
    const cam = el('div', { class: 'cam' }), ov = el('img', { class: 'ov', src: p.ar, alt: `AR-накладка: ${p.name}`, draggable: 'false' });
    const rng = el('input', { type: 'range', min: 0, max: 100, value: 75, 'aria-label': 'Прозорість накладки', oninput: e => ov.style.opacity = e.target.value / 100 });
    const reset = el('button', { class: 'btn ghost', onclick: () => { T.x = 0; T.y = 0; T.s = 1; paint(); } }, 'Скинути положення');
    box.append(cam, rng, el('div', { class: 'row', style: 'margin:6px 0' }, reset));
    box.append(el('p', { class: 'small muted' }, 'Темно чи немає світла? Режим працює й на фото місця з галереї.'));
    const file = el('input', { type: 'file', accept: 'image/*', hidden: true, onchange: e => { const f = e.target.files[0]; if (!f) return; stopCamera(); const img = el('img', { src: URL.createObjectURL(f), style: 'width:100%;height:100%;object-fit:cover' }); cam.innerHTML = ''; cam.append(img, ov); } });
    box.append(el('button', { class: 'btn alt block', onclick: () => file.click() }, 'Обрати фото'), file);
    // Жести: перетягування одним пальцем, масштаб двома (pointer events).
    const T = { x: 0, y: 0, s: 1 }, pts = new Map(); let start = null;
    const paint = () => { ov.style.transform = `translate(${T.x}px, ${T.y}px) scale(${T.s})`; };
    ov.style.pointerEvents = 'auto'; ov.style.touchAction = 'none';
    ov.addEventListener('pointerdown', e => { ov.setPointerCapture(e.pointerId); pts.set(e.pointerId, { x: e.clientX, y: e.clientY }); start = { ...T, pts: new Map(pts) }; });
    ov.addEventListener('pointermove', e => {
      if (!pts.has(e.pointerId)) return; pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
      const a = [...pts.values()], b = [...start.pts.values()];
      if (a.length === 1 && b.length === 1) { T.x = start.x + a[0].x - b[0].x; T.y = start.y + a[0].y - b[0].y; }
      else if (a.length >= 2 && b.length >= 2) { const d1 = Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y), d0 = Math.hypot(b[0].x - b[1].x, b[0].y - b[1].y) || 1; T.s = Math.min(3, Math.max(0.4, start.s * d1 / d0)); }
      paint();
    });
    const up = e => { pts.delete(e.pointerId); start = { ...T, pts: new Map(pts) }; };
    ov.addEventListener('pointerup', up); ov.addEventListener('pointercancel', up);
    ov.addEventListener('wheel', e => { e.preventDefault(); T.s = Math.min(3, Math.max(0.4, T.s * (e.deltaY < 0 ? 1.08 : 0.93))); paint(); }, { passive: false });
    startAr(cam, ov, () => award('ar'), err => box.append(el('p', { class: 'paused' }, err)));
  } else {
    box.append(el('div', { class: 'card' }, el('b', {}, 'Розпізнавання місця за виглядом'),
      el('p', { class: 'small' }, 'Невелика нейромережа MobileNet працює прямо в телефоні й порівнює кадр із «відбитками» місця. Фото нікуди не надсилаються. Місце спершу треба «навчити»: автор знімає 40–60 кадрів з різних точок.'),
      el('div', { class: 'row' }, el('a', { class: 'btn', href: 'recognition/index.html' }, 'Відкрити'), el('a', { class: 'btn alt', href: 'recognition/mapper.html' }, 'Навчити місце')),
      el('p', { class: 'small muted' }, 'Камера — допоміжний спосіб: фото з екрана іншого телефона може її обдурити, тому рідкісні картки потребують QR або коду.')));
  }
}
// QR-табличка: https://…/#p=<id>&k=<6 символів SHA-256(id:код)>
const parsePlate = text => Plate.parsePlate(text, D.places, location.href);

// ---------- колекція ----------
function renderCards() {
  const v = $('#view'); v.innerHTML = '';
  const n = Object.keys(S.cards).length;
  const w = el('div', { class: 'pad' }, el('h1', {}, 'Колекція Хранителів'), el('p', { class: 'muted' }, `Зібрано ${n} з ${D.places.length}. Незібрані картки — силуетом.`));
  const g = el('div', { class: 'grid' });
  for (const p of D.places) {
    const got = !!S.cards[p.id];
    g.append(el('button', { class: 'kcard' + (got ? '' : ' locked'), onclick: () => openPlace(p), 'aria-label': got ? nm(p) : `Невідомий Хранитель, ${RAR[p.rarity]}` },
      el('img', { src: 'img/logo.svg', alt: '' }), el('div', { class: `rar r${p.rarity}` }, RAR[p.rarity]), el('b', {}, got ? f(p, 'keeper') : '???'), el('div', { class: 'small muted' }, got ? nm(p) : '')));
  }
  w.append(g); v.append(w);
}

// ---------- профіль ----------
function renderMe() {
  const v = $('#view'); v.innerHTML = '';
  const L = level(), pct = L.next ? Math.round((S.xp - L.from) / (L.next[0] - L.from) * 100) : 100;
  const w = el('div', { class: 'pad' }, el('h1', {}, L.name), el('div', { class: 'bar' }, el('i', { style: `width:${pct}%` })),
    el('p', { class: 'small muted' }, L.next ? `${S.xp} XP · до рівня «${L.next[1]}» — ${L.next[0] - S.xp} XP` : `${S.xp} XP · найвищий рівень`));
  w.append(el('h2', {}, 'Досягнення'), el('div', { class: 'ach' }, ACH.map(([id, ic, name, desc]) => el('div', { class: S.ach[id] ? '' : 'off', title: desc }, el('b', {}, ic), name))));
  const sw = (key, label, after) => el('label', { class: 'sw' }, label, el('input', { type: 'checkbox', checked: !!S.settings[key], onchange: e => { S.settings[key] = e.target.checked; save(); hdr(); after && after(); } }));
  w.append(el('h2', {}, 'Ігротека'), el('div', { class: 'chips' }, Games.calmList().map(([name, fn]) => el('button', { class: 'chip', onclick: () => { const bx = el('div'); sheet(bb => { bb.append(el('h1', {}, name), bx); fn(bx, D.places, null, () => {}); }); } }, name))));
  w.append(el('h2', {}, 'Налаштування'), el('div', { class: 'card' },
    sw('big', 'Великий шрифт'), sw('calm', 'Менше анімацій'), sw('contrast', 'Висока контрастність'),
    sw('list', 'Список поруч замість мапи'), sw('shelters', 'Завжди показувати укриття на мапі'),
    sw('drill', 'Навчальна тривога (тренування)', () => pollAlerts())));
  w.append(el('h2', { id: 'suggest' }, 'Дані про укриття'), el('div', { class: 'card small' }, 'Мешканці пропонують оновлення (фото входу, «відчинено/зачинено», пандус), модератори-волонтери перевіряють їх у спільній таблиці, а застосунок показує лише перевірене — з джерелом і датою. Пропозицію можна надіслати через форму проєкту на GitHub (Issues).'));
  w.append(el('h2', {}, 'Про проєкт'), el('div', { class: 'card small' },
    el('img', { src: 'img/lockup.svg', alt: 'Харківська Білочка', style: 'width:100%;max-width:320px' }),
    el('p', {}, 'Автор: Дмитро Шевченко, учень 10-Б класу КЗ «Харківський ліцей № 65 Харківської міської ради».'),
    el('p', {}, 'Науковий керівник: Мензеров Олександр Олександрович, учитель технологій і інформатики.'),
    el('p', {}, 'Мала академія наук України, відділення інформаційних технологій. Харків – 2027.'),
    el('p', { class: 'src' }, 'Мапа: © OpenStreetMap contributors. Маршрути: OSRM / FOSSGIS. Знак білочки на основі іконки Lucide (ISC). Прогрес зберігається лише на вашому пристрої.')));
  w.append(el('button', { class: 'btn ghost block', onclick: () => { if (confirm('Скинути прогрес на цьому пристрої?')) { localStorage.removeItem(KEY); location.reload(); } } }, 'Почати спочатку'));
  v.append(w);
}

// ---------- старт ----------
// Посилання з таблички (QR — камерою, NFC — дотиком: на мітці те саме посилання з &v=n) або ?location=<id>.
// Працює і під час запуску, і коли застосунок уже відкритий (подія hashchange).
async function handleLink() {
  const q = new URLSearchParams(location.search);
  if (location.hash.includes('p=')) {
    const via = new URLSearchParams(location.hash.slice(1)).get('v') === 'n' ? 'nfc' : 'qr';
    const p = await parsePlate(location.href); history.replaceState(null, '', location.pathname);
    if (p) verify(p, via); else toast('Код таблички не розпізнано');
    return true;
  }
  if (q.get('location')) {
    const p = byId(q.get('location')); history.replaceState(null, '', location.pathname);
    if (p) { go('map'); mapState.map?.setView([p.lat, p.lon], 17); openPlace(p); } else toast('Такого місця немає в грі');
    return true;
  }
  return false;
}
async function boot() {
  const [pl, ro, sh] = await Promise.all(['places', 'routes', 'shelters'].map(n => fetch(`data/${n}.json`).then(r => r.json())));
  D = { places: pl.places, routes: ro.routes, shelters: sh.shelters, shNote: sh.note };
  hdr(); paintAlert(); nav();
  $('#alert').onclick = () => openShelter();
  $('#lang').onclick = () => { S.settings.lang = S.settings.lang === 'en' ? 'uk' : 'en'; save(); hdr(); nav(); go(cur); toast(S.settings.lang === 'en' ? 'English: menu, places and routes. Other screens are still in Ukrainian.' : 'Мова: українська'); };
  go('map');
  pollAlerts(); setInterval(pollAlerts, (CFG.POLL_SECONDS || 15) * 1000);
  // Відкриття з QR-таблички звичайною камерою телефона.
  const opened = await handleLink();
  window.addEventListener('hashchange', handleLink);
  if (!opened && !localStorage.getItem(KEY)) onboarding();
  if ('serviceWorker' in navigator && isSecureContext) navigator.serviceWorker.register('sw.js').catch(() => {});
}
function onboarding() {
  sheet(b => b.append(el('div', { class: 'hero' }, el('img', { src: 'img/logo.svg', alt: '' })), el('h1', {}, 'Привіт! Я — Харківська Білочка'),
    el('p', {}, 'Біля кожної пам’ятки живе білочка-Хранитель. Дійди до неї маршрутом, підтверди, що ти на місці, і збери картку з історією міста.'),
    el('p', {}, 'Угорі завжди видно статус тривоги. Під час тривоги гра стає на паузу й показує найближче укриття — навіть без GPS.'),
    el('button', { class: 'btn block', onclick: () => { save(); closeSheet(); go('routes'); } }, 'Обрати маршрут')));
}
boot();
export { award };
