// GPS у Харкові часто глушать або підміняють, тому позиція тут лише ПІДКАЗКА:
// гра повністю працює без неї. Модуль без залежностей, щоб його легко тестувати.
// Браузер віддає вже «змішану» позицію (GPS, Wi-Fi, вежі); окремо вежі з вебу не прочитати.

export const AREA = { lat: [49.87, 50.13], lon: [36.07, 36.48] }; // Харків із запасом
const MAX_ACCURACY = 150;  // м
const MAX_SPEED = 30;      // м/с
const JUMP_WINDOW = 30;    // с: довга пауза не «виправдовує» далекий стрибок
const SETTLE_MS = 90000;   // нове місце приймаємо, лише якщо сигнал там стабільний
const FRESH_MS = 120000;
const FRESH_AFTER_REJECT_MS = 60000;

export function distance(a, b) {
  const rad = Math.PI / 180;
  const x = Math.sin(((b.lat - a.lat) * rad) / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(((b.lon - a.lon) * rad) / 2) ** 2;
  return 12742000 * Math.asin(Math.sqrt(x));
}

export const inArea = (p) => p.lat >= AREA.lat[0] && p.lat <= AREA.lat[1] &&
  p.lon >= AREA.lon[0] && p.lon <= AREA.lon[1];

export class GpsFilter {
  good = null;      // остання позиція, якій довіряємо
  candidate = null; // далека позиція, що чекає на підтвердження часом
  problem = 'none'; // '' | none | outside | inaccurate | jump

  update(fix, now = Date.now()) {
    if (!inArea(fix)) return this.reject('outside');
    if (!(fix.accuracy <= MAX_ACCURACY)) return this.reject('inaccurate');
    if (this.good) {
      const moved = distance(this.good, fix) - fix.accuracy - this.good.accuracy;
      const seconds = Math.min(Math.max((now - this.good.t) / 1000, 1), JUMP_WINDOW);
      if (moved > 200 && moved / seconds > MAX_SPEED) {
        const same = this.candidate && distance(this.candidate, fix) < 200;
        this.candidate = { ...fix, since: same ? this.candidate.since : now };
        if (now - this.candidate.since < SETTLE_MS) return this.reject('jump');
      }
    }
    this.good = { ...fix, t: now };
    this.candidate = null;
    this.problem = '';
    return true;
  }

  reject(why) { this.problem = why; return false; }

  // Розпізнане камерою місце надійніше за супутники: від нього й перевіряємо наступні стрибки.
  anchor(place, now = Date.now()) {
    this.good = { lat: place.lat, lon: place.lon, accuracy: place.radius || 100, t: now };
    this.candidate = null;
  }

  position(now = Date.now()) {
    if (!this.good) return null;
    const limit = this.problem ? FRESH_AFTER_REJECT_MS : FRESH_MS;
    return now - this.good.t <= limit ? this.good : null;
  }

  label(now = Date.now()) {
    if (this.position(now) && !this.problem) return 'GPS: підказує';
    if (this.problem === 'jump' || this.problem === 'outside') return 'GPS: дивний сигнал, ігнорую';
    if (this.problem === 'inaccurate') return 'GPS: неточний';
    return 'Без GPS';
  }
}
