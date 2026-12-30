# Inventory

Раздел хендоффа: как устроено сейчас и правила владельца. Оглавление и «Общее» (читать всем) — [`docs/GLASS_ERP_HANDOFF.md`](../GLASS_ERP_HANDOFF.md).

Листы стекла, куски стока `S-`, расходники IGU, Stock items в штуках: остаток, приход, пересчёт, списание.
Код `src/erp/inventory/`, `views/inventory.js`, `views/stock-list.js`; данные `DB.inventoryEvent`,
`DB.consumableEvent`, `DB.stockItemEvent`, `DB.inventoryMin`. Решения задания — `решения-из-заданий.md` →
Инвентаризация. Свои таблицы (и куски `S-` — `production/stock-offcuts.js`) пишет только склад, другие зовут имена
`STOCK_API` (`inventory/api.js`); запись — `invPersist` (галочка Inventory) и `sectionPersist('stock')` —
«План «до 10», этап 5: склад и Shipping» (2026-11).

**Правила владельца**
- **Остаток — из фактов**, ошибку исправляет встречная запись, историю не стирают (14.10). «Каталог = то, что на
  складе»: стёкла с «We cut it»; COG не на складе.
- **Листы**: On rack (минус при первом скане CUT или Sheet broke), Free (минус при Build), Reserved = разница;
  порезанный лист — расход навсегда, вернуть может только Undo скана (14.10). Приход — реальные листы от человека;
  блоки без Sheets — 0 и «Enter sheets». Build при нехватке — предупреждение, Free в минус.
- **Пересчёт** вводит ответственный за оптимизацию: «было → стало», до первого — «Not counted»; причина из списка
  Data → Production → Stock reasons и заметка, не обязательна (26.10). Во время резки инвентаризацию не делают —
  пересчёт против движения не сверяется (09.11). Минимум — вручную, прогноза нет.
- **Кладовщику в строке**: + (Opening stock, Found, Returned, Other), − (Write off), Count (23.10). Размер листа —
  из строки поставки или Inventory → Sheet sizes, иначе «Size missing». Причины +, − и Remove у Stock items с 12.12 —
  тоже Data → Stock reasons (галочки Count · Add · Write off / Remove, `stockReasonsActive(use)`), не список в коде.
- Вид (12.12): Stock items — слово Count / Add / Remove перед названием в Item, своей колонки нет; Counted (Count и
  Consumables) — поле на число, разница и Write off в ряд, причина столбиком под ними; подсказок над Sheet sizes и
  Consumables нет (правило — в руководстве).
- **Кусок S-** — на стеллаже после реза листа-источника; Not found / Found встречными (14.10). Порезан, лопнул, списан — раскрою не
  предлагается и после архива (`invOffcutGone`, 29.12).
- **Расходники**: резерв на Save, расход на скане сборки IGU; Short — без запрета; единицы закупки настраивает
  владелец; материал разбитого собранного пакета — в мусор (23–26.10).
- **Stock items** (двери и другое): On hand / Reserved / Available из фактов; Hold резервирует, Draft / Quote /
  Cancelled — нет; Available < 0 — заказ сохраняется, отгрузка не запрещена; измерения строками у любой позиции;
  STK-код руками (30.10).
- Уход заказов в архив склад не меняет. Add / Remove и списание — факты без сверки двух ПК.

**Как устроено**: `inventory/sheets.js` (`invSheetRows`), `offcuts.js`, `consumables.js` (`consRows`, упаковки
`packs`), `stock-items.js`, `stock-reasons.js`; пересчёт сверяется в `CLOUD_CHECK` по карточке. Экраны — на действиях
`onAct`: окно + / − / Count — `invMoveSet`, строка Stock items — `invStockSet` / `invStockKey`,
причина разницы — `invWhySet(store, …)`, плитки — функцией и аргументами. Сторожа:
`test/inventory*.js`, `consumables`, `stock-items`, `sim-inventory`.

**Открыто**: раскрой сброшен, стекло порезали без раскладки, потом Build, скан остальных, снова Reset и Build — один лист списан дважды (30.12);
остаток поправляет пересчёт.
