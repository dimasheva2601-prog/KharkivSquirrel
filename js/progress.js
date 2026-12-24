// Прогрес гравця: набори, завдання дня, серія днів, бали, перевірка й злиття збережень.
// Чистий модуль без DOM — його перевіряє tests/progress.test.mjs.

export const RXP = [20, 30, 50, 80, 120];   // бали за рідкість
export const QUEST_XP = 25;                 // за завдання дня
export const VERSION = 2;                   // версія формату збереження

// Завдання дня: однакове для всіх у цей день, обирається за датою.
export const QUESTS = [
  { id: 'rare', text: 'Упіймайте Хранителя рідкості «Рідкісна» або вищої', test: (ev, p) => ev === 'catch' && p.rarity >= 2 },
  { id: 'old', text: 'Упіймайте Хранителя місця, старшого за 1900 рік', test: (ev, p) => ev === 'catch' && p.year < 1900 },
  { id: 'any', text: 'Упіймайте будь-якого нового Хранителя', test: ev => ev === 'catch' },
  { id: 'truth', text: 'Виграйте «Правда чи міф» в Ігротеці', test: (ev, x) => ev === 'game' && x === 'truth' },
  { id: 'audio', text: 'Послухайте аудіогід будь-якої зібраної картки', test: ev => ev === 'audio' },
  { id: 'look', text: 'Роздивіться будь-яке місце на Street View', test: ev => ev === 'streetview' },
  { id: 'qr', text: 'Підтвердьте місце QR-кодом або NFC-міткою таблички', test: (ev, p, via) => ev === 'catch' && (via === 'qr' || via === 'nfc') },
];

// Дата в місцевому часі (не toISOString — та дає UTC і зсуває день уночі).
export const dayKey = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const hash = s => { let h = 2166136261; for (const c of s) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h >>> 0; };
export const questOf = (day = dayKey()) => QUESTS[hash('hb:' + day) % QUESTS.length];

// Серія: скільки днів поспіль до сьогодні (або до вчора, якщо сьогодні ще не грали) людина щось робила.
export function streak(days, today = dayKey()) {
  const set = new Set(days || []); let n = 0;
  const d = new Date(today + 'T12:00:00');
  if (!set.has(today)) d.setDate(d.getDate() - 1);
  while (set.has(dayKey(d))) { n++; d.setDate(d.getDate() - 1); }
  return n;
}

export const setDone = (set, cards) => set.places.every(id => cards[id]);

// Бали рахуємо з того, що зібрано, а не накопичуємо: так злиття з іншого пристрою не подвоює XP.
export function computeXP(st, places, sets) {
  const byId = Object.fromEntries(places.map(p => [p.id, p]));
  let xp = 0;
  for (const id of Object.keys(st.cards || {})) if (byId[id]) xp += RXP[byId[id].rarity] || 0;
  xp += Object.keys(st.daily || {}).length * QUEST_XP;
  for (const s of sets) if (setDone(s, st.cards || {})) xp += s.bonus;
  return xp;
}

// Перевірка чужого збереження (файл або Google Диск): лише відомі id, числа й короткі рядки.
const isTime = t => Number.isFinite(t) && t > 1.5e12 && t < 4e12;
const VIA = ['qr', 'nfc', 'code', 'gps', 'rec', 'ar'];
export function sanitize(raw, places, achIds) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) throw new Error('Це не файл прогресу «Харківської Білочки»');
  if (raw.app !== 'kharkiv-squirrel') throw new Error('Файл не з гри «Харківська Білочка»');
  const ids = new Set(places.map(p => p.id)), out = { cards: {}, ach: {}, daily: {}, days: [] };
  // Картки користувацьких маршрутів («пакет:місце») зберігаємо, навіть якщо маршрут ще не додано на цьому пристрої.
  for (const [id, c] of Object.entries(raw.cards || {})) if ((ids.has(id) || /^[a-z0-9-]{1,32}:[a-z0-9-]{1,32}$/.test(id)) && c && isTime(c.t)) out.cards[id] = { t: c.t, via: VIA.includes(c.via) ? c.via : 'code' };
  for (const [id, t] of Object.entries(raw.ach || {})) if (achIds.includes(id) && isTime(t)) out.ach[id] = t;
  for (const [d, q] of Object.entries(raw.daily || {})) if (/^\d{4}-\d\d-\d\d$/.test(d) && QUESTS.some(x => x.id === q)) out.daily[d] = q;
  out.days = [...new Set((raw.days || []).filter(d => typeof d === 'string' && /^\d{4}-\d\d-\d\d$/.test(d)))].sort().slice(-400);
  return out;
}

// Злиття двох збережень: об’єднання карток і досягнень (раніший час перемагає), завдань і днів.
export function merge(a, b) {
  const min = (x, y) => (x == null ? y : y == null ? x : Math.min(x, y));
  const cards = { ...a.cards };
  for (const [id, c] of Object.entries(b.cards || {})) cards[id] = !cards[id] || c.t < cards[id].t ? c : cards[id];
  const ach = { ...a.ach }; for (const [id, t] of Object.entries(b.ach || {})) ach[id] = min(ach[id], t);
  return { cards, ach, daily: { ...b.daily, ...a.daily }, days: [...new Set([...(a.days || []), ...(b.days || [])])].sort().slice(-400) };
}

export const exportData = st => ({ app: 'kharkiv-squirrel', version: VERSION, saved: Date.now(), cards: st.cards, ach: st.ach, daily: st.daily || {}, days: st.days || [] });
