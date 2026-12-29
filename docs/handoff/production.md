# Production и станции

Раздел хендоффа: как устроено сейчас и правила владельца. Оглавление и «Общее» (читать всем) — [`docs/GLASS_ERP_HANDOFF.md`](../GLASS_ERP_HANDOFF.md).

Маршрут стекла по станциям, сканы, экраны станций, доски, тара (долли и скиды), Skip, Unbatch, план цеха Floor.
Код `src/erp/shopfloor/`, `views/station*.js`, `views/production*.js`, `views/carrier*.js`, `production/floor.js` +
`views/floor.js`; данные `DB.stationScan`, `DB.productionRoute`, `DB.carrier`, `DB.carrierEvent`, `DB.carrierCount`,
`DB.floorItem`, цвет станции `DB.station[].color`. Руководство `docs/manual/production.*`. Решения задания «Карта цеха»
(A1–A3, M, C, «потом» по «да» владельца) — `docs/journal/решения-из-заданий.md`.

**Правила владельца**
- **Где стекло — считается** из последнего скана и маршрута (как в Spil); резка — отметка стекла, не позиции; скан
  без батча с CUT — сделано, в To batch не идёт («чтобы никогда нигде ничего не висело», 08.10).
- **Маршрут** — из работ: работа = станция + цена; станция может быть дважды (`step`); у операций нет запасных
  станций, работа без станции не теряется (лист «NO STATION…»); отверстие — на станцию своего диаметра (22.10).
- **Экран станции** без меню ERP, скан всегда в фокусе, «1234» = G-0001234; Undo — только последнего; Board — только
  своя станция, без чужих имён и $ (09.10). Вход — номер и PIN.
- **Без кирпичей на станции**: пропущенная станция — вопрос «EDGES DONE?», не запрет; стекло едет не туда — жёлтая
  полоса и звук, скан пишется, исправить сканом тары или «✓ Keep» (07.10); Hold — SET ASIDE.
- **Тара** DL, DA, SL, SA: «сначала скан тары, потом то, что на ней»; скан без тары засчитан, следующая тара забирает
  («WHICH DOLLY?»); **стекло без тары ничего не блокирует** (07.10, 30.10). Puts on: базово Dolly, IGU «—», SHIPR —
  Skid; Dolly + Skid — своя тара обоих видов (`sfPutsTakes`, 27.11). Новую тару регистрирует рабочий, номер даёт система и не повторяет; Empty — два нажатия и Undo; Count не
  двигает стекло (30.10). Окно долли/скида — №1 всегда сверху (03.11).
- **IGU**: любой лайт позиции с любым, тип и размер — по Makeup; номер юнита — офисный, места на стекле, отсканированном первым; занят —
  первый свободный (28.12, `stationAsmJoin`); собран сверх заказа — без U-, под номером своего стекла (`stationUnitLabel`, 29.12); стекло на
  Hold сходится только со своим юнитом; два экрана — сверка по `glassUnitId`, второй меняет номер (`cloudUnitMoved`); стикер юнита печатается сам при закрытии сборки;
  после IGU юнит едет одним сканом U-; человек на сушке сканирует юнит и скид — это Shipping ready (07.10).
- **Recut — в любой момент**, после IGU — весь юнит; пара Recut того же размера; ламинат до склейки — одна плита,
  склеенный — обе (11.10). Порезан из стока — «Cut from stock», батча не ждёт (`recutWaiting`, 29.12). См. Quality.
- **Skip — всегда** (08.10): Hold снимается на время и возвращается; отказ — только нечего делать или день в
  будущем; делают Users / Finance; цели — любая станция, Picked up, Delivered. **Unbatch order** — Users / Finance,
  Undo нет («несёт ответственность сам», 09.10).
- Production не показывает заказ, всё стекло которого уехало (01.11), и отменённые юниты (24.12); плитка To batch — всё ждущее батча, как на Overview (`prodQueueAll`, 25.12): `prodBoard` — общий
  счёт для доски, плиток, загрузки цеха, Overview и окна Production в Sales. Print drawing — на любой станции.
- **План цеха Floor и станки** (19–20.11): офисный экран, правка — с Master Data; план, размеры (м), зоны ожидания
  и цвет станции владелец ставит сам; наложение — жёлтая полоса, Save не блокируется. Станки (P1, P2, P3, свой экран
  у каждого) — только пометка на скане: поток остаётся по станции; станок выбирают один раз на экране.
- **Загрузка цеха** (07.12, по каталогу Optima): Due date по-прежнему ставит Priority, загрузка только подсказывает — в
  окне календаря Due date («в самом окне календаря»: розовые дни заняты объёмом, зелёные доступны, день load обведён, срок
  на занятом дне — красный, «очень туго»; внизу Ready by load), колонкой **Load, days** на Overview и **By load** в Sales.
  Очередь станции — стёкла открытых заказов, которым она ещё впереди (и без батча); Hold и станции отгрузки не идут.
  Скорость — стёкол в рабочий день за 30 дней до вчера (дни без сканов не считаются; нет сканов — «—»). Заказ встаёт за
  срочными (Critical → Rush → Normal) и, при той же срочности, за Due date не позже своего; новый — по сроку своего
  Priority, а не выбранной в календаре дате. Готовность — самая медленная станция маршрута, рабочие дни пн–пт.

**Как устроено**
- `shopfloor/scan.js` (`stationCheck`, `stationRecord`, контекст больших заказов `stationScanCtx`), тара
  `shopfloor/carriers.js`, пересчёт `carrier-count.js`, Skip `skip.js`, Unbatch `production-unbatch.js`;
  `stationBulk` и номера блоками `cloudNumbersReserve`; чужая запись с сервера — станция перерисовывается сразу.
- Экраны станций, Production (Stations, Terminals, Dollies & Skids, окно тары, пересчёт), Skip, Unbatch, Skids,
  формы Drawing и Dolly / Skid sheet — на действиях `onAct`; Enter в поле «куда»
  (`stationDollyMoveKey`, `carrierWinMoveKey`, …) — маленькие функции рядом с экраном.
- **Floor**: `production/floor.js` — `DB.floorItem` `{id, kind: hall·machine·wall·object·zone, station, machine,
  label, x, y, w, l, h}` в метрах; пусто на старте, план заводит `Start from sketch`; Save — одна команда `floorWrite`
  (план с наброска не пишется поверх чужого); цвет станции — токен `series-N` у `DB.station`. Редактор и рисунок —
  `views/floor.js` (черновик в `STORAGE_UNSAVED`, SVG в метрах). Живой план — `production/floor-state.js`:
  `floorLive()` — Working по `workingMin` станции (по умолчанию 15), станки по своим сканам, тара из
  `prodBoard().onAt` в зоне станции, где её стекла больше; `floorCard()` — Today…30 дней, меры станции, брак (сканы
  `broken`, `sheetBreak`) и NCR по `where`, архивные месяцы через `archiveScopeFor` — только если ушедший заказ ушёл в периоде или позже
  (`floorArchiveNeeded`); 7 / 30 дней — `repWorkSpan`
  (reports/facts: одна станция за дни, те же строки, что год всех станций), рабочие дни без пустых выходных. Карта и панель — с отступом 20px внутри карточки Production (как вкладки); панель
  ровно высотой с карту (`contain:size`, своя прокрутка), плитки — по три / две по ширине панели (`@container`). Overview «Shop now» → Floor,
  если станция на плане. 3D — `views/floor-3d.js` (только просмотр): проекция с поворотом и наклоном, бока по углу
  камеры, порядок по глубине, модули до 6 м, стены срезом 1.3 м. Замер — строки `Floor`, `Floor 3D` в `perf-year`.
- **HELP** (часть C): `shopfloor/station-call.js` — `DB.stationCall {id, station, machine, by, at, closedAt, closedBy}`,
  один открытый вызов на станцию; кнопка HELP в шапке экрана станции, Resolved — там же или в карточке Floor. На Floor
  статус `help` важнее Working / Waiting: блок красный с пульсацией, «N help · …» в сводке; Floor с вызовом
  перерисовывается раз в минуту. Без звука, телефона и Overview (владелец 20.11); записи остаются.
- **Станки**: `DB.station[].machines` (`sfMachines`); экран помнит станок в `localStorage` (`STATION_MACHINE_KEY`);
  `stationRecordCommand` пишет `rec.machine` только для станка своей станции; факты и Reports — поле Machine.
- Загрузка — `production/shop-load.js` (`shopLoad`, `shopLoadFor`, `shopLoadSpeed`; маршрут заказов — из `prodBoard`,
  `prodBoardCache.loads`, второго прохода нет); календарь — `views/sales-due-cal.js` (`salesDueField`), Overview —
  `dashShopRows`, Sales — колонка `byLoad` (у ушедшего в архив — пусто). Сторож `test/shop-load.js`.
- Сторожа: `test/station*.js`, `carriers`, `carrier-form`, `carrier-sheet`, `dollies-count`, `dollies-skids`,
  `skip`, `production-unbatch`, `route-repeat`, `step-unit`, `igu-ready`, `units`, `floor`, `machines`, `floor-live`, `floor-3d`, `station-help`.

**Открыто**: компьютер с неверными часами пишет сканы своим временем; экраны станций и лист тары не на общем
движке списков; физическая печать этикеток не проверена (нет принтера).
