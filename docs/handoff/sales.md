# Sales

Как устроено сейчас и правила владельца. Оглавление и «Общее» (читать всем) — [хендофф](../GLASS_ERP_HANDOFF.md).

Заказы и квоты: клиент, PO, Makeup, строки, фигуры, сервисы, цены, статусы, Hold и отмена юнитов, журнал заказа,
бланки. Код `src/erp/sales/`, `src/erp/views/sales*.js`, фигуры `src/modules/shape/`; данные `DB.salesOrder`,
`DB.shapeDef`, `DB.orderEvent`. Руководство `docs/manual/sales.*`.

**Правила владельца**
- **Статусы** New → Verified → Batched → Ready → Picked up / Delivered → Closed; Cancelled. Батч закрывает строку
  (размер, Makeup, фигура, кромка): изменение — новая строка или новый заказ; количество в батче — только вниз, пока
  не порезано. Строку с живым сканом не менять. Hold и статусы пишутся сразу, без Save.
- **Priority ставит Due date**: Normal 7, Rush 3, Critical 1 рабочий день Пн–Пт (`salesDueDate`,
  `sales/order-setup.js`; числа — Data → Setup); новый заказ и копия — от дня создания (`salesCopyOrderDraft`, 18.11), из квоты — от
  конвертации; смена Priority — заново от сегодня (`salesPriorityChange`). Без Due date Save — «Enter the Due Date.».
  Календарь Due date, By load — Production.
- **Notes**: колонка Sales за Invoice, две строки, окно ввода по клику и правым кликом Note… (`salesNoteOpen`).
- **Shape с чистого**: все входы зовут `shapeFreshUi()` (views/sales-shape-ui.js) — Designer, панели закрыты.
- **PO у всех клиентов**: без PO Save — «Enter the Customer PO.»; Verify / батч / выдача старого заказа —
  окно «PO missing» только с Back; квоте и черновику не нужен, Convert спрашивает; галочка PO Required ни на что не
  влияет. Занятый PO, просроченная квота, срок в прошлом — вопрос, не запрет (`salesPoTwin`, 25.12).
- **Квота**: ревизии -R1, -R2, отправленная не меняется; Valid until 180 дней; Convert спрашивает ревизию.
- **Save as Draft** — только в окне выхода; черновик пишется без проверок и ни в чём не участвует (батчи, Shipping,
  деньги, отчёты, склад), строка DRAFT жёлтая. **Copy** — копия заказа или квоты на 100 % содержания (PO,
  контакт, цены, надбавки), без исполнения; номер — при первом Save.
- **Деньги до цента как Spiel**: каждая сторона вверх до целого дюйма; площадь штуки = W×H/144 вверх до
  десятой, не меньше `minArea`; периметр и кромка — от округлённых сторон (фигура — по контуру). Дюйм продажи один —
  `salesSoldInches`: хвост меньше 1/256″ — не дюйм, и у габарита, и у кромки, и у герметика (04–05.12). Деньги строки точные,
  округление одно — на итоге заказа (`salesCents`, ничьи как Spiel: 1.005 → 1.00). «Счёт до цента как в Spiel» (2026-11).
- **Стекло фигуры** — по режущему прямоугольнику: готовый размер + Safety Border модуля реза по сторонам с косой
  кромкой или дугой (авто: 3–8 мм — 1″, 8–15 мм — 1 1/2″); без припуска CNC; CNC — по контуру вверх до дюйма; Heat Soak — W × H;
  только заказы после правила.
- **Минимум площади — у каждого айтема и работы свой**: Min area карточки стекла, плёнки, обвязки, фрита,
  спандрела и работы Works за ft²; друг от друга не зависят. Заказ главнее:
  число по макапу (`order.minArea[makeupId]['<таблица>:<id>']`, окно Surcharges, таблица Minimum area), 0 — по
  настоящей площади. Общего минимума нет. Расчёт: материалы — `salesLineMaterials` (`salesMinAreaParts` + число заказа),
  фрит/спандрел — `salesGlazingChargeRows` (коммерческая площадь, как Spiel), работы — `salesWorkMinArea`
  (`sales/service-sets.js`); `salesOrderMinFor`. Старые заказы — по новым правилам при Save. Ft² стекла к
  оплате — `billedArea` цены строки (самая большая площадь строк материалов лайтов, не меньше Billable): по ней бланк
  с разбивкой (`documents/model.js`), отмена юнита (`unitCharge`) и ставка за ft²; ручная цена лайта ламината и
  камеры — от настоящей площади, без минимума (владелец 18.11).
- **Цена фиксируется на Save** (снимок `priceBook`): сохранённый заказ от Data не меняется, его новая строка — по нему
  же (`salesChargeOfOrder`, 22.12); Update prices — сегодняшние по прайсам клиента, ручные остаются (20–22.10). Порядок цены — см. Customers.
- **Надбавки** (Triple +50 %, Large +50 % > 60 ft²; Minimum area выключена с 17.11) — работы Data → Works; в заказе
  свои числа только для этого заказа, 0 = выключить, выключенная нигде не показывается.
- **Price by hand и Adjustments ±** — на любом этапе, клиент «by hand» не видит. Отрицательный итог —
  Review required.
- **Delete на любом этапе**: одно окно последствий; стекло из батчей, PS только этого заказа удаляется,
  оплаты — на депозит, номер не переиспользуется.
- **Cancel order и Delete заказа — только с галочкой Finance**: без неё — On Hold / Release, ответ «Ask
  Finance to cancel or delete this order.». Квоту и черновик (Draft) Sales удаляет как раньше (тронутый черновик —
  Users / Finance / Optimization). Проверка в командах — `salesCancelDeleteAllowed` в `salesDeleteBlocked` и
  `salesRecordTransitionAllowed` (`erp/sales/lifecycle.js`); в Sales кнопка отвечает этим текстом, в Optimization
  и Shipping — серая. **Отмена юнитов** (Cancel units) — действие внутри заказа, Finance не нужен (владелец, 14.11).
- **Hold / Cancel units**: юниты выбирает система (непорезанные → меньше работ → печь → IGU), не больше
  `unitLeft`; цена — по работе до Hold и ценам заказа (не порезан $0, порезан — отожжённое, печь — цена лайта, собран —
  полная); всё отменено: $0 → Cancelled, есть сумма → Closed днём отмены (06.10, 22.12).
- **Фигура** живёт только в заказе. **DXF идентичен файлу**, рез у всех фигур
  по одному правилу (`shapePrepareCuttingContour`); W × H строки — к 1/16″,
  продажа — вверх до целого дюйма, как у всех; сплайн по точкам — отказ; Replace DXF заменяет фигуру
  и все отверстия. Frit — от кромок стекла, образец паттерна — в середине. Чертёж DXF — как у обычной; ⚙ Show in: in/mm/оба;
  Clean cut — `edgeClean`. **Найденное на чертеже** (`shape/found-works`, 23.12): нотч, полуотверстие, вырез и круги файла — в счёт и
  маршрут по Add (`foundWorks`, `ask`), не решено — спросит Save revision; сцепленные — каждый своим размером; подпись — `found:…`. Петля на краю выреза — от его угла, `cutoutId`; на не крайней
  кромке Custom и Smart — `onEdge`; на скосе — вдоль кромки или ↔ ↕, `dims.<id>.e.by`.
- **Чертёж цеха** (`shape/slope`, `shape/slope-outs`): малый уход нарисован шире, каждый — под своё число
  (`shapeSlopeNeed`; до 10 % фигуры и 16°), Smart — тоже; рез и размеры — по настоящим точкам. План листа стекла (2D sketch, DXF) — один на перерисовку (`shapeLiteFrame`).
  Отвес и уровень — пунктир снаружи, размер — от точки до точки, число не на линиях и числах; подпись фурнитуры —
  по центру внутри стекла; углы — по выбору (`drawingLayout['angle:<id>'].show`), касание дуги — 90.00; 6 и 9 прямо
  (`shapeUpright`), ↻ — `turn`. Прямоугольник — W и H со всех сторон. Сторона между радиусами — до угла (`shapeSharpEnds`; `to:'tangent'` — прямой участок). Muntin — 90°, Prairie — `fromEdge` (счёт — Count by работы, цена — прайс → профиль → Works), размеры —
  `shapeMbDimItem` (`shapeAnnLineItem`); сторона — `shapeInchEdgeDimItem`; косые — `shapeAnnSlantLine`.
- **Fabrication**: сторона — как ввели (`shapePinRef`), Left / Right — от вертикальной кромки (`shapeRefSideEdge`),
  от косой — под прямым углом, ↔ или ↕ (`shapeRefDim`, `by`); Center — посередине, размер от Left / Bottom; фурнитура — от углов без радиусов (`g.V`). Размеры — подписи `id:ось`, клик по числу — поле
  (`SHAPE_LAYOUT_EDIT`, пишет при наборе, Esc — вернуть). Отверстие в масштабе, размеры до центра; Name | Sizes
  (`onDrawing`, `shapeHwCutSizes`); свой вырез 2D — поля чертежа. Палитра `SHAPE_EDGE_HEX`, размеры `--draw-dim`.
- **2D sketch** (`shape/sketch-*`, `views/shape-sketch*`, 03–04.12) — фигура своим чертежом: контур хранится как DXF
  (`source.preview`), чертёж — `source.sketch`, линия кромки — `source.keys`; при правке обработка и фурнитура остаются на
  своих линиях. Новый чертёж пустой; первая точка линии — сразу окно Length, Angle, Out, мышь даёт только направление.
  in | mm (`sketch.u`): числа окна в выбранных единицах (мм до десятой), точки — дюймы, углы — градусы.
  Размер Size остаётся на листе там же, где в окне (`sketch.L` → `at` заметки), если там свободно; повтор числа листа прячется
  (`hide`), «+» возвращает (`show`). Косая прямая сторона — размером от края до края. Inset, ступенька и Muntin —
  и у DXF. На телефоне не чертят (окно закрывается, как Cancel). Шум до 1/256″ — не скос и не дюйм.
  Как во Fusion (18.12): **отверстие** (`sketch.H`) — и до линий, размер — D: отверстие → сторона (90°),
  угол, середина, отверстие → число, лишний — справочный (`refs`, `shape/sketch-holes`); цвет — как у линий; на листе Ø и
  эти размеры (`sketch-notes`), пока оно стоит там же; Pick (`eN`/`cN`) — за своей кромкой (`shapeRefPickFollow`). Середина прямой — △; Radius/Chamfer: 0, Trim — убрать; Offset — контур.
  **Orientation** DXF и 2D (`source.lay`): As drawn / Auto / Pick edge; Auto — меньший рез (от 2 %); Pick edge —
  кромка. Вырез — `notchCut`: 'chord' у новых DXF и 2D.
- **Inset лайта** (`shape/cutting`, 05.12): каждая точка лайта не ближе своего отступа к каждой кромке — по всему отрезку
  (`shapeInsetKeeps`); иначе — из годных кусков (шапка модуля) или отказ.
- **Своя форма стекла** (`line.liteShapes`, 22.12): её работы — только у этого стекла: счёт (`salesLineShapeParts`),
  маршрут, стикер, свой лист (`salesStepSheetLites`; в редакторе до Save — `salesLiteDraft`); размер и набор кромки — за строкой (`salesLitesFollowShape`; DXF и 2D — `salesLiteFollowDrawn`, 29.12); площадь юнита — по большему стеклу.
- **Рез в окне, файлах и на листе** — с припусками плана (`salesShapeCutDef`, 29.12): от 10 мм — базовая полировка.
- **Sandblast, Mirror** — 1 стеклу (`feature.surface`, `sales/mark-surface`, 22.12): Surface #1–#6; backer сзади, sealant — `edges`.
- **Paste Excel Rows** в mm и «914 mm» в строке → 1/16″, `=ROUND(mm/25.4*16,0)`; «1,042», «1.042» — 1042 мм, «915,5» — дробь (`salesExcelMm`).
- **Митра** (27.11) — одна работа `miter` за одни деньги при любом угле: угол числом до десятой (> 0°, < 90°,
  `shapeMiterAngle`), в счёте одна строка Mitering; пределы цеха — карточка работы (`angleMin`/`angleMax`, 10°–45°),
  за ними — вопрос при Save (`salesMiterWarnings`).
- **Ламинат** 2–4 стекла (26.11): m1/m2, `m1Films`/`m2Films` (`salesLamSides`). Плиты на 1/4″ больше, CNC сразу в
  чистовой (29.09); «LAM 12.76 (6CLEAR + 0.76 EVA-CL + 6CLEAR)» (08.11). Финиши — две группы, в группе одна (29.09).
  Бордер, припуск, толщина формы — по плите (разные — по толстой). Lami Polish (и CNC) — один проход, за дюйм —
  сумма ставок стёкол по толщине, ключ `EDGE:lamiPolish:flatx3` / `6+8-10x2` (15.12); плиты — по каждой (04.12).
- **Вес** всегда: неизвестное — «Partial» у нас, «≈» на бумаге; ничего — «—» (06.11). Stock item в заказе — строка
  Measurements «Weight» (kg / lb) за штуку, без неё — «… weight not included» (01.12). Строка Total под Order Lines.
- **Количества работ — в строке при Save** (`line.measure`, 27.10): Save считает по фигуре правленую строку, прочие держит
  до Update prices (14.12); отпечаток `salesMeasureSig`
  с меткой `SALES_MEASURE_RULES` (`inches-4`, 18.12); сменили правило — сменить метку: старые строки в простое
  пишутся заново, как при Save, суммы те же (`salesMeasureRefreshAuto`).
- **Большой заказ** (от 100 строк) сохраняется в фоне с процентом, заказ read-only, «Saved» — после записи.
  Количество > 2000 — вопрос при Save.
- Окно **Production** из Sales (правый клик): где стекло, долли под станцией (08.11). **Cut preview** — только
  просмотр (02.10); свой размер листа — только в окне (01.12). Сервис «+»: работа Master Data или свой разовый (только деньги, без станции).
- Список Sales: Open и Delete над таблицей; Draft — своя кнопка; колонка Invoice с «Not invoiced · N d»; Created by
  скрыта (11.10); Activity log — коротко (02.10). Cost/Margin — Cost & margin.
- **Письмо Gmail в заказе** (15.11): конверт с числом веток у
  поля Customer, строка писем под шапкой на месте строки контакта. Привязка — одна на ветку,
  пишется сразу, без Save, и у закрытого заказа; **сама система ничего не привязывает и ничего не угадывает**. Текст
  письма не хранится. Copy писем не копирует, ревизия квоты и Convert — переносят. В Sales — конверт в ячейке PO, колонка Email — в ⚙ Columns, `Open email`
  правой кнопкой. Дальше — `docs/ЗАДАЧА_ПОЧТА_ЗАКАЗЫ.md`.

**Как устроено**
- Сборы — `salesApplyOrderCharges` (база сбора — вещи с ним в наборе: `salesOrderChargeDeltas`, работа — снимок
  `snap:svcOn:` в priceBook, Save пишет всегда), окно — `salesOrderChargesPanel`, под итогом — базы (`salesChargeBasesHTML`).
- Заказ — параметр расчёта: `salesOrderCommercialTotals(order)`, чужой заказ — `salesOrderArg`; `soDraft` только для
  открытого в Sales. Расчёт строки `erp/sales/line-metrics`, работы `line-measure`, фигура
  `salesLineCutRect`, Save в фоне `save-job.js`, журнал `order-log.js` (`DB.orderEvent`), Hold `line-hold.js`.
- Поле шапки заказа пишет в черновик через `salesDraftSet(k,v)`, строки — `salesLineSet(i,k,v)`, окна Hold — `salesLineHoldField`.
- Цены: `salesBook`, `salesPriceBookOf`; надбавки `surchargeRates`, `salesSurcharges`; минимум `salesMinAreaFor`.
- Письма Gmail: `erp/sales/order-emails.js`, шаблоны ответов `mail-templates.js`, прогресс заказа `order-progress.js`,
  адрес `#order=<номер>` (`salesOrderHashOpen`), мост для панели `erp/mail-bridge.js`, чертежи одним PDF
  `erp/documents/drawings-pdf.js`; расширение — `extension/gmail/README.md`.
- Сторожа: `test/order-totals.js` + эталоны `order-totals-fixture.js`, `money`, `line-metrics`, `line-measure`, `measure-refresh`, `found-works`, `shape-money`, `order-keeps`,
  `shape-cut-billing`, `order-delete`, `order-draft`, `copy-order`, `unit-cancel`, `batched-line-qty`, `dxf-import`,
  `quotes`, `lifecycle`, `save-job`, `order-emails`, `mail-bridge`, `gmail-extension`.

**Открыто**: количество 0, минус и текст молча становятся 1; Ctrl+F дальше 400 строк не находит; ссылка на ветку
Gmail открывает письмо в ящике, где его привязали (`authuser`); вставка текста и PDF в ответ настоящего Gmail — по образцу в тесте, проверяется на пилоте.
