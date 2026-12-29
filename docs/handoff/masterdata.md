# Master Data

Раздел хендоффа: как устроено сейчас и правила владельца. Оглавление и «Общее» (читать всем) — [`docs/GLASS_ERP_HANDOFF.md`](../GLASS_ERP_HANDOFF.md).

Каталог стекла и материалов, работы и ставки, надбавки, станции и маршрут, тара, машины, компания, Setup, бланки на
конструкторе форм, стикеры. Код `src/erp/masterdata/`, `views/masterdata.js`, `views/md-*.js`,
`src/erp/documents/`, `views/forms-ui.js`; данные `DB.glassProduct`, `DB.glassSheet`, `DB.serviceRate`,
`DB.station`, `DB.company`, `DB.orderSetup`, `DB.formTemplate`, `DB.masterDataEvent`. Руководство `docs/manual/
masterdata.*` и `forms.*`.

**Правила владельца**
- **Master Data — конструктор, как Spiel**: числа цеха вводят люди, код меняется раз в год-два; констант цен и
  правил в коде нет (22.10). **Сначала настройка, а не код.** Подсказки — несколько слов.
- **Сохранённый заказ живёт по снимку Save** (цены, ставки, надбавки, единицы, рецепт рамки, нормы веса, сборы):
  прайс Master Data с заказами не связан (20.10).
- Data — шесть разделов: Catalog · Prices · Production (Stations, Cutting, Dollies & Skids, NCR) · Shipping (Trucks)
  · Company & print · Setup (23.10). Prices — деревом, как Catalog (27.11).
- **Работа = станция + цена**; станции настраивает владелец (порядок `seq`, равный — параллельные); станцию с
  работами не удалить (29.09). Цены работ — по толщине (`tiers`); нахлёст — предупреждение. Фурнитуру не продаём —
  только вырезы под неё (Hinge, Clamp, Patch, Hole — в Works). Модель фурнитуры — ещё `cutout` (вид и числа, рисует
  `shape/hw-cutout`), `maker`, `link`; заводские CRL — `HW_SEED_VERSION` 3 (28 петель, PH20 дописан); метка хранит вырез
  снимком `cut` (без чертежа своего выреза), правка — только заказ; библиотека (New / Edit / Copy — Edit правит модель
  справочника, поставленные метки держат копию), Template, Print template, окно Finished DXF (без вырезов / с ними:
  `shapeHwGlassMinus` вычитает вырезы из контура) — `views/shape-hw-lib-ui`; свой вырез `own` — контур из 2D sketch
  (`cutout.sketch` у модели); рез не меняется (09.12). Аудит 10.12: оси выреза — `shapeHwItemFrame` (проба точки + отрезок
  под меткой: вогнутая кромка, окно, дуга), вычитание — по стороне области (`shapeHwGlassMinus`), окно + пазы — CUTOUTS;
  метка хранит `libCut` и `modelShort`; QR на листе нет. Дуги вырезов — точками с прогибом 1/2048″ (`shapeHwArcPts`), у
  фигуры — её окружности `arcs`, `shapeHwGlassCuts` отдаёт их `circles` — DXF пишет дуги этими числами (`shape/dxf-arcs`);
  слот — одна фигура (вход и дуга конца); свой вырез — точки до 0,000001″ (10.12). Себестоимость: точка поставки и упаковка — на день резки
  (`costBorn`, `costPackRow`).
- **Сборы заказа — коды** (27.11, вариант A): начисление ES → HST → свои % → Card fee, суммы в конце; код — набор
  процентных сборов на вещь: стекло — первый код, работа — Charge code карточки, разовый сервис — Charge code или
  Custom…, у ES, HST, доставки, депозита, своего сбора и Adjustments — свой; свои сборы — «+ Charge» (% / Fixed). Заказ — снимком
  (`orderCharges.codes`, наборы `on`), прежние `hst.base`/`card.base` — те же наборы, суммы до цента прежние.
- **Short name стекла**: код — ключ; внутри — Short name, клиенту и поставщику — Name (29.10). «We cut it» — да по
  умолчанию; COG — производитель, без реза (14.10).
- Закупочные цены в Data — только галочка Cost & margin; администратор видит всё (26.10). С 08.12 и на сервере: без
  Cost & margin и без Purchasing строка приходит с null вместо цены и фрахта, журнал Data — без «было → стало» этих
  полей; правка карточки таким человеком цену не стирает (`erp_redact`, см. Users).
- **× у материала** не стирает его для заказов: строка уходит в `DB.removedMaterial` (`mdRemoveRow`), `mdById` находит её по id из заказа,
  цены у неё нет; в выборе старого заказа выключенное и удалённое стоит собой (`activeWith`, `muntinChoices`) (14.12).
- **Цена — со своей единицей** (17.11): «Price, CAD per …» по Sales unit, в списках «per sq ft» под числом. Frit и
  Spandrel продаются за sq ft, inch (периметр) или each (`SALES_GLAZE_UNITS`). Станция газа, герметиков, IGU parts —
  от работы IGU Assembly, в карточке ссылка «Set in Works → …»; своего поля Work у них нет (лишняя станция в
  маршруте застопорила бы стекло).
- **Справочники, а не код** (12.12, «сам поищи схожие» после Muntin): профили Muntin — `DB.muntinBar` (Data → IGU
  parts → Muntin bars; `normalizeMuntinBar`, модулю чертежа — `muntinBarsSync` в `MUNTIN_BARS`, выключенный профиль
  старая форма видит; в фигуре — id и снимок `muntin.bar` (Save фигуры, `muntinSnap`), его и читает чертёж
  (`muntinProductOf`): правка и удаление профиля заказ не меняют, старым фигурам снимок дописывает `muntinBarsFreeze`;
  записи другого ПК — `storageApplyRecords` сам зовёт `muntinBarsSync`, 14.12), цена профиля — шаг цепочки «прайс клиента → профиль → Works» (`salesMuntinCatalogRate`); работа
  Muntin — **Count by** (`countBy`: sections · length · bars · unit, `SERVICE_MUNTIN_COUNT`; ключ строки прежний
  `MUNTIN:section`); сохранённая строка держит способ рядом со ставкой — `chargePricing['MUNTIN:section'].by`
  (`salesMuntinLineBy`, в отпечатке количеств; только код, подпись на счёт не влияет), Update prices берёт нынешний (14.12). Действия NCR — `DB.ncrAction` (Remake order `NA-REMAKE` закреплено), причины склада — `uses`
  (count · add · remove) у `DB.stockReason`, цвета фрита — `colors` вида Frit (узоры — в коде: рисунок); записанный в
  заказе цвет остаётся, даже если в списке его нет (`salesFritStoredColor`, 14.12). Шапка
  фурнитуры одной строкой, дерева и картинок в таблице нет; Per purchase unit — серым единицы, не пример.
- **Cutting allowance** — свой пункт дерева Services (17.11), строки по группам работ (вариант C): строка ввода по Add, порядок строк держится до выхода
  с экрана, Check (работа, стекло, толщина), сверху — работы и толщины каталога без правила.
- **Бланки — все на конструкторе форм** (06.11): один набор полей компании во всех бланках; свои поля (до 30);
  + New form; Times / Courier / курсив; 20 версий; QR code рядом с Barcode (27.11). Наложение блоков — предупреждение. Лист чертежа: цвета любые, мм
  до десятых, 1/32 не делаем; цена на чертеже — из ячейки строки. Архивный заказ — чертёж на день ухода в архив.
  Заказ без стекла: раздел Items, Quantity — штуки позиций, без Area (01.12).
  Заметка заказа (Order Notes) — только офису: ни клиенту (24.12), ни на Work order (28.12, `shopNotes`), пока не отметят в ✎ Customize.
  Notes строки — цеху: на Work order (галочка Line notes, `lineNotes`, 25.12) и на чертеже.
- **Work order** вариант G: статус каждого стекла по сканам маршрута, подписей руками нет (06.11). Число юнитов на
  бумаге и чертеже — без отменённых (`shippingLineQty`; «Qty 3 · was 4»), до батча — «Not in a batch» (24.12). Вес на бумаге —
  «≈», Partial — только офису.
- **Сторона стекла — по логике WINDOW/IGDB** (21.12): поле **Coated side** карточки (none · front · back) — это
  `optics.coatedSide` каталога IGDB (`glassCoatedSide`), не новое поле. Есть оно у стекла (покрытие, паттерн, травление)
  или лайт Low-E/Reflective — Sales спрашивает **On Surface** (`salesPaneHasSide`, у плиты ламината `salesPlyHasSide`),
  сторона идёт на лист чертежа, стикер, маршрут, описание Makeup («coated side #3») тем же путём, что «coating #2».
  По умолчанию — Allowed surfaces, без них по IGDB: front — первая грань лайта, back — вторая. У фрита и спандрела своя
  сторона. Type в Sales: **Tinted** и **Patterned** — по Substrate стекла без покрытия (`salesGlassGroup`), в заказе это
  `uncoated`. Деньги, рез, станции стороны не читают.
- **Узорное стекло** (22.12): Data → Production → Pattern on the sheet: `pattern` 'long' | 'short' (`glassPatternOf`), свойство
  любого стекла, как Coated side; пусто — рисунка нет, Substrate его не ставит. В IGDB и WINDOW такого поля нет — его поля не трогаем. Заказ — колонка **Direction** (`sales/pattern`, `views/sales-pattern-ui`), только если узорное стекло есть: стрелка у
  каждого узорного лайта, `line.pattern {<лайт>: 'h'}`, нет записи — ↕. Щелчок — строка или все отмеченные; ↕ ↔ в шапке —
  отмеченным, без отметок всем видимым (фильтр строк). В окне фигуры Direction стоит на месте Orientation, Pick edge — готовая кладка на сторону (`shapeLaySet`), рисунок ↔; правка живёт до Save
  (`sPatternEdit`). Рёбра линиями — только Production Drawing (`shapePatternRibs`): на листе раскроя, в DXF, Maver и Disai их нет
  («переживаю, что лезвия начнут вырезать этот паттерн») — сторож в `test/pattern.js`.

**Как устроено**: карточка `view/md-card`; обвязка `masterdata/surround.js`; Setup `sales/order-setup.js`; журнал
`masterdata/md-log.js`; формы `documents/forms.js` (шаблон `{page, parts}`), бланки `order-form.js`,
`drawing-form.js`, `carrier-form.js`; каталог-засев `glass-catalog.js` из `templates/GLASS_PRODUCTS.csv`
(`python3 tools/catalog-to-js.py`). Сторожа: `test/md-*.js`, `glass-short-name`, `glass-no-cut`, `units`,
`forms*`, `documents`, `order-forms`, `drawing-*`. Экраны Master Data, редактор форм, окно документов, причины NCR
и склада — на действиях `onAct`; строки поставки плёнки и измерений склада добавляются и
убираются без перерисовки (`mdFilmSupplyAdd`, `mdStockMeasureAdd`, `mdRowRemove`).

**Открыто**: цвета и узоры frit в коде (`FRIT_COLORS`);
габариты станций не замерены — стоит засев 144 × 100″ с пометкой «not verified in the shop», замер за владельцем;
девять таблиц материалов не сведены в одну (отложено 13.09) — «Схема мастер-данных» в
`docs/journal/решения-из-заданий.md`.
