// «Харківська Білочка» — гра-путівник без власного сервера.
// Усе працює в браузері: дані — статичні JSON, прогрес — у сховищі пристрою.
import { dist, bearing, fmtDist, compassWord, GpsFilter, inBox, boxAround } from './geo.js';
import { routeBetween } from './route.js';
import * as Games from './games.js';
import * as Plate from './plate.js';
import * as P from './progress.js';
import * as Packs from './packs.js';
const { norm, plateKey } = Plate;
import { startQr, startAr, stopCamera, open as openVideo } from './camera.js';

const CFG = window.HB_CONFIG;
// Android-застосунок (Capacitor): ті самі файли, але посилання, збереження файлів і вхід Google працюють інакше.
const APP = window.Capacitor?.isNativePlatform?.() ? window.Capacitor.Plugins : null;
const WEB = 'https://dimasheva2601-prog.github.io/KharkivSquirrel/';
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
  ['quest', '📅', 'Щоденник', 'Виконати завдання дня'],
  ['streak3', '🔥', 'Три дні поспіль', 'Грати три дні поспіль'],
  ['set', '🧩', 'Колекціонер', 'Зібрати повний набір карток'],
  ['around', '🧭', 'Навколо', 'Знайти пам’ятку через AR-компас'],
  ['share', '📤', 'Листівка', 'Поділитися карткою Хранителя'],
  ['packcard', '🧭', 'Першовідкривач', 'Упіймати Хранителя з користувацького маршруту'],
  ['pack', '🗺️', 'Чужими стежками', 'Пройти весь користувацький маршрут'],
  ['code', '🔤', 'Уважний', 'Підтвердити місце кодом з таблички'],
  ['gps', '📡', 'Чесний сигнал', 'Підтвердити місце через GPS'],
  ['ar', '🕰️', 'Крізь час', 'Побачити втрачене місце в режимі «Раніше / зараз»'],
  ['intime', '⏱️', 'Вчасно', 'Дійти до укриття за 5 хвилин після тривоги'],
  ['calm', '🕊️', 'Спокій', 'Зіграти 3 мініігри під час тривоги'],
  ['audio', '🔊', 'Слухач', 'Прослухати аудіогід біля пам’ятки'],
  ['evening', '🌙', 'Вечірній дослідник', 'Упіймати Хранителя після 17:00']
];

let D = { places: [], routes: [], shelters: [], sets: [], audio: null, shNote: '' };
const byId = id => D.places.find(p => p.id === id);

// ---------- стан ----------
const KEY = 'hb.state.v1';
const S = Object.assign({ v: P.VERSION, cards: {}, xp: 0, ach: {}, daily: {}, days: [], route: null, settings: { big: false, calm: false, lang: 'uk', drill: false }, anchor: null, shelterGames: 0 }, safeLoad());
for (const [k, d] of [['cards', {}], ['ach', {}], ['daily', {}], ['settings', {}], ['tips', {}]]) if (!S[k] || typeof S[k] !== 'object' || Array.isArray(S[k])) S[k] = d;
if (!Array.isArray(S.days)) S.days = [];
function safeLoad() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }
function save() { S.v = P.VERSION; if (D.places.length) S.xp = P.computeXP(S, D.places, D.sets); try { localStorage.setItem(KEY, JSON.stringify(S)); } catch { /* приватний режим */ } }
// Подія гри: позначає активний день, перевіряє завдання дня, серію й набори.
function event(ev, x, via) {
  const today = P.dayKey(); let msg = '';
  if (['catch', 'game', 'audio', 'streetview'].includes(ev) && !S.days.includes(today)) S.days.push(today);
  const q = P.questOf(today);
  if (!S.daily[today] && q.test(ev, x, via)) { S.daily[today] = q.id; msg = `Завдання дня виконано! +${P.QUEST_XP} XP`; award('quest'); }
  if (P.streak(S.days, today) >= 3) award('streak3');
  if (ev === 'catch') for (const st of D.sets) if (st.places.includes(x.id) && P.setDone(st, S.cards)) { msg = `Набір «${f(st, 'name')}» зібрано! +${st.bonus} XP`; award('set'); }
  save(); hdr(); if (msg) setTimeout(() => toast(msg, 3200), 1400);
  if (ev === 'catch' || msg) autoSync();
}
const level = () => { let r = LEVELS[0], next = null; for (let i = 0; i < LEVELS.length; i++) if (S.xp >= LEVELS[i][0]) { r = LEVELS[i]; next = LEVELS[i + 1] || null; } return { name: r[1], from: r[0], next }; };

function toast(t, ms = 2600) { const b = $('#toast'); b.textContent = t; b.classList.add('on'); clearTimeout(toast.t); toast.t = setTimeout(() => b.classList.remove('on'), ms); }
function award(id) { if (S.ach[id]) return; S.ach[id] = Date.now(); save(); const a = ACH.find(x => x[0] === id); if (a) toast(`Досягнення: ${a[1]} ${a[2]}`); }
// Тема: 'auto' — як на телефоні (prefers-color-scheme), або вручну 'light' / 'dark'.
const darkMq = matchMedia('(prefers-color-scheme: dark)');
const isDark = () => (S.settings.theme || 'auto') === 'auto' ? darkMq.matches : S.settings.theme === 'dark';
darkMq.addEventListener?.('change', () => { hdr(); if (cur === 'map') renderMap(); });
function hdr() { const L = level(), lv = $('#lvl'); lv.replaceChildren(el('span', { class: 'nm' }, `${L.name} · `), `${S.xp} XP`); lv.title = `${L.name} · ${S.xp} XP`; document.body.classList.toggle('big', !!S.settings.big); document.body.classList.toggle('calm', !!S.settings.calm); document.body.classList.toggle('contrast', !!S.settings.contrast); document.body.classList.toggle('dark', isDark() && !S.settings.contrast); $('meta[name=theme-color]')?.setAttribute('content', isDark() ? '#17120E' : '#2B2118'); document.documentElement.lang = S.settings.lang === 'en' ? 'en' : 'uk'; const g = $('#lang'); if (g) { const t = S.settings.lang === 'en' ? 'EN' : 'UA'; g.replaceChildren(ic('globe'), t); g.setAttribute('aria-label', `${t} — змінити мову інтерфейсу (Language)`); } }

// ---------- мова ----------
// Інтерфейс поки українською; англійською — назви місць і основні підписи (наступний етап — тексти).
const EN = { 'Мапа': 'Map', 'Маршрути': 'Routes', 'Камера': 'Camera', 'Колекція': 'Collection', 'Профіль': 'Profile' };
const tr = t => S.settings.lang === 'en' ? (EN[t] || t) : t;
const nm = p => S.settings.lang === 'en' && p.name_en ? p.name_en : p.name;
// Поле запису мовою інтерфейсу: f(p, 'text') → p.text_en англійською, якщо переклад є.
const f = (x, k) => (S.settings.lang === 'en' && x[k + '_en']) || x[k];

// Типи укриттів: літера на мапі + назва (колір не єдиний носій змісту).
const SHT = {
  metro: ['М', 'Метро'], civil: ['С', 'Захисна споруда (сховище, ПРУ)'], dual: ['Д', 'Споруда подвійного призначення'],
  simple: ['П', 'Найпростіше укриття (підвал, паркінг)'], venue: ['З', 'Заклад з укриттям (кафе, культурний простір, магазин)'],
};
const sht = s => SHT[s.type] || SHT.simple;
const SH_NOTE = {
  simple: 'Підвали житлових будинків бувають зачинені на замок (так показав моніторинг Омбудсмана в Харкові, 2025) — майте запасний варіант.',
  venue: 'Заклад може бути зачинений або пускати лише відвідувачів — зважайте на години роботи.',
  dual: 'У мирний час тут працює інша установа: вхід може бути через неї.',
};
// Укриттів у місті тисячі: на мапу — не більше n найближчих до людини (або до центру мапи).
function nearShelters(n) {
  if (D.shelters.length <= n) return D.shelters;
  const c = here() || { lat: 49.997, lon: 36.231 };
  return D.shelters.map(s => [dist(c, s), s]).sort((a, b) => a[0] - b[0]).slice(0, n).map(x => x[1]);
}
// Найближче відоме укриття далі за 3 км — список гри тут не допоможе (інше місто або укриття цього району ще не внесено).
const NEAR_LIMIT = 3000;
const noShelterNear = () => { const h = here(); return !!h && !D.shelters.some(s => dist(h, s) <= NEAR_LIMIT); };

// Де людина зараз (GPS або останнє підтверджене місце): чи діють тут укриття й статус тривог гри.
const awayFromKharkiv = () => { const h = here(); return !!h && !inBox(CFG.CITY_BOUNDS, h.lat, h.lon); };
const outsideAlertArea = () => { const h = here(); return !!h && !!CFG.ALERTS_AREA && !inBox(CFG.ALERTS_AREA, h.lat, h.lon); };

// ---------- тривога ----------
const ALERT = { status: 'unknown', since: null, updated: null };
async function pollAlerts() {
  let st = 'unknown', upd = null;
  if (S.settings.drill) { st = 'active'; upd = new Date().toISOString(); }
  else if (CFG.ALERTS_URL) {
    try {
      const r = await fetch(CFG.ALERTS_URL, { cache: 'no-store' });
      const j = r.ok ? await r.json() : null;
      if (j && (j.status === 'active' || j.status === 'clear')) { st = j.status; upd = j.updated || null; }
      // Застаріла відповідь (понад 2 хв, наприклад з проміжного кешу) — «невідомо», а не «тривоги немає».
      if (st === 'clear' && (!upd || !(Date.now() - Date.parse(upd) < 120000))) st = 'unknown';
    } catch { st = 'unknown'; }
  }
  // Поза Харківщиною статус гри — чужий: показуємо «невідомо» (ніколи не зелений) і не вмикаємо харківські укриття.
  if (!S.settings.drill && outsideAlertArea()) { st = 'unknown'; ALERT.away = true; } else ALERT.away = false;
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
    : ALERT.away ? 'Ви поза Харківщиною: статус тривог дивіться в офіційному застосунку' : 'Статус тривоги невідомий — орієнтуйтеся на сирени';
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
    if (r.ok) { const first = !POS.ok; POS.ok = r.pos; POS.why = null; if (first) pollAlerts(); } else { POS.why = r.why; }   // перша позиція: чи діє тут статус тривог гри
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
function go(id) { stopCamera(); stopAround(); cur = id; nav(); ({ map: renderMap, routes: renderRoutes, camera: renderCamera, cards: renderCards, me: renderMe })[id](); const tp = tip(id); if (tp) { const host = $('#view .pad') || $('#view'); host.prepend(tp); } $('#view').focus({ preventScroll: true }); }

// ---------- шторка ----------
// Вікно-шторка: фокус переходить у вікно, Escape і тап поза вікном закривають, фокус повертається туди, звідки відкрили.
function sheet(build) {
  const s = $('#sheet'), body = $('.sheet-body', s), was = s.hidden;
  if (was) sheet.opener = document.activeElement;
  body.innerHTML = ''; build(body); s.hidden = false;
  const h = $('h1', body); $('.sheet-in', s).setAttribute('aria-label', h ? h.textContent : 'Вікно');
  $('.x', s).onclick = closeSheet; s.onclick = e => { if (e.target === s) closeSheet(); };
  $('.sheet-in', s).scrollTop = 0;
  setTimeout(() => (body.querySelector('h1') ? $('.x', s) : body.querySelector('button, a, input') || $('.x', s)).focus({ preventScroll: true }), 30);
  return closeSheet;
}
addEventListener('keydown', e => {
  const s = $('#sheet'); if (!s || s.hidden) return;
  if (e.key === 'Escape') { e.preventDefault(); closeSheet(); }
  if (e.key === 'Tab') {   // фокус не виходить за межі відкритого вікна
    const f = [...s.querySelectorAll('button, a[href], input, summary, [tabindex]:not([tabindex="-1"])')].filter(x => !x.disabled && x.offsetParent);
    if (!f.length) return; const a = f[0], z = f.at(-1);
    if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); } else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
  }
});
function closeSheet() { const s = $('#sheet'); if (s.hidden) return; s.hidden = true; stopCamera(); stopAudio(); const o = sheet.opener; sheet.opener = null; if (o && o.isConnected) o.focus({ preventScroll: true }); }

// Іконки Lucide (ISC) — ті самі, що в нижньому меню; статичні SVG-рядки, не дані ззовні.
const ICONS = {
  shield: '<path d="M20 13c0 5-3.5 7.5-7.66 8.95a1 1 0 0 1-.67-.01C7.5 20.5 4 18 4 13V6a1 1 0 0 1 1-1c2 0 4.5-1.2 6.24-2.72a1.17 1.17 0 0 1 1.52 0C14.51 3.81 17 5 19 5a1 1 0 0 1 1 1z"/>',
  list: '<path d="M3 12h.01M3 18h.01M3 6h.01M8 12h13M8 18h13M8 6h13"/>',
  map: '<path d="M14.106 5.553a2 2 0 0 0 1.788 0l3.659-1.83A1 1 0 0 1 21 4.619v12.764a1 1 0 0 1-.553.894l-4.553 2.277a2 2 0 0 1-1.788 0l-4.212-2.106a2 2 0 0 0-1.788 0l-3.659 1.83A1 1 0 0 1 3 19.381V6.618a1 1 0 0 1 .553-.894l4.553-2.277a2 2 0 0 1 1.788 0z"/><path d="M15 5.764v15M9 3.236v15"/>',
  bulb: '<path d="M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5M9 18h6M10 22h4"/>',
  share: '<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.59 13.51 6.83 3.98M15.41 6.51l-6.82 3.98"/>',
  help: '<circle cx="12" cy="12" r="10"/><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3M12 17h.01"/>',
  globe: '<circle cx="12" cy="12" r="10"/><path d="M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20M2 12h20"/>',
  cloud: '<path d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"/>',
};
function ic(n) { const t = document.createElement('template'); t.innerHTML = `<svg class="ic" viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false">${ICONS[n]}</svg>`; return t.content.firstChild; }

// ---------- мапа ----------
const mapState = { map: null, me: null, layer: null };
function addMe() { if (!POS.ok) return; mapState.me = L.marker([POS.ok.lat, POS.ok.lon], { icon: L.divIcon({ className: '', html: '<div class="me"></div>', iconSize: [18, 18] }), interactive: false }).addTo(mapState.map); }
function renderMap() {
  const v = $('#view'); v.innerHTML = '';
  if (S.settings.list) return renderNearby(v);
  const box = el('div', { id: 'map', role: 'region', 'aria-label': 'Мапа Харкова з Хранителями пам’яток' }); v.append(box);
  const h0 = here(), m = L.map(box, { zoomControl: false, attributionControl: true }).setView(awayFromKharkiv() ? [h0.lat, h0.lon] : [49.997, 36.231], 14);
  addBaseLayer(m, box);
  L.control.zoom({ position: 'topright' }).addTo(m);
  mapState.map = m; mapState.me = null; mapState.layer = L.layerGroup().addTo(m);
  // Туман пам’яті: світла вуаль над містом із «вікнами» навколо зібраних Хранителів.
  const holes = Object.keys(S.cards).map(id => byId(id)).filter(Boolean).map(p => circleRing(p, 260));
  L.polygon([[[50.2, 35.9], [50.2, 36.6], [49.8, 36.6], [49.8, 35.9]], ...holes], { stroke: false, fillColor: isDark() ? '#17120E' : '#F5E4D2', fillOpacity: alertOn() ? 0.15 : isDark() ? 0.45 : 0.38, interactive: false }).addTo(m);
  for (const p of D.places) {
    const got = !!S.cards[p.id];
    // На активному маршруті кружечок показує номер зупинки — так немає двох маркерів в одній точці.
    const k = S.route && !alertOn() ? (D.routes.find(r => r.id === S.route.id)?.stops.indexOf(p.id) ?? -1) : -1;
    const num = k >= 0 ? `<span class="no" aria-hidden="true">${k + 1}</span>` : '';
    const html = got ? `<div class="pin got${k >= 0 ? ' onroute' : ''}"><img src="img/logo.svg" alt="">${num}</div>` : `<div class="pin locked${k >= 0 ? ' onroute' : ''}">${k >= 0 ? k + 1 : '?'}</div>`;
    L.marker([p.lat, p.lon], { icon: L.divIcon({ className: '', html, iconSize: [44, 44], iconAnchor: [22, 22] }), title: (k >= 0 ? `Зупинка ${k + 1}: ` : '') + (got ? nm(p) : 'Невідомий Хранитель'), alt: (k >= 0 ? `Зупинка ${k + 1}: ` : '') + (got ? nm(p) : 'Невідомий Хранитель'), keyboard: true })
      .addTo(mapState.layer).on('click', () => openPlace(p));
  }
  // Шар укриттів: вмикає користувач, а під час тривоги — завжди, навіть якщо шар вимкнено.
  if (alertOn() || S.settings.shelters) for (const s of nearShelters(300)) L.marker([s.lat, s.lon], { icon: L.divIcon({ className: '', html: `<div class="pin sh t-${SHT[s.type] ? s.type : 'simple'}">${sht(s)[0]}</div>`, iconSize: [44, 44], iconAnchor: [22, 22] }), title: `${sht(s)[1]}: ${s.name}`, alt: `${sht(s)[1]}: ${s.name}`, keyboard: true }).addTo(mapState.layer).on('click', () => openShelter(s.id));
  if (S.route) drawActiveRoute();
  addMe();
  const bar = el('div', { class: 'mapbar' });
  if (alertOn()) bar.append(el('button', { class: 'btn red', onclick: () => openShelter() }, 'Найближче укриття'));
  else if (!S.route) bar.append(el('button', { class: 'btn', onclick: () => go('routes') }, 'Обрати маршрут'));
  bar.append(el('button', { class: 'btn alt', onclick: () => { startGps(); if (POS.ok) m.setView([POS.ok.lat, POS.ok.lon], 16); else toast(`GPS: ${POS.why || 'немає сигналу'}. Гра працює й без нього — підтверджуйте місця QR-кодом.`, 4200); } }, 'Де я?'));
  const lay = el('div', { class: 'maptools' },
    el('button', { class: 'chip', 'aria-pressed': String(alertOn() || !!S.settings.shelters), disabled: alertOn() ? '' : null, title: alertOn() ? 'Під час тривоги шар укриттів увімкнено завжди' : 'Показати укриття', onclick: () => { S.settings.shelters = !S.settings.shelters; save(); renderMap(); } }, ic('shield'), 'Укриття'),
    el('button', { class: 'chip', onclick: () => { S.settings.list = true; save(); renderMap(); } }, ic('list'), 'Список поруч'));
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
      el('button', { class: 'chip', onclick: () => openPlace(p) }, 'Картка')),
    el('span', { class: 'small approx', hidden: mapState.approx ? null : '' }, 'Пунктир — напрям по прямій: сервіс маршрутів тротуарами зараз недоступний.'));
  return box;
}
// «Список поруч» — та сама інформація, що й на мапі, без мапи (для читачів екрана й слабкого інтернету).
function renderNearby(v) {
  const pos = here(), w = el('div', { class: 'pad' }), rows = [];
  w.append(el('h1', {}, 'Поруч'), el('p', { class: 'small muted' }, pos ? (POS.ok ? 'Відстані від вашої позиції за GPS.' : 'Відстані від опорної точки — останнього підтвердженого місця.') : 'Позиція невідома: увімкніть GPS або підтвердіть будь-яке місце QR-кодом.'));
  const item = (x, kind) => ({ x, kind, d: pos ? dist(pos, x) : null, br: pos ? bearing(pos, x) : null });
  if (alertOn() || S.settings.shelters) rows.push(...nearShelters(15).map(s => item(s, 'sh')));
  rows.push(...D.places.map(p => item(p, 'pl')));
  rows.sort((a, b) => (alertOn() ? (a.kind === 'sh' ? 0 : 1) - (b.kind === 'sh' ? 0 : 1) : 0) || (a.d ?? 1e9) - (b.d ?? 1e9));
  const ul = el('ul', { class: 'near' });
  for (const r of rows) {
    const got = r.kind === 'pl' && S.cards[r.x.id];
    const name = r.kind === 'sh' ? `${sht(r.x)[1].split(' (')[0]}: ${r.x.name}` : got ? nm(r.x) : `Невідомий Хранитель (${RAR[r.x.rarity]})`;
    ul.append(el('li', {}, el('button', { class: 'row-btn', onclick: () => r.kind === 'sh' ? openShelter(r.x.id) : openPlace(r.x) },
      el('b', {}, name), el('span', { class: 'small muted' }, r.d != null ? `${fmtDist(r.d)} · ${compassWord(r.br)}` : 'відстань невідома'))));
  }
  w.append(el('div', { class: 'maptools static' },
    el('button', { class: 'chip', 'aria-pressed': String(alertOn() || !!S.settings.shelters), onclick: () => { S.settings.shelters = !S.settings.shelters; save(); renderMap(); } }, ic('shield'), 'Укриття'),
    el('button', { class: 'chip', onclick: () => { S.settings.list = false; save(); renderMap(); } }, ic('map'), 'Показати мапу')), ul);
  v.append(w);
}
// Основа мапи: тайли OSM, за збою — запасний сервер, а без обох — чесне повідомлення.
// Точки, маршрути й укриття малює застосунок сам, тож вони видні й без тайлів.
function addBaseLayer(m, box) {
  const sources = [[CFG.TILES, '© OpenStreetMap contributors'], ...(CFG.TILES_FALLBACK ? [[CFG.TILES_FALLBACK, '© OpenStreetMap contributors © CARTO']] : [])];
  let i = 0, ok = 0, bad = 0, layer = null;
  const note = el('div', { class: 'mapnote', role: 'status', hidden: '' },
    el('b', {}, 'Мапа не завантажилась'), el('span', {}, 'Немає інтернету або сервер мапи недоступний. Точки, маршрути й укриття працюють.'),
    el('button', { class: 'chip', onclick: () => { S.settings.list = true; save(); renderMap(); } }, ic('list'), 'Список поруч'));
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
  // Номери зупинок показує сам кружечок місця (див. renderMap), окремі маркери-номери не дублюють його.
  const res = await routeBetween(r.mode, pts);
  if (!mapState.map) return;
  const line = L.polyline(res.coords.map(c => [c[1], c[0]]), { color: r.mode === 'car' ? '#1565C0' : '#B5651D', weight: 6, opacity: .85, dashArray: res.exact ? null : '8 10' }).addTo(mapState.layer);
  mapState.approx = !res.exact; const n = $('.next .approx'); if (n) n.hidden = res.exact;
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
      b.append(audioPlayer(p));
    } else {
      if (alertOn()) b.append(el('div', { class: 'paused' }, 'Під час тривоги гра на паузі: спершу укриття. Хранитель нікуди не втече.'));
      else b.append(el('button', { class: 'btn block', onclick: () => verify(p) }, 'Я на місці'));
    }
    b.append(el('button', { class: 'btn ghost block', style: 'margin-top:8px', onclick: () => showWay(p) }, 'Як дійти тротуарами'));
    if (got) b.append(el('button', { class: 'btn ghost block', style: 'margin-top:8px', onclick: () => shareCard(p) }, ic('share'), 'Поділитися листівкою'));
    if (p.far) b.append(el('p', { class: 'small warn' }, 'Місце поза Харковом: статус тривог і укриття гри тут не діють. Стежте за тривогами в офіційному застосунку.'));
    b.append(el('div', { class: 'links' }, el('span', { class: 'small muted' }, 'Подивитися заздалегідь:'), ...placeLinks(p)));
  });
}
// Посилання Google Maps URLs (без ключа API): мапа, панорама Street View, пошук у Вікіпедії.
function placeLinks(p) {
  const ll = `${p.lat},${p.lon}`, q = encodeURIComponent(p.name.replace(/\s*\(.*\)/, '') + (p.far ? '' : ' Харків'));
  const a = (href, text, ev) => el('a', { href, target: '_blank', rel: 'noopener', class: 'chip', onclick: () => ev && event(ev) }, text);
  return [a(`https://www.google.com/maps/search/?api=1&query=${ll}`, 'Google Maps'),
    a(`https://www.google.com/maps/@?api=1&map_action=pano&viewpoint=${ll}`, 'Street View', 'streetview'),
    a(`https://uk.wikipedia.org/w/index.php?search=${q}`, 'Вікіпедія')];
}
// Листівка-картка: малюємо на canvas і ділимося файлом (або завантажуємо). Фото з камери сюди не потрапляють.
async function cardImage(p) {
  const c = document.createElement('canvas'); c.width = 1080; c.height = 1350; const x = c.getContext('2d');
  x.fillStyle = '#F5E4D2'; x.fillRect(0, 0, 1080, 1350); x.fillStyle = '#2B2118'; x.fillRect(60, 60, 960, 1230);
  const img = new Image(); img.src = 'img/logo.svg'; await img.decode().catch(() => {});
  try { x.drawImage(img, 390, 150, 300, 300); } catch { /* без знака */ }
  x.fillStyle = '#E8A33D'; x.font = '700 44px "Fira Sans", sans-serif'; x.textAlign = 'center'; x.fillText(RAR[p.rarity].toUpperCase(), 540, 540);
  x.fillStyle = '#fff'; x.font = '800 76px "Fira Sans", sans-serif'; x.fillText(f(p, 'keeper'), 540, 640);
  x.font = '400 48px "Fira Sans", sans-serif'; wrap(x, nm(p), 540, 730, 860, 58);
  x.font = '700 120px "Fira Sans", sans-serif'; x.fillStyle = '#E8A33D'; x.fillText(String(p.year), 540, 990);
  x.fillStyle = '#F5E4D2'; x.font = '400 40px "Fira Sans", sans-serif'; x.fillText('Харківська Білочка · гра-путівник', 540, 1180);
  return new Promise(r => c.toBlob(r, 'image/png'));
}
function wrap(x, t, cx, y, w, lh) { const words = t.split(' '); let line = ''; for (const wd of words) { const tt = line ? line + ' ' + wd : wd; if (x.measureText(tt).width > w && line) { x.fillText(line, cx, y); y += lh; line = wd; } else line = tt; } x.fillText(line, cx, y); }
// Зберегти або поділитися файлом. У браузері — завантаження; в Android-застосунку WebView не вміє завантажувати,
// тому файл записуємо в тимчасову теку й відкриваємо системне «Поділитися» (Файли, Диск, Telegram…).
async function saveFile(name, blob, title) {
  if (APP?.Filesystem && APP?.Share) {
    const b64 = await new Promise(ok => { const r = new FileReader(); r.onload = () => ok(String(r.result).split(',')[1]); r.readAsDataURL(blob); });
    const f = await APP.Filesystem.writeFile({ path: name, data: b64, directory: 'CACHE' });
    await APP.Share.share({ title, files: [f.uri], dialogTitle: title });
    return true;
  }
  const a = el('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove();
  return false;
}
async function shareCard(p) {
  const blob = await cardImage(p); if (!blob) return toast('Не вдалося створити листівку');
  const file = new File([blob], `bilochka-${p.id}.png`, { type: 'image/png' });
  award('share');
  try { if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file], title: 'Харківська Білочка', text: `Я впіймав(-ла) Хранителя: ${f(p, 'keeper')} — ${nm(p)}` }); } catch (e) { if (e.name === 'AbortError') return; }
  try { if (!(await saveFile(file.name, blob, 'Листівка Хранителя'))) toast('Листівку збережено як зображення'); } catch { toast('Не вдалося зберегти листівку'); }
}
// ---------- аудіогід: заздалегідь озвучені нейромережею MP3, запасний варіант — голос телефона ----------
const AUD = { a: null, id: null };
function stopAudio() { if (AUD.a) { AUD.a.pause(); URL.revokeObjectURL(AUD.a.src); AUD.a = null; AUD.id = null; } try { speechSynthesis.cancel(); } catch { /* немає */ } }
function audioPlayer(p) {
  const lang = S.settings.lang === 'en' ? 'en' : 'uk', file = D.audio?.files?.[lang]?.[p.id];
  const box = el('div', { class: 'card player', role: 'group', 'aria-label': 'Аудіогід' });
  const play = el('button', { class: 'btn', 'aria-label': 'Слухати аудіогід' }, '▶ Слухати');
  const time = el('span', { class: 'small', 'aria-live': 'off' }, file ? fmtT(0) + ' / ' + fmtT(file.sec) : '');
  const seek = el('input', { type: 'range', min: 0, max: file?.sec || 1, value: 0, step: 1, 'aria-label': 'Позиція в аудіогіді, секунд' });
  seek.hidden = !file;
  const speed = el('button', { class: 'chip', 'aria-label': 'Швидкість відтворення' }, '1×');
  const text = el('details', { class: 'small' }, el('summary', {}, 'Текст аудіогіда'), el('p', {}, file?.text || `${nm(p)}. ${f(p, 'text')} ${f(p, 'fact')}`));
  box.append(el('div', { class: 'row' }, play, speed, time), seek, text,
    el('p', { class: 'src' }, file ? `Озвучено нейромережею (ШІ): ${D.audio.voice[lang]}. Текст — з перевірених джерел картки.` : 'Читає вбудований голос телефона.'));
  const rates = [1, 1.25, 0.85]; let ri = 0;
  speed.onclick = () => { ri = (ri + 1) % rates.length; speed.textContent = rates[ri] + '×'; if (AUD.a) AUD.a.playbackRate = rates[ri]; };
  const fallback = () => { speak(`${nm(p)}. ${f(p, 'text')} ${f(p, 'fact')}`); play.textContent = '▶ Слухати'; };
  play.onclick = () => {
    if (!file) return fallback();
    if (AUD.a && AUD.id === p.id) { if (AUD.a.paused) { AUD.a.play(); play.textContent = '⏸ Пауза'; } else { AUD.a.pause(); play.textContent = '▶ Слухати'; } return; }
    stopAudio();
    // Файл невеликий (~150 КБ): завантажуємо повністю — тоді перемотування працює на будь-якому сервері й з кешу офлайн.
    play.textContent = '…'; play.disabled = true;
    fetch(file.src).then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); }).then(blob => {
      play.disabled = false; startAudio(URL.createObjectURL(blob));
    }).catch(() => { play.disabled = false; fallback(); toast('Аудіофайл недоступний без інтернету — читає голос телефона', 3500); });
  };
  const startAudio = src => {
    const a = new Audio(src); a.playbackRate = rates[ri]; AUD.a = a; AUD.id = p.id;
    a.ontimeupdate = () => { seek.value = Math.floor(a.currentTime); time.textContent = fmtT(a.currentTime) + ' / ' + fmtT(file.sec); };
    a.onended = () => { play.textContent = '↻ Ще раз'; AUD.a = null; AUD.id = null; };
    a.onerror = () => { AUD.a = null; fallback(); toast('Не вдалося відтворити аудіо — читає голос телефона', 3500); };
    a.play().then(() => { play.textContent = '⏸ Пауза'; award('audio'); event('audio'); }).catch(() => a.onerror());
  };
  seek.oninput = () => { if (AUD.a && AUD.id === p.id) AUD.a.currentTime = +seek.value; };
  return box;
}
const fmtT = t => `${Math.floor(t / 60)}:${String(Math.floor(t % 60)).padStart(2, '0')}`;
function speak(t) { award('audio'); event('audio'); try { speechSynthesis.cancel(); const u = new SpeechSynthesisUtterance(t); u.lang = S.settings.lang === 'en' ? 'en-GB' : 'uk-UA'; speechSynthesis.speak(u); } catch { toast('Аудіогід недоступний на цьому пристрої'); } }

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
    b.append(el('button', { class: 'btn ghost block', onclick: async e => {
      // Перше натискання вмикає GPS: чекаємо на позицію до 10 с, а не просимо натиснути ще раз.
      startGps();
      if (!POS.ok) { const btn = e.currentTarget; btn.disabled = true; btn.textContent = 'Шукаю GPS…'; for (let i = 0; i < 20 && !POS.ok; i++) await new Promise(r => setTimeout(r, 500)); btn.disabled = false; btn.textContent = '📡 Перевірити за GPS'; }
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
  if (S.cards[p.id]) { toast(`${nm(p)}: Хранитель уже у вашій колекції`); return openPlace(p); }
  const game = Games.pick(p, D.places, new URLSearchParams(location.search).get('game'));
  sheet(b => {
    b.append(el('h1', {}, `Упіймайте Хранителя: ${f(p, 'keeper')}`));
    game(b, D.places, p, ok => {
      if (!ok || S.cards[p.id]) return;
      S.cards[p.id] = { t: Date.now(), via };
      if (new Date().getHours() >= 17) award('evening');
      const base = D.places.filter(x => !x.pack), n = base.filter(x => S.cards[x.id]).length;
      award('first'); if (n >= 5) award('five'); if (n >= base.length) award('all');
      if (p.pack) award('packcard');
      if (S.route) { const r = D.routes.find(x => x.id === S.route.id); if (r && r.stops.every(id => S.cards[id])) award(r.pack ? 'pack' : r.id); }
      save(); hdr(); event('catch', p, via);
      setTimeout(() => { closeSheet(); openPlace(p); }, 900);
    });
  });
}

// ---------- укриття ----------
function openShelter(focusId, opt = {}) {
  const pos = here();
  if (noShelterNear()) return sheet(b => {
    // Поруч немає жодного відомого укриття (інше місто або дані цього району ще не внесено) — список шкодив би, а не допомагав.
    b.append(el('h1', {}, 'Укриття поруч'),
      el('div', { class: 'paused' }, `Поруч (до ${fmtDist(NEAR_LIMIT)}) гра не знає жодного укриття.`),
      el('ul', { class: 'small' },
        el('li', {}, 'Під час тривоги йдіть до найближчого укриття за знаками «Укриття» або вказівками працівників.'),
        el('li', {}, 'Статус тривоги й мапу укриттів дивіться в офіційних застосунках, наприклад «Повітряна тривога», або на мапі укриттів вашої громади.'),
        el('li', {}, 'Екстрені служби: 112 (або 101 — рятувальники).')),
      el('p', { class: 'small muted' }, 'Сама на паузу гра стає лише на Харківщині; в іншому регіоні зупиніться самі, якщо лунає сирена.'),
      el('button', { class: 'btn ghost block', onclick: () => { closeSheet(); go('me'); setTimeout(() => $('#suggest')?.scrollIntoView(), 50); } }, 'Запропонувати укриття'));
  });
  const types = Object.keys(SHT).filter(t => D.shelters.some(s => (s.type || 'simple') === t));
  const want = opt.type || 'all', acc = !!opt.acc;
  const all = D.shelters.filter(s => (want === 'all' || (s.type || 'simple') === want) && (!acc || s.accessible === true));
  // Найближчі 25: укриттів у місті тисячі, а людині під час тривоги потрібні кілька найближчих.
  const list = all.map(s => ({ s, d: pos ? dist(pos, s) : null, br: pos ? bearing(pos, s) : null })).sort((a, b) => (a.d ?? 1e9) - (b.d ?? 1e9)).slice(0, 25);
  sheet(b => {
    b.append(el('h1', {}, alertOn() ? 'Тривога: найближчі укриття' : 'Укриття поруч'));
    if (alertOn()) b.append(el('div', { class: 'paused' }, 'Нарахування балів за рух на паузі. Ідіть до укриття; гра почекає.'));
    if (!pos) b.append(el('p', { class: 'muted' }, 'Позиція невідома (GPS глушать?). Нижче — укриття центру; оберіть те, назву якого бачите на вказівниках, або увімкніть GPS.'));
    else if (!POS.ok) b.append(el('p', { class: 'muted small' }, 'Відстані від опорної точки — останнього місця, яке ви підтвердили. Список працює без інтернету.'));
    if (types.length > 1) b.append(el('div', { class: 'chips', role: 'group', 'aria-label': 'Тип укриття' },
      [['all', 'Усі'], ...types.map(t => [t, SHT[t][1].split(' (')[0]])].map(([t, n]) => el('button', { class: 'chip', 'aria-pressed': String(t === want), onclick: () => openShelter(focusId, { type: t, acc }) }, n)),
      el('button', { class: 'chip', 'aria-pressed': String(acc), onclick: () => openShelter(focusId, { type: want, acc: !acc }) }, '♿ Без сходів')));
    if (!list.length) b.append(el('p', { class: 'paused' }, 'Таких укриттів поруч немає. Зніміть фільтр.'));
    const arrow = el('div', { class: 'arr' }), cmp = el('div', { class: 'compass', 'aria-hidden': 'true' }, arrow);
    if (pos && list[0]?.br != null) { b.append(cmp, el('p', { class: 'small muted', style: 'text-align:center' }, `Найближче: ${list[0].s.name} — ${fmtDist(list[0].d)} на ${compassWord(list[0].br)}`)); followCompass(arrow, list[0].br); }
    for (const { s, d } of list) {
      const [letter, tname] = sht(s), note = SH_NOTE[s.type];
      const accTxt = s.accessible === true ? '♿ доступне без сходів' : s.accessible === false ? 'є сходи без пандуса' : 'доступність невідома';
      b.append(el('div', { class: 'card shelter' + (s.id === focusId ? ' focus' : '') },
        el('div', { class: 'shead' }, el('span', { class: `shb t-${SHT[s.type] ? s.type : 'simple'}`, 'aria-hidden': 'true' }, letter), el('div', {}, el('b', {}, s.name), el('span', { class: 'small muted' }, tname))),
        el('p', { class: 'small' }, [s.address, s.hint].filter(Boolean).join(' · ') || null, d != null ? ` · ${fmtDist(d)}` : ''),
        el('p', { class: 'small' }, [s.hours ? `Години: ${s.hours}` : null, accTxt].filter(Boolean).join(' · ')),
        note ? el('p', { class: 'small warn' }, note) : null,
        el('p', { class: 'src' }, `Джерело: ${s.source} · перевірено ${s.checked}`),
        el('div', { class: 'row' }, el('button', { class: 'btn', onclick: () => showWay(s, true) }, 'Маршрут'),
          alertOn() ? el('button', { class: 'btn alt', onclick: () => inShelter() }, 'Я в укритті') : null)));
    }
    if (all.length > list.length) b.append(el('p', { class: 'small muted' }, `Показано ${list.length} найближчих з ${all.length}.`));
    b.append(el('p', { class: 'small muted' }, D.shNote));
    b.append(el('button', { class: 'btn ghost block', onclick: () => { closeSheet(); go('me'); setTimeout(() => $('#suggest')?.scrollIntoView(), 50); } }, 'Запропонувати укриття або оновлення'));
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
// Маршрут у Google Maps (Maps URLs: до 9 проміжних точок, пішки або авто).
function gmapsRoute(r) {
  const pts = r.stops.map(id => byId(id)).map(p => `${p.lat},${p.lon}`);
  const mode = r.mode === 'car' ? 'driving' : 'walking';
  return `https://www.google.com/maps/dir/?api=1&origin=${pts[0]}&destination=${pts.at(-1)}&waypoints=${encodeURIComponent(pts.slice(1, -1).slice(0, 9).join('|'))}&travelmode=${mode}`;
}
function renderRoutes() {
  const v = $('#view'); v.innerHTML = '';
  const w = el('div', { class: 'pad' }, el('h1', {}, 'Маршрути'), el('p', { class: 'muted' }, 'Маршрути прокладено тротуарами й переходами за даними OpenStreetMap. Під час тривоги маршрут стає на паузу, а мапа показує укриття.'));
  for (const r of D.routes) {
    const done = r.stops.filter(id => S.cards[id]).length;
    const pk = r.pack && PACKS.list.find(x => x.pack.id === r.pack)?.pack;
    w.append(el('div', { class: 'card' + (pk ? ' user' : '') }, pk ? el('p', { class: 'small badge' }, `Користувацький маршрут${pk.author ? ' · ' + pk.author : ''}`) : null,
      el('b', {}, f(r, 'name'), r.mode === 'car' ? ' 🚗' : ' 🚶'), el('p', { class: 'small muted' }, `${f(r, 'desc') ? f(r, 'desc') + ' ' : ''}≈ ${r.minutes} хв · зібрано ${done}/${r.stops.length}`),
      el('ol', { class: 'stops' }, r.stops.map(id => { const p = byId(id); return el('li', { class: S.cards[id] ? 'done' : '' }, S.cards[id] ? nm(p) : `${nm(p).replace(/\s*\(.*\)/, '')}`); })),
      el('button', { class: 'btn block', style: 'margin-top:10px', onclick: () => { S.route = { id: r.id, t: Date.now() }; save(); go('map'); } }, S.route?.id === r.id ? 'Показати на мапі' : 'Почати маршрут'),
      el('a', { class: 'small', href: gmapsRoute(r), target: '_blank', rel: 'noopener', style: 'display:inline-block;margin-top:8px' }, 'Відкрити маршрут у Google Maps')));
  }
  w.append(el('h2', {}, 'Ваші маршрути'), packsCard());
  v.append(w);
}

// ---------- камера ----------
// ---------- AR-компас «Навколо»: мітки пам’яток поверх камери за напрямом і відстанню ----------
// Без трекінгу зображень: потрібні лише позиція (GPS або опорна точка) і компас телефона.
const AROUND = { h: null, off: null, fov: 60, max: 1500 };
function stopAround() { if (AROUND.off) { AROUND.off(); AROUND.off = null; } }
function aroundMode(box) {
  const pos = here();
  box.append(el('p', { class: 'muted small' }, pos ? `Повертайте телефон — мітки показують пам’ятки в радіусі ${fmtDist(AROUND.max)}${POS.ok ? '' : ' від останнього підтвердженого місця'}.` : 'Позиція невідома: увімкніть GPS або підтвердіть будь-яке місце QR-кодом.'));
  const cam = el('div', { class: 'cam around' }), layer = el('div', { class: 'labels', 'aria-live': 'polite' }), hud = el('div', { class: 'hud' }, 'Компас…');
  cam.append(layer, hud); box.append(cam);
  const manual = el('input', { type: 'range', min: 0, max: 359, value: 0, 'aria-label': 'Напрям погляду вручну (якщо компаса немає), градусів' });
  box.append(el('label', { class: 'small muted', style: 'display:block;margin-top:6px' }, 'Немає компаса? Поверніть повзунок: ', manual));
  if (pos) startGps();
  openVideo(cam, err => box.append(el('p', { class: 'paused' }, err + ' Мітки працюють і без камери.')));
  const draw = () => {
    const p0 = here(); layer.innerHTML = ''; if (!p0 || AROUND.h == null) return;
    hud.textContent = `${Math.round(AROUND.h)}° · ${compassWord(AROUND.h)}`;
    const W = cam.clientWidth || 360;
    const items = D.places.map(p => ({ p, d: dist(p0, p), b: bearing(p0, p) })).filter(x => x.d <= AROUND.max && x.d > 5).sort((a, b) => b.d - a.d);
    for (const x of items) {
      const delta = ((x.b - AROUND.h + 540) % 360) - 180;
      if (Math.abs(delta) > AROUND.fov / 2) continue;
      const got = !!S.cards[x.p.id], left = W / 2 + delta / AROUND.fov * W, top = 20 + Math.min(1, x.d / AROUND.max) * 55;
      const b = el('button', { class: 'tag' + (got ? ' got' : ''), style: `left:${left}px;top:${top}%`, 'data-id': x.p.id, onclick: () => { award('around'); openPlace(x.p); } },
        el('b', {}, got ? nm(x.p) : 'Хранитель?'), el('span', {}, fmtDist(x.d)));
      layer.append(b);
    }
    if (!layer.children.length) layer.append(el('div', { class: 'tag empty', style: 'left:50%;top:45%' }, 'У цьому напрямі пам’яток немає — поверніться'));
  };
  const onOri = e => { const hd = e.webkitCompassHeading ?? (e.absolute || e.type === 'deviceorientationabsolute' ? (e.alpha != null ? (360 - e.alpha) % 360 : null) : null); if (hd == null) return; AROUND.h = hd; manual.value = Math.round(hd); draw(); };
  manual.oninput = () => { AROUND.h = +manual.value; draw(); };
  addEventListener('deviceorientationabsolute', onOri); addEventListener('deviceorientation', onOri);
  try { DeviceOrientationEvent?.requestPermission?.().catch(() => {}); } catch { /* немає компаса */ }
  const t = setInterval(draw, 2000);
  AROUND.off = () => { removeEventListener('deviceorientationabsolute', onOri); removeEventListener('deviceorientation', onOri); clearInterval(t); };
  AROUND.h = null; setTimeout(() => { if (AROUND.h == null) { AROUND.h = 0; hud.textContent = 'Компаса немає — скористайтеся повзунком'; draw(); } }, 1500);
}
function renderCamera(mode) {
  const v = $('#view'); v.innerHTML = '';
  const w = el('div', { class: 'pad' }, el('h1', {}, 'Камера'));
  const chips = el('div', { class: 'chips', role: 'group', 'aria-label': 'Режим камери' });
  const box = el('div');
  const modes = [['qr', 'QR-табличка'], ['around', 'Навколо'], ['ar', 'Раніше / зараз'], ['rec', 'Розпізнавання']];
  for (const [id, label] of modes) chips.append(el('button', { class: 'chip', 'aria-pressed': String(id === (mode || 'qr')), onclick: () => cameraMode(id) }, label));
  w.append(chips, box); v.append(w);
  cameraMode(mode || 'qr');
}
function cameraMode(mode, placeId) {
  if (cur !== 'camera') return;
  stopCamera();
  document.querySelectorAll('#view .pad > .chips[role=group] .chip').forEach((c, i) => c.setAttribute('aria-pressed', String(['qr', 'around', 'ar', 'rec'][i] === mode)));
  stopAround();
  const box = $('#view .pad > div:last-child'); box.innerHTML = '';
  if (mode === 'qr') {
    box.append(el('p', { class: 'muted small' }, 'Наведіть камеру на QR-код таблички з білочкою. Звичайна камера телефона теж відкриє гру за цим кодом.'));
    const cam = el('div', { class: 'cam' }); box.append(cam);
    startQr(cam, async text => {
      const r = await parsePlate(text);
      if (!r) return toast('Це не табличка «Харківської Білочки»');
      stopCamera(); verify(r, 'qr');
    }, err => box.append(el('p', { class: 'paused' }, err)));
  } else if (mode === 'around') {
    aroundMode(box);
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
      el('div', { class: 'row' }, el('a', { class: 'btn', href: (APP ? WEB : '') + 'recognition/index.html', target: APP ? '_blank' : null }, 'Відкрити'), el('a', { class: 'btn alt', href: (APP ? WEB : '') + 'recognition/mapper.html', target: APP ? '_blank' : null }, 'Навчити місце')),
      el('p', { class: 'small muted' }, 'Камера — допоміжний спосіб: фото з екрана іншого телефона може її обдурити, тому рідкісні картки потребують QR або коду.')));
  }
}
// QR-табличка: https://…/#p=<id>&k=<6 символів SHA-256(id:код)>
const parsePlate = text => Plate.parsePlate(text, D.places, location.href);

// ---------- колекція ----------
function renderCards(view = renderCards.view || 'grid') {
  renderCards.view = view;
  const v = $('#view'); v.innerHTML = '';
  const base = D.places.filter(p => !p.pack), n = base.filter(p => S.cards[p.id]).length;
  const w = el('div', { class: 'pad' }, el('h1', {}, 'Колекція Хранителів'), el('p', { class: 'muted' }, `Зібрано ${n} з ${base.length}.`));
  const tabs = el('div', { class: 'chips', role: 'group', 'aria-label': 'Вигляд колекції' });
  for (const [id, label] of [['grid', 'Картки'], ['time', 'Стрічка часу'], ['sets', 'Набори']]) tabs.append(el('button', { class: 'chip', 'aria-pressed': String(id === view), onclick: () => renderCards(id) }, label));
  w.append(tabs);
  if (view === 'grid') {
    const groups = [[null, base], ...PACKS.list.map(x => [x.pack, D.places.filter(p => p.pack === x.pack.id)])];
    for (const [pk, items] of groups) {
    if (pk) w.append(el('h2', {}, pk.name), el('p', { class: 'small muted' }, `Користувацький маршрут · зібрано ${items.filter(p => S.cards[p.id]).length} з ${items.length}`));
    const g = el('div', { class: 'grid' });
    for (const p of items) {
      const got = !!S.cards[p.id];
      g.append(el('button', { class: 'kcard' + (got ? '' : ' locked'), onclick: () => openPlace(p), 'aria-label': got ? nm(p) : `Невідомий Хранитель, ${RAR[p.rarity]}` },
        el('img', { src: 'img/logo.svg', alt: '' }), el('div', { class: `rar r${p.rarity}` }, RAR[p.rarity]), el('b', {}, got ? f(p, 'keeper') : '???'), el('div', { class: 'small muted' }, got ? nm(p) : '')));
    }
    w.append(g);
    }
  } else if (view === 'time') {
    // Стрічка часу: усі місця за роком; незібрані показують лише рік — підказка, яку епоху шукати.
    w.append(el('p', { class: 'small muted' }, 'Понад три століття історії центру — від 1689 до 1991 року. Незібрані місця показано лише роком.'));
    const ol = el('ol', { class: 'timeline' });
    for (const p of D.places.filter(x => x.year).sort((a, b) => a.year - b.year)) {
      const got = !!S.cards[p.id];
      ol.append(el('li', { class: got ? 'got' : '' }, el('span', { class: 'yr' }, String(p.year)),
        el('button', { class: 'row-btn', onclick: () => openPlace(p) }, el('b', {}, got ? nm(p) : 'Невідомий Хранитель'), el('span', { class: 'small muted' }, got ? f(p, 'short') : RAR[p.rarity]))));
    }
    w.append(ol);
  } else {
    for (const st of D.sets) {
      const have = st.places.filter(id => S.cards[id]).length, done = have === st.places.length;
      w.append(el('div', { class: 'card set' + (done ? ' done' : '') }, el('b', {}, (done ? '✅ ' : '🧩 ') + f(st, 'name')),
        el('p', { class: 'small' }, f(st, 'desc')), el('div', { class: 'bar' }, el('i', { style: `width:${Math.round(have / st.places.length * 100)}%` })),
        el('p', { class: 'small muted' }, `${have} з ${st.places.length} · бонус ${st.bonus} XP${done ? ' отримано' : ''}`),
        el('div', { class: 'chips' }, st.places.map(id => { const p = byId(id); return el('button', { class: 'chip', onclick: () => openPlace(p) }, S.cards[id] ? nm(p) : '???'); }))));
    }
  }
  v.append(w);
}
function renderMe() {
  const v = $('#view'); v.innerHTML = '';
  const L = level(), pct = L.next ? Math.round((S.xp - L.from) / (L.next[0] - L.from) * 100) : 100;
  const w = el('div', { class: 'pad' }, el('h1', {}, L.name), el('div', { class: 'bar' }, el('i', { style: `width:${pct}%` })),
    el('p', { class: 'small muted' }, L.next ? `${S.xp} XP · до рівня «${L.next[1]}» — ${L.next[0] - S.xp} XP` : `${S.xp} XP · найвищий рівень`));
  const q = P.questOf(), today = P.dayKey(), qd = S.daily[today], sk = P.streak(S.days);
  w.append(el('div', { class: 'card quest' + (qd ? ' done' : '') }, el('b', {}, qd ? '✅ Завдання дня виконано' : '📅 Завдання дня'), el('p', {}, q.text),
    el('p', { class: 'small muted' }, `+${P.QUEST_XP} XP · нове завдання щодня опівночі · серія: ${sk} ${sk === 1 ? 'день' : sk >= 2 && sk <= 4 ? 'дні' : 'днів'} поспіль 🔥`)));
  w.append(el('button', { class: 'btn ghost block', onclick: openHelp }, ic('help'), 'Як грати і часті питання'));
  w.append(el('h2', {}, 'Досягнення'), el('div', { class: 'ach' }, ACH.map(([id, ic, name, desc]) => el('div', { class: S.ach[id] ? '' : 'off', title: desc }, el('b', {}, ic), name))));
  const sw = (key, label, after) => el('label', { class: 'sw' }, label, el('input', { type: 'checkbox', checked: !!S.settings[key], onchange: e => { S.settings[key] = e.target.checked; save(); hdr(); after && after(); } }));
  w.append(el('h2', {}, 'Ігротека'), el('div', { class: 'chips' }, Games.calmList().map(([name, fn]) => el('button', { class: 'chip', onclick: () => { const bx = el('div'); sheet(bb => { bb.append(el('h1', {}, name), bx); fn(bx, D.places, null, ok => ok && event('game', Games.keyOf(fn))); }); } }, name))));
  w.append(el('h2', {}, 'Налаштування'), el('div', { class: 'card' },
    el('div', { class: 'seg', role: 'radiogroup', 'aria-label': 'Тема оформлення' }, el('span', {}, 'Тема'),
      ...[['auto', 'Як на телефоні'], ['light', 'Світла'], ['dark', 'Темна']].map(([v, t]) => el('button', { class: 'chip', role: 'radio', 'aria-checked': String((S.settings.theme || 'auto') === v), onclick: () => { S.settings.theme = v; save(); hdr(); go('me'); } }, t))),
    sw('big', 'Великий шрифт'), sw('calm', 'Менше анімацій'), sw('contrast', 'Висока контрастність'),
    sw('list', 'Список поруч замість мапи'), sw('shelters', 'Завжди показувати укриття на мапі'),
    sw('drill', 'Навчальна тривога (тренування)', () => pollAlerts())));
  w.append(el('h2', {}, 'Збереження прогресу'), saveCard());
  w.append(el('h2', { id: 'suggest' }, 'Дані про укриття'), suggestCard());
  w.append(el('h2', {}, 'Про проєкт'), el('div', { class: 'card small' },
    el('img', { src: 'img/lockup.svg', alt: 'Харківська Білочка', style: 'width:100%;max-width:320px' }),
    el('p', {}, 'Автор: Дмитро Шевченко, учень 10-Б класу КЗ «Харківський ліцей № 65 Харківської міської ради».'),
    el('p', {}, 'Науковий керівник: Мензеров Олександр Олександрович, учитель технологій і інформатики.'),
    el('p', {}, 'Мала академія наук України, відділення інформаційних технологій. Харків – 2027.'),
    el('p', { class: 'src' }, 'Мапа: © OpenStreetMap contributors, запасна — © CARTO. Маршрути: OSRM / FOSSGIS. Знак білочки на основі іконки Lucide (ISC). Прогрес зберігається на вашому пристрої; копію на Google Диск — лише за вашою згодою.')));
  w.append(el('button', { class: 'btn ghost block', onclick: () => { if (confirm('Скинути прогрес на цьому пристрої?')) { localStorage.removeItem(KEY); location.reload(); } } }, 'Почати спочатку'));
  v.append(w);
}

// ---------- старт ----------
// Посилання з таблички (QR — камерою, NFC — дотиком: на мітці те саме посилання з &v=n) або ?location=<id>.
// Працює і під час запуску, і коли застосунок уже відкритий (подія hashchange).
// Пропозиція укриття: форма на GitHub (Issues) з уже заповненими координатами. Модератор перевіряє на місці й додає через PR —
// у гру потрапляє лише перевірене, з джерелом і датою.
function suggestCard() {
  const box = el('div', { class: 'card small' }, el('p', {}, 'Знаєте укриття, якого немає в грі (підвал, паркінг, кафе чи культурний простір з укриттям) — або дані застаріли? Запропонуйте: модератори-волонтери перевірять і додадуть із джерелом і датою.'));
  const type = el('select', { id: 'sgtype', 'aria-label': 'Тип укриття' }, Object.entries(SHT).map(([k, [, n]]) => el('option', { value: k }, n)));
  const name = el('input', { type: 'text', id: 'sgname', placeholder: 'Назва або адреса', 'aria-label': 'Назва або адреса укриття', maxlength: 120 });
  box.append(el('label', { class: 'lbl', for: 'sgtype' }, 'Тип'), type, el('label', { class: 'lbl', for: 'sgname' }, 'Назва або адреса'), name,
    el('button', { class: 'btn alt block', style: 'margin-top:8px', onclick: () => {
      const h = here(), body = [`Тип: ${SHT[type.value][1]}`, `Назва / адреса: ${name.value.trim()}`, h ? `Координати (${POS.ok ? 'GPS' : 'останнє підтверджене місце'}): ${h.lat.toFixed(5)}, ${h.lon.toFixed(5)}` : 'Координати: невідомі',
        'Вхід (де, як позначено):', 'Цілодобово чи за розкладом:', 'Без сходів / пандус / ліфт:', 'Джерело або фото вивіски:'].join('\n');
      const u = new URL('https://github.com/dimasheva2601-prog/KharkivSquirrel/issues/new');
      u.searchParams.set('template', 'shelter.yml'); u.searchParams.set('title', `Укриття: ${name.value.trim() || SHT[type.value][1]}`); u.searchParams.set('details', body);
      if (APP) location.href = u.toString(); else window.open(u.toString(), '_blank', 'noopener');
    } }, 'Запропонувати на GitHub'),
    el('p', { class: 'muted' }, 'Потрібен акаунт GitHub. Координати беруться з вашої позиції лише в цю форму; гра їх нікуди не надсилає сама.'));
  return box;
}

// ---------- збереження: файл і Google Диск (AppDataFolder) ----------
function applyImported(data) {
  const clean = P.sanitize(data, D.places, ACH.map(a => a[0]));
  const m = P.merge({ cards: S.cards, ach: S.ach, daily: S.daily, days: S.days }, clean);
  Object.assign(S, m); save(); hdr();
  return Object.keys(clean.cards).filter(id => clean.cards[id]).length;
}
function saveCard() {
  const box = el('div', { class: 'card small' });
  box.append(el('p', {}, 'Прогрес зберігається на цьому пристрої. Щоб перенести його на інший телефон, збережіть файл або увімкніть копію на Google Диску.'));
  const file = el('input', { type: 'file', accept: 'application/json,.json', hidden: true, 'aria-label': 'Файл прогресу', onchange: async e => {
    const fl = e.target.files[0]; e.target.value = ''; if (!fl) return;
    if (fl.size > 100000) return toast('Файл завеликий для прогресу гри');
    try { const n = applyImported(JSON.parse(await fl.text())); toast(`Прогрес відновлено: ${n} карток із файлу`); go('me'); } catch (err) { toast(err.message.startsWith('Файл') || err.message.startsWith('Це') ? err.message : 'Не вдалося прочитати файл'); }
  } });
  box.append(el('div', { class: 'row' },
    el('button', { class: 'btn alt', onclick: async () => { const blob = new Blob([JSON.stringify(P.exportData(S))], { type: 'application/json' }); try { if (!(await saveFile(`bilochka-progress-${P.dayKey()}.json`, blob, 'Прогрес «Харківської Білочки»'))) toast('Файл прогресу збережено'); } catch { toast('Не вдалося зберегти файл'); } } }, 'Зберегти у файл'),
    el('button', { class: 'btn ghost', onclick: () => file.click() }, 'Відновити з файлу')), file);
  if (CFG.GOOGLE_CLIENT_ID && APP) box.append(el('p', { class: 'muted' }, 'Копія на Google Диску працює у вебверсії гри (Google не дозволяє вхід у вбудованому браузері застосунку). Тут переносьте прогрес файлом.'));
  if (CFG.GOOGLE_CLIENT_ID && !APP) {
    box.append(el('button', { class: 'btn ghost block', style: 'margin-top:8px', onclick: () => driveSync(true) }, ic('cloud'), S.settings.drive ? 'Синхронізувати з Google Диском зараз' : 'Увімкнути копію на Google Диску'),
      el('p', { class: 'muted' }, S.settings.drive
        ? 'Копія прив’язана до вашого Google-акаунта й оновлюється сама після кожного зібраного Хранителя. На новому телефоні увійдіть тим самим акаунтом — прогрес повернеться.' + (S.settings.driveAt ? ` Остання синхронізація: ${new Date(S.settings.driveAt).toLocaleString('uk-UA')}.` : '')
        : 'Копія зберігається на вашому Google Диску в окремій прихованій теці гри (доступ drive.appdata): гра бачить лише її, а не ваші файли. Так прогрес не загубиться при зміні телефона.'));
    if (S.settings.drive) box.append(el('div', { class: 'row' },
      el('button', { class: 'btn ghost', onclick: () => driveOff(false) }, 'Вимкнути копію'),
      el('button', { class: 'btn ghost', onclick: () => driveOff(true) }, 'Видалити копію з Диска')));
  }
  return box;
}
function loadScript(src) { return new Promise((ok, bad) => { if (document.querySelector(`script[src="${src}"]`)) return ok(); const t = el('script', { src, async: '' }); t.onload = ok; t.onerror = () => bad(new Error('script')); document.head.append(t); }); }
const DRIVE = 'https://www.googleapis.com', DFILE = 'bilochka-progress.json';
// Доступ від Google живе обмежений час (expires_in, зазвичай година). Тримаємо його лише в пам’яті, не в localStorage.
const TOKEN = { v: null, until: 0 };
async function driveToken(interactive) {
  if (TOKEN.v && Date.now() < TOKEN.until - 60000) return TOKEN.v;
  await loadScript('https://accounts.google.com/gsi/client');
  return new Promise((ok, bad) => {
    const c = google.accounts.oauth2.initTokenClient({ client_id: CFG.GOOGLE_CLIENT_ID, scope: 'https://www.googleapis.com/auth/drive.appdata',
      callback: r => { if (!r.access_token) return bad(new Error(r.error || 'token')); TOKEN.v = r.access_token; TOKEN.until = Date.now() + (+r.expires_in || 3600) * 1000; ok(r.access_token); },
      error_callback: e => bad(new Error(e.type || 'denied')) });
    // Тиха спроба (без натискання) — prompt: '' для людини, яка вже дала згоду. Якщо браузер заблокує вікно, прийде error_callback.
    c.requestAccessToken({ prompt: interactive && !S.settings.drive ? 'consent' : '' });
  });
}
// Синхронізація: завантажити копію з Диска, об’єднати з телефоном, записати назад.
// interactive — людина натиснула кнопку; інакше це автоматична спроба, яка не показує помилок.
const SYNC = { busy: false, again: false, timer: 0 };
async function driveSync(interactive = true) {
  if (SYNC.busy) { SYNC.again = true; return; }
  SYNC.busy = true;
  try {
    const tok = await driveToken(interactive), H = { Authorization: 'Bearer ' + tok };
    const list = await fetch(`${DRIVE}/drive/v3/files?spaces=appDataFolder&fields=files(id,name)&q=${encodeURIComponent(`name='${DFILE}'`)}`, { headers: H });
    if (list.status === 401) { TOKEN.v = null; throw new Error('expired'); }
    const id = (await list.json()).files?.[0]?.id;
    let n = 0;
    if (id) { const remote = await (await fetch(`${DRIVE}/drive/v3/files/${id}?alt=media`, { headers: H })).json(); n = applyImported(remote); }
    const meta = id ? {} : { name: DFILE, parents: ['appDataFolder'] };
    // Багатокомпонентне завантаження Drive API: метадані + вміст в одному запиті multipart/related.
    const bd = 'hb' + Math.random().toString(36).slice(2);
    const body = `--${bd}\r\nContent-Type: application/json; charset=UTF-8\r\n\r\n${JSON.stringify(meta)}\r\n--${bd}\r\nContent-Type: application/json\r\n\r\n${JSON.stringify(P.exportData(S))}\r\n--${bd}--`;
    const up = await fetch(`${DRIVE}/upload/drive/v3/files${id ? '/' + id : ''}?uploadType=multipart`, { method: id ? 'PATCH' : 'POST', headers: { ...H, 'Content-Type': `multipart/related; boundary=${bd}` }, body });
    if (!up.ok) throw new Error('upload ' + up.status);
    const first = !S.settings.drive;
    S.settings.drive = true; S.settings.driveAt = Date.now(); S.settings.drivePending = false; save(); hdr(); syncBar();
    if (interactive) { toast(first ? (n ? `Прогрес із Google Диска повернуто: ${n} карток` : 'Копію прогресу створено на Google Диску') : 'Копію на Google Диску оновлено'); if (cur === 'me') go('me'); }
    else if (n && cur === 'cards') go('cards');
  } catch (e) {
    if (S.settings.drive) { S.settings.drivePending = true; save(); syncBar(); }
    if (interactive) toast(/denied|access_denied|popup/.test(e.message) ? 'Доступ до Google Диска не надано' : 'Не вдалося синхронізувати: перевірте інтернет');
  } finally {
    SYNC.busy = false;
    if (SYNC.again) { SYNC.again = false; autoSync(); }
  }
}
// Автоматично: після змін прогресу (з паузою 3 с, щоб не писати на Диск після кожного кліку), при запуску й поверненні інтернету.
function autoSync(delay = 3000) {
  if (!CFG.GOOGLE_CLIENT_ID || !S.settings.drive || APP) return;
  clearTimeout(SYNC.timer);
  SYNC.timer = setTimeout(() => { if (navigator.onLine === false) { S.settings.drivePending = true; save(); return syncBar(); } driveSync(false); }, delay);
}
// Плашка «Оновити копію» — лише коли автоматична спроба не вдалася (сплив доступ або не було інтернету).
function syncBar() {
  const bar = $('#syncbar'); if (!bar) return;
  bar.hidden = !(CFG.GOOGLE_CLIENT_ID && S.settings.drive && S.settings.drivePending);
}
async function driveOff(removeCopy) {
  if (removeCopy) {
    try {
      const tok = await driveToken(true), H = { Authorization: 'Bearer ' + tok };
      const id = (await (await fetch(`${DRIVE}/drive/v3/files?spaces=appDataFolder&fields=files(id)&q=${encodeURIComponent(`name='${DFILE}'`)}`, { headers: H })).json()).files?.[0]?.id;
      if (id) await fetch(`${DRIVE}/drive/v3/files/${id}`, { method: 'DELETE', headers: H });
    } catch { return toast('Не вдалося видалити копію: перевірте інтернет'); }
  }
  try { google?.accounts?.oauth2?.revoke?.(TOKEN.v, () => {}); } catch { /* немає */ }
  TOKEN.v = null; S.settings.drive = false; S.settings.drivePending = false; save(); syncBar();
  toast(removeCopy ? 'Копію з Google Диска видалено; прогрес лишився на телефоні' : 'Копію на Google Диску вимкнено'); go('me');
}

// ---------- користувацькі маршрути (пакети) ----------
const PKEY = 'hb.packs.v1', PACKS = { list: [] };
function loadPacks() {
  let raw = []; try { raw = JSON.parse(localStorage.getItem(PKEY) || '[]'); } catch { raw = []; }
  PACKS.list = [];
  // Перевіряємо збережене ще раз: дані з localStorage теж не довіряємо.
  for (const x of Array.isArray(raw) ? raw : []) { try { PACKS.list.push({ url: String(x.url || ''), at: +x.at || 0, pack: Packs.validate(rebuild(x.pack)).pack }); } catch { /* зіпсований пакет — пропускаємо */ } }
  mergePacks();
}
// Збережений пакет уже має ідентифікатори «пакет:місце» — повертаємо його у вхідний вигляд для повторної перевірки.
function rebuild(p) {
  const strip = id => String(id || '').split(':').pop();
  return { ...p, places: (p.places || []).map(x => ({ ...x, id: strip(x.id) })), routes: (p.routes || []).map(r => ({ ...r, id: strip(r.id), stops: (r.stops || []).map(strip) })), sets: (p.sets || []).map(s => ({ ...s, id: strip(s.id), places: (s.places || []).map(strip) })) };
}
function mergePacks() {
  if (!D.base) D.base = { places: D.places, routes: D.routes, sets: D.sets };
  D.places = [...D.base.places, ...PACKS.list.flatMap(x => x.pack.places)];
  D.routes = [...D.base.routes, ...PACKS.list.flatMap(x => x.pack.routes)];
  D.sets = [...D.base.sets, ...PACKS.list.flatMap(x => x.pack.sets)];
  filter.setAreas([CFG.CITY_BOUNDS, ...PACKS.list.map(x => boxAround(x.pack.places))]);
}
function savePacks() { try { localStorage.setItem(PKEY, JSON.stringify(PACKS.list)); } catch { toast('Не вистачає місця в пам’яті браузера для маршруту'); } mergePacks(); save(); }
async function papa() { if (!window.Papa) await loadScript('vendor/papaparse.min.js'); return window.Papa; }
async function fetchPack(input) {
  const url = Packs.fetchUrl(input);
  let r; try { r = await fetch(url, { credentials: 'omit', redirect: 'follow', cache: 'no-store' }); } catch { throw new Error('Не вдалося завантажити: немає інтернету або сайт не дозволяє завантаження (для Google Диска спробуйте GitHub чи Google Таблицю)'); }
  if (!r.ok) throw new Error(`Сайт відповів помилкою ${r.status}. Перевірте, що файл відкрито для всіх, хто має посилання`);
  const len = +r.headers.get('content-length'); if (len > Packs.LIMITS.bytes) throw new Error('Файл завеликий');
  return Packs.parse(await r.text(), await papa());
}
function packsCard() {
  const box = el('div', { class: 'card' });
  box.append(el('p', { class: 'small' }, 'Учитель, школа чи краєзнавчий гурток можуть створити свій маршрут у Google Таблиці або файлі JSON — і будь-хто додасть його в гру за посиланням.'));
  box.append(el('button', { class: 'btn block', onclick: () => openImport() }, 'Завантажити маршрут'));
  box.append(el('a', { class: 'small', href: 'https://github.com/dimasheva2601-prog/KharkivSquirrel/blob/main/docs/AUTHOR_GUIDE.md', target: '_blank', rel: 'noopener' }, 'Як створити свій маршрут'));
  for (const x of PACKS.list) {
    const pk = x.pack, got = pk.places.filter(p => S.cards[p.id]).length;
    box.append(el('div', { class: 'pack' }, el('b', {}, pk.name), el('span', { class: 'small muted' }, `${pk.author || 'Автор не вказаний'} · ${pk.places.length} місць · зібрано ${got} · ${x.url ? new URL(Packs.fetchUrl(x.url)).hostname : 'з файлу'}`),
      el('div', { class: 'row' },
        x.url ? el('button', { class: 'chip', onclick: () => openImport(x.url) }, 'Оновити') : null,
        el('button', { class: 'chip', onclick: () => { if (S.route && pk.routes.some(r => r.id === S.route.id)) S.route = null; PACKS.list = PACKS.list.filter(y => y !== x); savePacks(); toast(`Маршрут «${pk.name}» видалено; зібрані картки лишаються у збереженні`); go('routes'); } }, 'Видалити'))));
  }
  return box;
}
// Вікно завантаження: посилання або файл → перевірка → попередній перегляд із застереженнями → «Додати в гру».
function openImport(prefill = '', then) {
  sheet(b => {
    b.append(el('h1', {}, 'Завантажити маршрут'));
    const url = el('input', { type: 'url', inputmode: 'url', id: 'packurl', placeholder: 'https://docs.google.com/spreadsheets/…', value: prefill, 'aria-describedby': 'packhint', autocomplete: 'off' });
    const file = el('input', { type: 'file', accept: '.json,.csv,application/json,text/csv', 'aria-label': 'Файл маршруту', hidden: true });
    const out = el('div', { 'aria-live': 'polite' });
    b.append(el('label', { for: 'packurl', class: 'lbl' }, 'Посилання на маршрут'), url,
      el('p', { id: 'packhint', class: 'small muted' }, 'Google Таблиця (доступ «усі, хто має посилання»), файл на GitHub або Gist.'),
      el('div', { class: 'row' }, el('button', { class: 'btn', onclick: () => go1(() => fetchPack(url.value)) }, 'Перевірити'), el('button', { class: 'btn ghost', onclick: () => file.click() }, 'Відкрити файл')), file, out);
    file.onchange = async () => { const fl = file.files[0]; file.value = ''; if (!fl) return; if (fl.size > Packs.LIMITS.bytes) return show(new Error('Файл завеликий')); go1(async () => Packs.parse(await fl.text(), await papa()), ''); };
    const show = e => out.replaceChildren(el('p', { class: 'paused', role: 'alert' }, e.message));
    async function go1(load, src = url.value) {
      out.replaceChildren(el('p', { class: 'small muted' }, 'Перевіряю…'));
      let res; try { res = await load(); } catch (e) { return show(e); }
      const { pack, warnings } = res, old = PACKS.list.find(x => x.pack.id === pack.id);
      out.replaceChildren(el('div', { class: 'card user' },
        el('p', { class: 'small badge' }, 'Користувацький маршрут'), el('b', {}, pack.name),
        el('p', { class: 'small' }, `${pack.author ? 'Автор: ' + pack.author + ' · ' : ''}${pack.places.length} місць · ${pack.routes.length} маршр. · ${pack.sets.length} наборів`),
        pack.description ? el('p', { class: 'small' }, pack.description) : null,
        el('p', { class: 'small muted' }, 'Джерело: ', pack.source || 'не вказано'),
        warnings.length ? el('details', { class: 'small' }, el('summary', {}, `Попередження: ${warnings.length}`), el('ul', {}, warnings.slice(0, 30).map(w => el('li', {}, w)))) : null,
        el('p', { class: 'small warn' }, 'Користувацькі маршрути не перевіряє команда гри: факти й тексти — на відповідальності автора. Укриття під час тривоги завжди беруться з перевіреного списку гри.'),
        el('button', { class: 'btn block', onclick: () => {
          if (old) PACKS.list = PACKS.list.filter(x => x !== old);
          PACKS.list.push({ url: src || '', at: Date.now(), pack }); savePacks();
          toast(old ? `Маршрут «${pack.name}» оновлено` : `Маршрут «${pack.name}» додано в гру`); closeSheet(); if (then) then(); else go('routes');
        } }, old ? 'Оновити маршрут у грі' : 'Додати в гру')));
    }
    if (prefill) go1(() => fetchPack(prefill));
  });
}

// Android: посилання з таблички, NFC-мітки чи ?pack= відкривають застосунок (intent-filter); передаємо їх у handleLink.
function initApp() {
  const take = url => { try { const u = new URL(url); if (u.host !== 'dimasheva2601-prog.github.io') return; history.replaceState(null, '', location.pathname + u.search + u.hash); handleLink(); } catch { /* не наше посилання */ } };
  APP.App?.addListener?.('appUrlOpen', e => take(e.url));
  APP.App?.getLaunchUrl?.().then(r => r?.url && take(r.url)).catch(() => {});
  APP.App?.addListener?.('backButton', () => { if (!$('#sheet').hidden) closeSheet(); else if (cur !== 'map') go('map'); else APP.App.minimizeApp?.(); });
  // Зовнішні посилання (Google Maps, Вікіпедія, посібник) — у системному браузері, а не всередині застосунку.
  document.addEventListener('click', e => { const a = e.target.closest?.('a[target=_blank]'); if (!a) return; e.preventDefault(); location.href = a.href; });
}

async function handleLink() {
  const q = new URLSearchParams(location.search);
  if (location.hash.includes('p=')) {
    const via = new URLSearchParams(location.hash.slice(1)).get('v') === 'n' ? 'nfc' : 'qr';
    const href = location.href, pk = new URLSearchParams(location.hash.slice(1)).get('pack');
    const p = await parsePlate(href); history.replaceState(null, '', location.pathname);
    if (p) verify(p, via);
    else if (pk) openImport(pk, async () => { const p2 = await parsePlate(href); if (p2) verify(p2, via); else toast('Код таблички не розпізнано'); });
    else toast('Код таблички не розпізнано');
    return true;
  }
  if (q.get('pack')) { const u = q.get('pack'); history.replaceState(null, '', location.pathname); go('routes'); openImport(u); return true; }
  if (q.get('location')) {
    const p = byId(q.get('location')); history.replaceState(null, '', location.pathname);
    if (p) { go('map'); mapState.map?.setView([p.lat, p.lon], 17); openPlace(p); } else toast('Такого місця немає в грі');
    return true;
  }
  return false;
}
// Непередбачена помилка не має ламати гру: прогрес уже збережено, людині — зрозуміле повідомлення (не частіше разу на 10 с).
let lastErr = 0;
function onCrash(e) { console.error(e); if (Date.now() - lastErr < 10000) return; lastErr = Date.now(); try { toast('Щось пішло не так, але прогрес збережено. Якщо екран завис — оновіть сторінку.', 4500); } catch { /* немає DOM */ } }
addEventListener('error', e => onCrash(e.error || e.message));
addEventListener('unhandledrejection', e => onCrash(e.reason));
async function boot() {
  const isNew = !localStorage.getItem(KEY);   // до першого save(), інакше новачок не побачить вступу
  let pl, ro, sh, se;
  try { [pl, ro, sh, se] = await Promise.all(['places', 'routes', 'shelters', 'sets'].map(n => fetch(`data/${n}.json`).then(r => { if (!r.ok) throw new Error(n); return r.json(); }))); }
  catch { return bootFailed(); }
  D = { places: pl.places, routes: ro.routes, shelters: sh.shelters, sets: se.sets, audio: null, shNote: sh.note };
  loadPacks();
  // Є маршрут в іншому місті або людина вже грала там: якщо дозвіл на геолокацію вже дано, одразу вмикаємо GPS,
  // щоб не показувати харківську тривогу людині в іншому регіоні.
  if (PACKS.list.some(x => x.pack.places.some(p => p.far)) || (S.anchor && !inBox(CFG.CITY_BOUNDS, S.anchor.lat, S.anchor.lon)))
    navigator.permissions?.query({ name: 'geolocation' }).then(r => r.state === 'granted' && startGps()).catch(() => {});
  fetch('data/audio-files.json').then(r => r.json()).then(a => { D.audio = a; }).catch(() => {});
  save();   // перерахувати XP за новими правилами (міграція старих збережень)
  hdr(); paintAlert(); nav();
  $('#alert').onclick = () => openShelter();
  $('#help').replaceChildren(ic('help')); $('#help').onclick = openHelp;
  $('#lang').onclick = () => { S.settings.lang = S.settings.lang === 'en' ? 'uk' : 'en'; save(); hdr(); nav(); go(cur); toast(S.settings.lang === 'en' ? 'English: menu, places and routes. Other screens are still in Ukrainian.' : 'Мова: українська'); };
  go('map');
  pollAlerts(); setInterval(pollAlerts, (CFG.POLL_SECONDS || 15) * 1000);
  // Відкриття з QR-таблички звичайною камерою телефона.
  const opened = await handleLink();
  window.addEventListener('hashchange', handleLink);
  if (!opened && isNew) onboarding();
  syncBar(); $('#syncbar button')?.addEventListener('click', () => driveSync(true));
  autoSync(800);
  addEventListener('online', () => S.settings.drivePending && autoSync(500));
  document.addEventListener('visibilitychange', () => document.visibilityState === 'visible' && autoSync(1500));
  if (APP) initApp();
  else if ('serviceWorker' in navigator && isSecureContext) {
    // Нова версія: service worker одразу бере керування; пропонуємо оновити сторінку, не перериваючи прогулянку.
    const hadCtrl = !!navigator.serviceWorker.controller;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (hadCtrl) $('#updbar').hidden = false; });
    $('#updbar button').onclick = () => location.reload();
    navigator.serviceWorker.register('sw.js').then(r => { setInterval(() => r.update().catch(() => {}), 30 * 60 * 1000); }).catch(() => {});
  }
}
// ---------- інструкції: «Як грати», часті питання, підказки на вкладках ----------
const HELP = [
  ['🗺️', 'Оберіть маршрут', 'Вкладка «Маршрути»: кожен маршрут прокладено тротуарами й переходами. На мапі внизу видно, яка зупинка наступна і скільки до неї йти.'],
  ['📍', 'Дійдіть до місця', 'Біля кожної пам’ятки живе білочка-Хранитель. Сірі кружечки «?» на мапі — ще не знайдені Хранителі.'],
  ['🔳', 'Підтвердіть, що ви на місці', 'Найнадійніше — QR-код або NFC-мітка на табличці (досить піднести телефон). Ще можна ввести слово-код із таблички або скористатися GPS.'],
  ['🐿️', 'Упіймайте Хранителя', 'Пройдіть коротку мінігру — і картка з історією місця, аудіогідом і цікавинкою ваша.'],
  ['🧩', 'Збирайте набори й виконуйте завдання дня', 'Повний набір карток дає бонус. Щодня нове завдання на +25 XP, а дні поспіль складаються в серію 🔥.'],
  ['🚨', 'Тривога — спершу безпека', 'Угорі завжди видно статус тривоги. Під час тривоги гра стає на паузу, а застосунок показує найближчі укриття. Сірий статус означає «невідомо» — орієнтуйтеся на сирени.'],
  ['☁️', 'Прогрес не загубиться', 'Прогрес зберігається на телефоні. У «Профілі» можна зберегти його у файл або ввімкнути копію на Google Диску.'],
];
const FAQ = [
  ['GPS показує мене не там', 'У центрі Харкова GPS часто глушать. Застосунок відкидає підозрілі «стрибки». Скористайтеся QR, NFC або кодом з таблички — вони працюють без GPS.'],
  ['Немає інтернету', 'Після першого відкриття застосунок, картки й укриття працюють без мережі. Мапа показує ті місця, які ви вже переглядали; маршрут тротуарами з’явиться з інтернетом.'],
  ['Камера не вмикається', 'Дозвольте доступ до камери в налаштуваннях браузера. Без камери можна ввести код із таблички вручну.'],
  ['Аудіогід не грає', 'Перевірте гучність і беззвучний режим. Без інтернету аудіогід читає вбудований голос телефона.'],
  ['Як перенести прогрес на інший телефон', '«Профіль» → «Збереження прогресу»: файл або Google Диск. На новому телефоні оберіть «Відновити з файлу» або увійдіть тим самим Google-акаунтом.'],
  ['Що з моїми даними', 'Фото з камери не залишають телефон. Позиція потрібна лише для відстаней і не надсилається. Прогрес — на телефоні або, за вашою згодою, на вашому Google Диску.'],
];
function openHelp() {
  sheet(b => {
    b.append(el('h1', {}, 'Як грати'));
    const ol = el('ol', { class: 'help' });
    for (const [ic, t, d] of HELP) ol.append(el('li', {}, el('span', { class: 'ic', 'aria-hidden': 'true' }, ic), el('div', {}, el('b', {}, t), el('p', { class: 'small' }, d))));
    b.append(ol, el('h2', {}, 'Часті питання'));
    for (const [q, a] of FAQ) b.append(el('details', { class: 'faq' }, el('summary', {}, q), el('p', { class: 'small' }, a)));
    b.append(el('button', { class: 'btn block', style: 'margin-top:12px', onclick: () => { closeSheet(); go('routes'); } }, 'Обрати маршрут'));
  });
}
const TIPS = {
  map: 'Сірі «?» — Хранителі, яких ще не знайдено. Натисніть на кружечок, щоб побачити, як дійти.',
  routes: 'Оберіть маршрут — мапа покаже шлях тротуарами й наступну зупинку.',
  camera: 'QR — для табличок. «Навколо» показує пам’ятки поверх камери. «Раніше / зараз» повертає втрачені будівлі.',
  cards: 'Тут ваші картки. Перемикайтеся на «Стрічку часу» й «Набори» — за повний набір є бонус.',
  me: 'Тут завдання дня, досягнення, Ігротека для спокійних ігор і збереження прогресу.',
};
function tip(id) {
  S.tips ||= {};
  if (S.tips[id] || !TIPS[id]) return null;
  const t = el('div', { class: 'tip', role: 'note' }, ic('bulb'), el('span', {}, TIPS[id]), el('button', { class: 'x2', 'aria-label': 'Зрозуміло, сховати підказку', onclick: () => { S.tips[id] = 1; save(); t.remove(); } }, 'Зрозуміло'));
  return t;
}
function bootFailed() {
  $('#view').replaceChildren(el('div', { class: 'pad' }, el('h1', {}, 'Не вдалося завантажити гру'),
    el('p', {}, 'Для першого запуску потрібен інтернет. Після цього гра працює й без мережі.'),
    el('p', { class: 'small muted' }, 'Статус тривоги дивіться в офіційних застосунках і слухайте сирени.'),
    el('button', { class: 'btn', onclick: () => location.reload() }, 'Спробувати ще раз')));
}
function onboarding() {
  sheet(b => b.append(el('div', { class: 'hero' }, el('img', { src: 'img/logo.svg', alt: '' })), el('h1', {}, 'Привіт! Я — Харківська Білочка'),
    el('p', {}, 'Біля кожної пам’ятки живе білочка-Хранитель. Дійди до неї маршрутом, підтверди, що ти на місці, і збери картку з історією міста.'),
    el('p', {}, 'Угорі завжди видно статус тривоги. Під час тривоги гра стає на паузу й показує найближче укриття — навіть без GPS.'),
    el('button', { class: 'btn block', onclick: () => { save(); closeSheet(); go('routes'); } }, 'Обрати маршрут'),
    el('button', { class: 'btn ghost block', style: 'margin-top:8px', onclick: () => { save(); openHelp(); } }, 'Як грати — коротко')));
}
boot();
export { award };
