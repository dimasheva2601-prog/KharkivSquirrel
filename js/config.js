// Налаштування розгортання. Ключів і секретів тут НЕМАЄ і бути не може:
// ключ API тривог зберігається лише в хмарній функції (див. worker/README.md).
window.HB_CONFIG = {
  // Адреса хмарної функції, що повертає {"status":"active"|"clear","updated":"ISO"}.
  // Порожньо — застосунок чесно показує «невідомо».
  ALERTS_URL: "",
  // Ідентифікатор OAuth-клієнта Google (не секрет) для копії прогресу на Google Диску; порожньо — кнопку сховано.
  // Створення: Google Cloud Console → APIs & Services → Credentials → OAuth client ID (Web), джерело — адреса GitHub Pages.
  GOOGLE_CLIENT_ID: "",
  ALERTS_REGION: "Харківська область",
  // Приблизні межі Харківської області: поза ними статус тривог гри не показуємо (там він чужий) — лише «невідомо» й поради.
  ALERTS_AREA: { minLat: 48.85, maxLat: 50.45, minLon: 35.25, maxLon: 38.2 },
  POLL_SECONDS: 15,
  // Пішохідні й автомобільні маршрути (OSRM на даних OpenStreetMap, сервери FOSSGIS).
  ROUTER: {
    foot: "https://routing.openstreetmap.de/routed-foot/route/v1/driving/",
    car: "https://routing.openstreetmap.de/routed-car/route/v1/driving/"
  },
  TILES: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
  // Запасні тайли (CARTO Voyager на даних OSM), якщо основний сервер недоступний.
  TILES_FALLBACK: "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png",
  // Межі Харкова для фільтра GPS.
  CITY_BOUNDS: { minLat: 49.87, maxLat: 50.13, minLon: 36.07, maxLon: 36.48 }
};
