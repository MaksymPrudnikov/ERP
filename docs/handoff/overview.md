# Overview

Раздел хендоффа: как устроено сейчас и правила владельца. Оглавление и «Общее» (читать всем) — [`docs/GLASS_ERP_HANDOFF.md`](../GLASS_ERP_HANDOFF.md).

Сводка дня: заказы, цех, отгрузка, качество. Код `views/dashboard.js`, `views/production-board.js`; считается из
таблиц. Руководство `docs/manual/overview.*`.

- «Что сейчас», **без денег** («я бы не сильно сверкал деньгами», 09.10); блоки по галочкам; все станции — только
  здесь; To batch — всё стекло без батча (20.10). Факты работы — только за день, без архива (22.10).
- Числа: Ready — `shippingHasReady`, Recut — `recutRowsOf`, цех — `prodQueueAll`. Сторожа: `test/screen-fixes.js`,
  `station-polish`. Плитки — `dashTile(…, [функция, аргумент], …)` (действия `onAct`).
  **Открыто**: Overview на годе ×4 — 2,6 с при пороге 1 с.
