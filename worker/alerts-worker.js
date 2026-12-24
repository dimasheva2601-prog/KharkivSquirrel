// Cloudflare Worker: єдина «серверна» частина проєкту.
// Ховає ключ API тривог (змінна середовища UA_ALARM_KEY, задається в панелі Cloudflare,
// НЕ в коді й не в репозиторії) і кешує відповідь на 15 секунд.
const REGION = '22'; // Харківська область у Ukraine Alarm API
const DANGER = ['AIR', 'ARTILLERY', 'URBAN_FIGHTS', 'CHEMICAL', 'NUCLEAR']; // INFO не вмикає режим «Укриття»

export default {
  async fetch(req, env, ctx) {
    // ALLOWED_ORIGIN — один або кілька через кому: адреса GitHub Pages і https://localhost (Android-застосунок).
    const allowed = (env.ALLOWED_ORIGIN || '*').split(',').map(s => s.trim()), from = req.headers.get('origin') || '';
    const origin = allowed.includes('*') ? '*' : allowed.includes(from) ? from : allowed[0];
    const cache = caches.default, key = new Request('https://cache.local/alerts/' + REGION);
    let res = await cache.match(key);
    if (!res) {
      let body;
      try {
        const r = await fetch(`https://api.ukrainealarm.com/api/v3/alerts/${REGION}`, { headers: { Authorization: env.UA_ALARM_KEY } });
        // Помилка API (відкликаний ключ, ліміт, збій) — це «невідомо», а не «тривоги немає»:
        // відповідь має бути успішною й містити запис саме про цей регіон.
        if (!r.ok) throw new Error('api ' + r.status);
        const j = await r.json();
        if (!Array.isArray(j) || !j[0] || !Array.isArray(j[0].activeAlerts)) throw new Error('format');
        const active = j[0].activeAlerts.some(a => DANGER.includes(a.type));
        body = { status: active ? 'active' : 'clear', updated: new Date().toISOString() };
      } catch {
        body = { status: 'unknown', updated: new Date().toISOString() }; // ніколи не «чисто», якщо даних немає
      }
      res = new Response(JSON.stringify(body), { headers: { 'content-type': 'application/json', 'cache-control': 'max-age=15' } });
      ctx.waitUntil(cache.put(key, res.clone()));
    }
    res = new Response(res.body, res);
    res.headers.set('access-control-allow-origin', origin);
    res.headers.set('vary', 'origin');
    return res;
  }
};
