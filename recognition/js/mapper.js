import {
  $, MODEL, BACKGROUND, loadData, createEmbedder, encodeVector, score, startCamera,
  saveDraft, deleteDraft,
} from './core.js';
import { inArea } from './gps.js';

const video = $('#camera');
let locations = [], background = null, current = null, embed = null, burst = null;

const say = (t) => { $('#message').textContent = t; };
const slug = (s) => {
  const t = 'а:a,б:b,в:v,г:h,ґ:g,д:d,е:e,є:ie,ж:zh,з:z,и:y,і:i,ї:i,й:i,к:k,л:l,м:m,н:n,о:o,п:p,р:r,с:s,т:t,у:u,ф:f,х:kh,ц:ts,ч:ch,ш:sh,щ:shch,ь:,ю:iu,я:ia,ё:e,ы:y,э:e,ъ:';
  const map = Object.fromEntries(t.split(',').map((p) => p.split(':')));
  return [...s.toLowerCase()].map((c) => map[c] ?? c).join('').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
};
const blank = () => ({
  id: '', name: '', hint: '', lat: null, lon: null, radius: 100, threshold: 0.68, vectors: [],
  squirrel: { name: '', fur: '#d9772b', item: '🌰', story: '' },
});

function fill() {
  const c = current;
  const isBackground = c.id === BACKGROUND;
  $('#details').hidden = isBackground;
  $('#samples').textContent = c.vectors.length;
  if (isBackground) return;
  $('#private').checked = Boolean(c.private);
  $('#name').value = c.name; $('#hint').value = c.hint;
  $('#lat').value = c.lat ?? ''; $('#lon').value = c.lon ?? '';
  $('#radius').value = c.radius; $('#threshold').value = c.threshold;
  $('#squirrel-name').value = c.squirrel.name; $('#fur').value = c.squirrel.fur;
  $('#item').value = c.squirrel.item; $('#story').value = c.squirrel.story;
}
function newId(name) {
  if (!name) return '';
  const base = slug(name) || 'place';
  let id = base;
  for (let n = 2; id === BACKGROUND || locations.some((l) => l.id === id); n++) id = `${base}-${n}`;
  return id;
}
function collect() {
  if (current.id === BACKGROUND) return current;
  const num = (s) => ($(s).value.trim() === '' ? null : Number($(s).value.replace(',', '.')));
  const name = $('#name').value.trim();
  Object.assign(current, {
    name, id: current.id || newId(name), hint: $('#hint').value.trim(),
    lat: num('#lat'), lon: num('#lon'), radius: num('#radius') || 100, threshold: num('#threshold') || 0.68,
    private: $('#private').checked,
    squirrel: {
      name: $('#squirrel-name').value.trim() || `Білочка: ${name}`,
      fur: $('#fur').value, item: $('#item').value || '🌰', story: $('#story').value.trim(),
    },
  });
  return current;
}
function save() {
  const loc = collect();
  if (!loc.id) { say('Спочатку впиши назву місця.'); return false; }
  const { draft, ...clean } = loc;
  if (!saveDraft(clean)) { say('Браузер не дав зберегти чернетку. Одразу завантаж JSON.'); return false; }
  if (loc.id !== BACKGROUND && !locations.some((l) => l.id === loc.id)) locations.push(loc);
  renderSelect();
  return true;
}
function renderSelect() {
  const sel = $('#place');
  sel.replaceChildren(new Option('＋ Нове місце', ''),
    ...[background, ...locations].map((l) => new Option(`${l.name} (${l.vectors.length})`, l.id)));
  sel.value = current?.id ?? '';
}

function addSample(source) {
  if (!collect().id) { say('Спочатку впиши назву місця.'); return false; }
  const v = embed(source);
  if (!v) return false;
  current.vectors.push(encodeVector(v));
  $('#samples').textContent = current.vectors.length;
  if (!save()) return false;
  say(`Збережено кадрів: ${current.vectors.length}`);
  return true;
}
function stopBurst() { clearInterval(burst); burst = null; $('#shoot').textContent = '● Записати серію'; }
function toggleBurst() {
  if (burst) return stopBurst();
  let left = 20;
  if (!addSample(video)) return;
  $('#shoot').textContent = '■ Стоп';
  burst = setInterval(() => { addSample(video); if (--left <= 1) stopBurst(); }, 700);
}

function download(name, data) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' }));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}

function meter() {
  setTimeout(meter, 600);
  if (!embed || document.hidden || burst) return;
  const v = embed(video);
  if (!v) return;
  const top = locations.filter((l) => l.vectors.length)
    .map((l) => [l, score(v, l)]).sort((a, b) => b[1] - a[1]).slice(0, 3);
  const noise = score(v, background);
  const lines = top.map(([l, s]) => `${s >= l.threshold ? '✅' : '▫️'} ${s.toFixed(2)}  ${l.name}`);
  if (noise != null) lines.push(`🚫 ${noise.toFixed(2)}  фон`);
  $('#meter').textContent = lines.join('\n') || 'Ще немає жодного еталонного кадру.';
}

async function reload() {
  ({ locations, background } = await loadData());
  current = blank();
}

async function init() {
  await reload();
  renderSelect(); fill();

  $('#place').addEventListener('change', (e) => {
    stopBurst();
    current = [background, ...locations].find((l) => l.id === e.target.value) ?? blank();
    fill();
  });
  $('#form').addEventListener('change', (e) => { if (e.target.id !== 'place' && current.id) save(); });
  $('#form').addEventListener('submit', (e) => e.preventDefault());
  $('#here').addEventListener('click', () => {
    say('Визначаю позицію…');
    navigator.geolocation.getCurrentPosition((p) => {
      const fix = { lat: p.coords.latitude, lon: p.coords.longitude };
      const acc = Math.round(p.coords.accuracy);
      const doubt = !inArea(fix) ? 'позиція поза Харковом' : acc > 50 ? `низька точність (±${acc} м)` : '';
      if (doubt && !confirm(`Увага: ${doubt}. Все одно записати?`)) return say('Координати не змінено.');
      $('#lat').value = fix.lat.toFixed(6);
      $('#lon').value = fix.lon.toFixed(6);
      if (current.id || $('#name').value.trim()) save();
      say(`Позиція записана (±${acc} м). Перевір її на мапі.`);
    }, () => say('GPS недоступний. Впиши координати вручну або лиши порожніми.'),
    { enableHighAccuracy: true, maximumAge: 0, timeout: 20000 });
  });
  $('#shoot').addEventListener('click', toggleBurst);
  $('#files').addEventListener('change', async (e) => {
    for (const file of e.target.files) {
      const img = new Image();
      img.src = URL.createObjectURL(file);
      try { await img.decode(); addSample(img); } catch { say(`Не вдалося прочитати ${file.name}`); }
      URL.revokeObjectURL(img.src);
    }
    e.target.value = '';
  });
  $('#clear').addEventListener('click', () => {
    if (!current.id || !confirm('Прибрати всі еталонні кадри цього місця?')) return;
    current.vectors = []; $('#samples').textContent = 0; save();
  });
  $('#save').addEventListener('click', () => { if (save()) say('Чернетку збережено. Гра вже її бачить.'); });
  $('#drop').addEventListener('click', async () => {
    if (!current.id || !confirm('Видалити чернетку з телефона? Дані в репозиторії залишаться.')) return;
    deleteDraft(current.id);
    await reload(); renderSelect(); fill();
  });
  $('#dl-refs').addEventListener('click', () => {
    if (!save()) return;
    if (!current.vectors.length) return say('Спочатку запиши хоча б кілька кадрів.');
    download(`${current.id}.json`, { model: MODEL, vectors: current.vectors });
  });
  $('#dl-locations').addEventListener('click', () => {
    if (current.id || $('#name').value.trim()) save();
    const list = locations.filter((l) => !l.private)
      .map(({ vectors, draft, private: _, ...meta }) => meta);
    download('locations.json', { version: 1, locations: list });
    if (current.private) say('Це домашній тест, тому в locations.json його немає.');
  });

  try {
    await startCamera(video);
  } catch (e) { console.error(e); say('Камера недоступна — можна додавати фото з галереї.'); }
  embed = await createEmbedder();
  $('#shoot').disabled = !video.srcObject;
  $('#files').disabled = false;
  meter();
}
init().catch((e) => { console.error(e); say(e.message); });
