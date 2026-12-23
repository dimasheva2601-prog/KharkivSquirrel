// Маршрут тротуарами й переходами: OSRM (профіль foot) на даних OpenStreetMap.
// Відповідь кешується на пристрої — повторно маршрут відкривається й без інтернету.
import { dist } from './geo.js';

const CACHE = 'hb.routes.v1';
const load = () => { try { return JSON.parse(localStorage.getItem(CACHE)) || {}; } catch { return {}; } };
const store = c => { try { localStorage.setItem(CACHE, JSON.stringify(c)); } catch { /* сховище повне */ } };

const TURN = { left: 'ліворуч', right: 'праворуч', 'slight left': 'трохи ліворуч', 'slight right': 'трохи праворуч', 'sharp left': 'різко ліворуч', 'sharp right': 'різко праворуч', straight: 'прямо', uturn: 'розверніться' };
function stepText(s) {
  const m = s.maneuver || {}, road = s.name ? ` на ${s.name}` : '', len = Math.round(s.distance / 10) * 10;
  const tail = len ? ` (${len} м)` : '';
  switch (m.type) {
    case 'depart': return `Рушайте${road}${tail}`;
    case 'arrive': return 'Ви на місці';
    case 'roundabout': case 'rotary': return `Обійдіть коло й рухайтеся далі${road}${tail}`;
    default: return m.modifier && m.modifier !== 'straight' ? `Поверніть ${TURN[m.modifier] || ''}${road}${tail}` : `Ідіть прямо${road}${tail}`;
  }
}

export async function routeBetween(mode, pts) {
  const key = mode + ':' + pts.map(p => `${p.lon.toFixed(5)},${p.lat.toFixed(5)}`).join(';');
  const cache = load();
  const fallback = () => ({ exact: false, coords: pts.map(p => [p.lon, p.lat]), meters: pts.slice(1).reduce((a, p, i) => a + dist(pts[i], p) * 1.3, 0), steps: [] });
  if (cache[key]) return cache[key];
  const base = (window.HB_CONFIG.ROUTER || {})[mode === 'car' ? 'car' : 'foot'];
  if (!base || !navigator.onLine) return fallback();
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 9000);
    const r = await fetch(`${base}${pts.map(p => `${p.lon},${p.lat}`).join(';')}?overview=full&geometries=geojson&steps=true`, { signal: ctl.signal });
    clearTimeout(t);
    const j = await r.json();
    if (j.code !== 'Ok' || !j.routes?.length) return fallback();
    const rt = j.routes[0];
    const res = { exact: true, coords: rt.geometry.coordinates, meters: rt.distance, steps: rt.legs.flatMap(l => l.steps).filter(s => s.distance > 5 || s.maneuver.type === 'arrive').map(stepText) };
    cache[key] = res; store(cache);
    return res;
  } catch { return fallback(); }
}
