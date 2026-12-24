// Мініігри. Усі працюють без інтернету й без таймерів-«покарань» (доступність).
const el = (t, a = {}, ...k) => { const e = document.createElement(t); for (const [x, v] of Object.entries(a)) x.startsWith('on') ? e.addEventListener(x.slice(2), v) : e.setAttribute(x, v); e.append(...k.flat().filter(c => c != null)); return e; };
const shuffle = a => { a = a.slice(); for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const say = (box, t, ok) => { const p = el('p', { class: ok ? '' : 'muted', role: 'status' }, t); box.append(p); };

// 1. Упіймай білочку: три дотики. Білочка рухається повільно, без поспіху.
export function tap(box, _all, _p, done) {
  box.append(el('p', { class: 'muted' }, 'Торкніться білочки тричі.'));
  const area = el('div', { class: 'game' }), img = el('img', { src: 'img/logo.svg', alt: 'Білочка — торкніться її', role: 'button', tabindex: '0' });
  area.append(img); box.append(area);
  let n = 0;
  const move = () => { img.style.left = Math.random() * (area.clientWidth - 70) + 'px'; img.style.top = Math.random() * (area.clientHeight - 70) + 'px'; };
  const hit = () => { n++; if (n >= 3) { clearInterval(t); img.style.left = '42%'; img.style.top = '38%'; say(box, 'Упіймали! Картка у вашій колекції.', true); done(true); } else move(); };
  img.addEventListener('click', hit); img.addEventListener('keydown', e => (e.key === 'Enter' || e.key === ' ') && hit());
  const t = setInterval(move, document.body.classList.contains('calm') ? 2600 : 1500); setTimeout(move, 50);
}

// 2. Хронологія: розставити пам’ятки за роком.
export function chrono(box, all, p, done) {
  all = dated(all); if (p && !p.year) p = null;
  const set = shuffle(p ? [p, ...shuffle(all.filter(x => x !== p)).slice(0, 2)] : shuffle(all).slice(0, 3));
  const need = set.slice().sort((a, b) => a.year - b.year);
  box.append(el('p', { class: 'muted' }, 'Натискайте від найдавнішої пам’ятки до найновішої.'));
  const wrap = el('div', { class: 'order' }); box.append(wrap);
  let step = 0;
  for (const x of set) {
    const b = el('button', { class: 'btn ghost', onclick: () => {
      if (x === need[step]) { b.disabled = true; b.textContent = `${step + 1}. ${x.name} — ${x.year}`; step++; if (step === need.length) { say(box, 'Правильно! Історія на своїх місцях.', true); done(true); } }
      else { say(box, 'Не зовсім — спробуйте ще.'); }
    } }, x.name);
    wrap.append(b);
  }
}

// 3. Вікторина: рік пам’ятки.
export function quiz(box, all, p, done) {
  all = dated(all); if (p && !p.year) p = null;
  p = p || all[Math.floor(Math.random() * all.length)];
  const opts = shuffle([p.year, p.year - 23, p.year + 17, p.year - 61]);
  box.append(el('p', {}, `У якому році завершили «${p.name.replace(' (втрачений)', '')}»?`));
  const w = el('div', { class: 'order' }); box.append(w);
  for (const y of opts) w.append(el('button', { class: 'btn ghost', onclick: e => { if (y === p.year) { e.target.textContent = `${y} ✓`; say(box, p.fact, true); w.querySelectorAll('button').forEach(x => x.disabled = true); done(true); } else { e.target.disabled = true; say(box, 'Ні, спробуйте інший рік.'); } } }, String(y)));
}

// 4. Пам’ять (для укриття): знайти пари.
export function memory(box, all, _p, done) {
  const pick = shuffle(all).slice(0, 4), cards = shuffle([...pick, ...pick]);
  box.append(el('p', { class: 'muted' }, 'Знайдіть пари однакових пам’яток.'));
  const g = el('div', { class: 'grid', style: 'grid-template-columns:repeat(4,1fr)' }); box.append(g);
  let open = [], found = 0;
  cards.forEach(c => {
    const b = el('button', { class: 'kcard', style: 'min-height:74px;font-size:.75em', 'aria-label': 'Закрита картка' }, '?');
    b.onclick = () => {
      if (b.dataset.done || open.includes(b) || open.length === 2) return;
      b.textContent = c.name.replace(/\s*\(.*\)/, ''); open.push(b);
      if (open.length === 2) {
        const [a, d] = open;
        if (a.textContent === d.textContent) { a.dataset.done = d.dataset.done = 1; open = []; if (++found === pick.length) { say(box, 'Усі пари знайдено!', true); done(true); } }
        else setTimeout(() => { a.textContent = d.textContent = '?'; open = []; }, 900);
      }
    };
    g.append(b);
  });
}


// 5. Реставратор: розчистити «стару листівку» від пилу пальцем або мишею.
export function restore(box, all, p, done) {
  p = p || all[Math.floor(Math.random() * all.length)];
  box.append(el('p', { class: 'muted' }, 'Обережно розчистіть листівку — під пилом історія місця.'));
  const wrap = el('div', { class: 'game', style: 'height:240px;background:#F5E4D2;display:grid;place-items:center;text-align:center;padding:16px' });
  wrap.append(el('div', {}, el('b', { style: 'font-size:1.3em' }, p.name.replace(' (втрачений)', '')), p.year ? el('p', {}, String(p.year)) : null, el('p', { class: 'small' }, p.fact)));
  const c = el('canvas', { 'aria-label': 'Пил на листівці: проведіть, щоб розчистити', role: 'img', style: 'position:absolute;inset:0;width:100%;height:100%;touch-action:none' });
  wrap.append(c); box.append(wrap);
  const fin = el('button', { class: 'btn ghost block', style: 'margin-top:8px' }, 'Розчистити все (для доступності)');
  box.append(fin);
  requestAnimationFrame(() => {
    const W = c.width = wrap.clientWidth, H = c.height = wrap.clientHeight, x = c.getContext('2d', { willReadFrequently: true });
    x.fillStyle = '#8D8378'; x.fillRect(0, 0, W, H);
    x.fillStyle = 'rgba(255,255,255,.18)'; for (let i = 0; i < 220; i++) x.fillRect(Math.random() * W, Math.random() * H, 3, 3);
    x.globalCompositeOperation = 'destination-out';
    let won = false, n = 0;
    const win = () => { if (won) return; won = true; c.remove(); fin.remove(); say(box, 'Листівку відновлено!', true); done(true); };
    const clear = () => { const d = x.getImageData(0, 0, W, H).data; let t = 0; for (let i = 3; i < d.length; i += 64) if (d[i] < 20) t++; return t / (d.length / 64); };
    const rub = e => { const r = c.getBoundingClientRect(); x.beginPath(); x.arc(e.clientX - r.left, e.clientY - r.top, 26, 0, Math.PI * 2); x.fill(); if (++n % 12 === 0 && clear() > 0.55) win(); };
    c.addEventListener('pointermove', e => { if (e.buttons || e.pointerType === 'touch') rub(e); });
    c.addEventListener('pointerdown', rub);
    fin.onclick = win;
    restore._test = { clear, rub, win };
  });
}

// 6. Правда чи міф: три твердження про пам’ятки.
export function truth(box, all, p, done) {
  all = dated(all); if (p && !p.year) p = null;
  const pool = p ? [p, ...shuffle(all.filter(x => x !== p)).slice(0, 2)] : shuffle(all).slice(0, 3);
  const qs = pool.map((x, i) => {
    const real = i === 0 || Math.random() < 0.5, shift = [-30, 25, 40, -55][Math.floor(Math.random() * 4)];
    return { real, text: `«${x.name.replace(' (втрачений)', '')}» завершили ${real ? x.year : x.year + shift} року.`, why: `Насправді — ${x.year} рік. ${x.short}` };
  });
  let k = 0; const host = el('div'); box.append(host);
  const show = () => {
    host.innerHTML = ''; const q = qs[k];
    host.append(el('p', { class: 'muted' }, `Твердження ${k + 1} з ${qs.length}`), el('p', { style: 'font-size:1.1em' }, q.text));
    const row = el('div', { class: 'row' });
    for (const [lab, val] of [['Правда', true], ['Міф', false]]) row.append(el('button', { class: 'btn ' + (val ? '' : 'alt'), onclick: () => {
      if (val === q.real) { k++; if (k === qs.length) { host.innerHTML = ''; say(host, 'Усі відповіді правильні!', true); done(true); } else show(); }
      else { say(host, `Не зовсім. ${q.why}`); }
    } }, lab));
    host.append(row);
  };
  show();
}

// Ігри з роком («Хронологія», «Вікторина», «Правда чи міф») — лише для місць із роком (у користувацьких маршрутах рік необов’язковий).
const dated = all => all.filter(x => Number.isFinite(x.year));
export function pick(p, _all, forced) { const g = p && !Number.isFinite(p.year) ? [tap, restore] : [tap, chrono, quiz, restore, truth]; if (forced) return { tap, chrono, quiz, restore, truth, memory }[forced] || g[0]; return g[Math.floor(Math.random() * g.length)]; }
export function calmList() { return [['Пам’ять', memory], ['Реставратор', restore], ['Правда чи міф', truth], ['Хронологія', chrono], ['Вікторина', quiz]]; }

// Назва гри для подій (завдання дня «Правда чи міф»).
const KEYS = new Map([[tap, 'tap'], [chrono, 'chrono'], [quiz, 'quiz'], [memory, 'memory'], [restore, 'restore'], [truth, 'truth']]);
export const keyOf = fn => KEYS.get(fn) || '';
