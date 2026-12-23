# Хмарна функція статусу тривог

1. Отримайте ключ Ukraine Alarm API (api.ukrainealarm.com, безкоштовно для некомерційних проєктів).
2. Cloudflare → Workers & Pages → Create Worker → вставте `alerts-worker.js`.
3. Settings → Variables → **Secret** `UA_ALARM_KEY` = ваш ключ; змінна `ALLOWED_ORIGIN` = `https://dimasheva2601-prog.github.io`.
4. Deploy і впишіть адресу воркера в `js/config.js` → `ALERTS_URL`.

Ключ ніколи не потрапляє в код сайту чи репозиторій. Безкоштовний тариф — 100 000 запитів на добу;
завдяки кешу на 15 с усі гравці разом роблять до ~6 000 запитів до API на добу.
Поки `ALERTS_URL` порожній, застосунок показує сірий статус «невідомо» і ніколи — «тривоги немає».
