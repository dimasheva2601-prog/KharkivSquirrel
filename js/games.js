// Мініігри. Усі працюють без інтернету й без таймерів-«покарань» (доступність).
const el = (t, a = {}, ...k) => { const e = document.createElement(t); for (const [x, v] of Object.entries(a)) x.startsWith('on') ? e.addEventListener(x.slice(2), v) : e.setAttribute(x, v); e.append(...k); return e; };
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

export function pick(p) { return [tap, chrono, quiz][Math.floor(Math.random() * 3)]; }
export function calmList() { return [['Пам’ять', memory], ['Хронологія', chrono], ['Вікторина', quiz]]; }
