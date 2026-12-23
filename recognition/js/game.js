import {
  $, loadData, createEmbedder, score, distance, hasCoords, formatDistance,
  watchPosition, startCamera, getCaught, saveCaught, resetCaught, escapeHtml,
} from './core.js';
import { squirrelSvg } from './squirrel.js';
import { GpsFilter } from './gps.js';

const MARGIN = 0.04;        // наскільки переможець має випереджати інше місце та фон
const HINT_BONUS = 0.03;    // невелика перевага місцю, на яке вказує GPS або гравець
const SCAN_MS = 450;
const FOCUS_MS = 10 * 60000;
const gps = new GpsFilter();

const state = {
  locations: [], background: null, embed: null, focus: null,
  streakId: null, streak: 0, target: null,
  heading: null, pitch: 0, hasSensor: false,
};
const video = $('#camera');

/* ---------- орієнтація телефона ---------- */
function onOrientation(e) {
  if (e.alpha == null || e.beta == null || e.gamma == null) return;
  const r = Math.PI / 180;
  const a = e.alpha * r, b = e.beta * r, g = e.gamma * r;
  // Напрям задньої камери = -3-й стовпець матриці Rz(a)·Rx(b)·Ry(g)
  const x = -(Math.cos(a) * Math.sin(g) + Math.cos(g) * Math.sin(a) * Math.sin(b));
  const y = -(Math.sin(a) * Math.sin(g) - Math.cos(a) * Math.cos(g) * Math.sin(b));
  const z = -(Math.cos(b) * Math.cos(g));
  state.heading = Math.atan2(x, y) / r;
  state.pitch = Math.asin(Math.max(-1, Math.min(1, z))) / r;
  state.hasSensor = true;
}

/* ---------- підказки та розпізнавання ---------- */
const dist = (l) => {
  const p = gps.position();
  return p && hasCoords(l) ? distance(p, l) : null;
};
const focused = (l) => state.focus?.id === l.id && Date.now() < state.focus.until;
function nearby(l) {
  const d = dist(l);
  return d != null && d - Math.min(gps.position().accuracy, 100) <= l.radius;
}
// Підказка лише допомагає: жодне місце не відкидається через GPS.
const hinted = (l) => focused(l) || nearby(l);

const setStatus = (text, progress = 0) => {
  $('#status-text').textContent = text;
  $('#progress').style.width = `${Math.round(progress * 100)}%`;
};

function idleStatus() {
  const caught = getCaught();
  const trained = state.locations.filter((l) => l.vectors.length);
  if (!trained.length) return 'Ще немає навчених місць. Навчи перше на сторінці «Навчити нове місце».';
  if (trained.every((l) => caught[l.id])) return 'Усіх доступних білочок зібрано! 🎉';
  const near = trained.find((l) => !caught[l.id] && hinted(l));
  return near ? `Можливо, поруч «${near.name}». Наведи камеру: ${near.hint || near.name}`
    : 'Наведи камеру на знакове місце';
}

function scan() {
  setTimeout(scan, SCAN_MS);
  $('#gps').textContent = gps.label();
  if (document.hidden || state.target || !$('#panel').hidden) { state.streak = 0; return; }
  const trained = state.locations.filter((l) => l.vectors.length);
  const vector = trained.length && state.embed(video);
  if (!vector) return setStatus(idleStatus());

  const [best, second] = trained
    .map((l) => {
      const raw = score(vector, l);
      return { l, raw, s: raw + (hinted(l) ? HINT_BONUS : 0) };
    })
    .sort((a, b) => b.s - a.s);
  const noise = score(vector, state.background);
  const ok = best.s >= (best.l.threshold ?? 0.68) &&
    (!second || best.s - second.s >= MARGIN) &&
    (noise == null || best.raw - noise >= MARGIN);
  if (!ok) { state.streak = 0; return setStatus(idleStatus()); }
  if (getCaught()[best.l.id]) { state.streak = 0; return setStatus(`«${best.l.name}»: ця білочка вже в тебе`); }

  state.streak = state.streakId === best.l.id ? state.streak + 1 : 1;
  state.streakId = best.l.id;
  // Без жодної підказки просимо на один кадр більше.
  const needed = hinted(best.l) ? 3 : 4;
  setStatus(`Схоже на «${best.l.name}»… тримай камеру`, state.streak / needed);
  if (state.streak >= needed) {
    if (hasCoords(best.l)) gps.anchor(best.l);
    spawn(best.l);
  }
}

/* ---------- AR-білочка ---------- */
function spawn(loc) {
  state.streak = 0;
  const side = Math.random() < 0.5 ? -1 : 1;
  state.target = {
    loc, busy: false,
    // З датчиками білочка стоїть трохи збоку: її треба знайти, повертаючи телефон.
    yaw: state.hasSensor ? state.heading + side * (35 + Math.random() * 35) : 0,
    pitch: state.hasSensor ? Math.max(-25, Math.min(15, state.pitch - 8)) : 0,
  };
  const el = $('#squirrel');
  el.innerHTML = squirrelSvg(loc.squirrel);
  el.setAttribute('aria-label', `Спіймати: ${loc.squirrel.name}`);
  el.classList.remove('caught');
  $('#encounter').hidden = false;
  setStatus(`${loc.squirrel.name} десь поруч! Знайди та кинь горіх`);
  navigator.vibrate?.([80, 60, 80]);
}

function place() {
  requestAnimationFrame(place);
  const t = state.target;
  if (!t) return;
  const el = $('#squirrel'), arrow = $('#arrow');
  const w = innerWidth, h = innerHeight;
  const vfov = h > w ? 65 : 45;
  const hfov = h > w ? 45 : 65;
  let dx = 0, dy = 0;
  if (state.hasSensor) {
    dx = ((t.yaw - state.heading + 540) % 360) - 180;
    dy = t.pitch - state.pitch;
  }
  const x = w / 2 + (dx / hfov) * w;
  const y = h / 2 - (dy / vfov) * h + Math.sin(performance.now() / 280) * 7;
  const visible = x > 20 && x < w - 20 && y > 60 && y < h - 60;
  el.style.visibility = visible ? 'visible' : 'hidden';
  el.style.transform = `translate(${x}px, ${y}px) translate(-50%, -50%)`;
  arrow.hidden = visible;
  if (!visible) {
    arrow.textContent = Math.abs(dx) > hfov / 3 ? (dx > 0 ? 'Праворуч →' : '← Ліворуч') : (dy > 0 ? '↑ Вище' : '↓ Нижче');
  }
}

function throwNut() {
  const t = state.target;
  if (!t || t.busy) return;
  t.busy = true;
  const el = $('#squirrel');
  const box = el.getBoundingClientRect();
  const nut = $('#nut');
  nut.hidden = false;
  const flight = nut.animate([
    { transform: `translate(${innerWidth / 2}px, ${innerHeight}px) scale(1.6) rotate(0)` },
    { transform: `translate(${box.x + box.width / 2}px, ${box.y + box.height / 2}px) scale(.8) rotate(540deg)` },
  ], { duration: 550, easing: 'cubic-bezier(.2,.7,.6,1)' });
  flight.onfinish = () => {
    nut.hidden = true;
    el.classList.add('caught');
    navigator.vibrate?.(150);
    saveCaught(t.loc.id, { at: new Date().toISOString() });
    state.focus = null;
    setTimeout(() => {
      $('#encounter').hidden = true;
      state.target = null;
      updateCount();
      showCard(t.loc);
    }, 650);
  };
}

/* ---------- панелі ---------- */
function updateCount() {
  const caught = getCaught();
  $('#count').textContent = `${state.locations.filter((l) => caught[l.id]).length}/${state.locations.length}`;
}
function openPanel(title, html) {
  $('#panel-title').textContent = title;
  $('#panel-body').innerHTML = html;
  $('#panel').hidden = false;
}
function showCard(loc) {
  openPanel('Білочку зібрано!', `<div class="hero">${squirrelSvg(loc.squirrel)}</div>
    <h3>${escapeHtml(loc.squirrel.name)}</h3><p>${escapeHtml(loc.squirrel.story)}</p>
    <p class="muted">${escapeHtml(loc.name)}</p>`);
}
function showAlbum() {
  const caught = getCaught();
  openPanel('Мої білочки', `<ul class="grid">${state.locations.map((l) => {
    const c = caught[l.id];
    return `<li class="${c ? '' : 'locked'}">${squirrelSvg(c ? l.squirrel : { fur: '#566', item: '?' })}
      <b>${c ? escapeHtml(l.squirrel.name) : '???'}</b><small>${escapeHtml(l.name)}</small></li>`;
  }).join('')}</ul><button id="reset">Почати спочатку</button>`);
  $('#reset').addEventListener('click', () => {
    if (!confirm('Відпустити всіх білочок?')) return;
    resetCaught(); updateCount(); showAlbum();
  });
}
function showPlaces() {
  const caught = getCaught();
  const list = [...state.locations].sort((a, b) => (dist(a) ?? 1e12) - (dist(b) ?? 1e12));
  openPanel('Місця', `<p class="muted">${gps.label()}. Якщо GPS бреше, познач, де ти.</p><ul class="list">${list.map((l) => {
    const d = dist(l);
    const map = hasCoords(l) ? `<a href="https://www.openstreetmap.org/?mlat=${+l.lat}&mlon=${+l.lon}#map=18/${+l.lat}/${+l.lon}" target="_blank" rel="noopener">мапа</a>` : '';
    return `<li><b>${caught[l.id] ? '✅ ' : ''}${escapeHtml(l.name)}</b>
      <span>${escapeHtml(l.hint)}</span>
      <small>${d == null ? '' : '≈ ' + formatDistance(d) + ' · '}${l.vectors.length ? `кадрів: ${l.vectors.length}` : 'ще не навчене'}${l.draft ? ' · чернетка' : ''} ${map}</small>
      ${l.vectors.length && !caught[l.id] ? `<button data-focus="${escapeHtml(l.id)}">${focused(l) ? '✔ Шукаю тут' : 'Я тут'}</button>` : ''}</li>`;
  }).join('')}</ul>`);
  $('#panel-body').querySelectorAll('[data-focus]').forEach((b) => b.addEventListener('click', () => {
    state.focus = { id: b.dataset.focus, until: Date.now() + FOCUS_MS };
    $('#panel').hidden = true;
  }));
}

/* ---------- старт ---------- */
async function start() {
  const button = $('#start');
  button.disabled = true;
  $('#error').textContent = '';
  try {
    // iOS дозволяє запитати датчики лише одразу після натискання.
    const D = window.DeviceOrientationEvent;
    if (D?.requestPermission) await D.requestPermission().catch(() => {});
    addEventListener('ondeviceorientationabsolute' in window ? 'deviceorientationabsolute' : 'deviceorientation', onOrientation);
    button.textContent = 'Вмикаю камеру…';
    await startCamera(video);
    button.textContent = 'Завантажую розпізнавання…';
    const [data, embed] = await Promise.all([loadData(), createEmbedder()]);
    Object.assign(state, data, { embed });
    watchPosition((p) => gps.update(p), () => { gps.problem = 'none'; });
    $('#intro').hidden = true;
    $('#hud').hidden = false;
    updateCount();
    navigator.wakeLock?.request('screen').catch(() => {});
    scan();
    place();
  } catch (e) {
    console.error(e);
    $('#error').textContent = e.name === 'NotAllowedError' ? 'Дозволь доступ до камери в налаштуваннях браузера.' : e.message;
    button.disabled = false;
    button.textContent = 'Спробувати ще раз';
  }
}

$('#start').addEventListener('click', start);
$('#squirrel').addEventListener('click', throwNut);
$('#album-btn').addEventListener('click', showAlbum);
$('#places-btn').addEventListener('click', showPlaces);
$('#close').addEventListener('click', () => { $('#panel').hidden = true; });
