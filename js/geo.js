// Геометрія та фільтр GPS: глушіння й підміна сигналу в Харкові — норма,
// тому позиція є лише підказкою і проходить перевірку правдоподібності.
const R = 6371000;
const rad = d => d * Math.PI / 180;

export function dist(a, b) {
  const dLat = rad(b.lat - a.lat), dLon = rad(b.lon - a.lon);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export function bearing(a, b) {
  const y = Math.sin(rad(b.lon - a.lon)) * Math.cos(rad(b.lat));
  const x = Math.cos(rad(a.lat)) * Math.sin(rad(b.lat)) - Math.sin(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.cos(rad(b.lon - a.lon));
  return (Math.atan2(y, x) * 180 / Math.PI + 360) % 360;
}

export function fmtDist(m) {
  return m < 1000 ? `${Math.round(m / 10) * 10} м` : `${(m / 1000).toFixed(1).replace('.', ',')} км`;
}

export function compassWord(deg) {
  const w = ['північ', 'північний схід', 'схід', 'південний схід', 'південь', 'південний захід', 'захід', 'північний захід'];
  return w[Math.round(deg / 45) % 8];
}

// Фільтр: межі міста, точність, швидкість між точками, стабілізація після стрибка.
export const inBox = (b, lat, lon) => lat >= b.minLat && lat <= b.maxLat && lon >= b.minLon && lon <= b.maxLon;
// Прямокутник навколо точок із запасом (градусів): області гри для користувацьких маршрутів в інших містах.
export function boxAround(pts, pad = 0.05) {
  if (!pts.length) return null;
  const la = pts.map(p => p.lat), lo = pts.map(p => p.lon);
  return { minLat: Math.min(...la) - pad, maxLat: Math.max(...la) + pad, minLon: Math.min(...lo) - pad, maxLon: Math.max(...lo) + pad };
}
export class GpsFilter {
  // areas — один прямокутник або список: Харків і місця встановлених користувацьких маршрутів.
  constructor(areas) { this.setAreas(areas); this.last = null; this.holdUntil = 0; }
  setAreas(areas) { this.areas = (Array.isArray(areas) ? areas : [areas]).filter(Boolean); }
  check(p) {
    const { latitude: lat, longitude: lon, accuracy } = p.coords, t = p.timestamp || Date.now();
    if (!this.areas.some(b => inBox(b, lat, lon))) return { ok: false, why: 'далеко від місць гри — схоже на підміну позиції' };
    if (accuracy > 150) return { ok: false, why: `низька точність (±${Math.round(accuracy)} м)` };
    const cur = { lat, lon, t, acc: accuracy };
    if (this.last) {
      const dt = Math.max(1, (t - this.last.t) / 1000), v = dist(this.last, cur) / dt;
      if (v > 30) { this.holdUntil = t + 90000; this.last = cur; return { ok: false, why: 'неможливий стрибок позиції' }; }
    }
    this.last = cur;
    if (t < this.holdUntil) return { ok: false, why: 'позиція стабілізується після стрибка' };
    return { ok: true, pos: cur };
  }
}
